// Focused 4-Game Suite Backend: Teen Patti & Royale Battle (alongside LowCard & Dice).
// Emits rich live GUI state (`room:game` & private `room:game:hand`) so chatroom
// players can play entirely via visual buttons & cards without typing commands.
import { addRoomPoints } from './tournament.js';
import { onGameResult } from './engage.js';
import { db, getSetting, setSetting } from './db.js';
import { addCredit, getCredit, awardXp } from './leveling.js';
import { isStaff } from './perms.js';
import { botSay, botWhisper } from './bot.js';
import { io, roomCount } from './realtime.js';
import { rollHumanFavor } from './game-rates.js';
import { buildBaccaratPayload } from './baccarat.js';

export const GAME_CATALOG = [
  { id: 'lowcard',      name: 'LowCard',    icon: '🃏', cmd: '/lowcard',    desc: 'Draw a card each round; lowest card is eliminated until 1 wins the pot.' },
  { id: 'dice',         name: 'Dice',       icon: '🎲', cmd: '/dice',       desc: '2d6 roll-off — highest roll wins the pot!' },
  { id: 'teenpatti',    name: 'Teen Patti', icon: '👑', cmd: '/teenpatti',  desc: 'Classic 3-card poker — Bet, Raise, See, Pack, or Show!' },
  { id: 'cricket',      name: 'Cricket',    icon: '🏏', cmd: '/cricket',    desc: '1-Over (6-Ball) multiplayer cricket — score boundaries & top the innings!' },
  { id: 'flappyrun',    name: 'Flappy Run', icon: '🐤', cmd: '/flappy',     desc: 'Everyone flies the same course — the highest score takes the pot!' },
  { id: 'baccarat',     name: 'Speed Baccarat', icon: '🎴', cmd: '/baccarat', desc: 'Instant solo Baccarat — Player, Banker, Tie and side bets, dealt as fast as you tap.' },
  { id: 'royalebattle', name: 'Game Arena', icon: '⚔️', cmd: '/gamearena',  desc: 'Red vs Blue 3-card showdown + Jutt, Color, Run, Double Run & Tirel bets!' },
];

export function recordGameStat(userId, game, won, creditWon = 0) {
  if (Number(userId) <= 0) return;
  if (!game.startsWith('duel_') && game !== 'trivia') queueMicrotask(() => onGameResult(userId, won, creditWon));
  db.prepare(
    `INSERT INTO game_stats (user_id, game, games, wins, won) VALUES (?, ?, 1, ?, ?)
     ON CONFLICT(user_id, game) DO UPDATE SET
       games = games + 1,
       wins = wins + excluded.wins,
       won = won + excluded.won`
  ).run(userId, game, won ? 1 : 0, Math.max(0, Math.floor(creditWon)));
}

const RANKS = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const SUITS = ['♠','♥','♦','♣'];
const drawCard = () => {
  const rankIdx = Math.floor(Math.random() * 13);
  const suit = SUITS[Math.floor(Math.random() * 4)];
  return { rankIdx, rank: RANKS[rankIdx], suit, label: `${RANKS[rankIdx]}${suit}`, isRed: suit === '♥' || suit === '♦' };
};

const suiteGames = new Map();        // roomId -> game
let isAutoRunFn = null, markIdleFn = null;
/** games.js hands over its keep-alive hooks (avoids an import cycle). */
export function bindAutoHooks(isAuto, markIdle) { isAutoRunFn = isAuto; markIdleFn = markIdle; }
const royaleHistory = new Map();     // roomId -> [{ side, handCode }]

export function emitRoomGame(roomId, payload) {
  io?.to(`room:${roomId}`).emit('room:game', { roomId, game: payload });
}

/** A sound or celebration for everyone in a room: dice, bat, six, out, jackpot, royal. */
export function emitRoomFx(roomId, kind, extra = {}) {
  io?.to(`room:${roomId}`).emit('room:fx', { roomId, kind, ...extra });
}

export function getSuiteGame(roomId) { return suiteGames.get(roomId); }
export function getSuiteGamePayload(roomId) {
  const g = suiteGames.get(roomId);
  if (!g) return null;
  if (g.type === 'royalebattle') return buildRoyalePayload(g);
  if (g.type === 'teenpatti') return buildTpPayload(g);
  if (g.type === 'flappyrun') return buildFlappyPayload(g);
  if (g.type === 'baccarat') return buildBaccaratPayload(g);
  return null;
}

export function listSuiteGames() {
  return [...suiteGames.entries()].map(([roomId, g]) => ({ roomId, type: g.type, state: g.state }));
}

function takeCommission(pot) {
  const pct = Math.max(0, Math.min(50, Number(getSetting('lowcard_commission_pct', 10))));
  const fee = Math.floor((pot * pct) / 100);
  if (fee > 0) {
    const prev = Number(getSetting('lowcard_commission_total', 0));
    setSetting('lowcard_commission_total', prev + fee);
  }
  return { take: pot - fee, fee };
}

function clearSuite(roomId, onClear) {
  const g = suiteGames.get(roomId);
  if (g?.timer) clearTimeout(g.timer);
  if (g?.revealMsgTimer) clearTimeout(g.revealMsgTimer);
  if (g?.syncInterval) clearInterval(g.syncInterval);
  if (g?.watchdog) clearInterval(g.watchdog);
  if (g?.pushTimer) clearTimeout(g.pushTimer);
  suiteGames.delete(roomId);
  onClear?.(roomId);
  emitRoomGame(roomId, null);
}

// --- 3-Card Hand Evaluator (Teen Patti & Royale Battle) ---------------------
function evalTeenPatti(cards) {
  const sorted = [...cards].sort((a, b) => b.rankIdx - a.rankIdx);
  const vals = sorted.map((c) => c.rankIdx);
  const flush = sorted.every((c) => c.suit === sorted[0].suit);
  const u = [...new Set(vals)].sort((a, b) => a - b);
  const seq = u.length === 3 && ((u[2] - u[0] === 2) || (u[0] === 0 && u[1] === 1 && u[2] === 12));

  if (vals[0] === vals[1] && vals[1] === vals[2]) {
    return { cat: 6, name: 'Tirel', code: 'T', key: 'tirel', tie: vals[0] };
  }
  if (seq && flush) {
    return { cat: 5, name: 'Double Run', code: 'D', key: 'doublerun', tie: u[0] === 0 && u[2] === 12 ? 13 : vals[0] };
  }
  if (seq) {
    return { cat: 4, name: 'Run', code: 'R', key: 'run', tie: u[0] === 0 && u[2] === 12 ? 13 : vals[0] };
  }
  if (flush) {
    return { cat: 3, name: 'Color', code: 'C', key: 'color', tie: vals[0] * 225 + vals[1] * 15 + vals[2] };
  }
  if (vals[0] === vals[1] || vals[1] === vals[2]) {
    const pairVal = vals[1];
    const kicker = vals[0] === vals[1] ? vals[2] : vals[0];
    return { cat: 2, name: 'Jutt', code: 'J', key: 'jutt', tie: pairVal * 20 + kicker };
  }
  return { cat: 1, name: 'High Card', code: '', key: 'high', tie: vals[0] * 225 + vals[1] * 15 + vals[2] };
}

