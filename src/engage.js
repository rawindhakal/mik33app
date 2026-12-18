// Engagement systems: Season Pass, achievements wall, lucky draw jackpot, referrals, friend streaks,
// mood status, Ask-me-anything box, clans and the daily birthday sweep.
import crypto from 'node:crypto';
import { db, getSetting, setSetting } from './db.js';
import { io } from './realtime.js';
import { pushAlert } from './alerts.js';
import { detectAbuse } from './moderation.js';
import { listBuzz } from './buzz.js';
import { addCredit, getCredit, awardXp, grantAchievement, setXpHook, ACHIEVEMENT_CATALOG } from './leveling.js';

function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}
function ensureColumn(table, column, ddl) {
  if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

db.exec(`
CREATE TABLE IF NOT EXISTS pass_progress (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season   TEXT NOT NULL,
  xp       INTEGER DEFAULT 0,
  premium  INTEGER DEFAULT 0,
  claimed  TEXT DEFAULT '[]',               -- JSON ["f1","p1",…]
  PRIMARY KEY (user_id, season)
);

CREATE TABLE IF NOT EXISTS lucky_draws (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ends_at   INTEGER NOT NULL,
  pot       INTEGER DEFAULT 0,
  winner_id INTEGER,
  prize     INTEGER DEFAULT 0,
  status    TEXT DEFAULT 'open'             -- open | done
);
CREATE TABLE IF NOT EXISTS lucky_tickets (
  draw_id INTEGER NOT NULL REFERENCES lucky_draws(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tickets INTEGER DEFAULT 0,
  PRIMARY KEY (draw_id, user_id)
);

CREATE TABLE IF NOT EXISTS referrals (
  referrer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  reward      INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS friend_streaks (
  a_id     INTEGER NOT NULL,
  b_id     INTEGER NOT NULL,                -- a_id < b_id
  streak   INTEGER DEFAULT 0,
  best     INTEGER DEFAULT 0,
  last_day TEXT DEFAULT '',                 -- last day both talked
  a_day    TEXT DEFAULT '',
  b_day    TEXT DEFAULT '',
  PRIMARY KEY (a_id, b_id)
);

CREATE TABLE IF NOT EXISTS qa_questions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  to_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  anonymous   INTEGER DEFAULT 1,
  question    TEXT NOT NULL,
  answer      TEXT DEFAULT '',
  created_at  TEXT DEFAULT (datetime('now')),
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_qa_to ON qa_questions(to_id, id DESC);

CREATE TABLE IF NOT EXISTS clans (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
  tag         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  emblem      TEXT DEFAULT '🛡️',
  description TEXT DEFAULT '',
  owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS clan_members (
  clan_id   INTEGER NOT NULL REFERENCES clans(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  role      TEXT DEFAULT 'member',
  joined_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (clan_id, user_id)
);
CREATE TABLE IF NOT EXISTS clan_points (
  clan_id INTEGER NOT NULL REFERENCES clans(id) ON DELETE CASCADE,
  week    TEXT NOT NULL,
  points  INTEGER DEFAULT 0,
  PRIMARY KEY (clan_id, week)
);
`);
ensureColumn('users', 'referral_code', "referral_code TEXT DEFAULT ''");
ensureColumn('users', 'mood', "mood TEXT DEFAULT ''");
ensureColumn('users', 'birthday_wished', "birthday_wished TEXT DEFAULT ''");
db.exec('CREATE INDEX IF NOT EXISTS idx_users_refcode ON users(referral_code)');

const today = () => new Date().toISOString().slice(0, 10);
const seasonKey = () => new Date().toISOString().slice(0, 7);
const weekKey = () => {
  const d = new Date();
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
  return monday.toISOString().slice(0, 10);
};
const parseJson = (s, f) => { try { return JSON.parse(s); } catch { return f; } };
const notBot = (id) => Number(id) > 0;

// ─────────────────────────── Season Pass ───────────────────────────
export const PASS_TIERS = 30;
export const PASS_XP_PER_TIER = 120;
export const PASS_PREMIUM_PRICE = 25_000;
export function passReward(tier, track) {
  const base = tier * 600;
  if (track === 'f') return { credits: base, label: `${base.toLocaleString()} credits` };
  if (tier % 10 === 0) return { credits: base * 8, label: `${(base * 8).toLocaleString()} credits 🏆`, big: true };
  if (tier % 5 === 0) return { credits: base * 4, label: `${(base * 4).toLocaleString()} credits ⭐`, big: true };
  return { credits: base * 2, label: `${(base * 2).toLocaleString()} credits` };
}
function passRow(userId) {
  const season = seasonKey();
  db.prepare('INSERT OR IGNORE INTO pass_progress (user_id, season) VALUES (?, ?)').run(userId, season);
  return db.prepare('SELECT * FROM pass_progress WHERE user_id = ? AND season = ?').get(userId, season);
}
export function addPassXp(userId, amount) {
  if (!notBot(userId) || !(amount > 0)) return;
  const row = passRow(userId);
  const before = Math.min(PASS_TIERS, Math.floor(row.xp / PASS_XP_PER_TIER));
  const nextXp = Math.min(PASS_TIERS * PASS_XP_PER_TIER, row.xp + Math.ceil(amount));
  db.prepare('UPDATE pass_progress SET xp = ? WHERE user_id = ? AND season = ?').run(nextXp, userId, row.season);
  const after = Math.floor(nextXp / PASS_XP_PER_TIER);
  if (after > before) {
    io?.to(`user:${userId}`).emit('pass:tier', { tier: after });
    if (after >= 30) grantAchievement(userId, 'pass_tier_30');
  }
}
setXpHook(addPassXp);

export function passState(userId) {
  const row = passRow(userId);
  const claimed = new Set(parseJson(row.claimed, []));
  const tier = Math.min(PASS_TIERS, Math.floor(row.xp / PASS_XP_PER_TIER));
  const tiers = [];
  for (let t = 1; t <= PASS_TIERS; t++) {
    tiers.push({
      tier: t,
      unlocked: t <= tier,
      free: { ...passReward(t, 'f'), claimed: claimed.has(`f${t}`) },
      premium: { ...passReward(t, 'p'), claimed: claimed.has(`p${t}`) },
    });
  }
  const [y, m] = row.season.split('-').map(Number);
  const endsAt = Date.UTC(y, m, 1);
  return {
    season: row.season, xp: row.xp, tier, perTier: PASS_XP_PER_TIER, premium: !!row.premium,
    price: PASS_PREMIUM_PRICE, endsAt, tiers,
    xpIntoTier: tier >= PASS_TIERS ? PASS_XP_PER_TIER : row.xp % PASS_XP_PER_TIER,
  };
}
export function passBuyPremium(userId) {
  const row = passRow(userId);
  if (row.premium) return { error: 'You already have the Premium pass this season.' };
  if (getCredit(userId) < PASS_PREMIUM_PRICE) return { error: 'Not enough migCredit.' };
  addCredit(userId, -PASS_PREMIUM_PRICE, 'season pass premium');
  db.prepare('UPDATE pass_progress SET premium = 1 WHERE user_id = ? AND season = ?').run(userId, row.season);
  grantAchievement(userId, 'pass_premium');
  return { ok: true };
}
export function passClaim(userId, tier, track) {
  tier = Number(tier);
  if (!(tier >= 1 && tier <= PASS_TIERS) || !['f', 'p'].includes(track)) return { error: 'Invalid reward.' };
  const row = passRow(userId);
  if (Math.floor(row.xp / PASS_XP_PER_TIER) < tier) return { error: 'Tier not unlocked yet.' };
  if (track === 'p' && !row.premium) return { error: 'Premium pass required.' };
  const claimed = parseJson(row.claimed, []);
  const key = `${track}${tier}`;
  if (claimed.includes(key)) return { error: 'Already claimed.' };
  claimed.push(key);
  db.prepare('UPDATE pass_progress SET claimed = ? WHERE user_id = ? AND season = ?').run(JSON.stringify(claimed), userId, row.season);
  const r = passReward(tier, track);
  addCredit(userId, r.credits, `season pass ${key}`);
  return { ok: true, credits: r.credits };
}

// ─────────────────────────── Achievements wall ───────────────────────────
export function achievementWall(userId) {
  const mine = new Map(db.prepare('SELECT code, earned_at AS created_at FROM achievements WHERE user_id = ?').all(userId).map((r) => [r.code, r.created_at]));
  return Object.entries(ACHIEVEMENT_CATALOG).map(([code, a]) => ({ code, name: a.name, icon: a.icon, earned: mine.has(code), at: mine.get(code) || null }));
}

// Called after every credit game result (funzone, duels, baccarat…).
export function onGameResult(userId, won, creditWon = 0) {
  if (!notBot(userId)) return;
  try {
    addPassXp(userId, won ? 6 : 3);
    const total = db.prepare('SELECT COALESCE(SUM(games),0) g FROM game_stats WHERE user_id = ?').get(userId).g;
    if (won) grantAchievement(userId, 'first_win');
    if (creditWon >= 100_000) grantAchievement(userId, 'big_win');
    if (total >= 100) grantAchievement(userId, 'games_100');
    const cid = clanOf(userId);
    if (cid) addClanPoints(cid, won ? 4 : 1);
  } catch {}
}

// ─────────────────────────── Lucky Draw ───────────────────────────
export const DRAW_TICKET_PRICE = 500;
export const DRAW_MAX_TICKETS = 200;
const DRAW_LENGTH_MS = 60 * 60 * 1000;
export function currentDraw() {
  let d = db.prepare("SELECT * FROM lucky_draws WHERE status = 'open' ORDER BY id DESC LIMIT 1").get();
  if (!d) {
    const info = db.prepare("INSERT INTO lucky_draws (ends_at, pot, status) VALUES (?, 0, 'open')").run(Date.now() + DRAW_LENGTH_MS);
    d = db.prepare('SELECT * FROM lucky_draws WHERE id = ?').get(info.lastInsertRowid);
  }
  return d;
}
export function drawState(userId) {
  const d = currentDraw();
  const mine = db.prepare('SELECT tickets FROM lucky_tickets WHERE draw_id = ? AND user_id = ?').get(d.id, userId)?.tickets || 0;
  const all = db.prepare('SELECT COALESCE(SUM(tickets),0) t, COUNT(*) p FROM lucky_tickets WHERE draw_id = ?').get(d.id);
  const last = db.prepare(`SELECT l.*, u.username, u.display_name FROM lucky_draws l LEFT JOIN users u ON u.id = l.winner_id
                           WHERE l.status = 'done' AND l.winner_id IS NOT NULL ORDER BY l.id DESC LIMIT 1`).get();
  return {
    id: d.id, endsAt: d.ends_at, pot: d.pot, tickets: all.t, players: all.p, mine, price: DRAW_TICKET_PRICE, maxTickets: DRAW_MAX_TICKETS,
    last: last ? { prize: last.prize, winner: last.display_name || last.username, winnerId: last.winner_id, you: last.winner_id === userId } : null,
  };
}
export function drawBuy(userId, count) {
  count = Math.floor(Number(count) || 0);
  if (count < 1) return { error: 'Choose how many tickets.' };
  const d = currentDraw();
  const mine = db.prepare('SELECT tickets FROM lucky_tickets WHERE draw_id = ? AND user_id = ?').get(d.id, userId)?.tickets || 0;
  if (mine + count > DRAW_MAX_TICKETS) return { error: `You can hold at most ${DRAW_MAX_TICKETS} tickets per draw.` };
  const cost = count * DRAW_TICKET_PRICE;
  if (getCredit(userId) < cost) return { error: 'Not enough migCredit.' };
  addCredit(userId, -cost, 'lucky draw tickets');
  db.prepare(`INSERT INTO lucky_tickets (draw_id, user_id, tickets) VALUES (?, ?, ?)
              ON CONFLICT(draw_id, user_id) DO UPDATE SET tickets = tickets + excluded.tickets`).run(d.id, userId, count);
  db.prepare('UPDATE lucky_draws SET pot = pot + ? WHERE id = ?').run(cost, d.id);
  addPassXp(userId, count);
  return { ok: true };
}
export function runDrawIfDue() {
  const d = currentDraw();
  if (Date.now() < d.ends_at) return;
  const rows = db.prepare('SELECT user_id, tickets FROM lucky_tickets WHERE draw_id = ?').all(d.id);
  const total = rows.reduce((s, r) => s + r.tickets, 0);
  if (rows.length < 2 || total < 2) { // nobody to play against: roll the pot into the next hour
    db.prepare('UPDATE lucky_draws SET ends_at = ? WHERE id = ?').run(Date.now() + DRAW_LENGTH_MS, d.id);
    return;
  }
  let pick = crypto.randomInt(total);
  let winner = rows[0].user_id;
  for (const r of rows) { if (pick < r.tickets) { winner = r.user_id; break; } pick -= r.tickets; }
  const prize = Math.floor(d.pot * 0.9);
  db.prepare("UPDATE lucky_draws SET status = 'done', winner_id = ?, prize = ? WHERE id = ?").run(winner, prize, d.id);
  addCredit(winner, prize, 'lucky draw jackpot');
  grantAchievement(winner, 'lucky_winner');
  const w = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(winner);
  for (const r of rows) {
    pushAlert(r.user_id, 'system', {
      message: r.user_id === winner
        ? `🎰 You won the Lucky Draw jackpot: +${prize.toLocaleString()} migCredit!`
        : `🎰 Lucky Draw: ${w?.display_name || w?.username} won ${prize.toLocaleString()} migCredit. Try the next draw!`,
    });
  }
  currentDraw();
}

// ─────────────────────────── Referrals ───────────────────────────
export const REFERRAL_BONUS = 15_000;
function makeCode() { return crypto.randomBytes(4).toString('hex').toUpperCase(); }
export function referralCodeFor(userId) {
  const u = db.prepare('SELECT referral_code FROM users WHERE id = ?').get(userId);
  if (u?.referral_code) return u.referral_code;
  for (let i = 0; i < 5; i++) {
    const code = makeCode();
    if (!db.prepare('SELECT 1 FROM users WHERE referral_code = ?').get(code)) {
      db.prepare('UPDATE users SET referral_code = ? WHERE id = ?').run(code, userId);
      return code;
    }
  }
  return '';
}
export function applyReferral(newUserId, rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return false;
  const ref = db.prepare('SELECT id FROM users WHERE referral_code = ? AND is_banned = 0').get(code);
  if (!ref || ref.id === newUserId) return false;
  // nobody can be referred by someone they referred themselves
  if (db.prepare('SELECT 1 FROM referrals WHERE referrer_id = ? AND referred_id = ?').get(newUserId, ref.id)) return false;
  const ok = db.prepare('INSERT OR IGNORE INTO referrals (referrer_id, referred_id, reward) VALUES (?, ?, ?)').run(ref.id, newUserId, REFERRAL_BONUS);
  if (!ok.changes) return false;
  addCredit(newUserId, REFERRAL_BONUS, 'referral welcome');
  addCredit(ref.id, REFERRAL_BONUS, 'referral reward');
  // auto-friends
  const has = db.prepare('SELECT id, status FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)').get(ref.id, newUserId, newUserId, ref.id);
  if (!has) db.prepare("INSERT INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'accepted')").run(ref.id, newUserId);
  else if (has.status !== 'accepted') db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(has.id);
  const nu = db.prepare('SELECT username FROM users WHERE id = ?').get(newUserId);
  const ru = db.prepare('SELECT username FROM users WHERE id = ?').get(ref.id);
  const amt = REFERRAL_BONUS.toLocaleString();
  pushAlert(ref.id, 'system', { message: `🤝 @${nu?.username} joined with your invite — you are now friends and you both got +${amt} migCredit!` });
  pushAlert(newUserId, 'system', { message: `🎁 Invite code accepted! You and @${ru?.username} are now friends and you both got +${amt} migCredit.` });
  const n = db.prepare('SELECT COUNT(*) c FROM referrals WHERE referrer_id = ?').get(ref.id).c;
  if (n >= 1) grantAchievement(ref.id, 'referral_1');
  if (n >= 5) grantAchievement(ref.id, 'referral_5');
  addPassXp(ref.id, 40);
  return true;
}
/** An existing user types a friend's invite code (coupon) after signing up. One code per account. */
export function redeemReferral(userId, rawCode) {
  const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const fail = (m) => { const e = new Error(m); e.status = 400; throw e; };
  if (!code) fail('Enter an invite code');
  if (db.prepare('SELECT 1 FROM referrals WHERE referred_id = ?').get(userId)) fail('You have already used an invite code');
  const ref = db.prepare('SELECT id, username FROM users WHERE referral_code = ? AND is_banned = 0').get(code);
  if (!ref) fail('That invite code does not exist');
  if (ref.id === userId) fail('You cannot use your own invite code');
  if (db.prepare('SELECT 1 FROM referrals WHERE referrer_id = ? AND referred_id = ?').get(userId, ref.id)) fail('That person joined with your code, so you cannot use theirs');
  if (!applyReferral(userId, code)) fail('Could not apply that code');
  return { ok: true, from: ref.username, bonus: REFERRAL_BONUS };
}
export function referralState(userId) {
  const code = referralCodeFor(userId);
  const rows = db.prepare(`SELECT u.username, u.display_name, r.reward, r.created_at FROM referrals r
                           JOIN users u ON u.id = r.referred_id WHERE r.referrer_id = ? ORDER BY r.created_at DESC LIMIT 50`).all(userId);
  const me = db.prepare('SELECT 1 FROM referrals WHERE referred_id = ?').get(userId);
  return { code, redeemed: !!me, bonus: REFERRAL_BONUS, count: rows.length, earned: rows.reduce((s, r) => s + r.reward, 0),
    invited: rows.map((r) => ({ username: r.username, name: r.display_name || r.username, at: r.created_at })) };
}

// ─────────────────────────── Friend streaks ───────────────────────────
// A streak grows by one for every calendar day on which BOTH friends sent each other a message.
export function touchFriendStreak(userId, peerId) {
  if (!notBot(userId) || !notBot(peerId) || userId === peerId) return;
  const a = Math.min(userId, peerId), b = Math.max(userId, peerId);
  const day = today();
  db.prepare('INSERT OR IGNORE INTO friend_streaks (a_id, b_id) VALUES (?, ?)').run(a, b);
  const col = userId === a ? 'a_day' : 'b_day';
  db.prepare(`UPDATE friend_streaks SET ${col} = ? WHERE a_id = ? AND b_id = ?`).run(day, a, b);
  const r = db.prepare('SELECT * FROM friend_streaks WHERE a_id = ? AND b_id = ?').get(a, b);
  if (r.a_day === day && r.b_day === day && r.last_day !== day) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const streak = r.last_day === yesterday ? r.streak + 1 : 1;
    db.prepare('UPDATE friend_streaks SET streak = ?, best = MAX(best, ?), last_day = ? WHERE a_id = ? AND b_id = ?').run(streak, streak, day, a, b);
    if (streak >= 3) {
      for (const [me, other] of [[a, b], [b, a]]) io?.to(`user:${me}`).emit('streak:update', { peerId: other, streak });
    }
    if (streak === 7) { grantAchievement(a, 'friend_streak_7'); grantAchievement(b, 'friend_streak_7'); }
    if (streak > 1 && streak % 7 === 0) { addCredit(a, streak * 200, 'friend streak'); addCredit(b, streak * 200, 'friend streak'); }
  }
}
export function friendStreaks(userId) {
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const rows = db.prepare('SELECT * FROM friend_streaks WHERE (a_id = ? OR b_id = ?) AND streak > 0 ORDER BY streak DESC LIMIT 100').all(userId, userId);
  return rows
    .filter((r) => r.last_day === today() || r.last_day === yesterday) // an older streak has already ended
    .map((r) => {
      const peerId = r.a_id === userId ? r.b_id : r.a_id;
      const p = db.prepare('SELECT id, username, display_name, avatar FROM users WHERE id = ?').get(peerId);
      const myDay = r.a_id === userId ? r.a_day : r.b_day;
      return { peerId, username: p?.username, name: p?.display_name || p?.username, streak: r.streak, best: r.best,
        atRisk: r.last_day !== today() && myDay !== today(), doneToday: r.last_day === today() };
    });
}
export function streakWith(userId, peerId) {
  const a = Math.min(userId, peerId), b = Math.max(userId, peerId);
  const r = db.prepare('SELECT streak, last_day FROM friend_streaks WHERE a_id = ? AND b_id = ?').get(a, b);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  return r && (r.last_day === today() || r.last_day === yesterday) ? r.streak : 0;
}

