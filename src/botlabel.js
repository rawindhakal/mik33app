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

/** Which game a room is for ('lowcard' | 'cricket' | 'teenpatti'), or null. Game Arena, Baccarat and plain rooms have no !start game. */
export function roomStartGame(roomId) {
  const r = db.prepare('SELECT name, slug FROM rooms WHERE id = ?').get(Number(roomId));
  if (!r) return null;
  const hay = `${r.slug} ${r.name}`.toLowerCase();
  if (/big-game|big game/.test(hay)) return 'lowcard'; // Big Game: bid between rounds, min 20,000
  if (/lowcard/.test(hay)) return 'lowcard';
  if (/cricket/.test(hay)) return 'cricket';
  if (/teenpatti|teen-patti|teen patti/.test(hay)) return 'teenpatti';
  return null;
}

/** Smallest bid a player can open any game with (Big Game has its own, higher minimum). */
export const MIN_START_BID = 200;
