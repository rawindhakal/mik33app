// Live Crash: one shared rocket for everyone. A round has a betting window, then a flight whose
// multiplier grows until it crashes at a point fixed (secretly) when the round opens. Cash out before it
// crashes and you win bet × multiplier. The server alone decides the multiplier, so timing cannot be faked.
import crypto from 'node:crypto';
import { db } from './db.js';
import { addCredit, getCredit, grantAchievement } from './leveling.js';
import { recordGameStat } from './games-suite.js';

const ROOM = 'crash';
const BET_MS = 8000;
const COOL_MS = 4000;
const GROWTH = 0.1;                 // multiplier = e^(0.1 · seconds)
export const CRASH_MIN_BET = 10;
export const CRASH_MAX_BET = 50000;
const multAt = (ms) => Math.floor(Math.exp(GROWTH * (ms / 1000)) * 100) / 100;
const timeAt = (m) => Math.log(m) / GROWTH * 1000;

let ioRef = null;
const R = { phase: 'idle', id: 0, betEnd: 0, startAt: 0, crashAt: 1, bets: new Map(), history: [], timer: null, tick: null };

const subscribers = () => ioRef?.sockets.adapter.rooms.get(ROOM)?.size || 0;
const nameOf = (id) => db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(id);

function snapshot() {
  return {
    now: Date.now(), phase: R.phase, id: R.id, betEnd: R.betEnd, startAt: R.startAt, growth: GROWTH,
    history: R.history.slice(-24),
    players: [...R.bets.values()].map((b) => ({ name: b.name, bet: b.bet, at: b.cashedAt, payout: b.payout })),
  };
}
const emitState = () => ioRef?.to(ROOM).emit('crash:state', snapshot());

function newCrashPoint() {
  const u = crypto.randomInt(1, 1_000_000) / 1_000_000;
  return Math.min(100, Math.max(1, Math.floor((0.96 / u) * 100) / 100));
}

function openRound() {
  clearTimeout(R.timer);
  R.id += 1; R.phase = 'bet'; R.bets = new Map(); R.crashAt = newCrashPoint();
  R.betEnd = Date.now() + BET_MS; R.startAt = R.betEnd;
  emitState();
  R.timer = setTimeout(fly, BET_MS);
}

function fly() {
  R.phase = 'fly';
  R.startAt = Date.now();
  emitState();
  const crashMs = timeAt(R.crashAt);
  clearInterval(R.tick);
  R.tick = setInterval(() => { try {
    const elapsed = Date.now() - R.startAt;
    // auto cash-outs
    for (const [uid, b] of R.bets) {
      if (!b.cashedAt && b.auto && multAt(elapsed) >= b.auto && b.auto <= R.crashAt) settle(uid, b.auto);
    }
    if (elapsed >= crashMs) return crash();
    ioRef?.to(ROOM).emit('crash:tick', { m: multAt(elapsed), t: elapsed });
  } catch (e) { console.error('[crash tick]', e.message); } }, 100);
}

function crash() {
  clearInterval(R.tick);
  R.phase = 'crashed';
  R.history.push(R.crashAt);
  if (R.history.length > 60) R.history.shift();
  for (const [uid, b] of R.bets) if (!b.cashedAt) recordGameStat(uid, 'crash', false, 0);
  ioRef?.to(ROOM).emit('crash:crashed', { at: R.crashAt, ...snapshot() });
  clearTimeout(R.timer);
  // Keep rounds rolling only while someone is watching.
  R.timer = setTimeout(() => { if (subscribers() > 0) openRound(); else R.phase = 'idle'; }, COOL_MS);
}

function settle(uid, m) {
  const b = R.bets.get(uid);
  if (!b || b.cashedAt) return null;
  b.cashedAt = m;
  b.payout = Math.floor(b.bet * m);
  addCredit(uid, b.payout, `crash cashout ${m}x`);
  recordGameStat(uid, 'crash', true, b.payout);
  if (m >= 10) grantAchievement(uid, 'crash_10x');
  ioRef?.to(`user:${uid}`).emit('crash:cashed', { m, payout: b.payout, mikCredit: getCredit(uid) });
  ioRef?.to(ROOM).emit('crash:players', snapshot().players);
  return b;
}

export function registerCrashSocket(io, socket, userId, allow) {
  ioRef = io;
  // A bug in one handler must never take the whole server down.
  const on = (ev, fn) => socket.on(ev, (...args) => {
    try { fn(...args); } catch (e) {
      console.error('[lounge]', ev, e.message);
      const ack = args[args.length - 1];
      if (typeof ack === 'function') ack({ error: 'Something went wrong.' });
    }
  });
  on('crash:join', (_d, ack) => {
    socket.join(ROOM);
    if (R.phase === 'idle') openRound();
    ack?.({ ok: true, ...snapshot(), mikCredit: getCredit(userId), min: CRASH_MIN_BET, max: CRASH_MAX_BET });
  });
  on('crash:leave', () => socket.leave(ROOM));
  on('crash:bet', ({ bet, auto } = {}, ack) => {
    if (!allow('crash', 8, 5000)) return ack?.({ error: 'Slow down.' });
    if (R.phase !== 'bet') return ack?.({ error: 'Betting is closed — wait for the next round.' });
    if (R.bets.has(userId)) return ack?.({ error: 'You already bet this round.' });
    bet = Math.floor(Number(bet) || 0);
    if (bet < CRASH_MIN_BET || bet > CRASH_MAX_BET) return ack?.({ error: `Bet ${CRASH_MIN_BET}–${CRASH_MAX_BET} mivooCredit.` });
    if (getCredit(userId) < bet) return ack?.({ error: 'Not enough mivooCredit.' });
    addCredit(userId, -bet, 'crash bet');
    const n = nameOf(userId);
    const a = Number(auto);
    R.bets.set(userId, { bet, name: n?.display_name || n?.username || 'player', auto: a >= 1.1 ? Math.min(100, a) : 0, cashedAt: 0, payout: 0 });
    ioRef?.to(ROOM).emit('crash:players', snapshot().players);
    ack?.({ ok: true, mikCredit: getCredit(userId) });
  });
  on('crash:cashout', (_d, ack) => {
    if (R.phase !== 'fly') return ack?.({ error: 'Nothing to cash out.' });
    const b = R.bets.get(userId);
    if (!b || b.cashedAt) return ack?.({ error: 'No active bet.' });
    const m = multAt(Date.now() - R.startAt);
    if (m >= R.crashAt) return ack?.({ error: 'Too late — it crashed!' });
    const s = settle(userId, m);
    ack?.({ ok: true, m, payout: s.payout, mikCredit: getCredit(userId) });
  });
}
