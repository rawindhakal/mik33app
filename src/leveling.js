import { isVip } from './roles.js';
import { db, getSetting, setSetting } from './db.js';
import { io } from './realtime.js';
import { postBuzz } from './buzz.js';
import { pushAlert } from './alerts.js';
import { applyDelta, transfer, LedgerError } from './ledger.js';

export const MAX_LEVEL = 1000;

// XP needed to climb from `level` to `level + 1`. It grows with every level, so the higher you
// are the more XP the next level costs: L1→2 = 86, L10→11 ≈ 370, L50→51 ≈ 2.8k, L100→101 ≈ 8.6k,
// L500→501 ≈ 162k, L999→1000 ≈ 620k.
// Level pace: 1.25x slower than the first curve. A fully active player (all daily missions, streak,
// spin, login and capped chat/gift/game XP, about 1,100 XP a day) reaches level 100 in roughly one
// year; someone who only drops in now and then climbs much more slowly.
export const LEVEL_PACE = 1.25;

// XP needed to climb from `level` to `level + 1` (grows with the level).
export function xpCostOfLevel(level, pace = LEVEL_PACE) {
  const k = Math.max(1, level);
  return Math.round(pace * (60 + 25 * k + 0.6 * k * k));
}

// Total XP needed to *reach* a given level (sum of the per-level costs below it).
export function xpForLevel(level, pace = LEVEL_PACE) {
  if (level <= 1) return 0;
  const n = level - 1;
  return Math.floor(pace * (60 * n + (25 * n * (n + 1)) / 2 + (0.6 * n * (n + 1) * (2 * n + 1)) / 6));
}

function oldXpForLevel(level) {
  if (level <= 1) return 0;
  return Math.floor(40 * Math.pow(level - 1, 2) + 60 * (level - 1));
}

// One-time: re-express every player's XP on the new curve, keeping their level and how far
// through it they were, so nobody drops a level when the curve gets steeper.
export function migrateXpCurve() {
  if (getSetting('xp_curve_v2', '') === '1') return;
  const users = db.prepare('SELECT id, xp, level FROM users').all();
  const upd = db.prepare('UPDATE users SET xp = ? WHERE id = ?');
  db.transaction(() => {
    for (const u of users) {
      const lvl = Math.max(1, u.level || 1);
      const oldSpan = Math.max(1, oldXpForLevel(lvl + 1) - oldXpForLevel(lvl));
      const frac = Math.min(0.999, Math.max(0, ((u.xp || 0) - oldXpForLevel(lvl)) / oldSpan));
      upd.run(xpForLevel(lvl, 1) + Math.floor(frac * xpCostOfLevel(lvl, 1)), u.id);
    }
  })();
  setSetting('xp_curve_v2', '1');
}

// v3: the curve got slower. Everybody keeps their level and their progress inside that level.
export function migrateXpPace() {
  if (getSetting('xp_curve_v3', '') === '1') return;
  const users = db.prepare('SELECT id, xp, level FROM users').all();
  const upd = db.prepare('UPDATE users SET xp = ? WHERE id = ?');
  db.transaction(() => {
    for (const u of users) {
      const lvl = Math.max(1, u.level || 1);
      const oldBase = xpForLevel(lvl, 1);
      const frac = Math.min(0.999, Math.max(0, ((u.xp || 0) - oldBase) / Math.max(1, xpCostOfLevel(lvl, 1))));
      upd.run(xpForLevel(lvl) + Math.floor(frac * xpCostOfLevel(lvl)), u.id);
    }
  })();
  setSetting('xp_curve_v3', '1');
}

// Resolve a level from a total XP amount (capped at MAX_LEVEL).
export function levelFromXp(xp) {
  let lvl = 1;
  while (lvl < MAX_LEVEL && xp >= xpForLevel(lvl + 1)) lvl++;
  return lvl;
}

// Progress info for the UI.
export function levelProgress(xp) {
  const level = levelFromXp(xp);
  const curBase = xpForLevel(level);
  const nextBase = level >= MAX_LEVEL ? curBase : xpForLevel(level + 1);
  const span = Math.max(1, nextBase - curBase);
  return {
    level,
    xp,
    intoLevel: xp - curBase,
    neededForNext: nextBase - curBase,
    percent: level >= MAX_LEVEL ? 100 : Math.floor(((xp - curBase) / span) * 100),
  };
}

// A room's concurrent-member capacity, derived from its creator's level.
// Higher-level creators can host bigger rooms (5 slots per level, 10–1000).
export function capacityForLevel(level) {
  return Math.max(10, Math.min(1000, 10 + level * 5));
}

