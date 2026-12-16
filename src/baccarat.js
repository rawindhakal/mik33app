// Speed Baccarat — a solo, instant-deal game that runs inside the official Baccarat room (or any room
// where someone types /baccarat). There is no shared round or countdown: every player deals their own
// hands at their own pace from their own 8-deck shoe, so one fast player never blocks another.
//
// Flow of one hand (all in one synchronous server step, so it cannot be double-spent):
//   1. validate the bets and take the total stake from the player's credit
//   2. deal Player + Banker, apply the third-card rules
//   3. work out every bet, credit the winnings
//   4. append the hand to the player's roadmap (bead plate) and send the full result back
import crypto from 'node:crypto';
import { db } from './db.js';
import { addCredit, getCredit } from './leveling.js';
import { botSay } from './bot.js';
import { addRoomPoints } from './tournament.js';

export const BAC_MIN_BET = 100;
export const BAC_MAX_TOTAL = 500_000;
export const BAC_CHIPS = [100, 500, 1000, 5000, 10000, 50000];
const HISTORY_MAX = 72;                 // 12 columns × 6 rows of the bead plate
const SHOE_DECKS = 8;
const RESHUFFLE_AT = 104;               // cut card: about 25% of the shoe left
const MIN_GAP_MS = 700;                 // a deal takes ~3 s on screen; this only stops scripted spamming
const ROOM_MSG_GAP_MS = 5000;           // room-wide limit on win announcements

/** Total return per 1 staked (stake included), so profit is (factor - 1). */
export const BAC_PAYOUT = {
  player: 2,        // 1 : 1
  banker: 1.95,     // 0.95 : 1 (5% commission)
  tie: 9,           // 8 : 1
  ppair: 12,        // 11 : 1
  bpair: 12,        // 11 : 1
  perfect: 26,      // 25 : 1
  big: 1.54,        // 0.54 : 1  (5 or 6 cards in total)
  small: 2.5,       // 1.5 : 1   (4 cards in total)
};
export const BAC_BET_KEYS = Object.keys(BAC_PAYOUT);

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
const cardValue = (c) => (c.rank === 'A' ? 1 : ['10', 'J', 'Q', 'K'].includes(c.rank) ? 0 : Number(c.rank));
const total = (cards) => cards.reduce((s, c) => s + cardValue(c), 0) % 10;
const shape = (c) => ({ rank: c.rank, suit: c.suit, label: `${c.rank}${c.suit}`, isRed: c.suit === '♥' || c.suit === '♦' });

