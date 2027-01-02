// Server-side room moderation rules, shared by slash-commands, REST routes and the socket layer.
// Everything that decides "may this person act on / enter / speak" lives here so clients stay thin.
import { dropRoomEverywhere } from './held.js';
import { db } from './db.js';
import { io, leaveRoomPresence } from './realtime.js';
import { botWhisper } from './bot.js';
import { can, isStaff, rankOf } from './perms.js';
import { coversCountry } from './roles.js';

export const KICK_COOLDOWN_MIN = 30;
const MOD_RATE = { max: 10, windowMin: 5 }; // room mods only; global staff are exempt

db.exec(`
CREATE TABLE IF NOT EXISTS room_kicks (
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  until TEXT NOT NULL, by_id INTEGER,
  PRIMARY KEY (room_id, user_id)
);
CREATE TABLE IF NOT EXISTS mod_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER, actor_id INTEGER, target_id INTEGER,
  action TEXT NOT NULL, reason TEXT DEFAULT '', detail TEXT DEFAULT '', snapshot TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mod_actions_actor ON mod_actions(actor_id, created_at);`);
if (!db.prepare('PRAGMA table_info(room_bans)').all().some((c) => c.name === 'until')) db.exec("ALTER TABLE room_bans ADD COLUMN until TEXT DEFAULT ''");

const nowIso = () => new Date().toISOString();
const roomRole = (roomId, userId) => db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId)?.role || null;

/** Higher number = more power. Global staff always outrank room-level roles. */
export function powerOf(room, user) {
  if (!user) return 0;
  if (user.role === 'super_admin') return 100;
  const global = isStaff(user) ? 10 + rankOf(user.role) : 0;
  const rr = room.owner_id === user.id ? 'admin' : roomRole(room.id, user.id);
  // Country staff stand above room roles, inside their own country only.
  const country = coversCountry(user, room.country_code) ? (user.role === 'country_admin' ? 8 : 7) : 0;
  const local = Math.max(country, rr === 'admin' ? 5 : rr === 'mod' ? 3 : 0);
  return Math.max(global, local);
}

/** Returns an error string when `actor` may not kick/ban/mute `target`, else null. */
export function actOnError(room, actor, target) {
  if (!target) return "Can't find that user.";
  if (target.id === actor.id) return "You can't do that to yourself.";
  if (target.is_bot) return "You can't moderate a bot.";
  if (powerOf(room, actor) <= powerOf(room, target)) return "You can only act on people ranked below you.";
  return null;
}

export const fmtRemaining = (ms) => {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 90) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 90) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
};

export const logMod = (room, actor, target, action, reason = '', detail = '') => {
  let snapshot = '';
  try {
    snapshot = JSON.stringify(db.prepare(`SELECT m.id, u.username, m.content, m.created_at FROM messages m LEFT JOIN users u ON u.id = m.user_id
      WHERE m.room_id = ? ORDER BY m.id DESC LIMIT 20`).all(room.id).reverse());
  } catch { /* snapshot is best-effort */ }
  db.prepare('INSERT INTO mod_actions (room_id, actor_id, target_id, action, reason, detail, snapshot) VALUES (?,?,?,?,?,?,?)')
    .run(room.id, actor?.id || null, target?.id || null, action, String(reason || '').slice(0, 200), String(detail || '').slice(0, 200), snapshot);
};

/** Room mods that kick/ban in bulk get frozen for a while ("room nuking" guard). */
export function modRateError(room, actor) {
  if (isStaff(actor) || room.owner_id === actor.id || coversCountry(actor, room.country_code)) return null;
  const since = new Date(Date.now() - MOD_RATE.windowMin * 60000).toISOString().replace('T', ' ').slice(0, 19);
  const n = db.prepare("SELECT COUNT(*) c FROM mod_actions WHERE actor_id = ? AND action IN ('kick','ban') AND created_at > ?").get(actor.id, since).c;
  return n >= MOD_RATE.max ? `Too many kicks/bans in a short time — your moderator powers are paused for ${MOD_RATE.windowMin} minutes.` : null;
}

