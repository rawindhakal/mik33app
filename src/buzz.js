// Public BUZZ broadcast engine: live community stream for virtual gifts,
// game wins (Royale Battle, LowCard, Dice, Teen Patti), level-ups, and user shoutouts.
import { db } from './db.js';
import { io } from './realtime.js';
import { pushAlert } from './alerts.js';
import { can } from './perms.js';

function hydrateBuzz(row, likedSet = null) {
  let avatar = {};
  try { avatar = JSON.parse(row.actor_avatar || '{}'); } catch {}
  return {
    id: row.id,
    kind: row.kind,
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorRole: row.actor_role || 'user',
    actorAvatar: avatar,
    actorFrame: row.actor_frame || '',
    targetId: row.target_id || null,
    targetName: row.target_name || '',
    icon: row.icon || '⚡',
    headline: row.headline,
    detail: row.detail || '',
    amount: 0, // Buzz is a social feed: it never shows credit amounts
    official: /^\[Official\]/.test(row.headline || ''),
    text: /^\[Official\]/.test(row.headline || '') ? String(row.headline).replace(/^\[Official\]\s*/, '') : (row.detail || ''),
    roomName: row.room_name || '',
    likes: row.likes || 0,
    likedByMe: likedSet ? likedSet.has(row.id) : false,
    imageUrl: row.image_url || '',
    audience: row.audience || 'public',
    comments: row.comment_count || 0,
    createdAt: row.created_at,
  };
}

export function friendIds(userId) {
  return db.prepare(
    `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS id
     FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`
  ).all(userId, userId, userId).map((r) => r.id);
}

// Friends-only posts are visible to the author and their friends (plus content moderators).
export function visibleBuzz(buzzId, user) {
  const row = db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(buzzId);
  if (!row) return null;
  if ((row.audience || 'public') !== 'friends' || row.actor_id === user.id || can(user, 'content.moderate')) return row;
  return friendIds(user.id).includes(row.actor_id) ? row : null;
}

export function listComments(buzzId) {
  return db.prepare(
    `SELECT c.id, c.content, c.created_at AS createdAt, u.id AS userId, u.username, u.role
     FROM buzz_comments c JOIN users u ON u.id = c.user_id WHERE c.buzz_id = ? ORDER BY c.id DESC LIMIT 100`
  ).all(buzzId).reverse();
}

export function addComment(buzzRow, user, content) {
  db.prepare('INSERT INTO buzz_comments (buzz_id, user_id, content) VALUES (?, ?, ?)').run(buzzRow.id, user.id, content);
  const comments = db.prepare('SELECT COUNT(*) c FROM buzz_comments WHERE buzz_id = ?').get(buzzRow.id).c;
  io?.emit('buzz:comment', { id: buzzRow.id, comments });
  if (buzzRow.actor_id && buzzRow.actor_id !== user.id) {
    pushAlert(buzzRow.actor_id, 'buzz_comment', {
      fromId: user.id,
      fromName: user.username,
      buzzId: buzzRow.id,
      message: `💬 @${user.username} commented on your Buzz: "${content.slice(0, 60)}"`,
    });
  }
  return comments;
}

