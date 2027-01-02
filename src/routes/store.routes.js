import { attributesOf, isVip } from '../roles.js';
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { addCredit, getCredit, awardXp } from '../leveling.js';
import { postBuzz } from '../buzz.js';
import { GIFTS, sendGiftDirect, giftCard, myGifts } from '../gifts.js';
import { writeLimiter } from '../security.js';
import { readFileSync } from 'node:fs';

// Animated sticker packs, drawn by scripts/gen-stickers.py.
export const STICKER_PACKS = JSON.parse(readFileSync(new URL('../stickers.json', import.meta.url), 'utf8'));

// A message may carry one sticker and nothing else, and only from a pack the sender owns.
export function stickerError(userId, content) {
  if (!content.includes('[st:')) return null;
  const match = content.match(/^\[st:([a-z]+)_(\d{1,2})\]$/);
  const pack = match && STICKER_PACKS.find((p) => p.pack === match[1]);
  if (!pack || !pack.items.some((i) => i.id === `${match[1]}_${match[2]}`)) return 'Unknown sticker';
  const owned = isVip({ id: userId }) || db.prepare("SELECT 1 FROM user_items WHERE user_id = ? AND item_type = 'emote_pack' AND item_code = ?")
    .get(userId, pack.code);
  return owned ? null : `Get the ${pack.name} pack in migStore first`;
}

export const storeRouter = Router();

// VIP may wear the frames up to this price without buying them; VIP Plus may wear them all.
const VIP_FRAME_MAX = 600;
function perkFrames(user) {
  const perks = attributesOf(user);
  if (perks.includes('vip_plus')) return FRAMES.map((f) => f.code);
  return perks.includes('vip') ? FRAMES.filter((f) => f.price <= VIP_FRAME_MAX).map((f) => f.code) : [];
}
const bought = (userId, code) => !!db.prepare("SELECT 1 FROM user_items WHERE user_id = ? AND item_type = 'frame' AND item_code = ?").get(userId, code);

// What a membership includes shows as owned, so every client offers it.
function ownedFor(user, owned = getOwned(user.id)) {
  if (!isVip(user)) return owned;
  const packs = [...EMOTE_PACKS, ...STICKER_PACKS].map((p) => p.code);
  return { ...owned, frames: [...new Set([...owned.frames, ...perkFrames(user)])], emotePacks: [...new Set([...owned.emotePacks, ...packs])] };
}

// When a membership ends, a frame that came with it comes off.
export function dropLapsedFrames() {
  for (const u of db.prepare("SELECT * FROM users WHERE perk_frame != ''").all()) {
    if (perkFrames(u).includes(u.perk_frame)) continue;
    db.prepare("UPDATE users SET active_frame = CASE WHEN active_frame = ? THEN '' ELSE active_frame END, perk_frame = '' WHERE id = ?").run(u.perk_frame, u.id);
  }
}