// ─────────────────────────── Q&A box ───────────────────────────
export function askQuestion(fromId, toId, text, anonymous) {
  text = String(text || '').trim().slice(0, 280);
  if (text.length < 3) return { error: 'Write a question first.' };
  if (fromId === toId) return { error: 'Ask someone else a question.' };
  const recent = db.prepare("SELECT COUNT(*) c FROM qa_questions WHERE from_id = ? AND created_at > datetime('now','-1 hour')").get(fromId).c;
  if (recent >= 8) return { error: 'You are asking too fast — try again later.' };
  const info = db.prepare('INSERT INTO qa_questions (to_id, from_id, anonymous, question) VALUES (?, ?, ?, ?)').run(toId, fromId, anonymous ? 1 : 0, text);
  const me = db.prepare('SELECT username FROM users WHERE id = ?').get(fromId);
  pushAlert(toId, 'system', { message: anonymous ? '❓ Someone asked you a question in your Ask Me box.' : `❓ @${me?.username} asked you a question.` });
  return { ok: true, id: info.lastInsertRowid };
}

// ─────────────────────────── Clans ───────────────────────────
export const CLAN_PRICE = 20_000;
export const CLAN_MAX = 50;
export function clanOf(userId) {
  return db.prepare('SELECT clan_id FROM clan_members WHERE user_id = ?').get(userId)?.clan_id || null;
}
export function addClanPoints(clanId, pts) {
  db.prepare(`INSERT INTO clan_points (clan_id, week, points) VALUES (?, ?, ?)
              ON CONFLICT(clan_id, week) DO UPDATE SET points = points + excluded.points`).run(clanId, weekKey(), pts);
}
export function clanCard(c, viewerId) {
  const members = db.prepare('SELECT COUNT(*) c FROM clan_members WHERE clan_id = ?').get(c.id).c;
  const pts = db.prepare('SELECT points FROM clan_points WHERE clan_id = ? AND week = ?').get(c.id, weekKey())?.points || 0;
  const total = db.prepare('SELECT COALESCE(SUM(points),0) p FROM clan_points WHERE clan_id = ?').get(c.id).p;
  const owner = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(c.owner_id);
  return { id: c.id, name: c.name, tag: c.tag, emblem: c.emblem, description: c.description, members, max: CLAN_MAX,
    weekPoints: pts, totalPoints: total, owner: owner?.display_name || owner?.username, ownerId: c.owner_id, mine: clanOf(viewerId) === c.id };
}
export function createClan(userId, { name, tag, emblem, description }) {
  name = String(name || '').trim().slice(0, 24);
  tag = String(tag || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (name.length < 3) return { error: 'Clan name must be at least 3 characters.' };
  if (tag.length < 2) return { error: 'Clan tag must be 2–4 letters/numbers.' };
  if (clanOf(userId)) return { error: 'Leave your current clan first.' };
  if (db.prepare('SELECT 1 FROM clans WHERE name = ? OR tag = ?').get(name, tag)) return { error: 'That clan name or tag is taken.' };
  if (getCredit(userId) < CLAN_PRICE) return { error: `Creating a clan costs ${CLAN_PRICE.toLocaleString()} migCredit.` };
  addCredit(userId, -CLAN_PRICE, 'clan created');
  const info = db.prepare('INSERT INTO clans (name, tag, emblem, description, owner_id) VALUES (?, ?, ?, ?, ?)')
    .run(name, tag, String(emblem || '🛡️').slice(0, 8), String(description || '').slice(0, 140), userId);
  db.prepare("INSERT INTO clan_members (clan_id, user_id, role) VALUES (?, ?, 'owner')").run(info.lastInsertRowid, userId);
  grantAchievement(userId, 'clan_founder');
  return { ok: true, id: info.lastInsertRowid };
}
export function joinClan(userId, clanId) {
  const c = db.prepare('SELECT * FROM clans WHERE id = ?').get(clanId);
  if (!c) return { error: 'Clan not found.' };
  if (clanOf(userId)) return { error: 'Leave your current clan first.' };
  const n = db.prepare('SELECT COUNT(*) c FROM clan_members WHERE clan_id = ?').get(c.id).c;
  if (n >= CLAN_MAX) return { error: 'This clan is full.' };
  db.prepare("INSERT INTO clan_members (clan_id, user_id, role) VALUES (?, ?, 'member')").run(c.id, userId);
  grantAchievement(userId, 'clan_member');
  pushAlert(c.owner_id, 'system', { message: '🛡️ A new member joined your clan.' });
  return { ok: true };
}
export function leaveClan(userId) {
  const cid = clanOf(userId);
  if (!cid) return { error: 'You are not in a clan.' };
  const c = db.prepare('SELECT * FROM clans WHERE id = ?').get(cid);
  db.prepare('DELETE FROM clan_members WHERE user_id = ?').run(userId);
  if (c.owner_id === userId) { // hand over to the oldest member, or close an empty clan
    const next = db.prepare('SELECT user_id FROM clan_members WHERE clan_id = ? ORDER BY joined_at LIMIT 1').get(cid);
    if (next) {
      db.prepare('UPDATE clans SET owner_id = ? WHERE id = ?').run(next.user_id, cid);
      db.prepare("UPDATE clan_members SET role = 'owner' WHERE clan_id = ? AND user_id = ?").run(cid, next.user_id);
    } else db.prepare('DELETE FROM clans WHERE id = ?').run(cid);
  }
  return { ok: true };
}

// ─────────────────────────── Birthday sweep ───────────────────────────
export const BIRTHDAY_GIFT = 5_000;
export function birthdaySweep() {
  const md = new Date().toISOString().slice(5, 10);
  const year = String(new Date().getUTCFullYear());
  const rows = db.prepare("SELECT id, username FROM users WHERE is_bot = 0 AND is_banned = 0 AND substr(dob, 6, 5) = ? AND birthday_wished != ?").all(md, year);
  for (const u of rows) {
    db.prepare('UPDATE users SET birthday_wished = ? WHERE id = ?').run(year, u.id);
    addCredit(u.id, BIRTHDAY_GIFT, 'birthday gift');
    pushAlert(u.id, 'system', { message: `🎂 Happy Birthday from mig33! Here is +${BIRTHDAY_GIFT.toLocaleString()} migCredit.` });
    const friends = db.prepare(`SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS fid FROM friendships
                                WHERE (requester_id = ? OR addressee_id = ?) AND status = 'accepted'`).all(u.id, u.id, u.id);
    for (const f of friends) pushAlert(f.fid, 'system', { message: `🎂 It’s @${u.username}’s birthday today — send them a wish!` });
  }
}


// ─────────────────────────── Photo challenge ───────────────────────────
const THEMES = ['NepalSunrise', 'MyCityNight', 'MomoTime', 'BlueSky', 'StreetLife', 'PetPower', 'Greenery', 'MyDesk', 'RainyDay', 'FestivalVibes',
  'GoldenHour', 'Smile', 'HomeCooking', 'Reflections', 'MountainView', 'WeekendMood', 'Shadows', 'RedColour', 'Selfie', 'TravelDiaries',
  'TeaTime', 'OldMemories', 'LocalMarket', 'Sunset', 'FlowerPower', 'Minimal', 'Friends', 'Skyline', 'Handmade', 'Throwback'];
export const challengeTheme = (dayStr = today()) => {
  const d = new Date(`${dayStr}T00:00:00Z`);
  const n = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000);
  return THEMES[n % THEMES.length];
};
const CHALLENGE_PRIZE = 5_000;
export function challengeState(viewerId) {
  const tag = challengeTheme();
  const items = listBuzz({ filter: 'all', limit: 60, viewer: { id: viewerId }, tag })
    .filter((it) => it.kind === 'post' && (it.createdAt || '').slice(0, 10) === today())
    .map((it) => ({ ...it, score: it.likes || 0 }))
    .sort((a, b) => b.score - a.score).slice(0, 30);
  const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const win = getSetting(`challenge_winner_${y}`, '');
  return { tag, prize: CHALLENGE_PRIZE, endsAt: Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1), items,
    yesterday: win ? JSON.parse(win) : null };
}
export function settleChallenge() {
  const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const key = `challenge_winner_${y}`;
  if (getSetting(key, null) !== null) return;
  const tag = challengeTheme(y);
  const rows = db.prepare("SELECT id, actor_id, detail FROM buzz_feed WHERE kind = 'post' AND actor_id > 0 AND date(created_at) = ? AND detail LIKE ?").all(y, `%#${tag}%`);
  let best = null;
  for (const r of rows) {
    if (!new RegExp(`#${tag}(?![\\p{L}\\p{N}_])`, 'iu').test(r.detail || '')) continue;
    const n = db.prepare('SELECT COUNT(*) c FROM buzz_reactions WHERE buzz_id = ? AND user_id != ?').get(r.id, r.actor_id).c;
    if (n >= 1 && (!best || n > best.n)) best = { ...r, n };
  }
  if (!best) { setSetting(key, JSON.stringify(null)); return; }
  const u = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(best.actor_id);
  addCredit(best.actor_id, CHALLENGE_PRIZE, 'photo challenge winner');
  pushAlert(best.actor_id, 'system', { message: `📸 You won yesterday's #${tag} challenge! +${CHALLENGE_PRIZE.toLocaleString()} migCredit.` });
  setSetting(key, JSON.stringify({ tag, winner: u?.display_name || u?.username, winnerId: best.actor_id, reactions: best.n }));
}

