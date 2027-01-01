// 24-hour stories: a photo or a short text, visible to the author and their friends.
import { awardXpOnce } from '../leveling.js';
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { friendIds } from '../buzz.js';
import { can } from '../perms.js';
import { ownPhotoUrl, removePhoto } from '../uploads.js';
import { ownVideoUrl, removeVideo } from '../videos.js';
import { pushAlert } from '../alerts.js';
import { io } from '../realtime.js';

export const storiesRouter = Router();

const MAX_ACTIVE = 20;
const LIVE = "s.created_at > datetime('now','-24 hours') AND s.hidden = 0";

// Two decimals is roughly a kilometre: enough for "nearby", not enough to find a door.
function coarse(lat, lng) {
  if (lat === null || lng === null || lat === undefined || lng === undefined) return [null, null];
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return [null, null];
  return [Math.round(a * 100) / 100, Math.round(b * 100) / 100];
}

function parseAvatar(raw) {
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

function removePhotoIfUnused(url) {
  if (!url) return;
  const used = db.prepare('SELECT 1 FROM messages WHERE image_url = ? UNION ALL SELECT 1 FROM buzz_feed WHERE image_url = ? UNION ALL SELECT 1 FROM stories WHERE image_url = ? LIMIT 1').get(url, url, url);
  if (!used) removePhoto(url);
}

function dropVideoIfUnused(url) {
  if (!url) return;
  const used = db.prepare('SELECT 1 FROM buzz_feed WHERE video_url = ? UNION ALL SELECT 1 FROM stories WHERE video_url = ? LIMIT 1').get(url, url);
  if (!used) removeVideo(url);
}

export function pruneStories() {
  const old = db.prepare("SELECT id, image_url, video_url FROM stories WHERE created_at <= datetime('now','-24 hours')").all();
  for (const s of old) {
    db.prepare('DELETE FROM story_views WHERE story_id = ?').run(s.id);
    db.prepare('DELETE FROM stories WHERE id = ?').run(s.id);
    db.prepare('DELETE FROM story_replies WHERE story_id = ?').run(s.id);
    removePhotoIfUnused(s.image_url);
    dropVideoIfUnused(s.video_url);
  }
}

// A story the viewer is allowed to see, or null.
function visibleStory(id, user) {
  const s = db.prepare(`SELECT * FROM stories s WHERE s.id = ? AND ${LIVE}`).get(Number(id));
  if (!s) return null;
  return s.user_id === user.id || friendIds(user.id).includes(s.user_id) ? s : null;
}

db.exec(`CREATE TABLE IF NOT EXISTS story_replies (
  story_id INTEGER NOT NULL, user_id INTEGER NOT NULL, value TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (story_id, user_id)
)`);
const STICKER_KINDS = ['poll', 'ask', 'slider'];
function cleanSticker(raw) {
  const t = String(raw?.t || '');
  if (!STICKER_KINDS.includes(t)) return null;
  const q = String(raw.q || '').trim().slice(0, 80);
  if (!q) return null;
  if (t === 'poll') {
    const a = String(raw.a || '').trim().slice(0, 24), b = String(raw.b || '').trim().slice(0, 24);
    return a && b ? { t, q, a, b } : null;
  }
  if (t === 'slider') return { t, q, e: String(raw.e || '😍').slice(0, 4) };
  return { t, q };
}
// What a viewer may see of a story's sticker: poll tallies, slider average, their own answer. Questions stay private to the author.
function stickerView(row, me) {
  let st = null;
  try { st = row.stickers ? JSON.parse(row.stickers) : null; } catch { st = null; }
  if (!st) return null;
  const rep = db.prepare('SELECT value FROM story_replies WHERE story_id = ? AND user_id = ?').get(row.id, me);
  const out = { ...st, mine: rep?.value ?? null };
  const all = db.prepare('SELECT value FROM story_replies WHERE story_id = ?').all(row.id).map((r) => r.value);
  if (st.t === 'poll') { out.a_n = all.filter((v) => v === 'a').length; out.b_n = all.filter((v) => v === 'b').length; }
  if (st.t === 'slider') { const n = all.map(Number).filter(Number.isFinite); out.avg = n.length ? Math.round(n.reduce((x, y) => x + y, 0) / n.length) : null; out.count = n.length; }
  if (st.t === 'ask') out.count = row.user_id === me ? all.length : undefined;
  return out;
}

storiesRouter.post('/:id/sticker', authRequired, writeLimiter, (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  if (!s || !s.stickers) return res.status(404).json({ error: 'Story not available' });
  if (s.user_id === req.user.id) return res.status(400).json({ error: 'You cannot answer your own sticker.' });
  const st = JSON.parse(s.stickers);
  let value = String(req.body?.value ?? '').trim();
  if (st.t === 'poll' && !['a', 'b'].includes(value)) return res.status(400).json({ error: 'Pick an option.' });
  if (st.t === 'slider') { const n = Math.round(Number(value)); if (!(n >= 0 && n <= 100)) return res.status(400).json({ error: 'Slide between 0 and 100.' }); value = String(n); }
  if (st.t === 'ask') { value = value.slice(0, 200); if (value.length < 1) return res.status(400).json({ error: 'Write an answer.' }); }
  db.prepare('INSERT OR REPLACE INTO story_replies (story_id, user_id, value) VALUES (?, ?, ?)').run(s.id, req.user.id, value);
  if (st.t === 'ask') pushAlert(s.user_id, 'system', { message: `💬 Someone answered your story question “${st.q}”: ${value}` });
  res.json({ ok: true, sticker: stickerView(s, req.user.id) });
});

storiesRouter.get('/:id/answers', authRequired, (req, res) => {
  const s = db.prepare('SELECT * FROM stories WHERE id = ?').get(Number(req.params.id));
  if (!s || s.user_id !== req.user.id) return res.status(404).json({ error: 'Story not available' });
  // Answers to a question sticker are anonymous; poll and slider answers show who voted.
  const st = s.stickers ? JSON.parse(s.stickers) : {};
  const rows = db.prepare('SELECT r.value, u.username FROM story_replies r JOIN users u ON u.id = r.user_id WHERE r.story_id = ? ORDER BY r.created_at DESC').all(s.id);
  res.json({ kind: st.t, answers: rows.map((r) => ({ value: r.value, by: st.t === 'ask' ? '' : r.username })) });
});

storiesRouter.get('/', authRequired, (req, res) => {
  const me = req.user.id;
  const ids = [me, ...friendIds(me)];
  const rows = db.prepare(
    `SELECT s.*, u.username, u.avatar, u.role,
       EXISTS(SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.user_id = ?) AS viewed,
       (SELECT COUNT(*) FROM story_views v WHERE v.story_id = s.id) AS views
     FROM stories s JOIN users u ON u.id = s.user_id
     WHERE u.is_banned = 0 AND ${LIVE} AND s.user_id IN (${ids.map(() => '?').join(',')})
     ORDER BY s.id`
  ).all(me, ...ids);

  const groups = new Map();
  for (const r of rows) {
    const g = groups.get(r.user_id) || {
      userId: r.user_id, username: r.username, role: r.role,
      avatar: parseAvatar(r.avatar),
      mine: r.user_id === me, unseen: 0, latest: 0, stories: [],
    };
    const seen = r.user_id === me || !!r.viewed;
    if (!seen) g.unseen++;
    g.latest = r.id;
    g.stories.push({ id: r.id, imageUrl: r.image_url, videoUrl: r.video_url || '', text: r.text, place: r.place || '', lat: r.lat, lng: r.lng, createdAt: r.created_at, viewed: seen, views: r.user_id === me ? r.views : undefined, sticker: stickerView(r, me) });
    groups.set(r.user_id, g);
  }
  // Own first, then unseen, then newest.
  res.json({ groups: [...groups.values()].sort((a, b) => b.mine - a.mine || (b.unseen > 0) - (a.unseen > 0) || b.latest - a.latest) });
});

storiesRouter.post('/', authRequired, writeLimiter, (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 200);
  const imageUrl = ownPhotoUrl(req.body?.imageUrl, req.user.id);
  const videoUrl = ''; // video stories are switched off
  const sticker = cleanSticker(req.body?.sticker);
  if (!imageUrl && !videoUrl && !text) return res.status(400).json({ error: 'Add a photo or write something.' });
  const active = db.prepare(`SELECT COUNT(*) c FROM stories s WHERE s.user_id = ? AND ${LIVE}`).get(req.user.id).c;
  if (active >= MAX_ACTIVE) return res.status(429).json({ error: `You can have up to ${MAX_ACTIVE} stories at once.` });
  const [lat, lng] = coarse(req.body?.lat, req.body?.lng);
  const place = String(req.body?.place || '').trim().slice(0, 40);
  const id = db.prepare('INSERT INTO stories (user_id, image_url, text, lat, lng, place, video_url, stickers) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(req.user.id, imageUrl, text, lat, lng, place, videoUrl, sticker ? JSON.stringify(sticker) : '').lastInsertRowid;
  for (const fid of friendIds(req.user.id)) io?.to(`user:${fid}`).emit('story:new', { userId: req.user.id });
  awardXpOnce(req.user.id, 5, `added story #${id}`);
  res.json({ ok: true, id });
});

storiesRouter.post('/:id/view', authRequired, (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  if (!s) return res.status(404).json({ error: 'Story not available' });
  if (s.user_id !== req.user.id) db.prepare('INSERT OR IGNORE INTO story_views (story_id, user_id) VALUES (?, ?)').run(s.id, req.user.id);
  res.json({ ok: true });
});

storiesRouter.get('/:id/viewers', authRequired, (req, res) => {
  const s = db.prepare('SELECT * FROM stories WHERE id = ?').get(Number(req.params.id));
  if (!s || s.user_id !== req.user.id) return res.status(404).json({ error: 'Story not available' });
  res.json({ viewers: db.prepare('SELECT u.id, u.username FROM story_views v JOIN users u ON u.id = v.user_id WHERE v.story_id = ?').all(s.id) });
});

storiesRouter.delete('/:id', authRequired, writeLimiter, (req, res) => {
  const s = db.prepare('SELECT * FROM stories WHERE id = ?').get(Number(req.params.id));
  if (!s || (s.user_id !== req.user.id && !can(req.user, 'content.moderate'))) return res.status(404).json({ error: 'Story not available' });
  db.prepare('DELETE FROM story_views WHERE story_id = ?').run(s.id);
  db.prepare('DELETE FROM stories WHERE id = ?').run(s.id);
  removePhotoIfUnused(s.image_url);
  dropVideoIfUnused(s.video_url);
  res.json({ ok: true });
});
