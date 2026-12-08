import { db } from './db.js';
import { io } from './realtime.js';

// Persist an alert and push it live to the user as a `mikAlert` event.
export function pushAlert(userId, type, payload = {}) {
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
