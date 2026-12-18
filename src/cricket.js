// mig33 Cricket Game — 1-Over (6-Ball) multiplayer chatroom showdown!
// Flow: /cricket [bet] -> !j to join (25s) -> each ball (1..6) players tap Bat or type !bat (12s, auto-bat on timeout)
// Highest total runs wins the pot minus commission (ties play a 1-ball Super Over).
import { addRoomPoints } from './tournament.js';
import { db, getSetting, setSetting } from './db.js';
import { addCredit, getCredit, awardXp } from './leveling.js';
import { isStaff } from './perms.js';
import { botSay, botWhisper } from './bot.js';
import { setGame, clearGame, gameActive, emitRoomGame, emitRoomFx, isAutoRun, markAutoIdle } from './games.js';
import { recordGameStat } from './games-suite.js';
import { rollHumanFavor } from './game-rates.js';

const JOIN_MS = Number(process.env.CRICKET_JOIN_MS) || 25000;
const BALL_MS = Number(process.env.CRICKET_BALL_MS) || 12000;
const GAP_MS = 2200;
const MAX_BALLS = 6;

const games = new Map(); // roomId -> game

export const cricketJoin = (roomId, user) => joinGame(roomId, user);
export const cricketBat = (roomId, user) => batBall(roomId, user);
export const cricketStop = (roomId, user, force = false) => stopGame(roomId, user, force);
export const cricketAutoStart = (roomId, bet, quiet) => startGame(roomId, { id: 0, username: 'Cricket BOT' }, bet, { auto: true, quiet });

export function handleCricketCommand({ roomId, user, text }) {
  const parts = String(text || '').trim().split(/\s+/);
  const cmd = parts[0].toLowerCase();
  if (cmd === '/cricket' || cmd === '!cricket') {
    startGame(roomId, user, Number(parts[1]));
    return true;
  }
  if (cmd === '!bat' || cmd === '!hit' || cmd === '!b') {
    batBall(roomId, user);
    return true;
  }
  return false;
}

export function getCricketPayload(roomId) {
  const g = games.get(roomId);
  if (!g) return null;
  const now = Date.now();
  return {
    type: 'cricket',
    label: 'Cricket',
    icon: '🏏',
    state: g.state,
    ball: g.ball,
    maxBalls: MAX_BALLS,
    bet: g.bet,
    pot: g.pot,
    endsAt: g.endsAt,
    serverNow: now,
    remainingMs: Math.max(0, (g.endsAt || now) - now),
    players: [...g.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      runs: p.runs,
      balls: p.balls,
      out: p.out,
      batted: p.batted,
      lastShot: p.lastShot,
    })),
  };
}

function pushCricket(roomId) {
  emitRoomGame(roomId, getCricketPayload(roomId));
}

// How a batter can get out — shown instead of a bare "OUT".
const DISMISSALS = ['BOWLED', 'LBW', 'STUMPED', 'RUN OUT', 'CAUGHT OUT'];
const shotSound = (shot) => (shot.out ? 'out' : shot.runs >= 4 ? 'six' : 'bat');

function rollDelivery(isHuman) {
  const favor = rollHumanFavor('cricket');
  let outCut = 0.14;
  let sixCut = 0.27;
  let fourCut = 0.45;
  if (favor === true && isHuman) {
    outCut = 0.06;
    sixCut = 0.30;
    fourCut = 0.56;
  } else if (favor === false && isHuman) {
    outCut = 0.25;
    sixCut = 0.30;
    fourCut = 0.42;
  }
  const r = Math.random();
  if (r < outCut) {
    const how = DISMISSALS[Math.floor(Math.random() * DISMISSALS.length)];
    return { runs: 0, out: true, label: `${how}! ☝️` };
  }
  if (r < sixCut) return { runs: 6, out: false, label: '6️⃣ SIX!' };
  if (r < fourCut) return { runs: 4, out: false, label: '4️⃣ FOUR!' };
  if (r < fourCut + 0.12) return { runs: 3, out: false, label: '3 runs' };
  if (r < fourCut + 0.28) return { runs: 2, out: false, label: '2 runs' };
  if (r < fourCut + 0.44) return { runs: 1, out: false, label: '1 run' };
  return { runs: 0, out: false, label: '0 (Dot ball)' };
}