// ============================================================================
// 1. ROYALE BATTLE (Red vs Blue + Jutt/Color/Run/Double Run/Tirel)
// ============================================================================
const RB_ODDS = { red: 1.8, blue: 1.8, jutt: 2.5, color: 10, run: 15, doublerun: 100, tirel: 150 };
const RB_BET_MS = 30000;
const RB_REVEAL_MS = 9000;
const RB_FLIP_TOTAL_MS = 4300;
const VALID_RB_SIDES = new Set(['auto', 'red', 'blue']);
const VALID_RB_HANDS = new Set(['auto', 'high', 'jutt', 'color', 'run', 'doublerun', 'tirel']);
const VALID_RB_MODES = new Set(['once', 'sticky']);

export function getRoyaleControl() {
  try {
    const raw = getSetting('rb_control', '');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        side: VALID_RB_SIDES.has(parsed.side) ? parsed.side : 'auto',
        hand: VALID_RB_HANDS.has(parsed.hand) ? parsed.hand : 'auto',
        mode: VALID_RB_MODES.has(parsed.mode) ? parsed.mode : 'once',
        updatedBy: String(parsed.updatedBy || ''),
        updatedAt: String(parsed.updatedAt || ''),
      };
    }
  } catch {}
  return { side: 'auto', hand: 'auto', mode: 'once', updatedBy: '', updatedAt: '' };
}

export function setRoyaleControl({ side = 'auto', hand = 'auto', mode = 'once', updatedBy = '' } = {}) {
  const next = {
    side: VALID_RB_SIDES.has(side) ? side : 'auto',
    hand: VALID_RB_HANDS.has(hand) ? hand : 'auto',
    mode: VALID_RB_MODES.has(mode) ? mode : 'once',
    updatedBy: String(updatedBy || ''),
    updatedAt: new Date().toISOString(),
  };
  setSetting('rb_control', JSON.stringify(next));
  return next;
}

function makeDeck52() {
  const d = [];
  for (let rankIdx = 0; rankIdx < 13; rankIdx++) {
    for (const suit of SUITS) {
      d.push({ rankIdx, rank: RANKS[rankIdx], suit, label: `${RANKS[rankIdx]}${suit}`, isRed: suit === '♥' || suit === '♦' });
    }
  }
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function takeMatching(deck, pred) {
  const idx = deck.findIndex(pred);
  if (idx === -1) return null;
  return deck.splice(idx, 1)[0];
}

function buildHandOfCategory(deck, handKey) {
  const pick = (r, s) => takeMatching(deck, (c) => c.rankIdx === r && (s == null || c.suit === s));
  if (handKey === 'tirel') {
    const r = 2 + Math.floor(Math.random() * 11);
    return [pick(r, '♠'), pick(r, '♥'), pick(r, '♦')];
  }
  if (handKey === 'doublerun') {
    const suit = SUITS[Math.floor(Math.random() * 4)];
    const start = 1 + Math.floor(Math.random() * 10);
    return [pick(start, suit), pick(start + 1, suit), pick(start + 2, suit)];
  }
  if (handKey === 'run') {
    const start = 1 + Math.floor(Math.random() * 10);
    return [pick(start, '♠'), pick(start + 1, '♥'), pick(start + 2, '♣')];
  }
  if (handKey === 'color') {
    const suit = SUITS[Math.floor(Math.random() * 4)];
    const r1 = 10 + Math.floor(Math.random() * 3); // Q/K/A
    const r2 = 5 + Math.floor(Math.random() * 3);
    const r3 = Math.floor(Math.random() * 3);
    return [pick(r1, suit), pick(r2, suit), pick(r3, suit)];
  }
  if (handKey === 'jutt') {
    const pair = 3 + Math.floor(Math.random() * 10);
    const kicker = pair === 12 ? 9 : 12;
    return [pick(pair, '♠'), pick(pair, '♥'), pick(kicker, '♦')];
  }
  // 'high' (High Card — guaranteed non-pair, non-flush, non-sequence, high enough to beat weaker hand)
  return [pick(12, '♠'), pick(9, '♥'), pick(5, '♣')];
}

function dealRoyaleHands(control) {
  const hasControl = control && (control.side !== 'auto' || control.hand !== 'auto');
  if (!hasControl) {
    const deck = makeDeck52();
    return { redCards: deck.slice(0, 3), blueCards: deck.slice(3, 6) };
  }

  const targetSide = control.side !== 'auto' ? control.side : (Math.random() < 0.5 ? 'red' : 'blue');

  // Generate guaranteed winning hand of requested category (or random if hand === 'auto')
  for (let attempt = 0; attempt < 40; attempt++) {
    const deck = makeDeck52();
    let winCards;
    if (control.hand !== 'auto') {
      winCards = buildHandOfCategory(deck, control.hand);
      if (!winCards || winCards.some((c) => !c)) continue;
    } else {
      winCards = [deck.pop(), deck.pop(), deck.pop()];
    }
    const winEval = evalTeenPatti(winCards);
    if (control.hand !== 'auto' && winEval.key !== control.hand) continue;

    // Pick a strictly weaker losing hand from remaining deck
    let loseCards = null;
    for (let t = 0; t < 40; t++) {
      const i = Math.floor(Math.random() * (deck.length - 2));
      const cand = [deck[i], deck[i + 1], deck[i + 2]];
      const ce = evalTeenPatti(cand);
      if (winEval.cat > ce.cat || (winEval.cat === ce.cat && winEval.tie > ce.tie)) {
        loseCards = cand;
        break;
      }
    }
    if (!loseCards) {
      // Deterministic low High Card fallback from remaining deck
      const lowSorted = [...deck].sort((a, b) => a.rankIdx - b.rankIdx);
      const c1 = lowSorted[0];
      const c2 = lowSorted.find((c) => c.rankIdx > c1.rankIdx + 1 && c.suit !== c1.suit) || lowSorted[4];
      const c3 = lowSorted.find((c) => c.rankIdx > c2.rankIdx + 1) || lowSorted[8];
      const cand = [c1, c2, c3];
      const ce = evalTeenPatti(cand);
      if (winEval.cat > ce.cat || (winEval.cat === ce.cat && winEval.tie > ce.tie)) loseCards = cand;
    }
    if (!loseCards) continue;

    return targetSide === 'red'
      ? { redCards: winCards, blueCards: loseCards }
      : { redCards: loseCards, blueCards: winCards };
  }

  // Fallback
  const deck = makeDeck52();
  return { redCards: deck.slice(0, 3), blueCards: deck.slice(3, 6) };
}

function computeTallies(hist) {
  let red = 0, blue = 0;
  for (const h of hist) { if (h.side === 'red') red++; else blue++; }
  let streakSide = null, streakCount = 0;
  for (let i = hist.length - 1; i >= 0; i--) {
    if (!streakSide) { streakSide = hist[i].side; streakCount = 1; }
    else if (hist[i].side === streakSide) streakCount++;
    else break;
  }
  return { red, blue, streakSide, streakCount };
}

function buildRoyalePayload(g) {
  const hist = royaleHistory.get(g.roomId) || [];
  const aggSide = (side) => {
    let total = 0;
    const bettorsMap = new Map();
    for (const b of g.bets) {
      if (b.opt !== side) continue;
      total += b.amt;
      if (!bettorsMap.has(b.userId)) bettorsMap.set(b.userId, { id: b.userId, username: b.name, avatar: b.avatar });
    }
    return { total, count: bettorsMap.size, bettors: [...bettorsMap.values()].slice(0, 4) };
  };
  const aggCat = (key) => {
    let total = 0;
    const ids = new Set();
    for (const b of g.bets) { if (b.opt === key) { total += b.amt; ids.add(b.userId); } }
    return { total, count: ids.size };
  };

  const byUser = new Map();
  for (const b of g.bets) {
    let u = byUser.get(b.userId);
    if (!u) {
      u = { userId: b.userId, name: String(b.name || '').toLowerCase(), avatar: b.avatar || {}, total: 0, nBets: 0, byOpt: new Map() };
      byUser.set(b.userId, u);
    }
    u.total += b.amt;
    u.nBets++;
    u.byOpt.set(b.opt, (u.byOpt.get(b.opt) || 0) + b.amt);
  }
  const fmtAmt = (n) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}m` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));
  const bettorsSummary = [...byUser.values()]
    .sort((a, b) => b.total - a.total)
    .map((u) => ({
      userId: u.userId,
      name: u.name,
      avatar: u.avatar,
      total: u.total,
      nBets: u.nBets,
      sides: [...u.byOpt.keys()].map((o) => RB_OPT_LABEL[o] || o).join(', '),
      breakdown: [...u.byOpt.entries()].map(([o, sum]) => ({
        opt: o,
        label: RB_OPT_LABEL[o] || o,
        amt: sum,
      })),
      parts: [...u.byOpt.entries()]
        .map(([o, sum]) => `${fmtAmt(sum)} ${RB_OPT_LABEL[o] || o}`)
        .join(', '),
    }));

  const handStats = { red: 0, blue: 0, jutt: 0, color: 0, run: 0, doublerun: 0, tirel: 0 };
  for (const h of hist) {
    if (h.side === 'red') handStats.red++;
    else if (h.side === 'blue') handStats.blue++;
    if (h.handCode === 'J') handStats.jutt++;
    else if (h.handCode === 'C') handStats.color++;
    else if (h.handCode === 'R') handStats.run++;
    else if (h.handCode === 'D') handStats.doublerun++;
    else if (h.handCode === 'T') handStats.tirel++;
  }

  const totalPool = g.bets.reduce((s, b) => s + b.amt, 0);
  const now = Date.now();
  return {
    type: 'royalebattle',
    label: 'Game Arena',
    icon: '⚔️',
    state: g.state,
    round: g.round || 1,
    endsAt: g.endsAt,
    serverNow: now,
    remainingMs: Math.max(0, (g.endsAt || now) - now),
    betDurationMs: RB_BET_MS,
    revealDurationMs: RB_REVEAL_MS,
    phaseDurationMs: g.state === 'betting' ? RB_BET_MS : RB_REVEAL_MS,
    pool: totalPool,
    betCount: g.bets.length,
    bettorsSummary,
    handStats,
    history: hist,
    tallies: computeTallies(hist),
    sides: { red: aggSide('red'), blue: aggSide('blue') },
    categories: {
      jutt: aggCat('jutt'),
      color: aggCat('color'),
      run: aggCat('run'),
      doublerun: aggCat('doublerun'),
      tirel: aggCat('tirel'),
    },
    reveal: g.reveal || null,
  };
}

const RB_HAND_DESC = {
  tirel: 'Tirel (Trio)',
  doublerun: 'Double Run (Pure Seq.)',
  run: 'Run (Sequence)',
  color: 'Color (Flush)',
  jutt: 'Jutt (Pair)',
  high: 'High Card',
};
const RB_OPT_LABEL = {
  red: 'Red',
  blue: 'Blue',
  jutt: 'Jutt',
  color: 'Color',
  run: 'Run',
  doublerun: 'Double Run',
  tirel: 'Tirel',
};

function isRoyaleBattleRoom(roomId) {
  const room = db.prepare('SELECT slug, name FROM rooms WHERE id = ?').get(roomId);
  if (!room) return false;
  return room.slug === 'royale-battle' || ['royale battle', 'game arena'].includes(String(room.name || '').trim().toLowerCase());
}

function nextRoyaleRound(g, expectedToken) {
  if (suiteGames.get(g.roomId) !== g) return;
  if (expectedToken != null && g.roundToken !== expectedToken) return;
  clearTimeout(g.timer);
  clearTimeout(g.revealMsgTimer);
  if (g.pendingHistEntry) {
    const h = royaleHistory.get(g.roomId) || [];
    h.push(g.pendingHistEntry);
    if (h.length > 24) h.shift();
    royaleHistory.set(g.roomId, h);
    g.pendingHistEntry = null;
  }
  const { redCards, blueCards } = dealRoyaleHands(null);
  g.roundToken = (g.roundToken || 0) + 1;
  const tok = g.roundToken;
  g.state = 'betting';
  g.round = (g.round || 1) + 1;
  g.endsAt = Date.now() + RB_BET_MS;
  g.bets = [];
  g.redCards = redCards;
  g.blueCards = blueCards;
  g.reveal = null;
  if (roomCount(g.roomId) > 0) {
    botSay(
      g.roomId,
      `⚔️ Game Arena Round #${g.round} — Bets are OPEN (${RB_BET_MS / 1000}s)! Tap Red, Blue, or a hand category to bet.`,
      { botName: 'Game Arena Bot', gameTag: 'activity' }
    );
  }
  emitRoomGame(g.roomId, buildRoyalePayload(g));
  g.timer = setTimeout(() => resolveRoyale(g, tok), RB_BET_MS);
}

