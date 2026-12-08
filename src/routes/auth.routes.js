import crypto from 'crypto';
import { Router } from 'express';
import { db, getSetting } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  publicUser,
  getUserByLogin,
} from '../auth.js';
import { authRequired } from '../middleware.js';
import { authLimiter } from '../security.js';
import { awardXp, addCoins, addCredit, levelProgress, unlocksFor, grantAchievement } from '../leveling.js';
import { pushAlert } from '../alerts.js';
import { kickUserOtherSessions } from '../realtime.js';
import { recordLoginTelemetry, updateClientTelemetry } from '../telemetry.js';

export const authRouter = Router();

const USERNAME_RE = /^[a-z0-9_]{6,20}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Pick a deterministic pastel background for the default initials avatar.
function defaultAvatar(username) {
  const palette = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6', '#ef4444'];
  let h = 0;
  for (const c of username) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return JSON.stringify({
    type: 'initials',
    value: username.slice(0, 2).toUpperCase(),
    bg: palette[h % palette.length],
  });
}

authRouter.post('/register', authLimiter, (req, res) => {
  if (getSetting('registration_open', '1') !== '1') {
    return res.status(403).json({ error: 'Registration is currently closed' });
  }
  const rawUser = String(req.body?.username || '').trim().toLowerCase();
  const rawEmail = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const username = rawUser;
  const email = rawEmail;
  if (!USERNAME_RE.test(username)) {
    return res.status(400).json({ error: 'Username must be lowercase only and at least 6 characters (a–z, 0–9, _)' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  // Case-insensitive uniqueness: "alice" can't register if "Alice" exists.
  const exists = db
    .prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE')
    .get(username, email);
  if (exists) return res.status(409).json({ error: 'Username or email already taken' });

const SIGNUP_BONUS_COINS = 1_000_000;

  const today = new Date().toISOString().slice(0, 10);
  const info = db
    .prepare(
      `INSERT INTO users (username, email, password_hash, display_name, avatar, mik_credit, last_login, login_streak)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(username, email, hashPassword(password), username, defaultAvatar(username), SIGNUP_BONUS_COINS, today);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  db.prepare('INSERT INTO credit_log (user_id, amount, reason) VALUES (?, ?, ?)').run(
    user.id,
    SIGNUP_BONUS_COINS,
    'welcome signup bonus'
  );
  pushAlert(user.id, 'system', {
    message: `🎉 Welcome to mig33! You received ${SIGNUP_BONUS_COINS.toLocaleString()} FREE bonus coins! Claim up to 1,000,000 more every day in Daily Rewards.`,
  });

  // Auto-join the global lobby so newcomers land somewhere.
  const lobby = db.prepare("SELECT id FROM rooms WHERE slug = 'lobby'").get();
  if (lobby) {
    db.prepare(
      'INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)'
    ).run(lobby.id, user.id);
  }

  // Befriend the Help Bot and welcome them.
  const help = db.prepare("SELECT id FROM users WHERE username = 'mikguide'").get();
  if (help) {
    db.prepare("INSERT OR IGNORE INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'accepted')")
      .run(help.id, user.id);
    pushAlert(user.id, 'system', { message: '👋 mig Guide is now your friend! Message me to learn the games and how to earn migCredit.' });
  }

  const sessionId = crypto.randomBytes(16).toString('hex');
  recordLoginTelemetry({ userId: user.id, sessionId, req, clientMeta: req.body?.client || {}, isSignup: true });
  const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const token = signToken(freshUser, sessionId);
  res.json({ token, user: serialize(freshUser) });
});

authRouter.post('/login', authLimiter, (req, res) => {
  const { login, password, client } = req.body || {};
  const user = getUserByLogin((login || '').trim());
  if (!user || !verifyPassword(password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (user.is_banned) {
    return res.status(403).json({ error: 'You are banned', reason: user.ban_reason });
  }

  applyDailyReward(user);

  // Strict single-device enforcement: issue a brand-new session ID and immediately kick any older device!
  const sessionId = crypto.randomBytes(16).toString('hex');
  const dev = recordLoginTelemetry({ userId: user.id, sessionId, req, clientMeta: client || {}, isSignup: false });
  kickUserOtherSessions(user.id, sessionId, {
    reason: `Signed out: your account was logged in from another device (${dev.deviceLabel || dev.deviceType}).`,
    device: dev.deviceLabel || dev.deviceType,
  });

  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const token = signToken(fresh, sessionId);
  res.json({ token, user: serialize(fresh) });
});

authRouter.post('/logout', authRequired, (req, res) => {
  const sid = req.sessionId || '';
  if (!sid || req.user.active_session_id === sid) {
    const revoked = `revoked:${crypto.randomBytes(6).toString('hex')}`;
    db.prepare("UPDATE users SET active_session_id = ?, active_device_label = '' WHERE id = ?").run(revoked, req.user.id);
  }
  db.prepare(
    "UPDATE user_login_history SET is_active = 0, ended_at = COALESCE(ended_at, datetime('now')) WHERE user_id = ? AND is_active = 1"
  ).run(req.user.id);
  res.json({ ok: true });
});

authRouter.post('/telemetry', authRequired, (req, res) => {
  updateClientTelemetry(req.user.id, req, req.body || {});
  res.json({ ok: true });
});

authRouter.get('/me', authRequired, (req, res) => {
  res.json({ user: serialize(req.user) });
});

// --- Helpers ---------------------------------------------------------------

// Daily login streak + reward, applied at most once per calendar day.
function applyDailyReward(user) {
  const today = new Date().toISOString().slice(0, 10);
  if (user.last_login === today) return;

  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const streak = user.last_login === yesterday ? user.login_streak + 1 : 1;

  db.prepare('UPDATE users SET last_login = ?, login_streak = ? WHERE id = ?').run(
    today,
    streak,
    user.id
  );

  const xp = Number(getSetting('daily_reward_xp', 25)) + Math.min(streak * 5, 100);
  awardXp(user.id, xp, 'daily login');
  if (streak >= 7) grantAchievement(user.id, 'streak_7');
}

export function serialize(user) {
  return {
    ...publicUser(user, { includePrivate: true }),
    progress: levelProgress(user.xp),
    unlocks: unlocksFor(user),
  };
}