// ─────────────────────────── Confession room ───────────────────────────
db.exec(`
CREATE TABLE IF NOT EXISTS confessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,   -- kept for moderation only, never sent to clients
  text       TEXT NOT NULL,
  hearts     INTEGER DEFAULT 0,
  status     TEXT DEFAULT 'ok',                                   -- ok | removed
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS confession_hearts (
  confession_id INTEGER NOT NULL REFERENCES confessions(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (confession_id, user_id)
);
CREATE TABLE IF NOT EXISTS confession_reports (
  confession_id INTEGER NOT NULL REFERENCES confessions(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (confession_id, user_id)
);
`);
export function listConfessions(viewerId) {
  const rows = db.prepare("SELECT * FROM confessions WHERE status = 'ok' ORDER BY id DESC LIMIT 60").all();
  const mine = new Set(db.prepare('SELECT confession_id FROM confession_hearts WHERE user_id = ?').all(viewerId).map((r) => r.confession_id));
  return rows.map((r) => ({ id: r.id, text: r.text, hearts: r.hearts, createdAt: r.created_at, hearted: mine.has(r.id), mine: r.author_id === viewerId }));
}
export function postConfession(userId, text) {
  text = String(text || '').trim().replace(/\s+/g, ' ');
  if (text.length < 10) return { error: 'Write at least 10 characters.' };
  if (text.length > 400) return { error: 'Keep it under 400 characters.' };
  if (detectAbuse(text)) return { error: 'Please keep confessions respectful — no abusive words.' };
  if (/https?:\/\/|www\./i.test(text)) return { error: 'Links are not allowed in confessions.' };
  const n = db.prepare("SELECT COUNT(*) c FROM confessions WHERE author_id = ? AND created_at > datetime('now','-1 day')").get(userId).c;
  if (n >= 3) return { error: 'You can post 3 confessions a day.' };
  const info = db.prepare('INSERT INTO confessions (author_id, text) VALUES (?, ?)').run(userId, text);
  return { ok: true, id: info.lastInsertRowid };
}
export function heartConfession(userId, id) {
  const c = db.prepare("SELECT id FROM confessions WHERE id = ? AND status = 'ok'").get(id);
  if (!c) return { error: 'Not found' };
  const del = db.prepare('DELETE FROM confession_hearts WHERE confession_id = ? AND user_id = ?').run(id, userId);
  if (!del.changes) db.prepare('INSERT INTO confession_hearts (confession_id, user_id) VALUES (?, ?)').run(id, userId);
  const hearts = db.prepare('SELECT COUNT(*) c FROM confession_hearts WHERE confession_id = ?').get(id).c;
  db.prepare('UPDATE confessions SET hearts = ? WHERE id = ?').run(hearts, id);
  return { ok: true, hearts, hearted: !del.changes };
}
export function reportConfession(userId, id) {
  db.prepare('INSERT OR IGNORE INTO confession_reports (confession_id, user_id) VALUES (?, ?)').run(id, userId);
  const n = db.prepare('SELECT COUNT(*) c FROM confession_reports WHERE confession_id = ?').get(id).c;
  if (n >= 3) db.prepare("UPDATE confessions SET status = 'removed' WHERE id = ?").run(id); // three reports hide it until a moderator looks
  return { ok: true };
}