function startRoyaleBattle(roomId, user, onClear) {
  if (!isRoyaleBattleRoom(roomId)) {
    botWhisper(roomId, user?.id, `⚔️ Game Arena runs 24/7 on the server exclusively in the official Game Arena room and cannot be started in other rooms.`);
    return false;
  }
  const existing = suiteGames.get(roomId);
  if (existing?.type === 'royalebattle') {
    if (user?.id) io?.to(`user:${user.id}`).emit('room:game', { roomId, game: buildRoyalePayload(existing) });
    else emitRoomGame(roomId, buildRoyalePayload(existing));
    return true;
  }
  const { redCards, blueCards } = dealRoyaleHands(null);
  const g = {
    type: 'royalebattle', label: 'Game Arena', icon: '⚔️', roomId,
    state: 'betting', round: 1, roundToken: 1, continuous: true, endsAt: Date.now() + RB_BET_MS,
    starterId: user?.id || 0, bets: [], redCards, blueCards, reveal: null,
    timer: null, revealMsgTimer: null, syncInterval: null, onClear,
  };
  suiteGames.set(roomId, g);
  // Server-authoritative 1-second realtime clock & phase sync across ALL connected devices & platforms.
  g.syncInterval = setInterval(() => {
    if (suiteGames.get(roomId) !== g) {
      clearInterval(g.syncInterval);
      return;
    }
    if (roomCount(roomId) <= 0) return;
    const now = Date.now();
    io?.to(`room:${roomId}`).emit('room:game:tick', {
      roomId,
      type: 'royalebattle',
      round: g.round,
      state: g.state,
      remainingMs: Math.max(0, (g.endsAt || now) - now),
      serverNow: now,
      betDurationMs: RB_BET_MS,
      revealDurationMs: RB_REVEAL_MS,
      phaseDurationMs: g.state === 'betting' ? RB_BET_MS : RB_REVEAL_MS,
    });
  }, 1000);
  if (roomCount(roomId) > 0) {
    botSay(
      roomId,
      `⚔️ Game Arena is now LIVE (24/7 continuous rounds)! Tap Red, Blue, or a hand category (${RB_BET_MS / 1000}s)!`,
      { botName: 'Game Arena Bot', gameTag: 'activity' }
    );
  }
  emitRoomGame(roomId, buildRoyalePayload(g));
  g.timer = setTimeout(() => resolveRoyale(g, g.roundToken), RB_BET_MS);
  return true;
}

