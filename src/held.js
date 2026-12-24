// Rooms a signed-in device is in. They stay until the person leaves the room, exits the app or
// signs out; minimizing, refreshing, a lost signal or a server restart don't take them out.
import { db } from './db.js';

/** A device that has not been back for this long is no longer counted as inside. */
export const HOLD_MS = 12 * 60 * 60 * 1000;

const fresh = () => Date.now() - HOLD_MS;

export function holdRoom(userId, sessionId, roomId) {
  db.prepare(`INSERT INTO held_rooms (user_id, session_id, room_id, seen_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, session_id, room_id) DO UPDATE SET seen_at = excluded.seen_at`).run(userId, sessionId, roomId, Date.now());
}

export function touchRooms(userId, sessionId) {
  db.prepare('UPDATE held_rooms SET seen_at = ? WHERE user_id = ? AND session_id = ?').run(Date.now(), userId, sessionId);
}

export function dropRoom(userId, sessionId, roomId) {
  db.prepare('DELETE FROM held_rooms WHERE user_id = ? AND session_id = ? AND room_id = ?').run(userId, sessionId, roomId);
}

/** Removed by a moderator or banned: gone on every device. */
export function dropRoomEverywhere(userId, roomId) {
  db.prepare('DELETE FROM held_rooms WHERE user_id = ? AND room_id = ?').run(userId, roomId);
}

export function heldRooms(userId, sessionId) {
  return db.prepare('SELECT room_id FROM held_rooms WHERE user_id = ? AND session_id = ? AND seen_at > ?')
    .all(userId, sessionId, fresh()).map((r) => r.room_id);
}

export function heldByAny(userId, roomId) {
  return !!db.prepare('SELECT 1 FROM held_rooms WHERE user_id = ? AND room_id = ? AND seen_at > ?').get(userId, roomId, fresh());
}

export const pruneHeld = () => db.prepare('DELETE FROM held_rooms WHERE seen_at <= ?').run(fresh());

export const allHeld = () => db.prepare('SELECT DISTINCT user_id, room_id FROM held_rooms WHERE seen_at > ?').all(fresh());
