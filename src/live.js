// Live video. Audio and video travel device-to-device over WebRTC; this server only introduces the
// people to each other and passes chat, likes and gifts along. Nothing about a live is written to
// disk: it lives in memory and is gone the moment it ends. (Gifts are still recorded, because
// mivooCredit changes hands.)
import { newUserProblem, restrictedFor } from './roles.js';
import { db, getSetting } from './db.js';
import { getUserById } from './auth.js';
import { allowSocketEvent } from './security.js';
import { isBlockedEitherWay } from './social.js';
import { sendGiftDirect, GIFTS } from './gifts.js';
import { can } from './perms.js';
import { reportUser } from './safety.js';
import { announceLive } from './nudges.js';
import { linkProblem, blockedByMaintenance } from './switches.js';
import { detectAbuse } from './moderation.js';

export const MAX_GUESTS = 2;
const HOST_GRACE_MS = 20000; // a host who switches apps or loses signal for a moment keeps the live
const lives = new Map(); // id -> live
let nextId = 1;
let listTimer = null;

const num = (key, fallback) => Math.max(1, Math.floor(Number(getSetting(key, String(fallback))) || fallback));
const maxViewers = () => num('live_max_viewers', 20);

export function iceServers() {
  const list = [{ urls: process.env.LIVE_STUN || 'stun:stun.l.google.com:19302' }];
  if (process.env.LIVE_TURN_URL) {
    list.push({ urls: process.env.LIVE_TURN_URL, username: process.env.LIVE_TURN_USER || '', credential: process.env.LIVE_TURN_PASS || '' });
  }
  return list;
}

function person(userId) {
  const u = getUserById(userId) || {};
  let avatar = {};
  try { avatar = JSON.parse(u.avatar || '{}'); } catch { /* plain initials */ }
  return { userId, username: u.username || 'user', displayName: u.display_name || u.username || 'user', avatar, level: u.level || 1, activeFrame: u.active_frame || '' };
}

const roomOf = (live) => `live:${live.id}`;
const publishers = (live) => [
  { ...person(live.hostId), sid: live.hostSid, role: 'host' },
  ...[...live.guests].map(([userId, sid]) => ({ ...person(userId), sid, role: 'guest' })),
];
const publisherSids = (live) => [live.hostSid, ...live.guests.values()].filter(Boolean);
const publicLive = (live) => ({
  id: live.id,
  title: live.title,
  host: person(live.hostId),
  publishers: publishers(live),
  viewers: [...new Set(live.members.values())].filter((id) => id !== live.hostId).length,
  likes: live.likes,
  coins: live.coins,
  startedAt: live.startedAt,
});

function sendState(io, live) {
  io.to(roomOf(live)).emit('live:state', publicLive(live));
}

// Feeds re-read the list when told it changed (at most once a second).
function listChanged(io) {
  if (listTimer) return;
  listTimer = setTimeout(() => { listTimer = null; io.emit('live:changed'); }, 1000);
  listTimer.unref?.();
}

export function listLives(userId) {
  return [...lives.values()]
    .filter((l) => l.hostId === userId || !isBlockedEitherWay(userId, l.hostId))
    .map(publicLive)
    .sort((a, b) => b.viewers - a.viewers);
}

function endLive(io, live, reason = 'ended') {
  if (!lives.delete(live.id)) return;
  clearTimeout(live.hostTimer);
  io.to(roomOf(live)).emit('live:ended', { id: live.id, reason, coins: live.coins, likes: live.likes, peak: live.peak });
  io.in(roomOf(live)).socketsLeave(roomOf(live));
  listChanged(io);
}

// For the admin panel: every live on air, and the way to take one off.
export const adminLives = () => [...lives.values()].map((l) => ({ ...publicLive(l), peak: l.peak }));

export function endAllLives(io) {
  for (const live of [...lives.values()]) endLive(io, live, 'moderator');
}

export function adminEndLive(io, id) {
  const live = lives.get(String(id));
  if (!live) return null;
  endLive(io, live, 'moderator');
  return person(live.hostId);
}

