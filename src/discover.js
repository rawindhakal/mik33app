// Discovery for the Buzz feed (RedNote-style): hashtags, search, trending, saves/collections, For You ranking,
// views and creator insights. Everything additive: new tables and columns only.
import { db, getSetting, setSetting } from './db.js';
import { officialId } from './social.js';

function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}
function ensureColumn(table, column, ddl) {
  if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

// ---- schema -------------------------------------------------------------------------------------------
ensureColumn('buzz_feed', 'title', "title TEXT DEFAULT ''");
ensureColumn('buzz_feed', 'cover_index', 'cover_index INTEGER DEFAULT 0');
ensureColumn('buzz_feed', 'images_meta', "images_meta TEXT DEFAULT ''");
ensureColumn('buzz_feed', 'place', "place TEXT DEFAULT ''");
ensureColumn('buzz_comments', 'pinned', 'pinned INTEGER DEFAULT 0');
ensureColumn('buzz_feed', 'card_style', "card_style TEXT DEFAULT ''");

db.exec(`
CREATE TABLE IF NOT EXISTS tags (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  display     TEXT NOT NULL,
  is_banned   INTEGER NOT NULL DEFAULT 0,
  room_id     INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  created_by  INTEGER,
  created_at  TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS post_tags (
  buzz_id INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (buzz_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_post_tags_tag ON post_tags(tag_id, buzz_id DESC);
CREATE TABLE IF NOT EXISTS tag_follows (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, tag_id)
);
CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_private INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, name)
);
CREATE TABLE IF NOT EXISTS collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  buzz_id INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (collection_id, buzz_id)
);
CREATE INDEX IF NOT EXISTS idx_collection_items_buzz ON collection_items(buzz_id);
CREATE TABLE IF NOT EXISTS buzz_views (
  buzz_id INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY (buzz_id, user_id, day)
);
CREATE TABLE IF NOT EXISTS buzz_hidden (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  buzz_id INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, buzz_id)
);
CREATE INDEX IF NOT EXISTS idx_buzz_views_user ON buzz_views(user_id, buzz_id);
CREATE TABLE IF NOT EXISTS buzz_shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  buzz_id INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS search_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER, q TEXT NOT NULL, results INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE VIRTUAL TABLE IF NOT EXISTS buzz_fts USING fts5(
  title, detail, content='buzz_feed', content_rowid='id', tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS buzz_fts_ai AFTER INSERT ON buzz_feed BEGIN
  INSERT INTO buzz_fts(rowid, title, detail) VALUES (new.id, new.title, new.detail);
END;
CREATE TRIGGER IF NOT EXISTS buzz_fts_ad AFTER DELETE ON buzz_feed BEGIN
  INSERT INTO buzz_fts(buzz_fts, rowid, title, detail) VALUES ('delete', old.id, old.title, old.detail);
END;
CREATE TRIGGER IF NOT EXISTS buzz_fts_au AFTER UPDATE OF title, detail ON buzz_feed BEGIN
  INSERT INTO buzz_fts(buzz_fts, rowid, title, detail) VALUES ('delete', old.id, old.title, old.detail);
  INSERT INTO buzz_fts(rowid, title, detail) VALUES (new.id, new.title, new.detail);
END;
`);

// ---- tags ---------------------------------------------------------------------------------------------
const TAG_RE = /#([\p{L}\p{M}\p{N}_]{2,30})(?![\p{L}\p{M}\p{N}_])/gu;
export const MAX_TAGS_PER_POST = 10;
export const NEW_TAGS_PER_DAY = 20;

export function cleanTagName(raw) {
  return String(raw || '').replace(/^#/, '').replace(/[^\p{L}\p{M}\p{N}_]/gu, '').slice(0, 30).toLowerCase();
}

/** Tags in a piece of text: lowercase, de-duplicated, at most 10. */
export function extractTags(text) {
  const seen = new Map();
  for (const m of String(text || '').matchAll(TAG_RE)) {
    const name = m[1].toLowerCase();
    if (!seen.has(name)) seen.set(name, m[1]);
    if (seen.size >= MAX_TAGS_PER_POST) break;
  }
  return [...seen].map(([name, display]) => ({ name, display }));
}

const selTag = db.prepare('SELECT id, is_banned FROM tags WHERE name = ?');
const insTag = db.prepare('INSERT INTO tags (name, display, created_by) VALUES (?, ?, ?)');
const insPostTag = db.prepare('INSERT OR IGNORE INTO post_tags (buzz_id, tag_id) VALUES (?, ?)');

/** Makes a post's tag rows match its text. Safe to call on create and on every edit. */
export const syncTags = db.transaction((buzzId, text, authorId = 0) => {
  const want = extractTags(text);
  db.prepare('DELETE FROM post_tags WHERE buzz_id = ?').run(buzzId);
  let created = authorId
    ? db.prepare("SELECT COUNT(*) c FROM tags WHERE created_by = ? AND created_at >= datetime('now','-1 day')").get(authorId).c
    : 0;
  for (const t of want) {
    let row = selTag.get(t.name);
    if (!row) {
      if (authorId && created >= NEW_TAGS_PER_DAY) continue; // tag-creation limit against spam
      created++;
      row = { id: insTag.run(t.name, t.display, authorId || null).lastInsertRowid, is_banned: 0 };
    }
    if (row.is_banned) continue;
    insPostTag.run(buzzId, row.id);
  }
  trendCache.at = 0;
});

/** One-off, idempotent: index tags and the search table for posts that existed before this feature. */
export function backfillDiscover() {
  if (getSetting('discover_backfilled') === '1') return;
  const rows = db.prepare("SELECT id, detail, actor_id FROM buzz_feed WHERE kind = 'post' AND detail LIKE '%#%'").all();
  for (const r of rows) syncTags(r.id, r.detail, 0);
  db.exec("INSERT INTO buzz_fts(buzz_fts) VALUES ('rebuild')");
  setSetting('discover_backfilled', '1');
}
backfillDiscover();

export function tagsForPosts(ids) {
  if (!ids.length) return new Map();
  const rows = db.prepare(
    `SELECT pt.buzz_id, t.display FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
     WHERE t.is_banned = 0 AND pt.buzz_id IN (${ids.map(() => '?').join(',')})`
  ).all(...ids);
  const m = new Map();
  for (const r of rows) { if (!m.has(r.buzz_id)) m.set(r.buzz_id, []); m.get(r.buzz_id).push(r.display); }
  return m;
}

// ---- trending -----------------------------------------------------------------------------------------
const trendCache = { at: 0, key: '', rows: [] };

/** Public posts only, so what is counted can be shown to anyone. Needs 3 different authors in the window. */
export function trendingTags({ hours = 24, limit = 20 } = {}) {
  const key = `${hours}:${limit}`;
  if (Date.now() - trendCache.at < 5 * 60 * 1000 && trendCache.key === key) return trendCache.rows;
  const win = `-${Math.max(1, Math.min(168, Number(hours) || 24))} hours`;
  const prev = `-${Math.max(1, Math.min(168, Number(hours) || 24)) * 2} hours`;
  const rows = db.prepare(
    `SELECT t.id, t.name, t.display,
        COUNT(DISTINCT CASE WHEN b.created_at >= datetime('now', ?) THEN b.id END) AS posts,
        COUNT(DISTINCT CASE WHEN b.created_at >= datetime('now', ?) THEN b.actor_id END) AS authors,
        COUNT(DISTINCT CASE WHEN b.created_at < datetime('now', ?) THEN b.id END) AS before,
        COALESCE(SUM(CASE WHEN b.created_at >= datetime('now', ?)
           THEN (SELECT COUNT(*) FROM buzz_reactions r WHERE r.buzz_id = b.id) + (SELECT COUNT(*) FROM buzz_comments c WHERE c.buzz_id = b.id) ELSE 0 END), 0) AS engagement
     FROM tags t JOIN post_tags pt ON pt.tag_id = t.id JOIN buzz_feed b ON b.id = pt.buzz_id
     WHERE t.is_banned = 0 AND b.kind = 'post' AND b.audience IN ('public', '') AND b.created_at >= datetime('now', ?)
     GROUP BY t.id`
  ).all(win, win, win, win, prev).filter((r) => r.authors >= 3 && r.posts > 0);
  for (const r of rows) r.score = Math.round(((r.posts * 3 + r.authors * 2 + r.engagement) / (1 + r.before * 0.5)) * 10) / 10;
  rows.sort((a, b) => b.score - a.score);
  const out = rows.slice(0, limit).map((r, i) => ({ rank: i + 1, name: r.name, display: r.display, posts: r.posts, authors: r.authors, score: r.score }));
  trendCache.at = Date.now(); trendCache.key = key; trendCache.rows = out;
  return out;
}

export const TAG_ROOM_POSTS = 20;
export const TAG_ROOM_AUTHORS = 5;
/** A busy tag gets its own public chatroom, owned by the official account. */
function ensureTagRoom(t) {
  try {
    const slug = `tag-${t.name}`.slice(0, 40);
    let room = db.prepare('SELECT id, name, slug, icon FROM rooms WHERE slug = ?').get(slug);
    if (!room) {
      const id = Number(db.prepare("INSERT INTO rooms (name, slug, description, icon, owner_id, is_private, capacity) VALUES (?, ?, ?, '#️⃣', ?, 0, 50)")
        .run(`#${t.display}`.slice(0, 30), slug, `Chat about #${t.display}`, officialId).lastInsertRowid);
      room = { id, name: `#${t.display}`.slice(0, 30), slug, icon: '#️⃣' };
    }
    db.prepare('UPDATE tags SET room_id = ? WHERE id = ?').run(room.id, t.id);
    return room;
  } catch { return null; }
}

export function tagInfo(name, viewerId = 0) {
  const n = cleanTagName(name);
  const t = db.prepare('SELECT * FROM tags WHERE name = ? AND is_banned = 0').get(n);
  if (!t) return null;
  const stats = db.prepare(
    `SELECT COUNT(*) posts, COUNT(DISTINCT b.actor_id) authors FROM post_tags pt JOIN buzz_feed b ON b.id = pt.buzz_id
     WHERE pt.tag_id = ? AND b.audience IN ('public','')`
  ).get(t.id);
  const rank = trendingTags({ limit: 50 }).find((r) => r.name === n)?.rank || null;
  let room = t.room_id ? db.prepare('SELECT id, name, slug, icon FROM rooms WHERE id = ? AND is_private = 0').get(t.room_id) : null;
  if (!room) room = db.prepare("SELECT id, name, slug, icon FROM rooms WHERE is_private = 0 AND (slug = ? OR lower(name) = ?)").get(n, n) || null;
  if (!room && stats.posts >= TAG_ROOM_POSTS && stats.authors >= TAG_ROOM_AUTHORS) room = ensureTagRoom(t);
  return {
    name: t.name, display: t.display, posts: stats.posts, authors: stats.authors, trendingRank: rank,
    room, following: !!(viewerId && db.prepare('SELECT 1 FROM tag_follows WHERE user_id = ? AND tag_id = ?').get(viewerId, t.id)),
  };
}

export function toggleTagFollow(userId, name) {
  const t = db.prepare('SELECT id FROM tags WHERE name = ? AND is_banned = 0').get(cleanTagName(name));
  if (!t) return null;
  const has = db.prepare('SELECT 1 FROM tag_follows WHERE user_id = ? AND tag_id = ?').get(userId, t.id);
  if (has) db.prepare('DELETE FROM tag_follows WHERE user_id = ? AND tag_id = ?').run(userId, t.id);
  else db.prepare('INSERT INTO tag_follows (user_id, tag_id) VALUES (?, ?)').run(userId, t.id);
  return { following: !has };
}

export function banTag(name, banned = true) {
  const n = cleanTagName(name);
  const t = db.prepare('SELECT id FROM tags WHERE name = ?').get(n);
  if (!t) {
    if (!banned) return false;
    db.prepare('INSERT INTO tags (name, display, is_banned) VALUES (?, ?, 1)').run(n, n);
  } else {
    db.prepare('UPDATE tags SET is_banned = ? WHERE id = ?').run(banned ? 1 : 0, t.id);
    if (banned) db.prepare('DELETE FROM post_tags WHERE tag_id = ?').run(t.id);
  }
  trendCache.at = 0;
  return true;
}

// ---- search -------------------------------------------------------------------------------------------
/** FTS5 query from free text: every word is a prefix match, quotes and operators are stripped. */
export function ftsQuery(q) {
  const words = String(q || '').normalize('NFKC').split(/\s+/).map((w) => w.replace(/[^\p{L}\p{M}\p{N}_]/gu, '')).filter(Boolean).slice(0, 8);
  return words.map((w) => `"${w}"*`).join(' ');
}

export function suggest(q, viewer, { blockedSql } = {}) {
  const s = String(q || '').trim().replace(/^#/, '');
  if (s.length < 1) return { tags: [], people: [], rooms: [] };
  const like = `${s.replace(/[%_\\]/g, '\\$&').toLowerCase()}%`;
  const tags = db.prepare(
    `SELECT t.name, t.display, COUNT(pt.buzz_id) AS posts FROM tags t LEFT JOIN post_tags pt ON pt.tag_id = t.id
     WHERE t.is_banned = 0 AND t.name LIKE ? ESCAPE '\\' GROUP BY t.id ORDER BY posts DESC LIMIT 5`
  ).all(like);
  return { tags, people: searchPeople(s, viewer, 3), rooms: searchRooms(s, 3) };
}

export function searchPeople(q, viewer, limit = 20) {
  const vid = viewer?.id || 0;
  const like = `%${String(q).replace(/[%_\\]/g, '\\$&').toLowerCase()}%`;
  return db.prepare(
    `SELECT u.id, u.username, u.display_name AS displayName, u.avatar, u.level
     FROM users u WHERE u.is_bot = 0 AND COALESCE(u.is_banned, 0) = 0
       AND (lower(u.username) LIKE ? ESCAPE '\\' OR lower(u.display_name) LIKE ? ESCAPE '\\')
       AND u.id NOT IN (SELECT blocked_user_id FROM user_blocks WHERE user_id = ?)
       AND u.id NOT IN (SELECT user_id FROM user_blocks WHERE blocked_user_id = ?)
     ORDER BY (lower(u.username) = ?) DESC, u.level DESC LIMIT ?`
  ).all(like, like, vid, vid, String(q).toLowerCase(), limit).map((u) => {
    let avatar = {};
    try { avatar = JSON.parse(u.avatar || '{}'); } catch {}
    return { ...u, avatar };
  });
}

export function searchRooms(q, limit = 20) {
  const like = `%${String(q).replace(/[%_\\]/g, '\\$&').toLowerCase()}%`;
  return db.prepare(
    `SELECT id, name, slug, icon, description FROM rooms
     WHERE is_private = 0 AND slug NOT LIKE 'dm-%' AND (lower(name) LIKE ? ESCAPE '\\' OR lower(description) LIKE ? ESCAPE '\\')
     ORDER BY is_system DESC, id LIMIT ?`
  ).all(like, like, limit);
}

export function searchTags(q, limit = 20) {
  const like = `${String(q).replace(/^#/, '').replace(/[%_\\]/g, '\\$&').toLowerCase()}%`;
  return db.prepare(
    `SELECT t.name, t.display, COUNT(pt.buzz_id) AS posts FROM tags t LEFT JOIN post_tags pt ON pt.tag_id = t.id
     WHERE t.is_banned = 0 AND t.name LIKE ? ESCAPE '\\' GROUP BY t.id ORDER BY posts DESC LIMIT ?`
  ).all(like, limit);
}

export function logSearch(userId, q, results) {
  try { db.prepare('INSERT INTO search_log (user_id, q, results) VALUES (?, ?, ?)').run(userId || null, String(q).slice(0, 80), results); } catch {}
}

// ---- views, shares, insights --------------------------------------------------------------------------
export function recordView(buzzId, userId) {
  if (!userId) return;
  // REPLACE gives a re-opened post a new rowid, so viewing history can be ordered by it.
  db.prepare("INSERT OR REPLACE INTO buzz_views (buzz_id, user_id, day) VALUES (?, ?, date('now'))").run(buzzId, userId);
}
/** "Not interested": the post leaves this viewer's feeds. */
export function setHidden(userId, buzzId, hidden = true) {
  if (hidden) db.prepare('INSERT OR IGNORE INTO buzz_hidden (user_id, buzz_id) VALUES (?, ?)').run(userId, buzzId);
  else db.prepare('DELETE FROM buzz_hidden WHERE user_id = ? AND buzz_id = ?').run(userId, buzzId);
  return { ok: true, hidden };
}

export function recordShare(buzzId, userId) {
  db.prepare('INSERT INTO buzz_shares (buzz_id, user_id) VALUES (?, ?)').run(buzzId, userId);
}

/** Author-only numbers for the last 30 days. */
export function creatorInsights(userId) {
  const posts = db.prepare("SELECT id FROM buzz_feed WHERE kind = 'post' AND actor_id = ?").all(userId).map((r) => r.id);
  const ids = posts.length ? posts : [0];
  const m = ids.map(() => '?').join(',');
  const c = (sql) => db.prepare(sql.replace('%IDS%', m)).get(...ids).c;
  const top = db.prepare(
    `SELECT b.id, b.title, substr(b.detail, 1, 60) AS text,
        (SELECT COUNT(*) FROM buzz_views v WHERE v.buzz_id = b.id) AS views,
        (SELECT COUNT(*) FROM buzz_reactions r WHERE r.buzz_id = b.id) AS likes,
        (SELECT COUNT(*) FROM collection_items ci WHERE ci.buzz_id = b.id) AS saves
     FROM buzz_feed b WHERE b.id IN (${m}) ORDER BY views + likes * 2 + saves * 3 DESC LIMIT 5`
  ).all(...ids);
  const tags = db.prepare(
    `SELECT t.display, COUNT(*) AS posts FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.buzz_id IN (${m}) GROUP BY t.id ORDER BY posts DESC LIMIT 5`
  ).all(...ids);
  return {
    posts: posts.length,
    views: c('SELECT COUNT(*) c FROM buzz_views WHERE buzz_id IN (%IDS%)'),
    likes: c('SELECT COUNT(*) c FROM buzz_reactions WHERE buzz_id IN (%IDS%)'),
    comments: c('SELECT COUNT(*) c FROM buzz_comments WHERE buzz_id IN (%IDS%)'),
    saves: c('SELECT COUNT(*) c FROM collection_items WHERE buzz_id IN (%IDS%)'),
    shares: c('SELECT COUNT(*) c FROM buzz_shares WHERE buzz_id IN (%IDS%)'),
    followers: db.prepare('SELECT COUNT(*) c FROM follows WHERE followee_id = ?').get(userId).c,
    newFollowers30d: db.prepare("SELECT COUNT(*) c FROM follows WHERE followee_id = ? AND created_at >= datetime('now','-30 days')").get(userId).c,
    top, tags,
  };
}

// ---- collections --------------------------------------------------------------------------------------
export const DEFAULT_COLLECTION = 'Saved';

export function defaultCollection(userId) {
  db.prepare('INSERT OR IGNORE INTO collections (user_id, name, is_private) VALUES (?, ?, 1)').run(userId, DEFAULT_COLLECTION);
  return db.prepare('SELECT * FROM collections WHERE user_id = ? AND name = ?').get(userId, DEFAULT_COLLECTION);
}

export function listCollections(userId) {
  defaultCollection(userId);
  return db.prepare(
    `SELECT c.id, c.name, c.is_private AS isPrivate, c.created_at AS createdAt,
        (SELECT COUNT(*) FROM collection_items i WHERE i.collection_id = c.id) AS count,
        (SELECT b.image_url FROM collection_items i JOIN buzz_feed b ON b.id = i.buzz_id WHERE i.collection_id = c.id AND b.image_url != '' ORDER BY i.created_at DESC LIMIT 1) AS cover
     FROM collections c WHERE c.user_id = ? ORDER BY (c.name = ?) DESC, c.id`
  ).all(userId, DEFAULT_COLLECTION).map((r) => ({ ...r, isPrivate: !!r.isPrivate }));
}

export function createCollection(userId, name, isPrivate = true) {
  const n = String(name || '').trim().slice(0, 40);
  if (n.length < 1) return { error: 'Give the collection a name.' };
  const count = db.prepare('SELECT COUNT(*) c FROM collections WHERE user_id = ?').get(userId).c;
  if (count >= 50) return { error: 'You can have up to 50 collections.' };
  try {
    const info = db.prepare('INSERT INTO collections (user_id, name, is_private) VALUES (?, ?, ?)').run(userId, n, isPrivate ? 1 : 0);
    return { id: Number(info.lastInsertRowid), name: n, isPrivate: !!isPrivate };
  } catch { return { error: 'You already have a collection with that name.' }; }
}

export function ownCollection(userId, id) {
  return db.prepare('SELECT * FROM collections WHERE id = ? AND user_id = ?').get(id, userId) || null;
}

export function renameCollection(userId, id, { name, isPrivate }) {
  const c = ownCollection(userId, id);
  if (!c) return { error: 'Collection not found', status: 404 };
  if (c.name === DEFAULT_COLLECTION && name !== undefined && String(name).trim() !== DEFAULT_COLLECTION) return { error: 'The default collection keeps its name.' };
  try {
    db.prepare('UPDATE collections SET name = COALESCE(?, name), is_private = COALESCE(?, is_private) WHERE id = ?')
      .run(name === undefined ? null : String(name).trim().slice(0, 40) || c.name, isPrivate === undefined ? null : isPrivate ? 1 : 0, id);
    return { ok: true };
  } catch { return { error: 'You already have a collection with that name.' }; }
}

export function deleteCollection(userId, id) {
  const c = ownCollection(userId, id);
  if (!c) return { error: 'Collection not found', status: 404 };
  if (c.name === DEFAULT_COLLECTION) return { error: 'The default collection cannot be deleted.' };
  db.prepare('DELETE FROM collections WHERE id = ?').run(id);
  return { ok: true };
}

export function savePost(userId, buzzId, collectionId = 0) {
  const c = collectionId ? ownCollection(userId, collectionId) : defaultCollection(userId);
  if (!c) return { error: 'Collection not found', status: 404 };
  db.prepare('INSERT OR IGNORE INTO collection_items (collection_id, buzz_id) VALUES (?, ?)').run(c.id, buzzId);
  return { ok: true, saved: true, collectionId: c.id };
}

/** Removes the post from one collection, or from all of the user's collections when none is given. */
export function unsavePost(userId, buzzId, collectionId = 0) {
  if (collectionId) {
    if (!ownCollection(userId, collectionId)) return { error: 'Collection not found', status: 404 };
    db.prepare('DELETE FROM collection_items WHERE collection_id = ? AND buzz_id = ?').run(collectionId, buzzId);
  } else {
    db.prepare('DELETE FROM collection_items WHERE buzz_id = ? AND collection_id IN (SELECT id FROM collections WHERE user_id = ?)').run(buzzId, userId);
  }
  const still = db.prepare('SELECT 1 FROM collection_items WHERE buzz_id = ? AND collection_id IN (SELECT id FROM collections WHERE user_id = ?)').get(buzzId, userId);
  return { ok: true, saved: !!still };
}

export function savedCounts(ids) {
  if (!ids.length) return new Map();
  return new Map(db.prepare(`SELECT buzz_id AS k, COUNT(*) c FROM collection_items WHERE buzz_id IN (${ids.map(() => '?').join(',')}) GROUP BY buzz_id`).all(...ids).map((r) => [r.k, r.c]));
}
export function savedByMe(userId, ids) {
  if (!userId || !ids.length) return new Set();
  return new Set(db.prepare(
    `SELECT DISTINCT i.buzz_id FROM collection_items i JOIN collections c ON c.id = i.collection_id WHERE c.user_id = ? AND i.buzz_id IN (${ids.map(() => '?').join(',')})`
  ).all(userId, ...ids).map((r) => r.buzz_id));
}

// ---- public post page (Open Graph) -----------------------------------------------------------------------
export const escHtml = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** HTML for /p/:id. Only public posts have a page; anything else returns null. */
export function publicPostPage(id, origin) {
  const row = db.prepare("SELECT * FROM buzz_feed WHERE id = ? AND kind = 'post' AND audience IN ('public', '')").get(id);
  if (!row) return null;
  let images = [];
  try { images = JSON.parse(row.images_json || '[]'); } catch {}
  const cover = images[row.cover_index || 0] || images[0] || row.image_url || '';
  const text = String(row.detail || '').replace(/\s+/g, ' ').trim();
  const title = row.title || text.slice(0, 60) || `Post by @${row.actor_name}`;
  const desc = (text || `A post by @${row.actor_name} on mivoo`).slice(0, 180);
  const url = `${origin}/p/${id}`;
  const img = cover.startsWith('/') ? `${origin}${cover}` : cover;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)} · mivoo</title><meta name="description" content="${escHtml(desc)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="mivoo"><meta property="og:title" content="${escHtml(title)}">
<meta property="og:description" content="${escHtml(desc)}"><meta property="og:url" content="${escHtml(url)}">${img ? `<meta property="og:image" content="${escHtml(img)}">` : ''}
<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}"><link rel="canonical" href="${escHtml(url)}">
<meta http-equiv="refresh" content="3;url=/?post=${id}">
<style>body{font:16px system-ui,sans-serif;margin:0;background:#0f1623;color:#e5e7eb;display:grid;place-items:center;min-height:100vh}.c{max-width:460px;padding:20px}img{width:100%;border-radius:14px}a.b{display:block;text-align:center;margin-top:16px;padding:14px;border-radius:14px;background:#f97316;color:#fff;font-weight:700;text-decoration:none}small{color:#94a3b8}</style></head>
<body><div class="c">${img ? `<img src="${escHtml(img)}" alt="">` : ''}<h2>${escHtml(title)}</h2><p>${escHtml(desc)}</p><small>by @${escHtml(row.actor_name)} on mivoo</small>
<a class="b" href="/?post=${id}">Open in mivoo</a></div></body></html>`;
}