// Permanent Avatar Frames (MigX-inspired, scaled for earned mivooCredit).
export const FRAMES = [
  { code: 'gold',         name: 'Classic Gold',  price: 200,  icon: '🥇', style: 'gold' },
  { code: 'silver',       name: 'Silver Halo',   price: 200,  icon: '⚪', style: 'silver' },
  { code: 'rosegold',     name: 'Rose Gold',     price: 250,  icon: '🌸', style: 'rosegold' },
  { code: 'emerald',      name: 'Emerald',       price: 350,  icon: '💚', style: 'emerald' },
  { code: 'sapphire',     name: 'Sapphire',      price: 350,  icon: '💙', style: 'sapphire' },
  { code: 'ruby',         name: 'Ruby',          price: 350,  icon: '❤️', style: 'ruby' },
  { code: 'laurel',       name: 'Laurel',        price: 450,  icon: '🌿', style: 'laurel' },
  { code: 'hearts',       name: 'Sweet Hearts',  price: 450,  icon: '💕', style: 'hearts' },
  { code: 'neon_cyan',    name: 'Neon Cyan',     price: 600,  icon: '⚡', style: 'neon_cyan' },
  { code: 'neon_pink',    name: 'Neon Pink',     price: 600,  icon: '💗', style: 'neon_pink' },
  { code: 'starlight',    name: 'Starlight',     price: 900,  icon: '✨', style: 'starlight' },
  { code: 'galaxy',       name: 'Galaxy',        price: 900,  icon: '🌌', style: 'galaxy' },
  { code: 'frost',        name: 'Frost',         price: 900,  icon: '❄️', style: 'frost' },
  { code: 'rainbow',      name: 'Rainbow',       price: 1200, icon: '🌈', style: 'rainbow' },
  { code: 'blaze',        name: 'Blaze',         price: 1500, icon: '🔥', style: 'blaze' },
  { code: 'wings',        name: 'Angel Wings',   price: 1800, icon: '🪽', style: 'wings' },
  { code: 'royal_crown',  name: 'Royal Crown',   price: 2500, icon: '👑', style: 'royal_crown' },
];

// Premium Avatar Maker accessories, outfits, pets & scenes.
export const AVATAR_STORE_ITEMS = [
  { code: 'hair:crown',         name: 'Royal Crown Hair',  category: 'Headgear',   price: 400, icon: '👑' },
  { code: 'hair:headphones',    name: 'DJ Headphones',     category: 'Headgear',   price: 200, icon: '🎧' },
  { code: 'outfit:suit_black',  name: 'Executive Suit',    category: 'Outfit',     price: 300, icon: '🤵' },
  { code: 'outfit:trench',      name: 'Detective Trench',  category: 'Outfit',     price: 350, icon: '🧥' },
  { code: 'outfit:superhero',   name: 'Hero Cape Outfit',  category: 'Outfit',     price: 500, icon: '🦸' },
  { code: 'acc:sunglasses',     name: 'Gold Shades',       category: 'Accessory',  price: 150, icon: '🕶️' },
  { code: 'acc:guitar',         name: 'Rock Guitar',       category: 'Music',      price: 350, icon: '🎸' },
  { code: 'acc:dragon',         name: 'Red Baby Dragon',   category: 'Pets',       price: 750, icon: '🐉' },
  { code: 'acc:cat',            name: 'Lucky Cat Pet',     category: 'Pets',       price: 400, icon: '🐱' },
  { code: 'acc:car',            name: 'Sports Car Prop',   category: 'Cars',       price: 900, icon: '🏎️' },
  { code: 'bg:sakura',          name: 'Sakura Blossom',    category: 'Background', price: 300, icon: '🌸' },
  { code: 'bg:night',           name: 'Starry Night',      category: 'Background', price: 300, icon: '🌃' },
];

// Emoticon packs (core classic mivoo packs are free; bonus packs unlockable with mivooCredit).
export const EMOTE_PACKS = [
  { code: 'classic',  name: 'Classic mivoo',     count: 40, price: 0,   icon: '😎', free: true },
  { code: 'alphabet', name: 'Alphabet Shorthand',count: 10, price: 0,   icon: '🔤', free: true },
  { code: 'devil',    name: 'Devil Pack',        count: 9,  price: 0,   icon: '😈', free: true },
  { code: 'love',     name: 'Love & Romance',    count: 14, price: 0,   icon: '💘', free: true },
  { code: 'migbot',   name: 'mivoo Bot Pack',    count: 12, price: 0,   icon: '🤖', free: true },
  { code: 'extra',    name: 'Extra Fun',         count: 20, price: 0,   icon: '🎸', free: true },
  { code: 'festive',  name: 'Festive Party',     count: 16, price: 150, icon: '🎉', free: false },
  { code: 'halloween',name: 'Spooky Night',      count: 12, price: 200, icon: '🎃', free: false },
];