function parseBetAmount(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/,/g, '');
  if (!s) return 0;
  const m = s.match(/^(\d+(?:\.\d+)?)([km])?$/);
  if (!m) return 0;
  const mult = m[2] === 'm' ? 1_000_000 : m[2] === 'k' ? 1_000 : 1;
  const val = Math.floor(Number(m[1]) * mult);
  return Number.isFinite(val) && val >= 1 ? val : 0;
}

const RB_MIN_BET = 500;
const RB_MAX_BET = 500_000;

const RB_BET_BATCH_MS = 2000;

/** Post one combined "bids so far" line for everyone who bet since the last post. */
function flushBetTable(g) {
  clearTimeout(g.betFlushTimer);
  g.betFlushTimer = null;
  const ids = g.pendingBetUsers ? [...g.pendingBetUsers] : [];
  g.pendingBetUsers = new Set();
  if (!ids.length || suiteGames.get(g.roomId) !== g) return;
  const lines = [];
  for (const uid of ids) {
    const userBets = g.bets.filter((x) => x.userId === uid);
    if (!userBets.length) continue;
    const byOpt = new Map();
    for (const ub of userBets) byOpt.set(ub.opt, (byOpt.get(ub.opt) || 0) + ub.amt);
    const parts = [...byOpt.entries()].map(([o, v]) => `${RB_OPT_LABEL[o] || o} ${v.toLocaleString()}`).join(', ');
    lines.push(`${userBets[0].name} → ${parts}`);
  }
  if (!lines.length) return;
  const shown = lines.slice(0, 6);
  const more = lines.length > shown.length ? ` · +${lines.length - shown.length} more` : '';
  botSay(g.roomId, `New bids: ${shown.join(' · ')}${more}`, { botName: 'Game Arena Bot', gameTag: 'bet_table' });
}

function betRoyale(g, user, optRaw, amtRaw) {
  if (g.state !== 'betting') {
    botWhisper(g.roomId, user.id, `⏳ Betting is closed while cards are being revealed — wait for the next round!`);
    return;
  }
  const opt = String(optRaw || '').toLowerCase();
  const amt = parseBetAmount(amtRaw);
  if (amt < RB_MIN_BET) {
    botWhisper(g.roomId, user.id, `❌ Minimum bet is ${RB_MIN_BET.toLocaleString()} coins.`);
    return;
  }
  if (!RB_ODDS[opt] || amt > RB_MAX_BET) {
    botWhisper(g.roomId, user.id, `❌ Max bidding limit is ${RB_MAX_BET.toLocaleString()} coins.`);
    return;
  }
  const userRoundTotal = g.bets.filter((b) => b.userId === user.id).reduce((s, b) => s + b.amt, 0);
  if (userRoundTotal + amt > RB_MAX_BET) {
    const left = Math.max(0, RB_MAX_BET - userRoundTotal);
    botWhisper(g.roomId, user.id, `❌ Bidding limit is ${RB_MAX_BET.toLocaleString()} coins per round (${left.toLocaleString()} left this round).`);
    return;
  }
  const bal = getCredit(user.id);
  if (bal < amt) {
    botWhisper(g.roomId, user.id, `❌ Not enough credits (${bal.toLocaleString()} available, need ${amt.toLocaleString()}).`);
    return;
  }
  let avatar = {};
  try { avatar = JSON.parse(user.avatar || '{}'); } catch {}
  addCredit(user.id, -amt, `royalebattle bet ${opt}`);
  const bName = String(user.username || '').toLowerCase();
  g.bets.push({ userId: user.id, name: bName, avatar, opt, amt });

  // Bids are announced as one combined line every 2 seconds instead of one chat line per bid.
  if (!g.pendingBetUsers) g.pendingBetUsers = new Set();
  g.pendingBetUsers.add(user.id);
  if (!g.betFlushTimer) g.betFlushTimer = setTimeout(() => flushBetTable(g), RB_BET_BATCH_MS);
  emitRoomGame(g.roomId, buildRoyalePayload(g));
}