// A suspended or banned account goes off air, whether hosting or a guest.
export function endLivesBy(io, userId) {
  if (!io) return;
  for (const live of [...lives.values()]) {
    if (live.hostId === userId) { endLive(io, live, 'moderator'); continue; }
    const sid = live.guests.get(userId);
    if (!sid) continue;
    live.guests.delete(userId);
    io.to(sid).emit('live:demoted', { liveId: live.id });
    sendState(io, live);
  }
}

function say(io, live, payload) {
  io.to(roomOf(live)).emit('live:chat', { liveId: live.id, ...payload });
}

// Take one connection out of a live. A host's connection starts the grace timer instead of ending it.
function leave(io, socket, { quit = false } = {}) {
  const live = lives.get(socket.liveId);
  socket.liveId = null;
  if (!live) return;
  const userId = socket.userId;
  live.members.delete(socket.id);
  socket.leave(roomOf(live));
  for (const sid of publisherSids(live)) io.to(sid).emit('live:peer-left', { sid: socket.id });
  if (live.hostSid === socket.id) {
    if (quit) return endLive(io, live);
    live.hostSid = '';
    live.hostTimer = setTimeout(() => endLive(io, live, 'host_left'), HOST_GRACE_MS);
    live.hostTimer.unref?.();
  } else if (live.guests.get(userId) === socket.id) {
    live.guests.delete(userId);
  }
  live.requests.delete(userId);
  sendState(io, live);
  listChanged(io);
}

function enter(io, socket, live) {
  socket.liveId = live.id;
  live.members.set(socket.id, socket.userId);
  socket.join(roomOf(live));
}

