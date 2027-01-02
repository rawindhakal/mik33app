// Buzz: the mivoo social feed — posts, reactions, threaded comments, reposts, pins, edits, tips, reports.
import { giftCard, giftCards } from './gifts.js';
import { awardXpOnce } from './leveling.js';
import { rawPlace, placesByIds, brief as placeBrief } from './places.js';
import { ownVideoUrl } from './videos.js';
import { db } from './db.js';
import { afterReport } from './safety.js';
import { io } from './realtime.js';
import { pushAlert } from './alerts.js';
import { can } from './perms.js';
import { REACTIONS, officialId, isFollowing, isBlockedEitherWay } from './social.js';
import { sendGiftDirect, GIFTS } from './gifts.js';
import { publicUser } from './auth.js';
import { ownPhotoUrl } from './uploads.js';
import { syncTags, tagsForPosts, savedCounts, savedByMe, cleanTagName, ftsQuery, recordView } from './discover.js';

export const EDIT_WINDOW_MS = 15 * 60 * 1000;
export const AUDIENCES = ['public', 'followers', 'friends', 'private'];
// Paper styles for text-only posts. '' lets the client pick one from the post id.
export const CARD_STYLES = ['paper', 'sky', 'rose', 'mint', 'lilac', 'peach', 'memo', 'night'];
export const REPORT_REASONS = ['spam', 'abuse', 'adult', 'scam', 'minor_safety', 'other'];

export function friendIds(userId) {
  return db.prepare(
    `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS id
     FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`
  ).all(userId, userId, userId).map((r) => r.id);
}

function followerIds(userId) {
  return db.prepare('SELECT follower_id AS id FROM follows WHERE followee_id = ?').all(userId).map((r) => r.id);
}

function parseMeta(raw) {
  try {
    const a = JSON.parse(raw || '[]');
    return Array.isArray(a) ? a.filter((m) => m && m.w > 0 && m.h > 0).map((m) => ({ w: Math.round(m.w), h: Math.round(m.h) })) : [];
  } catch { return []; }
}

function parseImages(row) {
  const list = [];
  try {
    const arr = JSON.parse(row.images_json || '[]');
    if (Array.isArray(arr)) list.push(...arr.filter((x) => typeof x === 'string' && x));
  } catch {}
  if (!list.length && row.image_url) list.push(row.image_url);
  return list;
}

// ---- hydration (batched: a handful of queries for the whole list, never one per post) ----------------------
function marks(ids) { return ids.map(() => '?').join(','); }

// The short form of the events that posts tag. Read directly: events.js sits above this module.
function taggedEvents(ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  return new Map(db.prepare(`SELECT id, title, starts_at, ends_at, venue, city, cover_url, price, status FROM events WHERE id IN (${marks(list)})`).all(...list)
    .map((e) => [e.id, { id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, venue: e.venue, city: e.city, coverUrl: e.cover_url, price: e.price, status: e.status, ended: e.ends_at < new Date().toISOString() }]));
}

function hydrateMany(rows, viewerId, { withOriginal = true } = {}) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const reactionRows = db.prepare(
    `SELECT buzz_id, emoji, COUNT(*) c FROM buzz_reactions WHERE buzz_id IN (${marks(ids)}) GROUP BY buzz_id, emoji`
  ).all(...ids);
  const byPost = new Map();
  for (const r of reactionRows) {
    if (!byPost.has(r.buzz_id)) byPost.set(r.buzz_id, {});
    byPost.get(r.buzz_id)[r.emoji] = r.c;
  }
  const mine = new Map(
    viewerId
      ? db.prepare(`SELECT buzz_id, emoji FROM buzz_reactions WHERE user_id = ? AND buzz_id IN (${marks(ids)})`).all(viewerId, ...ids).map((r) => [r.buzz_id, r.emoji])
      : []
  );
  const count = (sql) => new Map(db.prepare(sql.replace('%IDS%', marks(ids))).all(...ids).map((r) => [r.k, r.c]));
  const comments = count('SELECT buzz_id AS k, COUNT(*) c FROM buzz_comments WHERE buzz_id IN (%IDS%) GROUP BY buzz_id');
  const reposts = count('SELECT repost_of AS k, COUNT(*) c FROM buzz_feed WHERE repost_of IN (%IDS%) GROUP BY repost_of');
  const tips = count('SELECT buzz_id AS k, COUNT(*) c FROM buzz_tips WHERE buzz_id IN (%IDS%) GROUP BY buzz_id');
  const myReposts = new Set(
    viewerId
      ? db.prepare(`SELECT repost_of FROM buzz_feed WHERE actor_id = ? AND repost_of IN (${marks(ids)})`).all(viewerId, ...ids).map((r) => r.repost_of)
      : []
  );

  const tagMap = tagsForPosts(ids);
  const placeMap = placesByIds(rows.map((r) => r.place_id));
  const saveCount = savedCounts(ids);
  const mySaves = savedByMe(viewerId, ids);
  const viewCount = count('SELECT buzz_id AS k, COUNT(*) c FROM buzz_views WHERE buzz_id IN (%IDS%) GROUP BY buzz_id');
  const eventMap = taggedEvents(rows.map((r) => r.event_id));
  const giftMap = giftCards(rows.map((r) => r.gift_id));

  let originals = new Map();
  if (withOriginal) {
    const origIds = [...new Set(rows.map((r) => r.repost_of).filter(Boolean))];
    if (origIds.length) {
      const origRows = db.prepare(`SELECT * FROM buzz_feed WHERE id IN (${marks(origIds)})`).all(...origIds);
      originals = new Map(hydrateMany(origRows, viewerId, { withOriginal: false }).map((o) => [o.id, o]));
    }
  }

  return rows.map((row) => {
    let avatar = {};
    try { avatar = JSON.parse(row.actor_avatar || '{}'); } catch {}
    const reactions = byPost.get(row.id) || {};
    const total = Object.values(reactions).reduce((a, b) => a + b, 0);
    const images = parseImages(row);
    const official = /^\[Official\]/.test(row.headline || '');
    const item = {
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
      official: official || row.actor_id === officialId,
      text: official ? String(row.headline).replace(/^\[Official\]\s*/, '') : (row.detail || ''),
      roomName: row.room_name || '',
      likes: total,
      reactions,
      myReaction: mine.get(row.id) || null,
      likedByMe: mine.has(row.id),
      imageUrl: images[0] || '',
      videoUrl: row.video_url || '',
      images,
      audience: row.audience || 'public',
      comments: comments.get(row.id) || 0,
      reposts: reposts.get(row.id) || 0,
      repostedByMe: myReposts.has(row.id),
      tips: tips.get(row.id) || 0,
      pinned: !!row.pinned,
      title: row.title || '',
      cardStyle: row.card_style || '',
      coverIndex: Math.min(Math.max(0, row.cover_index || 0), Math.max(0, images.length - 1)),
      imagesMeta: parseMeta(row.images_meta),
      place: row.place || '',
      placeId: row.place_id || null,
      placeInfo: row.place_id ? placeMap.get(row.place_id) || null : null,
      event: eventMap.get(row.event_id) || null,
      gift: giftMap.get(row.gift_id) || null,
      tags: tagMap.get(row.id) || [],
      saves: saveCount.get(row.id) || 0,
      savedByMe: mySaves.has(row.id),
      views: viewCount.get(row.id) || 0,
      editedAt: row.edited_at || null,
      createdAt: row.created_at,
      repostOf: row.repost_of || null,
      original: null,
    };
    if (row.repost_of) item.original = originals.get(row.repost_of) || { id: row.repost_of, missing: true };
    return item;
  });
}

