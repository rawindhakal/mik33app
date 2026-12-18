// What the platform BOT is called in a given room: the game's name in game rooms ("LowCard BOT"),
// otherwise the room's own name, so command replies read as the room talking.
import { db } from './db.js';

const GAME_BOTS = [
  [/lowcard|big-game|big game/, 'LowCard BOT'],
  [/cricket/, 'Cricket BOT'],
  [/baccarat/, 'Baccarat BOT'],
  [/teenpatti|teen-patti|teen patti/, 'Teen Patti BOT'],
  [/royale|game arena/, 'Game Arena BOT'],
];

const cache = new Map(); // roomId -> { label, game, t }
export function roomBotInfo(roomId) {
  const id = Number(roomId);
  const hit = cache.get(id);
  if (hit && Date.now() - hit.t < 60_000) return hit;
  const r = db.prepare('SELECT name, slug FROM rooms WHERE id = ?').get(id);
  let info = { label: 'BOT', game: false, t: Date.now() };
  if (r) {
    const hay = `${r.slug} ${r.name}`.toLowerCase();
    const g = GAME_BOTS.find(([re]) => re.test(hay));
    info = g ? { label: g[1], game: true, t: Date.now() } : { label: r.name || 'BOT', game: false, t: Date.now() };
  }
  cache.set(id, info);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return info;
}
export const botLabel = (roomId) => roomBotInfo(roomId).label;

/** Game rooms always list their game's BOT as a participant, so they never look empty. */
export function gameBotParticipant(roomId) {
  const info = roomBotInfo(roomId);
  if (!info.game) return null;
  const bot = db.prepare('SELECT id FROM users WHERE is_bot = 1 ORDER BY id LIMIT 1').get();
  return {
    id: bot?.id || 0, username: info.label, displayName: info.label, avatar: {}, activeFrame: '', level: 1,
    role: 'user', status: 'online', isMerchant: false, isBot: true, roomRole: 'member',
  };
}