// ─────────────────────────── Collectibles & marketplace ───────────────────────────
// Limited-edition items with serial numbers (#12/100). Mint them from the shop, trade them with other players.
export const SERIES = [
  { code: 'neon_cat', name: 'Neon Cat', icon: '🐱', rarity: 'Common', supply: 500, price: 1500 },
  { code: 'momo_king', name: 'Momo King', icon: '🥟', rarity: 'Common', supply: 500, price: 1500 },
  { code: 'himal_peak', name: 'Himal Peak', icon: '🏔️', rarity: 'Rare', supply: 200, price: 6000 },
  { code: 'dragon_egg', name: 'Dragon Egg', icon: '🥚', rarity: 'Rare', supply: 200, price: 6000 },
  { code: 'gold_crown', name: 'Gold Crown', icon: '👑', rarity: 'Epic', supply: 75, price: 25000 },
  { code: 'galaxy_orb', name: 'Galaxy Orb', icon: '🔮', rarity: 'Epic', supply: 75, price: 25000 },
  { code: 'phoenix', name: 'Phoenix', icon: '🔥', rarity: 'Legendary', supply: 20, price: 120000 },
  { code: 'diamond_mig', name: 'Diamond mig', icon: '💎', rarity: 'Legendary', supply: 10, price: 250000 },
];
const SERIES_BY = Object.fromEntries(SERIES.map((x) => [x.code, x]));
export const MARKET_FEE = 0.05;
export const MARKET_MAX_PRICE = 50_000_000;
db.exec(`
CREATE TABLE IF NOT EXISTS collectibles (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  series     TEXT NOT NULL,
  serial     INTEGER NOT NULL,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  list_price INTEGER DEFAULT 0,
  minted_at  TEXT DEFAULT (datetime('now')),
  UNIQUE (series, serial)
);
CREATE INDEX IF NOT EXISTS idx_collectibles_owner ON collectibles(owner_id);
CREATE INDEX IF NOT EXISTS idx_collectibles_listed ON collectibles(list_price) WHERE list_price > 0;
`);
const shapeCollectible = (c, viewerId) => {
  const sr = SERIES_BY[c.series];
  const owner = c.owner_name !== undefined ? c.owner_name : db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(c.owner_id);
  return { id: c.id, series: c.series, name: sr?.name, icon: sr?.icon, rarity: sr?.rarity, serial: c.serial, supply: sr?.supply,
    price: c.list_price || 0, listed: c.list_price > 0, mine: c.owner_id === viewerId, ownerId: c.owner_id,
    owner: typeof owner === 'string' ? owner : (owner?.display_name || owner?.username || '') };
};
export function seriesState() {
  return SERIES.map((x) => {
    const minted = db.prepare('SELECT COUNT(*) c FROM collectibles WHERE series = ?').get(x.code).c;
    const floor = db.prepare('SELECT MIN(list_price) p FROM collectibles WHERE series = ? AND list_price > 0').get(x.code).p || 0;
    return { ...x, minted, left: x.supply - minted, floor };
  });
}
export const mintCollectible = db.transaction((userId, code) => {
  const sr = SERIES_BY[code];
  if (!sr) return { error: 'Unknown series.' };
  const minted = db.prepare('SELECT COUNT(*) c FROM collectibles WHERE series = ?').get(code).c;
  if (minted >= sr.supply) return { error: 'Sold out — buy one from the marketplace.' };
  if (getCredit(userId) < sr.price) return { error: 'Not enough migCredit.' };
  addCredit(userId, -sr.price, `mint ${sr.name}`);
  const info = db.prepare('INSERT INTO collectibles (series, serial, owner_id) VALUES (?, ?, ?)').run(code, minted + 1, userId);
  addPassXp(userId, 8);
  return { ok: true, id: info.lastInsertRowid, serial: minted + 1 };
});
export function myCollectibles(ownerId, viewerId) {
  return db.prepare('SELECT * FROM collectibles WHERE owner_id = ? ORDER BY id DESC LIMIT 200').all(ownerId).map((c) => shapeCollectible(c, viewerId));
}
export function marketListings(viewerId, { series = '', sort = 'cheap' } = {}) {
  const where = ['c.list_price > 0'];
  const params = [];
  if (SERIES_BY[series]) { where.push('c.series = ?'); params.push(series); }
  const order = sort === 'new' ? 'c.id DESC' : sort === 'rare' ? 'c.serial ASC' : 'c.list_price ASC';
  return db.prepare(`SELECT c.*, COALESCE(u.display_name, u.username) AS owner_name FROM collectibles c JOIN users u ON u.id = c.owner_id
                     WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 100`).all(...params).map((c) => shapeCollectible(c, viewerId));
}
export function listCollectible(userId, id, price) {
  price = Math.floor(Number(price) || 0);
  const c = db.prepare('SELECT * FROM collectibles WHERE id = ? AND owner_id = ?').get(id, userId);
  if (!c) return { error: 'You do not own that item.' };
  if (price < 0 || price > MARKET_MAX_PRICE) return { error: `Price must be 1–${MARKET_MAX_PRICE.toLocaleString()}.` };
  db.prepare('UPDATE collectibles SET list_price = ? WHERE id = ?').run(price, id);
  return { ok: true };
}
export const buyCollectible = db.transaction((userId, id) => {
  const c = db.prepare('SELECT * FROM collectibles WHERE id = ?').get(id);
  if (!c || c.list_price <= 0) return { error: 'This item is no longer for sale.' };
  if (c.owner_id === userId) return { error: 'This is your own listing.' };
  if (getCredit(userId) < c.list_price) return { error: 'Not enough migCredit.' };
  const fee = Math.floor(c.list_price * MARKET_FEE);
  const sr = SERIES_BY[c.series];
  addCredit(userId, -c.list_price, `buy ${sr?.name} #${c.serial}`);
  addCredit(c.owner_id, c.list_price - fee, `sold ${sr?.name} #${c.serial}`);
  db.prepare('UPDATE collectibles SET owner_id = ?, list_price = 0 WHERE id = ?').run(userId, id);
  const buyer = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
  pushAlert(c.owner_id, 'system', { message: `🛒 @${buyer?.username} bought your ${sr?.icon} ${sr?.name} #${c.serial} for ${c.list_price.toLocaleString()} (you received ${(c.list_price - fee).toLocaleString()}).` });
  return { ok: true };
});

export function hourlyEngageJobs() {
  try { settleChallenge(); } catch (e) { console.error('[challenge]', e.message); }
  try { runDrawIfDue(); } catch (e) { console.error('[draw]', e.message); }
  try { birthdaySweep(); } catch (e) { console.error('[birthday]', e.message); }
}
export const weekKeyPublic = weekKey;