export const hydrateBuzzRow = (row, viewerId = 0) => hydrateMany([row], viewerId)[0];

// ---- visibility ----------------------------------------------------------------------------------------
// public: anyone · followers: author + followers + friends · friends: author + friends · private: author only.
function visibilitySql(viewer, alias = 'b') {
  const vid = viewer?.id || 0;
  if (can(viewer, 'content.moderate')) return { sql: '1 = 1', params: [] };
  return {
    sql: `(${alias}.hidden = 0 OR ${alias}.actor_id = ${Number(vid)}) AND (${alias}.actor_id = ? OR (
        ${alias}.audience IN ('public', '') OR ${alias}.audience IS NULL
        OR (${alias}.audience = 'followers' AND (
              EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = ${alias}.actor_id)
              OR EXISTS (SELECT 1 FROM friendships fr WHERE fr.status = 'accepted'
                         AND ((fr.requester_id = ? AND fr.addressee_id = ${alias}.actor_id) OR (fr.requester_id = ${alias}.actor_id AND fr.addressee_id = ?)))))
        OR (${alias}.audience = 'friends' AND EXISTS (SELECT 1 FROM friendships fr WHERE fr.status = 'accepted'
                         AND ((fr.requester_id = ? AND fr.addressee_id = ${alias}.actor_id) OR (fr.requester_id = ${alias}.actor_id AND fr.addressee_id = ?))))
      ))
      AND ${alias}.actor_id NOT IN (SELECT blocked_user_id FROM user_blocks WHERE user_id = ?)
      AND ${alias}.actor_id NOT IN (SELECT user_id FROM user_blocks WHERE blocked_user_id = ?)`,
    params: [vid, vid, vid, vid, vid, vid, vid, vid],
  };
}

export function visibleBuzz(buzzId, user) {
  const row = db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(buzzId);
  if (!row) return null;
  if (row.actor_id === user.id || can(user, 'content.moderate')) return row;
  const v = visibilitySql(user);
  return db.prepare(`SELECT b.* FROM buzz_feed b WHERE b.id = ? AND ${v.sql}`).get(buzzId, ...v.params) || null;
}

// ---- mentions ------------------------------------------------------------------------------------------
function notifyMentions(text, user, buzzId, where) {
  const names = [...new Set([...String(text || '').matchAll(/@([A-Za-z0-9_]{2,24})/g)].map((m) => m[1].toLowerCase()))].slice(0, 8);
  for (const name of names) {
    const u = db.prepare('SELECT id, username, is_bot FROM users WHERE username = ? COLLATE NOCASE').get(name);
    if (!u || u.id === user.id || u.is_bot || isBlockedEitherWay(user.id, u.id)) continue;
    pushAlert(u.id, 'mention', {
      fromId: user.id,
      fromName: user.username,
      buzzId,
      message: `📣 @${user.username} mentioned you in ${where}: "${String(text).slice(0, 60)}"`,
    });
  }
}