// Feature unlocks derived purely from level + role + flags.
export function unlocksFor(user) {
  const lvl = user.level;
  const vip = isVip(user); // members skip the level gates below
  return {
    canCreateRoom: vip || lvl >= Number(getSetting('level_to_create_room', 3)),
    canApplyMerchant: lvl >= Number(getSetting('level_to_apply_merchant', 10)),
    canCreatePrivateRoom: vip || lvl >= Number(getSetting('level_to_private_room', 20)),
    canUseCustomAvatar: vip || lvl >= 5,
    canSendImages: vip || lvl >= 8,
    isMerchant: false,
    isModerator: ['moderator', 'staff', 'admin', 'platform_admin', 'super_admin'].includes(user.role),
    isStaff: ['staff', 'admin', 'platform_admin', 'super_admin'].includes(user.role),
    isAdmin: ['admin', 'platform_admin', 'super_admin'].includes(user.role),
    isPlatformAdmin: ['platform_admin', 'super_admin'].includes(user.role),
    isSuperAdmin: user.role === 'super_admin',
  };
}

const ACHIEVEMENTS = {
  first_message: { name: 'First Words', icon: '🗨️' },
  level_10: { name: 'Getting Started', icon: '🌱' },
  level_50: { name: 'Veteran', icon: '⚔️' },
  level_100: { name: 'Centurion', icon: '💯' },
  level_500: { name: 'Legend', icon: '🏆' },
  level_1000: { name: 'Ascended', icon: '👑' },
  streak_7: { name: 'Weekly Devotion', icon: '🔥' },
  merchant: { name: 'Open for Business', icon: '🏪' },
  first_room: { name: 'Community Builder', icon: '🏛️' },
  streak_30: { name: 'Unstoppable', icon: '⚡' },
  first_win: { name: 'Beginner’s Luck', icon: '🍀' },
  big_win: { name: 'High Roller', icon: '💎' },
  games_100: { name: 'Game Addict', icon: '🎮' },
  referral_1: { name: 'Recruiter', icon: '🤝' },
  referral_5: { name: 'Influencer', icon: '📣' },
  clan_member: { name: 'Clan Mate', icon: '🛡️' },
  clan_founder: { name: 'Clan Founder', icon: '🏰' },
  lucky_winner: { name: 'Jackpot!', icon: '🎰' },
  quiz_master: { name: 'Quiz Master', icon: '🧠' },
  wordle_win: { name: 'Word Wizard', icon: '🔤' },
  crash_10x: { name: 'To the Moon', icon: '🚀' },
  friend_streak_7: { name: 'Best Friends', icon: '💞' },
  pass_premium: { name: 'Pass Holder', icon: '🎟️' },
  pass_tier_30: { name: 'Season Champion', icon: '🏅' },
  asked_answered: { name: 'Open Book', icon: '📖' },
  duel_win_5: { name: 'Duelist', icon: '⚔️' },
};
export const ACHIEVEMENT_CATALOG = ACHIEVEMENTS;

// Other modules (Season Pass) listen to XP gains through this single hook.
var xpHook; // `var`, no initialiser: engage.js may register before this module body runs (import cycle)
export function setXpHook(fn) { xpHook = fn; }

export function grantAchievement(userId, code) {
  if (Number(userId) <= 0) return false;
  const a = ACHIEVEMENTS[code];
  if (!a) return false;
  const res = db
    .prepare(
      'INSERT OR IGNORE INTO achievements (user_id, code, name, icon) VALUES (?, ?, ?, ?)'
    )
    .run(userId, code, a.name, a.icon);
  if (res.changes > 0) {
    io?.to(`user:${userId}`).emit('achievement', { code, ...a });
    pushAlert(userId, 'achievement', { message: `${a.icon} Achievement unlocked: ${a.name}!` });
    return true;
  }
  return false;
}