function getOwned(userId) {
  const rows = db.prepare('SELECT item_type, item_code FROM user_items WHERE user_id = ?').all(userId);
  return {
    frames: rows.filter((r) => r.item_type === 'frame').map((r) => r.item_code),
    avatarItems: rows.filter((r) => r.item_type === 'avatar_item').map((r) => r.item_code),
    emotePacks: rows.filter((r) => r.item_type === 'emote_pack').map((r) => r.item_code),
  };
}

storeRouter.get('/catalog', authRequired, (req, res) => {
  const owned = getOwned(req.user.id);
  const gifts = Object.entries(GIFTS).map(([code, g]) => ({ code, ...g }));
  res.json({
    frames: FRAMES,
    avatarItems: AVATAR_STORE_ITEMS,
    emotePacks: EMOTE_PACKS,
    stickerPacks: STICKER_PACKS,
    gifts,
    owned: ownedFor(req.user, owned),
    activeFrame: req.user.active_frame || '',
    vip: isVip(req.user),
    mikCredit: getCredit(req.user.id),
  });
});

storeRouter.post('/buy', authRequired, writeLimiter, (req, res) => {
  const { itemType, itemCode } = req.body || {};
  let item = null;
  if (itemType === 'frame') item = FRAMES.find((x) => x.code === itemCode);
  else if (itemType === 'avatar_item') item = AVATAR_STORE_ITEMS.find((x) => x.code === itemCode);
  else if (itemType === 'emote_pack') item = [...EMOTE_PACKS, ...STICKER_PACKS].find((x) => x.code === itemCode);
  if (!item) return res.status(404).json({ error: 'Item not found' });

  const exists = db.prepare('SELECT 1 FROM user_items WHERE user_id = ? AND item_type = ? AND item_code = ?')
    .get(req.user.id, itemType, itemCode);
  if (exists || item.price === 0) return res.status(409).json({ error: 'You already own this item' });

  if (getCredit(req.user.id) < item.price) {
    return res.status(400).json({ error: `Not enough mivooCredit (need ${item.price})` });
  }

  db.transaction(() => {
    addCredit(req.user.id, -item.price, `store purchase: ${item.name}`);
    db.prepare('INSERT INTO user_items (user_id, item_type, item_code) VALUES (?, ?, ?)')
      .run(req.user.id, itemType, itemCode);
    if (itemType === 'frame') {
      db.prepare('UPDATE users SET active_frame = ? WHERE id = ?').run(itemCode, req.user.id);
    }
  })();

  awardXp(req.user.id, 10, `bought ${item.name}`);
  res.json({ ok: true, mikCredit: getCredit(req.user.id), owned: ownedFor(req.user) });
});

storeRouter.post('/equip-frame', authRequired, (req, res) => {
  const frame = String(req.body?.frame || '');
  const perk = frame && !bought(req.user.id, frame);
  if (perk && !perkFrames(req.user).includes(frame)) return res.status(403).json({ error: 'Buy this frame in the Store first' });
  db.prepare('UPDATE users SET active_frame = ?, perk_frame = ? WHERE id = ?').run(frame, perk ? frame : '', req.user.id);
  res.json({ ok: true, activeFrame: frame });
});

storeRouter.get('/gifts/mine', authRequired, (req, res) => res.json({ gifts: myGifts(req.user.id) }));
storeRouter.get('/gifts/:id', authRequired, (req, res) => {
  const gift = giftCard(req.params.id);
  if (!gift) return res.status(404).json({ error: 'Gift not found' });
  res.json({ gift });
});

// Send a gift from the UI (in-room gift picker or Store).
storeRouter.post('/gift', authRequired, writeLimiter, (req, res) => {
  const { roomId, recipientId, toAll, code, message } = req.body || {};
  const result = sendGiftDirect({
    roomId: roomId ? Number(roomId) : null,
    sender: req.user,
    recipientId,
    toAll: !!toAll,
    code,
    message,
  });
  if (result.error) return res.status(400).json({ error: result.error });
  res.json(result);
});

