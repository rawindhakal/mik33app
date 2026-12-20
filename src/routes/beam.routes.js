// BuzzBeam: find people around you, send them a Buzz, chat once they accept.
// Positions are only kept while someone is using it, and other people are never sent coordinates:
// only a rounded distance and a rough direction.
import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { publicUser, ageFromDob } from '../auth.js';
import { pushAlert } from '../alerts.js';
import { isBlockedEitherWay } from '../social.js';
import { writeLimiter } from '../security.js';

export const VISIBLE_MINUTES = 10;
const MIN_AGE = 18; // meeting strangers by location is for adults only
const DAILY_BUZZ_LIMIT = 30;
const MAX_KM = 100;

db.exec(`
CREATE TABLE IF NOT EXISTS beam_presence (user_id INTEGER PRIMARY KEY, lat REAL NOT NULL, lng REAL NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS beam_buzz (
  id INTEGER PRIMARY KEY AUTOINCREMENT, from_id INTEGER NOT NULL, to_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', room_id INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_beam_buzz_pair ON beam_buzz(from_id, to_id);
`);

const userRow = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const pairRows = (a, b) => db.prepare('SELECT * FROM beam_buzz WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?) ORDER BY id DESC').all(a, b, b, a);

/** Two people who accepted a Buzz may message each other without being friends. */
export function beamLinked(a, b) {
  return !isBlockedEitherWay(a, b) && pairRows(a, b).some((r) => r.status === 'accepted');
}

function haversineKm(aLat, aLng, bLat, bLng) {
  const rad = (d) => (d * Math.PI) / 180;
  const s = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}

// Stored spots are snapped to a ~200 m grid, so faking your own position cannot pin someone down.
const snap = (deg) => Math.round(deg / 0.002) * 0.002;

// Rounded up, never exact.
function rounded(km) {
  const m = km * 1000;
  if (m <= 200) return { km: 0.2, label: 'within 200 m' };
  if (m <= 1000) { const r = Math.ceil(m / 100) * 100; return { km: r / 1000, label: `about ${r} m` }; }
  const r = km < 10 ? Math.ceil(km * 2) / 2 : Math.ceil(km);
  return { km: r, label: `about ${r} km` };
}

// Rough direction: one of eight, plus a small fixed offset per pair so dots do not stack.
function direction(me, other, meId, otherId) {
  const deg = (Math.atan2((other.lng - me.lng) * Math.cos((me.lat * Math.PI) / 180), other.lat - me.lat) * 180) / Math.PI;
  const jitter = (crypto.createHash('md5').update(`${meId}:${otherId}`).digest()[0] % 31) - 15;
  return (Math.round(deg / 45) * 45 + jitter + 360) % 360;
}

const card = (u) => {
  const p = publicUser(u);
  return { id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar, activeFrame: p.activeFrame, gender: p.gender, level: p.level, age: p.age, statusMessage: p.statusMessage };
};

function eligibility(u) {
  const age = ageFromDob(u.dob);
  if (age === null) return 'Add your date of birth in your profile to use BuzzBeam.';
  if (age < MIN_AGE) return `BuzzBeam is for people ${MIN_AGE} and older.`;
  return '';
}

const visible = (id) => db.prepare('SELECT * FROM beam_presence WHERE user_id = ? AND expires_at > ?').get(id, Date.now());

export const beamRouter = Router();
beamRouter.use(authRequired);

beamRouter.post('/scan', (req, res) => {
  const me = userRow(req.user.id);
  const why = eligibility(me);
  if (why) return res.status(403).json({ error: why });
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (req.body?.lat == null || req.body?.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'Location is needed' });
  }
  const radius = Math.min(MAX_KM, Math.max(0.5, Number(req.body.radiusKm) || 5));
  db.prepare('DELETE FROM beam_presence WHERE expires_at <= ?').run(Date.now());
  db.prepare(`INSERT INTO beam_presence (user_id, lat, lng, expires_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, expires_at = excluded.expires_at`)
    .run(me.id, snap(lat), snap(lng), Date.now() + VISIBLE_MINUTES * 60000);

  const near = db.prepare('SELECT * FROM beam_presence WHERE user_id != ?').all(me.id)
    .map((p) => ({ p, km: haversineKm(lat, lng, p.lat, p.lng) }))
    .filter((x) => x.km <= radius)
    .sort((a, b) => a.km - b.km);
  const people = [];
  for (const { p, km } of near) {
    const u = userRow(p.user_id);
    if (!u || u.is_banned || u.is_bot || eligibility(u) || isBlockedEitherWay(me.id, u.id)) continue;
    const last = pairRows(me.id, u.id)[0];
    let state = 'none';
    if (beamLinked(me.id, u.id)) state = 'accepted';
    else if (last?.status === 'pending') state = last.from_id === me.id ? 'sent' : 'incoming';
    else if (last?.status === 'declined' && last.from_id === me.id && Date.now() - last.created_at < 86400000) state = 'sent'; // a "no" is never shown
    const d = rounded(km);
    people.push({ ...card(u), distanceKm: d.km, distance: d.label, bearing: direction({ lat, lng }, p, me.id, u.id), state, buzzId: state === 'incoming' ? last.id : null });
    if (people.length >= 40) break;
  }
  res.json({ people, incoming: incomingFor(me.id), visibleMinutes: VISIBLE_MINUTES, radiusKm: radius });
});