/** Throws the user out of the room on the server side; the client only mirrors it. */
export function removeFromRoom(room, targetId) {
  db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(room.id, targetId);
  leaveRoomPresence(room.id, targetId);
  dropRoomEverywhere(targetId, room.id);
  io?.to(`user:${targetId}`).emit('room:kicked', { roomId: room.id });
  io?.in(`user:${targetId}`).fetchSockets().then((list) => list.forEach((s) => {
    s.leave(`room:${room.id}`);
    s.roomIds?.delete(room.id);
  })).catch(() => {});
}

export function kickUser(room, actor, target, reason = '') {
  const until = new Date(Date.now() + KICK_COOLDOWN_MIN * 60000).toISOString();
  db.prepare('INSERT OR REPLACE INTO room_kicks (room_id, user_id, until, by_id) VALUES (?,?,?,?)').run(room.id, target.id, until, actor.id);
  logMod(room, actor, target, 'kick', reason, `${KICK_COOLDOWN_MIN} min cooldown`);
  removeFromRoom(room, target.id);
  botWhisper(room.id, target.id, `👢 You were kicked from ${room.name} by @${actor.username}${reason ? ` — ${reason}` : ''}. You can come back in ${KICK_COOLDOWN_MIN} minutes.`);
}

export function banUser(room, actor, target, reason = '', minutes = 0) {
  const until = minutes ? new Date(Date.now() + minutes * 60000).toISOString() : '';
  db.prepare('INSERT OR REPLACE INTO room_bans (room_id, user_id, by_id, until) VALUES (?, ?, ?, ?)').run(room.id, target.id, actor.id, until);
  logMod(room, actor, target, 'ban', reason, minutes ? `${minutes} min` : 'permanent');
  removeFromRoom(room, target.id);
}

export function silenceUser(room, actor, target, minutes, reason = '') {
  const until = new Date(Date.now() + minutes * 60000).toISOString();
  db.prepare('INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)').run(room.id, target.id);
  db.prepare('UPDATE room_members SET is_muted = 1, muted_until = ? WHERE room_id = ? AND user_id = ?').run(until, room.id, target.id);
  logMod(room, actor, target, 'silence', reason, `${minutes} min`);
  io?.to(`user:${target.id}`).emit('room:muted', { roomId: room.id, until, minutes, by: actor.username, reason });
  botWhisper(room.id, target.id,
    `🔇 *You have been silenced* by @${actor.username} for ${minutes} min${reason ? ` — ${reason}` : ''}.\n⏳ Time remaining: ${fmtRemaining(minutes * 60000)}\n⚠️ You can read the chat but not send messages. Repeated violations can lead to a kick or a ban.`);
}

export function unsilenceUser(room, actor, target) {
  db.prepare('UPDATE room_members SET is_muted = 0, muted_until = NULL WHERE room_id = ? AND user_id = ?').run(room.id, target.id);
  logMod(room, actor, target, 'unsilence');
  io?.to(`user:${target.id}`).emit('room:unmuted', { roomId: room.id });
  botWhisper(room.id, target.id, `🔊 You can chat again — @${actor.username} lifted your silence.`);
}

