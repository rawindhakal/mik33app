// Chat extras: themes, disappearing messages, translate, custom stickers, entry effects, city rooms, room picks.
import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { io, roomParticipants } from '../realtime.js';
import { saveImage, ownPhotoUrl } from '../uploads.js';
import { addCredit, getCredit } from '../leveling.js';
import { canModerateRoom } from './rooms.routes.js';
import { saveVideo } from '../videos.js';

export const extrasRouter = Router();
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

db.exec(`
CREATE TABLE IF NOT EXISTS custom_stickers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS entry_fx_owned (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  PRIMARY KEY (user_id, code)
);
`);
for (const [t, c, d] of [['messages', 'expires_at', 'expires_at TEXT'], ['rooms', 'disappear_secs', 'disappear_secs INTEGER DEFAULT 0'],
  ['users', 'chat_theme', "chat_theme TEXT DEFAULT ''"], ['users', 'entry_fx', "entry_fx TEXT DEFAULT ''"]]) {
  try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${d}`); } catch { /* exists */ }
}

// ── Chat themes (cosmetic; applied on the client)
export const CHAT_THEMES = ['', 'sunset', 'ocean', 'forest', 'neon', 'rose', 'midnight', 'gold'];
extrasRouter.get('/theme', authRequired, (req, res) => res.json({ theme: db.prepare('SELECT chat_theme FROM users WHERE id = ?').get(req.user.id)?.chat_theme || '', themes: CHAT_THEMES }));
extrasRouter.put('/theme', authRequired, writeLimiter, (req, res) => {
  const t = String(req.body?.theme || '');
  if (!CHAT_THEMES.includes(t)) return bad(res, 'Unknown theme');
  db.prepare('UPDATE users SET chat_theme = ? WHERE id = ?').run(t, req.user.id);
  res.json({ ok: true });
});

// ── Disappearing messages
export const DISAPPEAR_OPTIONS = [0, 30, 300, 3600, 86400];
const isDmMember = (room, uid) => room.slug?.startsWith('dm-') && room.slug.split('-').slice(1).map(Number).includes(uid);
extrasRouter.get('/rooms/:id/disappear', authRequired, (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(Number(req.params.id));
  if (!room) return bad(res, 'Room not found', 404);
  const allowed = isDmMember(room, req.user.id) || canModerateRoom(room, req.user);
  res.json({ secs: room.disappear_secs || 0, canSet: !!allowed, options: DISAPPEAR_OPTIONS });
});
extrasRouter.put('/rooms/:id/disappear', authRequired, writeLimiter, (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(Number(req.params.id));
  if (!room) return bad(res, 'Room not found', 404);
  if (!(isDmMember(room, req.user.id) || canModerateRoom(room, req.user))) return bad(res, 'Not allowed', 403);
  const secs = Number(req.body?.secs) || 0;
  if (!DISAPPEAR_OPTIONS.includes(secs)) return bad(res, 'Pick a valid timer');
  db.prepare('UPDATE rooms SET disappear_secs = ? WHERE id = ?').run(secs, room.id);
  io?.to(`room:${room.id}`).emit('room:disappear', { roomId: room.id, secs, by: req.user.username });
  res.json({ ok: true, secs });
});
export function stampExpiry(roomId, messageId) {
  const secs = db.prepare('SELECT disappear_secs FROM rooms WHERE id = ?').get(roomId)?.disappear_secs || 0;
  if (secs > 0) db.prepare("UPDATE messages SET expires_at = datetime('now', ?) WHERE id = ?").run(`+${secs} seconds`, messageId);
}
export function sweepExpired() {
  const rows = db.prepare("SELECT id, room_id FROM messages WHERE expires_at IS NOT NULL AND expires_at <= datetime('now') AND is_deleted = 0 LIMIT 200").all();
  for (const r of rows) {
    db.prepare("UPDATE messages SET is_deleted = 1, content = '', image_url = '' WHERE id = ?").run(r.id);
    io?.to(`room:${r.room_id}`).emit('message:deleted', { id: r.id, roomId: r.room_id });
  }
}

// ── Translate (user taps "Translate" on one message; only that text is sent, nothing about the user)
const trCache = new Map();
extrasRouter.post('/translate', authRequired, writeLimiter, async (req, res) => {
  const text = String(req.body?.text || '').replace(/\[[a-z]+:[^\]]*\]/gi, '').trim().slice(0, 400);
  const to = ['en', 'ne', 'hi'].includes(req.body?.to) ? req.body.to : 'en';
  if (!text) return bad(res, 'Nothing to translate');
  const key = `${to}:${text}`;
  if (trCache.has(key)) return res.json({ text: trCache.get(key), cached: true });
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=autodetect|${to}`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    let out = String(j?.responseData?.translatedText || '').trim();
    if (!out || /MYMEMORY WARNING|INVALID/i.test(out)) throw new Error('empty');
    if (trCache.size > 500) trCache.clear();
    trCache.set(key, out);
    res.json({ text: out });
  } catch { bad(res, 'Translation is unavailable right now.', 503); }
});

