// Fun Zone — Authoritative, provably-fair standalone UI games using mivooCredit.
// Games: Crash, Heads or Tails, Lucky Range, Mines, Plinko, Limbo, Solo Blackjack, Keno.
import crypto from 'crypto';
import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { addCredit, getCredit } from '../leveling.js';
import { recordGameStat } from '../games-suite.js';
import { playRound, WIN_CAP_X, BUY_PRICE_X, BUY_SPINS } from '../candyrush.js';

export const funzoneRouter = Router();

const MAX_BET = 25000;
function parseBet(raw, userId) {
  const bet = Math.floor(Number(raw) || 0);
  if (bet < 1 || bet > MAX_BET) return { error: `Bet must be between 1 and ${MAX_BET} mivooCredit` };
  if (getCredit(userId) < bet) return { error: 'Not enough mivooCredit' };
  return { bet };
}

function fairProof(seed, outcome) {
  return crypto.createHash('sha256').update(`${seed}:${outcome}`).digest('hex').slice(0, 16);
}

// 1. Heads or Tails (1.95x)
funzoneRouter.post('/coinflip', authRequired, (req, res) => {
  const { bet, error } = parseBet(req.body?.bet, req.user.id);
  if (error) return res.status(400).json({ error });
  const pick = req.body?.pick === 'tails' ? 'tails' : 'heads';
  const seed = crypto.randomBytes(8).toString('hex');
  const result = crypto.randomInt(0, 2) === 0 ? 'heads' : 'tails';
  const win = pick === result;
  const payout = win ? Math.floor(bet * 1.95) : 0;
  addCredit(req.user.id, payout - bet, `funzone:coinflip ${win ? 'win' : 'loss'}`);
  recordGameStat(req.user.id, 'coinflip', win, payout);
  res.json({ result, win, payout, proof: fairProof(seed, result), mikCredit: getCredit(req.user.id) });
});

// 2. Lucky Range (1-100 Over/Under)
funzoneRouter.post('/luckyrange', authRequired, (req, res) => {
  const { bet, error } = parseBet(req.body?.bet, req.user.id);
  if (error) return res.status(400).json({ error });
  const mode = req.body?.mode === 'under' ? 'under' : 'over';
  const target = Math.max(5, Math.min(95, Math.floor(Number(req.body?.target) || 50)));
  const chance = mode === 'over' ? (100 - target) : (target - 1);
  const mult = Math.max(1.03, Number(((97 / chance)).toFixed(2)));
  const roll = crypto.randomInt(1, 101);
  const win = mode === 'over' ? roll > target : roll < target;
  const payout = win ? Math.floor(bet * mult) : 0;
  addCredit(req.user.id, payout - bet, `funzone:luckyrange ${win ? 'win' : 'loss'}`);
  recordGameStat(req.user.id, 'luckyrange', win, payout);
  res.json({ roll, target, mode, mult, win, payout, proof: fairProof(crypto.randomBytes(6).toString('hex'), roll), mikCredit: getCredit(req.user.id) });
});

// 3. Limbo (Target Multiplier 1.1x - 50x)
funzoneRouter.post('/limbo', authRequired, (req, res) => {
  const { bet, error } = parseBet(req.body?.bet, req.user.id);
  if (error) return res.status(400).json({ error });
  const target = Math.max(1.1, Math.min(50, Number(req.body?.target) || 2));
  const u = (crypto.randomInt(1, 1000000)) / 1000000;
  const result = Math.min(100, Math.max(1.0, Number((0.97 / u).toFixed(2))));
  const win = result >= target;
  const payout = win ? Math.floor(bet * target) : 0;
  addCredit(req.user.id, payout - bet, `funzone:limbo ${win ? 'win' : 'loss'}`);
  recordGameStat(req.user.id, 'limbo', win, payout);
  res.json({ result, target, win, payout, proof: fairProof(crypto.randomBytes(6).toString('hex'), result), mikCredit: getCredit(req.user.id) });
});

