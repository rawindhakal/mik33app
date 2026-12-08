import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { db } from './db.js';

export function hashPassword(plain) {
  return bcrypt.hashSync(plain, 10);
}

export function verifyPassword(plain, hash) {
  return bcrypt.compareSync(plain, hash);
}

export function signToken(user, sessionId = null) {
  const payload = { id: user.id, username: user.username };
  if (sessionId) payload.sid = sessionId;
  else if (user.active_session_id) payload.sid = user.active_session_id;
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.tokenTtl,
  });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

export function isTokenRevoked(payload, user) {
  if (!payload?.iat || !user?.password_changed_at) return false;
  return payload.iat < user.password_changed_at;
}

export function isSessionReplaced(payload, user) {
  if (!user?.active_session_id) return false;
  return !payload?.sid || payload.sid !== user.active_session_id;
}

// Whole years between a YYYY-MM-DD date of birth and today (null if unset).
export function ageFromDob(dob) {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(d)) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age >= 0 && age < 150 ? age : null;
}

// Strip sensitive fields (including email unless includePrivate=true) before sending to clients.
export function publicUser(u, { includePrivate = false } = {}) {
  if (!u) return null;
  let avatar = {};
  try {
    avatar = JSON.parse(u.avatar || '{}');
  } catch {
    avatar = {};
  }
  const uname = String(u.username || '').toLowerCase();
  const out = {
    id: u.id,
    username: uname,
    displayName: u.display_name || uname,
    bio: u.bio || '',
    avatar,
    role: u.role,
    level: u.level,
    xp: u.xp,
    mikCredit: u.mik_credit ?? 0,
    status: u.status || 'online',
    statusMessage: u.status_message || '',
    gender: u.gender || '',
    dob: includePrivate ? (u.dob || '') : '',
    age: ageFromDob(u.dob),
    country: u.country || '',
    locationName: u.location_name || '',
    hasLocation: u.lat != null && u.lng != null,
    profileComplete: !!(u.gender && u.dob),
    giftsReceived: u.gifts_received ?? 0,
    giftsWorth: u.gifts_worth ?? 0,
    activeFrame: u.active_frame || '',
    footprints: u.footprints ?? 0,
    isMerchant: false,
    isBot: !!u.is_bot,
    isBanned: !!u.is_banned,
    banReason: includePrivate ? (u.ban_reason || '') : '',
    loginStreak: u.login_streak || 0,
    createdAt: u.created_at,
  };
  if (includePrivate) {
    out.email = u.email;
    out.hasTransferPin = Boolean(u.transfer_pin);
  }
  return out;
}

export function getUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function getUserByLogin(login) {
  // Case-insensitive so "Alice", "alice" and "ALICE" all log into one account.
  return db
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE')
    .get(login, login);
}
