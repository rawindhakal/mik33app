import { db } from './db.js';
import { io } from './realtime.js';
import { pushForAlert } from './push.js';

const ALERT_PREF_KEY = {
  gift: 'gifts_received',
  friend_request: 'friend_requests',
  follow: 'new_followers',
  friend_accept: 'friend_requests_accepted',
  footprint: 'profile_visits',
  mention: 'mentions',
  buzz_like: 'comment_like',
  level_up: 'achievements',
  achievement: 'achievements',
};

function isAlertAllowed(userId, type) {
  // Coins received, direct messages, official announcements & system alerts ALWAYS come through.
  if (type === 'credit' || type === 'dm' || type === 'system' || type === 'announcement') return true;
  try {
    const row = db.prepare('SELECT notif_json FROM user_preferences WHERE user_id = ?').get(userId);
    if (!row?.notif_json) return true;
    const prefs = JSON.parse(row.notif_json);
    if (prefs.push_enabled === false) return false;
    const key = ALERT_PREF_KEY[type];
    if (key && prefs[key] === false) return false;
  } catch {}
  return true;
}

// Persist an alert and push it live to the user as a `mikAlert` event.
export function pushAlert(userId, type, payload = {}) {
  if (!isAlertAllowed(userId, type)) return null;
  const body = JSON.stringify(payload);
  const info = db
    .prepare('INSERT INTO alerts (user_id, type, body) VALUES (?, ?, ?)')
    .run(userId, type, body);
  const alert = {
    id: info.lastInsertRowid,
    type,
    body: payload,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  io?.to(`user:${userId}`).emit('mikAlert', alert);
  pushForAlert(userId, type, payload);
  return alert;
}

export function listAlerts(userId, { archived = false, includeAll = false } = {}) {
  const sql = includeAll
    ? 'SELECT * FROM alerts WHERE user_id = ? ORDER BY id DESC LIMIT 100'
    : 'SELECT * FROM alerts WHERE user_id = ? AND COALESCE(is_archived, 0) = ? ORDER BY id DESC LIMIT 60';
  const rows = includeAll ? db.prepare(sql).all(userId) : db.prepare(sql).all(userId, archived ? 1 : 0);
  return rows.map((a) => ({
    id: a.id,
    type: a.type,
    body: JSON.parse(a.body || '{}'),
    isRead: !!a.is_read,
    isArchived: !!a.is_archived,
    createdAt: a.created_at,
  }));
}

export function archiveAlert(userId, alertId, archived = true) {
  return db
    .prepare('UPDATE alerts SET is_archived = ?, is_read = 1 WHERE id = ? AND user_id = ?')
    .run(archived ? 1 : 0, alertId, userId);
}