// ---- posting -------------------------------------------------------------------------------------------
function emitNew(item, authorId) {
  if (item.audience === 'public') return io?.emit('buzz:new', item);
  const audience = new Set([authorId]);
  if (item.audience === 'followers') followerIds(authorId).forEach((i) => audience.add(i));
  if (item.audience === 'followers' || item.audience === 'friends') friendIds(authorId).forEach((i) => audience.add(i));
  for (const id of audience) io?.to(`user:${id}`).emit('buzz:new', item);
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
  images = null,
  videoUrl = '',
  audience = 'public',
  repostOf = null,
  title = '',
  coverIndex = 0,
  imagesMeta = null,
  place = '',
  placeId = 0,
  cardStyle = '',
  eventId = 0,
  giftId = 0,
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
    const pics = (Array.isArray(images) && images.length ? images : imageUrl ? [imageUrl] : []).slice(0, MAX_PHOTOS);

    const info = db
      .prepare(
        `INSERT INTO buzz_feed
         (kind, actor_id, actor_name, actor_role, actor_avatar, actor_frame, target_id, target_name, icon, headline, detail, amount, room_name, image_url, audience, repost_of, images_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        String(detail || '').slice(0, kind === 'post' ? POST_MAX : 280),
        Math.max(0, Math.floor(Number(amount) || 0)),
        String(rName).slice(0, 60),
        pics[0] || '',
        AUDIENCES.includes(audience) ? audience : 'public',
        repostOf || null,
        pics.length > 1 ? JSON.stringify(pics) : ''
      );
    if (videoUrl) db.prepare('UPDATE buzz_feed SET video_url = ? WHERE id = ?').run(videoUrl, info.lastInsertRowid);
    if (!pics.length && CARD_STYLES.includes(cardStyle)) db.prepare('UPDATE buzz_feed SET card_style = ? WHERE id = ?').run(cardStyle, info.lastInsertRowid);
    const meta = Array.isArray(imagesMeta)
      ? imagesMeta.slice(0, pics.length).map((m) => ({ w: Math.max(0, Math.min(10000, Math.round(Number(m?.w) || 0))), h: Math.max(0, Math.min(10000, Math.round(Number(m?.h) || 0))) }))
      : [];
    db.prepare('UPDATE buzz_feed SET title = ?, cover_index = ?, images_meta = ?, place = ? WHERE id = ?').run(
      String(title || '').trim().slice(0, TITLE_MAX),
      Math.min(Math.max(0, Math.floor(Number(coverIndex) || 0)), Math.max(0, pics.length - 1)),
      meta.length ? JSON.stringify(meta) : '',
      String(place || '').trim().slice(0, 40),
      info.lastInsertRowid
    );
    // Check-in: a real place from the map data. Its name is kept on the post so the label survives edits to the map.
    const pl = !repostOf && Number(placeId) > 0 ? rawPlace(placeId) : null;
    if (pl) db.prepare('UPDATE buzz_feed SET place_id = ?, place = ? WHERE id = ?').run(pl.id, pl.name.slice(0, 40), info.lastInsertRowid);
    if (giftId) db.prepare('UPDATE buzz_feed SET gift_id = ? WHERE id = ?').run(giftId, info.lastInsertRowid);
    if (eventId) db.prepare('UPDATE buzz_feed SET event_id = ? WHERE id = ?').run(eventId, info.lastInsertRowid);
    if (!repostOf) syncTags(Number(info.lastInsertRowid), detail, Number(u.id) > 0 ? u.id : 0);

    // Keep the table bounded; pinned posts and the newest 5000 stay.
    if (info.lastInsertRowid % 50 === 0) {
      db.prepare('DELETE FROM buzz_feed WHERE pinned = 0 AND id <= (SELECT id FROM buzz_feed ORDER BY id DESC LIMIT 1 OFFSET 5000)').run();
    }

    const row = db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(info.lastInsertRowid);
    const item = hydrateMany([row], u.id)[0];
    emitNew(item, u.id);
    if (detail) notifyMentions(detail, u, row.id, 'a post');
    return item;
  } catch (e) {
    console.warn('[buzz] failed to post:', e.message);
    return null;
  }
}

/** Posts from the app. Validates photos, audience and text; returns { item } or { error }. */
// Feed posts can be long; the feed folds anything past a few lines behind "See more".
const POST_MAX = 20000;
const MAX_PHOTOS = 10;
const TITLE_MAX = 40;

export function createPost(user, body = {}) {
  const text = String(body.text || '').trim().slice(0, POST_MAX);
  const rawImages = Array.isArray(body.images) ? body.images : body.imageUrl ? [body.imageUrl] : [];
  const images = rawImages.map((u) => ownPhotoUrl(u, user.id)).filter(Boolean).slice(0, MAX_PHOTOS);
  const videoUrl = ''; // video sharing is switched off
  const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
  let event = null;
  if (Number(body.eventId) > 0) {
    event = db.prepare("SELECT id, title, organizer_id FROM events WHERE id = ? AND status = 'published'").get(Number(body.eventId));
    if (!event) return { error: 'That event is not available.' };
  }
  let gift = null;
  if (Number(body.giftId) > 0) {
    gift = giftCard(body.giftId);
    if (!gift || (gift.fromId !== user.id && gift.toId !== user.id)) return { error: 'You can only post gifts you sent or received.' };
  }
  // Sharing an event or a gift needs no words of its own.
  if (!event && !gift && !images.length && !videoUrl && text.length < 2 && title.length < 2) return { error: 'Write at least 2 characters or add a photo.' };
  const audience = AUDIENCES.includes(body.audience) ? body.audience : 'public';
  const item = postBuzz({
    kind: 'post',
    actor: user,
    icon: videoUrl ? '🎬' : images.length ? '📸' : '📣',
    videoUrl,
    headline: videoUrl ? `@${user.username} shared a video` : images.length ? `@${user.username} shared ${images.length > 1 ? 'photos' : 'a photo'}` : `@${user.username} buzzed`,
    detail: text,
    images,
    audience,
    title,
    coverIndex: body.coverIndex,
    imagesMeta: body.imagesMeta,
    place: body.place,
    placeId: body.placeId,
    cardStyle: String(body.cardStyle || ''),
    eventId: event?.id || 0,
    giftId: gift?.id || 0,
  });
  if (item && event && audience === 'public' && event.organizer_id !== user.id && !isBlockedEitherWay(user.id, event.organizer_id)) {
    pushAlert(event.organizer_id, 'event', { message: `📝 @${user.username} posted about ${event.title}`, eventId: event.id });
  }
  if (item) awardXpOnce(user.id, 5, `posted #${item.id}`);
  return item ? { item } : { error: 'Could not post right now.' };
}

// ---- feeds ---------------------------------------------------------------------------------------------
export function listBuzz({ filter = 'all', limit = 50, viewer = null, tag = '', before = 0, offset = 0, placeId = 0, eventId = 0 } = {}) {
  const lim = Math.min(80, Math.max(5, Number(limit) || 50));
  // A tag page is always newest-first; ranked and nearby feeds only apply without a tag.
  const tagged = !!cleanTagName(tag) || Number(placeId) > 0 || Number(eventId) > 0;
  if (!tagged && (filter === 'foryou' || filter === 'explore')) return listForYou({ viewer, limit: lim, offset });
  if (!tagged && filter === 'nearby') return listNearby({ viewer, limit: lim, before });
  const vid = viewer?.id || 0;
  const v = visibilitySql(viewer);
  const where = [v.sql, "b.kind = 'post'"];
  const params = [...v.params];
  if (before) { where.push('b.id < ?'); params.push(Number(before)); }
  // Muted people are hidden from the feed (their profile still opens).
  where.push('b.actor_id NOT IN (SELECT muted_user_id FROM user_mutes WHERE user_id = ?)');
  params.push(vid);
  // "Not interested" posts stay off the feeds; tag and place pages still list them.
  if (!tagged) { where.push('b.id NOT IN (SELECT buzz_id FROM buzz_hidden WHERE user_id = ?)'); params.push(vid); }
  if (filter === 'photos') where.push("b.image_url != ''");
  if (filter === 'tags') {
    where.push('b.id IN (SELECT pt.buzz_id FROM post_tags pt JOIN tag_follows tf ON tf.tag_id = pt.tag_id WHERE tf.user_id = ?)');
    params.push(vid);
  }
  if (filter === 'following') {
    where.push('(b.actor_id = ? OR b.actor_id IN (SELECT followee_id FROM follows WHERE follower_id = ?))');
    params.push(vid, vid);
  }
  if (filter === 'friends') {
    where.push(`(b.actor_id = ? OR b.actor_id IN (SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END
                 FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)))`);
    params.push(vid, vid, vid, vid);
  }
  if (Number(placeId) > 0) { where.push('b.place_id = ?'); params.push(Number(placeId)); }
  if (Number(eventId) > 0) { where.push('b.event_id = ?'); params.push(Number(eventId)); }
  const cleanTagLc = cleanTagName(tag);
  if (cleanTagLc) {
    where.push('b.id IN (SELECT pt.buzz_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.name = ? AND t.is_banned = 0)');
    params.push(cleanTagLc);
  }
  // Only mivoo's newest post is pinned to the top; everything else, older official posts included, is newest first.
  const top = db.prepare(
    `SELECT id FROM buzz_feed WHERE kind = 'post' AND audience = 'public' AND (actor_id = ? OR headline LIKE '[Official]%') ORDER BY id DESC LIMIT 1`
  ).get(officialId)?.id || 0;
  if (before) { where.push('b.id != ?'); params.push(top); }
  const rows = db.prepare(
    `SELECT b.* FROM buzz_feed b WHERE ${where.join(' AND ')}
     ORDER BY (b.id = ?) DESC, b.id DESC LIMIT ?`
  ).all(...params, top, lim);
  return hydrateMany(rows, vid).map((it) => (it.id === top ? { ...it, pinned: true } : it));
}

// One person's posts and reposts (their profile). Pinned first. Respects each post's audience.
export function listUserPosts({ userId, viewer, limit = 30 }) {
  const lim = Math.min(60, Math.max(5, Number(limit) || 30));
  const v = visibilitySql(viewer);
  const rows = db.prepare(
    `SELECT b.* FROM buzz_feed b WHERE b.kind = 'post' AND b.actor_id = ? AND ${v.sql}
     ORDER BY b.pinned DESC, b.id DESC LIMIT ?`
  ).all(userId, ...v.params, lim);
  return hydrateMany(rows, viewer?.id || 0);
}

export function getPost(buzzId, viewer) {
  const row = visibleBuzz(buzzId, viewer);
  return row ? hydrateMany([row], viewer.id)[0] : null;
}

// ---- manage own posts ----------------------------------------------------------------------------------
function dropPost(id) {
  const reposts = db.prepare('SELECT id FROM buzz_feed WHERE repost_of = ?').all(id);
  for (const r of reposts) io?.emit('buzz:delete', { id: r.id });
  db.prepare('DELETE FROM buzz_feed WHERE repost_of = ?').run(id);
  db.prepare('DELETE FROM buzz_feed WHERE id = ?').run(id);
  io?.emit('buzz:delete', { id });
}

export function deleteBuzzPost(buzzId, user) {
  const row = db.prepare('SELECT id, actor_id FROM buzz_feed WHERE id = ?').get(buzzId);
  if (!row) return { error: 'Post not found', status: 404 };
  if (row.actor_id !== user.id && !can(user, 'content.moderate')) return { error: 'You can only delete your own posts', status: 403 };
  dropPost(buzzId);
  return { ok: true };
}

export function editPost(buzzId, user, body = {}) {
  const row = db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(buzzId);
  if (!row || row.actor_id !== user.id) return { error: 'You can only edit your own posts', status: 403 };
  const sets = [];
  const vals = [];
  let textChanged = null;
  if (body.text !== undefined) {
    const age = Date.now() - new Date(`${row.created_at}Z`).getTime();
    if (age > EDIT_WINDOW_MS) return { error: 'Posts can only be edited within 15 minutes.', status: 400 };
    const text = String(body.text || '').trim().slice(0, POST_MAX);
    if (!text && !row.image_url && !row.repost_of) return { error: 'A post needs some text or a photo.', status: 400 };
    sets.push('detail = ?', "edited_at = datetime('now')");
    vals.push(text);
    textChanged = text;
  }
  if (body.title !== undefined) {
    sets.push('title = ?');
    vals.push(String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX));
  }
  if (body.audience !== undefined) {
    if (!AUDIENCES.includes(body.audience)) return { error: 'Unknown audience', status: 400 };
    sets.push('audience = ?');
    vals.push(body.audience);
  }
  if (!sets.length) return { error: 'Nothing to change', status: 400 };
  db.prepare(`UPDATE buzz_feed SET ${sets.join(', ')} WHERE id = ?`).run(...vals, buzzId);
  if (textChanged !== null && !row.repost_of) syncTags(buzzId, textChanged, user.id);
  const item = hydrateMany([db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(buzzId)], user.id)[0];
  io?.emit('buzz:edit', { id: buzzId, text: item.text, editedAt: item.editedAt, audience: item.audience });
  return { ok: true, item };
}

