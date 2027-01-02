// Unified Room Game Manager for the 5 active mivoo games:
// LowCard, Dice, Teen Patti, Cricket, and Game Arena (royalebattle).
import { has as hasAttribute } from './roles.js';
import { featureOn } from './switches.js';
import { botWhisper } from './bot.js';
import { db, getSetting, setSetting } from './db.js';
import { isStaff } from './perms.js';
import { lowcardJoin, lowcardDraw, lowcardStop, getLowcardPayload, ensureBigGameRunning, lowcardAutoStart } from './lowcard.js';
import { diceJoin, diceStop, getDicePayload, diceAutoStart } from './dice.js';
import { cricketJoin, cricketBat, cricketStop, getCricketPayload, cricketAutoStart } from './cricket.js';
import {
  GAME_CATALOG,
  startSuiteGame,
  handleSuiteAction,
  stopSuiteGame,
  listSuiteGames,
  emitRoomGame as suiteEmitRoomGame,
  emitRoomFx,
  getSuiteGamePayload,
  getRoyaleControl,
  setRoyaleControl,
  ensureRoyaleBattleRunning,
  ensureBaccaratRunning,
  flappyReport,
  bindAutoHooks,
} from './games-suite.js';

export { GAME_CATALOG, emitRoomFx, getRoyaleControl, setRoyaleControl, flappyReport };

const activeGame = new Map(); // roomId -> 'lowcard' | 'dice' | 'teenpatti' | 'cricket' | 'royalebattle'

// --- Keep-alive: a game started in a room keeps running (new round after each one) until the
// room owner, a room admin or staff stops it. The game bot runs the rounds by itself; it is not a
// participant. Persisted so a server restart carries on.
// Teen Patti is not kept alive: a player starts every pot (bid chips + Start, or !start <bid>).
const AUTO_TYPES = new Set(['lowcard', 'dice', 'cricket']);
const AUTO_GAP_MS = 5000;
const autoRuns = new Map(); // roomId -> { type, bet, idle }
const autoTimers = new Map();
function persistAuto() {
  try { setSetting('auto_games', JSON.stringify([...autoRuns].map(([roomId, a]) => ({ roomId, type: a.type, bet: a.bet })))); } catch {}
}
export const isAutoRun = (roomId) => autoRuns.has(Number(roomId));
/** Called by a game that ended because nobody joined: the next round opens quietly, with no chat spam. */
export function markAutoIdle(roomId) { const a = autoRuns.get(Number(roomId)); if (a) a.idle = true; }
export function stopAutoRun(roomId) {
  const id = Number(roomId);
  clearTimeout(autoTimers.get(id));
  autoTimers.delete(id);
  if (autoRuns.delete(id)) persistAuto();
}
/** Owner of the room, a room admin, or platform staff. */
export function canStopRoomGame(user, roomId) {
  if (!user) return false;
  if (isStaff(user) || hasAttribute(user, 'game_master')) return true;
  const room = db.prepare('SELECT owner_id FROM rooms WHERE id = ?').get(roomId);
  if (room?.owner_id === user.id) return true;
  return db.prepare("SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ? AND role IN ('admin','owner')").get(roomId, user.id) != null;
}
function rememberAuto(roomId, payload) {
  if (!payload || !AUTO_TYPES.has(payload.type)) return;
  const rid = Number(roomId);
  const room = db.prepare('SELECT slug FROM rooms WHERE id = ?').get(rid);
  if (!room || room.slug === 'big-game') return; // the Big Game has its own 24/7 loop
  const bet = Number(payload.bet ?? payload.boot) || 0;
  const prev = autoRuns.get(rid);
  if (!prev || prev.type !== payload.type || prev.bet !== bet) {
    autoRuns.set(rid, { type: payload.type, bet, idle: false });
    persistAuto();
  }
}
export function emitRoomGame(roomId, payload) {
  rememberAuto(roomId, payload);
  suiteEmitRoomGame(roomId, payload);
}
const onSuiteClear = (rid) => { activeGame.delete(rid); if (autoRuns.has(Number(rid))) scheduleAuto(Number(rid)); };
function startAuto(roomId, quiet) {
  const a = autoRuns.get(roomId);
  if (!a || activeGame.get(roomId)) return;
  const room = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomId);
  if (!room) { stopAutoRun(roomId); return; }
  if (a.type === 'lowcard') lowcardAutoStart(roomId, a.bet, quiet);
  else if (a.type === 'dice') diceAutoStart(roomId, a.bet, quiet);
  else if (a.type === 'cricket') cricketAutoStart(roomId, a.bet, quiet);
  else if (a.type === 'teenpatti') {
    const bot = db.prepare('SELECT id, username FROM users WHERE is_bot = 1 ORDER BY id LIMIT 1').get() || { id: 0, username: 'BOT' };
    if (startSuiteGame({ roomId, user: bot, cmd: '/teenpatti', args: [String(a.bet)], onClear: onSuiteClear, auto: true, quiet })) activeGame.set(roomId, 'teenpatti');
  }
}
function scheduleAuto(roomId) {
  const a = autoRuns.get(roomId);
  if (!a) return;
  const quiet = !!a.idle;
  a.idle = false;
  clearTimeout(autoTimers.get(roomId));
  const t = setTimeout(() => { autoTimers.delete(roomId); startAuto(roomId, quiet); }, AUTO_GAP_MS);
  t.unref?.();
  autoTimers.set(roomId, t);
}