function startGame(roomId, user, betArg, { auto = false, quiet = false } = {}) {
  if (gameActive(roomId)) {
    if (!auto) botWhisper(roomId, user.id, `⚠️ A game is already running here. Type !j to join.`);
    return;
  }
  const def = Number(getSetting('lowcard_default_bet', 50)) || 50;
  let bet = Number.isFinite(betArg) && betArg > 0 ? Math.floor(betArg) : def;
  if (bet < 1) bet = def;
  if (!auto && getCredit(user.id) < bet) {
    botWhisper(roomId, user.id, `❌ You need ${bet.toLocaleString()} migCredit to start Cricket.`);
    return;
  }
  const game = {
    roomId,
    state: 'joining',
    bet,
    pot: 0,
    ball: 0,
    starterId: auto ? 0 : user.id,
    players: new Map(),
    timer: null,
    endsAt: Date.now() + JOIN_MS,
  };
  games.set(roomId, game);
  setGame(roomId, 'cricket');
  if (!auto) addPlayer(game, user);

  if (!quiet) botSay(
    roomId,
    `🏏 *Cricket* ${auto ? 'is open' : 'started by ' + user.username}! Entry: *${bet.toLocaleString()} migCredit*.\nClick *Join* or type *!j* in ${JOIN_MS / 1000}s (1 Over · 6 Balls)!`,
    { botName: 'Cricket Bot', gameTag: 'activity' }
  );
  pushCricket(roomId);
  game.timer = setTimeout(() => beginInnings(roomId), JOIN_MS);
}

function addPlayer(game, user) {
  addCredit(user.id, -game.bet, 'cricket entry');
  game.pot += game.bet;
  game.players.set(user.id, {
    id: user.id,
    name: user.username,
    isBot: !!user.isBot,
    runs: 0,
    balls: 0,
    out: false,
    batted: false,
    lastShot: '',
  });
}

function joinGame(roomId, user) {
  const game = games.get(roomId);
  if (!game) return;
  if (game.players.has(user.id)) { botWhisper(roomId, user.id, `✅ You've already joined.`); return; }
  if (game.state !== 'joining') { botWhisper(roomId, user.id, `⏳ Joining is closed for this match.`); return; }
  if (game.players.size >= 16) { botWhisper(roomId, user.id, `⚠️ The match is full.`); return; }
  if (getCredit(user.id) < game.bet) {
    botWhisper(roomId, user.id, `❌ You need ${game.bet.toLocaleString()} migCredit to join Cricket.`);
    return;
  }
  addPlayer(game, user);
  botSay(roomId, `✅ ${user.username} stepped onto the crease! Players: ${game.players.size}, pot: *${game.pot.toLocaleString()} 💳*.`, {
    botName: 'Cricket Bot',
    gameTag: 'activity',
  });
  pushCricket(roomId);
}

function beginInnings(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  clearTimeout(game.timer);
  if (game.players.size < 2) {
    for (const p of game.players.values()) addCredit(p.id, game.bet, 'cricket refund');
    if (isAutoRun(roomId)) markAutoIdle(roomId); else botSay(roomId, `😴 Not enough players for Cricket. Entries refunded.`, { botName: 'Cricket Bot', gameTag: 'activity' });
    games.delete(roomId);
    clearGame(roomId);
    return;
  }
  game.state = 'batting';
  botSay(roomId, `🏏 Match ON! ${game.players.size} batters · Pot: *${game.pot.toLocaleString()} 💳* · 6 balls per innings!`, {
    botName: 'Cricket Bot',
    gameTag: 'activity',
  });
  nextBall(roomId);
}

// After every ball: everyone's running total, best first.
function postScoreboard(roomId, ball) {
  const game = games.get(roomId);
  if (!game) return;
  const list = [...game.players.values()].sort((a, b) => b.runs - a.runs);
  const shown = list.slice(0, 20);
  const rows = shown.map((p) => `${p.name} *${p.runs}*${p.out ? ' (OUT)' : ''}`).join(' · ');
  const more = list.length > shown.length ? ` · +${list.length - shown.length} more` : '';
  botSay(roomId, `📊 *After ball ${ball}/${MAX_BALLS}:* ${rows}${more}`, { botName: 'Cricket Bot', gameTag: 'activity' });
}

function nextBall(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  const activeBatters = [...game.players.values()].filter((p) => !p.out);
  if (game.ball >= MAX_BALLS || activeBatters.length === 0) {
    return resolveMatch(roomId);
  }
  if (game.ball >= 1) postScoreboard(roomId, game.ball);
  game.ball++;
  game.endsAt = Date.now() + BALL_MS;
  for (const p of game.players.values()) p.batted = p.out;
  botSay(
    roomId,
    `🏏 *Ball ${game.ball}/${MAX_BALLS}* — tap *Bat* or type *!bat* (${BALL_MS / 1000}s)!`,
    { botName: 'Cricket Bot', gameTag: 'activity' }
  );
  pushCricket(roomId);
  game.timer = setTimeout(() => autoBatAndAdvance(roomId), BALL_MS);
}