export function togglePin(buzzId, user) {
  const row = db.prepare('SELECT id, actor_id, pinned FROM buzz_feed WHERE id = ?').get(buzzId);
  if (!row || row.actor_id !== user.id) return { error: 'You can only pin your own posts', status: 403 };
  if (row.pinned) {
    db.prepare('UPDATE buzz_feed SET pinned = 0 WHERE id = ?').run(buzzId);
    return { ok: true, pinned: false };
  }
  db.prepare('UPDATE buzz_feed SET pinned = 0 WHERE actor_id = ?').run(user.id);
  db.prepare('UPDATE buzz_feed SET pinned = 1 WHERE id = ?').run(buzzId);
  return { ok: true, pinned: true };
}

// ---- reactions -----------------------------------------------------------------------------------------
function reactionSummary(buzzId) {
  const rows = db.prepare('SELECT emoji, COUNT(*) c FROM buzz_reactions WHERE buzz_id = ? GROUP BY emoji').all(buzzId);
  const reactions = {};
  let total = 0;
  for (const r of rows) { reactions[r.emoji] = r.c; total += r.c; }
  return { reactions, likes: total };
}

/** Set, change or (same emoji again) remove the viewer's reaction. */
export function reactToBuzz(buzzId, userId, emoji = '❤️') {
  if (!REACTIONS.includes(emoji)) return { error: 'Unknown reaction' };
  const row = db.prepare('SELECT id, actor_id, headline, detail FROM buzz_feed WHERE id = ?').get(buzzId);
  if (!row) return null;
  const current = db.prepare('SELECT emoji FROM buzz_reactions WHERE buzz_id = ? AND user_id = ?').get(buzzId, userId);
  let myReaction = emoji;
  if (current?.emoji === emoji) {
    db.prepare('DELETE FROM buzz_reactions WHERE buzz_id = ? AND user_id = ?').run(buzzId, userId);
    myReaction = null;
  } else {
    db.prepare(
      `INSERT INTO buzz_reactions (buzz_id, user_id, emoji) VALUES (?, ?, ?)
       ON CONFLICT(buzz_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = datetime('now')`
    ).run(buzzId, userId, emoji);
    if (!current && row.actor_id && row.actor_id !== userId) {
      const me = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
      if (me) {
        pushAlert(row.actor_id, 'buzz_like', {
          fromId: userId,
          fromName: me.username,
          buzzId,
          emoji,
          message: `${emoji} @${me.username} reacted to your post: "${String(row.detail || row.headline || '').slice(0, 60)}"`,
        });
      }
    }
  }
  const sum = reactionSummary(buzzId);
  db.prepare('UPDATE buzz_feed SET likes = ? WHERE id = ?').run(sum.likes, buzzId);
  io?.emit('buzz:like', { id: buzzId, likes: sum.likes });
  io?.emit('buzz:react', { id: buzzId, ...sum });
  return { id: buzzId, ...sum, myReaction, likedByMe: !!myReaction };
}