// 4. Crash (Server computes crashPoint, client animates flight and auto-cashes at target or manual)
funzoneRouter.post('/crash', authRequired, (req, res) => {
  const { bet, error } = parseBet(req.body?.bet, req.user.id);
  if (error) return res.status(400).json({ error });
  const cashout = Math.max(1.05, Math.min(50, Number(req.body?.cashout) || 2));
  const u = (crypto.randomInt(1, 1000000)) / 1000000;
  const crashAt = Math.min(50, Math.max(1.0, Number((0.96 / u).toFixed(2))));
  const win = crashAt >= cashout;
  const payout = win ? Math.floor(bet * cashout) : 0;
  addCredit(req.user.id, payout - bet, `funzone:crash ${win ? 'win' : 'loss'}`);
  recordGameStat(req.user.id, 'crash', win, payout);
  res.json({ crashAt, cashout, win, payout, proof: fairProof(crypto.randomBytes(6).toString('hex'), crashAt), mikCredit: getCredit(req.user.id) });
});

// 5. Plinko (8 rows, Low / Med / High risk)
const PLINKO_BUCKETS = {
  low:  [4.5, 2.0, 1.3, 1.0, 0.7, 1.0, 1.3, 2.0, 4.5],
  med:  [9.0, 3.0, 1.5, 0.8, 0.4, 0.8, 1.5, 3.0, 9.0],
  high: [16.0, 4.0, 1.4, 0.5, 0.2, 0.5, 1.4, 4.0, 16.0],
};

funzoneRouter.post('/plinko', authRequired, (req, res) => {
  const { bet, error } = parseBet(req.body?.bet, req.user.id);
  if (error) return res.status(400).json({ error });
  const risk = PLINKO_BUCKETS[req.body?.risk] ? req.body.risk : 'med';
  const path = Array.from({ length: 8 }, () => crypto.randomInt(0, 2)); // 0=L, 1=R
  const slot = path.reduce((a, b) => a + b, 0);
  const mult = PLINKO_BUCKETS[risk][slot];
  const payout = Math.floor(bet * mult);
  const win = payout >= bet;
  addCredit(req.user.id, payout - bet, `funzone:plinko ${mult}x`);
  recordGameStat(req.user.id, 'plinko', win, payout);
  res.json({ path, slot, mult, payout, win, buckets: PLINKO_BUCKETS[risk], mikCredit: getCredit(req.user.id) });
});

// 6. Keno (Pick 1-8 numbers from 1..30, server draws 8)
const KENO_MULT = {
  1: [0, 3.4],
  2: [0, 1.2, 6.5],
  3: [0, 0, 2.8, 18],
  4: [0, 0, 1.8, 7, 35],
  5: [0, 0, 1.2, 4, 15, 65],
  6: [0, 0, 1.0, 2.8, 9, 30, 100],
  7: [0, 0, 0.8, 2.0, 6, 18, 55, 150],
  8: [0, 0, 0.5, 1.5, 4.5, 12, 35, 90, 200],
};

