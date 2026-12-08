// Holds the live Socket.IO server instance plus presence bookkeeping so any
// module can emit without creating an import cycle with server.js.
export let io = null;

// userId -> Set of socket ids (a user may have several tabs/devices open)
export const presence = new Map();

export function setIo(instance) {
  io = instance;
}

export function markOnline(userId, socketId) {
  if (!presence.has(userId)) presence.set(userId, new Set());
  presence.get(userId).add(socketId);
}

export function markOffline(userId, socketId) {
  const set = presence.get(userId);
  if (!set) return false;
  set.delete(socketId);
  if (set.size === 0) {
    presence.delete(userId);
    return true; // fully offline now
  }
  return false;
}

export function isOnline(userId) {
  return presence.has(userId);
}

export function onlineUserIds() {
  return [...presence.keys()];
}

// --- Live room participation -------------------------------------------------
// roomId -> Set of userIds currently *in* the room (joined a chat tab).
export const roomPresence = new Map();

export function joinRoomPresence(roomId, userId) {
  if (!roomPresence.has(roomId)) roomPresence.set(roomId, new Set());
  roomPresence.get(roomId).add(userId);
}

export function leaveRoomPresence(roomId, userId) {
  const set = roomPresence.get(roomId);
  if (!set) return;
  set.delete(userId);
  if (set.size === 0) roomPresence.delete(roomId);
}

export function roomParticipants(roomId) {
  return [...(roomPresence.get(roomId) || [])];
}

export function roomCount(roomId) {
  return roomPresence.get(roomId)?.size || 0;
}