/** Old clients: a plain like toggles the ❤️ reaction (any other reaction is cleared). */
export function toggleBuzzLike(buzzId, userId) {
  const current = db.prepare('SELECT emoji FROM buzz_reactions WHERE buzz_id = ? AND user_id = ?').get(buzzId, userId);
  if (current && current.emoji !== '❤️') db.prepare('DELETE FROM buzz_reactions WHERE buzz_id = ? AND user_id = ?').run(buzzId, userId);
  return reactToBuzz(buzzId, userId, '❤️');
}

export function listReactors(buzzId) {
  return db.prepare(
    `SELECT r.emoji, u.id AS userId, u.username, u.role, u.avatar, u.active_frame AS activeFrame
     FROM buzz_reactions r JOIN users u ON u.id = r.user_id WHERE r.buzz_id = ? ORDER BY r.created_at DESC LIMIT 300`
  ).all(buzzId).map((r) => {
    let avatar = {};
    try { avatar = JSON.parse(r.avatar || '{}'); } catch {}
    return { ...r, avatar };
  });
}

// ---- comments (one level of replies) -------------------------------------------------------------------
export function listComments(buzzId, viewerId = 0, sort = 'new') {
  const rows = db.prepare(
    `SELECT c.id, c.content, c.created_at AS createdAt, c.parent_id AS parentId,
            u.id AS userId, u.username, u.role, u.avatar, u.active_frame AS activeFrame,
            (SELECT COUNT(*) FROM buzz_comment_likes l WHERE l.comment_id = c.id) AS likes,
            EXISTS (SELECT 1 FROM buzz_comment_likes l WHERE l.comment_id = c.id AND l.user_id = ?) AS likedByMe,
            c.pinned AS pinned, (c.user_id = b.actor_id) AS isAuthor,
            (c.user_id != b.actor_id AND EXISTS (SELECT 1 FROM buzz_comment_likes a WHERE a.comment_id = c.id AND a.user_id = b.actor_id)) AS authorLiked
     FROM buzz_comments c JOIN users u ON u.id = c.user_id JOIN buzz_feed b ON b.id = c.buzz_id
     WHERE c.buzz_id = ? ORDER BY c.id ASC LIMIT 400`
  ).all(viewerId, buzzId);
  const list = rows.map((r) => {
    let avatar = {};
    try { avatar = JSON.parse(r.avatar || '{}'); } catch {}
    return { ...r, avatar, likedByMe: !!r.likedByMe, pinned: !!r.pinned, isAuthor: !!r.isAuthor, authorLiked: !!r.authorLiked };
  });
  // The pinned comment always leads; "top" then orders top-level comments by likes. Replies keep their order after them.
  const topLevel = list.filter((c) => !c.parentId)
    .sort((x, y) => (y.pinned - x.pinned) || (sort === 'top' ? (y.likes - x.likes) : 0) || (x.id - y.id));
  return [...topLevel, ...list.filter((c) => c.parentId)];
}

/** Only the post's author can pin, and only one top-level comment at a time. */
export function pinComment(commentId, user) {
  const c = db.prepare('SELECT c.*, b.actor_id AS post_author FROM buzz_comments c JOIN buzz_feed b ON b.id = c.buzz_id WHERE c.id = ?').get(commentId);
  if (!c) return { error: 'Comment not found', status: 404 };
  if (c.post_author !== user.id) return { error: 'Only the post author can pin a comment', status: 403 };
  if (c.parent_id) return { error: 'Only a top-level comment can be pinned', status: 400 };
  if (c.pinned) {
    db.prepare('UPDATE buzz_comments SET pinned = 0 WHERE id = ?').run(commentId);
    return { ok: true, pinned: false };
  }
  db.prepare('UPDATE buzz_comments SET pinned = 0 WHERE buzz_id = ?').run(c.buzz_id);
  db.prepare('UPDATE buzz_comments SET pinned = 1 WHERE id = ?').run(commentId);
  return { ok: true, pinned: true };
}

export function addComment(buzzRow, user, content, parentId = null) {
  let parent = null;
  if (parentId) {
    parent = db.prepare('SELECT * FROM buzz_comments WHERE id = ? AND buzz_id = ?').get(Number(parentId), buzzRow.id);
    if (!parent) return { error: 'The comment you are replying to is gone.' };
    // Replies stay one level deep: replying to a reply lands under the same top comment.
    if (parent.parent_id) {
      const top = db.prepare('SELECT * FROM buzz_comments WHERE id = ?').get(parent.parent_id);
      const replied = db.prepare('SELECT username FROM users WHERE id = ?').get(parent.user_id);
      if (replied && !new RegExp(`@${replied.username}\\b`, 'i').test(content)) content = `@${replied.username} ${content}`.slice(0, 220);
      if (top) parent = { ...top, _repliedTo: parent.user_id };
    }
  }
  const info = db.prepare('INSERT INTO buzz_comments (buzz_id, user_id, content, parent_id) VALUES (?, ?, ?, ?)')
    .run(buzzRow.id, user.id, content, parent ? parent.id : null);
  const comments = db.prepare('SELECT COUNT(*) c FROM buzz_comments WHERE buzz_id = ?').get(buzzRow.id).c;
  io?.emit('buzz:comment', { id: buzzRow.id, comments });
  const notified = new Set([user.id]);
  const note = (toId, message) => {
    if (!toId || notified.has(toId)) return;
    notified.add(toId);
    pushAlert(toId, 'buzz_comment', { fromId: user.id, fromName: user.username, buzzId: buzzRow.id, commentId: Number(info.lastInsertRowid), message });
  };
  if (parent) note(parent._repliedTo || parent.user_id, `↩️ @${user.username} replied to your comment: "${content.slice(0, 60)}"`);
  awardXpOnce(user.id, 2, `commented on #${buzzRow.id}`);
  note(buzzRow.actor_id, `💬 @${user.username} commented on your post: "${content.slice(0, 60)}"`);
  notifyMentions(content, user, buzzRow.id, 'a comment');
  return { id: Number(info.lastInsertRowid), count: comments };
}

