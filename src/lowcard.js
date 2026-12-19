// LowCard bot — a mig33-style elimination card game played inside a chatroom.
// Flow: !start [bet] -> players !j to join (30s) -> each round players !d to
// draw (20s, auto-draw on timeout). Ace is high, 2 is low, suits don't matter.
// The lowest card each round is eliminated (ties redraw) until one remains.
// The winner takes the pot minus a platform commission.
import { addRoomPoints } from './tournament.js';
import { db, getSetting, setSetting } from './db.js';
import { addCredit, getCredit } from './leveling.js';
import { isStaff } from './perms.js';
import { botSay, botWhisper } from './bot.js';
import { setGame, clearGame, gameActive, emitRoomGame, isAutoRun, markAutoIdle } from './games.js';
import { rollHumanFavor } from './game-rates.js';

export function isBigGameRoom(roomId) {
  const r = db.prepare('SELECT slug, name FROM rooms WHERE id = ?').get(roomId);
  if (!r) return false;
  return r.slug === 'big-game' || String(r.name || '').trim().toLowerCase() === 'big game';
}

export function bigGameMinBet() {
  return Math.max(1000, Number(getSetting('big_game_min_bet', 20000)) || 20000);
}

const JOIN_MS = Number(process.env.LOWCARD_JOIN_MS) || 30000;
const DRAW_MS = Number(process.env.LOWCARD_DRAW_MS) || 20000;
const ROUND_GAP_MS = Number(process.env.LOWCARD_GAP_MS) || 2500;

const games = new Map(); // roomId -> game