// ── Sticker maker: any photo becomes your own sticker (max 20)
extrasRouter.get('/stickers/mine', authRequired, (req, res) =>
  res.json({ stickers: db.prepare('SELECT id, image_url AS url FROM custom_stickers WHERE owner_id = ? ORDER BY id DESC').all(req.user.id) }));
extrasRouter.post('/stickers', authRequired, writeLimiter, (req, res) => {
  const n = db.prepare('SELECT COUNT(*) c FROM custom_stickers WHERE owner_id = ?').get(req.user.id).c;
  if (n >= 20) return bad(res, 'You can keep up to 20 stickers — delete one first.');
  const r = saveImage(req.user.id, req.body?.image);
  if (r.error) return bad(res, r.error);
  const info = db.prepare('INSERT INTO custom_stickers (owner_id, image_url) VALUES (?, ?)').run(req.user.id, r.url);
  res.json({ ok: true, id: info.lastInsertRowid, url: r.url });
});
extrasRouter.delete('/stickers/:id', authRequired, (req, res) => {
  db.prepare('DELETE FROM custom_stickers WHERE id = ? AND owner_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});
export const stickerUrlById = (id) => db.prepare('SELECT image_url FROM custom_stickers WHERE id = ?').get(id)?.image_url || '';
extrasRouter.get('/stickers/:id/img', (req, res) => {
  const u = stickerUrlById(Number(req.params.id));
  if (!u) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=86400').redirect(302, u);
});

// ── Entry effects (shown when you walk into a room)
export const ENTRY_FX = [
  { code: 'sparkle', name: 'Sparkle', icon: '✨', price: 0 },
  { code: 'confetti', name: 'Confetti', icon: '🎉', price: 2000 },
  { code: 'fire', name: 'Flame Entrance', icon: '🔥', price: 5000 },
  { code: 'snow', name: 'Snowfall', icon: '❄️', price: 8000 },
  { code: 'royal', name: 'Royal Arrival', icon: '👑', price: 20000 },
  { code: 'galaxy', name: 'Galaxy Portal', icon: '🌌', price: 40000 },
  { code: 'dragon', name: 'Dragon Roar', icon: '🐉', price: 80000 },
];
export const entryFxOf = (uid) => db.prepare('SELECT entry_fx FROM users WHERE id = ?').get(uid)?.entry_fx || '';
extrasRouter.get('/entry-fx', authRequired, (req, res) => {
  const owned = new Set(db.prepare('SELECT code FROM entry_fx_owned WHERE user_id = ?').all(req.user.id).map((r) => r.code));
  res.json({ equipped: entryFxOf(req.user.id), fx: ENTRY_FX.map((f) => ({ ...f, owned: f.price === 0 || owned.has(f.code) })) });
});
extrasRouter.post('/entry-fx/:code', authRequired, writeLimiter, (req, res) => {
  const code = String(req.params.code);
  if (code === 'none') { db.prepare("UPDATE users SET entry_fx = '' WHERE id = ?").run(req.user.id); return res.json({ ok: true, equipped: '' }); }
  const f = ENTRY_FX.find((x) => x.code === code);
  if (!f) return bad(res, 'Unknown effect');
  const has = f.price === 0 || db.prepare('SELECT 1 FROM entry_fx_owned WHERE user_id = ? AND code = ?').get(req.user.id, code);
  if (!has) {
    if (getCredit(req.user.id) < f.price) return bad(res, 'Not enough migCredit.');
    addCredit(req.user.id, -f.price, `entry fx ${code}`);
    db.prepare('INSERT OR IGNORE INTO entry_fx_owned (user_id, code) VALUES (?, ?)').run(req.user.id, code);
  }
  db.prepare('UPDATE users SET entry_fx = ? WHERE id = ?').run(code, req.user.id);
  res.json({ ok: true, equipped: code, mikCredit: getCredit(req.user.id) });
});

// ── City rooms: one public room per city, created on demand
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
function cityRoom(city, flag = '📍') {
  const slug = `city-${slugify(city)}`;
  let r = db.prepare('SELECT * FROM rooms WHERE slug = ?').get(slug);
  if (!r) {
    db.prepare("INSERT INTO rooms (name, slug, description, icon, owner_id, is_system, capacity) VALUES (?, ?, ?, ?, NULL, 1, 100)")
      .run(`${city} Chat`, slug, `Meet people from ${city}`, flag);
    r = db.prepare('SELECT * FROM rooms WHERE slug = ?').get(slug);
  }
  return r;
}
extrasRouter.get('/city-room', authRequired, (req, res) => {
  if (getSetting('city_rooms_open', '0') !== '1') return res.json({ city: '', room: null, disabled: true });
  const u = db.prepare("SELECT geo_city, country FROM users WHERE id = ?").get(req.user.id) || {};
  const typed = String(req.query.city || '').trim().slice(0, 40);
  const city = typed || (u.geo_city && u.geo_city !== 'Localhost' ? u.geo_city : '');
  if (!city) return res.json({ city: '', room: null, needCity: true });
  const r = cityRoom(city);
  res.json({ city, room: { id: r.id, name: r.name, slug: r.slug }, online: roomParticipants(r.id).length });
});

// ── Room picks: ranked by what you visit, who your friends are with, and what is busy now
extrasRouter.get('/recommended-rooms', authRequired, (req, res) => {
  const me = req.user.id;
  const rooms = db.prepare("SELECT id, name, slug, icon, description FROM rooms WHERE is_private = 0 AND slug NOT LIKE 'dm-%' AND slug NOT LIKE 'city-%'").all();
  const mine = new Map(db.prepare('SELECT room_id, COUNT(*) c FROM messages WHERE user_id = ? AND created_at > datetime(\'now\',\'-30 days\') GROUP BY room_id').all(me).map((r) => [r.room_id, r.c]));
  const fr = new Set(db.prepare("SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END f FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)").all(me, me, me).map((r) => r.f));
  const scored = rooms.map((r) => {
    const parts = roomParticipants(r.id).filter((id) => id > 0);
    const friends = parts.filter((id) => fr.has(id)).length;
    const score = Math.min(mine.get(r.id) || 0, 30) * 2 + friends * 25 + Math.min(parts.length, 40) * 1.5;
    return { ...r, online: parts.length, friends, why: friends ? `${friends} friend${friends > 1 ? 's' : ''} here` : (mine.get(r.id) ? 'You chat here' : parts.length > 5 ? 'Busy right now' : ''), score };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
  res.json({ rooms: scored });
});

// ── Short video upload (raw body: video/mp4 or video/webm)
extrasRouter.post('/video', authRequired, writeLimiter, (req, res) => {
  return bad(res, 'Video sharing is turned off.');
  const n = db.prepare("SELECT COUNT(*) c FROM buzz_feed WHERE actor_id = ? AND video_url != '' AND created_at > datetime('now','-1 day')").get(req.user.id).c;
  if (n >= 10) return bad(res, 'You can post 10 videos a day.');
  const r = saveVideo(req.user.id, req.body);
  if (r.error) return bad(res, r.error);
  res.json({ ok: true, url: r.url });
});