export function bootContinuousGames() {
  ensureRoyaleBattleRunning((rid) => activeGame.set(rid, 'royalebattle'));
  ensureBaccaratRunning((rid) => activeGame.set(rid, 'baccarat'));
  ensureBigGameRunning((rid) => activeGame.set(rid, 'lowcard'));
  if (!autoBooted) {
    autoBooted = true;
    try {
      for (const r of JSON.parse(getSetting('auto_games', '[]') || '[]')) {
        if (r && AUTO_TYPES.has(r.type)) { autoRuns.set(Number(r.roomId), { type: r.type, bet: Number(r.bet) || 0, idle: true }); scheduleAuto(Number(r.roomId)); }
      }
    } catch {}
  }
}
let autoBooted = false;
bindAutoHooks(isAutoRun, markAutoIdle);

export const gameActive = (roomId) => activeGame.get(roomId);
export const setGame = (roomId, type) => activeGame.set(roomId, type);
export const clearGame = (roomId) => {
  activeGame.delete(roomId);
  suiteEmitRoomGame(roomId, null);
  if (autoRuns.has(Number(roomId))) scheduleAuto(Number(roomId));
};

// Returns the live structured GUI payload for a room (sent immediately on room:join).
export function getRoomGameState(roomId) {
  const g = activeGame.get(roomId);
  if (!g) return null;
  if (g === 'lowcard') return getLowcardPayload(roomId);
  if (g === 'dice') return getDicePayload(roomId);
  if (g === 'cricket') return getCricketPayload(roomId);
  return getSuiteGamePayload(roomId);
}

export function getActiveGamesSummary() {
  const list = [];
  for (const [roomId, type] of activeGame.entries()) list.push({ roomId, type, state: 'running' });
  for (const sg of listSuiteGames()) if (!list.some((x) => x.roomId === sg.roomId)) list.push(sg);
  return list;
}

export function forceStopGame(roomId, user) {
  stopAutoRun(roomId);
  const g = activeGame.get(roomId);
  if (!g) return false;
  if (g === 'lowcard') lowcardStop(roomId, user, true);
  else if (g === 'dice') diceStop(roomId, user, true);
  else if (g === 'cricket') cricketStop(roomId, user, true);
  else stopSuiteGame(roomId, user, true);
  clearGame(roomId);
  return true;
}

/** Called after the admin changes a switch: stop what is now off, reopen the always-on tables that are back. */
export function applyGameSwitches() {
  const staff = { id: 0, role: 'super_admin', username: 'mivoo' };
  for (const [roomId, type] of [...activeGame.entries()]) {
    const key = type === 'flappyrun' ? 'flappy' : type;
    // Keep the room's auto-run choice, so the game comes back when it is switched on again.
    if (!featureOn(key)) { const auto = autoRuns.get(roomId); forceStopGame(roomId, staff); if (auto) { autoRuns.set(roomId, auto); persistAuto(); } }
  }
  bootContinuousGames();
  for (const roomId of autoRuns.keys()) if (!activeGame.get(roomId) && featureOn(autoRuns.get(roomId).type)) scheduleAuto(roomId);
}

