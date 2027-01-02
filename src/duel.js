// 1-v-1 duels: Tic-Tac-Toe, Connect-4, Dice Duel and Rock-Paper-Scissors, with an optional mivooCredit stake.
// Both stakes sit in escrow until the match ends; the winner takes the pot minus a 5% house fee.
import crypto from 'node:crypto';
import { db } from './db.js';
import { addCredit, getCredit, grantAchievement } from './leveling.js';
import { pushAlert } from './alerts.js';
import { recordGameStat } from './games-suite.js';
import { onGameResult, addClanPoints, clanOf } from './engage.js';

export const DUEL_GAMES = { ttt: 'Tic-Tac-Toe', c4: 'Connect 4', dice: 'Dice Duel', rps: 'Rock Paper Scissors', ludo: 'Ludo', bagh: 'Bagh-Chal' };
const MAX_STAKE = 50_000;
const INVITE_MS = 60_000;
const MOVE_MS = 30_000;
const duels = new Map();             // id -> duel
const byUser = new Map();            // userId -> duel id (one active duel per player)
let ioRef = null;

const nameOf = (id) => { const u = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(id); return u?.display_name || u?.username || 'player'; };

function view(d, forId) {
  const you = d.players.indexOf(forId);
  return {
    id: d.id, game: d.game, title: DUEL_GAMES[d.game], stake: d.stake, status: d.status, you,
    players: d.players.map((p) => ({ id: p, name: nameOf(p) })),
    turn: d.turn, board: d.board, deadline: d.deadline,
    // simultaneous games hide the opponent's move until both have played
    picks: d.game === 'rps' ? d.players.map((_, i) => (d.status === 'done' || i === you ? d.picks[i] : (d.picks[i] ? 'locked' : null))) : undefined,
    rolls: d.game === 'dice' ? d.rolls : undefined,
    ludo: d.game === 'ludo' && d.ludo ? { pos: d.ludo.pos, die: d.ludo.die, note: d.ludo.note, movable: d.ludo.die ? ludoMovable(d, d.turn) : [] } : undefined,
    bagh: d.game === 'bagh' && d.bagh ? { goatsLeft: d.bagh.goatsLeft, captured: d.bagh.captured, phase: d.bagh.goatsLeft > 0 ? 'place' : 'move' } : undefined,
    winner: d.winner, reason: d.reason, payout: d.payout,
  };
}
function push(d) {
  for (const p of d.players) ioRef?.to(`user:${p}`).emit('duel:state', view(d, p));
}

function cleanup(d) { for (const p of d.players) if (byUser.get(p) === d.id) byUser.delete(p); setTimeout(() => duels.delete(d.id), 60_000).unref?.(); }

function finish(d, winnerIdx, reason) {
  if (d.status === 'done') return;
  d.status = 'done'; d.winner = winnerIdx; d.reason = reason; d.deadline = 0;
  const pot = d.stake * 2;
  if (d.stake > 0) {
    if (winnerIdx === -1) { for (const p of d.players) addCredit(p, d.stake, 'duel draw refund'); }
    else { d.payout = Math.floor(pot * 0.95); addCredit(d.players[winnerIdx], d.payout, `duel win ${d.game}`); }
  }
  d.players.forEach((p, i) => {
    if (winnerIdx !== -1) {
      recordGameStat(p, `duel_${d.game}`, i === winnerIdx, i === winnerIdx ? d.payout : 0);
      onGameResult(p, i === winnerIdx, i === winnerIdx ? d.payout : 0);
      if (i === winnerIdx) {
        const wins = db.prepare("SELECT COALESCE(SUM(wins),0) w FROM game_stats WHERE user_id = ? AND game LIKE 'duel_%'").get(p).w;
        if (wins >= 5) grantAchievement(p, 'duel_win_5');
        const c = clanOf(p); if (c) addClanPoints(c, 6);
      }
    }
    ioRef?.to(`user:${p}`).emit('credit', { mikCredit: getCredit(p) });
  });
  push(d);
  cleanup(d);
}

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function tttWinner(b) { for (const [x, y, z] of LINES) if (b[x] !== null && b[x] === b[y] && b[y] === b[z]) return b[x]; return b.every((c) => c !== null) ? -1 : null; }
const C4_W = 7, C4_H = 6;
function c4Winner(b) {
  const at = (r, c) => (r >= 0 && r < C4_H && c >= 0 && c < C4_W ? b[r * C4_W + c] : null);
  for (let r = 0; r < C4_H; r++) for (let c = 0; c < C4_W; c++) {
    const v = at(r, c); if (v === null) continue;
    for (const [dr, dc] of [[0,1],[1,0],[1,1],[1,-1]]) {
      if ([1,2,3].every((k) => at(r + dr * k, c + dc * k) === v)) return v;
    }
  }
  return b.every((x) => x !== null) ? -1 : null;
}

