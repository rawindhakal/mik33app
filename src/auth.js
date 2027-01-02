import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { db } from './db.js';
import { isOnline } from './realtime.js';

export function hashPassword(plain) {
  return bcrypt.hashSync(plain, 12);
}

export function verifyPassword(plain, hash) {
  return bcrypt.compareSync(plain, hash);
}

export function signToken(user, sessionId = null, ttl = config.tokenTtl) {
  const payload = { id: user.id, username: user.username };
  if (sessionId) payload.sid = sessionId;
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: ttl,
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
  if (!payload?.iat) return false;
  const since = Math.max(user?.password_changed_at || 0, user?.sessions_revoked_at || 0);
  return !!since && payload.iat < since;
}

// Any number of devices may be signed in at once. A session only stops working when that
// sign-in is ended (logout, or an administrator signing the account out).
export function isSessionEnded(sid, userId) {
  if (!sid) return false;
  const row = db.prepare('SELECT is_active FROM user_login_history WHERE session_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1').get(sid, userId);
  return !!row && !row.is_active;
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
    // Someone with no live connection is Offline to everyone else, whatever status they last picked.
    status: includePrivate || u.is_bot || u.id < 0 || isOnline(u.id) ? (u.status === 'busy' ? 'dnd' : (u.status || 'online')) : 'offline',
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
    mood: u.mood || '',
    createdAt: u.created_at,
  };
  // mivooCredit is only ever sent to its owner (and admin tools) — never in profiles, lists or rooms.
  if (includePrivate) {
    out.mikCredit = u.mik_credit ?? 0;
    out.email = u.email;
    out.phone = u.phone || '';
    out.emailVerified = !!u.email_verified;
    out.countryLocked = !!u.country;
    out.hasTransferPin = Boolean(u.transfer_pin);
  }
  return out;
}

// Password policy for new passwords (bcrypt only reads the first 72 bytes).
const COMMON = new Set(['password','password1','password123','12345678','123456789','1234567890','qwertyui','qwerty123','iloveyou','admin1234','letmein123','welcome123','abc12345','11111111','00000000','mig33mig33','passw0rd','p@ssw0rd','qwertyuiop']);
export function checkPassword(pw, { username = '', email = '' } = {}) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters';
  if (Buffer.byteLength(pw) > 72) return 'Password is too long (max 72 characters)';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password needs at least one letter and one number';
  const low = pw.toLowerCase();
  if (COMMON.has(low)) return 'That password is too common — choose another';
  if (username && low.includes(String(username).toLowerCase())) return 'Password must not contain your username';
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) return 'Password must not contain your email name';
  return '';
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