// --- Daily Activity Rewards (about 1.1M coins/day) + Streak + Spin + Milestones ---
const DAILY_MISSIONS = [
  { code: 'checkin',      title: 'Daily Check-In',     desc: 'Open mivoo and claim your daily coin drop',     target: 1,  reward: 1000,  xp: 30,  icon: '☀️' },
  { code: 'messages_5',   title: 'Chat Starter',       desc: 'Send 5 messages in chatrooms today',            target: 5,  reward: 1500,  xp: 40,  icon: '💬' },
  { code: 'messages_25',  title: 'Active Chatter',     desc: 'Send 25 messages in chatrooms today',           target: 25, reward: 2500, xp: 80,  icon: '🔥' },
  { code: 'games_3',      title: 'Royale Player',      desc: 'Place 3 bets or play 3 room games today',       target: 3,  reward: 2000, xp: 60,  icon: '⚔️' },
  { code: 'games_10',     title: 'High Roller',        desc: 'Play 10 Royale Battle or room game rounds',     target: 10, reward: 3000, xp: 100, icon: '🏆' },
  { code: 'gifts_1',      title: 'Gift Giver',         desc: 'Send 1 virtual gift in any room today',         target: 1,  reward: 2000, xp: 50,  icon: '🎁' },
  { code: 'buzz_1',       title: 'Buzz & Social',      desc: 'Post a Buzz or like 3 Buzz posts today',        target: 1,  reward: 2000, xp: 50,  icon: '⚡' },
  { code: 'story_1',      title: 'Share a Story',      desc: 'Post a 24-hour story for your friends',         target: 1,  reward: 1000,  xp: 30,  icon: '📸' },
  { code: 'grand_chest',  title: 'Daily Grand Chest',  desc: 'Complete 5 daily activity missions today',      target: 5,  reward: 6000, xp: 200, icon: '👑' },
];

const STREAK_LADDER = [500, 1000, 2000, 3000, 4000, 6000, 10000];

const SPIN_PRIZES = [
  { amount: 500,   label: '500',         weight: 28 },
  { amount: 1000,  label: '1k',          weight: 26 },
  { amount: 1500,  label: '1.5k',        weight: 18 },
  { amount: 2000,  label: '2k',          weight: 13 },
  { amount: 3000,  label: '3k',          weight: 8 },
  { amount: 5000,  label: '5k 🔥',       weight: 5 },
  { amount: 10000, label: '10k 👑',      weight: 2 },
];

const MILESTONES = [
  { code: 'ms_profile',   title: 'Complete Profile',  desc: 'Set your gender & birthday or upload a photo', target: 1,  reward: 2000, xp: 60,  icon: '📸' },
  { code: 'ms_friends3',  title: 'Social Butterfly',  desc: 'Have 3 accepted friends on mivoo',             target: 3,  reward: 3000, xp: 80,  icon: '👥' },
  { code: 'ms_first_win', title: 'First Victory',     desc: 'Win at least 1 chatroom game',                 target: 1,  reward: 4000, xp: 100, icon: '🥇' },
  { code: 'ms_lvl5',      title: 'Rising Star',       desc: 'Reach mivoo Level 5',                          target: 5,  reward: 5000, xp: 120, icon: '⭐' },
  { code: 'ms_lvl10',     title: 'mivoo VIP',         desc: 'Reach mivoo Level 10',                         target: 10, reward: 10000, xp: 250, icon: '💎' },
];

function ensureDailyStreakTouch(userId) {
  const today = new Date().toISOString().slice(0, 10);
  const u = db.prepare('SELECT id, last_login, login_streak, level, gender, dob, avatar, username FROM users WHERE id = ?').get(userId);
  if (!u) return { today, streak: 1, user: null };
  let streak = u.login_streak || 1;
  if (u.last_login !== today) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    streak = u.last_login === yesterday ? (u.login_streak || 0) + 1 : 1;
    db.prepare('UPDATE users SET last_login = ?, login_streak = ? WHERE id = ?').run(today, streak, userId);
  }
  return { today, streak, user: u };
}

