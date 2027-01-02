// Events platform: organizers publish events, people take one QR ticket each, door staff check
// them in, and every event has its own public chatroom. Paid tickets are held by the platform
// and go to the organizer after the event (so a cancelled event can always be refunded).
import { isVip } from './roles.js';
import crypto from 'crypto';
import QRCode from 'qrcode';
import { db } from './db.js';
import { addCredit, getCredit, awardXpOnce } from './leveling.js';
import { pushAlert } from './alerts.js';
import { sendMail, smtpReady, ticketEmail } from './mailer.js';
import { can } from './perms.js';

export const CATEGORIES = ['music', 'sports', 'tech', 'education', 'business', 'gaming', 'food', 'culture', 'meetup', 'other'];
const MAX_UPCOMING_PER_ORGANIZER = 5;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O or 1/I: codes are also typed by hand
export const QR_PREFIX = 'mig33-ticket:';
const DAY = 86400000;
const MAX_TIERS = 8;
const MAX_PHOTOS = 8;
// Feed promotion, paid in mivooCredit to the treasury.
export const PROMO_PLANS = [{ days: 1, price: 500 }, { days: 3, price: 1200 }, { days: 7, price: 2500 }];
const UPLOADED = /^\/uploads\/photos\/\d+-[a-f0-9]{32}\.(jpg|png|webp|gif)$/; // only photos sent through the app

export class EventError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const fail = (message, status) => { throw new EventError(message, status); };
const iso = () => new Date().toISOString();

const newCode = () => Array.from(crypto.randomBytes(10), (b) => ALPHABET[b % 32]).join('');
export const cleanCode = (s) => String(s || '').trim().replace(new RegExp(`^${QR_PREFIX}`, 'i'), '').replace(/[^0-9a-z]/gi, '').toUpperCase().slice(0, 20);
export const qrDataUrl = (code) => QRCode.toDataURL(QR_PREFIX + code, { width: 360, margin: 2 });

export const getEvent = (id) => db.prepare('SELECT * FROM events WHERE id = ?').get(Number(id) || 0);
const mustEvent = (id) => getEvent(id) || fail('Event not found', 404);
export const isOrganizer = (ev, user) => ev.organizer_id === user.id;
export const isDoorStaff = (ev, user) => isOrganizer(ev, user) || !!db.prepare('SELECT 1 FROM event_staff WHERE event_id = ? AND user_id = ?').get(ev.id, user.id);
const canManage = (ev, user) => isOrganizer(ev, user) || can(user, 'content.moderate');
const soldCount = (id) => db.prepare("SELECT COUNT(*) c FROM tickets WHERE event_id = ? AND status != 'cancelled'").get(id).c;
const myTicket = (eventId, userId) => db.prepare("SELECT * FROM tickets WHERE event_id = ? AND user_id = ? AND status != 'cancelled'").get(eventId, userId);

const tiersOf = (eventId) => db.prepare(
  `SELECT r.id, r.name, r.description, r.price, r.capacity,
          (SELECT COUNT(*) FROM tickets t WHERE t.tier_id = r.id AND t.status != 'cancelled') AS sold
   FROM event_tiers r WHERE r.event_id = ? ORDER BY r.position, r.id`
).all(eventId);

const validPoint = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
}

export function eventView(ev, user, from = null) {
  const org = db.prepare('SELECT username FROM users WHERE id = ?').get(ev.organizer_id);
  const sold = soldCount(ev.id);
  const mine = myTicket(ev.id, user.id);
  const rating = db.prepare('SELECT ROUND(AVG(stars), 1) avg, COUNT(*) n FROM event_ratings WHERE event_id = ?').get(ev.id);
  return {
    id: ev.id,
    title: ev.title,
    description: ev.description,
    category: ev.category,
    venue: ev.venue,
    city: ev.city,
    coverUrl: ev.cover_url,
    startsAt: ev.starts_at,
    endsAt: ev.ends_at,
    price: ev.price, // the cheapest type
    capacity: ev.capacity,
    tiers: tiersOf(ev.id).map((r) => ({ ...r, seatsLeft: Math.max(0, r.capacity - r.sold) })),
    photos: JSON.parse(ev.photos || '[]'),
    lat: ev.lat,
    lon: ev.lon,
    distanceKm: from && ev.lat != null ? distanceKm(from, ev) : null,
    sold,
    seatsLeft: Math.max(0, ev.capacity - sold),
    status: ev.status,
    ended: ev.ends_at < iso(),
    started: ev.starts_at <= iso(),
    roomId: ev.room_id,
    organizer: { id: ev.organizer_id, username: org?.username || 'deleted' },
    isOrganizer: isOrganizer(ev, user),
    isStaff: isDoorStaff(ev, user),
    canManage: canManage(ev, user),
    myTicket: mine ? { id: mine.id, status: mine.status, tierName: mine.tier_name } : null,
    rating: rating.n ? { average: rating.avg, count: rating.n } : null,
    myRating: db.prepare('SELECT stars FROM event_ratings WHERE event_id = ? AND user_id = ?').get(ev.id, user.id)?.stars || 0,
    ...interestOf(ev.id, user.id),
    promo: canManage(ev, user) ? promoView(ev) : null,
  };
}

