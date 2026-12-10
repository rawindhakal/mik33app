// 24-hour stories: a photo or a short text, visible to the author and their friends.
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { friendIds } from '../buzz.js';
import { can } from '../perms.js';
import { ownPhotoUrl, removePhoto } from '../uploads.js';
import { io } from '../realtime.js';

export const storiesRouter = Router();

const MAX_ACTIVE = 20;
const LIVE = "s.created_at > datetime('now','-24 hours')";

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

export function pruneStories() {
  const old = db.prepare("SELECT id, image_url FROM stories WHERE created_at <= datetime('now','-24 hours')").all();
  for (const s of old) {
    db.prepare('DELETE FROM story_views WHERE story_id = ?').run(s.id);
    db.prepare('DELETE FROM stories WHERE id = ?').run(s.id);
    removePhotoIfUnused(s.image_url);
  }
}

// A story the viewer is allowed to see, or null.
function visibleStory(id, user) {
  const s = db.prepare(`SELECT * FROM stories s WHERE s.id = ? AND ${LIVE}`).get(Number(id));
  if (!s) return null;
  return s.user_id === user.id || friendIds(user.id).includes(s.user_id) ? s : null;
}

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
    g.stories.push({ id: r.id, imageUrl: r.image_url, text: r.text, place: r.place || '', lat: r.lat, lng: r.lng, createdAt: r.created_at, viewed: seen, views: r.user_id === me ? r.views : undefined });
    groups.set(r.user_id, g);
  }
  // Own first, then unseen, then newest.
  res.json({ groups: [...groups.values()].sort((a, b) => b.mine - a.mine || (b.unseen > 0) - (a.unseen > 0) || b.latest - a.latest) });
});

storiesRouter.post('/', authRequired, writeLimiter, (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 200);
  const imageUrl = ownPhotoUrl(req.body?.imageUrl, req.user.id);
  if (!imageUrl && !text) return res.status(400).json({ error: 'Add a photo or write something.' });
  const active = db.prepare(`SELECT COUNT(*) c FROM stories s WHERE s.user_id = ? AND ${LIVE}`).get(req.user.id).c;
  if (active >= MAX_ACTIVE) return res.status(429).json({ error: `You can have up to ${MAX_ACTIVE} stories at once.` });
  const [lat, lng] = coarse(req.body?.lat, req.body?.lng);
  const place = String(req.body?.place || '').trim().slice(0, 40);
  const id = db.prepare('INSERT INTO stories (user_id, image_url, text, lat, lng, place) VALUES (?, ?, ?, ?, ?, ?)').run(req.user.id, imageUrl, text, lat, lng, place).lastInsertRowid;
  for (const fid of friendIds(req.user.id)) io?.to(`user:${fid}`).emit('story:new', { userId: req.user.id });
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
  res.json({ ok: true });
});
