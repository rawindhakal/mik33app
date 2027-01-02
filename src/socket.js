import { restrictedFor, isNewUser, LINK_WAIT, strangerDmProblem } from './roles.js';
import { db, getSetting } from './db.js';
import { holdRoom, touchRooms, dropRoom, dropRoomEverywhere, heldRooms, heldByAny, pruneHeld, allHeld } from './held.js';
import { nameEvents, plainEvents } from './events.js';
import { IDLE_MINUTES, touchActivity, forgetActivity, wasIdledOut, takeIdle } from './idle.js';
import { verifyToken, getUserById, isTokenRevoked, isSessionEnded } from './auth.js';
import { mustVerifyEmail } from './middleware.js';
import { allowSocketEvent, clearSocketBuckets } from './security.js';
import { awardXp, addCoins, grantAchievement } from './leveling.js';
import { hydrateMessage } from './routes/messages.routes.js';
import { can, entersSilently } from './perms.js';
import { joinBlock, userSilence, silenceMessage, warnSilenced, roomSilenceLeft, canSpeakInSilencedRoom, fmtRemaining } from './modtools.js';
import { ownPhotoUrl } from './uploads.js';
import { memberRole } from './routes/rooms.routes.js';
import { stickerError } from './routes/store.routes.js';
import { friendIdsOf } from './routes/friends.routes.js';
import { handleLowcardCommand, ensureBigGameRunning, isBigGameRoom } from './lowcard.js';
import { roomStartGame } from './botlabel.js';
import { MIN_START_BID } from './botlabel.js';
import { handleEmote } from './emotes.js';
import { handleGift, nameGifts, plainGifts } from './gifts.js';
import { handleDiceCommand } from './dice.js';
import { handleCricketCommand } from './cricket.js';
import { handleGameControl, getRoomGameState, gameActive, bootContinuousGames, flappyReport } from './games.js';
import { handleRoomCommand } from './roomcmd.js';
import { useEntryFx } from './routes/extras.routes.js';
import { handleFunCommand, onRoomChatMessage } from './funcmds.js';
import { baccaratDeal, baccaratState } from './baccarat.js';
import { isBaccaratTable } from './games-suite.js';
import { botSay, botWhisper } from './bot.js';
import { moderate } from './moderation.js';
import { helpReply } from './helpbot.js';
import { pushAlert } from './alerts.js';
import { areFriends } from './social.js';
import { beamLinked } from './routes/beam.routes.js';
import { registerCrashSocket } from './crash.js';
import { registerDuelSocket } from './duel.js';
import { registerLiveSocket } from './live.js';
import { roomProblem, featureOn, offMessage, socketGate, blockedByMaintenance, hasLink } from './switches.js';
import { touchFriendStreak } from './engage.js';
import {
  markOnline, markOffline, isOnline,
  joinRoomPresence, leaveRoomPresence, roomParticipants, roomCount,
  nextSyncSeq, latestRoomSeq, recordRoomEvent, getRoomEventsSince,
} from './realtime.js';
import {
  roomBotCount, sampleRoomBotParticipants,
  onUserEnteredRoom, onRealUserMessage,
} from './chatbots.js';

// Per-user cooldown so XP/coins can't be farmed by spamming (bounded & pruned).
const lastReward = new Map();
const REWARD_COOLDOWN_MS = 8000;
const firstMsgChecked = new Set();
// In-memory reactions for synthetic/bot messages (id < 0), bounded to 1000 entries.
const ephemeralReactions = new Map(); // messageId -> Map<emoji, Set<userId>>

setInterval(() => {
  const cutoff = Date.now() - 60000;
  for (const [uid, ts] of lastReward.entries()) {
    if (ts < cutoff) lastReward.delete(uid);
  }
  if (firstMsgChecked.size > 50000) firstMsgChecked.clear();
}, 5 * 60 * 1000).unref();

// Coalesced room count broadcaster — fast updates so Chatrooms main list stays live on enter & leave,
// and never broadcasts counts for private/DM rooms.
const pendingRoomCounts = new Map();
function displayRoomCount(roomId, isPrivateOrDm = false) {
  return roomCount(roomId) + (isPrivateOrDm ? 0 : roomBotCount(roomId));
}

function broadcastRoomCount(io, roomId, isPrivate, immediate = false) {
  if (isPrivate) return;
  const emitNow = () => {
    pendingRoomCounts.delete(roomId);
    io.emit('room:count', {
      roomId,
      live: displayRoomCount(roomId, false),
      liveHumans: roomCount(roomId),
    });
  };
  if (immediate) {
    const prev = pendingRoomCounts.get(roomId);
    if (prev) clearTimeout(prev);
    emitNow();
    return;
  }
  if (pendingRoomCounts.has(roomId)) return;
  const timer = setTimeout(emitNow, 180);
  timer.unref?.();
  pendingRoomCounts.set(roomId, timer);
}

// Track active DM typing timers so stuck typing indicators NEVER linger
const dmTypingTimers = new Map(); // `${roomId}:${userId}` -> Timeout
function clearDmTyping(io, roomId, userId) {
  const key = `${roomId}:${userId}`;
  const prev = dmTypingTimers.get(key);
  if (prev) {
    clearTimeout(prev);
    dmTypingTimers.delete(key);
    io.to(`room:${roomId}`).emit('typing', { roomId, userId, username: getUserById(userId)?.username || '', isTyping: false });
  }
}

function emitPublicRoomSystem(io, roomId, text, kind = 'sys') {
  const syncSeq = nextSyncSeq();
  const payload = { roomId, text, kind, syncSeq };
  recordRoomEvent(roomId, { kind: 'system', system: payload, syncSeq });
  io.to(`room:${roomId}`).emit('room:system', payload);
}

// Build the live participant list for a room (single batched JOIN, zero N+1) + active room bots.
function participantList(roomId) {
  const ids = roomParticipants(roomId);
  const room = db.prepare('SELECT owner_id, is_private, slug FROM rooms WHERE id = ?').get(roomId);
  const isDmOrPriv = !!(room?.is_private || room?.slug?.startsWith('dm-'));
  const humans = ids.length
    ? db
        .prepare(
          `SELECT u.id, u.username, u.display_name, u.avatar, u.active_frame, u.level, u.role, u.status,
                  rm.role AS room_role
           FROM users u
           LEFT JOIN room_members rm ON rm.room_id = ? AND rm.user_id = u.id
           WHERE u.id IN (${ids.map(() => '?').join(',')})`
        )
        .all(roomId, ...ids)
        .map((u) => {
          let avatar = {};
          try { avatar = JSON.parse(u.avatar || '{}'); } catch {}
          return {
            id: u.id, username: u.username, displayName: u.display_name || u.username,
            avatar, activeFrame: u.active_frame || '', level: u.level, role: u.role, status: u.status || 'online',
            isMerchant: false,
            roomRole: u.room_role || (room?.owner_id === u.id ? 'admin' : 'member'),
          };
        })
    : [];
  const bots = isDmOrPriv ? [] : sampleRoomBotParticipants(roomId, 35);
  return [...humans, ...bots]; // the game BOT is not a user: it never appears in the list
}