function newShoe() {
  const cards = [];
  for (let d = 0; d < SHOE_DECKS; d++) for (const suit of SUITS) for (const rank of RANKS) cards.push({ rank, suit });
  for (let i = cards.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

/** Standard punto banco third-card rules. */
export function playHand(shoe) {
  const player = [shoe.pop(), shoe.pop()];
  const banker = [shoe.pop(), shoe.pop()];
  const pt0 = total(player);
  const bt0 = total(banker);
  const natural = pt0 >= 8 || bt0 >= 8;
  let playerThird = null;
  if (!natural) {
    if (pt0 <= 5) { playerThird = shoe.pop(); player.push(playerThird); }
    const bt = bt0;
    let bankerDraws;
    if (playerThird === null) bankerDraws = bt <= 5;
    else {
      const p3 = cardValue(playerThird);
      if (bt <= 2) bankerDraws = true;
      else if (bt === 3) bankerDraws = p3 !== 8;
      else if (bt === 4) bankerDraws = p3 >= 2 && p3 <= 7;
      else if (bt === 5) bankerDraws = p3 >= 4 && p3 <= 7;
      else if (bt === 6) bankerDraws = p3 === 6 || p3 === 7;
      else bankerDraws = false;
    }
    if (bankerDraws) banker.push(shoe.pop());
  }
  const pt = total(player);
  const bt = total(banker);
  const outcome = pt > bt ? 'player' : bt > pt ? 'banker' : 'tie';
  const sameRank = (h) => h[0].rank === h[1].rank;
  const sameCard = (h) => sameRank(h) && h[0].suit === h[1].suit;
  return {
    player, banker, pt, bt, natural, outcome,
    cardCount: player.length + banker.length,
    playerPair: sameRank(player),
    bankerPair: sameRank(banker),
    perfectPair: sameCard(player) || sameCard(banker),
  };
}

/** What each bet returns for a finished hand. `pay` is the money paid back (stake included). */
export function settleBets(bets, hand) {
  const rows = [];
  for (const [key, amt] of Object.entries(bets)) {
    if (!amt) continue;
    let pay = 0;
    let status = 'lose';
    const win = () => { pay = Math.floor(amt * BAC_PAYOUT[key]); status = 'win'; };
    if (key === 'player') { if (hand.outcome === 'player') win(); else if (hand.outcome === 'tie') { pay = amt; status = 'push'; } }
    else if (key === 'banker') { if (hand.outcome === 'banker') win(); else if (hand.outcome === 'tie') { pay = amt; status = 'push'; } }
    else if (key === 'tie') { if (hand.outcome === 'tie') win(); }
    else if (key === 'ppair') { if (hand.playerPair) win(); }
    else if (key === 'bpair') { if (hand.bankerPair) win(); }
    else if (key === 'perfect') { if (hand.perfectPair) win(); }
    else if (key === 'big') { if (hand.cardCount >= 5) win(); }
    else if (key === 'small') { if (hand.cardCount === 4) win(); }
    rows.push({ key, amt, pay, status });
  }
  return rows;
}

// --- Per-player state: their shoe and their roadmap ---------------------------
const players = new Map(); // userId -> { shoe, hist, lastAt, hand }
const lastRoomMsg = new Map(); // roomId -> ms

db.exec(`CREATE TABLE IF NOT EXISTS baccarat_roadmap (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hist    TEXT NOT NULL DEFAULT '[]',
  hands   INTEGER NOT NULL DEFAULT 0
)`);
const readRoad = db.prepare('SELECT hist, hands FROM baccarat_roadmap WHERE user_id = ?');
const writeRoad = db.prepare(
  `INSERT INTO baccarat_roadmap (user_id, hist, hands) VALUES (?, ?, ?)
   ON CONFLICT(user_id) DO UPDATE SET hist = excluded.hist, hands = excluded.hands`
);

function stateOf(userId) {
  let p = players.get(userId);
  if (!p) {
    let hist = [];
    let hands = 0;
    const row = readRoad.get(userId);
    if (row) { try { hist = JSON.parse(row.hist) || []; } catch { hist = []; } hands = row.hands || 0; }
    p = { shoe: newShoe(), hist, hand: hands, lastAt: 0 };
    players.set(userId, p);
  }
  return p;
}

// Players who left a while ago free their shoe from memory (the roadmap stays in the database).
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, p] of players) if (p.lastAt && p.lastAt < cutoff) players.delete(id);
}, 10 * 60 * 1000).unref?.();

export function baccaratConfig() {
  return { minBet: BAC_MIN_BET, maxTotal: BAC_MAX_TOTAL, chips: BAC_CHIPS, payout: BAC_PAYOUT };
}

/** Room-wide game payload (static: the table itself is always open). */
export function buildBaccaratPayload(g) {
  return {
    type: 'baccarat', label: 'Baccarat', icon: '🎴', roomId: g.roomId,
    state: 'betting', round: 1, solo: true, continuous: !!g.continuous,
    ...baccaratConfig(),
  };
}

export function baccaratState(userId) {
  const p = stateOf(userId);
  return { history: p.hist, hand: p.hand, shoeLeft: p.shoe.length, balance: getCredit(userId), ...baccaratConfig() };
}

const sideName = { player: 'Player', banker: 'Banker', tie: 'Tie' };

function announce(roomId, user, hand, rows, net, streak) {
  if (!roomId) return;
  const now = Date.now();
  if (now - (lastRoomMsg.get(roomId) || 0) < ROOM_MSG_GAP_MS) return;
  const hit = (k) => rows.some((r) => r.key === k && r.status === 'win');
  let line = null;
  if (hit('perfect')) line = `✨ *${user.username}* hit a *Perfect Pair* (25:1) at Baccarat!`;
  else if (hit('tie')) line = `🤝 *${user.username}* called the *Tie* (8:1) at Baccarat — won ${rows.find((r) => r.key === 'tie').pay.toLocaleString()}!`;
  else if (net >= 100_000) line = `💰 *${user.username}* just won *${net.toLocaleString()}* on one Baccarat hand!`;
  else if (streak.count >= 5 && streak.count % 5 === 0 && streak.side !== 'tie') line = `🔥 *${user.username}*'s shoe: ${streak.count} ${sideName[streak.side]} wins in a row!`;
  if (!line) return;
  lastRoomMsg.set(roomId, now);
  botSay(roomId, line, { botName: 'Baccarat Bot', gameTag: 'result' });
}