export function toggleCommentLike(commentId, userId) {
  const c = db.prepare('SELECT id, user_id, buzz_id, content FROM buzz_comments WHERE id = ?').get(commentId);
  if (!c) return null;
  const had = db.prepare('SELECT 1 FROM buzz_comment_likes WHERE comment_id = ? AND user_id = ?').get(commentId, userId);
  if (had) db.prepare('DELETE FROM buzz_comment_likes WHERE comment_id = ? AND user_id = ?').run(commentId, userId);
  else {
    db.prepare('INSERT INTO buzz_comment_likes (comment_id, user_id) VALUES (?, ?)').run(commentId, userId);
    if (c.user_id !== userId) {
      const me = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
      if (me) pushAlert(c.user_id, 'buzz_like', { fromId: userId, fromName: me.username, buzzId: c.buzz_id, message: `❤️ @${me.username} liked your comment: "${c.content.slice(0, 60)}"` });
    }
  }
  const likes = db.prepare('SELECT COUNT(*) c FROM buzz_comment_likes WHERE comment_id = ?').get(commentId).c;
  return { id: commentId, likes, likedByMe: !had };
}

export function deleteComment(commentId, user) {
  const c = db.prepare('SELECT c.*, b.actor_id AS post_author FROM buzz_comments c JOIN buzz_feed b ON b.id = c.buzz_id WHERE c.id = ?').get(commentId);
  if (!c) return { error: 'Comment not found', status: 404 };
  if (c.user_id !== user.id && c.post_author !== user.id && !can(user, 'content.moderate')) return { error: 'You can only delete your own comments', status: 403 };
  db.prepare('DELETE FROM buzz_comments WHERE parent_id = ?').run(commentId);
  db.prepare('DELETE FROM buzz_comments WHERE id = ?').run(commentId);
  const comments = db.prepare('SELECT COUNT(*) c FROM buzz_comments WHERE buzz_id = ?').get(c.buzz_id).c;
  io?.emit('buzz:comment', { id: c.buzz_id, comments });
  return { ok: true, count: comments };
}

// ---- repost --------------------------------------------------------------------------------------------
export function repost(buzzId, user, body = {}) {
  let orig = visibleBuzz(buzzId, user);
  if (!orig) return { error: 'Post not found', status: 404 };
  if (orig.repost_of) orig = db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(orig.repost_of);
  if (!orig) return { error: 'Post not found', status: 404 };
  if ((orig.audience || 'public') !== 'public') return { error: 'Only public posts can be reposted.', status: 403 };
  if (orig.actor_id === user.id) return { error: "You can't repost your own post.", status: 400 };
  if (isBlockedEitherWay(user.id, orig.actor_id)) return { error: 'You can’t repost this post.', status: 403 };
  if (db.prepare('SELECT 1 FROM buzz_feed WHERE actor_id = ? AND repost_of = ?').get(user.id, orig.id)) {
    return { error: 'You already reposted this.', status: 409 };
  }
  const text = String(body.text || '').trim().slice(0, POST_MAX);
  const item = postBuzz({
    kind: 'post',
    actor: user,
    icon: '🔁',
    headline: `@${user.username} reposted`,
    detail: text,
    audience: AUDIENCES.includes(body.audience) && body.audience !== 'private' ? body.audience : 'public',
    repostOf: orig.id,
  });
  if (!item) return { error: 'Could not repost right now.', status: 500 };
  if (orig.actor_id && orig.actor_id !== user.id) {
    pushAlert(orig.actor_id, 'buzz_repost', {
      fromId: user.id,
      fromName: user.username,
      buzzId: orig.id,
      message: `🔁 @${user.username} reposted your post`,
    });
  }
  io?.emit('buzz:comment', { id: orig.id, comments: db.prepare('SELECT COUNT(*) c FROM buzz_comments WHERE buzz_id = ?').get(orig.id).c });
  return { ok: true, item };
}

export function undoRepost(buzzId, user) {
  let orig = db.prepare('SELECT id, repost_of FROM buzz_feed WHERE id = ?').get(buzzId);
  if (orig?.repost_of) orig = { id: orig.repost_of };
  if (!orig) return { error: 'Post not found', status: 404 };
  const mine = db.prepare('SELECT id FROM buzz_feed WHERE actor_id = ? AND repost_of = ?').get(user.id, orig.id);
  if (!mine) return { error: 'You have not reposted this.', status: 404 };
  dropPost(mine.id);
  return { ok: true };
}

// ---- tips (a gift sent to the author, tied to the post) ------------------------------------------------
export function tipPost(buzzId, user, code) {
  const row = visibleBuzz(buzzId, user);
  if (!row) return { error: 'Post not found', status: 404 };
  if (row.actor_id === user.id) return { error: "You can't tip your own post.", status: 400 };
  const res = sendGiftDirect({ roomId: null, sender: user, recipientId: row.actor_id, code, message: 'Loved your post!' });
  if (res.error) return { error: res.error, status: 400 };
  db.prepare('INSERT INTO buzz_tips (buzz_id, from_id, gift_code) VALUES (?, ?, ?)').run(buzzId, user.id, String(code));
  const tips = db.prepare('SELECT COUNT(*) c FROM buzz_tips WHERE buzz_id = ?').get(buzzId).c;
  io?.emit('buzz:tip', { id: buzzId, tips });
  return { ok: true, tips, mikCredit: res.mikCredit };
}

/** Who sent which gift on a post, newest first. */
export function listTips(buzzId, user) {
  if (!visibleBuzz(buzzId, user)) return { error: 'Post not found', status: 404 };
  const rows = db.prepare(`SELECT t.gift_code, u.* FROM buzz_tips t
    JOIN users u ON u.id = t.from_id WHERE t.buzz_id = ? ORDER BY t.rowid DESC LIMIT 100`).all(buzzId);
  return {
    tips: rows.map((r) => {
      const p = publicUser(r);
      const g = GIFTS[r.gift_code] || {};
      return { userId: p.id, username: p.username, avatar: p.avatar, activeFrame: p.activeFrame, gift: g.name || 'Gift', icon: g.icon || '🎁' };
    }),
  };
}

// ---- reports -------------------------------------------------------------------------------------------
export function reportContent(kind, targetId, user, { reason, note = '' } = {}) {
  if (!REPORT_REASONS.includes(reason)) return { error: 'Choose a reason for the report.', status: 400 };
  if (kind === 'post') {
    const row = visibleBuzz(targetId, user);
    if (!row) return { error: 'Post not found', status: 404 };
    if (row.actor_id === user.id) return { error: "You can't report your own post.", status: 400 };
  } else {
    const c = db.prepare('SELECT user_id FROM buzz_comments WHERE id = ?').get(targetId);
    if (!c) return { error: 'Comment not found', status: 404 };
    if (c.user_id === user.id) return { error: "You can't report your own comment.", status: 400 };
  }
  const info = db.prepare(
    'INSERT OR IGNORE INTO content_reports (kind, target_id, reporter_id, reason, note) VALUES (?, ?, ?, ?, ?)'
  ).run(kind, targetId, user.id, reason, String(note || '').slice(0, 200));
  if (info.changes) afterReport(kind, targetId, reason);
  return { ok: true, already: info.changes === 0 };
}