// Minimizing the app or backgrounding a tab drops the connection, but the person stays in their
// rooms (see held.js). Friends only see them go offline after this short grace.
const OFFLINE_NOTICE_MS = 90000;
const awayNoticeAt = new Map(); // `${from}>${to}` -> last time we showed the Away notice
const pendingDisconnects = new Map(); // `${userId}:${sessionId}` -> offline-notice timer



// Is this room open on one of the person's other connections?
const heldElsewhere = (io, userId, roomId, except) =>
  [...io.sockets.sockets.values()].some((s) => s !== except && s.userId === userId && s.roomIds?.has(roomId));

// What an app needs to reopen a room's tab.
function roomCard(room, userId) {
  const isDm = !!room.slug?.startsWith('dm-');
  const peer = isDm ? getUserById(room.slug.split('-').map(Number).find((n) => n && n !== userId)) : null;
  return {
    id: room.id, slug: room.slug, name: isDm ? peer?.username || 'user' : room.name, icon: isDm ? '✉️' : room.icon,
    description: room.description || '', capacity: room.capacity, isPrivate: !!room.is_private, is_private: !!room.is_private,
    isDm, peerId: peer?.id || null, peerRole: peer?.role || null,
  };
}

// Remove a user from a room: purge ephemeral messages (public rooms ONLY — DM history is preserved!), update presence.
function exitRoom(io, roomId, userId, socket, usernameOverride = null) {
  if (socket && !socket.roomIds?.has(roomId)) return;
  leaveRoomPresence(roomId, userId);
  if (socket) {
    socket.leave(`room:${roomId}`);
    socket.roomIds.delete(roomId);
  }
  // Still open on another of their devices: they have not left the room.
  if (heldElsewhere(io, userId, roomId, socket) || heldByAny(userId, roomId)) return;

  const room = db.prepare('SELECT name, is_private, slug FROM rooms WHERE id = ?').get(roomId);
  const isDm = !!room?.slug?.startsWith('dm-');
  const isPrivate = !!(room?.is_private || isDm);
  const uRow = getUserById(userId);
  const uLevel = uRow?.level || 1;
  const uName = usernameOverride || socket?.username || uRow?.username || 'user';

  if (isDm) clearDmTyping(io, roomId, userId);

  // Chat history is kept so reopening a room shows what happened; only presence changes here.
  if (!isDm) {
    if (!entersSilently(uRow)) {
      emitPublicRoomSystem(io, roomId, `${room?.name || 'Chatroom'}: ${uName} [${uLevel}] has left.`, 'leave');
    }
  }

  io.to(`room:${roomId}`).emit('room:participants', { roomId, participants: participantList(roomId), count: displayRoomCount(roomId, isPrivate) });
  broadcastRoomCount(io, roomId, isPrivate, true);
  if (!isDm) markCleared(roomId, userId); // leaving ends their view of the room, however they left
}