function todayProgress(userId) {
  const { today, streak, user } = ensureDailyStreakTouch(userId);
  const msgs = db.prepare("SELECT COUNT(*) c FROM messages WHERE user_id = ? AND date(created_at) = date('now')").get(userId).c;
  const gifts = db.prepare("SELECT COUNT(*) c FROM gifts WHERE sender_id = ? AND date(created_at) = date('now')").get(userId).c;
  const gameLogs = db.prepare(
    "SELECT COUNT(*) c FROM credit_log WHERE user_id = ? AND date(created_at) = date('now') AND (reason LIKE '%entry%' OR reason LIKE 'funzone:%' OR reason LIKE '%bet%' OR reason LIKE '%win%' OR reason LIKE 'royalebattle%')"
  ).get(userId).c;
  let buzzPosts = 0;
  let buzzLikes = 0;
  try {
    buzzPosts = db.prepare("SELECT COUNT(*) c FROM buzz_feed WHERE actor_id = ? AND kind = 'post' AND date(created_at) = date('now')").get(userId).c;
    buzzLikes = db.prepare("SELECT COUNT(*) c FROM buzz_likes WHERE user_id = ? AND date(created_at) = date('now')").get(userId).c;
  } catch {}
  const buzzDone = buzzPosts >= 1 || buzzLikes >= 3 ? 1 : 0;

  const claimedToday = new Set(
    db.prepare('SELECT reward_type FROM daily_claims WHERE user_id = ? AND claim_date = ?')
      .all(userId, today)
      .map((r) => r.reward_type)
  );
  const claimedMilestones = new Set(
    db.prepare("SELECT reward_type FROM daily_claims WHERE user_id = ? AND claim_date = 'milestone'")
      .all(userId)
      .map((r) => r.reward_type)
  );

  const rawProg = {
    checkin: 1,
    messages_5: msgs,
    messages_25: msgs,
    games_3: gameLogs,
    games_10: gameLogs,
    gifts_1: gifts,
    buzz_1: buzzDone,
    story_1: db.prepare("SELECT COUNT(*) c FROM stories WHERE user_id = ? AND date(created_at) = date('now')").get(userId).c,
  };
  const completedBaseCount = DAILY_MISSIONS
    .filter((m) => m.code !== 'grand_chest')
    .filter((m) => (rawProg[m.code] || 0) >= m.target).length;
  rawProg.grand_chest = completedBaseCount;

  const missions = DAILY_MISSIONS.map((m) => {
    const progress = Math.min(m.target, rawProg[m.code] || 0);
    const claimed = claimedToday.has(m.code);
    const ready = progress >= m.target && !claimed;
    return { ...m, progress, ready, done: ready, claimed };
  });

  // 7-day streak bonus
  const streakDay = ((streak - 1) % 7) + 1;
  const streakReward = STREAK_LADDER[streakDay - 1];
  const streakClaimed = claimedToday.has('streak_bonus');

  // Lucky spin
  const spinRow = db.prepare("SELECT amount FROM daily_claims WHERE user_id = ? AND claim_date = ? AND reward_type = 'lucky_spin'").get(userId, today);
  const spinClaimed = !!spinRow;

  // Milestones
  const friendsCount = db.prepare("SELECT COUNT(*) c FROM friendships WHERE (requester_id = ? OR addressee_id = ?) AND status = 'accepted'").get(userId, userId).c;
  const totalWins = (db.prepare('SELECT COALESCE(SUM(wins),0) c FROM game_stats WHERE user_id = ?').get(userId)?.c || 0)
    + (db.prepare('SELECT COALESCE(SUM(wins),0) c FROM lowcard_stats WHERE user_id = ?').get(userId)?.c || 0);
  let hasPhoto = false;
  try { hasPhoto = JSON.parse(user?.avatar || '{}')?.type === 'image'; } catch {}
  const profileOk = (user?.gender && user?.dob) || hasPhoto ? 1 : 0;

  const msProg = {
    ms_profile: profileOk,
    ms_friends3: friendsCount,
    ms_first_win: totalWins >= 1 ? 1 : 0,
    ms_lvl5: user?.level || 1,
    ms_lvl10: user?.level || 1,
  };
  const milestones = MILESTONES.map((m) => {
    const progress = Math.min(m.target, msProg[m.code] || 0);
    const claimed = claimedMilestones.has(m.code);
    const ready = progress >= m.target && !claimed;
    return { ...m, progress, ready, done: ready, claimed };
  });

  const dailyMax = DAILY_MISSIONS.reduce((s, m) => s + m.reward, 0); // 22,000
  const dailyClaimed = missions.filter((m) => m.claimed).reduce((s, m) => s + m.reward, 0);
  const readyCount = missions.filter((m) => m.ready).length
    + (streakClaimed ? 0 : 1)
    + (spinClaimed ? 0 : 1)
    + milestones.filter((m) => m.ready).length;

  return {
    today,
    dailyMax,
    dailyClaimed,
    readyCount,
    streak: {
      days: streak,
      dayInCycle: streakDay,
      reward: streakReward,
      claimed: streakClaimed,
      ladder: STREAK_LADDER,
    },
    spin: {
      claimed: spinClaimed,
      lastWin: spinRow?.amount || 0,
      prizes: SPIN_PRIZES.map((p) => ({ amount: p.amount, label: p.label })),
    },
    missions,
    milestones,
  };
}

