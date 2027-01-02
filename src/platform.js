// Running the platform from the admin panel: account deletion, backups, support, scheduled
// announcements, alerts, media review, events, merchants, wallets and growth.
import { isVip } from './roles.js';
import { fileURLToPath } from 'node:url';
import fs from 'fs';
import path from 'path';
import { db, getSetting, setSetting } from './db.js';
import { config } from './config.js';
import { io, disconnectSessions } from './realtime.js';
import { pushAlert } from './alerts.js';
import { sendMail, smtpReady } from './mailer.js';
import { cancelEvent } from './events.js';
import { removePhoto } from './uploads.js';
import { removeVideo } from './videos.js';
import { isStaff } from './perms.js';
import { cancelDeletion, deletionGraceDays } from './account.js';

const num = (key, fallback) => { const n = Number(getSetting(key, String(fallback))); return Number.isFinite(n) ? n : fallback; };
const DAY = 86400000;

// --- Account deletion -------------------------------------------------------------------------
// The grace period counts from when the server first saw the request, never from the phone's clock.
export function syncDeletions() {
  const asking = db.prepare('SELECT user_id, security_json FROM user_preferences WHERE security_json LIKE \'%delete_requested_at%\'').all()
    .filter((r) => { try { return !!JSON.parse(r.security_json).delete_requested_at; } catch { return false; } })
    .map((r) => r.user_id);
  for (const id of [...asking]) {
    if (db.prepare('SELECT 1 FROM deletion_requests WHERE user_id = ?').get(id)) continue;
    // Asked before this server was counting: someone who has signed in since has already taken it back.
    const back = db.prepare(`SELECT 1 FROM user_login_history h JOIN user_preferences p ON p.user_id = h.user_id
      WHERE h.user_id = ? AND datetime(h.created_at) > datetime(json_extract(p.security_json, '$.delete_requested_at'))`).get(id);
    if (back) { cancelDeletion(id, { notify: false }); asking.splice(asking.indexOf(id), 1); }
    else db.prepare('INSERT INTO deletion_requests (user_id, first_seen) VALUES (?, ?)').run(id, Date.now());
  }
  for (const r of db.prepare('SELECT user_id FROM deletion_requests').all()) {
    if (!asking.includes(r.user_id)) db.prepare('DELETE FROM deletion_requests WHERE user_id = ?').run(r.user_id);
  }
}
export function deletionQueue() {
  syncDeletions();
  const grace = deletionGraceDays() * DAY;
  return db.prepare('SELECT d.user_id AS userId, d.first_seen AS asked, u.username, u.email, u.role FROM deletion_requests d JOIN users u ON u.id = d.user_id ORDER BY d.first_seen').all()
    .map((r) => ({ ...r, due: r.asked + grace }));
}
export function deleteAccount(userId) {
  const u = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(userId);
  if (!u) return { error: 'User not found', status: 404 };
  if (isStaff(u)) return { error: 'Remove the staff role before deleting this account.', status: 403 };
  // Ticket buyers get their money back before the organizer disappears.
  for (const ev of db.prepare("SELECT id FROM events WHERE organizer_id = ? AND status = 'published' AND paid_out_at IS NULL").all(u.id)) {
    try { cancelEvent(null, ev.id); } catch (e) { console.error('[deletion] event', ev.id, e.message); }
  }
  disconnectSessions(u.id, { reason: 'This account was deleted.' });
  db.transaction(() => {
    db.prepare("UPDATE messages SET is_deleted = 1, content = '', image_url = '' WHERE user_id = ?").run(u.id);
    db.prepare('DELETE FROM buzz_feed WHERE actor_id = ?').run(u.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  })();
  return { ok: true, username: u.username };
}
export function processDeletions() {
  if (getSetting('auto_delete', '1') === '0') return 0;
  let n = 0;
  for (const r of deletionQueue()) if (r.due <= Date.now() && deleteAccount(r.userId).ok) n++;
  return n;
}

// --- Backups ----------------------------------------------------------------------------------
const backupDir = () => path.join(path.dirname(path.resolve(config.dbFile)), 'backups');
const KEEP = 3;
export function listBackups() {
  try {
    return fs.readdirSync(backupDir()).filter((f) => f.endsWith('.db')).sort().reverse()
      .map((name) => { const s = fs.statSync(path.join(backupDir(), name)); return { name, size: s.size, at: s.mtimeMs }; });
  } catch { return []; }
}
export const backupPath = (name) => (listBackups().some((b) => b.name === name) ? path.join(backupDir(), name) : null);
let backingUp = false;
export async function runBackup() {
  if (backingUp) return { error: 'A backup is already running.' };
  backingUp = true;
  try {
    fs.mkdirSync(backupDir(), { recursive: true, mode: 0o700 });
    const name = `mig33-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.db`;
    await db.backup(path.join(backupDir(), name));
    fs.chmodSync(path.join(backupDir(), name), 0o600);
    for (const old of listBackups().slice(KEEP)) fs.unlinkSync(path.join(backupDir(), old.name));
    setSetting('backup_error', '');
    return { ok: true, name };
  } catch (e) {
    setSetting('backup_error', e.message);
    return { error: e.message };
  } finally { backingUp = false; }
}

// --- Support ----------------------------------------------------------------------------------
export function openTicket(user, subject, body) {
  const s = String(subject || '').trim().slice(0, 100), b = String(body || '').trim().slice(0, 1500);
  if (!s || !b) return { error: 'Write a subject and a message.', status: 400 };
  if (db.prepare("SELECT COUNT(*) c FROM support_tickets WHERE user_id = ? AND status != 'closed'").get(user.id).c >= 5) {
    return { error: 'You already have 5 open requests. We will answer those first.', status: 429 };
  }
  const id = Number(db.prepare('INSERT INTO support_tickets (user_id, subject) VALUES (?, ?)').run(user.id, s).lastInsertRowid);
  db.prepare('INSERT INTO support_messages (ticket_id, by_name, body) VALUES (?, ?, ?)').run(id, user.username, b);
  return { ok: true, id };
}
export function replyTicket(ticketId, by, body, fromStaff) {
  const t = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(ticketId);
  if (!t || (!fromStaff && t.user_id !== by.id)) return { error: 'Request not found', status: 404 };
  const b = String(body || '').trim().slice(0, 1500);
  if (!b) return { error: 'Write a message.', status: 400 };
  db.prepare('INSERT INTO support_messages (ticket_id, from_staff, by_name, body) VALUES (?, ?, ?, ?)').run(t.id, fromStaff ? 1 : 0, by.username, b);
  db.prepare("UPDATE support_tickets SET status = ?, updated_at = datetime('now') WHERE id = ?").run(fromStaff ? 'answered' : 'open', t.id);
  if (fromStaff) pushAlert(t.user_id, 'system', { message: `💬 mivoo support answered "${t.subject}". Open Help to read it.` });
  return { ok: true };
}
export const ticketsOf = (userId) => withMessages(db.prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20').all(userId));
// Members' requests come first.
export const allTickets = (status) => withMessages(db.prepare(
  `SELECT t.*, u.username FROM support_tickets t JOIN users u ON u.id = t.user_id ${status === 'closed' ? "WHERE t.status = 'closed'" : "WHERE t.status != 'closed'"} ORDER BY t.status = 'open' DESC, t.updated_at DESC LIMIT 100`).all()
  .map((t) => ({ ...t, priority: isVip({ id: t.user_id }) }))
  .sort((a, b) => (b.status === 'open') - (a.status === 'open') || b.priority - a.priority));
const withMessages = (tickets) => tickets.map((t) => ({
  ...t, messages: db.prepare('SELECT from_staff AS staff, by_name AS by, body, created_at AS at FROM support_messages WHERE ticket_id = ? ORDER BY id').all(t.id),
}));

// --- Scheduled announcements ------------------------------------------------------------------
export function runScheduled() {
  const due = db.prepare("SELECT * FROM scheduled_pushes WHERE status = 'waiting' AND send_at <= ?").all(Date.now());
  for (const p of due) {
    db.prepare("UPDATE scheduled_pushes SET status = 'sending' WHERE id = ?").run(p.id);
    let sql = 'SELECT id FROM users WHERE is_bot = 0 AND is_banned = 0 AND level >= ?';
    const args = [p.min_level];
    if (p.country) { sql += " AND (LOWER(COALESCE(country,'')) = LOWER(?) OR LOWER(COALESCE(geo_country,'')) = LOWER(?))"; args.push(p.country, p.country); }
    const people = db.prepare(sql).all(...args);
    for (const u of people) pushAlert(u.id, 'system', { message: `📢 ${p.title}: ${p.body}` });
    // Only an announcement to everyone belongs on the announcements page.
    if (!p.country && p.min_level <= 1) db.prepare('INSERT INTO announcements (title, body) VALUES (?, ?)').run(p.title, p.body);
    db.prepare("UPDATE scheduled_pushes SET status = 'sent', sent = ? WHERE id = ?").run(people.length, p.id);
  }
  return due.length;
}

// --- Alerts to the team -----------------------------------------------------------------------
let serverErrors = [];
export const noteServerError = () => { serverErrors = serverErrors.filter((t) => Date.now() - t < 600000); serverErrors.push(Date.now()); };
export function alertTeam(key, message, { cooldownMin = 60 } = {}) {
  const last = num(`alerted_${key}`, 0);
  if (Date.now() - last < cooldownMin * 60000) return false;
  setSetting(`alerted_${key}`, Date.now());
  const team = db.prepare("SELECT id, email FROM users WHERE role IN ('super_admin','platform_admin') AND is_bot = 0").all();
  for (const a of team) pushAlert(a.id, 'system', { message: `🛎️ ${message}` });
  if (getSetting('alert_email', '0') === '1' && smtpReady()) {
    for (const a of team) if (a.email) sendMail({ to: a.email, subject: 'mivoo admin alert', text: message }).catch((e) => console.error('[alert]', e.message));
  }
  return true;
}
export function checkAlerts() {
  const open = db.prepare("SELECT COUNT(*) c FROM (SELECT 1 FROM content_reports WHERE status = 'open' GROUP BY kind, target_id)").get().c;
  if (open >= num('alert_reports', 10)) alertTeam('reports', `${open} reported items are waiting in the Action Center.`, { cooldownMin: 360 });
  if (serverErrors.filter((t) => Date.now() - t < 600000).length >= 20) alertTeam('errors', 'The server hit 20 or more errors in the last 10 minutes.');
  if (getSetting('backup_error', '')) alertTeam('backup', `The database backup failed: ${getSetting('backup_error', '')}`, { cooldownMin: 720 });
}

// --- Media review -----------------------------------------------------------------------------
export function recentMedia(kind) {
  if (kind === 'story') {
    return db.prepare("SELECT s.id, s.image_url AS image, s.video_url AS video, s.created_at AS at, u.id AS userId, u.username FROM stories s JOIN users u ON u.id = s.user_id WHERE s.image_url != '' OR s.video_url != '' ORDER BY s.id DESC LIMIT 60").all();
  }
  if (kind === 'chat') {
    return db.prepare("SELECT m.id, m.image_url AS image, '' AS video, m.created_at AS at, u.id AS userId, u.username FROM messages m JOIN users u ON u.id = m.user_id JOIN rooms r ON r.id = m.room_id WHERE m.image_url != '' AND m.is_deleted = 0 AND r.slug NOT LIKE 'dm-%' ORDER BY m.id DESC LIMIT 60").all();
  }
  if (kind === 'avatar') {
    return db.prepare("SELECT id, json_extract(avatar, '$.value') AS image, '' AS video, created_at AS at, id AS userId, username FROM users WHERE avatar LIKE '%/uploads/avatars/%' AND is_bot = 0 ORDER BY id DESC LIMIT 60").all();
  }
  return db.prepare("SELECT b.id, b.image_url AS image, b.video_url AS video, b.created_at AS at, u.id AS userId, u.username FROM buzz_feed b JOIN users u ON u.id = b.actor_id WHERE b.kind = 'post' AND (b.image_url != '' OR b.video_url != '') ORDER BY b.id DESC LIMIT 60").all();
}
export function removeMedia(kind, id) {
  const item = recentMedia(kind).find((m) => m.id === id);
  if (!item) return { error: 'It is already gone.', status: 404 };
  if (kind === 'story') db.prepare('DELETE FROM stories WHERE id = ?').run(id);
  else if (kind === 'chat') {
    const m = db.prepare('SELECT room_id FROM messages WHERE id = ?').get(id);
    db.prepare("UPDATE messages SET is_deleted = 1, content = '', image_url = '' WHERE id = ?").run(id);
    io?.to(`room:${m.room_id}`).emit('message:deleted', { id, roomId: m.room_id });
  } else if (kind === 'avatar') db.prepare("UPDATE users SET avatar = '{}' WHERE id = ?").run(id);
  else db.prepare('DELETE FROM buzz_feed WHERE id = ?').run(id);
  // Delete the file too, so the link stops working.
  if (item.image) removePhoto(item.image);
  if (item.video) removeVideo(item.video);
  if (kind === 'avatar' && item.image?.startsWith('/uploads/avatars/')) {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'uploads', 'avatars', path.basename(item.image));
    fs.rmSync(file, { force: true });
  }
  pushAlert(item.userId, 'system', { message: '🚫 A photo or video of yours was removed for breaking the rules.' });
  return { ok: true, username: item.username };
}

// --- Events -----------------------------------------------------------------------------------
export const adminEvents = () => db.prepare(`SELECT e.id, e.title, e.city, e.starts_at AS startsAt, e.status, e.hidden, e.price, e.capacity, u.username AS organizer,
    (SELECT COUNT(*) FROM tickets t WHERE t.event_id = e.id AND t.status != 'cancelled') AS sold,
    (SELECT COALESCE(SUM(price_paid),0) FROM tickets t WHERE t.event_id = e.id AND t.status != 'cancelled') AS takings
  FROM events e LEFT JOIN users u ON u.id = e.organizer_id ORDER BY e.id DESC LIMIT 100`).all();

// --- Merchants --------------------------------------------------------------------------------
export const merchants = () => db.prepare(`SELECT u.id, u.username, u.level, u.is_merchant AS active, u.merchant_blocked AS blocked,
    (SELECT COUNT(*) FROM merchant_items i WHERE i.merchant_id = u.id) AS items,
    (SELECT COUNT(*) FROM transactions t WHERE t.seller_id = u.id) AS sales,
    (SELECT COALESCE(SUM(amount),0) FROM transactions t WHERE t.seller_id = u.id) AS earned
  FROM users u WHERE u.is_merchant = 1 OR u.merchant_blocked = 1 ORDER BY u.merchant_blocked, u.id DESC LIMIT 200`).all();
export function setMerchant(userId, active) {
  const r = db.prepare('UPDATE users SET is_merchant = ?, merchant_blocked = ? WHERE id = ?').run(active ? 1 : 0, active ? 0 : 1, userId);
  if (!r.changes) return { error: 'User not found', status: 404 };
  pushAlert(userId, 'system', { message: active ? '🏪 Your merchant account is active again.' : '🏪 Your merchant account was suspended by the mivoo team.' });
  return { ok: true };
}

// --- Wallets ----------------------------------------------------------------------------------
const since = (days) => new Date(Date.now() - days * DAY).toISOString();
const nameOf = (id) => db.prepare('SELECT username FROM users WHERE id = ?').get(id)?.username || `#${id}`;
const withName = (id) => ({ userId: id, username: nameOf(id), frozen: !!db.prepare('SELECT wallet_frozen f FROM users WHERE id = ?').get(id)?.f });
export function fraudSignals() {
  const big = num('fraud_amount', 50000);
  const large = db.prepare('SELECT sender_id, receiver_id, amount, type, ts FROM ledger WHERE sender_id > 0 AND receiver_id > 0 AND amount >= ? AND ts >= ? ORDER BY id DESC LIMIT 50').all(big, since(7))
    .map((r) => ({ from: withName(r.sender_id), to: withName(r.receiver_id), amount: r.amount, type: r.type, at: r.ts }));
  const collectors = db.prepare('SELECT receiver_id AS id, COUNT(DISTINCT sender_id) AS senders, SUM(amount) AS total FROM ledger WHERE sender_id > 0 AND receiver_id > 0 AND ts >= ? GROUP BY receiver_id HAVING senders >= 5 ORDER BY total DESC LIMIT 30').all(since(1))
    .map((r) => ({ ...withName(r.id), senders: r.senders, total: r.total }));
  const frozen = db.prepare('SELECT id FROM users WHERE wallet_frozen = 1').all().map((r) => withName(r.id));
  return { threshold: big, large, collectors, frozen };
}
export function freezeWallet(userId, frozen) {
  const u = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(userId);
  if (!u) return { error: 'User not found', status: 404 };
  if (u.role === 'super_admin') return { error: 'The super admin cannot be frozen.', status: 403 };
  db.prepare('UPDATE users SET wallet_frozen = ? WHERE id = ?').run(frozen ? 1 : 0, u.id);
  pushAlert(u.id, 'system', { message: frozen ? '🧊 Your wallet is frozen while we check recent activity. Contact support from Help.' : '✅ Your wallet is working again.' });
  return { ok: true, username: u.username };
}

// --- Growth -----------------------------------------------------------------------------------
export function growth() {
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * DAY).toISOString().slice(0, 10));
  const from = days[0];
  const map = (sql) => new Map(db.prepare(sql).all(from).map((r) => [r.d, r.c]));
  const signups = map("SELECT date(created_at) d, COUNT(*) c FROM users WHERE is_bot = 0 AND date(created_at) >= ? GROUP BY d");
  db.exec('CREATE TEMP TABLE IF NOT EXISTS seen (user_id INTEGER, d TEXT); DELETE FROM seen;');
  db.prepare(`INSERT INTO seen SELECT user_id, date(created_at) FROM user_login_history WHERE date(created_at) >= ?
    UNION SELECT m.user_id, date(m.created_at) FROM messages m JOIN users u ON u.id = m.user_id WHERE u.is_bot = 0 AND date(m.created_at) >= ?`).run(from, from);
  const active = new Map(db.prepare('SELECT d, COUNT(DISTINCT user_id) c FROM seen GROUP BY d').all().map((r) => [r.d, r.c]));
  const messages = map("SELECT date(m.created_at) d, COUNT(*) c FROM messages m JOIN users u ON u.id = m.user_id WHERE u.is_bot = 0 AND date(m.created_at) >= ? GROUP BY d");
  // Of the people who joined N days before today or earlier, how many came back N days after joining.
  const back = (n) => {
    const r = db.prepare(`SELECT COUNT(*) joined, SUM(EXISTS (SELECT 1 FROM seen s WHERE s.user_id = u.id AND s.d = date(u.created_at, '+${n} day'))) returned
      FROM users u WHERE u.is_bot = 0 AND date(u.created_at) >= ? AND date(u.created_at) <= date('now', '-${n} day')`).get(from);
    return { joined: r.joined, returned: r.returned || 0 };
  };
  return {
    days: days.map((d) => ({ day: d, signups: signups.get(d) || 0, active: active.get(d) || 0, messages: messages.get(d) || 0 })),
    day1: back(1), day7: back(7),
  };
}

export function startOpsJobs() {
  const safely = (fn) => async () => { try { await fn(); } catch (e) { console.error('[ops]', e.message); } };
  setInterval(safely(() => { runScheduled(); }), 60000).unref();
  setInterval(safely(() => { checkAlerts(); }), 600000).unref();
  const hourly = safely(async () => {
    processDeletions();
    const last = listBackups()[0]?.at || 0;
    if (getSetting('backup_auto', '1') !== '0' && Date.now() - last > 23 * 3600000) await runBackup();
  });
  setInterval(hourly, 3600000).unref();
  setTimeout(hourly, 120000).unref();
}
