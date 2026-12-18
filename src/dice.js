// Dice game — quick highest-roll betting game. /dice [bet] opens a game,
// players join with !dj within the window, then everyone auto-rolls 2 dice;
// the highest total wins the pot (ties reroll). Winnings minus platform commission.
import { addRoomPoints } from './tournament.js';
import { db, getSetting, setSetting } from './db.js';
import { addCredit, getCredit } from './leveling.js';
import { isStaff } from './perms.js';
import { botSay, botWhisper } from './bot.js';
import { setGame, clearGame, gameActive, emitRoomGame, emitRoomFx, isAutoRun, markAutoIdle } from './games.js';
import { rollHumanFavor } from './game-rates.js';

const JOIN_MS = Number(process.env.DICE_JOIN_MS) || 25000;

const games = new Map(); // roomId -> game

const d6 = () => 1 + Math.floor(Math.random() * 6);

export function handleDiceCommand({ roomId, user, text }) {
  const parts = String(text).trim().split(/\s+/);
  const cmd = parts[0].toLowerCase();
  if (cmd === '/dice' || cmd === '!dice') { startGame(roomId, user, Number(parts[1])); return true; }
  return false;
}

// Exposed for the shared game controller (!j / !stop).
export const diceJoin = (roomId, user) => joinGame(roomId, user);

export function getDicePayload(roomId) {
  const g = games.get(roomId);
  if (!g) return null;
  const now = Date.now();
  return {
    type: 'dice', label: 'Dice', icon: '🎲',
    state: g.state, bet: g.bet, pot: g.pot, endsAt: g.endsAt,
    serverNow: now, remainingMs: Math.max(0, (g.endsAt || now) - now),
    players: [...g.players.values()].map((p) => ({ id: p.id, name: p.name, total: p.total })),
  };
}
function pushDice(roomId) { emitRoomGame(roomId, getDicePayload(roomId)); }

export function diceAutoStart(roomId, bet, quiet) { startGame(roomId, { id: 0, username: 'Dice BOT' }, bet, { auto: true, quiet }); }

export function diceStop(roomId, user, force = false) {
  const game = games.get(roomId);
  if (!game) return;
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!force && game.starterId !== user.id && !isStaff(user) && room?.owner_id !== user.id) {
    botWhisper(roomId, user.id, `⚠️ Only the starter or a room moderator can stop the game.`);
    return;
  }
  clearTimeout(game.timer);
  for (const p of game.players.values()) addCredit(p.id, game.bet, 'dice refund');
  botSay(roomId, `🛑 Dice game stopped. Entries refunded.`);
  games.delete(roomId);
  clearGame(roomId);
}

function startGame(roomId, user, betArg, { auto = false, quiet = false } = {}) {
  if (gameActive(roomId)) { if (!auto) botWhisper(roomId, user.id, `⚠️ A game is already running here. Type !j to join.`); return; }
  const def = Number(getSetting('lowcard_default_bet', 10));
  let bet = Number.isFinite(betArg) && betArg > 0 ? Math.floor(betArg) : def;
  if (!auto && getCredit(user.id) < bet) { botWhisper(roomId, user.id, `❌ You need ${bet} 💳 to start Dice.`); return; }

  const game = { roomId, state: 'joining', bet, pot: 0, players: new Map(), timer: null, starterId: auto ? 0 : user.id, endsAt: Date.now() + JOIN_MS };
  games.set(roomId, game);
  setGame(roomId, 'dice');
  if (!auto) addPlayer(game, user);
  if (!quiet) botSay(roomId, `🎲 *Dice* ${auto ? 'is open' : 'started by ' + user.username}! Entry: ${bet} 💳.\nClick *Join* or type *!j* in ${JOIN_MS / 1000}s — highest roll wins the pot!`);
  pushDice(roomId);
  game.timer = setTimeout(() => roll(roomId), JOIN_MS);
}