// ── Interest ─────────────────────────────────────────────────────────────────────────────────
function interestOf(eventId, userId) {
  return {
    interested: !!db.prepare('SELECT 1 FROM event_interest WHERE event_id = ? AND user_id = ?').get(eventId, userId),
    interestedCount: db.prepare('SELECT COUNT(*) c FROM event_interest WHERE event_id = ?').get(eventId).c,
    // Only people the reader follows are named.
    interestedNames: db.prepare(
      `SELECT u.username FROM event_interest i JOIN follows f ON f.followee_id = i.user_id AND f.follower_id = ?
       JOIN users u ON u.id = i.user_id WHERE i.event_id = ? ORDER BY i.created_at DESC LIMIT 3`
    ).all(userId, eventId).map((r) => r.username),
  };
}

export function toggleInterest(user, eventId) {
  const ev = mustEvent(eventId);
  if (ev.status !== 'published' || ev.ends_at < iso()) fail('This event is over');
  const removed = db.prepare('DELETE FROM event_interest WHERE event_id = ? AND user_id = ?').run(ev.id, user.id).changes;
  if (!removed) db.prepare('INSERT INTO event_interest (event_id, user_id, created_at) VALUES (?, ?, ?)').run(ev.id, user.id, iso());
  return interestOf(ev.id, user.id);
}

// ── Promotion: paid events appear in the feed as sponsored cards ─────────────────────────────
const promoEnd = (eventId) => db.prepare('SELECT MAX(ends_at) e FROM event_promos WHERE event_id = ? AND cancelled_at IS NULL AND ends_at > ?').get(eventId, iso()).e;

/** What one plan would cost now: a promotion never runs past the event, and unused days are not charged. */
function quote(ev, plan, now = Date.now()) {
  const from = Math.max(now, Date.parse(promoEnd(ev.id) || 0) || 0);
  const to = Math.min(from + plan.days * DAY, Date.parse(ev.ends_at));
  const days = Math.ceil((to - from) / DAY - 0.001);
  if (days <= 0) return null;
  // Cut short by the event: pay for the days that will run, never more than a shorter or longer plan would cost.
  const price = days >= plan.days ? plan.price
    : Math.min(plan.price, ...PROMO_PLANS.map((p) => (p.days >= days ? p.price : Math.ceil((p.price * days) / p.days))), days * PROMO_PLANS[0].price);
  return { plan: plan.days, days: Math.min(days, plan.days), price, from, to };
}

function promoView(ev) {
  const stats = db.prepare('SELECT COUNT(*) reach, COALESCE(SUM(tapped), 0) taps FROM event_promo_views WHERE event_id = ?').get(ev.id);
  const open = ev.status === 'published' && ev.ends_at > iso();
  return {
    until: promoEnd(ev.id),
    reach: stats.reach,
    taps: stats.taps,
    // Plans that would run the same number of days are one choice.
    plans: open ? PROMO_PLANS.map((p) => quote(ev, p)).filter((q, i, all) => q && all.findIndex((o) => o?.days === q.days) === i).map(({ plan, days, price }) => ({ plan, days, price })) : [],
  };
}

export function promoteEvent(user, eventId, days) {
  db.transaction(() => {
    const ev = mustEvent(eventId);
    if (!isOrganizer(ev, user)) fail('Only the organizer can promote this event', 403);
    if (ev.status !== 'published' || ev.ends_at < iso()) fail('This event is over');
    const plan = PROMO_PLANS.find((p) => p.days === Number(days)) || fail('Choose 1, 3 or 7 days');
    const q = quote(ev, plan) || fail('It is already promoted until the event ends');
    if (getCredit(user.id) < q.price) fail(`Not enough mivooCredit — this costs ${q.price.toLocaleString()}`, 402);
    addCredit(user.id, -q.price, `event promotion: #${ev.id}`);
    db.prepare('INSERT INTO event_promos (event_id, buyer_id, price, starts_at, ends_at) VALUES (?, ?, ?, ?, ?)')
      .run(ev.id, user.id, q.price, new Date(q.from).toISOString(), new Date(q.to).toISOString());
  }).immediate();
  return getEvent(eventId);
}

// Called inside the cancel transaction: the unused part of each promotion goes back.
function refundPromos(eventId) {
  const now = Date.now();
  for (const p of db.prepare('SELECT * FROM event_promos WHERE event_id = ? AND cancelled_at IS NULL AND ends_at > ?').all(eventId, iso())) {
    const start = Date.parse(p.starts_at), end = Date.parse(p.ends_at);
    const back = Math.floor((p.price * (end - Math.max(now, start))) / (end - start));
    if (back > 0 && db.prepare('SELECT 1 FROM users WHERE id = ?').get(p.buyer_id)) addCredit(p.buyer_id, back, `event promotion refund: #${eventId}`);
    db.prepare('UPDATE event_promos SET cancelled_at = ? WHERE id = ?').run(iso(), p.id);
  }
}

export function hideEvent(user, eventId) {
  db.prepare('INSERT OR IGNORE INTO event_hidden (event_id, user_id) VALUES (?, ?)').run(mustEvent(eventId).id, user.id);
}

export function adTap(user, eventId) {
  db.prepare('UPDATE event_promo_views SET tapped = 1 WHERE event_id = ? AND user_id = ?').run(Number(eventId), user.id);
}