export function registerLiveSocket(io, socket) {
  const userId = socket.userId;
  const limited = (bucket, max, ms) => !allowSocketEvent(socket.id, `live:${bucket}`, max, ms);
  const current = () => lives.get(socket.liveId);
  const hosting = () => { const l = current(); return l && l.hostSid === socket.id ? l : null; };
  const socketsOf = (live, id) => [...live.members].filter(([, u]) => u === id).map(([sid]) => sid);

  socket.on('live:list', (_d, ack) => ack?.({ lives: listLives(userId), enabled: getSetting('live_enabled', '1') === '1' }));

  socket.on('live:start', ({ title } = {}, ack) => {
    if (limited('start', 5, 60000)) return ack?.({ error: 'Wait a moment before going live again.' });
    if (getSetting('live_enabled', '1') !== '1') return ack?.({ error: 'Live is turned off right now.' });
    const tooNew = newUserProblem(getUserById(userId), 'live') || (restrictedFor(userId) ? 'Your account cannot go live right now.' : '');
    if (tooNew) return ack?.({ error: tooNew });
    const minLevel = num('live_min_level', 1);
    if ((getUserById(userId)?.level || 1) < minLevel) return ack?.({ error: `Reach level ${minLevel} to go live.` });
    leave(io, socket, { quit: true });
    for (const l of lives.values()) if (l.hostId === userId) endLive(io, l, 'restarted');
    const live = {
      id: `${Date.now().toString(36)}-${nextId++}`,
      title: String(title || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      hostId: userId, hostSid: socket.id, hostTimer: null,
      guests: new Map(), members: new Map(), requests: new Set(), invites: new Set(), banned: new Set(),
      likes: 0, coins: 0, peak: 0, startedAt: new Date().toISOString(),
    };
    lives.set(live.id, live);
    enter(io, socket, live);
    ack?.({ ok: true, live: publicLive(live), iceServers: iceServers() });
    listChanged(io);
    try { announceLive(userId, live); } catch (e) { console.error('[live] announce', e.message); }
  });

  // Watching, or coming back after a dropped connection (the host takes their seat again).
  socket.on('live:join', ({ id } = {}, ack) => {
    if (limited('join', 20, 60000)) return ack?.({ error: 'Too many tries. Wait a moment.' });
    const live = lives.get(String(id || ''));
    if (!live) return ack?.({ error: 'This live has ended.', gone: true });
    const isHost = live.hostId === userId;
    if (!isHost) {
      if (live.banned.has(userId) || isBlockedEitherWay(userId, live.hostId)) return ack?.({ error: "You can't join this live." });
      if (publicLive(live).viewers >= maxViewers() && !socketsOf(live, userId).length) return ack?.({ error: 'This live is full. Try again soon.' });
    }
    if (socket.liveId !== live.id) leave(io, socket, { quit: true });
    if (isHost) {
      clearTimeout(live.hostTimer);
      if (live.hostSid && live.hostSid !== socket.id) io.to(live.hostSid).emit('live:ended', { id: live.id, reason: 'moved' });
      live.hostSid = socket.id;
    }
    const isNew = !live.members.has(socket.id);
    enter(io, socket, live);
    live.peak = Math.max(live.peak, publicLive(live).viewers);
    ack?.({ ok: true, live: publicLive(live), iceServers: iceServers() });
    if (isHost) {
      for (const sid of live.members.keys()) if (sid !== socket.id) socket.emit('live:peer-join', { sid });
    } else {
      for (const sid of publisherSids(live)) io.to(sid).emit('live:peer-join', { sid: socket.id });
      if (isNew) say(io, live, { kind: 'join', from: person(userId), text: 'joined' });
    }
    sendState(io, live);
    listChanged(io);
  });

  socket.on('live:leave', () => leave(io, socket, { quit: true }));

  socket.on('live:end', ({ id } = {}) => {
    const live = lives.get(String(id || socket.liveId || ''));
    if (!live) return;
    if (live.hostId === userId) return endLive(io, live);
    if (can(getUserById(userId), 'users.ban')) endLive(io, live, 'moderator');
  });

  // Offers, answers and network candidates. One side of every pair is publishing.
  socket.on('live:signal', ({ to, pub, data } = {}) => {
    const live = current();
    if (!live || !data || limited('signal', 900, 10000)) return;
    if (!live.members.has(to) || (pub !== to && pub !== socket.id)) return;
    if (!publisherSids(live).includes(pub) || JSON.stringify(data).length > 40000) return;
    io.to(to).emit('live:signal', { from: socket.id, pub, data });
  });

  socket.on('live:chat', ({ text } = {}, ack) => {
    const live = current();
    const clean = String(text || '').trim().slice(0, 200);
    if (!live || !clean) return ack?.({ error: 'Not in a live' });
    if (limited('chat', 8, 8000)) return ack?.({ error: 'Slow down a little.' });
    if (getSetting('automod_enabled', '1') === '1' && detectAbuse(clean)) return ack?.({ error: 'Please keep the chat friendly.' });
    const me = getUserById(userId);
    const why = linkProblem(me, clean);
    if (why) return ack?.({ error: why });
    if (me?.shadow_muted) socket.emit('live:chat', { liveId: live.id, kind: 'chat', from: person(userId), text: clean });
    else say(io, live, { kind: 'chat', from: person(userId), text: clean });
    ack?.({ ok: true });
  });

  socket.on('live:like', ({ n } = {}) => {
    const live = current();
    if (!live || limited('like', 10, 5000)) return;
    live.likes += Math.max(1, Math.min(10, Math.floor(Number(n) || 1)));
    socket.to(roomOf(live)).emit('live:like', { liveId: live.id, likes: live.likes });
  });

  socket.on('live:report', ({ reason } = {}, ack) => {
    const live = current();
    if (!live || live.hostId === userId) return ack?.({ error: 'Nothing to report.' });
    if (limited('report', 3, 60000)) return ack?.({ error: 'Report already sent.' });
    reportUser(userId, live.hostId, 'live', `Live${live.title ? ` "${live.title}"` : ''}: ${String(reason || 'Breaks the rules').slice(0, 120)}`);
    ack?.({ ok: true });
  });

  // --- Guests: a viewer asks or the host invites; at most MAX_GUESTS at once ------------------
  const promote = (live, guestId, sid) => {
    live.guests.set(guestId, sid);
    live.requests.delete(guestId);
    live.invites.delete(guestId);
    const peers = [...live.members.keys()].filter((x) => x !== sid);
    sendState(io, live);
    io.to(sid).emit('live:promoted', { liveId: live.id, peers });
    say(io, live, { kind: 'guest', from: person(guestId), text: 'joined as a guest' });
    listChanged(io);
  };

  socket.on('live:request', (_d, ack) => {
    const live = current();
    if (!live || live.hostId === userId || live.guests.has(userId)) return ack?.({ error: 'Not possible' });
    if (live.guests.size >= MAX_GUESTS) return ack?.({ error: 'Both guest seats are taken.' });
    if (limited('request', 3, 30000)) return ack?.({ error: 'Request already sent.' });
    live.requests.add(userId);
    io.to(live.hostSid).emit('live:request', { liveId: live.id, user: person(userId) });
    ack?.({ ok: true });
  });

  socket.on('live:invite', ({ userId: target } = {}, ack) => {
    const live = hosting();
    const id = Number(target);
    const sid = live && socketsOf(live, id)[0];
    if (!sid || live.guests.has(id) || id === userId) return ack?.({ error: 'That person is not watching.' });
    if (live.guests.size >= MAX_GUESTS) return ack?.({ error: 'Both guest seats are taken.' });
    live.invites.add(id);
    io.to(sid).emit('live:invited', { liveId: live.id });
    ack?.({ ok: true });
  });

  // Host answers a request.
  socket.on('live:answer', ({ userId: target, accept } = {}, ack) => {
    const live = hosting();
    const id = Number(target);
    if (!live || !live.requests.has(id)) return ack?.({ error: 'Request is gone' });
    live.requests.delete(id);
    const sid = socketsOf(live, id)[0];
    if (!sid) return ack?.({ error: 'They already left.' });
    if (!accept) { io.to(sid).emit('live:declined', { liveId: live.id }); return ack?.({ ok: true }); }
    if (live.guests.size >= MAX_GUESTS) return ack?.({ error: 'Both guest seats are taken.' });
    promote(live, id, sid);
    ack?.({ ok: true });
  });

  // Viewer accepts the host's invite.
  socket.on('live:accept', (_d, ack) => {
    const live = current();
    if (!live || !live.invites.has(userId)) return ack?.({ error: 'The invite has expired.' });
    if (live.guests.size >= MAX_GUESTS) return ack?.({ error: 'Both guest seats are taken.' });
    promote(live, userId, socket.id);
    ack?.({ ok: true });
  });

  // Host removes a guest, or a guest steps down.
  socket.on('live:unguest', ({ userId: target } = {}) => {
    const live = current();
    const id = Number(target) || userId;
    if (!live || (id !== userId && live.hostSid !== socket.id)) return;
    const sid = live.guests.get(id);
    if (!sid) return;
    live.guests.delete(id);
    io.to(sid).emit('live:demoted', { liveId: live.id });
    sendState(io, live);
    listChanged(io);
  });

  socket.on('live:kick', ({ userId: target } = {}) => {
    const live = hosting();
    const id = Number(target);
    if (!live || !id || id === userId) return;
    live.banned.add(id);
    for (const sid of socketsOf(live, id)) {
      const s = io.sockets.sockets.get(sid);
      if (s) { s.emit('live:ended', { id: live.id, reason: 'removed' }); leave(io, s, { quit: true }); }
    }
  });

  socket.on('live:viewers', (_d, ack) => {
    const live = current();
    if (!live) return ack?.({ viewers: [] });
    ack?.({ viewers: [...new Set(live.members.values())].filter((id) => id !== live.hostId).map((id) => ({ ...person(id), guest: live.guests.has(id) })) });
  });

  // Gifts go to the host or a guest and are animated for everyone watching.
  socket.on('live:gift', ({ code, to } = {}, ack) => {
    const live = current();
    if (!live) return ack?.({ error: 'This live has ended.' });
    if (limited('gift', 20, 10000)) return ack?.({ error: 'Slow down a little.' });
    const target = Number(to) || live.hostId;
    if (target !== live.hostId && !live.guests.has(target)) return ack?.({ error: 'They are not on this live.' });
    const gift = GIFTS[String(code || '').toLowerCase()];
    const r = sendGiftDirect({ sender: getUserById(userId), recipientId: target, code, live: true });
    if (r.error) return ack?.({ error: r.error });
    live.coins += gift.price;
    io.to(roomOf(live)).emit('live:gift', {
      liveId: live.id, giftId: r.giftId, from: person(userId), to: person(target),
      code, name: gift.name, icon: gift.icon, price: gift.price, color: gift.color, effect: gift.effect,
    });
    sendState(io, live);
    ack?.({ ok: true, mikCredit: r.mikCredit, giftId: r.giftId });
  });

  socket.on('disconnect', () => leave(io, socket));
}