/** Active silence for a member, or null (and clears an expired one). */
export function userSilence(roomId, userId) {
  const m = db.prepare('SELECT id, is_muted, muted_until FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId);
  if (!m?.is_muted) return null;
  if (!m.muted_until) return { remaining: Infinity };
  const left = new Date(m.muted_until).getTime() - Date.now();
  if (left > 0) return { remaining: left };
  db.prepare('UPDATE room_members SET is_muted = 0, muted_until = NULL WHERE id = ?').run(m.id);
  return null;
}

const warned = new Map();
/** Whispers the warning at most once per 8 s so a spamming muted user cannot flood themselves. */
export function warnSilenced(roomId, userId, text) {
  const k = `${roomId}:${userId}`;
  if (Date.now() - (warned.get(k) || 0) < 8000) return;
  warned.set(k, Date.now());
  botWhisper(roomId, userId, text);
}

export function silenceMessage(remaining) {
  const left = remaining === Infinity ? 'until a moderator lifts it' : fmtRemaining(remaining);
  return `🔇 You have been silenced — you can't send messages right now.\n⏳ Time remaining: ${left}\n⚠️ Keep following the room rules; repeated violations lead to a kick or a ban.`;
}

/** Why `user` may not enter `room` right now (or null). One rule-set for join, rejoin and REST. */
export function joinBlock(room, user) {
  const enterAny = can(user, 'chat.enter_any');
  const rr = roomRole(room.id, user.id);
  const privileged = enterAny || room.owner_id === user.id || ['admin', 'mod'].includes(rr);
  if (room.is_private && !rr && !enterAny) return 'This room is invite-only';
  if (room.is_locked && !privileged) return '🔒 This room is currently locked by the room admin';
  if (privileged) return null;
  const ban = db.prepare('SELECT until FROM room_bans WHERE room_id = ? AND user_id = ?').get(room.id, user.id);
  if (ban) {
    const left = ban.until ? new Date(ban.until).getTime() - Date.now() : Infinity;
    if (left > 0) return left === Infinity ? '🚫 You are banned from this room' : `🚫 You are banned from this room for another ${fmtRemaining(left)}.`;
    db.prepare('DELETE FROM room_bans WHERE room_id = ? AND user_id = ?').run(room.id, user.id);
  }
  const k = db.prepare('SELECT until FROM room_kicks WHERE room_id = ? AND user_id = ?').get(room.id, user.id);
  if (k) {
    const left = new Date(k.until).getTime() - Date.now();
    if (left > 0) return `👢 You were kicked from this room. You can rejoin in ${fmtRemaining(left)}.`;
    db.prepare('DELETE FROM room_kicks WHERE room_id = ? AND user_id = ?').run(room.id, user.id);
  }
  if ((room.min_level || 0) > (user.level || 0)) return `🎖️ You need level ${room.min_level} to join this room`;
  return null;
}

export const roomSilenceLeft = (room) => {
  const left = room.silenced_until ? new Date(room.silenced_until).getTime() - Date.now() : 0;
  return left > 0 ? left : 0;
};
export const canSpeakInSilencedRoom = (room, user) => room.owner_id === user.id || ['admin', 'mod'].includes(roomRole(room.id, user.id)) || can(user, 'chat.moderate');

// Room moderators who have not signed in for 30 days lose the role (stale accounts must not be raid tools).
export function stripInactiveMods() {
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
  const rows = db.prepare(`SELECT m.id, m.room_id, m.user_id FROM room_members m JOIN users u ON u.id = m.user_id
    WHERE m.role = 'mod' AND COALESCE(NULLIF(u.last_seen, ''), u.last_login, u.created_at) < ?`).all(cutoff);
  for (const r of rows) {
    db.prepare("UPDATE room_members SET role = 'member' WHERE id = ?").run(r.id);
    db.prepare('INSERT INTO mod_actions (room_id, actor_id, target_id, action, reason) VALUES (?, NULL, ?, ?, ?)').run(r.room_id, r.user_id, 'auto-strip-mod', 'inactive 30 days');
    io?.to(`room:${r.room_id}`).emit('room:member-updated', { roomId: r.room_id, userId: r.user_id, role: 'member' });
  }
  return rows.length;
}
setTimeout(() => { try { stripInactiveMods(); } catch (e) { console.error('strip mods', e.message); } }, 60000).unref();
setInterval(() => { try { stripInactiveMods(); } catch (e) { console.error('strip mods', e.message); } }, 6 * 3600000).unref();