/** Event cards to mix into the feed: paid ones marked sponsored, and a random few to discover. */
export function eventFeed(user, { lat, lon } = {}) {
  const point = { lat: Number(lat || NaN), lon: Number(lon || NaN) };
  const from = validPoint(point.lat, point.lon) ? point : null;
  const open = `e.status = 'published' AND e.ends_at >= ?
    AND e.id NOT IN (SELECT event_id FROM event_hidden WHERE user_id = ?)
    AND e.organizer_id NOT IN (SELECT blocked_user_id FROM user_blocks WHERE user_id = ?)
    AND e.organizer_id NOT IN (SELECT user_id FROM user_blocks WHERE blocked_user_id = ?)`;
  const args = [iso(), user.id, user.id, user.id];
  // VIP members see no paid placements.
  const sponsored = isVip(user) ? [] : db.prepare(
    `SELECT e.* FROM events e WHERE ${open} AND EXISTS (SELECT 1 FROM event_promos p WHERE p.event_id = e.id AND p.cancelled_at IS NULL AND p.starts_at <= ? AND p.ends_at > ?)
     ORDER BY RANDOM() LIMIT 4`
  ).all(...args, iso(), iso());
  for (const ev of sponsored) {
    if (ev.organizer_id !== user.id) db.prepare('INSERT OR IGNORE INTO event_promo_views (event_id, user_id) VALUES (?, ?)').run(ev.id, user.id);
  }
  const shown = new Set(sponsored.map((e) => e.id));
  const pool = db.prepare(
    `SELECT e.* FROM events e WHERE ${open} AND e.organizer_id != ?
     AND e.id NOT IN (SELECT event_id FROM tickets WHERE user_id = ? AND status != 'cancelled') ORDER BY RANDOM() LIMIT 60`
  ).all(...args, user.id, user.id).filter((e) => !shown.has(e.id));
  // Events close to the reader come first; the order inside each group stays random.
  const near = (e) => (from && e.lat != null && distanceKm(from, e) <= 100 ? 1 : 0);
  const suggested = pool.sort((a, b) => near(b) - near(a)).slice(0, 4);
  return { sponsored: sponsored.map((e) => eventView(e, user, from)), suggested: suggested.map((e) => eventView(e, user, from)) };
}

export function listEvents(user, { q = '', category = '', scope = 'upcoming', lat, lon, radius } = {}) {
  const where = [scope === 'mine' ? '1 = 1' : 'hidden = 0'];
  const args = [];
  // The reader's position is used for this answer only, never stored.
  const point = { lat: Number(lat || NaN), lon: Number(lon || NaN) };
  const from = validPoint(point.lat, point.lon) ? point : null;
  const near = scope === 'nearby';
  if (near && !from) return [];
  if (scope === 'organizing') {
    where.push('(organizer_id = ? OR id IN (SELECT event_id FROM event_staff WHERE user_id = ?))');
    args.push(user.id, user.id);
  } else if (scope === 'past') {
    where.push("status = 'published' AND ends_at < ?");
    args.push(iso());
  } else {
    where.push("status = 'published' AND ends_at >= ?");
    args.push(iso());
  }
  if (CATEGORIES.includes(category)) { where.push('category = ?'); args.push(category); }
  const term = String(q || '').trim().slice(0, 60);
  if (term) {
    where.push("(title || ' ' || venue || ' ' || city) LIKE ? ESCAPE '\\'");
    args.push(`%${term.replace(/[\\%_]/g, '\\$&')}%`);
  }
  if (near) where.push('lat IS NOT NULL');
  const order = scope === 'upcoming' || near ? 'starts_at ASC' : 'starts_at DESC';
  let rows = db.prepare(`SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${near ? 2000 : 100}`).all(...args);
  if (near) {
    const within = Math.min(500, Math.max(1, Number(radius) || 50));
    rows = rows.map((ev) => [distanceKm(from, ev), ev]).filter(([km]) => km <= within).sort((a, b) => a[0] - b[0]).slice(0, 100).map(([, ev]) => ev);
  }
  return rows.map((ev) => eventView(ev, user, from));
}