// Award XP (and optionally coins), recompute level, fire events on level-up.
// Activity XP that can be farmed (chat, reactions, gift showers, game wins) has a daily cap, so
// levels come from showing up every day (missions, streak, spin) and not from spamming.
const XP_DAILY_CAPS = { chat: 150, reaction: 20, gift: 100, game: 100, social: 60, event: 120 };
function xpKind(reason) {
  if (reason === 'message') return 'chat';
  if (reason === 'reaction received') return 'reaction';
  if (/^(sent|received) gift/.test(reason)) return 'gift';
  if (/^(posted|commented on|added story|followed) #/.test(reason)) return 'social';
  if (/^event /.test(reason)) return 'event';
  if (/ win$/.test(reason) && !/^daily|^admin/.test(reason)) return 'game';
  return null;
}
db.exec('CREATE TABLE IF NOT EXISTS xp_daily (user_id INTEGER NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day, kind))');
function capActivityXp(userId, amount, reason) {
  const kind = amount > 0 ? xpKind(reason) : null;
  if (!kind) return amount;
  const day = new Date().toISOString().slice(0, 10);
  const row = db.prepare('SELECT used FROM xp_daily WHERE user_id = ? AND day = ? AND kind = ?').get(userId, day, kind);
  const left = Math.max(0, XP_DAILY_CAPS[kind] - (row?.used || 0));
  const give = Math.min(amount, left);
  if (give > 0) {
    db.prepare(`INSERT INTO xp_daily (user_id, day, kind, used) VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id, day, kind) DO UPDATE SET used = used + excluded.used`).run(userId, day, kind, give);
  }
  return give;
}

/** XP for something that only counts once: the reason names the thing, e.g. `event ticket #4`. */
export function awardXpOnce(userId, amount, reason) {
  if (db.prepare('SELECT 1 FROM xp_log WHERE user_id = ? AND reason = ?').get(userId, reason)) return null;
  return awardXp(userId, amount, reason);
}

export function awardXp(userId, amount, reason = '') {
  if (Number(userId) <= 0) return null;
  amount = capActivityXp(userId, amount, String(reason));
  if (amount === 0) {
    const cur = db.prepare('SELECT xp FROM users WHERE id = ?').get(userId);
    return cur ? { ...levelProgress(cur.xp), leveledUp: false } : null;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return null;

  const oldLevel = user.level;
  const newXp = Math.max(0, user.xp + amount);
  const newLevel = levelFromXp(newXp);

  db.prepare('UPDATE users SET xp = ?, level = ? WHERE id = ?').run(newXp, newLevel, userId);
  if (amount > 0) { try { xpHook?.(userId, amount); } catch {} }
  db.prepare('INSERT INTO xp_log (user_id, amount, reason) VALUES (?, ?, ?)').run(
    userId,
    amount,
    reason
  );

  if (newLevel > oldLevel) {
    for (const milestone of [10, 50, 100, 500, 1000]) {
      if (oldLevel < milestone && newLevel >= milestone) grantAchievement(userId, `level_${milestone}`);
    }
    const bonusCoins = Math.min(10_000, newLevel * 200);
    addCredit(userId, bonusCoins, `level ${newLevel} bonus`);
    io?.to(`user:${userId}`).emit('levelup', { level: newLevel, bonusCoins });
    pushAlert(userId, 'level_up', {
      level: newLevel,
      bonusCoins,
      message: `⭐ Congrats! You reached mivoo Level ${newLevel} and earned +${bonusCoins.toLocaleString()} bonus coins!`,
    });
    postBuzz({
      kind: 'level',
      actor: user,
      icon: '⭐',
      headline: `@${user.username} leveled up to mivoo Level ${newLevel}!`,
      detail: `Earned +${bonusCoins.toLocaleString()} level-up bonus coins`,
      amount: bonusCoins,
    });
  }

  io?.to(`user:${userId}`).emit('xp', levelProgress(newXp));
  return { ...levelProgress(newXp), leveledUp: newLevel > oldLevel };
}

export function addCoins(userId, amount, _reason = '') {
  if (Number(userId) <= 0) return 5000000;
  db.prepare('UPDATE users SET coins = MAX(0, coins + ?) WHERE id = ?').run(amount, userId);
  const row = db.prepare('SELECT coins FROM users WHERE id = ?').get(userId);
  io?.to(`user:${userId}`).emit('coins', { coins: row?.coins ?? 0 });
  return row?.coins ?? 0;
}

// mikCredit — the gambling currency (LowCard pots, merchant credit sales).
export function addCredit(userId, amount, reason = '') {
  if (Number(userId) <= 0) return 5000000;
  // Every change goes through the hash-chained ledger (treasury <-> user); the balance column is a cache.
  db.transaction(() => {
    const moved = applyDelta(userId, amount, reason);
    if (moved) db.prepare('INSERT INTO credit_log (user_id, amount, reason) VALUES (?, ?, ?)').run(userId, moved, reason);
  })();
  const row = db.prepare('SELECT mik_credit FROM users WHERE id = ?').get(userId);
  io?.to(`user:${userId}`).emit('credit', { mikCredit: row?.mik_credit ?? 0 });
  return row?.mik_credit ?? 0;
}

// User -> user transfer in ONE ledger row (balance check + hash chain + cache, all atomic).
// Throws LedgerError for invalid amounts, self-transfers or insufficient balance.
export function sendCredit(fromId, toId, amount, fromName, toName, type = 'p2p_transfer') {
  db.transaction(() => {
    transfer({ from: fromId, to: toId, amount, type, ref: `${fromName} -> ${toName}` });
    const log = db.prepare('INSERT INTO credit_log (user_id, amount, reason) VALUES (?, ?, ?)');
    log.run(fromId, -amount, `sent to ${toName}`);
    log.run(toId, amount, `received from ${fromName}`);
  })();
  for (const id of [fromId, toId]) {
    io?.to(`user:${id}`).emit('credit', { mikCredit: getCredit(id) });
  }
}
export { LedgerError };

export function getCredit(userId) {
  if (Number(userId) <= 0) return 5000000;
  return db.prepare('SELECT mik_credit FROM users WHERE id = ?').get(userId)?.mik_credit ?? 0;
}