export function listReports(status = 'open') {
  const rows = db.prepare(
    `SELECT r.*, ru.username AS reporterName FROM content_reports r JOIN users ru ON ru.id = r.reporter_id
     WHERE r.status = ? ORDER BY r.id DESC LIMIT 200`
  ).all(status);
  return rows.map((r) => {
    let preview = '';
    let author = '';
    if (!['post', 'comment'].includes(r.kind)) {
      const owner = r.kind === 'story' ? db.prepare('SELECT user_id id FROM stories WHERE id = ?').get(r.target_id)?.id
        : r.kind === 'event' ? db.prepare('SELECT organizer_id id FROM events WHERE id = ?').get(r.target_id)?.id : r.target_id;
      author = db.prepare('SELECT username FROM users WHERE id = ?').get(owner || 0)?.username || '';
      preview = r.note;
    } else if (r.kind === 'post') {
      const p = db.prepare('SELECT actor_name, detail, headline FROM buzz_feed WHERE id = ?').get(r.target_id);
      preview = p ? (p.detail || p.headline) : '(deleted)';
      author = p?.actor_name || '';
    } else {
      const c = db.prepare('SELECT c.content, u.username FROM buzz_comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?').get(r.target_id);
      preview = c ? c.content : '(deleted)';
      author = c?.username || '';
    }
    return { id: r.id, kind: r.kind, targetId: r.target_id, reason: r.reason, note: r.note, status: r.status, reporterName: r.reporterName, author, preview, createdAt: r.created_at };
  });
}

export function resolveReport(reportId, action, admin) {
  const r = db.prepare('SELECT * FROM content_reports WHERE id = ?').get(reportId);
  if (!r) return { error: 'Report not found', status: 404 };
  if (action === 'remove') {
    if (r.kind !== 'post' && r.kind !== 'comment') return { error: 'There is no post to remove here.', status: 400 };
    if (r.kind === 'post') dropPost(r.target_id);
    else {
      const c = db.prepare('SELECT buzz_id FROM buzz_comments WHERE id = ?').get(r.target_id);
      db.prepare('DELETE FROM buzz_comments WHERE parent_id = ?').run(r.target_id);
      db.prepare('DELETE FROM buzz_comments WHERE id = ?').run(r.target_id);
      if (c) io?.emit('buzz:comment', { id: c.buzz_id, comments: db.prepare('SELECT COUNT(*) c FROM buzz_comments WHERE buzz_id = ?').get(c.buzz_id).c });
    }
    db.prepare("UPDATE content_reports SET status = 'removed', resolved_by = ? WHERE kind = ? AND target_id = ?").run(admin.username, r.kind, r.target_id);
  } else {
    db.prepare("UPDATE content_reports SET status = 'dismissed', resolved_by = ? WHERE kind = ? AND target_id = ?").run(admin.username, r.kind, r.target_id);
  }
  return { ok: true };
}


// ---- discovery feeds ---------------------------------------------------------------------------------
function feedBase(viewer) {
  const v = visibilitySql(viewer);
  return {
    where: [v.sql, "b.kind = 'post'", 'b.actor_id NOT IN (SELECT muted_user_id FROM user_mutes WHERE user_id = ?)',
      'b.id NOT IN (SELECT buzz_id FROM buzz_hidden WHERE user_id = ?)'],
    params: [...v.params, viewer?.id || 0, viewer?.id || 0],
  };
}

/** "For You": recency decay + reactions + comments x2 + saves x3 + shares x3, with a small boost for tags and authors the viewer engages with. */
export function listForYou({ viewer = null, limit = 30, offset = 0 } = {}) {
  const vid = viewer?.id || 0;
  const base = feedBase(viewer);
  const rows = db.prepare(
    `SELECT b.*,
       (SELECT COUNT(*) FROM buzz_reactions r WHERE r.buzz_id = b.id) AS n_r,
       (SELECT COUNT(*) FROM buzz_comments c WHERE c.buzz_id = b.id) AS n_c,
       (SELECT COUNT(*) FROM collection_items ci WHERE ci.buzz_id = b.id) AS n_s,
       (SELECT COUNT(*) FROM buzz_shares sh WHERE sh.buzz_id = b.id) AS n_sh
     FROM buzz_feed b WHERE ${base.where.join(' AND ')} AND b.repost_of IS NULL AND b.actor_id != ?
       AND b.audience IN ('public', '') AND b.created_at >= datetime('now', '-14 days')
     ORDER BY b.id DESC LIMIT 400`
  ).all(...base.params, vid);
  const mine = new Set(
    vid
      ? db.prepare(
        `SELECT DISTINCT pt.tag_id FROM post_tags pt WHERE pt.buzz_id IN (
           SELECT buzz_id FROM buzz_reactions WHERE user_id = ?
           UNION SELECT i.buzz_id FROM collection_items i JOIN collections c ON c.id = i.collection_id WHERE c.user_id = ?)`
      ).all(vid, vid).map((r) => r.tag_id)
      : []
  );
  const follows = new Set(vid ? db.prepare('SELECT followee_id FROM follows WHERE follower_id = ?').all(vid).map((r) => r.followee_id) : []);
  // Authors whose posts were marked "Not interested" rank lower.
  const cooled = new Set(vid ? db.prepare('SELECT DISTINCT p.actor_id FROM buzz_hidden h JOIN buzz_feed p ON p.id = h.buzz_id WHERE h.user_id = ?').all(vid).map((r) => r.actor_id) : []);
  const tagIdsByPost = new Map();
  if (mine.size && rows.length) {
    const ids = rows.map((r) => r.id);
    for (const r of db.prepare(`SELECT buzz_id, tag_id FROM post_tags WHERE buzz_id IN (${marks(ids)})`).all(...ids)) {
      if (!tagIdsByPost.has(r.buzz_id)) tagIdsByPost.set(r.buzz_id, []);
      tagIdsByPost.get(r.buzz_id).push(r.tag_id);
    }
  }
  const now = Date.now();
  const scored = rows.map((r) => {
    const ageH = Math.max(0, (now - new Date(`${r.created_at}Z`).getTime()) / 3600000);
    const engage = 1 + r.n_r + r.n_c * 2 + r.n_s * 3 + r.n_sh * 3;
    const matches = (tagIdsByPost.get(r.id) || []).filter((t) => mine.has(t)).length;
    const boost = (1 + 0.25 * Math.min(3, matches)) * (follows.has(r.actor_id) ? 1.3 : 1) * (cooled.has(r.actor_id) ? 0.4 : 1);
    return { r, score: engage * Math.pow(0.5, ageH / 36) * boost };
  });
  scored.sort((a, b) => b.score - a.score || b.r.id - a.r.id);
  const page = scored.slice(Math.max(0, Number(offset) || 0), Math.max(0, Number(offset) || 0) + limit).map((x) => x.r);
  return hydrateMany(page, vid);
}