function incomingFor(id) {
  return db.prepare("SELECT * FROM beam_buzz WHERE to_id = ? AND status = 'pending' AND created_at > ? ORDER BY id DESC LIMIT 20")
    .all(id, Date.now() - 86400000)
    .filter((b) => !isBlockedEitherWay(id, b.from_id))
    .map((b) => ({ buzzId: b.id, from: card(userRow(b.from_id)) }));
}

beamRouter.get('/buzzes', (req, res) => res.json({ incoming: incomingFor(req.user.id) }));

beamRouter.post('/off', (req, res) => {
  db.prepare('DELETE FROM beam_presence WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

beamRouter.post('/buzz', writeLimiter, (req, res) => {
  const me = userRow(req.user.id);
  const other = userRow(Number(req.body?.userId));
  const why = eligibility(me);
  if (why) return res.status(403).json({ error: why });
  const mine = visible(me.id);
  const theirs = other && visible(other.id);
  if (!mine || !theirs || other.id === me.id || other.is_bot || other.is_banned || eligibility(other) || isBlockedEitherWay(me.id, other.id)
    || haversineKm(mine.lat, mine.lng, theirs.lat, theirs.lng) > MAX_KM) {
    return res.status(400).json({ error: 'That person is no longer nearby.' });
  }
  const last = pairRows(me.id, other.id)[0];
  if (last?.status === 'pending' && last.from_id === other.id) return res.status(409).json({ error: `@${other.username} already buzzed you. Accept it!` });
  if (last && last.from_id === me.id && last.status !== 'accepted' && Date.now() - last.created_at < 86400000) return res.json({ ok: true, state: 'sent' });
  if (beamLinked(me.id, other.id)) return res.json({ ok: true, state: 'accepted' });
  const today = db.prepare('SELECT COUNT(*) c FROM beam_buzz WHERE from_id = ? AND created_at > ?').get(me.id, Date.now() - 86400000).c;
  if (today >= DAILY_BUZZ_LIMIT) return res.status(429).json({ error: `You can send ${DAILY_BUZZ_LIMIT} Buzzes a day.` });
  db.prepare('INSERT INTO beam_buzz (from_id, to_id, created_at) VALUES (?, ?, ?)').run(me.id, other.id, Date.now());
  const d = rounded(haversineKm(mine.lat, mine.lng, theirs.lat, theirs.lng));
  pushAlert(other.id, 'beam_buzz', { fromId: me.id, fromName: me.username, message: `⚡ ${me.username} buzzed you from ${d.label} away` });
  res.json({ ok: true, state: 'sent' });
});

function dmRoom(a, b) {
  const [x, y] = [Math.min(a, b), Math.max(a, b)];
  const slug = `dm-${x}-${y}`;
  let room = db.prepare('SELECT * FROM rooms WHERE slug = ?').get(slug);
  if (!room) {
    const info = db.prepare("INSERT INTO rooms (name, slug, description, icon, owner_id, is_private, capacity) VALUES ('DM', ?, '', '✉️', ?, 1, 2)").run(slug, a);
    for (const id of [x, y]) db.prepare('INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)').run(info.lastInsertRowid, id);
    room = { id: info.lastInsertRowid };
  }
  return room.id;
}

beamRouter.post('/buzz/:id/respond', (req, res) => {
  const b = db.prepare("SELECT * FROM beam_buzz WHERE id = ? AND to_id = ? AND status = 'pending'").get(Number(req.params.id), req.user.id);
  if (!b || isBlockedEitherWay(req.user.id, b.from_id)) return res.status(404).json({ error: 'That Buzz is gone.' });
  if (!req.body?.accept) {
    db.prepare("UPDATE beam_buzz SET status = 'declined' WHERE id = ?").run(b.id);
    return res.json({ ok: true });
  }
  const roomId = dmRoom(req.user.id, b.from_id);
  db.prepare("UPDATE beam_buzz SET status = 'accepted', room_id = ? WHERE id = ?").run(roomId, b.id);
  const me = userRow(req.user.id);
  pushAlert(b.from_id, 'beam_accept', { fromId: me.id, fromName: me.username, roomId, roomName: me.username, isDm: true, message: `🎉 ${me.username} accepted your Buzz — say hi!` });
  res.json({ ok: true, roomId, userId: b.from_id });
});