// ── Create and edit ──────────────────────────────────────────────────────────────────────────
function readFields(input, current) {
  const f = {};
  const text = (key, max, min = 0, label = key) => {
    const v = input[key] === undefined && current ? current[key] : String(input[key] || '').trim().slice(0, max);
    if (v.length < min) fail(`${label} needs at least ${min} characters`);
    return v;
  };
  f.title = text('title', 80, 3, 'Title').replace(/[\r\n]+/g, ' ');
  f.description = text('description', 4000);
  f.venue = text('venue', 120, 3, 'Venue').replace(/[\r\n]+/g, ' ');
  f.city = text('city', 60).replace(/[\r\n]+/g, ' ');
  f.category = CATEGORIES.includes(input.category) ? input.category : current?.category || 'other';
  const when = (key, column, label) => {
    if (input[key] === undefined && current) return current[column];
    const t = Date.parse(input[key]);
    if (!Number.isFinite(t)) fail(`Choose the ${label} date and time`);
    return new Date(t).toISOString();
  };
  f.starts_at = when('startsAt', 'starts_at', 'start');
  f.ends_at = when('endsAt', 'ends_at', 'end');
  if (f.ends_at <= f.starts_at) fail('The event must end after it starts');
  if (Date.parse(f.ends_at) - Date.parse(f.starts_at) > 30 * DAY) fail('An event can last 30 days at most');
  if ((!current || f.ends_at !== current.ends_at) && f.ends_at <= iso()) fail('The event must end in the future');
  f.tiers = readTiers(input, current);
  f.price = Math.min(...f.tiers.map((r) => r.price));
  f.capacity = f.tiers.reduce((n, r) => n + r.capacity, 0);
  const cover = input.coverUrl === undefined && current ? current.cover_url : String(input.coverUrl || '');
  if (cover && cover !== current?.cover_url && !UPLOADED.test(cover)) fail('Upload the cover photo again');
  f.cover_url = cover;

  const had = JSON.parse(current?.photos || '[]');
  const photos = input.photos === undefined ? had : input.photos;
  if (!Array.isArray(photos) || photos.length > MAX_PHOTOS) fail(`Add ${MAX_PHOTOS} photos at most`);
  f.photos = JSON.stringify(photos.map((p) => {
    const url = String(p?.url || '');
    if (!had.some((o) => o.url === url) && !UPLOADED.test(url)) fail('Upload that photo again');
    return { url, caption: String(p?.caption || '').trim().slice(0, 140) };
  }));

  if (input.lat === undefined && input.lon === undefined && current) {
    f.lat = current.lat;
    f.lon = current.lon;
  } else if (input.lat == null || input.lat === '') {
    f.lat = f.lon = null;
  } else {
    const lat = Number(input.lat), lon = Number(input.lon);
    if (input.lon == null || input.lon === '' || !validPoint(lat, lon)) fail('Set the location on the map again');
    f.lat = Math.round(lat * 1e6) / 1e6;
    f.lon = Math.round(lon * 1e6) / 1e6;
  }
  return f;
}

