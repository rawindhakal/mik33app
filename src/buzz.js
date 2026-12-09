// Public BUZZ broadcast engine: live community stream for virtual gifts,
// game wins (Royale Battle, LowCard, Dice, Teen Patti), level-ups, and user shoutouts.
import { db } from './db.js';
import { io } from './realtime.js';
import { pushAlert } from './alerts.js';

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
    amount: row.amount || 0,
    roomName: row.room_name || '',
    likes: row.likes || 0,
    likedByMe: likedSet ? likedSet.has(row.id) : false,
    createdAt: row.created_at,
  };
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
}) {
  try {
    if (kind === 'game') return null; // Game wins are removed from Buzz per platform rules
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
         (kind, actor_id, actor_name, actor_role, actor_avatar, actor_frame, target_id, target_name, icon, headline, detail, amount, room_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        String(rName).slice(0, 60)
      );

    // Keep table bounded to latest 1000 public buzz entries for fast reads.
    if (info.lastInsertRowid % 50 === 0) {
      db.prepare('DELETE FROM buzz_feed WHERE id <= (SELECT id FROM buzz_feed ORDER BY id DESC LIMIT 1 OFFSET 1000)').run();
    }

    const row = db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(info.lastInsertRowid);
    const item = hydrateBuzz(row);
    io?.emit('buzz:new', item);
    return item;
  } catch (e) {
    console.warn('[buzz] failed to post:', e.message);
    return null;
  }
}

export function listBuzz({ filter = 'all', limit = 50, viewerId = null } = {}) {
  const lim = Math.min(80, Math.max(5, Number(limit) || 50));
  const validKinds = ['gift', 'level', 'post'];
  const rows = validKinds.includes(filter)
    ? db.prepare('SELECT * FROM buzz_feed WHERE kind = ? ORDER BY id DESC LIMIT ?').all(filter, lim)
    : db.prepare("SELECT * FROM buzz_feed WHERE kind != 'game' ORDER BY id DESC LIMIT ?").all(lim);

  let likedSet = new Set();
  if (viewerId && rows.length) {
    const ids = rows.map((r) => r.id);
    const liked = db
      .prepare(`SELECT buzz_id FROM buzz_likes WHERE user_id = ? AND buzz_id IN (${ids.map(() => '?').join(',')})`)
      .all(viewerId, ...ids);
    likedSet = new Set(liked.map((x) => x.buzz_id));
  }
  return rows.map((r) => hydrateBuzz(r, likedSet));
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