export function handleGameControl({ roomId, user, text }) {
  const parts = text.trim().split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);
  const g = activeGame.get(roomId);

  if (cmd === '/games' || cmd === '!games') {
    const list = GAME_CATALOG.map((x) => `${x.icon} *${x.cmd}* (${x.name})`).join(' · ');
    botWhisper(roomId, user.id, `🎮 Games: ${list} (Game Arena runs 24/7 in the official Game Arena room)`);
    return true;
  }

  if (cmd === '/royalebattle' || cmd === '/gamearena' || cmd === '/teenpatti' || cmd === '/flappy' || cmd === '/flappyrun' || cmd === '/baccarat') {
    if (g) {
      if ((cmd === '/royalebattle' || cmd === '/gamearena') && g === 'royalebattle') {
        const live = getRoomGameState(roomId);
        if (live) emitRoomGame(roomId, live);
        return true;
      }
      if (cmd === '/baccarat' && g === 'baccarat') {
        const live = getRoomGameState(roomId);
        if (live) emitRoomGame(roomId, live);
        return true;
      }
      botWhisper(roomId, user.id, `⚠️ ${g} is already running in this room. Wait for it to finish.`);
      return true;
    }
    const ok = startSuiteGame({ roomId, user, cmd, args, onClear: onSuiteClear });
    if (ok && cmd === '/teenpatti') rememberAuto(roomId, getSuiteGamePayload(roomId));
    if (ok) activeGame.set(roomId, cmd === '/teenpatti' ? 'teenpatti' : cmd === '/baccarat' ? 'baccarat' : (cmd === '/flappy' || cmd === '/flappyrun') ? 'flappyrun' : 'royalebattle');
    return true;
  }

  if (cmd === '!stop' || cmd === '!end') {
    if (g && !canStopRoomGame(user, roomId) && db.prepare('SELECT is_system FROM rooms WHERE id = ?').get(roomId)?.is_system) {
      botWhisper(roomId, user.id, `🔒 Only the room owner or a room admin can stop games in official rooms.`);
      return true;
    }
    if (!g && autoRuns.has(roomId) && canStopRoomGame(user, roomId)) {
      stopAutoRun(roomId);
      botWhisper(roomId, user.id, `🛑 Auto-run game stopped.`);
      return true;
    }
    if (g && g !== 'royalebattle' && g !== 'baccarat' && !canStopRoomGame(user, roomId)) {
      botWhisper(roomId, user.id, `⚠️ Only the room owner or a room admin can stop the game. It keeps running until then.`);
      return true;
    }
    if (g && (g === 'lowcard' || g === 'dice' || g === 'cricket' || g === 'teenpatti' || g === 'flappyrun')) stopAutoRun(roomId);
    if (g === 'lowcard') lowcardStop(roomId, user, true);
    else if (g === 'dice') diceStop(roomId, user, true);
    else if (g === 'cricket') cricketStop(roomId, user, true);
    else if (g) stopSuiteGame(roomId, user, g === 'teenpatti' || g === 'flappyrun');
    else botWhisper(roomId, user.id, `⚠️ No game is running to stop.`);
    return true;
  }

  if (cmd === '!j' || cmd === '!join') {
    if (g === 'lowcard') { lowcardJoin(roomId, user); return true; }
    if (g === 'dice') { diceJoin(roomId, user); return true; }
    if (g === 'cricket') { cricketJoin(roomId, user); return true; }
    if (g && handleSuiteAction({ roomId, user, cmd, args })) return true;
    botWhisper(roomId, user.id, `⚠️ No joinable game is currently running in this room.`);
    return true;
  }
  if (cmd === '!d' || cmd === '!draw') {
    if (g === 'lowcard') { lowcardDraw(roomId, user); return true; }
    return false;
  }
  if (cmd === '!bat' || cmd === '!hit' || cmd === '!b') {
    if (g === 'cricket') { cricketBat(roomId, user); return true; }
    return false;
  }
  if (g && cmd.startsWith('!')) {
    return handleSuiteAction({ roomId, user, cmd, args });
  }
  return false;
}