function resolveRoyale(g, expectedToken) {
  if (suiteGames.get(g.roomId) !== g) return;
  if (expectedToken != null && g.roundToken !== expectedToken) return;
  clearTimeout(g.timer);
  clearTimeout(g.revealMsgTimer);
  flushBetTable(g);
  g.roundToken = (g.roundToken || 0) + 1;
  const tok = g.roundToken;
  g.state = 'reveal';
  g.endsAt = Date.now() + RB_REVEAL_MS;

  // Apply manual Admin Panel Game Arena override, else apply configured Admin win rate when humans bet
  const ctrl = getRoyaleControl();
  if (ctrl.side !== 'auto' || ctrl.hand !== 'auto') {
    const controlled = dealRoyaleHands(ctrl);
    g.redCards = controlled.redCards;
    g.blueCards = controlled.blueCards;
    if (ctrl.mode === 'once') {
      setRoyaleControl({ side: 'auto', hand: 'auto', mode: 'once', updatedBy: 'auto-reset' });
    }
  } else {
    const humanRed = g.bets.filter((b) => b.userId > 0 && b.opt === 'red').reduce((s, b) => s + b.amt, 0);
    const humanBlue = g.bets.filter((b) => b.userId > 0 && b.opt === 'blue').reduce((s, b) => s + b.amt, 0);
    if (humanRed !== humanBlue) {
      const favor = rollHumanFavor('royalebattle');
      if (favor !== null) {
        const majorSide = humanRed > humanBlue ? 'red' : 'blue';
        const chosenSide = favor ? majorSide : (majorSide === 'red' ? 'blue' : 'red');
        const controlled = dealRoyaleHands({ side: chosenSide, hand: 'auto' });
        g.redCards = controlled.redCards;
        g.blueCards = controlled.blueCards;
      }
    }
  }

  const er = evalTeenPatti(g.redCards);
  const eb = evalTeenPatti(g.blueCards);
  const winSide = (er.cat > eb.cat || (er.cat === eb.cat && er.tie >= eb.tie)) ? 'red' : 'blue';
  const winEval = winSide === 'red' ? er : eb;

  // Defer appending the winning bead to Last Rounds until the 3D card flip finishes (no spoiler!)
  g.pendingHistEntry = { side: winSide, handCode: winEval.code };

  if (winEval.key === 'doublerun' || winEval.key === 'tirel') {
    // After the cards have turned over, so the celebration does not give the result away.
    const lucky = [...new Set(g.bets.filter((b) => b.opt === winEval.key).map((b) => b.name))].slice(0, 4);
    setTimeout(() => emitRoomFx(g.roomId, 'jackpot', {
      title: `${winEval.name.toUpperCase()}!`,
      subtitle: lucky.length ? `🏆 ${lucky.join(', ')} won ${RB_ODDS[winEval.key]}×` : `${winSide.toUpperCase()} wins with ${winEval.name}`,
    }), 4800).unref?.();
  }

  const winnersMap = new Map();
  const losersSet = new Set();
  for (const b of g.bets) {
    const hit = b.opt === winSide || b.opt === winEval.key;
    if (hit) {
      const pay = Math.floor(b.amt * RB_ODDS[b.opt]);
      let entry = winnersMap.get(b.userId);
      if (!entry) {
        entry = { userId: b.userId, name: b.name, payout: 0, opts: new Set(), breakdown: new Map() };
        winnersMap.set(b.userId, entry);
      }
      entry.payout += pay;
      entry.opts.add(b.opt);
      const bkKey = `${b.opt}:${b.amt}`;
      const prev = entry.breakdown.get(bkKey) || { opt: b.opt, amt: b.amt, count: 0 };
      prev.count += 1;
      entry.breakdown.set(bkKey, prev);
    } else {
      losersSet.add(b.userId);
    }
  }

  const winners = [...winnersMap.values()]
    .sort((a, b) => b.payout - a.payout)
    .map((w) => {
      const optList = [...w.opts].map((o) => RB_OPT_LABEL[o] || o.toUpperCase()).join('+');
      const parts = [...w.breakdown.values()].map((bk) => {
        const label = RB_OPT_LABEL[bk.opt] || bk.opt;
        return bk.count > 1
          ? `${bk.count} x ${bk.amt.toLocaleString()} on ${label}`
          : `${bk.amt.toLocaleString()} on ${label}`;
      });
      addCredit(w.userId, w.payout, `royalebattle win (${optList})`);
      recordGameStat(w.userId, 'royalebattle', true, w.payout);
      addRoomPoints(g.roomId, w.userId, true);
      awardXp(w.userId, 10, 'royalebattle win');
      return { userId: w.userId, name: w.name, payout: w.payout, opt: optList, breakdownText: parts.join(', ') };
    });

  for (const uid of losersSet) {
    if (!winnersMap.has(uid)) {
      recordGameStat(uid, 'royalebattle', false, 0);
      addRoomPoints(g.roomId, uid, false);
    }
  }

  const redDesc = RB_HAND_DESC[er.key] || er.name;
  const blueDesc = RB_HAND_DESC[eb.key] || eb.name;
  const winDesc = RB_HAND_DESC[winEval.key] || winEval.name;
  const winLabel = winSide === 'red' ? '🔴 Red' : '🔵 Blue';

  g.reveal = {
    redCards: g.redCards,
    blueCards: g.blueCards,
    redHand: redDesc,
    blueHand: blueDesc,
    winSide,
    winHandKey: winEval.key,
    winHandName: winDesc,
    winners,
    noWinners: winners.length === 0,
    resultNote: winners.length === 0 ? 'No one wins' : '',
  };

  let resultMsg = null;
  if (roomCount(g.roomId) > 0 || winners.length > 0) {
    const redCardsStr = g.redCards.map((c) => c.label).join(' ');
    const blueCardsStr = g.blueCards.map((c) => c.label).join(' ');
    const payoutLines = winners.length
      ? '\n\n' + winners.map((w) => `- ${w.name} won *${w.payout.toLocaleString()} credits* (${w.breakdownText})`).join('\n')
      : '\n\nNo one wins.';
    resultMsg =
      `🔴 Red: ${redCardsStr}  — ${redDesc}\n` +
      `🔵 Blue: ${blueCardsStr}  — ${blueDesc}\n\n` +
      `*${winLabel} wins with ${winDesc}!*\n` +
      `Hand-category result: ${winDesc} (only the winning side's category pays).` +
      payoutLines;
  }

  // Emit reveal cards immediately WITHOUT adding the new dot to Last Rounds yet!
  emitRoomGame(g.roomId, buildRoyalePayload(g));

  // Append the winning dot, update tallies, and post chat result ONLY once the slow 3D card flip finishes!
  g.revealMsgTimer = setTimeout(() => {
    if (suiteGames.get(g.roomId) !== g || g.roundToken !== tok) return;
    if (g.pendingHistEntry) {
      const hist = royaleHistory.get(g.roomId) || [];
      hist.push(g.pendingHistEntry);
      if (hist.length > 24) hist.shift();
      royaleHistory.set(g.roomId, hist);
      g.pendingHistEntry = null;
    }
    emitRoomGame(g.roomId, buildRoyalePayload(g));
    if (resultMsg) {
      botSay(g.roomId, resultMsg, { botName: 'Game Arena Bot', gameTag: 'result' });
    }
  }, RB_FLIP_TOTAL_MS);

  // Continuous 24/7 Royale Battle: NEVER stops even with 0 players or 0 bets!
  g.timer = setTimeout(() => nextRoyaleRound(g, tok), RB_REVEAL_MS);
}

// ============================================================================
// 2. TEEN PATTI (Interactive 3-Card Poker with Private Visual Cards & Buttons)
// ============================================================================
function buildTpPayload(g) {
  const active = g.players.filter((p) => !p.packed);
  const turnPlayer = g.state === 'playing' && active.length ? active[g.turn % active.length] : null;
  const now = Date.now();
  return {
    type: 'teenpatti',
    label: 'Teen Patti',
    icon: '👑',
    state: g.state,
    boot: g.boot,
    stake: g.stake,
    pot: g.pot,
    endsAt: g.endsAt,
    serverNow: now,
    remainingMs: Math.max(0, (g.endsAt || now) - now),
    turnUserId: turnPlayer?.id || null,
    turnName: turnPlayer?.name || '',
    activeCount: active.length,
    callAmt: g.stake,
    raiseAmt: Math.min(RB_MAX_BET, g.stake * 2),
    players: g.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar || {}, packed: p.packed, seen: p.seen, put: p.put || 0 })),
    result: g.result || null,
  };
}

function startTeenPatti(roomId, user, betArg, onClear, { auto = false, quiet = false } = {}) {
  const def = Number(getSetting('lowcard_default_bet', 20));
  const boot = Number.isFinite(betArg) && betArg > 0 ? Math.floor(betArg) : def;
  if (!auto && getCredit(user.id) < boot) { botWhisper(roomId, user.id, `❌ You need ${boot} 💳 to start Teen Patti.`); return false; }

  const g = {
    type: 'teenpatti', label: 'Teen Patti', icon: '👑', roomId,
    state: 'joining', boot, stake: boot, pot: 0, endsAt: Date.now() + 25000,
    starterId: auto ? 0 : user.id, players: [], turn: 0, timer: null, onClear,
  };
  suiteGames.set(roomId, g);
  if (!auto) joinTeenPatti(g, user);
  if (!quiet) botSay(roomId, `👑 *Teen Patti* ${auto ? 'is open' : 'started by ' + user.username}! Boot: ${boot} 💳. Click *Join* in the game panel (25s)!`);
  emitRoomGame(roomId, buildTpPayload(g));
  g.timer = setTimeout(() => dealTeenPatti(g), 25000);
  return true;
}

function joinTeenPatti(g, user) {
  if (g.players.some((p) => p.id === user.id)) { botWhisper(g.roomId, user.id, `✅ You've already joined.`); return; }
  if (g.state !== 'joining') { botWhisper(g.roomId, user.id, `⏳ Joining is closed for this hand.`); return; }
  if (g.players.length >= 8) { botWhisper(g.roomId, user.id, `⚠️ The table is full.`); return; }
  if (getCredit(user.id) < g.boot) { botWhisper(g.roomId, user.id, `❌ You need ${g.boot} 💳 to join Teen Patti.`); return; }
  addCredit(user.id, -g.boot, 'teenpatti boot');
  g.pot += g.boot;
  let avatar = {};
  try { avatar = typeof user.avatar === 'string' ? JSON.parse(user.avatar || '{}') : (user.avatar || {}); } catch {}
  g.players.push({ id: user.id, name: user.username, avatar, put: g.boot, cards: [], packed: false, seen: false });
  if (g.players.length > 1) botSay(g.roomId, `✅ ${user.username} joined Teen Patti! Pot: ${g.pot} 💳.`);
  emitRoomGame(g.roomId, buildTpPayload(g));
}

