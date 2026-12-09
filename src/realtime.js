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

// Kick any live Socket.IO sessions for userId that don't match `keepSessionId`
// (or ALL sessions if keepSessionId is null). Enforces single-device login in real time.
export function kickUserOtherSessions(userId, keepSessionId = null, { reason = '', device = '' } = {}) {
  if (!io) return 0;
  const sids = presence.get(userId);
  if (!sids || sids.size === 0) return 0;
  let kicked = 0;
  const msg =
    reason ||
    'Your account was signed in on another device. Only one device can be logged in at a time.';
  for (const sockId of [...sids]) {
    const sock = io.sockets.sockets.get(sockId);
    if (!sock) continue;
    if (keepSessionId && sock.sessionId === keepSessionId) continue;
    kicked++;
    try {
      sock.emit('session:kicked', {
        code: 'SESSION_REPLACED',
        reason: msg,
        device: device || '',
      });
      setTimeout(() => {
        try { sock.disconnect(true); } catch {}
      }, 150);
    } catch {}
  }
  return kicked;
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

// --- Per-room live message & system ring buffer (for continuous minimize sync) ---
let globalSyncSeq = 0;
const roomLiveBuffer = new Map(); // roomId -> [{ syncSeq, kind: 'message'|'system', ... }]
const MAX_ROOM_BUFFER = 160;

export function nextSyncSeq() {
  return ++globalSyncSeq;
}

export function latestRoomSeq(roomId) {
  const buf = roomLiveBuffer.get(Number(roomId));
  return buf && buf.length ? buf[buf.length - 1].syncSeq : globalSyncSeq;
}

export function recordRoomEvent(roomId, entry) {
  const rid = Number(roomId);
  if (!rid || !entry) return null;
  const syncSeq = entry.syncSeq || nextSyncSeq();
  const stamped = { ...entry, syncSeq };
  let buf = roomLiveBuffer.get(rid);
  if (!buf) {
    buf = [];
    roomLiveBuffer.set(rid, buf);
  }
  buf.push(stamped);
  if (buf.length > MAX_ROOM_BUFFER) {
    buf.splice(0, buf.length - MAX_ROOM_BUFFER);
  }
  return stamped;
}

export function getRoomEventsSince(roomId, sinceSeq = 0, limit = 80) {
  const buf = roomLiveBuffer.get(Number(roomId)) || [];
  const s = Number(sinceSeq) || 0;
  const filtered = s > 0 ? buf.filter((e) => e.syncSeq > s) : buf.slice(-limit);
  return filtered.slice(-limit);
}
