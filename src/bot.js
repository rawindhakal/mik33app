// Shared platform bot. All games/commands post as a single "BOT" identity so
// users aren't confused by per-game bot names.
import { db } from './db.js';
import { io, recordRoomEvent, nextSyncSeq } from './realtime.js';
import { hydrateMessage } from './routes/messages.routes.js';
import { botLabel } from './botlabel.js';

let cachedId = null;
export function getBotId() {
  if (cachedId) return cachedId;
  cachedId = db.prepare('SELECT id FROM users WHERE is_bot = 1 ORDER BY id LIMIT 1').get()?.id || null;
  return cachedId;
}

export function botSay(roomId, text, opts = {}) {
  const uid = getBotId();
  if (!uid) return;
  const info = db.prepare('INSERT INTO messages (room_id, user_id, content) VALUES (?, ?, ?)').run(roomId, uid, text);
  const msg = hydrateMessage(info.lastInsertRowid);
  if (msg) {
    msg.displayName = botLabel(roomId);
    if (opts.botName) msg.displayName = String(opts.botName).replace(/\bbot$/i, 'BOT');
    if (opts.gameTag) msg.gameTag = opts.gameTag;
    msg.syncSeq = nextSyncSeq();
    recordRoomEvent(roomId, { kind: 'message', message: msg, syncSeq: msg.syncSeq });
  }
  io?.to(`room:${roomId}`).emit('message:new', msg);
}

// Private warning/notice shown ONLY to the target user (never saved or broadcast publicly in the room).
export function botWhisper(roomId, userId, text, kind = '') {
  if (!io || !userId || !text) return;
  io.to(`user:${userId}`).emit('room:system', { roomId, text, private: true, ...(kind ? { kind } : {}) });
}