export function postBuzz({
  kind = 'post',
  actor = null,
  actorId = null,
  target = null,
  icon = '⚡',
  headline = '',
  detail = '',
  amount = 0,
  roomId = null,
  roomName = '',
  imageUrl = '',
  audience = 'public',
}) {
  try {
    // Buzz is a social feed: only real posts. Gift, game, level-up and credit events never appear here.
    if (kind !== 'post') return null;
    const u = actor || (actorId ? db.prepare('SELECT id, username, role, avatar, active_frame FROM users WHERE id = ?').get(actorId) : null);
    if (!u || !headline) return null;

    let rName = roomName || '';
    if (!rName && roomId) {
      const r = db.prepare('SELECT name, slug FROM rooms WHERE id = ?').get(roomId);
      if (r && !r.slug?.startsWith('dm-')) rName = r.name;
    }

    const info = db
      .prepare(
        `INSERT INTO buzz_feed
         (kind, actor_id, actor_name, actor_role, actor_avatar, actor_frame, target_id, target_name, icon, headline, detail, amount, room_name, image_url, audience)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        kind,
        Number(u.id) > 0 ? u.id : null,
        u.username,
        u.role || 'user',
        typeof u.avatar === 'string' ? u.avatar : JSON.stringify(u.avatar || {}),
        u.active_frame || u.activeFrame || '',
        Number(target?.id) > 0 ? target.id : null,
        target?.username || '',
        String(icon || '⚡').startsWith('/uploads/') ? String(icon).slice(0, 255) : String(icon || '⚡').slice(0, 8),
        String(headline).slice(0, 220),
        String(detail || '').slice(0, 280),
        Math.max(0, Math.floor(Number(amount) || 0)),
        String(rName).slice(0, 60),
        imageUrl,
        audience === 'friends' ? 'friends' : 'public'
      );

    // Keep table bounded to latest 1000 public buzz entries for fast reads.
    if (info.lastInsertRowid % 50 === 0) {
      db.prepare('DELETE FROM buzz_feed WHERE id <= (SELECT id FROM buzz_feed ORDER BY id DESC LIMIT 1 OFFSET 1000)').run();
    }

    const row = db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(info.lastInsertRowid);
    const item = hydrateBuzz(row);
    if (item.audience === 'friends') {
      for (const id of [u.id, ...friendIds(u.id)]) io?.to(`user:${id}`).emit('buzz:new', item);
    } else {
      io?.emit('buzz:new', item);
    }
    return item;
  } catch (e) {
    console.warn('[buzz] failed to post:', e.message);
    return null;
  }
}

export function listBuzz({ filter = 'all', limit = 50, viewer = null } = {}) {
  const lim = Math.min(80, Math.max(5, Number(limit) || 50));
  const vid = viewer?.id || 0;
  const where = ["b.kind = 'post'"];
  const params = [];
  if (filter === 'photos') where.push("b.image_url != ''");
  const circle = [vid, ...friendIds(vid)];
  const marks = circle.map(() => '?').join(',');
  if (filter === 'friends') { where.push(`b.actor_id IN (${marks})`); params.push(...circle); }
  else if (!can(viewer, 'content.moderate')) {
    where.push(`(b.audience != 'friends' OR b.actor_id IN (${marks}))`);
    params.push(...circle);
  }
  const rows = db.prepare(
    `SELECT b.*, (SELECT COUNT(*) FROM buzz_comments c WHERE c.buzz_id = b.id) AS comment_count
     FROM buzz_feed b WHERE ${where.join(' AND ')} ORDER BY (CASE WHEN b.headline LIKE '[Official]%' THEN 1 ELSE 0 END) DESC, b.id DESC LIMIT ?`
  ).all(...params, lim);

  let likedSet = new Set();
  if (vid && rows.length) {
    const ids = rows.map((r) => r.id);
    const liked = db
      .prepare(`SELECT buzz_id FROM buzz_likes WHERE user_id = ? AND buzz_id IN (${ids.map(() => '?').join(',')})`)
      .all(vid, ...ids);
    likedSet = new Set(liked.map((x) => x.buzz_id));
  }
  return rows.map((r) => hydrateBuzz(r, likedSet));
}

// One person's posts (shown on their profile). Friends-only posts need friendship, or being the author or a moderator.
export function listUserPosts({ userId, viewer, limit = 30 }) {
  const lim = Math.min(60, Math.max(5, Number(limit) || 30));
  const vid = viewer?.id || 0;
  const rows = db.prepare(
    `SELECT b.*, (SELECT COUNT(*) FROM buzz_comments c WHERE c.buzz_id = b.id) AS comment_count
     FROM buzz_feed b WHERE b.kind = 'post' AND b.actor_id = ? ORDER BY b.id DESC LIMIT ?`
  ).all(userId, lim * 2);
  const canSeeAll = vid === userId || can(viewer, 'content.moderate') || friendIds(vid).includes(userId);
  const shown = rows.filter((r) => (r.audience || 'public') !== 'friends' || canSeeAll).slice(0, lim);
  let likedSet = new Set();
  if (vid && shown.length) {
    const ids = shown.map((r) => r.id);
    likedSet = new Set(
      db.prepare(`SELECT buzz_id FROM buzz_likes WHERE user_id = ? AND buzz_id IN (${ids.map(() => '?').join(',')})`).all(vid, ...ids).map((x) => x.buzz_id)
    );
  }
  return shown.map((r) => hydrateBuzz(r, likedSet));
}

export function deleteBuzzPost(buzzId, user) {
  const row = db.prepare('SELECT id, actor_id FROM buzz_feed WHERE id = ?').get(buzzId);
  if (!row) return { error: 'Post not found', status: 404 };
  if (row.actor_id !== user.id && !can(user, 'content.moderate')) return { error: 'You can only delete your own posts', status: 403 };
  db.prepare('DELETE FROM buzz_feed WHERE id = ?').run(buzzId);
  io?.emit('buzz:delete', { id: buzzId });
  return { ok: true };
}

export function toggleBuzzLike(buzzId, userId) {
  const row = db.prepare('SELECT id, actor_id, headline FROM buzz_feed WHERE id = ?').get(buzzId);
  if (!row) return null;
  const exists = db.prepare('SELECT 1 FROM buzz_likes WHERE buzz_id = ? AND user_id = ?').get(buzzId, userId);
  if (exists) {
    db.prepare('DELETE FROM buzz_likes WHERE buzz_id = ? AND user_id = ?').run(buzzId, userId);
  } else {
    db.prepare('INSERT INTO buzz_likes (buzz_id, user_id) VALUES (?, ?)').run(buzzId, userId);
    if (row.actor_id && row.actor_id !== userId) {
      const liker = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
      if (liker) {
        pushAlert(row.actor_id, 'buzz_like', {
          fromId: userId,
          fromName: liker.username,
          buzzId,
          message: `❤️ @${liker.username} liked your Buzz: "${String(row.headline || '').slice(0, 60)}"`,
        });
      }
    }
  }
  const likes = db.prepare('SELECT COUNT(*) c FROM buzz_likes WHERE buzz_id = ?').get(buzzId).c;
  db.prepare('UPDATE buzz_feed SET likes = ? WHERE id = ?').run(likes, buzzId);
  io?.emit('buzz:like', { id: buzzId, likes });
  return { id: buzzId, likes, likedByMe: !exists };
}
