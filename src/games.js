// Unified Room Game Manager for the 5 active mig33 games:
// LowCard, Dice, Teen Patti, Cricket, and Game Arena (royalebattle).
import { botWhisper } from './bot.js';
import { db } from './db.js';
import { isStaff } from './perms.js';
import { lowcardJoin, lowcardDraw, lowcardStop, getLowcardPayload, ensureBigGameRunning } from './lowcard.js';
import { diceJoin, diceStop, getDicePayload } from './dice.js';
import { cricketJoin, cricketBat, cricketStop, getCricketPayload } from './cricket.js';
import {
  GAME_CATALOG,
  startSuiteGame,
  handleSuiteAction,
  stopSuiteGame,
  listSuiteGames,
  emitRoomGame,
  emitRoomFx,
  getSuiteGamePayload,
  getRoyaleControl,
  setRoyaleControl,
  ensureRoyaleBattleRunning,
  ensureBaccaratRunning,
  flappyReport,
} from './games-suite.js';

export { GAME_CATALOG, emitRoomGame, emitRoomFx, getRoyaleControl, setRoyaleControl, flappyReport };

const activeGame = new Map(); // roomId -> 'lowcard' | 'dice' | 'teenpatti' | 'cricket' | 'royalebattle'

export function bootContinuousGames() {
  ensureRoyaleBattleRunning((rid) => activeGame.set(rid, 'royalebattle'));
  ensureBaccaratRunning((rid) => activeGame.set(rid, 'baccarat'));
  ensureBigGameRunning((rid) => activeGame.set(rid, 'lowcard'));
}

export const gameActive = (roomId) => activeGame.get(roomId);
export const setGame = (roomId, type) => activeGame.set(roomId, type);
export const clearGame = (roomId) => {
  activeGame.delete(roomId);
  emitRoomGame(roomId, null);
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
  const g = activeGame.get(roomId);
  if (!g) return false;
  if (g === 'lowcard') lowcardStop(roomId, user);
  else if (g === 'dice') diceStop(roomId, user);
  else if (g === 'cricket') cricketStop(roomId, user);
  else stopSuiteGame(roomId, user, true);
  clearGame(roomId);
  return true;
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
    const ok = startSuiteGame({ roomId, user, cmd, args, onClear: (rid) => activeGame.delete(rid) });
    if (ok) activeGame.set(roomId, cmd === '/teenpatti' ? 'teenpatti' : cmd === '/baccarat' ? 'baccarat' : (cmd === '/flappy' || cmd === '/flappyrun') ? 'flappyrun' : 'royalebattle');
    return true;
  }

  if (cmd === '!stop' || cmd === '!end') {
    if (g && !isStaff(user) && db.prepare('SELECT is_system FROM rooms WHERE id = ?').get(roomId)?.is_system) {
      botWhisper(roomId, user.id, `🔒 Games in official rooms cannot be stopped.`);
      return true;
    }
    if (g === 'lowcard') lowcardStop(roomId, user);
    else if (g === 'dice') diceStop(roomId, user);
    else if (g === 'cricket') cricketStop(roomId, user);
    else if (g) stopSuiteGame(roomId, user);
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