// Ludo (2 players): 52-cell ring, each token walks 0..50 on the ring, then 51..55 up its home column, 56 = home.
const LUDO_SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const ludoAbs = (p, pos) => (p * 26 + pos) % 52;
function ludoMovable(d, p) {
  const die = d.ludo.die;
  if (!die) return [];
  return d.ludo.pos[p].map((pos, i) => ((pos === -1 ? die === 6 : pos + die <= 56 && pos !== 56) ? i : -1)).filter((i) => i >= 0);
}
function ludoRoll(d, idx) {
  if (d.turn !== idx) return { error: 'Not your turn.' };
  if (d.ludo.die) return { error: 'Move a token first.' };
  d.ludo.die = crypto.randomInt(1, 7);
  d.ludo.note = '';
  if (!ludoMovable(d, idx).length) { d.ludo.note = `${nameOf(d.players[idx])} rolled ${d.ludo.die} — no move`; d.ludo.die = null; d.turn = 1 - idx; }
  push(d);
  return { ok: true };
}
function ludoMove(d, idx, tok) {
  if (d.turn !== idx || !d.ludo.die) return { error: 'Roll the die first.' };
  tok = Number(tok);
  if (!ludoMovable(d, idx).includes(tok)) return { error: 'That token cannot move.' };
  const die = d.ludo.die, L = d.ludo;
  const from = L.pos[idx][tok];
  const to = from === -1 ? 0 : from + die;
  L.pos[idx][tok] = to;
  let bonus = die === 6, note = '';
  if (to <= 50) {
    const cell = ludoAbs(idx, to);
    if (!LUDO_SAFE.has(cell)) {
      L.pos[1 - idx].forEach((pp, i) => { if (pp >= 0 && pp <= 50 && ludoAbs(1 - idx, pp) === cell) { L.pos[1 - idx][i] = -1; bonus = true; note = `${nameOf(d.players[idx])} captured a token!`; } });
    }
  }
  if (to === 56) { bonus = true; note = note || 'A token reached home!'; }
  L.die = null; L.note = note;
  if (L.pos[idx].every((x) => x === 56)) return finish(d, idx, 'All four tokens home'), { ok: true };
  if (!bonus) d.turn = 1 - idx;
  push(d);
  return { ok: true };
}