/** Nearby: posts by people in the viewer's city (or country when no city), or tagged with that place. Never exact coordinates. */
export function listNearby({ viewer = null, limit = 30, before = 0 } = {}) {
  const vid = viewer?.id || 0;
  const me = db.prepare('SELECT geo_city, geo_country_code FROM users WHERE id = ?').get(vid) || {};
  const city = String(me.geo_city || '').trim();
  const cc = String(me.geo_country_code || '').trim();
  if (!city && !cc) return [];
  const base = feedBase(viewer);
  const where = [...base.where, "b.audience IN ('public', '')"];
  const params = [...base.params];
  if (city) {
    where.push("(lower(u.geo_city) = lower(?) OR lower(b.place) LIKE '%' || lower(?) || '%')");
    params.push(city, city);
  } else {
    where.push('u.geo_country_code = ?');
    params.push(cc);
  }
  if (before) { where.push('b.id < ?'); params.push(Number(before)); }
  const rows = db.prepare(
    `SELECT b.* FROM buzz_feed b JOIN users u ON u.id = b.actor_id WHERE ${where.join(' AND ')} AND b.repost_of IS NULL
     ORDER BY b.id DESC LIMIT ?`
  ).all(...params, limit);
  return hydrateMany(rows, vid);
}

/** Posts matching a search, passing the same visibility rules as the feed. */
export function searchPosts(q, viewer, { before = 0, limit = 20 } = {}) {
  const query = String(q || '').trim();
  if (!query) return [];
  const base = feedBase(viewer);
  const lim = Math.min(50, Math.max(1, Number(limit) || 20));
  const extra = before ? ' AND b.id < ?' : '';
  const ep = before ? [Number(before)] : [];
  let rows = [];
  const fts = ftsQuery(query);
  if (fts) {
    try {
      rows = db.prepare(
        `SELECT b.* FROM buzz_fts f JOIN buzz_feed b ON b.id = f.rowid
         WHERE buzz_fts MATCH ? AND ${base.where.join(' AND ')}${extra} ORDER BY b.id DESC LIMIT ?`
      ).all(fts, ...base.params, ...ep, lim);
    } catch { rows = []; }
  }
  // Scripts the tokenizer splits badly (Devanagari, CJK) still match with a plain substring search.
  if (!rows.length) {
    const like = `%${query.replace(/[%_\\]/g, '\\$&')}%`;
    rows = db.prepare(
      `SELECT b.* FROM buzz_feed b WHERE ${base.where.join(' AND ')}${extra} AND (b.detail LIKE ? ESCAPE '\\' OR b.title LIKE ? ESCAPE '\\')
       ORDER BY b.id DESC LIMIT ?`
    ).all(...base.params, ...ep, like, like, lim);
  }
  return hydrateMany(rows, viewer?.id || 0);
}

/** Posts in a collection. A private collection is only the owner's; items the viewer can no longer see are skipped. */
export function listCollectionPosts(collectionId, viewer, { before = 0, limit = 30 } = {}) {
  const c = db.prepare('SELECT * FROM collections WHERE id = ?').get(collectionId);
  if (!c || (c.user_id !== viewer.id && c.is_private)) return null;
  const v = visibilitySql(viewer);
  const rows = db.prepare(
    `SELECT b.*, i.created_at AS saved_at FROM collection_items i JOIN buzz_feed b ON b.id = i.buzz_id
     WHERE i.collection_id = ? AND ${v.sql}${before ? ' AND b.id < ?' : ''} ORDER BY b.id DESC LIMIT ?`
  ).all(collectionId, ...v.params, ...(before ? [Number(before)] : []), Math.min(60, limit));
  return { collection: { id: c.id, name: c.name, isPrivate: !!c.is_private, mine: c.user_id === viewer.id }, items: hydrateMany(rows, viewer.id) };
}

/** Posts the viewer opened, most recent first, still subject to visibility. */
export function listHistory(viewer, { limit = 40 } = {}) {
  const v = visibilitySql(viewer);
  const rows = db.prepare(
    `SELECT b.* FROM buzz_feed b JOIN (SELECT buzz_id, MAX(rowid) AS seen FROM buzz_views WHERE user_id = ? GROUP BY buzz_id) h ON h.buzz_id = b.id
     WHERE b.kind = 'post' AND ${v.sql} ORDER BY h.seen DESC LIMIT ?`
  ).all(viewer.id, ...v.params, Math.min(60, limit));
  return hydrateMany(rows, viewer.id);
}

/** Lean items for the two-column grid: cover, title, author and counts. */
export function toGridItem(it) {
  const meta = it.imagesMeta?.[it.coverIndex] || it.imagesMeta?.[0];
  const ratio = meta ? Math.min(4 / 3, Math.max(3 / 4, meta.w / meta.h)) : it.images.length ? 1 : 0;
  const firstLine = String(it.text || '').split('\n').find((l) => l.trim()) || '';
  return {
    id: it.id,
    title: it.title || firstLine.slice(0, 60),
    cover: it.images[it.coverIndex] || it.images[0] || it.event?.coverUrl || '',
    event: it.event,
    ratio: Math.round(ratio * 1000) / 1000,
    imageCount: it.images.length,
    text: it.images.length ? '' : String(it.text || (it.event ? `🎟️ ${it.event.title}` : it.gift ? `🎁 ${it.gift.name} · @${it.gift.from} → @${it.gift.to}` : '')).slice(0, 140),
    actorId: it.actorId, actorName: it.actorName, actorAvatar: it.actorAvatar, actorFrame: it.actorFrame,
    likes: it.likes, saves: it.saves, comments: it.comments, likedByMe: it.likedByMe, savedByMe: it.savedByMe,
    createdAt: it.createdAt, place: it.place, cardStyle: it.cardStyle,
  };
}

/** A profile's grid: a repost shows the post that was reposted. */
export function toProfileGridItem(it) {
  if (!it.repostOf) return { ...toGridItem(it), pinned: !!it.pinned };
  return it.original && !it.original.missing ? { ...toGridItem(it.original), reposted: true } : null;
}
export { recordView };