function dealTeenPatti(g) {
  clearTimeout(g.timer);
  if (g.players.length < 2) {
    for (const p of g.players) addCredit(p.id, g.boot, 'teenpatti refund');
    if (isAutoRunFn?.(g.roomId)) markIdleFn?.(g.roomId); else botSay(g.roomId, `😴 Not enough players for Teen Patti. Boot refunded.`);
    return clearSuite(g.roomId, g.onClear);
  }
  g.state = 'playing';
  for (const p of g.players) {
    p.cards = [drawCard(), drawCard(), drawCard()];
    io?.to(`user:${p.id}`).emit('room:game:hand', { roomId: g.roomId, cards: p.cards, seen: false });
  }
  botSay(g.roomId, `👑 Cards dealt to ${g.players.length} players! Pot: *${g.pot} 💳*.`);
  nextTpTurn(g);
}

function nextTpTurn(g) {
  clearTimeout(g.timer);
  const active = g.players.filter((p) => !p.packed);
  if (active.length <= 1) return finishTeenPatti(g);
  const p = active[g.turn % active.length];
  g.endsAt = Date.now() + 20000;
  botSay(g.roomId, `👑 *${p.name}*'s turn (stake: ${g.stake} 💳, pot: ${g.pot} 💳)`);
  emitRoomGame(g.roomId, buildTpPayload(g));
  g.timer = setTimeout(() => {
    p.packed = true;
    botSay(g.roomId, `⏱ ${p.name} packed (timeout).`);
    nextTpTurn(g);
  }, 20000);
}

function actionTeenPatti(g, user, cmd) {
  if (g.state !== 'playing') return;
  if (cmd === '!see') {
    const me = g.players.find((x) => x.id === user.id && !x.packed);
    if (!me) return;
    me.seen = true;
    io?.to(`user:${me.id}`).emit('room:game:hand', { roomId: g.roomId, cards: me.cards, seen: true });
    botSay(g.roomId, `👁️ ${me.name} saw their cards.`);
    emitRoomGame(g.roomId, buildTpPayload(g));
    return;
  }

  const active = g.players.filter((p) => !p.packed);
  const p = active[g.turn % active.length];
  if (!p || p.id !== user.id) return;

  if (cmd === '!pack' || cmd === '!fold') {
    p.packed = true;
    botSay(g.roomId, `🏳️ ${p.name} packed.`);
    return nextTpTurn(g);
  }
  if (cmd === '!bet' || cmd === '!raise') {
    const payAmt = cmd === '!raise' ? Math.min(RB_MAX_BET, g.stake * 2) : Math.min(RB_MAX_BET, g.stake);
    if (getCredit(p.id) < payAmt) { botWhisper(g.roomId, p.id, `❌ You need ${payAmt} 💳.`); return; }
    addCredit(p.id, -payAmt, 'teenpatti bet');
    g.stake = payAmt;
    g.pot += payAmt;
    p.put = (p.put || 0) + payAmt;
    botSay(g.roomId, `💰 ${p.name} ${cmd === '!raise' ? 'raised' : 'bet'} *${payAmt} 💳* (pot: ${g.pot} 💳)`);
    g.turn++;
    if (g.pot >= g.boot * 25) return finishTeenPatti(g);
    return nextTpTurn(g);
  }
  if (cmd === '!show') {
    if (active.length !== 2) { botWhisper(g.roomId, p.id, `⚠️ Show is available when 2 players remain.`); return; }
    if (getCredit(p.id) < g.stake) { botWhisper(g.roomId, p.id, `❌ You need ${g.stake} 💳 to show.`); return; }
    addCredit(p.id, -g.stake, 'teenpatti show');
    g.pot += g.stake;
    p.put = (p.put || 0) + g.stake;
    return finishTeenPatti(g);
  }
}

function finishTeenPatti(g) {
  const active = g.players.filter((p) => !p.packed);
  const evaluated = active.map((p) => ({ p, ev: evalTeenPatti(p.cards) }))
    .sort((a, b) => (b.ev.cat - a.ev.cat) || (b.ev.tie - a.ev.tie));
  const favor = rollHumanFavor('teenpatti');
  let winner = evaluated[0].p;
  if (favor === true && winner.id <= 0) {
    const humanEv = evaluated.find((x) => x.p.id > 0);
    if (humanEv) {
      humanEv.p.cards = winner.cards;
      winner = humanEv.p;
    }
  } else if (favor === false && winner.id > 0) {
    const botEv = evaluated.find((x) => x.p.id <= 0);
    if (botEv) {
      botEv.p.cards = winner.cards;
      winner = botEv.p;
    }
  }
  const { take, fee } = takeCommission(g.pot);
  addCredit(winner.id, take, 'teenpatti win');
  awardXp(winner.id, 18, 'Teen Patti win');
  for (const p of g.players) {
    recordGameStat(p.id, 'teenpatti', p.id === winner.id, p.id === winner.id ? take : 0);
    addRoomPoints(g.roomId, p.id, p.id === winner.id);
  }
  const hands = evaluated.map((x) => `${x.p.name}: ${x.p.cards.map((c) => c.label).join(' ')} (${x.ev.name})`).join('\n');
  botSay(g.roomId, `👑 *Teen Patti Showdown*\n${hands}\n🏆 *${winner.name}* wins *${take} 💳*!${fee ? ` (house: ${fee})` : ''}`);
  // Keep the table up for a few seconds with the result before it closes.
  clearTimeout(g.timer);
  g.state = 'finished';
  g.endsAt = Date.now() + 7000;
  g.result = {
    winnerId: winner.id, winnerName: winner.name, take, fee,
    hands: evaluated.map((x) => ({ id: x.p.id, name: x.p.name, handName: x.ev.name, cards: x.p.cards.map((c) => ({ rank: c.rank, suit: c.suit, label: c.label, isRed: c.isRed })) })),
  };
  emitRoomGame(g.roomId, buildTpPayload(g));
  g.timer = setTimeout(() => clearSuite(g.roomId, g.onClear), 7000);
}


// ============================================================================
// FLAPPY RUN — pick a bet, then every player flies the SAME pipe course at the
// same moment; the highest score takes the pot. The course is generated from a
// seed on every device (see FLAPPY in public/js/flappy-game.js and the Dart copy),
// clients report their score as they go, and the server caps what is believable.
// ============================================================================
const FLAPPY_MIN_BET = 100;
const FLAPPY_MAX_BET = 100_000;
const FLAPPY_BET_MS = 25000;
const FLAPPY_COUNTDOWN_MS = 4000;
const FLAPPY_HARD_CAP_MS = 120000;
const FLAPPY_SILENCE_MS = 9000;
const FLAPPY_RESULT_MS = 9000;
// Pipe k reaches the bird at (FIRST_MS + k * INTERVAL_MS) after the run starts.
const FLAPPY_FIRST_MS = 2400;
const FLAPPY_INTERVAL_MS = 1400;

const flappyMaxScore = (elapsedMs) => (elapsedMs + 1500 < FLAPPY_FIRST_MS ? 0 : Math.floor((elapsedMs + 1500 - FLAPPY_FIRST_MS) / FLAPPY_INTERVAL_MS) + 1);

