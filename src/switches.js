// Small checks the rest of the server asks on the way through: maintenance, feature switches,
// forced updates, blocked devices and what may be said in a chatroom. Keep this module light.
import { isNewUser, LINK_WAIT } from './roles.js';
import { db, getSetting } from './db.js';
import { isStaff } from './perms.js';

// Everything the admin can switch off, grouped as the Features page shows it.
// [key, label, what turning it off does]
export const FEATURE_GROUPS = [
  ['Social', [
    ['posts', 'New posts', 'Nobody can publish a post. The feed can still be read.'],
    ['comments', 'Comments', 'No new comments on posts.'],
    ['reposts', 'Reposts and sharing', 'Posts cannot be reposted or shared.'],
    ['stories', 'Stories', 'No new stories, views or replies.'],
    ['live', 'Live video', 'Nobody can go live or join a live.'],
    ['events', 'Events and tickets', 'No new events, tickets or check-ins.'],
    ['places', 'Adding places', 'People cannot add a new place for check-ins.'],
    ['nearby', 'People nearby', 'The list of people around you is closed.'],
    ['buzzbeam', 'BuzzBeam', 'Finding and buzzing nearby friends is closed.'],
    ['search', 'Search and trending', 'Discover search and trending tags are closed.'],
    ['leaderboards', 'Leaderboards', 'Rankings are hidden.'],
    ['clans', 'Clans', 'No creating, joining or leaving clans.'],
    ['confessions', 'Confessions', 'No new confessions or hearts.'],
    ['qa', 'Profile questions', 'No new questions or answers on profiles.'],
  ]],
  ['Chat', [
    ['chatrooms', 'Public chatrooms', 'Nobody can join or write in a chatroom.'],
    ['dms', 'Private messages', 'No new private chats or messages.'],
    ['chat_photos', 'Photos in chat', 'Pictures cannot be sent in chats.'],
    ['stickers', 'My stickers', 'Custom stickers cannot be made or sent.'],
    ['video_upload', 'Video uploads', 'Videos cannot be uploaded.'],
    ['translate', 'Translate', 'Message translation is closed.'],
    ['user_rooms', 'Users can create chatrooms', 'Only staff can make rooms.'],
  ]],
  ['Credits and store', [
    ['transfer', 'Credit transfer', 'Nobody can send mivooCredit to another account.'],
    ['gifts', 'Gifts', 'No gifts in chat, live or on profiles.'],
    ['post_tips', 'Tips on posts', 'Posts cannot be tipped.'],
    ['market', 'Store', 'Frames, emote packs and market items cannot be bought or equipped.'],
    ['rewards', 'Daily rewards and spin', 'Daily claims and the lucky spin are closed.'],
    ['season_pass', 'Season pass', 'Pass rewards cannot be claimed or upgraded.'],
    ['lucky_draw', 'Lucky draw', 'No new draw tickets.'],
    ['collectibles', 'Collectibles', 'No minting, listing or buying.'],
    ['referrals', 'Invite rewards', 'Referral codes cannot be redeemed.'],
    ['entry_fx', 'Room entry effects', 'Entry effects cannot be bought or changed.'],
  ]],
  ['Games', [
    ['games', 'All games', 'Master switch: turns off every game below.'],
    ['lowcard', 'LowCard', 'Chatroom game, including the Big Game.'],
    ['dice', 'Dice', 'Chatroom game.'],
    ['teenpatti', 'Teen Patti', 'Chatroom game.'],
    ['royalebattle', 'Royale Battle', 'The round-the-clock arena.'],
    ['cricket', 'Cricket', 'Chatroom game.'],
    ['baccarat', 'Baccarat', 'The Speed Baccarat table.'],
    ['flappy', 'Flappy Run', 'Chatroom game.'],
    ['crash', 'Live Crash', 'Game Lounge.'],
    ['duels', 'Duels (incl. Ludo, Bagh-Chal)', 'One-on-one games.'],
    ['candyrush', 'Candy Rush', 'Game Lounge.'],
    ['mines', 'Mines', 'Game Lounge.'],
    ['blackjack', 'Blackjack', 'Game Lounge.'],
    ['coinflip', 'Heads or Tails', 'Game Lounge.'],
    ['plinko', 'Plinko', 'Game Lounge.'],
    ['limbo', 'Limbo', 'Game Lounge.'],
    ['keno', 'Keno', 'Game Lounge.'],
    ['luckyrange', 'Lucky Range', 'Game Lounge.'],
    ['wordle', 'Daily Word', 'Brain game.'],
    ['trivia', 'Trivia Blitz', 'Brain game.'],
    ['reaction', 'Reaction Race', 'Brain game.'],
  ]],
  ['Accounts', [
    ['signup', 'New sign-ups', 'No new accounts can be made.'],
    ['find_contacts', 'Find friends from contacts', 'Phone contact matching is closed.'],
    ['whatsapp', 'WhatsApp verification', 'Numbers cannot be verified over WhatsApp.'],
    ['bots', 'Community bots', 'The automated accounts stop.'],
  ]],
];
export const FEATURES = Object.fromEntries(FEATURE_GROUPS.flatMap(([, list]) => list.map(([key, label]) => [key, label])));
export const GAME_KEYS = FEATURE_GROUPS.find(([name]) => name === 'Games')[1].map(([key]) => key).filter((k) => k !== 'games');

