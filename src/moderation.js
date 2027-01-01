// AutoMod — a self-contained heuristic engine (no external API) that scores
// each chat message for abuse and spam, then escalates warn -> mute -> kick.
import { dropRoomEverywhere } from './held.js';
import { db, getSetting } from './db.js';
import { io } from './realtime.js';
import { botWhisper } from './bot.js';
import { isStaff } from './perms.js';
import { blockedWords } from './safety.js';

// Abuse wordlist — English profanity + romanized Nepali slang. Used purely for
// defensive filtering of chat. Token-matched (and de-spaced for 4+ letters).
const ABUSE = [
  // English
  'fuck', 'fucker', 'motherfucker', 'shit', 'bitch', 'bastard', 'asshole',
  'dick', 'pussy', 'cunt', 'slut', 'whore', 'retard', 'faggot', 'nigger',
  'wanker', 'prick',
  // Romanized Nepali slang
  'muji', 'mujo', 'muiji', 'machikne', 'machikni', 'randi', 'raand', 'rand',
  'lado', 'laado', 'lauda', 'laudo', 'puti', 'puuti', 'gandu', 'gaandu',
  'chikne', 'chikni', 'chikeko', 'chik', 'bhalu', 'kanjar', 'jhATa', 'jhata',
];
const ABUSE_SET = new Set(ABUSE);
const ABUSE_LONG = ABUSE.filter((w) => w.length >= 4);

// Normalise for matching: lowercase, strip accents/symbols, collapse repeats.
function normalize(t) {
  return String(t)
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
}

export function detectAbuse(content) {
  const norm = normalize(content);
  const tokens = norm.split(/\s+/);
  for (const tok of tokens) if (ABUSE_SET.has(tok)) return tok;
  // Catch spaced-out evasion ("f u c k") for longer words.
  const compact = norm.replace(/\s+/g, '');
  for (const w of ABUSE_LONG) if (compact.includes(w)) return w;
  // Words and phrases the team added in the admin panel, matched whole (any script).
  const plain = ` ${String(content).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
  for (const w of blockedWords()) if (plain.includes(` ${w} `)) return w;
  return null;
}

// Per-user recent-message buffer (flood/repeat) and strike counter (decays).
const recent = new Map();
const strikes = new Map();

// Prune stale AutoMod state every 5 minutes so RAM stays bounded under high concurrency.
setInterval(() => {
  const now = Date.now();
  for (const [uid, buf] of recent.entries()) {
    const fresh = buf.filter((m) => now - m.t < 15000);
    if (fresh.length) recent.set(uid, fresh);
    else recent.delete(uid);
  }
  for (const [uid, s] of strikes.entries()) {
    if (now - s.last > 35 * 60000) strikes.delete(uid);
  }
}, 5 * 60 * 1000).unref();

function detectSpam(userId, content) {
  if ((content.match(/https?:\/\//gi) || []).length >= 5) return 'posting too many links';
  return null;
}

function addStrike(userId) {
  const s = strikes.get(userId) || { count: 0, last: 0 };
  if (Date.now() - s.last > 30 * 60000) s.count = 0; // good behaviour resets strikes
  s.count++;
  s.last = Date.now();
  strikes.set(userId, s);
  return s.count;
}

function mute(roomId, userId, minutes) {
  const until = new Date(Date.now() + minutes * 60000).toISOString();
  db.prepare('UPDATE room_members SET is_muted = 1, muted_until = ? WHERE room_id = ? AND user_id = ?').run(until, roomId, userId);
  io?.to(`user:${userId}`).emit('room:muted', { roomId, until });
}
function kick(roomId, userId) {
  db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(roomId, userId);
  dropRoomEverywhere(userId, roomId);
  io?.to(`user:${userId}`).emit('room:kicked', { roomId });
}

function enforce(roomId, user, reason, n) {
  if (n === 1) {
    botWhisper(roomId, user.id, `⚠️ Warning (1/3): Please stop — ${reason}. (Only visible to you)`);
  } else if (n === 2) {
    mute(roomId, user.id, 5);
    botWhisper(roomId, user.id, `🔇 Warning (2/3): You were muted for 5 min for ${reason}.`);
  } else if (n === 3) {
    mute(roomId, user.id, 30);
    botWhisper(roomId, user.id, `🔇 Warning (3/3): You were muted for 30 min for ${reason}. One more and you will be removed.`);
  } else {
    botWhisper(roomId, user.id, `👢 You were removed from the room by AutoMod for repeated ${reason}.`);
    kick(roomId, user.id);
  }
}

// Returns true if the message should be BLOCKED (and was acted on).
export function moderate({ roomId, user, content, room }) {
  if (getSetting('automod_enabled', '1') !== '1') return false;
  if (user.is_bot || isStaff(user) || room?.owner_id === user.id) return false;

  const abuse = detectAbuse(content);
  const spam = abuse ? null : detectSpam(user.id, content);
  if (!abuse && !spam) return false;

  const reason = abuse ? 'abusive language' : spam;
  enforce(roomId, user, reason, addStrike(user.id));
  return true;
}