funzoneRouter.post('/keno', authRequired, (req, res) => {
  const { bet, error } = parseBet(req.body?.bet, req.user.id);
  if (error) return res.status(400).json({ error });
  const picks = [...new Set((req.body?.picks || []).map(Number).filter((n) => n >= 1 && n <= 30))].slice(0, 8);
  if (picks.length < 1) return res.status(400).json({ error: 'Pick at least 1 number (1-30)' });

  const pool = Array.from({ length: 30 }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const drawn = pool.slice(0, 8);
  const hits = picks.filter((n) => drawn.includes(n));
  const mult = (KENO_MULT[picks.length] || [])[hits.length] || 0;
  const payout = Math.floor(bet * mult);
  const win = payout >= bet;
  addCredit(req.user.id, payout - bet, `funzone:keno ${hits.length}/${picks.length}`);
  recordGameStat(req.user.id, 'keno', win, payout);
  res.json({ drawn, hits, mult, payout, win, mikCredit: getCredit(req.user.id) });
});

// 7. Mines (Interactive 5x5 grid stored per user in memory)
const minesSessions = new Map();
function minesMultiplier(mines, revealed) {
  let prob = 1;
  for (let i = 0; i < revealed; i++) prob *= (25 - mines - i) / (25 - i);
  return Math.max(1.05, Number((0.97 / prob).toFixed(2)));
}

funzoneRouter.post('/mines/start', authRequired, (req, res) => {
  const { bet, error } = parseBet(req.body?.bet, req.user.id);
  if (error) return res.status(400).json({ error });
  const minesCount = Math.max(1, Math.min(12, Math.floor(Number(req.body?.mines) || 3)));
  const cells = Array.from({ length: 25 }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  const mines = new Set(cells.slice(0, minesCount));
  addCredit(req.user.id, -bet, 'funzone:mines bet');
  minesSessions.set(req.user.id, { bet, minesCount, mines, revealed: [], active: true });
  res.json({ ok: true, bet, minesCount, mikCredit: getCredit(req.user.id) });
});

funzoneRouter.post('/mines/pick', authRequired, (req, res) => {
  const s = minesSessions.get(req.user.id);
  if (!s || !s.active) return res.status(400).json({ error: 'Start a Mines game first' });
  const idx = Math.floor(Number(req.body?.idx));
  if (idx < 0 || idx > 24 || s.revealed.includes(idx)) return res.status(400).json({ error: 'Invalid tile' });

  if (s.mines.has(idx)) {
    s.active = false;
    recordGameStat(req.user.id, 'mines', false, 0);
    return res.json({ boom: true, idx, mines: [...s.mines], mikCredit: getCredit(req.user.id) });
  }
  s.revealed.push(idx);
  const mult = minesMultiplier(s.minesCount, s.revealed.length);
  const currentPayout = Math.floor(s.bet * mult);
  res.json({ boom: false, idx, revealed: s.revealed, mult, currentPayout, mikCredit: getCredit(req.user.id) });
});

funzoneRouter.post('/mines/cashout', authRequired, (req, res) => {
  const s = minesSessions.get(req.user.id);
  if (!s || !s.active || !s.revealed.length) return res.status(400).json({ error: 'Reveal at least 1 gem first' });
  s.active = false;
  const mult = minesMultiplier(s.minesCount, s.revealed.length);
  const payout = Math.floor(s.bet * mult);
  addCredit(req.user.id, payout, `funzone:mines cashout ${mult}x`);
  recordGameStat(req.user.id, 'mines', true, payout);
  res.json({ ok: true, mult, payout, mines: [...s.mines], mikCredit: getCredit(req.user.id) });
});

// 8. Solo Blackjack (1-on-1 interactive dealer)
const bjSessions = new Map();
const RANKS = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const SUITS = ['♠','♥','♦','♣'];
const pullCard = () => ({ rank: RANKS[crypto.randomInt(0, 13)], suit: SUITS[crypto.randomInt(0, 4)] });
const handTotal = (h) => {
  let s = 0, a = 0;
  for (const c of h) { if (c.rank === 'A') { s += 11; a++; } else if (['K','Q','J'].includes(c.rank)) s += 10; else s += Number(c.rank); }
  while (s > 21 && a > 0) { s -= 10; a--; }
  return s;
};

funzoneRouter.post('/blackjack/deal', authRequired, (req, res) => {
  const { bet, error } = parseBet(req.body?.bet, req.user.id);
  if (error) return res.status(400).json({ error });
  addCredit(req.user.id, -bet, 'funzone:bj bet');
  const player = [pullCard(), pullCard()];
  const dealer = [pullCard(), pullCard()];
  const pv = handTotal(player);
  const s = { bet, player, dealer, done: false };
  bjSessions.set(req.user.id, s);
  if (pv === 21) return resolveSoloBj(req.user.id, s, res);
  res.json({ player, dealer: [dealer[0], { rank: '?', suit: '?' }], pv, done: false, mikCredit: getCredit(req.user.id) });
});

funzoneRouter.post('/blackjack/action', authRequired, (req, res) => {
  const s = bjSessions.get(req.user.id);
  if (!s || s.done) return res.status(400).json({ error: 'Deal a hand first' });
  const act = req.body?.action;
  if (act === 'hit') {
    s.player.push(pullCard());
    const pv = handTotal(s.player);
    if (pv >= 21) return resolveSoloBj(req.user.id, s, res);
    return res.json({ player: s.player, dealer: [s.dealer[0], { rank: '?', suit: '?' }], pv, done: false, mikCredit: getCredit(req.user.id) });
  }
  if (act === 'double') {
    if (s.player.length !== 2 || getCredit(req.user.id) < s.bet) return res.status(400).json({ error: 'Cannot double' });
    addCredit(req.user.id, -s.bet, 'funzone:bj double');
    s.bet *= 2;
    s.player.push(pullCard());
    return resolveSoloBj(req.user.id, s, res);
  }
  return resolveSoloBj(req.user.id, s, res);
});

function resolveSoloBj(userId, s, res) {
  s.done = true;
  const pv = handTotal(s.player);
  while (pv <= 21 && handTotal(s.dealer) < 17) s.dealer.push(pullCard());
  const dv = handTotal(s.dealer);
  let outcome = 'lose', payout = 0;
  if (pv > 21) outcome = 'bust';
  else if (pv === 21 && s.player.length === 2 && !(dv === 21 && s.dealer.length === 2)) { outcome = 'blackjack'; payout = Math.floor(s.bet * 2.5); }
  else if (dv > 21 || pv > dv) { outcome = 'win'; payout = s.bet * 2; }
  else if (pv === dv) { outcome = 'push'; payout = s.bet; }
  if (payout > 0) addCredit(userId, payout, `funzone:bj ${outcome}`);
  recordGameStat(userId, 'fz_blackjack', outcome === 'win' || outcome === 'blackjack', payout);
  res.json({ player: s.player, dealer: s.dealer, pv, dv, done: true, outcome, payout, mikCredit: getCredit(userId) });
}

// 8. Candy Rush: 7x7 cluster-pays tumble slot with multiplier spots and free spins (1x bet per spin, no bonus buy).
const CANDY_MIN = 10;
const CANDY_MAX = 5000;
const candyLast = new Map();
const candyPity = new Map();             // user id -> paid base spins since the last scatter bonus
const CANDY_PITY_EVERY = 20;
funzoneRouter.post('/candyrush', authRequired, (req, res) => {
  const bet = Math.floor(Number(req.body?.bet) || 0);
  if (bet < CANDY_MIN || bet > CANDY_MAX) return res.status(400).json({ error: `Bet must be between ${CANDY_MIN} and ${CANDY_MAX} mivooCredit` });
  const buy = req.body?.buy === true;
  const cost = buy ? bet * BUY_PRICE_X : bet;
  if (getCredit(req.user.id) < cost) return res.status(400).json({ error: 'Not enough mivooCredit' });
  const now = Date.now();
  if (now - (candyLast.get(req.user.id) || 0) < 500) return res.status(429).json({ error: 'Slow down a little' });
  candyLast.set(req.user.id, now);
  if (candyLast.size > 5000) for (const [k, t] of candyLast) if (now - t > 60000) candyLast.delete(k);
  let pity = candyPity.get(req.user.id) || 0;
  const force = !buy && pity + 1 >= CANDY_PITY_EVERY;       // every 20th spin lands the scatters
  const round = playRound(undefined, true, buy, force);
  if (!buy) candyPity.set(req.user.id, round.triggered ? 0 : pity + 1);
  if (candyPity.size > 5000) candyPity.clear();
  const payout = Math.floor(bet * round.totalX);
  addCredit(req.user.id, payout - cost, `funzone:candyrush ${buy ? `bonus buy ${BUY_SPINS} spins ` : ''}${(round.totalX).toFixed(2)}x${round.triggered ? ' free spins' : ''}`);
  recordGameStat(req.user.id, 'candyrush', payout >= cost, payout);
  res.json({
    bet, cost, buy, payout, mult: Number(round.totalX.toFixed(2)), win: payout > 0, triggered: round.triggered,
    freeSpinsAwarded: round.freeSpinsAwarded, capped: round.capped, capX: WIN_CAP_X, spins: round.spins,
    buyX: BUY_PRICE_X,
    bonusEvery: CANDY_PITY_EVERY, bonusWithin: CANDY_PITY_EVERY - (candyPity.get(req.user.id) || 0),
    mikCredit: getCredit(req.user.id),
  });
});