storeRouter.get('/rewards', authRequired, (req, res) => {
  res.json(todayProgress(req.user.id));
});

storeRouter.post('/rewards/claim', authRequired, writeLimiter, (req, res) => {
  const code = String(req.body?.code || '');
  const state = todayProgress(req.user.id);

  // 1. Streak Bonus
  if (code === 'streak_bonus') {
    if (state.streak.claimed) return res.status(409).json({ error: 'Daily streak bonus already claimed today' });
    db.prepare('INSERT INTO daily_claims (user_id, claim_date, reward_type, amount) VALUES (?, ?, ?, ?)')
      .run(req.user.id, state.today, 'streak_bonus', state.streak.reward);
    const mikCredit = addCredit(req.user.id, state.streak.reward, `daily streak day ${state.streak.dayInCycle}`);
    const xp = 35 + state.streak.dayInCycle * 10;
    awardXp(req.user.id, xp, `daily streak day ${state.streak.dayInCycle}`);
    return res.json({ ok: true, reward: state.streak.reward, xp, mikCredit, ...todayProgress(req.user.id) });
  }

  // 2. Claim All Ready Daily Missions + Streak + Milestones
  if (code === 'claim_all') {
    let totalCoins = 0;
    let totalXp = 0;
    let count = 0;
    for (const m of state.missions) {
      if (!m.ready) continue;
      const ins = db.prepare('INSERT OR IGNORE INTO daily_claims (user_id, claim_date, reward_type, amount) VALUES (?, ?, ?, ?)')
        .run(req.user.id, state.today, m.code, m.reward);
      if (ins.changes > 0) { totalCoins += m.reward; totalXp += m.xp; count++; }
    }
    if (!state.streak.claimed) {
      const ins = db.prepare('INSERT OR IGNORE INTO daily_claims (user_id, claim_date, reward_type, amount) VALUES (?, ?, ?, ?)')
        .run(req.user.id, state.today, 'streak_bonus', state.streak.reward);
      if (ins.changes > 0) { totalCoins += state.streak.reward; totalXp += 35 + state.streak.dayInCycle * 10; count++; }
    }
    for (const ms of state.milestones) {
      if (!ms.ready) continue;
      const ins = db.prepare("INSERT OR IGNORE INTO daily_claims (user_id, claim_date, reward_type, amount) VALUES (?, 'milestone', ?, ?)")
        .run(req.user.id, ms.code, ms.reward);
      if (ins.changes > 0) { totalCoins += ms.reward; totalXp += ms.xp; count++; }
    }
    if (count === 0) return res.status(400).json({ error: 'No ready rewards to claim right now' });
    const mikCredit = addCredit(req.user.id, totalCoins, `daily rewards bundle (${count})`);
    awardXp(req.user.id, totalXp, `daily rewards bundle (${count})`);
    return res.json({ ok: true, reward: totalCoins, xp: totalXp, count, mikCredit, ...todayProgress(req.user.id) });
  }

  // 3. One-time Milestone Reward
  const ms = state.milestones.find((x) => x.code === code);
  if (ms) {
    if (ms.claimed) return res.status(409).json({ error: 'Milestone already claimed' });
    if (!ms.ready) return res.status(400).json({ error: 'Milestone not completed yet' });
    db.prepare("INSERT INTO daily_claims (user_id, claim_date, reward_type, amount) VALUES (?, 'milestone', ?, ?)")
      .run(req.user.id, ms.code, ms.reward);
    const mikCredit = addCredit(req.user.id, ms.reward, `milestone: ${ms.title}`);
    awardXp(req.user.id, ms.xp, `milestone: ${ms.title}`);
    return res.json({ ok: true, reward: ms.reward, xp: ms.xp, mikCredit, ...todayProgress(req.user.id) });
  }

  // 4. Daily Activity Mission
  const m = state.missions.find((x) => x.code === code);
  if (!m) return res.status(404).json({ error: 'Unknown reward' });
  if (m.claimed) return res.status(409).json({ error: 'Already claimed today' });
  if (!m.ready) return res.status(400).json({ error: 'Mission not completed yet' });

  db.prepare('INSERT INTO daily_claims (user_id, claim_date, reward_type, amount) VALUES (?, ?, ?, ?)')
    .run(req.user.id, state.today, code, m.reward);
  const mikCredit = addCredit(req.user.id, m.reward, `daily activity: ${m.title}`);
  awardXp(req.user.id, m.xp, `daily activity: ${m.title}`);
  res.json({ ok: true, reward: m.reward, xp: m.xp, mikCredit, ...todayProgress(req.user.id) });
});

