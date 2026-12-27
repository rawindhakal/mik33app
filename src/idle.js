// Chatrooms let go of people who have not sent anything for a while. Their tab stays with a
// Rejoin button; rejoining is a new visit, so only new messages show. Direct messages are exempt.

export const IDLE_MINUTES = Number(process.env.ROOM_IDLE_MINUTES) || 45;

const lastActive = new Map(); // `${userId}:${roomId}` -> ms
const idledOut = new Set(); // removed for inactivity and not yet back
const key = (userId, roomId) => `${userId}:${roomId}`;

/** Joined, sent a message or command, or reacted. */
export function touchActivity(userId, roomId) {
  lastActive.set(key(userId, roomId), Date.now());
}

export function forgetActivity(userId, roomId) {
  lastActive.delete(key(userId, roomId));
  idledOut.delete(key(userId, roomId));
}

export const wasIdledOut = (userId, roomId) => idledOut.has(key(userId, roomId));

/** Of the (user_id, room_id) pairs now inside rooms, the ones that have run out of time. */
export function takeIdle(inside, now = Date.now()) {
  const out = [];
  for (const { user_id: userId, room_id: roomId } of inside) {
    const k = key(userId, roomId);
    const seen = lastActive.get(k);
    if (seen === undefined) lastActive.set(k, now); // after a restart the clock starts again
    else if (now - seen >= IDLE_MINUTES * 60000) {
      lastActive.delete(k);
      idledOut.add(k);
      out.push({ userId, roomId });
    }
  }
  return out;
}