// Bagh-Chal (Nepal's national board game): 5x5 points. Player 0 = 20 goats (place, then slide), player 1 = 4 tigers.
// Tigers win by capturing 5 goats (jumping over them); goats win by trapping every tiger.
const BC = 5;
const bcAdj = (i) => {
  const r = Math.floor(i / BC), c = i % BC, out = [];
  for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < BC && nc >= 0 && nc < BC) out.push([nr * BC + nc, dr, dc]); }
  if ((r + c) % 2 === 0) for (const [dr, dc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < BC && nc >= 0 && nc < BC) out.push([nr * BC + nc, dr, dc]); }
  return out;
};
function bcJump(b, from) { // tiger captures available from a point: [{to, over}]
  const r = Math.floor(from / BC), c = from % BC, res = [];
  for (const [over, dr, dc] of bcAdj(from)) {
    const nr = r + dr * 2, nc = c + dc * 2;
    if (nr < 0 || nr >= BC || nc < 0 || nc >= BC || b[over] !== 'G') continue;
    const to = nr * BC + nc;
    if (b[to] === null && bcAdj(over).some(([x]) => x === to)) res.push({ to, over });
  }
  return res;
}
function bcTigerMoves(b, from) { return bcAdj(from).filter(([x]) => b[x] === null).map(([x]) => ({ to: x })).concat(bcJump(b, from)); }
function bcTrapped(b) { return b.every((v, i) => v !== 'T' || bcTigerMoves(b, i).length === 0); }
function baghMove(d, idx, mv) {
  if (d.turn !== idx) return { error: 'Not your turn.' };
  const B = d.board, G = d.bagh, m = String(mv);
  if (idx === 0) {
    if (G.goatsLeft > 0) {
      const m2 = /^p(\d+)$/.exec(m); const cell = m2 ? Number(m2[1]) : -1;
      if (!(cell >= 0 && cell < 25) || B[cell] !== null) return { error: 'Place a goat on an empty point.' };
      B[cell] = 'G'; G.goatsLeft--;
    } else {
      const m2 = /^(\d+)-(\d+)$/.exec(m); if (!m2) return { error: 'Slide a goat to a neighbouring empty point.' };
      const [f, t] = [Number(m2[1]), Number(m2[2])];
      if (B[f] !== 'G' || B[t] !== null || !bcAdj(f).some(([x]) => x === t)) return { error: 'Illegal goat move.' };
      B[f] = null; B[t] = 'G';
    }
    if (bcTrapped(B)) return finish(d, 0, 'All tigers trapped'), { ok: true };
  } else {
    const m2 = /^(\d+)-(\d+)$/.exec(m); if (!m2) return { error: 'Move a tiger.' };
    const [f, t] = [Number(m2[1]), Number(m2[2])];
    if (B[f] !== 'T') return { error: 'Pick one of your tigers.' };
    const opt = bcTigerMoves(B, f).find((x) => x.to === t);
    if (!opt) return { error: 'Illegal tiger move.' };
    B[f] = null; B[t] = 'T';
    if (opt.over !== undefined) { B[opt.over] = null; G.captured++; if (G.captured >= 5) return finish(d, 1, '5 goats captured'), { ok: true }; }
  }
  d.turn = 1 - idx;
  push(d);
  return { ok: true };
}

function start(d) {
  d.status = 'live'; d.turn = 0; d.deadline = Date.now() + MOVE_MS;
  if (d.game === 'ttt') d.board = Array(9).fill(null);
  if (d.game === 'c4') d.board = Array(C4_W * C4_H).fill(null);
  if (d.game === 'dice') { d.rolls = [null, null]; d.turn = null; }
  if (d.game === 'bagh') { d.board = Array(25).fill(null); [0, 4, 20, 24].forEach((i) => (d.board[i] = 'T')); d.bagh = { goatsLeft: 20, captured: 0 }; }
  if (d.game === 'ludo') d.ludo = { pos: [[-1, -1, -1, -1], [-1, -1, -1, -1]], die: null, note: '' };
  if (d.game === 'rps') { d.picks = [null, null]; d.turn = null; }
  push(d);
}