function flappyRanking(g) {
  // Highest score wins; on a tie, whoever reached it first.
  return [...g.players].sort((a, b) => (b.score - a.score) || ((a.scoreAt || 1e15) - (b.scoreAt || 1e15)));
}

function buildFlappyPayload(g) {
  const now = Date.now();
  const startsInMs = g.startAt ? g.startAt - now : null;
  const ranked = flappyRanking(g);
  return {
    type: 'flappyrun', label: 'Flappy Run', icon: '🐤', roomId: g.roomId,
    state: g.state, round: g.round || 1,
    pot: g.pot, bet: g.bet, minBet: FLAPPY_MIN_BET, maxBet: FLAPPY_MAX_BET,
    endsAt: g.endsAt, serverNow: now, remainingMs: Math.max(0, (g.endsAt || now) - now),
    phaseDurationMs: g.phaseMs || FLAPPY_BET_MS,
    seed: g.seed, startsInMs, elapsedMs: g.startAt ? Math.max(0, now - g.startAt) : 0,
    players: ranked.map((p, i) => ({ id: p.id, name: p.name, bet: p.bet, score: p.score, dead: !!p.dead, rank: i + 1 })),
    result: g.result || null,
  };
}

function pushFlappy(g) {
  if (suiteGames.get(g.roomId) !== g) return;
  g.lastPush = Date.now();
  emitRoomGame(g.roomId, buildFlappyPayload(g));
}

// At most one live-score broadcast every 600 ms so a busy table stays light.
function pushFlappySoon(g) {
  if (g.pushTimer || suiteGames.get(g.roomId) !== g) return;
  const wait = Math.max(0, 600 - (Date.now() - (g.lastPush || 0)));
  g.pushTimer = setTimeout(() => { g.pushTimer = null; pushFlappy(g); }, wait);
}

function startFlappyRun(roomId, user, rawAmt, onClear) {
  if (suiteGames.get(roomId)) { botWhisper(roomId, user.id, `⚠️ A game is already running here.`); return false; }
  // The starter sets the bet for everyone: /flappy 500 (500 if left out).
  const bet = rawAmt === undefined || rawAmt === '' ? 500 : parseBetAmount(rawAmt);
  if (!bet) { botWhisper(roomId, user.id, `⚠️ Use /flappy <bet>, e.g. /flappy 500 (min ${FLAPPY_MIN_BET}, max ${FLAPPY_MAX_BET.toLocaleString()}).`); return false; }
  if (bet < FLAPPY_MIN_BET) { botWhisper(roomId, user.id, `⚠️ Minimum bet is ${FLAPPY_MIN_BET} coins.`); return false; }
  if (bet > FLAPPY_MAX_BET) { botWhisper(roomId, user.id, `⚠️ Maximum bet is ${FLAPPY_MAX_BET.toLocaleString()} coins.`); return false; }
  if (getCredit(user.id) < bet) { botWhisper(roomId, user.id, `❌ You need ${bet.toLocaleString()} migCredit to start a ${bet.toLocaleString()} run.`); return false; }
  const g = {
    type: 'flappyrun', label: 'Flappy Run', icon: '🐤', roomId, round: 1, bet,
    state: 'betting', pot: 0, bets: [], players: [], starterId: user.id, onClear,
    phaseMs: FLAPPY_BET_MS, endsAt: Date.now() + FLAPPY_BET_MS, seed: 0, startAt: 0, timer: null,
  };
  suiteGames.set(roomId, g);
  botSay(roomId, `🐤 *Flappy Run* is open, started by ${user.username}! Everyone plays for *${bet.toLocaleString()}* — tap Join or type !j (${FLAPPY_BET_MS / 1000}s). Highest score takes the pot!`, { gameTag: 'activity' });
  joinFlappy(g, user); // the starter is in with the same bet
  g.timer = setTimeout(() => beginFlappyRun(g), FLAPPY_BET_MS);
  return true;
}

function joinFlappy(g, user) {
  if (g.players.some((p) => p.id === user.id)) { botWhisper(g.roomId, user.id, `✅ You've already joined with ${g.bet.toLocaleString()}.`); return; }
  if (g.state !== 'betting') { botWhisper(g.roomId, user.id, `⏳ This run has already started — join the next one.`); return; }
  const amt = g.bet;
  if (getCredit(user.id) < amt) { botWhisper(g.roomId, user.id, `❌ You need ${amt.toLocaleString()} migCredit to join this run.`); return; }
  addCredit(user.id, -amt, 'flappy bet');
  g.pot += amt;
  g.bets.push({ userId: user.id, amt, name: user.username });
  g.players.push({ id: user.id, name: user.username, bet: amt, score: 0, dead: false, scoreAt: 0, lastReport: 0 });
  botSay(g.roomId, `🐤 ${user.username} is in — pot ${g.pot.toLocaleString()}`, { gameTag: 'activity' });
  pushFlappy(g);
}

function beginFlappyRun(g) {
  if (suiteGames.get(g.roomId) !== g || g.state !== 'betting') return;
  clearTimeout(g.timer);
  if (g.players.length < 2) {
    for (const b of g.bets) addCredit(b.userId, b.amt, 'flappy refund');
    botSay(g.roomId, `😴 Flappy Run needs at least 2 players. Bets refunded.`);
    return clearSuite(g.roomId, g.onClear);
  }
  g.state = 'playing';
  g.seed = 1 + Math.floor(Math.random() * 2_000_000_000);
  g.startAt = Date.now() + FLAPPY_COUNTDOWN_MS;
  g.phaseMs = FLAPPY_COUNTDOWN_MS + FLAPPY_HARD_CAP_MS;
  g.endsAt = g.startAt + FLAPPY_HARD_CAP_MS;
  botSay(g.roomId, `🐤 *Flappy Run* — ${g.players.length} flyers, pot *${g.pot.toLocaleString()}*! Take off in ${FLAPPY_COUNTDOWN_MS / 1000}s — tap to flap!`, { gameTag: 'activity' });
  pushFlappy(g);
  g.timer = setTimeout(() => finishFlappy(g), FLAPPY_COUNTDOWN_MS + FLAPPY_HARD_CAP_MS);
  g.watchdog = setInterval(() => {
    if (suiteGames.get(g.roomId) !== g) return clearInterval(g.watchdog);
    const now = Date.now();
    let changed = false;
    for (const p of g.players) {
      // A flyer who stops reporting (closed the app, lost signal) is out.
      if (!p.dead && now - Math.max(p.lastReport || 0, g.startAt) > FLAPPY_SILENCE_MS) { p.dead = true; changed = true; }
    }
    if (changed) {
      if (flappyEnded(g)) return;
      pushFlappy(g);
    }
  }, 2000);
}

/** A flyer's live report from the game screen: current score and whether they crashed. */
export function flappyReport(roomId, user, { score, dead } = {}) {
  const g = suiteGames.get(roomId);
  if (!g || g.type !== 'flappyrun' || g.state !== 'playing') return;
  const p = g.players.find((x) => x.id === user.id);
  if (!p || p.dead) return;
  const now = Date.now();
  const elapsed = now - g.startAt;
  if (elapsed < 0) return;
  const cap = flappyMaxScore(elapsed);
  const next = Math.max(p.score, Math.min(cap, Math.max(0, Math.floor(Number(score) || 0))));
  if (next > p.score) { p.score = next; p.scoreAt = now; }
  p.lastReport = now;
  if (dead) p.dead = true;
  if (flappyEnded(g)) return;
  pushFlappySoon(g);
}

