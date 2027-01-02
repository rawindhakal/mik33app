// Small checks the rest of the server asks on the way through: maintenance, feature switches,
// forced updates, blocked devices and what may be said in a chatroom. Keep this module light.
import { db, getSetting } from './db.js';
import { isStaff } from './perms.js';

export const FEATURES = {
  live: 'Live video', stories: 'Stories', posts: 'Posting', events: 'Events', games: 'Games', market: 'Store and gifts',
};
export const featureOn = (name) => getSetting(name === 'live' ? 'live_enabled' : `feature_${name}`, '1') !== '0';

export const maintenance = () => ({
  on: getSetting('maintenance_on', '0') === '1',
  message: getSetting('maintenance_message', '') || 'mivoo is being updated. Please try again in a little while.',
});
export const blockedByMaintenance = (user) => (maintenance().on && !isStaff(user) ? maintenance().message : '');

export const appStatus = () => ({
  maintenance: maintenance(),
  minBuild: Number(getSetting('min_build', '0')) || 0,
  features: Object.fromEntries(Object.keys(FEATURES).map((k) => [k, featureOn(k)])),
  safetyEmail: getSetting('safety_email', ''),
  deletionDays: Math.max(7, Number(getSetting('deletion_grace_days', '7')) || 7),
});

// Writes under these paths stop when their feature is switched off. Reading still works.
const GATES = [['/stories', 'stories'], ['/events', 'events'], ['/funzone', 'games'], ['/store', 'market'], ['/buzz', 'posts']];
export function featureGate(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const gate = GATES.find(([p]) => req.path === p || req.path.startsWith(`${p}/`));
  // On the feed only a new post is stopped; likes, comments and reports carry on.
  if (!gate || (gate[1] === 'posts' && req.path !== '/buzz' && req.path !== '/buzz/')) return next();
  if (featureOn(gate[1])) return next();
  res.status(403).json({ error: `${FEATURES[gate[1]]} is turned off right now.`, code: 'FEATURE_OFF' });
}

// --- Devices and addresses that may not open new accounts --------------------------------------
export const deviceIdOf = (req) => String(req.headers['x-device-id'] || req.body?.client?.deviceId || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64);
export const isBlockedId = (kind, value) => !!value && !!db.prepare('SELECT 1 FROM blocked_ids WHERE kind = ? AND value = ?').get(kind, value);

// --- Chatrooms --------------------------------------------------------------------------------
const lastSaid = new Map(); // `${roomId}:${userId}` -> time
setInterval(() => { const old = Date.now() - 3600000; for (const [k, t] of lastSaid) if (t < old) lastSaid.delete(k); }, 600000).unref?.();

export function hasLink(text) {
  return /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|net|org|io|me|xyz|top|ru|cn|np|in|ly|gg|app|link|shop|site)\b)/i.test(String(text));
}
const blockedDomains = () => {
  try { return JSON.parse(getSetting('blocked_domains', '[]') || '[]'); } catch { return []; }
};

// Why this message may not be sent, or '' if it may. `room` is null for live chat.
export function linkProblem(user, text) {
  if (isStaff(user) || !hasLink(text)) return '';
  const low = String(text).toLowerCase();
  if (blockedDomains().some((d) => low.includes(d))) return 'That link is not allowed here.';
  const min = Number(getSetting('link_min_level', '0')) || 0;
  return (user.level || 1) < min ? `You can send links from level ${min}.` : '';
}

export function roomProblem(room, user, text) {
  if (isStaff(user) || room.owner_id === user.id) return '';
  if (room.locked) return 'This room is locked. Only moderators can write.';
  const link = linkProblem(user, text);
  if (link) return link;
  if (room.slow_seconds > 0) {
    const key = `${room.id}:${user.id}`;
    const wait = Math.ceil(((lastSaid.get(key) || 0) + room.slow_seconds * 1000 - Date.now()) / 1000);
    if (wait > 0) return `Slow mode is on. Wait ${wait}s.`;
    lastSaid.set(key, Date.now());
  }
  return '';
}

// Throwaway inboxes, used to make accounts by the dozen. The admin can add more.
const THROWAWAY = ['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'getnada.com', 'sharklasers.com', 'maildrop.cc', 'dispostable.com', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'moakt.com'];
const listSetting = (key) => { try { const v = JSON.parse(getSetting(key, '[]')); return Array.isArray(v) ? v : []; } catch { return []; } };
export function blockedEmail(email) {
  const domain = String(email).toLowerCase().split('@')[1] || '';
  return [...THROWAWAY, ...listSetting('blocked_email_domains')].some((d) => domain === d || domain.endsWith(`.${d}`));
}
export const reservedName = (name) => listSetting('reserved_usernames').includes(String(name).toLowerCase());