function move(d, idx, mv) {
  if (d.status !== 'live') return { error: 'This duel is not running.' };
  d.deadline = Date.now() + MOVE_MS;
  if (d.game === 'ttt') {
    if (d.turn !== idx) return { error: 'Not your turn.' };
    const cell = Number(mv);
    if (!(cell >= 0 && cell < 9) || d.board[cell] !== null) return { error: 'Pick an empty square.' };
    d.board[cell] = idx;
    const w = tttWinner(d.board);
    if (w === null) { d.turn = 1 - idx; push(d); } else finish(d, w === -1 ? -1 : w, w === -1 ? 'Draw' : 'Three in a row');
  } else if (d.game === 'c4') {
    if (d.turn !== idx) return { error: 'Not your turn.' };
    const col = Number(mv);
    if (!(col >= 0 && col < C4_W)) return { error: 'Pick a column.' };
    let row = -1;
    for (let r = C4_H - 1; r >= 0; r--) if (d.board[r * C4_W + col] === null) { row = r; break; }
    if (row < 0) return { error: 'That column is full.' };
    d.board[row * C4_W + col] = idx;
    const w = c4Winner(d.board);
    if (w === null) { d.turn = 1 - idx; push(d); } else finish(d, w === -1 ? -1 : w, w === -1 ? 'Board full' : 'Four in a row');
  } else if (d.game === 'dice') {
    if (d.rolls[idx]) return { error: 'You already rolled.' };
    d.rolls[idx] = [crypto.randomInt(1, 7), crypto.randomInt(1, 7)];
    if (d.rolls[0] && d.rolls[1]) {
      const a = d.rolls[0][0] + d.rolls[0][1], b = d.rolls[1][0] + d.rolls[1][1];
      if (a === b) { d.rolls = [null, null]; d.reason = 'Tie — roll again!'; push(d); } else finish(d, a > b ? 0 : 1, `${Math.max(a, b)} beats ${Math.min(a, b)}`);
    } else push(d);
  } else if (d.game === 'bagh') {
    return baghMove(d, idx, mv);
  } else if (d.game === 'ludo') {
    return mv === 'roll' ? ludoRoll(d, idx) : ludoMove(d, idx, mv);
  } else if (d.game === 'rps') {
    if (!['rock', 'paper', 'scissors'].includes(mv)) return { error: 'Choose rock, paper or scissors.' };
    if (d.picks[idx]) return { error: 'You already chose.' };
    d.picks[idx] = mv;
    if (d.picks[0] && d.picks[1]) {
      const [a, b] = d.picks;
      if (a === b) { d.picks = [null, null]; d.reason = 'Same pick — go again!'; push(d); return { ok: true }; }
      const win = (a === 'rock' && b === 'scissors') || (a === 'paper' && b === 'rock') || (a === 'scissors' && b === 'paper');
      finish(d, win ? 0 : 1, `${win ? a : b} beats ${win ? b : a}`);
    } else push(d);
  }
  return { ok: true };
}