/** The race is over once nobody is flying, or when the one flyer left has already out-scored everyone
 *  (their lead can only grow). A survivor who is behind keeps flying to try to catch up. */
function flappyEnded(g) {
  const alive = g.players.filter((p) => !p.dead);
  if (alive.length === 0) { finishFlappy(g); return true; }
  if (alive.length === 1 && g.players.length > 1) {
    const me = alive[0];
    const bestOther = Math.max(...g.players.filter((p) => p !== me).map((p) => p.score));
    if (me.score > bestOther) { finishFlappy(g); return true; }
  }
  return false;
}

function finishFlappy(g) {
  if (suiteGames.get(g.roomId) !== g || g.state === 'result') return;
  clearTimeout(g.timer);
  clearInterval(g.watchdog);
  clearTimeout(g.pushTimer);
  const ranked = flappyRanking(g);
  const top = ranked[0];
  const { take, fee } = takeCommission(g.pot);
  addCredit(top.id, take, 'flappy win');
  awardXp(top.id, 15, 'Flappy Run win');
  for (const p of g.players) {
    recordGameStat(p.id, 'flappyrun', p.id === top.id, p.id === top.id ? take : 0);
    addRoomPoints(g.roomId, p.id, p.id === top.id);
  }
  g.state = 'result';
  g.result = { winnerId: top.id, winnerName: top.name, score: top.score, won: take };
  g.phaseMs = FLAPPY_RESULT_MS;
  g.endsAt = Date.now() + FLAPPY_RESULT_MS;
  const board = ranked.slice(0, 5).map((p, i) => `${i + 1}. ${p.name} — ${p.score}`).join(' · ');
  botSay(g.roomId, `🐤 *Flappy Run result* — ${board}\n🏆 *${top.name}* wins *${take.toLocaleString()}* with a score of ${top.score}!${fee ? ` (house: ${fee.toLocaleString()})` : ''}`, { gameTag: 'result' });
  pushFlappy(g);
  g.timer = setTimeout(() => clearSuite(g.roomId, g.onClear), FLAPPY_RESULT_MS);
}

// --- Public entrypoints -----------------------------------------------------
function isBaccaratRoom(roomId) {
  return db.prepare('SELECT slug FROM rooms WHERE id = ?').get(roomId)?.slug === 'baccarat';
}

/** Speed Baccarat is solo, so the room only needs the table open — nothing is shared or timed. */
function startBaccarat(roomId, user, onClear) {
  const existing = suiteGames.get(roomId);
  if (existing?.type === 'baccarat') {
    if (user?.id) io?.to(`user:${user.id}`).emit('room:game', { roomId, game: buildBaccaratPayload(existing) });
    return true;
  }
  const official = isBaccaratRoom(roomId);
  const g = { type: 'baccarat', label: 'Baccarat', icon: '🎴', roomId, state: 'betting', continuous: official, starterId: user?.id || 0, onClear };
  suiteGames.set(roomId, g);
  if (!official && roomCount(roomId) > 0) {
    botSay(roomId, `🎴 *Speed Baccarat* table is open${user?.username ? `, started by ${user.username}` : ''}! Everyone plays their own hands — tap Player, Banker or a side bet, then Deal.`, { botName: 'Baccarat Bot', gameTag: 'activity' });
  }
  emitRoomGame(roomId, buildBaccaratPayload(g));
  return true;
}

export function ensureBaccaratRunning(onStart) {
  const room = db.prepare("SELECT id FROM rooms WHERE slug = 'baccarat'").get();
  if (!room) return false;
  if (suiteGames.get(room.id)?.type === 'baccarat') return true;
  const ok = startBaccarat(room.id, null, () => {});
  if (ok) onStart?.(room.id);
  return ok;
}

export function isBaccaratTable(roomId) { return suiteGames.get(roomId)?.type === 'baccarat'; }

export function startSuiteGame({ roomId, user, cmd, args, onClear, auto = false, quiet = false }) {
  const bet = Number(args[0]);
  if (cmd === '/baccarat') return startBaccarat(roomId, user, onClear);
  if (cmd === '/royalebattle' || cmd === '/gamearena') return startRoyaleBattle(roomId, user, onClear);
  if (cmd === '/teenpatti') return startTeenPatti(roomId, user, bet, onClear, { auto, quiet });
  if (cmd === '/flappy' || cmd === '/flappyrun') return startFlappyRun(roomId, user, args[0], onClear);
  return false;
}

export function handleSuiteAction({ roomId, user, cmd, args }) {
  const g = suiteGames.get(roomId);
  if (!g) return false;
  if (cmd === '!j' || cmd === '!join') {
    if (g.type === 'teenpatti') { joinTeenPatti(g, user); return true; }
    if (g.type === 'flappyrun') { joinFlappy(g, user); return true; }
    return false;
  }
  if (g.type === 'flappyrun' && ['!fbet', '!fjoin', '!j', '!join', '!bet'].includes(cmd)) {
    joinFlappy(g, user);
    return true;
  }
  if ((cmd === '!bet' || cmd === '!bt') && g.type === 'royalebattle') {
    betRoyale(g, user, args[0], args[1]);
    return true;
  }
  if (['!see', '!bet', '!raise', '!pack', '!fold', '!show'].includes(cmd) && g.type === 'teenpatti') {
    actionTeenPatti(g, user, cmd);
    return true;
  }
  return false;
}

export function ensureRoyaleBattleRunning(onStart) {
  const rbRoom = db.prepare("SELECT id FROM rooms WHERE slug = 'royale-battle'").get();
  if (!rbRoom) return false;
  if (suiteGames.get(rbRoom.id)?.type === 'royalebattle') return true;
  const botUser = db.prepare('SELECT * FROM users WHERE is_bot = 1 ORDER BY id LIMIT 1').get() || { id: 0, username: 'Game Arena Bot' };
  const ok = startRoyaleBattle(rbRoom.id, botUser, () => {});
  if (ok) onStart?.(rbRoom.id);
  return ok;
}

export function stopSuiteGame(roomId, user, force = false) {
  const g = suiteGames.get(roomId);
  if (!g) return false;
  if (g.type === 'royalebattle' && !force) {
    botWhisper(roomId, user.id, `⚔️ Game Arena runs continuously 24/7 from the server and cannot be stopped.`);
    return true;
  }
  if (g.type === 'baccarat' && g.continuous && !force) {
    botWhisper(roomId, user.id, `🎴 The Baccarat table in the official room is always open and cannot be stopped.`);
    return true;
  }
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!force && g.starterId !== user.id && !isStaff(user) && room?.owner_id !== user.id) {
    botWhisper(roomId, user.id, `⚠️ Only the starter or a moderator can stop ${g.label}.`);
    return true;
  }
  if (g.state === 'joining' && Array.isArray(g.players)) {
    for (const p of g.players) addCredit(p.id, g.boot || 0, `${g.type} refund`);
  } else if ((g.state === 'betting' || (g.type === 'flappyrun' && g.state === 'playing')) && Array.isArray(g.bets)) {
    for (const b of g.bets) addCredit(b.userId, b.amt, `${g.type} refund`);
  }
  botSay(roomId, `🛑 *${g.label}* stopped.`);
  clearSuite(roomId, g.onClear);
  return true;
}