// Switches that already had their own setting before this list existed.
const SETTING = { live: 'live_enabled', signup: 'registration_open', user_rooms: 'user_rooms_open', bots: 'bots_enabled' };
export const settingKey = (name) => SETTING[name] || `feature_${name}`;
const switchedOn = (name) => getSetting(settingKey(name), name === 'user_rooms' ? '0' : '1') !== '0';
export const featureOn = (name) => switchedOn(name) && (!GAME_KEYS.includes(name) || switchedOn('games'));
export const featureStates = () => Object.fromEntries(Object.keys(FEATURES).map((k) => [k, featureOn(k)]));
export const offMessage = (name) => `${FEATURES[name] || 'This feature'} is turned off right now.`;

export const maintenance = () => ({
  on: getSetting('maintenance_on', '0') === '1',
  message: getSetting('maintenance_message', '') || 'mivoo is being updated. Please try again in a little while.',
});
export const blockedByMaintenance = (user) => (maintenance().on && !isStaff(user) ? maintenance().message : '');

export const appStatus = () => ({
  maintenance: maintenance(),
  minBuild: Number(getSetting('min_build', '0')) || 0,
  features: featureStates(),
  safetyEmail: getSetting('safety_email', ''),
  deletionDays: Math.max(7, Number(getSetting('deletion_grace_days', '7')) || 7),
});

// Requests that stop when their feature is off: [feature, path, applies to reading too].
// Reading otherwise still works, and money already staked can still be cashed out.
const GATES = [
  ['posts', /^\/buzz\/?$/], ['comments', /^\/buzz\/\d+\/comments\/?$/], ['reposts', /^\/buzz\/\d+\/(repost|share)\/?$/],
  ['post_tips', /^\/buzz\/\d+\/tip\/?$/], ['stories', /^\/stories(\/|$)/], ['events', /^\/events(\/|$)/], ['places', /^\/places\/?$/],
  ['nearby', /^\/users\/discover\/nearby/, true], ['buzzbeam', /^\/beam\/(scan|buzz)(\/|$)/],
  ['search', /^\/discover\/(search|suggest|trending)/, true], ['leaderboards', /^\/(community\/leaderboards|users\/board\/)/, true],
  ['clans', /^\/engage\/clans(\/|$)/], ['confessions', /^\/engage\/confessions(\/\d+\/heart|\/?$)/], ['qa', /^\/engage\/qa(\/|$)/],
  ['season_pass', /^\/engage\/pass(\/|$)/], ['lucky_draw', /^\/engage\/draw(\/|$)/], ['collectibles', /^\/engage\/collectibles(\/|$)/],
  ['referrals', /^\/engage\/referral(\/|$)/], ['dms', /^\/rooms\/dm\/?$/], ['chatrooms', /^\/rooms\/\d+\/join\/?$/],
  ['stickers', /^\/extras\/stickers\/?$/], ['video_upload', /^\/extras\/video/], ['translate', /^\/extras\/translate/],
  ['entry_fx', /^\/extras\/entry-fx(\/|$)/], ['transfer', /^\/credits\/transfer/], ['market', /^\/(store\/(buy|equip-frame)|merchant\/)/],
  ['gifts', /^\/store\/gift\/?$/], ['rewards', /^\/store\/rewards\//], ['find_contacts', /^\/friends\/(contacts|phone)\/?$/],
  ['whatsapp', /^\/whatsapp\/start/], ['crash', /^\/funzone\/crash/], ['coinflip', /^\/funzone\/coinflip/],
  ['luckyrange', /^\/funzone\/luckyrange/], ['limbo', /^\/funzone\/limbo/], ['plinko', /^\/funzone\/plinko/], ['keno', /^\/funzone\/keno/],
  ['mines', /^\/funzone\/mines\/start/], ['blackjack', /^\/funzone\/blackjack\/deal/], ['candyrush', /^\/funzone\/candyrush/],
  ['wordle', /^\/brain\/wordle/], ['trivia', /^\/brain\/trivia\/start/], ['reaction', /^\/brain\/reaction\/start/],
];
export function featureGate(req, res, next) {
  const reading = req.method === 'GET' || req.method === 'HEAD';
  const gate = GATES.find(([, path, always]) => (always || !reading) && path.test(req.path));
  if (!gate || featureOn(gate[0])) return next();
  res.status(403).json({ error: offMessage(gate[0]), code: 'FEATURE_OFF' });
}

// Socket events that start something, checked the same way. Chat messages are checked where they are sent.
const EVENT_GATES = {
  'live:start': 'live', 'live:join': 'live', 'live:gift': 'gifts', 'crash:bet': 'crash', 'duel:challenge': 'duels', 'duel:accept': 'duels',
  'baccarat:deal': 'baccarat',
};
export function socketGate([event, ...args], next) {
  const name = EVENT_GATES[event];
  if (!name || featureOn(name)) return next();
  const ack = args[args.length - 1];
  if (typeof ack === 'function') ack({ error: offMessage(name), code: 'FEATURE_OFF' });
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
  if (isNewUser(user)) return LINK_WAIT();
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