export function registerDuelSocket(io, socket, userId, allow) {
  ioRef = io;
  // A bug in one handler must never take the whole server down.
  const on = (ev, fn) => socket.on(ev, (...args) => {
    try { fn(...args); } catch (e) {
      console.error('[lounge]', ev, e.message);
      const ack = args[args.length - 1];
      if (typeof ack === 'function') ack({ error: 'Something went wrong.' });
    }
  });
  const mine = () => duels.get(byUser.get(userId));

  on('duel:state', (_d, ack) => { const d = mine(); ack?.({ duel: d ? view(d, userId) : null }); });

  on('duel:challenge', ({ toUserId, game, stake } = {}, ack) => {
    if (!allow('duel', 6, 10000)) return ack?.({ error: 'Slow down.' });
    toUserId = Number(toUserId); stake = Math.floor(Number(stake) || 0);
    if (!DUEL_GAMES[game]) return ack?.({ error: 'Pick a game.' });
    if (!toUserId || toUserId === userId) return ack?.({ error: 'Pick someone to challenge.' });
    if (stake < 0 || stake > MAX_STAKE) return ack?.({ error: `Stake 0–${MAX_STAKE} mivooCredit.` });
    const target = db.prepare('SELECT id, is_bot, is_banned FROM users WHERE id = ?').get(toUserId);
    if (!target || target.is_banned || target.is_bot) return ack?.({ error: 'You can only challenge real players.' });
    if (db.prepare('SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)').get(userId, toUserId, toUserId, userId)) return ack?.({ error: 'You can’t challenge this player.' });
    if (byUser.has(userId)) return ack?.({ error: 'Finish your current duel first.' });
    if (byUser.has(toUserId)) return ack?.({ error: 'That player is already in a duel.' });
    if (stake > 0 && getCredit(userId) < stake) return ack?.({ error: 'Not enough mivooCredit for that stake.' });
    if (stake > 0) addCredit(userId, -stake, `duel stake ${game}`);
    const d = { id: crypto.randomBytes(5).toString('hex'), game, stake, players: [userId, toUserId], status: 'invite',
      board: null, turn: null, deadline: Date.now() + INVITE_MS, winner: null, reason: '', payout: 0, picks: [null, null], rolls: [null, null] };
    duels.set(d.id, d); byUser.set(userId, d.id); byUser.set(toUserId, d.id);
    ack?.({ ok: true, duel: view(d, userId) });
    push(d);
    pushAlert(toUserId, 'system', { message: `⚔️ ${nameOf(userId)} challenged you to ${DUEL_GAMES[game]}${stake ? ` for ${stake.toLocaleString()} mivooCredit` : ''}!` });
  });

  on('duel:accept', ({ id } = {}, ack) => {
    const d = duels.get(id);
    if (!d || d.status !== 'invite' || d.players[1] !== userId) return ack?.({ error: 'That challenge has expired.' });
    if (d.stake > 0) {
      if (getCredit(userId) < d.stake) return ack?.({ error: 'Not enough mivooCredit for that stake.' });
      addCredit(userId, -d.stake, `duel stake ${d.game}`);
    }
    start(d); ack?.({ ok: true });
  });
  on('duel:decline', ({ id } = {}, ack) => {
    const d = duels.get(id);
    if (!d || d.status !== 'invite' || !d.players.includes(userId)) return ack?.({ error: 'Nothing to decline.' });
    if (d.stake > 0) addCredit(d.players[0], d.stake, 'duel refund');
    d.status = 'done'; d.reason = d.players[0] === userId ? 'Challenge cancelled' : 'Challenge declined'; d.winner = -1;
    ioRef?.to(`user:${d.players[0]}`).emit('credit', { mikCredit: getCredit(d.players[0]) });
    push(d); cleanup(d); ack?.({ ok: true });
  });
  on('duel:move', ({ id, move: mv } = {}, ack) => {
    const d = duels.get(id);
    const idx = d ? d.players.indexOf(userId) : -1;
    if (!d || idx < 0) return ack?.({ error: 'No such duel.' });
    ack?.(move(d, idx, mv));
  });
  on('duel:resign', ({ id } = {}, ack) => {
    const d = duels.get(id);
    const idx = d ? d.players.indexOf(userId) : -1;
    if (!d || idx < 0 || d.status !== 'live') return ack?.({ error: 'No running duel.' });
    finish(d, 1 - idx, `${nameOf(userId)} resigned`); ack?.({ ok: true });
  });
}

// Expire unanswered invites and stalled matches (the player who stopped responding forfeits).
export function duelSweep() {
  const now = Date.now();
  for (const d of duels.values()) {
    if (!d.deadline || now < d.deadline) continue;
    if (d.status === 'invite') {
      if (d.stake > 0) addCredit(d.players[0], d.stake, 'duel refund');
      d.status = 'done'; d.reason = 'Challenge expired'; d.winner = -1; ioRef?.to(`user:${d.players[0]}`).emit('credit', { mikCredit: getCredit(d.players[0]) });
      push(d); cleanup(d);
    } else if (d.status === 'live') {
      let loser;
      if (d.turn !== null) loser = d.turn;
      else { // simultaneous games: whoever has not played yet
        const done = d.game === 'rps' ? d.picks.map(Boolean) : d.rolls.map(Boolean);
        loser = done[0] && !done[1] ? 1 : !done[0] && done[1] ? 0 : -1;
      }
      finish(d, loser === -1 ? -1 : 1 - loser, loser === -1 ? 'Nobody moved' : 'Time ran out');
    }
  }
}
setInterval(() => { try { duelSweep(); } catch (e) { console.error('[duel sweep]', e.message); } }, 3000).unref();