function recordStat(userId, won, credit) {
  db.prepare(
    `INSERT INTO game_stats (user_id, game, games, wins, won) VALUES (?, 'baccarat', 1, ?, ?)
     ON CONFLICT(user_id, game) DO UPDATE SET games = games + 1, wins = wins + excluded.wins, won = won + excluded.won`
  ).run(userId, won ? 1 : 0, Math.max(0, Math.floor(credit)));
}

/** Validate the raw bets object from a client. Returns { bets, stake } or { error }. */
export function cleanBets(raw) {
  if (!raw || typeof raw !== 'object') return { error: 'Place a bet first.' };
  const bets = {};
  let stake = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (!BAC_BET_KEYS.includes(k)) return { error: 'Unknown bet.' };
    const amt = Math.floor(Number(v));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    if (amt < BAC_MIN_BET) return { error: `Minimum bet is ${BAC_MIN_BET.toLocaleString()} coins.` };
    bets[k] = amt;
    stake += amt;
  }
  if (stake <= 0) return { error: 'Place a bet first.' };
  if (bets.player && bets.banker) return { error: 'Choose Player or Banker, not both.' };
  if (bets.big && bets.small) return { error: 'Choose Big or Small, not both.' };
  if (stake > BAC_MAX_TOTAL) return { error: `Maximum total bet per hand is ${BAC_MAX_TOTAL.toLocaleString()} coins.` };
  return { bets, stake };
}

/** One full hand. Returns { error } or { result }. */
export function baccaratDeal({ roomId, user, bets: rawBets }) {
  const { bets, stake, error } = cleanBets(rawBets);
  if (error) return { error };
  const p = stateOf(user.id);
  const now = Date.now();
  if (now - p.lastAt < MIN_GAP_MS) return { error: 'One moment — the last hand is still being dealt.' };
  const bal = getCredit(user.id);
  if (bal < stake) return { error: `Not enough credits (${bal.toLocaleString()} available, need ${stake.toLocaleString()}).` };
  p.lastAt = now;

  addCredit(user.id, -stake, 'baccarat bet');
  let reshuffled = false;
  if (p.shoe.length < RESHUFFLE_AT) { p.shoe = newShoe(); reshuffled = true; }
  const hand = playHand(p.shoe);
  const rows = settleBets(bets, hand);
  const payout = rows.reduce((s, r) => s + r.pay, 0);
  if (payout > 0) addCredit(user.id, payout, 'baccarat win');
  const net = payout - stake;
  const balance = getCredit(user.id);

  p.hand += 1;
  const entry = {
    o: hand.outcome === 'player' ? 'P' : hand.outcome === 'banker' ? 'B' : 'T',
    pp: hand.playerPair ? 1 : 0, bp: hand.bankerPair ? 1 : 0, pf: hand.perfectPair ? 1 : 0,
    pt: hand.pt, bt: hand.bt, n: hand.cardCount,
  };
  p.hist.push(entry);
  if (p.hist.length > HISTORY_MAX) p.hist.splice(0, p.hist.length - HISTORY_MAX);
  writeRoad.run(user.id, JSON.stringify(p.hist), p.hand);

  recordStat(user.id, net > 0, Math.max(0, net));
  if (roomId) addRoomPoints(roomId, user.id, net > 0);

  // Current run of the same non-tie winner (ties do not break a run).
  let count = 0;
  let side = null;
  for (let i = p.hist.length - 1; i >= 0; i--) {
    const o = p.hist[i].o;
    if (o === 'T') continue;
    if (side === null) side = o;
    if (o !== side) break;
    count++;
  }
  const streak = { count, side: side === 'P' ? 'player' : side === 'B' ? 'banker' : 'tie' };
  announce(roomId, user, hand, rows, net, streak);

  return {
    result: {
      hand: p.hand,
      player: { cards: hand.player.map(shape), total: hand.pt },
      banker: { cards: hand.banker.map(shape), total: hand.bt },
      outcome: hand.outcome,
      natural: hand.natural,
      playerPair: hand.playerPair, bankerPair: hand.bankerPair, perfectPair: hand.perfectPair,
      cardCount: hand.cardCount,
      bets, rows, stake, payout, net, balance,
      entry, streak,
      shoeLeft: p.shoe.length, reshuffled,
    },
  };
}
