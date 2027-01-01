// What people can see and do about their own account: where they are signed in, a copy of their
// data, what became of their reports, and taking back a deletion request.
import { db, getSetting } from './db.js';
import { pushAlert } from './alerts.js';
import { disconnectSessions } from './realtime.js';
import { deviceIdOf } from './switches.js';

export const deletionGraceDays = () => Math.max(7, Number(getSetting('deletion_grace_days', '7')) || 7);

/** Signing in with the password takes a deletion request back, as the delete screen promises. */
export function cancelDeletion(userId, { notify = true } = {}) {
  const row = db.prepare('SELECT security_json FROM user_preferences WHERE user_id = ?').get(userId);
  let security;
  try { security = JSON.parse(row?.security_json || '{}'); } catch { return false; }
  if (!security?.delete_requested_at) return false;
  security.delete_requested_at = null;
  db.prepare('UPDATE user_preferences SET security_json = ? WHERE user_id = ?').run(JSON.stringify(security), userId);
  db.prepare('DELETE FROM deletion_requests WHERE user_id = ?').run(userId);
  if (notify) pushAlert(userId, 'system', { message: '✅ You signed in, so your account will not be deleted.' });
  return true;
}

// --- Devices ----------------------------------------------------------------------------------
export function sessions(userId, currentSid) {
  return db.prepare(`SELECT session_id AS sid, device_model AS model, device_os AS os, browser, city, country, ip, created_at AS at
      FROM user_login_history WHERE user_id = ? AND is_active = 1 AND created_at > datetime('now','-30 days') ORDER BY id DESC LIMIT 30`)
    .all(userId)
    .map(({ sid, ip, model, os, browser, city, country, at }) => ({
      device: [model, os, browser].filter(Boolean).join(' · ') || 'Unknown device',
      place: [city, country].filter(Boolean).join(', ') || ip,
      at, current: !!currentSid && sid === currentSid,
    }));
}

export function signOutOthers(userId, currentSid) {
  if (!currentSid) return { error: 'Sign in again first, then try this.', status: 409 };
  const others = db.prepare('SELECT DISTINCT session_id AS sid FROM user_login_history WHERE user_id = ? AND is_active = 1 AND session_id != ?').all(userId, currentSid);
  db.prepare("UPDATE user_login_history SET is_active = 0, ended_at = datetime('now') WHERE user_id = ? AND session_id != ?").run(userId, currentSid);
  db.prepare('DELETE FROM remember_tokens WHERE user_id = ? AND sid != ?').run(userId, currentSid);
  for (const o of others) if (o.sid) disconnectSessions(userId, { sessionId: o.sid, reason: 'You were signed out from another device.' });
  return { ok: true, signedOut: others.length };
}

/** Call before a new sign-in is recorded: tells the owner when it comes from a device never seen. */
export function warnNewDevice(userId, req) {
  const device = deviceIdOf(req);
  if (!device) return;
  const seen = db.prepare("SELECT COUNT(*) AS n, SUM(device_id = ?) AS same FROM user_login_history WHERE user_id = ? AND device_id != ''").get(device, userId);
  if (seen.n && !seen.same) {
    pushAlert(userId, 'system', { message: '🔐 New sign-in to your account from another device. Not you? Change your password, then open Settings → Your devices and sign the others out.' });
  }
}

// --- Reports you made ---------------------------------------------------------------------------
export const myReports = (userId) => db.prepare(`SELECT kind, reason, status, created_at AS at FROM content_reports WHERE reporter_id = ? ORDER BY id DESC LIMIT 50`)
  .all(userId)
  .map((r) => ({ ...r, outcome: r.status === 'open' ? 'Being checked' : r.status === 'dismissed' ? 'No rule broken' : 'We took action' }));

// --- A copy of your data ------------------------------------------------------------------------
// Only what belongs to this person. No password or PIN hashes, and nothing other people wrote.
export function exportData(userId) {
  const all = (sql) => db.prepare(sql).all(userId);
  const prefs = db.prepare('SELECT notif_json, privacy_json FROM user_preferences WHERE user_id = ?').get(userId);
  const json = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
  return {
    exportedAt: new Date().toISOString(),
    profile: db.prepare(`SELECT username, email, phone, display_name, bio, dob, gender, country, location_name, level, xp, mik_credit, created_at FROM users WHERE id = ?`).get(userId),
    settings: { notifications: json(prefs?.notif_json), privacy: json(prefs?.privacy_json) },
    posts: all("SELECT headline, detail, image_url, video_url, created_at FROM buzz_feed WHERE actor_id = ? AND kind = 'post' ORDER BY id"),
    comments: all('SELECT content, created_at FROM buzz_comments WHERE user_id = ? ORDER BY id'),
    messagesYouSent: all(`SELECT r.name AS room, m.content, m.created_at FROM messages m JOIN rooms r ON r.id = m.room_id WHERE m.user_id = ? AND m.is_deleted = 0 ORDER BY m.id DESC LIMIT 20000`),
    creditHistory: all('SELECT amount, reason, created_at FROM credit_log WHERE user_id = ? ORDER BY id'),
    giftsReceived: all('SELECT name, price, message, created_at FROM gifts WHERE recipient_id = ? ORDER BY id'),
    giftsSent: all('SELECT name, price, message, created_at FROM gifts WHERE sender_id = ? ORDER BY id'),
    tickets: all('SELECT e.title AS event, t.status, t.price_paid, t.created_at FROM tickets t JOIN events e ON e.id = t.event_id WHERE t.user_id = ?'),
    following: all('SELECT u.username, f.created_at FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ?'),
    blocked: all('SELECT u.username, b.created_at FROM user_blocks b JOIN users u ON u.id = b.blocked_user_id WHERE b.user_id = ?'),
    signIns: all('SELECT ip, city, country, device_os, browser, device_model, created_at FROM user_login_history WHERE user_id = ? ORDER BY id DESC LIMIT 200'),
    reportsYouMade: myReports(userId),
    support: all('SELECT t.subject, t.status, m.from_staff, m.body, m.created_at FROM support_messages m JOIN support_tickets t ON t.id = m.ticket_id WHERE t.user_id = ? ORDER BY m.id'),
  };
}