/** The ticket types in a request. Older app versions send just `price` and `capacity`: that is one type. */
function readTiers(input, current) {
  const had = current ? tiersOf(current.id) : [];
  let list = input.tiers;
  if (list === undefined) {
    if (had.length > 1) return had;
    const one = had[0] || { name: 'General', description: '', price: 0 };
    list = [{ ...one, price: input.price ?? one.price, capacity: input.capacity ?? one.capacity }];
  }
  if (!Array.isArray(list) || !list.length || list.length > MAX_TIERS) fail(`Add 1 to ${MAX_TIERS} ticket types`);
  const names = new Set();
  const used = new Set();
  const out = list.map((raw) => {
    const name = String(raw?.name || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (name.length < 2) fail('Give every ticket type a name');
    if (names.has(name.toLowerCase())) fail(`Two ticket types are called ${name}`);
    names.add(name.toLowerCase());
    const whole = (v, min, max, label) => {
      const n = v === '' || v == null ? NaN : Number(v);
      if (!Number.isInteger(n) || n < min || n > max) fail(`${name}: ${label} must be a whole number from ${min.toLocaleString()} to ${max.toLocaleString()}`);
      return n;
    };
    const old = raw.id ? had.find((r) => r.id === Number(raw.id)) : null;
    if (old) used.add(old.id);
    const capacity = whole(raw.capacity, 1, 100000, 'Number of seats');
    if (old && capacity < old.sold) fail(`${name}: ${old.sold} tickets are already taken; seats can't go below that`);
    return { id: old?.id, name, description: String(raw.description || '').trim().slice(0, 120), price: whole(raw.price, 0, 1000000, 'Ticket price'), capacity };
  });
  for (const r of had) if (r.sold && !used.has(r.id)) fail(`${r.name} has tickets taken, so it can't be removed`);
  return out;
}

function saveTiers(eventId, tiers) {
  const keep = tiers.filter((r) => r.id).map((r) => r.id);
  db.prepare(`DELETE FROM event_tiers WHERE event_id = ?${keep.length ? ` AND id NOT IN (${keep.map(() => '?').join(',')})` : ''}`).run(eventId, ...keep);
  tiers.forEach((r, i) => {
    if (r.id) {
      db.prepare('UPDATE event_tiers SET name = ?, description = ?, price = ?, capacity = ?, position = ? WHERE id = ?').run(r.name, r.description, r.price, r.capacity, i, r.id);
      db.prepare('UPDATE tickets SET tier_name = ? WHERE tier_id = ?').run(r.name, r.id);
    } else {
      db.prepare('INSERT INTO event_tiers (event_id, name, description, price, capacity, position) VALUES (?, ?, ?, ?, ?, ?)').run(eventId, r.name, r.description, r.price, r.capacity, i);
    }
  });
}

export function createEvent(user, input) {
  const f = readFields(input, null);
  if (f.starts_at <= iso()) fail('The event must start in the future');
  const running = db.prepare("SELECT COUNT(*) c FROM events WHERE organizer_id = ? AND status = 'published' AND ends_at >= ?").get(user.id, iso()).c;
  if (running >= MAX_UPCOMING_PER_ORGANIZER && !can(user, 'content.moderate')) fail(`You can have ${MAX_UPCOMING_PER_ORGANIZER} upcoming events at a time`);
  const ev = db.transaction(() => {
    const id = Number(db.prepare(
      `INSERT INTO events (organizer_id, title, description, category, venue, city, cover_url, starts_at, ends_at, price, capacity, created_at, lat, lon, photos)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(user.id, f.title, f.description, f.category, f.venue, f.city, f.cover_url, f.starts_at, f.ends_at, f.price, f.capacity, iso(), f.lat, f.lon, f.photos).lastInsertRowid);
    saveTiers(id, f.tiers);
    const roomId = Number(db.prepare(
      "INSERT INTO rooms (name, slug, description, icon, owner_id, is_private, capacity) VALUES (?, ?, ?, '🎫', ?, 0, 500)"
    ).run(f.title.slice(0, 40), `event-${id}-${crypto.randomBytes(3).toString('hex')}`, `Talk about ${f.title}`.slice(0, 200), user.id).lastInsertRowid);
    db.prepare("INSERT INTO room_members (room_id, user_id, role) VALUES (?, ?, 'admin')").run(roomId, user.id);
    db.prepare('UPDATE events SET room_id = ? WHERE id = ?').run(roomId, id);
    return getEvent(id);
  })();
  const fans = db.prepare('SELECT follower_id AS id FROM follows WHERE followee_id = ? LIMIT 1000').all(user.id).map((r) => r.id);
  tell(fans, ev.id, `🎪 ${user.username} published a new event: ${ev.title}`);
  awardXpOnce(user.id, 30, `event published #${ev.id}`);
  return ev;
}

const holders = (eventId) => db.prepare("SELECT user_id FROM tickets WHERE event_id = ? AND status != 'cancelled'").all(eventId).map((r) => r.user_id);
const tell = (userIds, eventId, message) => { for (const id of userIds) pushAlert(id, 'event', { message, eventId }); };

export function updateEvent(user, id, input) {
  const ev = mustEvent(id);
  if (!canManage(ev, user)) fail('Only the organizer can change this event', 403);
  if (ev.status !== 'published' || ev.ends_at < iso()) fail('This event can no longer be changed');
  const f = readFields(input, ev);
  db.transaction(() => {
  saveTiers(ev.id, f.tiers);
  db.prepare(
    `UPDATE events SET title=?, description=?, category=?, venue=?, city=?, cover_url=?, starts_at=?, ends_at=?, price=?, capacity=?,
       lat=?, lon=?, photos=?, reminded_at = CASE WHEN starts_at != ? THEN NULL ELSE reminded_at END WHERE id=?`
  ).run(f.title, f.description, f.category, f.venue, f.city, f.cover_url, f.starts_at, f.ends_at, f.price, f.capacity, f.lat, f.lon, f.photos, f.starts_at, ev.id);
  })();
  db.prepare('UPDATE rooms SET name = ?, description = ? WHERE id = ?').run(f.title.slice(0, 40), `Talk about ${f.title}`.slice(0, 200), ev.room_id);
  if (f.starts_at !== ev.starts_at || f.venue !== ev.venue || f.lat !== ev.lat || f.lon !== ev.lon) tell(holders(ev.id), ev.id, `📅 ${f.title}: the time or venue changed. Please check before you go.`);
  return getEvent(ev.id);
}

// Closing the room to newcomers takes it out of every public list; people already in keep it.
const closeRoom = (roomId) => db.prepare('UPDATE rooms SET is_private = 1 WHERE id = ?').run(roomId);

export function cancelEvent(user, id) {
  const ev = mustEvent(id);
  if (user && !canManage(ev, user)) fail('Only the organizer can cancel this event', 403);
  if (ev.status !== 'published') fail('This event is already cancelled');
  if (ev.paid_out_at || (ev.ends_at < iso() && !(user && can(user, 'content.moderate')))) fail('This event has already finished');
  const sold = db.prepare("SELECT * FROM tickets WHERE event_id = ? AND status != 'cancelled'").all(ev.id);
  db.transaction(() => {
    for (const t of sold) {
      if (t.price_paid > 0) addCredit(t.user_id, t.price_paid, `event refund: #${ev.id}`);
      db.prepare("UPDATE tickets SET status = 'cancelled', cancelled_at = ? WHERE id = ?").run(iso(), t.id);
    }
    refundPromos(ev.id);
    db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(ev.id);
    closeRoom(ev.room_id);
  }).immediate();
  for (const t of sold) pushAlert(t.user_id, 'event', { message: `❌ ${ev.title} was cancelled.${t.price_paid ? ` ${t.price_paid.toLocaleString()} mivooCredit refunded.` : ''}`, eventId: ev.id });
  return getEvent(ev.id);
}

// ── Tickets ──────────────────────────────────────────────────────────────────────────────────
export function buyTicket(user, eventId, tierId) {
  const ticketId = db.transaction(() => {
    const ev = mustEvent(eventId);
    if (ev.status !== 'published') fail('This event was cancelled');
    if (ev.ends_at < iso()) fail('This event has finished');
    if (ev.organizer_id === user.id) fail('You are the organizer — you do not need a ticket');
    if (myTicket(ev.id, user.id)) fail('You already have a ticket for this event', 409);
    const tiers = tiersOf(ev.id);
    const tier = tierId ? tiers.find((r) => r.id === Number(tierId)) : tiers.length === 1 ? tiers[0] : null;
    if (!tier) fail(tierId ? 'That ticket type is no longer offered' : 'Choose a ticket type (update the app if you can\'t see them)');
    if (tier.sold >= tier.capacity) fail(tiers.length > 1 ? `${tier.name} is sold out` : 'Sold out', 409);
    if (tier.price > 0) {
      if (getCredit(user.id) < tier.price) fail(`Not enough mivooCredit — this ticket costs ${tier.price.toLocaleString()}`, 402);
      addCredit(user.id, -tier.price, `event ticket: #${ev.id}`);
    }
    return Number(db.prepare('INSERT INTO tickets (event_id, user_id, code, price_paid, created_at, tier_id, tier_name) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(ev.id, user.id, newCode(), tier.price, iso(), tier.id, tier.name).lastInsertRowid);
  }).immediate();
  const ev = getEvent(eventId);
  awardXpOnce(user.id, tiersOf(ev.id).some((r) => r.price > 0) ? 25 : 10, `event ticket #${ev.id}`);
  pushAlert(ev.organizer_id, 'event', { message: `🎟️ ${user.username} got a ticket for ${ev.title}`, eventId: ev.id });
  return ticketId;
}

export async function ticketView(t) {
  const ev = getEvent(t.event_id);
  return {
    id: t.id,
    eventId: ev.id,
    code: t.code,
    qr: t.status === 'cancelled' ? '' : await qrDataUrl(t.code),
    status: t.status,
    pricePaid: t.price_paid,
    tierName: t.tier_name,
    lat: ev.lat,
    lon: ev.lon,
    checkedInAt: t.checked_in_at,
    emailedAt: t.emailed_at,
    emailError: t.email_error ? 'We could not send the email. Use "Email my ticket" to try again.' : '',
    title: ev.title,
    venue: ev.venue,
    city: ev.city,
    startsAt: ev.starts_at,
    endsAt: ev.ends_at,
    eventStatus: ev.status,
    coverUrl: ev.cover_url,
  };
}

export async function myTickets(userId) {
  const rows = db.prepare(
    `SELECT t.* FROM tickets t JOIN events e ON e.id = t.event_id
     WHERE t.user_id = ? AND t.status != 'cancelled' ORDER BY (e.ends_at < ?) ASC, e.starts_at ASC LIMIT 60`
  ).all(userId, iso());
  return Promise.all(rows.map(ticketView));
}

export async function sendTicketEmail(ticketId) {
  const t = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
  if (!t || t.status === 'cancelled') return false;
  const note = (sql, value) => db.prepare(sql).run(value, t.id);
  try {
    if (!smtpReady()) throw new Error('Email is not set up on this server');
    const ev = getEvent(t.event_id);
    const user = db.prepare('SELECT username, email FROM users WHERE id = ?').get(t.user_id);
    const png = await QRCode.toBuffer(QR_PREFIX + t.code, { width: 360, margin: 2 });
    await sendMail({ to: user.email, ...ticketEmail({ event: ev, ticket: t, username: user.username, png }) });
    db.prepare("UPDATE tickets SET emailed_at = ?, email_error = '' WHERE id = ?").run(iso(), t.id);
    return true;
  } catch (e) {
    console.error('[events] ticket email failed:', e.message);
    note('UPDATE tickets SET email_error = ? WHERE id = ?', String(e.message).slice(0, 200));
    return false;
  }
}

const lastResend = new Map();
export async function resendTicket(user, eventId) {
  const t = myTicket(Number(eventId), user.id) || fail('You have no ticket for this event', 404);
  if (Date.now() - (lastResend.get(t.id) || 0) < 60000) fail('Just sent — wait a minute before asking again', 429);
  lastResend.set(t.id, Date.now());
  if (!(await sendTicketEmail(t.id))) fail('The email could not be sent right now', 502);
}

export function cancelMyTicket(user, eventId) {
  return db.transaction(() => {
    const ev = mustEvent(eventId);
    const t = myTicket(ev.id, user.id) || fail('You have no ticket for this event', 404);
    if (t.status === 'used') fail('This ticket was already used at the door');
    if (ev.starts_at <= iso()) fail('Tickets can only be returned before the event starts');
    if (t.price_paid > 0) addCredit(user.id, t.price_paid, `event refund: #${ev.id}`);
    db.prepare("UPDATE tickets SET status = 'cancelled', cancelled_at = ? WHERE id = ?").run(iso(), t.id);
    return t.price_paid;
  }).immediate();
}

// ── Door ─────────────────────────────────────────────────────────────────────────────────────
const attendee = (ticketId) => db.prepare(
  `SELECT t.id AS ticketId, t.code, t.status, t.price_paid AS pricePaid, t.tier_name AS tierName, t.created_at AS boughtAt, t.checked_in_at AS checkedInAt,
          u.id AS userId, u.username, u.display_name AS displayName, d.username AS checkedInBy
   FROM tickets t JOIN users u ON u.id = t.user_id LEFT JOIN users d ON d.id = t.checked_in_by WHERE t.id = ?`
).get(ticketId);

/** Verifies a scanned or typed code and lets the person in — once. */
export function checkIn(user, eventId, rawCode) {
  const ev = mustEvent(eventId);
  if (!isDoorStaff(ev, user)) fail('Only the organizer and door staff can check tickets', 403);
  if (ev.status !== 'published') return { ok: false, result: 'cancelled', message: 'This event was cancelled' };
  const code = cleanCode(rawCode);
  const t = db.prepare('SELECT * FROM tickets WHERE code = ?').get(code);
  if (!t) return { ok: false, result: 'invalid', message: 'Not a valid ticket' };
  if (t.event_id !== ev.id) return { ok: false, result: 'wrong_event', message: 'This ticket is for a different event' };
  if (t.status === 'cancelled') return { ok: false, result: 'returned', message: 'This ticket was returned or cancelled' };
  const changed = db.prepare("UPDATE tickets SET status = 'used', checked_in_at = ?, checked_in_by = ? WHERE id = ? AND status = 'valid'").run(iso(), user.id, t.id).changes;
  const who = attendee(t.id);
  const person = { ticketId: who.ticketId, username: who.username, displayName: who.displayName, tierName: who.tierName, checkedInAt: who.checkedInAt, checkedInBy: who.checkedInBy };
  if (!changed) return { ok: false, result: 'already_used', message: `Already checked in: ${who.username}`, attendee: person };
  awardXpOnce(t.user_id, 40, `event attended #${ev.id}`);
  return { ok: true, result: 'admitted', message: `Welcome, ${who.displayName || who.username}! · ${who.tierName}`, attendee: person };
}

export function undoCheckIn(user, eventId, ticketId) {
  const ev = mustEvent(eventId);
  if (!isOrganizer(ev, user)) fail('Only the organizer can undo a check-in', 403);
  const n = db.prepare("UPDATE tickets SET status = 'valid', checked_in_at = NULL, checked_in_by = NULL WHERE id = ? AND event_id = ? AND status = 'used'").run(Number(ticketId), ev.id).changes;
  if (!n) fail('That ticket is not checked in');
}

// ── Organizer dashboard ──────────────────────────────────────────────────────────────────────
export function dashboard(user, eventId) {
  const ev = mustEvent(eventId);
  if (!isDoorStaff(ev, user)) fail('Only the organizer and door staff can open this', 403);
  const full = canManage(ev, user);
  const count = db.prepare(
    `SELECT COALESCE(SUM(status != 'cancelled'), 0) sold, COALESCE(SUM(status = 'used'), 0) checkedIn,
            COALESCE(SUM(status = 'cancelled'), 0) returned,
            COALESCE(SUM(CASE WHEN status != 'cancelled' THEN price_paid ELSE 0 END), 0) revenue
     FROM tickets WHERE event_id = ?`
  ).get(ev.id);
  const base = { sold: count.sold, checkedIn: count.checkedIn, capacity: ev.capacity };
  const tiers = db.prepare(
    `SELECT r.id, r.name, r.price, r.capacity,
            COALESCE(SUM(t.status != 'cancelled'), 0) sold, COALESCE(SUM(t.status = 'used'), 0) checkedIn,
            COALESCE(SUM(CASE WHEN t.status != 'cancelled' THEN t.price_paid ELSE 0 END), 0) revenue
     FROM event_tiers r LEFT JOIN tickets t ON t.tier_id = r.id WHERE r.event_id = ? GROUP BY r.id ORDER BY r.position, r.id`
  ).all(ev.id);
  if (!full) return { stats: base, full: false, tiers: tiers.map(({ revenue, ...r }) => r), attendees: [], salesByDay: [], staff: [] };
  return {
    full: true,
    tiers,
    stats: { ...base, returned: count.returned, revenue: count.revenue, paidOutAt: ev.paid_out_at },
    attendees: db.prepare("SELECT id FROM tickets WHERE event_id = ? ORDER BY status = 'cancelled', id DESC LIMIT 2000").all(ev.id)
      .map((r) => { const a = attendee(r.id); a.email = db.prepare('SELECT email FROM users WHERE id = ?').get(a.userId).email; return a; }),
    salesByDay: db.prepare("SELECT substr(created_at, 1, 10) day, COUNT(*) sold FROM tickets WHERE event_id = ? AND status != 'cancelled' GROUP BY day ORDER BY day").all(ev.id),
    staff: db.prepare('SELECT u.id, u.username FROM event_staff s JOIN users u ON u.id = s.user_id WHERE s.event_id = ?').all(ev.id),
  };
}

export function attendeesCsv(user, eventId) {
  const d = dashboard(user, eventId);
  if (!d.full) fail('Only the organizer can export the list', 403);
  // A leading = + - @ would run as a formula in a spreadsheet.
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const rows = [['Ticket code', 'Username', 'Name', 'Email', 'Type', 'Status', 'Paid', 'Bought at', 'Checked in at', 'Checked in by']];
  for (const a of d.attendees) rows.push([a.code, a.username, a.displayName, a.email, a.tierName, a.status, a.pricePaid, a.boughtAt, a.checkedInAt, a.checkedInBy]);
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export function addStaff(user, eventId, username) {
  const ev = mustEvent(eventId);
  if (!isOrganizer(ev, user)) fail('Only the organizer can add door staff', 403);
  const person = db.prepare('SELECT id, username FROM users WHERE username = ? COLLATE NOCASE AND is_bot = 0').get(String(username || '').trim().replace(/^@/, '')) || fail('No member with that username', 404);
  if (person.id === user.id) fail('You are already the organizer');
  if (db.prepare('SELECT COUNT(*) c FROM event_staff WHERE event_id = ?').get(ev.id).c >= 20) fail('20 door staff at most');
  const added = db.prepare('INSERT OR IGNORE INTO event_staff (event_id, user_id) VALUES (?, ?)').run(ev.id, person.id).changes;
  if (added) pushAlert(person.id, 'event', { message: `🚪 ${user.username} added you as door staff for ${ev.title}`, eventId: ev.id });
}

export function removeStaff(user, eventId, userId) {
  const ev = mustEvent(eventId);
  if (!isOrganizer(ev, user)) fail('Only the organizer can remove door staff', 403);
  db.prepare('DELETE FROM event_staff WHERE event_id = ? AND user_id = ?').run(ev.id, Number(userId));
}

// ── Announcements and ratings ────────────────────────────────────────────────────────────────
export function postUpdate(user, eventId, message) {
  const ev = mustEvent(eventId);
  if (!canManage(ev, user)) fail('Only the organizer can post updates', 403);
  if (ev.status !== 'published') fail('This event was cancelled');
  const text = String(message || '').trim().slice(0, 300);
  if (text.length < 3) fail('Write the update first');
  const recent = db.prepare('SELECT COUNT(*) c FROM event_updates WHERE event_id = ? AND created_at >= ?').get(ev.id, new Date(Date.now() - 3600000).toISOString()).c;
  if (recent >= 5) fail('Five updates an hour at most', 429);
  db.prepare('INSERT INTO event_updates (event_id, message, created_at) VALUES (?, ?, ?)').run(ev.id, text, iso());
  tell(holders(ev.id), ev.id, `📣 ${ev.title}: ${text}`);
}
export const eventUpdates = (eventId) => db.prepare('SELECT id, message, created_at AS createdAt FROM event_updates WHERE event_id = ? ORDER BY id DESC LIMIT 20').all(eventId);

export function rateEvent(user, eventId, stars) {
  const ev = mustEvent(eventId);
  const t = myTicket(ev.id, user.id);
  if (t?.status !== 'used') fail('Only people who attended can rate an event', 403);
  if (ev.starts_at > iso()) fail('You can rate the event once it starts');
  const n = Number(stars);
  if (!Number.isInteger(n) || n < 1 || n > 5) fail('Choose 1 to 5 stars');
  db.prepare('INSERT INTO event_ratings (event_id, user_id, stars) VALUES (?, ?, ?) ON CONFLICT(event_id, user_id) DO UPDATE SET stars = excluded.stars').run(ev.id, user.id, n);
  awardXpOnce(user.id, 5, `event rated #${ev.id}`);
}

// ── Hourly jobs: day-before reminders, organizer payouts, closing old event rooms ────────────
export function eventJobs(now = Date.now()) {
  const at = (ms) => new Date(ms).toISOString();
  for (const ev of db.prepare("SELECT * FROM events WHERE status = 'published' AND reminded_at IS NULL AND starts_at > ? AND starts_at <= ?").all(at(now), at(now + DAY))) {
    db.prepare('UPDATE events SET reminded_at = ? WHERE id = ?').run(at(now), ev.id);
    const going = holders(ev.id);
    tell(going, ev.id, `⏰ ${ev.title} starts soon at ${ev.venue}. Have your QR ticket ready.`);
    const curious = db.prepare('SELECT user_id FROM event_interest WHERE event_id = ?').all(ev.id).map((r) => r.user_id).filter((id) => !going.includes(id));
    tell(curious, ev.id, `⏰ ${ev.title} starts soon at ${ev.venue}. You marked it as interesting.`);
  }
  // A deleted organizer can't run the event: give everyone their money back.
  for (const ev of db.prepare("SELECT id FROM events WHERE status = 'published' AND paid_out_at IS NULL AND organizer_id NOT IN (SELECT id FROM users)").all()) {
    try { cancelEvent(null, ev.id); } catch (e) { console.error('[events] orphan cancel', ev.id, e.message); }
  }
  // Pay a day after the end, which leaves time to step in if something went wrong.
  for (const ev of db.prepare("SELECT * FROM events WHERE status = 'published' AND paid_out_at IS NULL AND ends_at <= ?").all(at(now - DAY))) {
    const total = db.prepare("SELECT COALESCE(SUM(price_paid), 0) s FROM tickets WHERE event_id = ? AND status != 'cancelled'").get(ev.id).s;
    db.transaction(() => {
      if (total > 0) addCredit(ev.organizer_id, total, `event payout: #${ev.id}`);
      db.prepare('UPDATE events SET paid_out_at = ? WHERE id = ?').run(at(now), ev.id);
    }).immediate();
    if (total > 0) pushAlert(ev.organizer_id, 'event', { message: `💰 ${ev.title}: ${total.toLocaleString()} mivooCredit from ticket sales is in your wallet.`, eventId: ev.id });
  }
  for (const ev of db.prepare("SELECT room_id FROM events WHERE ends_at <= ? AND room_id IN (SELECT id FROM rooms WHERE is_private = 0)").all(at(now - 7 * DAY))) closeRoom(ev.room_id);
}

/** `[event:ID]` in a chat message carries the event's name, so previews and older apps can show it. */
export const nameEvents = (text) => text.replace(/\[event:(\d{1,9})(?:\|[^\]]*)?\]/g, (token, id) => {
  const title = db.prepare("SELECT title FROM events WHERE id = ? AND status != 'draft'").get(Number(id))?.title;
  const name = title?.replace(/[[\]|\s]+/g, ' ').trim();
  return name ? `[event:${id}|${name}]` : `[event:${id}]`;
});

/** The same message as plain words, for alerts. */
export const plainEvents = (text) => text.replace(/\[event:\d{1,9}(?:\|([^\]]*))?\]/g, (_t, name) => `🎟️ ${name || 'Shared an event'}`);