// Where this person last closed the chat; older messages stay hidden from them.
function clearedMark(roomId, userId) {
  const m = db.prepare('SELECT cleared_id, cleared_seq FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId);
  return { id: m?.cleared_id || 0, seq: m?.cleared_seq || 0 };
}

function markCleared(roomId, userId) {
  const last = db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM messages WHERE room_id = ?').get(roomId).id;
  db.prepare('UPDATE room_members SET cleared_id = ?, cleared_seq = ? WHERE room_id = ? AND user_id = ?')
    .run(last, latestRoomSeq(roomId), roomId, userId);
}

// A chatroom shows a person only what happened while they were inside it (entry → now).
// Their entry point is stamped when they walk in and again when they leave, so nothing from
// before they arrived, or from while they were away, ever reaches their screen.
function sinceEntry(roomId, userId, events) {
  const mark = clearedMark(roomId, userId);
  return events.filter((e) => {
    const id = e.kind === 'message' ? Number(e.message?.id) : 0;
    return id > 0 ? id > mark.id : (e.syncSeq || 0) > mark.seq;
  });
}

function loadDmHistory(roomId, limit = 80, sinceId = 0) {
  const s = Number(sinceId) || 0;
  if (s > 0) {
    const rows = db
      .prepare('SELECT id FROM messages WHERE room_id = ? AND id > ? ORDER BY id ASC LIMIT ?')
      .all(roomId, s, limit);
    return rows.map((r) => hydrateMessage(r.id)).filter(Boolean);
  }
  const rows = db
    .prepare('SELECT id FROM messages WHERE room_id = ? ORDER BY id DESC LIMIT ?')
    .all(roomId, limit)
    .reverse();
  return rows.map((r) => hydrateMessage(r.id)).filter(Boolean);
}

// Everything a returning user should see: stored messages older than the live buffer, then the buffer itself.
function roomTimeline(roomId) {
  const live = [];
  const seen = new Set();
  for (const ev of getRoomEventsSince(roomId, 0, 120)) {
    const id = ev.kind === 'message' ? Number(ev.message?.id) : 0;
    if (id > 0) {
      const fresh = hydrateMessage(id); // picks up deletions and reactions
      if (!fresh || fresh.isDeleted) continue;
      seen.add(id);
      live.push({ ...ev, message: { ...fresh, syncSeq: ev.syncSeq } });
    } else live.push(ev);
  }
  const older = loadDmHistory(roomId, 60)
    .filter((m) => !m.isDeleted && !seen.has(m.id))
    .map((message) => ({ kind: 'message', message }));
  return [...older, ...live];
}

function buildRoomWelcomeInfo(room, viewerUserId = null) {
  const isDm = !!room.slug?.startsWith('dm-');
  if (isDm) {
    const otherId = room.slug.split('-').map(Number).filter((n) => n && n !== viewerUserId)[0];
    const peer = otherId ? db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(otherId) : null;
    return {
      id: room.id,
      name: peer?.username || room.name,
      peerId: peer?.id || null,
      peerRole: peer?.role || 'user',
      icon: '✉️',
      description: '',
      ownerName: '',
      announcement: '',
      isDm: true,
    };
  }
  const owner = db.prepare('SELECT username FROM users WHERE id = ?').get(room.owner_id);
  return {
    id: room.id,
    name: room.name,
    icon: room.icon || '💬',
    description: room.description || '',
    ownerName: owner?.username || 'admin',
    announcement: room.announcement || '',
    isDm: false,
  };
}

export function registerSocketHandlers(io) {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    const payload = token && verifyToken(token);
    if (!payload) return next(new Error('unauthorized'));
    const user = getUserById(payload.id);
    if (!user || user.is_banned || isTokenRevoked(payload, user)) return next(new Error('unauthorized'));
    if (isSessionEnded(payload.sid, user.id)) return next(new Error('session_replaced'));
    if (mustVerifyEmail(user)) return next(new Error('email_unverified'));
    if (blockedByMaintenance(user)) return next(new Error('maintenance'));
    socket.userId = user.id;
    socket.username = user.username;
    socket.userRole = user.role || 'user';
    socket.sessionId = payload.sid || '';
    socket.clientKind = String(socket.handshake.auth?.client || '');
    next();
  });

  // After a restart, people are still shown inside their rooms.
  pruneHeld();
  for (const h of allHeld()) joinRoomPresence(h.room_id, h.user_id);
  // Devices that never came back: take them out, saying so in the room.
  setInterval(() => {
    const before = allHeld();
    pruneHeld();
    for (const h of before) if (!heldByAny(h.user_id, h.room_id) && !heldElsewhere(io, h.user_id, h.room_id, null)) exitRoom(io, h.room_id, h.user_id, null);
  }, 10 * 60 * 1000).unref?.();
  // Quiet for too long: out of the chatroom, on every device, until they tap Rejoin.
  setInterval(() => {
    const chatrooms = allHeld().filter((h) => !db.prepare('SELECT slug FROM rooms WHERE id = ?').get(h.room_id)?.slug?.startsWith('dm-'));
    for (const { userId, roomId } of takeIdle(chatrooms)) {
      dropRoomEverywhere(userId, roomId);
      for (const s of io.sockets.sockets.values()) {
        if (s.userId !== userId || !s.roomIds?.has(roomId)) continue;
        s.leave(`room:${roomId}`);
        s.roomIds.delete(roomId);
      }
      exitRoom(io, roomId, userId, null);
      io.to(`user:${userId}`).emit('room:idle', { roomId, minutes: IDLE_MINUTES });
    }
  }, 30 * 1000).unref?.();

  io.on('connection', (socket) => {
    const userId = socket.userId;
    socket.roomIds = new Set();
    // When they were last here decides whether a "new for you" notification makes sense.
    const seen = () => db.prepare("UPDATE users SET last_seen = datetime('now') WHERE id = ?").run(userId);
    seen();

    // Back after minimizing, a refresh or a restart: they are still in the rooms they had.
    const graceKey = `${userId}:${socket.sessionId}`; // each signed-in device has its own
    const pendingGrace = pendingDisconnects.get(graceKey);
    if (pendingGrace) {
      clearTimeout(pendingGrace);
      pendingDisconnects.delete(graceKey);
    }
    const restored = [];
    for (const rid of heldRooms(userId, socket.sessionId)) {
      const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(rid);
      const isDm = !!room?.slug?.startsWith('dm-');
      if (!room || (!isDm && joinBlock(room, getUserById(userId)))) {
        dropRoom(userId, socket.sessionId, rid);
        continue;
      }
      joinRoomPresence(rid, userId);
      socket.join(`room:${rid}`);
      socket.roomIds.add(rid);
      restored.push(roomCard(room, userId));
      const liveGame = getRoomGameState(rid);
      if (liveGame) socket.emit('room:game', { roomId: rid, game: liveGame });
    }
    touchRooms(userId, socket.sessionId);
    // The app opens any of these it is not already showing (after a refresh or a restart).
    if (restored.length) socket.emit('rooms:held', restored);

    // Exit: leave every room this device is in.
    socket.on('rooms:exit', (_d, ack) => {
      for (const rid of [...socket.roomIds]) {
        dropRoom(userId, socket.sessionId, rid);
        exitRoom(io, rid, userId, socket);
      }
      ack?.({ ok: true });
    });

    const wasOffline = !isOnline(userId);
    markOnline(userId, socket.id);
    socket.join(`user:${userId}`);
    if (wasOffline && !pendingGrace) {
      const status = db.prepare('SELECT status FROM users WHERE id = ?').get(userId)?.status || 'online';
      for (const fid of friendIdsOf(userId)) {
        io.to(`user:${fid}`).emit('friend:status', { userId, status, online: true });
      }
    }

    // Keep-alive heartbeat (no-op pong) for backgrounded mobile & browser tabs.
    socket.on('session:ping', (_d, ack) => ack?.({ ok: true, serverNow: Date.now() }));
    socket.use(socketGate);
    registerCrashSocket(io, socket, userId, (k, n, ms) => allowSocketEvent(socket.id, k, n, ms));
    registerDuelSocket(io, socket, userId, (k, n, ms) => allowSocketEvent(socket.id, k, n, ms));
    registerLiveSocket(io, socket);

    // Silent rejoin & continuous sync after reconnect / resume from background (BOTH public chatrooms AND DMs!).
    socket.on('room:rejoin', ({ roomIds, sinceSeqs = {}, sinceIds = {} } = {}, ack) => {
      const list = Array.isArray(roomIds) ? roomIds.map(Number).filter(Boolean).slice(0, 20) : [];
      const games = {};
      const histories = {};
      const participants = {};
      const counts = {};
      const latestSyncSeqs = {};
      const resets = {};
      const idle = {};
      for (const rid of list) {
        const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(rid);
        if (!room) continue;
        const isDm = !!room.slug?.startsWith('dm-');
        const isPriv = !!(room.is_private || isDm);
        if (!isDm && wasIdledOut(userId, rid)) { idle[rid] = true; continue; }
        if (!isDm && joinBlock(room, getUserById(userId))) {
          leaveRoomPresence(rid, userId);
          dropRoomEverywhere(userId, rid);
          socket.emit('room:kicked', { roomId: rid });
          continue;
        }
        // Someone who was dropped from the room while away (or after a server restart)
        // is announced again, so the room matches what they see.
        const wasPresent = roomParticipants(rid).includes(userId);
        joinRoomPresence(rid, userId);
        // Dropped from the room while away: this is a brand-new visit, so the old view is wiped.
        const freshVisit = !wasPresent && !isDm;
        if (freshVisit) {
          db.prepare('INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)').run(rid, userId);
          markCleared(rid, userId);
          resets[rid] = true;
        }
        if (!wasPresent && !isDm && !entersSilently(getUserById(userId))) {
          emitPublicRoomSystem(io, rid, `${room.name}: ${socket.username} [${getUserById(userId)?.level || 1}] has entered.`, 'join');
        }
        socket.join(`room:${rid}`);
        socket.roomIds.add(rid);
        holdRoom(userId, socket.sessionId, rid);
        const liveGame = getRoomGameState(rid);
        if (liveGame) games[rid] = liveGame;
        if (isDm) {
          const mark = clearedMark(rid, userId);
          histories[rid] = loadDmHistory(rid, 80, Number(sinceIds[rid] || 0)).filter((m) => m.id > mark.id);
        } else {
          const found = freshVisit ? roomTimeline(rid) : getRoomEventsSince(rid, Number(sinceSeqs[rid] || 0), 80);
          histories[rid] = sinceEntry(rid, userId, found);
          latestSyncSeqs[rid] = latestRoomSeq(rid);
        }
        participants[rid] = participantList(rid);
        counts[rid] = displayRoomCount(rid, isPriv);
      }
      ack?.({ ok: true, games, histories, participants, counts, latestSyncSeqs, resets, idle });
    });

    // Incremental sync endpoint while minimized/backgrounded or checking for missed messages
    socket.on('room:sync', ({ roomId, sinceSeq = 0, sinceId = 0 } = {}, ack) => {
      const rid = Number(roomId);
      if (!rid) return ack?.({ ok: false });
      const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(rid);
      if (!room) return ack?.({ ok: false });
      const isDm = !!room.slug?.startsWith('dm-');
      const isPriv = !!(room.is_private || isDm);
      // Only people currently inside a chatroom receive its messages.
      if (!isDm && !roomParticipants(rid).includes(userId)) return ack?.({ ok: true, notPresent: true, events: [] });
      const events = isDm ? loadDmHistory(rid, 80, Number(sinceId || 0)) : sinceEntry(rid, userId, getRoomEventsSince(rid, Number(sinceSeq || 0), 80));
      ack?.({
        ok: true,
        isDm,
        events,
        game: getRoomGameState(rid) || null,
        participants: participantList(rid),
        count: displayRoomCount(rid, isPriv),
        latestSyncSeq: isDm ? 0 : latestRoomSeq(rid),
      });
    });

    // Deliver any DMs received while offline as auto-popups, then clear them.
    const pending = db.prepare('SELECT * FROM dm_inbox WHERE recipient_id = ? AND delivered = 0 ORDER BY id').all(userId);
    if (pending.length) {
      setTimeout(() => {
        socket.emit('dm:offline', pending.map((p) => ({ senderId: p.sender_id, from: p.sender_name, content: p.content, at: p.created_at })));
      }, 1200);
      db.prepare('UPDATE dm_inbox SET delivered = 1 WHERE recipient_id = ? AND delivered = 0').run(userId);
    }

    // --- Join a room (capacity-enforced, ephemeral) -----------------------
    socket.on('room:join', ({ roomId } = {}, ack) => {
      const kind = /^dm-/.test(db.prepare('SELECT slug FROM rooms WHERE id = ?').get(Number(roomId))?.slug || '') ? 'dms' : 'chatrooms';
      if (!featureOn(kind)) return ack?.({ error: offMessage(kind), code: 'FEATURE_OFF' });
      if (!allowSocketEvent(socket.id, 'join', 15, 30000)) return ack?.({ error: 'Joining rooms too quickly — slow down.' });
      roomId = Number(roomId);
      const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
      if (!room) return ack?.({ error: 'Room not found' });

      // One rule-set (invite-only, locked, banned, kick cooldown, minimum level) — see modtools.joinBlock.
      const user = getUserById(userId);
      const blocked = joinBlock(room, user);
      if (blocked) return ack?.({ error: blocked });

      // Capacity check (only counts users not already inside; Admins & Super Admins bypass full-room capacity).
      const already = roomParticipants(roomId).includes(userId);
      if (!already && !can(user, 'chat.bypass_capacity') && roomCount(roomId) >= room.capacity) {
        return ack?.({ error: `Room is full (${room.capacity} max)` });
      }

      joinRoomPresence(roomId, userId);
      socket.join(`room:${roomId}`);
      socket.roomIds.add(roomId);
      holdRoom(userId, socket.sessionId, roomId);
      forgetActivity(userId, roomId); // clears a past idle removal
      touchActivity(userId, roomId);
      db.prepare('INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)').run(roomId, userId);

      const isDm = !!room.slug?.startsWith('dm-');
      const isPriv = !!(room.is_private || isDm);
      // Walking in starts a fresh view: nothing said before this moment is shown. (Coming back to a
      // minimized room you never left keeps your original entry point, so you catch up on everything since.)
      if (!isDm && !already) markCleared(roomId, userId);
      const dispCount = displayRoomCount(roomId, isPriv);
      const partsNow = participantList(roomId);
      io.to(`room:${roomId}`).emit('room:participants', { roomId, participants: partsNow, count: dispCount });
      // Never emit "entered" system lines in private DMs, don't double-announce, and respect silent entry.
      if (!isDm && !already && !entersSilently(getUserById(socket.userId))) {
        emitPublicRoomSystem(io, roomId, `${room.name}: ${socket.username} [${user.level || 1}] has entered.`, 'join');
        if (!room.is_private) {
          onUserEnteredRoom({ roomId, roomName: room.name, isDm: false, username: socket.username });
        }
      }
      if (!isDm && !already && !entersSilently(getUserById(socket.userId))) {
        const fx = useEntryFx(userId);
        if (fx) {
          io.to(`room:${roomId}`).emit('room:entry', { roomId, userId, name: socket.username, fx: fx.code });
          if (!fx.left) pushAlert(userId, 'system', { message: `✨ Your ${fx.name} entry effect is used up. Get a new pack in the Store.` });
        }
      }
      broadcastRoomCount(io, roomId, isPriv, true);
      if (room.slug === 'royale-battle' && !getRoomGameState(roomId)) bootContinuousGames();
      if (room.slug === 'big-game' && !getRoomGameState(roomId)) ensureBigGameRunning();
      const liveGame = getRoomGameState(roomId);
      if (liveGame) socket.emit('room:game', { roomId, game: liveGame });
      const mark = clearedMark(roomId, userId);
      const history = isDm ? loadDmHistory(roomId, 80).filter((m) => m.id > mark.id) : [];
      const recentEvents = isDm ? [] : sinceEntry(roomId, userId, roomTimeline(roomId));
      const roomInfo = buildRoomWelcomeInfo(room, userId);
      ack?.({
        ok: true,
        capacity: room.capacity,
        count: dispCount,
        participants: partsNow,
        game: liveGame || null,
        history,
        recentEvents,
        latestSyncSeq: isDm ? 0 : latestRoomSeq(roomId),
        roomInfo,
      });
    });

    // Instant client-requested resync for realtime server-driven games (e.g. after background wake or phase mismatch).
    socket.on('room:game:sync', ({ roomId } = {}) => {
      const rid = Number(roomId);
      if (!rid || !socket.roomIds.has(rid)) return;
      const room = db.prepare('SELECT slug FROM rooms WHERE id = ?').get(rid);
      if (room?.slug === 'royale-battle' && !getRoomGameState(rid)) bootContinuousGames();
      const liveGame = getRoomGameState(rid);
      socket.emit('room:game', { roomId: rid, game: liveGame || null });
    });

    // Flappy Run: a flyer's live score and crash report (the course itself runs on their device).
    socket.on('flappy:score', ({ roomId, score, dead } = {}) => {
      const rid = Number(roomId);
      if (!rid || !socket.roomIds.has(rid) || !allowSocketEvent(socket.id, 'flappy', 40, 10000)) return;
      const u = getUserById(userId);
      if (u) flappyReport(rid, u, { score, dead: !!dead });
    });

    // Speed Baccarat: each player deals their own hands; the answer goes only to the caller.
    socket.on('baccarat:state', ({ roomId } = {}, ack) => {
      const rid = Number(roomId);
      if (!rid || !socket.roomIds.has(rid) || !isBaccaratTable(rid)) return ack?.({ error: 'No Baccarat table here.' });
      ack?.({ ok: true, ...baccaratState(userId) });
    });
    socket.on('baccarat:deal', ({ roomId, bets } = {}, ack) => {
      if (socket.roomIds.has(Number(roomId))) touchActivity(userId, Number(roomId));
      const rid = Number(roomId);
      if (!rid || !socket.roomIds.has(rid) || !isBaccaratTable(rid)) return ack?.({ error: 'No Baccarat table here.' });
      if (!allowSocketEvent(socket.id, 'baccarat', 14, 10000)) return ack?.({ error: 'Too fast — slow down a little.' });
      const u = getUserById(userId);
      if (!u) return ack?.({ error: 'Not signed in.' });
      const out = baccaratDeal({ roomId: rid, user: u, bets });
      if (out.error) return ack?.({ error: out.error });
      ack?.({ ok: true, result: out.result });
    });

    socket.on('room:leave', ({ roomId } = {}) => {
      const rid = Number(roomId);
      dropRoom(userId, socket.sessionId, rid);
      forgetActivity(userId, rid);
      const wasOpen = socket.roomIds?.has(rid);
      exitRoom(io, rid, userId, socket);
      if (wasOpen && !heldElsewhere(io, userId, rid, socket) && !heldByAny(userId, rid)) markCleared(rid, userId); // after exit, so the "has left" line is covered too
    });

    // --- Typing indicator (STRICTLY DM ONLY — completely disabled in public chatrooms!) ---
    socket.on('typing', ({ roomId, isTyping } = {}) => {
      roomId = Number(roomId);
      if (!socket.roomIds.has(roomId)) return;
      const room = db.prepare('SELECT slug FROM rooms WHERE id = ?').get(roomId);
      if (!room?.slug?.startsWith('dm-')) return;
      if (!allowSocketEvent(socket.id, 'typing', 15, 10000)) return;
      const key = `${roomId}:${userId}`;
      const prevTimer = dmTypingTimers.get(key);
      if (prevTimer) { clearTimeout(prevTimer); dmTypingTimers.delete(key); }
      const flag = !!isTyping;
      socket.to(`room:${roomId}`).emit('typing', { roomId, userId, username: socket.username, isTyping: flag });
      if (flag) {
        const t = setTimeout(() => {
          dmTypingTimers.delete(key);
          io.to(`room:${roomId}`).emit('typing', { roomId, userId, username: socket.username, isTyping: false });
        }, 4000);
        t.unref?.();
        dmTypingTimers.set(key, t);
      }
    });

    // --- Send a message -----------
    socket.on('message:send', ({ roomId, content, replyTo, imageUrl } = {}, ack) => {
      content = String(content || '').trim().slice(0, 2000);
      const photo = ownPhotoUrl(imageUrl, userId);
      if (photo && /^[/!]/.test(content)) content = content.slice(1); // captions are never commands
      if (!content && !photo) return ack?.({ error: 'Empty message' });
      const badSticker = stickerError(userId, content);
      if (badSticker) return ack?.({ error: badSticker });
      roomId = Number(roomId);
      content = nameGifts(nameEvents(content));

      const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
      if (!room) return ack?.({ error: 'Room not found' });
      if (!roomParticipants(roomId).includes(userId)) return ack?.({ error: 'Join the room first' });
      touchActivity(userId, roomId);

      const held = restrictedFor(userId);
      if (held) {
        const error = `🔇 Your account cannot send messages for another ${fmtRemaining(held)}.`;
        botWhisper(roomId, userId, error);
        return ack?.({ ok: false, blocked: true, error });
      }

      const membership = db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId);
      const sil = userSilence(roomId, userId);
      if (sil) {
        const text = silenceMessage(sil.remaining);
        warnSilenced(roomId, userId, text);
        return ack?.({ error: `🔇 You have been silenced — ${sil.remaining === Infinity ? 'until a moderator lifts it' : fmtRemaining(sil.remaining) + ' remaining'}`, silenced: true });
      }

      const roomLeft = roomSilenceLeft(room);
      if (roomLeft && !canSpeakInSilencedRoom(room, getUserById(userId))) {
        return ack?.({ error: `🔕 The room is silenced — ${fmtRemaining(roomLeft)} remaining. Only moderators can chat.` });
      }

      const isDm = !!room.slug?.startsWith('dm-');
      if (isDm) {
        // Direct Messages are for friends only; old conversations stay readable but can't be continued.
        const peerId = room.slug.split('-').map(Number).filter((n) => n && n !== userId)[0];
        const peer = peerId ? getUserById(peerId) : null;
        const me0 = getUserById(userId);
        if (peer && !peer.is_bot && !areFriends(userId, peerId) && !beamLinked(userId, peerId) && !can(me0, 'dm.anyone')) {
          return ack?.({ error: `Follow @${peer.username} — you can chat once you both follow each other.`, code: 'not_friends' });
        }
        if (peer && !peer.is_bot && peer.status === 'dnd' && !can(me0, 'dm.anyone')) {
          return ack?.({ error: `🔕 @${peer.username} is in Do Not Disturb mode and can't receive private messages right now.`, code: 'dnd' });
        }
        if (peer && !peer.is_bot && peer.status === 'away') {
          const k = `${userId}>${peerId}`;
          if (Date.now() - (awayNoticeAt.get(k) || 0) > 30 * 60000) {
            awayNoticeAt.set(k, Date.now());
            const note = String(peer.status_message || '').trim();
            setTimeout(() => botWhisper(roomId, userId, `😴 @${peer.username} is away right now${note ? ` — “${note}”` : ''}. Your message has been delivered and they'll reply when they're back.`), 400);
          }
        }
        if (peer && !peer.is_bot && isNewUser(me0)) {
          const why = hasLink(content) ? LINK_WAIT() : !areFriends(userId, peerId) ? strangerDmProblem(userId, roomId, areFriends) : '';
          if (why) { botWhisper(roomId, userId, `⏳ ${why}`); return ack?.({ ok: false, blocked: true, error: why }); }
        }
        clearDmTyping(io, roomId, userId);
      }
      const cmd0 = content.trim().split(/\s+/)[0].toLowerCase();
      const closed = !featureOn(isDm ? 'dms' : 'chatrooms') ? (isDm ? 'dms' : 'chatrooms')
        : photo && !featureOn('chat_photos') ? 'chat_photos'
        : content.startsWith('[st:') && !featureOn('stickers') ? 'stickers'
        : /^(\/gift|\/g|!gift)(\s|$)/i.test(content) && !featureOn('gifts') ? 'gifts' : '';
      if (closed) { botWhisper(roomId, userId, `⏸️ ${offMessage(closed)}`); return ack?.({ ok: false, blocked: true, error: offMessage(closed) }); }
      const GAME_CMDS = [
        '/lowcard', '/dice', '/teenpatti', '/royalebattle', '/gamearena', '/cricket', '/games',
        '!start', '!j', '!join', '!d', '!draw', '!stop', '!end', '!dice', '!dj',
        '!cricket', '!bat', '!hit', '!b',
        '!see', '!bet', '!bt', '!raise', '!pack', '!fold', '!show', '!games',
        '/flappy', '/flappyrun', '!fbet', '!fjoin', '/baccarat',
      ];

      // Consumed commands (not shown publicly in chat): gifts, room management, emotes, Game Arena restrictions/bets.
      const u = getUserById(userId);
      if (u) {
        if (/^(\/gift|\/g|!gift)(\s|$)/i.test(content) && handleGift({ roomId, user: u, parts: content.trim().split(/\s+/).slice(1) })) return ack?.({ ok: true });
        if (cmd0 === '/royalebattle' || cmd0 === '/gamearena') {
          const isRbRoom = !isDm && (room.slug === 'royale-battle' || ['royale battle', 'game arena'].includes(String(room.name || '').trim().toLowerCase()));
          if (!isRbRoom) {
            botWhisper(roomId, userId, `⚔️ Game Arena runs 24/7 on the server exclusively in the official Game Arena room and cannot be started in other rooms.`);
          } else {
            if (!getRoomGameState(roomId)) bootContinuousGames();
            const live = getRoomGameState(roomId);
            if (live) socket.emit('room:game', { roomId, game: live });
          }
          return ack?.({ ok: true });
        }
        if (!isDm && (cmd0 === '!stop' || cmd0 === '!end') && gameActive(roomId) === 'royalebattle') {
          botWhisper(roomId, userId, `⚔️ Game Arena runs continuously 24/7 from the server and cannot be stopped.`);
          return ack?.({ ok: true });
        }
        if (!isDm && (cmd0 === '!bet' || cmd0 === '!bt') && gameActive(roomId) === 'royalebattle') {
          handleGameControl({ roomId, user: u, text: content });
          return ack?.({ ok: true });
        }
        // Info commands (balance, stats, leaderboard, help): the answer is private, so the command line is not shown to the room either.
        if (!isDm && (['!top', '!bal', '!credits', '!balance', '!stat', '!stats', '!help', '!lc'].includes(cmd0) || content.trim().toLowerCase() === '/lowcard help')) {
          handleLowcardCommand({ roomId, user: u, text: content });
          return ack?.({ ok: true });
        }
        if (!isDm && content.startsWith('/') && (handleFunCommand({ roomId, user: u, text: content }) || handleRoomCommand({ roomId, user: u, text: content }))) return ack?.({ ok: true });
        if (content.startsWith('/') && handleEmote({ roomId, user: u, text: content })) return ack?.({ ok: true });
      }

      // Private chats can't host games (private notice to sender only).
      if (isDm && GAME_CMDS.includes(cmd0)) {
        botWhisper(roomId, userId, `🚫 Games can't be played in private chats — start them in a chatroom.`);
        return ack?.({ ok: true });
      }

      // Game commands (!d, !bat, !j, /dice …) are never posted to the room: only the sender sees
      // what they typed. The game bot still announces the results to everyone.
      if (!isDm && u && GAME_CMDS.includes(cmd0)) {
        // The game a command belongs to: named by the command, or else the one running in this room.
        const named = { '/lowcard': 'lowcard', '/dice': 'dice', '!dice': 'dice', '/teenpatti': 'teenpatti', '/royalebattle': 'royalebattle', '/gamearena': 'royalebattle', '/cricket': 'cricket', '!cricket': 'cricket', '/baccarat': 'baccarat', '/flappy': 'flappy', '/flappyrun': 'flappy' }[cmd0];
        const running = { flappyrun: 'flappy' }[gameActive(roomId)] || gameActive(roomId) || (cmd0 === '!start' ? roomStartGame(roomId) : '');
        const game = named || running;
        const off = !featureOn('games') ? 'games' : game && !featureOn(game) ? game : '';
        if (off && !['!stop', '!end'].includes(cmd0)) { botWhisper(roomId, userId, `⏸️ ${offMessage(off)}`); return ack?.({ ok: true }); }
        botWhisper(roomId, userId, `⌨️ You: ${content.slice(0, 80)}`);
        // "!start <bid>" opens the game this room is for (LowCard / Cricket / Teen Patti) with that bid.
        if (cmd0 === '!start') {
          const kind = roomStartGame(roomId);
          const bid = Number(content.trim().split(/\s+/)[1]);
          if (!kind) {
            botWhisper(roomId, userId, `ℹ️ This room has no game to start. Use /lowcard, /dice, /cricket or /teenpatti <bid>.`);
            return ack?.({ ok: true });
          }
          if (!Number.isFinite(bid) || bid <= 0) {
            botWhisper(roomId, userId, `ℹ️ Type !start <bid> — for example !start 200 (minimum 200) — to open a game with that bid.`);
            return ack?.({ ok: true });
          }
          content = `/${kind} ${Math.floor(bid)}`;
        }
        // Every game starts from at least MIN_START_BID (the Big Game keeps its own, higher minimum).
        const startCmd = content.trim().split(/\s+/);
        if (['/lowcard', '/dice', '/cricket', '/teenpatti'].includes(startCmd[0].toLowerCase()) && startCmd.length <= 2 && !isBigGameRoom(roomId)) {
          const argBid = startCmd[1] === undefined ? null : Number(startCmd[1]);
          if (argBid === null || Number.isFinite(argBid)) {
            if (argBid !== null && argBid < MIN_START_BID) {
              botWhisper(roomId, userId, `❌ Minimum bid to start a game is ${MIN_START_BID}. Try ${startCmd[0]} ${MIN_START_BID}.`);
              return ack?.({ ok: true });
            }
            if (argBid === null) content = `${startCmd[0]} ${MIN_START_BID}`;
          }
        }
        handleLowcardCommand({ roomId, user: u, text: content }) ||
          handleDiceCommand({ roomId, user: u, text: content }) ||
          handleCricketCommand({ roomId, user: u, text: content }) ||
          handleGameControl({ roomId, user: u, text: content });
        return ack?.({ ok: true });
      }

      // AutoMod scans normal chatroom messages (commands & DMs are exempt).
      if (!isDm && u && !/^[/!]/.test(content) && moderate({ roomId, user: u, content, room })) {
        return ack?.({ ok: false, blocked: true });
      }

      // Slow mode, locked rooms and link rules.
      if (!isDm && u && !/^[/!]/.test(content)) {
        const why = roomProblem(room, u, content);
        if (why) { botWhisper(roomId, userId, `⏳ ${why}`); return ack?.({ ok: false, blocked: true, error: why }); }
      }
      let repId = replyTo && Number.isFinite(Number(replyTo.id)) ? Number(replyTo.id) : null;
      let repUser = replyTo?.username ? String(replyTo.username).trim().replace(/^@/, '').toLowerCase().slice(0, 32) : '';
      let repText = replyTo?.text ? String(replyTo.text).trim().slice(0, 140) : '';
      // Reject replies targeting game-bot or action messages (only user chat messages can be replied to).
      if (repId && repId > 0) {
        const orig = db
          .prepare('SELECT m.is_action, u.is_bot FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = ?')
          .get(repId);
        if (orig && (orig.is_bot || orig.is_action)) {
          repId = null; repUser = ''; repText = '';
        }
      }

      const info = db
        .prepare('INSERT INTO messages (room_id, user_id, content, reply_to_id, reply_to_user, reply_to_text, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(roomId, userId, content, repId, repUser, repText, photo);
      // A shadow-muted person sees their message; nobody else does, and it is not kept in the room.
      if (!isDm && u?.shadow_muted) {
        const mine = hydrateMessage(info.lastInsertRowid);
        db.prepare('UPDATE messages SET is_deleted = 1 WHERE id = ?').run(info.lastInsertRowid);
        if (mine) socket.emit('message:new', mine);
        return ack?.({ ok: true, id: info.lastInsertRowid, syncSeq: 0 });
      }
      // Alerts and DM popups show words, not the sticker token.
      const preview = content.startsWith('[st:') ? '🎭 Sticker' : plainGifts(plainEvents(content)) || '📷 Photo';
      const hydrated = hydrateMessage(info.lastInsertRowid);
      if (hydrated && !isDm) {
        hydrated.syncSeq = nextSyncSeq();
        recordRoomEvent(roomId, { kind: 'message', message: hydrated, syncSeq: hydrated.syncSeq });
      }
      io.to(`room:${roomId}`).emit('message:new', hydrated);
      ack?.({ ok: true, id: info.lastInsertRowid, syncSeq: hydrated?.syncSeq || 0 });
      if (isDm) {
        const peer = room.slug.split('-').map(Number).filter((n) => n && n !== userId)[0];
        if (peer) { try { touchFriendStreak(userId, peer); } catch {} }
      }

      // Friendly Nepali/English community bot replies to greetings & chatter in public rooms
      if (!isDm && !room.is_private && u && !/^[/!]/.test(content)) {
        onRealUserMessage({ roomId, isDm: false, username: u.username, content });
        try { onRoomChatMessage({ roomId, user: u, content }); } catch {}
      }

      // Game commands for the 5 active games (LowCard, Dice, Teen Patti, Game Arena, Cricket)
      if (!isDm && u && /^[/!]/.test(content)) {
        handleLowcardCommand({ roomId, user: u, text: content }) ||
          handleDiceCommand({ roomId, user: u, text: content }) ||
          handleCricketCommand({ roomId, user: u, text: content }) ||
          handleGameControl({ roomId, user: u, text: content });
      }

      // @username tagging & reply alerts inside public chatrooms (notifies tagged/replied users on migAlert).
      if (!isDm && u && !/^[/!]/.test(content)) {
        const notifiedIds = new Set();
        if (content.includes('@')) {
          const mentioned = [...new Set([...content.matchAll(/@([A-Za-z0-9_]{2,24})/g)].map((m) => m[1].toLowerCase()))].slice(0, 5);
          for (const handle of mentioned) {
            const target = db.prepare('SELECT id, username, is_bot FROM users WHERE username = ? COLLATE NOCASE').get(handle);
            if (target && target.id !== userId && !target.is_bot && !notifiedIds.has(target.id)) {
              notifiedIds.add(target.id);
              pushAlert(target.id, 'mention', {
                fromId: userId,
                fromName: u.username,
                roomId,
                roomName: room.name,
                snippet: preview.slice(0, 80),
                message: `🏷️ @${u.username} tagged you in ${room.name}: "${preview.slice(0, 70)}"`,
              });
            }
          }
        }
        // Also notify the author of a replied-to message on migAlert (if real user and not already tagged).
        if (repUser && repUser !== u.username.toLowerCase()) {
          const repTarget = db.prepare('SELECT id, username, is_bot FROM users WHERE username = ? COLLATE NOCASE').get(repUser);
          if (repTarget && repTarget.id !== userId && !repTarget.is_bot && !notifiedIds.has(repTarget.id)) {
            notifiedIds.add(repTarget.id);
            pushAlert(repTarget.id, 'mention', {
              fromId: userId,
              fromName: u.username,
              roomId,
              roomName: room.name,
              snippet: preview.slice(0, 80),
              message: `↩️ @${u.username} replied to you in ${room.name}: "${preview.slice(0, 70)}"`,
            });
          }
        }
      }

      // Direct-message delivery to the other participant.
      if (isDm) {
        const otherId = room.slug.split('-').map(Number).filter((n) => n && n !== userId)[0];
        const other = otherId ? getUserById(otherId) : null;
        if (other && other.id !== userId && other.is_bot) {
          // Help bot: reply in the DM after a short, human-ish delay.
          const reply = helpReply(preview);
          setTimeout(() => {
            const r = db.prepare('INSERT INTO messages (room_id, user_id, content) VALUES (?, ?, ?)').run(roomId, other.id, reply);
            io.to(`room:${roomId}`).emit('message:new', hydrateMessage(r.lastInsertRowid));
          }, 700);
        } else if (otherId && otherId !== userId) {
          if (isOnline(otherId) && roomParticipants(roomId).includes(otherId)) {
            // Already viewing the DM — received via the room broadcast above.
          } else if (isOnline(otherId)) {
            // Online but not in the DM: auto-open a blinking tab on their side + push migAlert.
            io.to(`user:${otherId}`).emit('dm:incoming', {
              room: { id: roomId, name: u?.username || 'someone', peerId: userId, peerRole: u?.role || 'user', icon: '✉️', isDm: true, slug: room.slug },
              message: hydrateMessage(info.lastInsertRowid),
            });
            pushAlert(otherId, 'dm', {
              fromId: userId,
              fromName: u?.username || 'someone',
              roomId,
              roomName: u?.username || 'someone',
              isDm: true,
              snippet: preview.slice(0, 80),
              message: `✉️ @${u?.username || 'someone'} sent you a DM: "${preview.slice(0, 60)}"`,
            });
          } else {
            // Offline — queue a popup for next login + persistent migAlert.
            db.prepare('INSERT INTO dm_inbox (recipient_id, sender_id, sender_name, content) VALUES (?, ?, ?, ?)')
              .run(otherId, userId, u?.username || 'someone', preview);
            pushAlert(otherId, 'dm', {
              fromId: userId,
              fromName: u?.username || 'someone',
              roomId,
              roomName: u?.username || 'someone',
              isDm: true,
              snippet: preview.slice(0, 80),
              message: `✉️ @${u?.username || 'someone'} sent you a DM: "${preview.slice(0, 60)}"`,
            });
          }
        }
      }

      if (!firstMsgChecked.has(userId)) {
        firstMsgChecked.add(userId);
        grantAchievement(userId, 'first_message');
      }

      const now = Date.now();
      if (now - (lastReward.get(userId) || 0) > REWARD_COOLDOWN_MS) {
        lastReward.set(userId, now);
        awardXp(userId, Number(getSetting('xp_per_message', 3)), 'message');
      }
    });

    // --- Reactions (supports both persisted DB messages and ephemeral bot messages) ---
    socket.on('message:react', ({ messageId, roomId, emoji } = {}) => {
      if (!allowSocketEvent(socket.id, 'react', 20, 10000)) return;
      emoji = String(emoji || '').slice(0, 8);
      const mid = Number(messageId);
      if (!mid || !emoji) return;

      // Synthetic/bot message (negative ID) — track reactions in memory & broadcast live!
      if (mid < 0) {
        const rid = Number(roomId);
        if (!rid || !socket.roomIds.has(rid)) return;
        let emMap = ephemeralReactions.get(mid);
        if (!emMap) {
          if (ephemeralReactions.size > 1000) {
            const firstKey = ephemeralReactions.keys().next().value;
            ephemeralReactions.delete(firstKey);
          }
          emMap = new Map();
          ephemeralReactions.set(mid, emMap);
        }
        let uSet = emMap.get(emoji);
        if (!uSet) { uSet = new Set(); emMap.set(emoji, uSet); }
        if (uSet.has(userId)) {
          uSet.delete(userId);
          if (uSet.size === 0) emMap.delete(emoji);
        } else {
          uSet.add(userId);
        }
        const reactions = [...emMap.entries()].map(([em, set]) => ({ emoji: em, count: set.size, users: [...set] }));
        io.to(`room:${rid}`).emit('message:reactions', { id: mid, roomId: rid, reactions });
        return;
      }

      const msg = db.prepare('SELECT room_id, user_id FROM messages WHERE id = ?').get(mid);
      if (!msg) return;
      // Security: only allow reacting to messages in rooms the user is currently in.
      if (!socket.roomIds.has(msg.room_id)) return;
      touchActivity(userId, msg.room_id);
      const existing = db.prepare('SELECT id FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').get(mid, userId, emoji);
      if (existing) {
        db.prepare('DELETE FROM reactions WHERE id = ?').run(existing.id);
      } else {
        db.prepare('INSERT INTO reactions (message_id, user_id, emoji) VALUES (?, ?, ?)').run(mid, userId, emoji);
        if (msg.user_id && msg.user_id !== userId) awardXp(msg.user_id, 1, 'reaction received');
      }
      io.to(`room:${msg.room_id}`).emit('message:reactions', hydrateMessage(mid));
    });

    socket.on('disconnect', (reason) => {
      clearSocketBuckets(socket.id);
      seen();
      const nowOffline = markOffline(userId, socket.id);
      // Signed out: that is leaving. Otherwise the rooms are kept (minimized, refreshed, lost signal).
      if (socket.sessionId && isSessionEnded(socket.sessionId, userId)) {
        for (const rid of [...socket.roomIds, ...heldRooms(userId, socket.sessionId)]) {
          dropRoom(userId, socket.sessionId, rid);
          exitRoom(io, rid, userId, null);
        }
      } else {
        touchRooms(userId, socket.sessionId);
      }
      if (!nowOffline) return;
      const timer = setTimeout(() => {
        pendingDisconnects.delete(graceKey);
        if (isOnline(userId)) return;
        for (const fid of friendIdsOf(userId)) {
          io.to(`user:${fid}`).emit('friend:status', { userId, status: 'offline', online: false });
        }
      }, OFFLINE_NOTICE_MS);
      timer.unref?.();
      pendingDisconnects.set(graceKey, timer);
    });
  });
}