// --- Cards ------------------------------------------------------------------
const SUITS = ['♠', '♥', '♦', '♣'];
const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
function freshDeck() {
  const deck = [];
  for (let r = 2; r <= 14; r++) for (const s of SUITS) deck.push({ rank: r, suit: s });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
function cardLabel(c) {
  return `${RANK_LABEL[c.rank] || c.rank}${c.suit}`;
}

// --- Public entry: parse a chat command -------------------------------------
// Returns true if the text was a LowCard command (handled), else false.
export function handleLowcardCommand({ roomId, user, text }) {
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase();
  const parts = raw.split(/\s+/);
  const cmd = parts[0].toLowerCase();

  if (cmd === '/lowcard') {
    if ((parts[1] || '').toLowerCase() === 'help') { showHelp(roomId, user); return true; }
    startGame(roomId, user, Number(parts[1]));
    return true;
  }
  if (cmd === '!bal' || cmd === '!credits' || cmd === '!balance') { showBalance(roomId, user); return true; }
  if (cmd === '!stat' || cmd === '!stats') { showStats(roomId, user); return true; }
  if (cmd === '!top') { showTop(roomId, user); return true; }
  if (cmd === '!help' || cmd === '!lc' || lower === '/lowcard help') { showHelp(roomId, user); return true; }
  return false;
}

// Exposed for the shared game controller (!j / !d / !stop).
export const lowcardJoin = (roomId, user) => joinGame(roomId, user);
export const lowcardDraw = (roomId, user) => drawCard(roomId, user);
export const lowcardStop = (roomId, user, force = false) => stopGame(roomId, user, force);
/** The room's game bot opens the next round by itself (no starter, no entry fee). */
export function lowcardAutoStart(roomId, bet, quiet) {
  const botUser = db.prepare('SELECT id, username FROM users WHERE is_bot = 1 ORDER BY id LIMIT 1').get() || { id: 0, username: 'BOT' };
  startGame(roomId, botUser, bet, { continuous: true, quiet });
}

export function getLowcardPayload(roomId) {
  const g = games.get(roomId);
  if (!g) return null;
  // Knocked-out players leave the table at once, taking their cards with them.
  const seated = [...g.players.values()].filter((p) => p.alive);
  const drawnRanks = seated.filter((p) => p.card).map((p) => p.card.rank);
  const minRank = drawnRanks.length > 1 ? Math.min(...drawnRanks) : null;
  const now = Date.now();
  return {
    type: 'lowcard', label: 'LowCard', icon: '🃏',
    state: g.state, round: g.round, bet: g.bet, pot: g.pot, endsAt: g.endsAt,
    serverNow: now, remainingMs: Math.max(0, (g.endsAt || now) - now),
    players: seated.map((p) => ({
      id: p.id, name: p.name, alive: p.alive, drawn: p.drawn,
      card: p.card ? cardLabel(p.card) : null,
      cardObj: p.card ? {
        rank: String(RANK_LABEL[p.card.rank] || p.card.rank),
        suit: p.card.suit,
        value: p.card.rank,
        isRed: p.card.suit === '♥' || p.card.suit === '♦',
        isLowest: minRank !== null && p.card.rank === minRank,
      } : null,
    })),
  };
}
function pushLowcard(roomId) { emitRoomGame(roomId, getLowcardPayload(roomId)); }

// --- Game lifecycle ---------------------------------------------------------
function startGame(roomId, user, betArg, { continuous = false, quiet = false } = {}) {
  const isBig = isBigGameRoom(roomId);
  if (gameActive(roomId)) {
    if (!continuous) botWhisper(roomId, user.id, `⚠️ A game is already running here. Type !j to join.`);
    return;
  }
  const minBig = bigGameMinBet();
  const def = isBig ? minBig : Number(getSetting('lowcard_default_bet', 10));
  let bet = Number.isFinite(betArg) && betArg > 0 ? Math.floor(betArg) : def;
  if (bet < 1) bet = def;
  if (isBig && bet < minBig) {
    if (!continuous && user?.id > 0) {
      botWhisper(roomId, user.id, `❌ Minimum bidding amount in Big Game is ${minBig.toLocaleString()} coins!`);
      return;
    }
    bet = minBig;
  }

  if (!continuous && getCredit(user.id) < bet) {
    botWhisper(roomId, user.id, `❌ You need ${bet.toLocaleString()} migCredit to start LowCard (you have ${getCredit(user.id).toLocaleString()}).`);
    return;
  }

  const game = {
    roomId, state: 'joining', bet, pot: 0, starterId: continuous ? 0 : user.id,
    continuous: isBig || continuous,
    players: new Map(), round: 0, timer: null, endsAt: Date.now() + JOIN_MS,
  };
  clearTimeout(bigTimers.get(roomId));
  bigTimers.delete(roomId);
  games.set(roomId, game);
  setGame(roomId, 'lowcard');
  if (!continuous && user?.id) addPlayer(game, user); // human/manual starter auto-joins

  if (!quiet) botSay(roomId,
    isBig
      ? `🃏 *Big Game LowCard* OPEN! Entry: *${bet.toLocaleString()} migCredit* (min ${minBig.toLocaleString()}).\nClick *Join* or type *!j* in ${JOIN_MS / 1000}s!`
      : `🃏 *LowCard* started by ${name(user)}! Entry: ${bet.toLocaleString()} migCredit.\n` +
        `Click *Join* or type *!j* in the next ${JOIN_MS / 1000}s. (min 2 players)`);
  pushLowcard(roomId);
  game.timer = setTimeout(() => beginRounds(roomId), JOIN_MS);
}

// Big Game: after each round the table waits a short while so a player can open the next round with
// their own bid (min 20,000: /lowcard <bid> or !start <bid>); otherwise the bot opens it at the minimum.
const BIG_BID_WINDOW_MS = 15000;
const bigTimers = new Map();
function scheduleBigGame(roomId) {
  clearTimeout(bigTimers.get(roomId));
  botSay(roomId, `🃏 *Big Game* — next round in ${BIG_BID_WINDOW_MS / 1000}s. Pick your bid (min ${bigGameMinBet().toLocaleString()}) and press Start, or type *!start <bid>*. Otherwise it opens at ${bigGameMinBet().toLocaleString()}.`);
  const t = setTimeout(() => { bigTimers.delete(roomId); ensureBigGameRunning((rid) => setGame(rid, 'lowcard')); }, BIG_BID_WINDOW_MS);
  t.unref?.();
  bigTimers.set(roomId, t);
}

export function ensureBigGameRunning(onStart) {
  const room = db.prepare("SELECT id FROM rooms WHERE slug = 'big-game'").get();
  if (!room) return false;
  if (games.get(room.id) || gameActive(room.id)) return true;
  const botUser = db.prepare('SELECT id, username FROM users WHERE is_bot = 1 ORDER BY id LIMIT 1').get() || { id: 0, username: 'BOT' };
  startGame(room.id, botUser, bigGameMinBet(), { continuous: true });
  onStart?.(room.id);
  return true;
}

function addPlayer(game, user) {
  addCredit(user.id, -game.bet, 'lowcard entry');
  game.pot += game.bet;
  game.players.set(user.id, { id: user.id, name: name(user), alive: true, card: null, drawn: false });
}

function joinGame(roomId, user) {
  const game = games.get(roomId);
  if (!game) { botWhisper(roomId, user.id, `⚠️ No game running. Type /lowcard or !start to begin one.`); return; }
  if (game.players.has(user.id)) { botWhisper(roomId, user.id, `✅ You've already joined.`); return; }
  if (game.state !== 'joining') { botWhisper(roomId, user.id, `⏳ Joining is closed for this round.`); return; }
  if (getCredit(user.id) < game.bet) {
    botWhisper(roomId, user.id, `❌ You need ${game.bet} migCredit to join LowCard.`);
    return;
  }
  addPlayer(game, user);
  botSay(roomId, `✅ ${name(user)} joined! Players: ${game.players.size}. Pot: ${game.pot} migCredit.`);
  pushLowcard(roomId);
}

function beginRounds(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  clearTimeout(game.timer);
  if (game.players.size < 2) {
    for (const p of game.players.values()) addCredit(p.id, game.bet, 'lowcard refund');
    if (isAutoRun(roomId) && !isBigGameRoom(roomId)) markAutoIdle(roomId);
    else botSay(roomId, `😴 Not enough players joined. Entries refunded.`);
    const keepRunning = isBigGameRoom(roomId);
    games.delete(roomId);
    clearGame(roomId);
    if (keepRunning) {
      scheduleBigGame(roomId);
    }
    return;
  }
  game.state = 'drawing';
  botSay(roomId, `🎮 ${game.players.size} players in! Pot: ${game.pot} migCredit. Let's play!`);
  startRound(roomId);
}

function startRound(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  const alive = [...game.players.values()].filter((p) => p.alive);
  if (alive.length <= 1) return finish(roomId);

  game.round++;
  game.deck = freshDeck();
  game.endsAt = Date.now() + DRAW_MS;
  for (const p of alive) { p.card = null; p.drawn = false; }
  botSay(roomId,
    `— *Round ${game.round}* — click *Draw Card* or type *!d* (${DRAW_MS / 1000}s).\n` +
    `Still in: ${alive.map((p) => p.name).join(', ')}`);
  pushLowcard(roomId);
  game.timer = setTimeout(() => autoDrawAndResolve(roomId), DRAW_MS);
}

function drawCard(roomId, user) {
  const game = games.get(roomId);
  if (!game || game.state !== 'drawing') return;
  const p = game.players.get(user.id);
  if (!p) { botWhisper(roomId, user.id, `⚠️ You're not in this game — wait for the next one.`); return; }
  if (!p.alive) { botWhisper(roomId, user.id, `💀 You're out of this game.`); return; }
  if (p.drawn) { botWhisper(roomId, user.id, `🂠 You've already drawn this round${p.card ? ` (${cardLabel(p.card)})` : ''}.`); return; }
  p.card = game.deck.pop();
  p.drawn = true;
  botSay(roomId, `🂠 ${p.name} drew *${cardLabel(p.card)}*`);
  pushLowcard(roomId);
  const alive = [...game.players.values()].filter((x) => x.alive);
  if (alive.every((x) => x.drawn)) {
    clearTimeout(game.timer);
    resolveRound(roomId);
  }
}

function autoDrawAndResolve(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  for (const p of game.players.values()) {
    if (p.alive && !p.drawn) {
      p.card = game.deck.pop();
      p.drawn = true;
      botSay(roomId, `⌛ ${p.name} auto-drew *${cardLabel(p.card)}*`);
    }
  }
  resolveRound(roomId);
}

function resolveRound(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  let contenders = [...game.players.values()].filter((p) => p.alive);

  // Find the single lowest; apply Admin LowCard win-rate bias if humans vs bots are playing
  let lowest = lowestOf(contenders);
  const favor = rollHumanFavor('lowcard');
  if (favor !== null) {
    const hasHumans = contenders.some((p) => p.id > 0);
    const hasBots = contenders.some((p) => p.id <= 0);
    if (hasHumans && hasBots) {
      let guard = 0;
      while (guard++ < 3 && ((favor && lowest.every((p) => p.id > 0)) || (!favor && lowest.every((p) => p.id <= 0)))) {
        const deck = freshDeck();
        for (const p of contenders) p.card = deck.pop();
        lowest = lowestOf(contenders);
      }
    }
  }
  while (lowest.length > 1) {
    botSay(roomId, `🔁 Tie at ${cardLabel(lowest[0].card)} between ${lowest.map((p) => p.name).join(', ')} — redraw!`);
    const deck = freshDeck();
    for (const p of lowest) { p.card = deck.pop(); botSay(roomId, `🂠 ${p.name} redrew *${cardLabel(p.card)}*`); }
    lowest = lowestOf(lowest);
  }

  const loser = lowest[0];
  loser.alive = false;
  pushLowcard(roomId);
  botSay(roomId, `💀 ${loser.name} had the lowest (*${cardLabel(loser.card)}*) and is eliminated.`);

  const remaining = [...game.players.values()].filter((p) => p.alive);
  if (remaining.length <= 1) finish(roomId);
  else game.timer = setTimeout(() => startRound(roomId), ROUND_GAP_MS);
}

// Players holding the minimum rank among a set.
function lowestOf(players) {
  const min = Math.min(...players.map((p) => p.card.rank));
  return players.filter((p) => p.card.rank === min);
}

function finish(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  clearTimeout(game.timer);
  const winner = [...game.players.values()].find((p) => p.alive) || [...game.players.values()][0];

  const pct = Number(getSetting('lowcard_commission_pct', 10));
  const take = Math.floor(game.pot * (1 - pct / 100));
  const commission = game.pot - take;

  addCredit(winner.id, take, 'lowcard win');
  setSetting('lowcard_commission_total', Number(getSetting('lowcard_commission_total', 0)) + commission);

  // Stats: every real player +1 game; winner +1 win and += winnings.
  for (const p of game.players.values()) {
    if (p.id > 0) {
      db.prepare(`INSERT INTO lowcard_stats (user_id, games, wins, won) VALUES (?, 1, 0, 0)
        ON CONFLICT(user_id) DO UPDATE SET games = games + 1`).run(p.id);
    }
  }
  for (const player of game.players.values()) addRoomPoints(roomId, player.id, player.id === winner.id);
  if (winner.id > 0) {
    db.prepare(`UPDATE lowcard_stats SET wins = wins + 1, won = won + ? WHERE user_id = ?`).run(take, winner.id);
  }

  botSay(roomId,
    `🏆 *${winner.name}* wins LowCard and takes *${take.toLocaleString()} migCredit*!\n` +
    `Pot ${game.pot.toLocaleString()} · ${pct}% platform commission ${commission.toLocaleString()}. GG!`);
  const keepRunning = isBigGameRoom(roomId);
  games.delete(roomId);
  clearGame(roomId);
  if (keepRunning) {
    scheduleBigGame(roomId);
  }
}

function stopGame(roomId, user, force = false) {
  const game = games.get(roomId);
  if (!game) return;
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  const isMod = isStaff(user) || room?.owner_id === user.id;
  if (isBigGameRoom(roomId) && !isStaff(user)) {
    botWhisper(roomId, user.id, `🃏 Big Game runs continuously 24/7 (min 20K coins) and cannot be stopped.`);
    return;
  }
  if (!force && game.starterId !== user.id && !isMod) {
    botWhisper(roomId, user.id, `⚠️ Only the starter or a room moderator can stop the game.`);
    return;
  }
  clearTimeout(game.timer);
  for (const p of game.players.values()) addCredit(p.id, game.bet, 'lowcard refund');
  botSay(roomId, `🛑 Game stopped by ${name(user)}. Entries refunded.`);
  games.delete(roomId);
  clearGame(roomId);
}

// --- Utility commands -------------------------------------------------------
function showBalance(roomId, user) {
  botWhisper(roomId, user.id, `💰 ${name(user)}, you have *${getCredit(user.id)} migCredit*.`);
}
function showStats(roomId, user) {
  const s = db.prepare('SELECT * FROM lowcard_stats WHERE user_id = ?').get(user.id) || { games: 0, wins: 0, won: 0 };
  botWhisper(roomId, user.id, `📊 ${name(user)} — ${s.games} games, ${s.wins} wins, ${s.won} migCredit won.`);
}
function showTop(roomId, user) {
  const rows = db.prepare(`SELECT u.display_name, u.username, s.wins, s.won FROM lowcard_stats s
    JOIN users u ON u.id = s.user_id ORDER BY s.wins DESC, s.won DESC LIMIT 5`).all();
  if (!rows.length) return botWhisper(roomId, user.id, `No LowCard champions yet — be the first!`);
  botWhisper(roomId, user.id, `🏅 *Top LowCard players:*\n` +
    rows.map((r, i) => `${i + 1}. ${r.username} — ${r.wins} wins (${r.won} credit)`).join('\n'));
}
function showHelp(roomId, user) {
  botWhisper(roomId, user.id,
    `🃏 *LowCard* — /lowcard [bet] to start\n` +
    `!j — join · !d — draw your card · !stop — cancel\n` +
    `!bal — balance · !stat — your stats · !top — leaders`);
}

function name(user) {
  return user.username || 'player';
}
