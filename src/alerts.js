import { db } from './db.js';
import { io } from './realtime.js';

const ALERT_PREF_KEY = {
  gift: 'gifts_received',
  friend_request: 'friend_requests',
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
  return alert;
}

export function listAlerts(userId) {
  return db
    .prepare('SELECT * FROM alerts WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(userId)
    .map((a) => ({
      id: a.id,
      type: a.type,
      body: JSON.parse(a.body || '{}'),
      isRead: !!a.is_read,
      createdAt: a.created_at,
    }));
}