function batBall(roomId, user) {
  const game = games.get(roomId);
  if (!game || game.state !== 'batting') return;
  const p = game.players.get(user.id);
  if (!p) { botWhisper(roomId, user.id, `⚠️ You're not in this match — wait for the next one.`); return; }
  if (p.out) { botWhisper(roomId, user.id, `🏏 You're out.`); return; }
  if (p.batted) { botWhisper(roomId, user.id, `🏏 You've already batted this ball.`); return; }
  const shot = rollDelivery(p.id > 0 && !p.isBot);
  p.batted = true;
  p.balls++;
  p.runs += shot.runs;
  if (shot.out) p.out = true;
  p.lastShot = shot.label;
  emitRoomFx(roomId, shotSound(shot));

  botSay(roomId, `🏏 ${p.name}: *${shot.label}* (${p.runs} runs${p.out ? ' · OUT' : ''})`, {
    botName: 'Cricket Bot',
    gameTag: 'activity',
  });
  pushCricket(roomId);

  if ([...game.players.values()].every((x) => x.out || x.batted)) {
    clearTimeout(game.timer);
    game.timer = setTimeout(() => nextBall(roomId), GAP_MS);
  }
}

function autoBatAndAdvance(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  let sounded = false;
  for (const p of game.players.values()) {
    if (!p.out && !p.batted) {
      const shot = rollDelivery(p.id > 0 && !p.isBot);
      if (!sounded) emitRoomFx(roomId, shotSound(shot));
      sounded = true;
      p.batted = true;
      p.balls++;
      p.runs += shot.runs;
      if (shot.out) p.out = true;
      p.lastShot = shot.label;
      botSay(roomId, `⌛ ${p.name} auto-batted: *${shot.label}* (${p.runs} runs${p.out ? ' · OUT' : ''})`, {
        botName: 'Cricket Bot',
        gameTag: 'activity',
      });
    }
  }
  pushCricket(roomId);
  game.timer = setTimeout(() => nextBall(roomId), GAP_MS);
}

function resolveMatch(roomId) {
  const game = games.get(roomId);
  if (!game) return;
  clearTimeout(game.timer);

  const list = [...game.players.values()].sort((a, b) => b.runs - a.runs);
  const topRuns = list[0]?.runs ?? 0;
  let tied = list.filter((p) => p.runs === topRuns);

  // Instant 1-ball Super Over tie-breaker if two+ players share top score
  if (tied.length > 1) {
    botSay(roomId, `🔥 Tie at *${topRuns} runs*! Instant Super Over between ${tied.map((x) => x.name).join(', ')}!`, {
      botName: 'Cricket Bot',
      gameTag: 'result',
    });
    for (let guard = 0; guard < 5 && tied.length > 1; guard++) {
      for (const p of tied) {
        const s = rollDelivery(p.id > 0 && !p.isBot);
        p.runs += s.runs;
        p.lastShot = `SO: ${s.label}`;
      }
      const m = Math.max(...tied.map((x) => x.runs));
      tied = tied.filter((x) => x.runs === m);
    }
  }

  const winner = tied[0] || list[0];
  const pct = Number(getSetting('lowcard_commission_pct', 10));
  const take = Math.floor(game.pot * (1 - pct / 100));
  const commission = game.pot - take;
  addCredit(winner.id, take, 'cricket win');
  setSetting('lowcard_commission_total', Number(getSetting('lowcard_commission_total', 0)) + commission);
  awardXp(winner.id, 15, 'cricket win');

  for (const p of game.players.values()) {
    recordGameStat(p.id, 'cricket', p.id === winner.id, p.id === winner.id ? take : 0);
    addRoomPoints(roomId, p.id, p.id === winner.id);
  }

  const board = [...game.players.values()]
    .sort((a, b) => b.runs - a.runs)
    .map((p, i) => `${i + 1}. ${p.name}: *${p.runs}*${p.out ? ' (OUT)' : ''}`)
    .join('\n');

  botSay(
    roomId,
    `🏏 *Cricket Match Result*\n${board}\n\n🏆 *${winner.name}* scored *${winner.runs} runs* and wins *${take.toLocaleString()} 💳*!`,
    { botName: 'Cricket Bot', gameTag: 'result' }
  );
  games.delete(roomId);
  clearGame(roomId);
}

function stopGame(roomId, user, force = false) {
  const game = games.get(roomId);
  if (!game) return;
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!force && game.starterId !== user.id && !isStaff(user) && room?.owner_id !== user.id) {
    botWhisper(roomId, user.id, `⚠️ Only the starter or a room moderator can stop Cricket.`);
    return;
  }
  clearTimeout(game.timer);
  for (const p of game.players.values()) addCredit(p.id, game.bet, 'cricket refund');
  botSay(roomId, `🛑 Cricket stopped. Entries refunded.`, { botName: 'Cricket Bot', gameTag: 'result' });
  games.delete(roomId);
  clearGame(roomId);
}