function addPlayer(game, user) {
  addCredit(user.id, -game.bet, 'dice entry');
  game.pot += game.bet;
  game.players.set(user.id, { id: user.id, name: user.username, total: 0 });
}

function joinGame(roomId, user) {
  const game = games.get(roomId);
  if (!game) return;
  if (game.players.has(user.id)) { botWhisper(roomId, user.id, `✅ You've already joined.`); return; }
  if (game.state !== 'joining') { botWhisper(roomId, user.id, `⏳ Joining is closed for this round.`); return; }
  if (getCredit(user.id) < game.bet) { botWhisper(roomId, user.id, `❌ You need ${game.bet} 💳 to join Dice.`); return; }
  addPlayer(game, user);
  botSay(roomId, `✅ ${user.username} joined the dice game! Players: ${game.players.size}, pot: ${game.pot} 💳.`);
  pushDice(roomId);
}

function roll(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  clearTimeout(game.timer);
  if (game.players.size < 2) {
    for (const p of game.players.values()) addCredit(p.id, game.bet, 'dice refund');
    if (isAutoRun(roomId)) markAutoIdle(roomId); else botSay(roomId, `😴 Not enough players for dice. Entries refunded.`);
    games.delete(roomId);
    clearGame(roomId);
    return;
  }
  game.state = 'rolling';
  emitRoomFx(roomId, 'dice');
  let contenders = [...game.players.values()];
  const favor = rollHumanFavor('dice');
  const rollOne = () => {
    const ls = [];
    for (const p of contenders) {
      let a = d6(), b = d6();
      if (favor === true && p.id > 0 && a + b < 7) { a = Math.max(a, 3); b = Math.max(b, 4); }
      else if (favor === false && p.id > 0 && a + b > 7) { a = Math.min(a, 3); b = Math.min(b, 3); }
      p.total = a + b;
      ls.push(`${p.name} 🎲 ${a}+${b} = *${p.total}*`);
    }
    return ls;
  };
  const lines = rollOne();
  botSay(roomId, lines.join('\n'));

  // Highest wins; ties reroll among the tied.
  let max = Math.max(...contenders.map((p) => p.total));
  let tied = contenders.filter((p) => p.total === max);
  while (tied.length > 1) {
    const tl = [];
    for (const p of tied) { const a = d6(), b = d6(); p.total = a + b; tl.push(`${p.name} 🎲 ${a}+${b} = *${p.total}*`); }
    botSay(roomId, `🔁 Tie at ${max}! Reroll: ${tl.join(' · ')}`);
    max = Math.max(...tied.map((p) => p.total));
    tied = tied.filter((p) => p.total === max);
  }
  finish(roomId, tied[0]);
}

function finish(roomId, winner) {
  const game = games.get(roomId);
  if (!game) return;
  const pct = Number(getSetting('lowcard_commission_pct', 10));
  const take = Math.floor(game.pot * (1 - pct / 100));
  const commission = game.pot - take;
  addCredit(winner.id, take, 'dice win');
  setSetting('lowcard_commission_total', Number(getSetting('lowcard_commission_total', 0)) + commission);

  for (const p of game.players.values()) {
    if (p.id > 0) {
      db.prepare(`INSERT INTO dice_stats (user_id, games, wins, won) VALUES (?, 1, 0, 0)
        ON CONFLICT(user_id) DO UPDATE SET games = games + 1`).run(p.id);
    }
  }
  for (const player of game.players.values()) addRoomPoints(roomId, player.id, player.id === winner.id);
  if (winner.id > 0) {
    db.prepare('UPDATE dice_stats SET wins = wins + 1, won = won + ? WHERE user_id = ?').run(take, winner.id);
  }

  botSay(roomId, `🏆 *${winner.name}* rolled highest (${winner.total}) and wins *${take} 💳*! (pot ${game.pot}, ${pct}% commission ${commission})`);
  games.delete(roomId);
  clearGame(roomId);
}