storeRouter.post('/rewards/spin', authRequired, writeLimiter, (req, res) => {
  const state = todayProgress(req.user.id);
  if (state.spin.claimed) return res.status(409).json({ error: 'You already used your free Daily Lucky Spin today!' });

  const totalWeight = SPIN_PRIZES.reduce((s, p) => s + p.weight, 0);
  let r = Math.random() * totalWeight;
  let picked = SPIN_PRIZES[0];
  for (const p of SPIN_PRIZES) {
    r -= p.weight;
    if (r <= 0) { picked = p; break; }
  }

  db.prepare('INSERT INTO daily_claims (user_id, claim_date, reward_type, amount) VALUES (?, ?, ?, ?)')
    .run(req.user.id, state.today, 'lucky_spin', picked.amount);
  const mikCredit = addCredit(req.user.id, picked.amount, `daily lucky spin (${picked.label})`);
  awardXp(req.user.id, 40, 'daily lucky spin');

  if (picked.amount >= 250000) {
    postBuzz({
      kind: 'game',
      actor: req.user,
      icon: '🎡',
      headline: `@${req.user.username} hit ${picked.amount.toLocaleString()} coins on the Daily Lucky Spin!`,
      detail: 'Free Daily Lucky Spin Jackpot',
      amount: picked.amount,
    });
  }
  res.json({ ok: true, prize: picked, reward: picked.amount, mikCredit, ...todayProgress(req.user.id) });
});
