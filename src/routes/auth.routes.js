import { applyReferral } from '../engage.js';
import crypto from 'crypto';
import { autoFollowOfficial } from '../social.js';
import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { config } from '../config.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  publicUser,
  getUserByLogin,
  getUserById,
  ageFromDob,
} from '../auth.js';
import { authRequired } from '../middleware.js';
import { authLimiter } from '../security.js';
import { awardXp, addCoins, addCredit, levelProgress, unlocksFor, grantAchievement } from '../leveling.js';
import { pushAlert } from '../alerts.js';
import { kickUserOtherSessions } from '../realtime.js';
import { recordLoginTelemetry, updateClientTelemetry } from '../telemetry.js';

export const authRouter = Router();

import { checkPassword } from '../auth.js';
import { createRateLimiter } from '../security.js';
import { COUNTRIES } from '../../public/js/countries.js';
import { authSettings, smtpReady, sendMail, otpEmail } from '../mailer.js';
import { extractClientIp, fetchIpGeo } from '../telemetry.js';

const USERNAME_RE = /^[a-z0-9_]{6,20}$/;
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$/;
const RESERVED = new Set(['admin', 'administrator', 'support', 'official', 'mig33', 'mik33', 'moderator', 'staff', 'system', 'root', 'helpdesk', 'security', 'billing', 'superadmin']);
const COUNTRY_CODES = new Set(COUNTRIES.map(([c]) => c));
const SIGNUP_BONUS_COINS = 1_000_000;
const REMEMBER_DAYS = 30;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const DUMMY_HASH = hashPassword('dummy-password-for-timing-equalisation');

const lightLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 40, message: 'Slow down a little.' });
const refreshLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: Number(process.env.AUTH_RATE_MAX) || 60, message: 'Too many attempts.' });
const otpLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 12, message: 'Too many code requests. Try again later.' });

// Pick a deterministic pastel background for the default initials avatar.
function defaultAvatar(username) {
  const palette = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6', '#ef4444'];
  let h = 0;
  for (const c of username) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return JSON.stringify({ type: 'initials', value: username.slice(0, 2).toUpperCase(), bg: palette[h % palette.length] });
}

const verificationOn = () => authSettings().require_email_verification === '1' && smtpReady();
const now = () => Date.now();
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const codeHash = (email, purpose, code) =>
  crypto.createHmac('sha256', config.jwtSecret).update(`${email}|${purpose}|${code}`).digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ---- Email one-time codes ---------------------------------------------------
async function issueOtp(email, purpose, payload = '') {
  const s = authSettings();
  const ttl = Math.max(3, Number(s.otp_ttl_minutes) || 10);
  const last = db.prepare('SELECT created_at FROM email_otps WHERE email = ? AND purpose = ? ORDER BY id DESC LIMIT 1').get(email, purpose);
  if (last && now() - last.created_at < 60_000) {
    const wait = Math.ceil((60_000 - (now() - last.created_at)) / 1000);
    const err = new Error(`Please wait ${wait}s before requesting another code`); err.status = 429; err.retryAfter = wait; throw err;
  }
  const sent = db.prepare('SELECT COUNT(*) c FROM email_otps WHERE email = ? AND created_at > ?').get(email, now() - 3600_000).c;
  if (sent >= 5) { const err = new Error('Too many codes requested for this email. Try again in an hour.'); err.status = 429; throw err; }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  db.prepare("UPDATE email_otps SET used = 1 WHERE email = ? AND purpose = ? AND used = 0").run(email, purpose);
  db.prepare('INSERT INTO email_otps (email, purpose, code_hash, payload, expires_at, created_at) VALUES (?,?,?,?,?,?)')
    .run(email, purpose, codeHash(email, purpose, code), payload, now() + ttl * 60_000, now());
  const mail = otpEmail({ code, purpose, minutes: ttl, name: getSetting('platform_name', 'mig33') });
  try { await sendMail({ to: email, ...mail }); }
  catch (e) {
    db.prepare("UPDATE email_otps SET used = 1 WHERE email = ? AND purpose = ?").run(email, purpose);
    console.error('[mail] send failed:', e.message);
    const err = new Error('We could not send the email right now. Please try again shortly.'); err.status = 503; throw err;
  }
  return { ttlSeconds: ttl * 60, resendIn: 60 };
}

// Returns the matching OTP row (and consumes it) or throws a user-facing error.
function consumeOtp(email, purpose, code) {
  const row = db.prepare('SELECT * FROM email_otps WHERE email = ? AND purpose = ? AND used = 0 ORDER BY id DESC LIMIT 1').get(email, purpose);
  const fail = (m, status = 400) => { const e = new Error(m); e.status = status; throw e; };
  if (!row) fail('Code expired or not found. Request a new one.');
  if (row.expires_at < now()) { db.prepare('UPDATE email_otps SET used = 1 WHERE id = ?').run(row.id); fail('That code has expired. Request a new one.'); }
  if (row.attempts >= 5) { db.prepare('UPDATE email_otps SET used = 1 WHERE id = ?').run(row.id); fail('Too many wrong attempts. Request a new code.', 429); }
  if (!/^\d{6}$/.test(String(code || '')) || !safeEq(row.code_hash, codeHash(email, purpose, String(code)))) {
    db.prepare('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    fail(`Wrong code. ${Math.max(0, 4 - row.attempts)} attempt(s) left.`);
  }
  db.prepare('UPDATE email_otps SET used = 1 WHERE id = ?').run(row.id);
  return row;
}

// ---- Sign-up input validation (shared by both flows) -------------------------
function cleanSignup(body) {
  const st = authSettings();
  const username = String(body?.username || '').trim().toLowerCase();
  const email = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');
  const country = String(body?.country || '').trim().toUpperCase();
  const dob = String(body?.dob || '').trim();
  const gender = ['male', 'female', 'other', 'prefer_not'].includes(body?.gender) ? body.gender : '';
  const fail = (m) => { const e = new Error(m); e.status = 400; throw e; };
  if (!USERNAME_RE.test(username)) fail('Username must be lowercase only and at least 6 characters (a–z, 0–9, _)');
  if (RESERVED.has(username)) fail('That username is reserved');
  if (!EMAIL_RE.test(email) || email.length > 254) fail('Invalid email address');
  const pwErr = checkPassword(password, { username, email });
  if (pwErr) fail(pwErr);
  if (!COUNTRY_CODES.has(country)) fail('Please choose your country');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(new Date(dob))) fail('Enter your date of birth');
  const age = ageFromDob(dob);
  if (age === null || new Date(dob) > new Date()) fail('Enter a valid date of birth');
  const minAge = Number(st.min_signup_age) || 0;
  if (age < minAge) fail(`You must be at least ${minAge} years old to join`);
  let phone = '';
  const digits = String(body?.phone || '').replace(/\D/g, '');
  const cc = String(body?.phoneCode || '').replace(/\D/g, '');
  if (digits || cc) {
    const national = digits.replace(/^0+/, '');
    const full = `${cc}${national}`;
    if (!cc || national.length < 5 || full.length < 8 || full.length > 15) fail('Enter a valid phone number');
    phone = `+${full}`;
  } else if (st.require_phone === '1') fail('Phone number is required');
  return { username, email, password, country, dob, gender, phone, ref: String(body?.ref || '').trim().slice(0, 16) };
}

function assertAvailable({ username, email, phone }) {
  const hit = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE').get(username, email);
  if (hit) { const e = new Error('Username or email already taken'); e.status = 409; throw e; }
  if (phone && db.prepare('SELECT id FROM users WHERE phone = ?').get(phone)) {
    const e = new Error('That phone number is already linked to another account'); e.status = 409; throw e;
  }
}

function createUser(d, passwordHash, emailVerified, req) {
  const today = new Date().toISOString().slice(0, 10);
  const info = db.prepare(
    `INSERT INTO users (username, email, password_hash, display_name, avatar, mik_credit, last_login, login_streak,
                        dob, gender, country, phone, email_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
  ).run(d.username, d.email, passwordHash, d.username, defaultAvatar(d.username), SIGNUP_BONUS_COINS, today,
    d.dob, d.gender, d.country, d.phone, emailVerified ? 1 : 0);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  db.prepare('INSERT INTO credit_log (user_id, amount, reason) VALUES (?, ?, ?)').run(user.id, SIGNUP_BONUS_COINS, 'welcome signup bonus');
  try { applyReferral(user.id, d.ref); } catch {}
  pushAlert(user.id, 'system', {
    message: `🎉 Welcome to mig33! You received ${SIGNUP_BONUS_COINS.toLocaleString()} FREE bonus coins! Claim up to 1,000,000 more every day in Daily Rewards.`,
  });
  autoFollowOfficial(user.id); // everyone follows the official mig33 account from day one
  const lobby = db.prepare("SELECT id FROM rooms WHERE slug = 'lobby'").get();
  if (lobby) db.prepare('INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)').run(lobby.id, user.id);
  const help = db.prepare("SELECT id FROM users WHERE username = 'mikguide'").get();
  if (help) {
    db.prepare("INSERT OR IGNORE INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'accepted')").run(help.id, user.id);
    pushAlert(user.id, 'system', { message: '👋 mig33 Guide is now your friend! Message me to learn the games and how to earn migCredit.' });
  }
  return user;
}

// ---- Session issuing (access JWT + optional remember-me token) ---------------
// Same phone signing in twice within moments (a double tap, a slow reply while the app was minimised,
// a retried request) is NOT "another device": reuse that session so the first token keeps working.
const SAME_DEVICE_WINDOW_S = 180;
function recentSameDeviceSession(user, req) {
  try {
    const ip = extractClientIp(req);
    const ua = String(req.headers['user-agent'] || '');
    const row = db.prepare(
      `SELECT session_id, ip, user_agent FROM user_login_history
       WHERE user_id = ? AND is_active = 1 AND created_at >= datetime('now', ?) ORDER BY id DESC LIMIT 1`
    ).get(user.id, `-${SAME_DEVICE_WINDOW_S} seconds`);
    if (!row || row.session_id !== user.active_session_id) return null;
    if (row.ip !== ip || String(row.user_agent || '') !== ua) return null;
    return row.session_id;
  } catch { return null; }
}

function issueSession(user, req, { remember = false, isSignup = false, client = {} } = {}) {
  const reuse = !isSignup ? recentSameDeviceSession(user, req) : null;
  const sessionId = reuse || crypto.randomBytes(16).toString('hex');
  const dev = reuse
    ? { deviceLabel: '', deviceType: '' }
    : recordLoginTelemetry({ userId: user.id, sessionId, req, clientMeta: client, isSignup });
  if (!isSignup && !reuse) {
    kickUserOtherSessions(user.id, sessionId, {
      reason: `Signed out: your account was logged in from another device (${dev.deviceLabel || dev.deviceType}).`,
      device: dev.deviceLabel || dev.deviceType,
    });
  }
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const out = { token: signToken(fresh, sessionId, remember ? config.tokenTtl : '1d'), user: serialize(fresh) };
  if (remember) out.remember = mintRemember(user.id, sessionId, crypto.randomBytes(8).toString('hex'), dev.deviceLabel || '');
  return out;
}

function mintRemember(userId, sid, family, device) {
  const selector = crypto.randomBytes(9).toString('hex');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const expires = now() + REMEMBER_DAYS * 86400_000;
  db.prepare('INSERT INTO remember_tokens (user_id, selector, token_hash, family, sid, device, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(userId, selector, sha(verifier), family, sid, device, expires, now());
  return { token: `${selector}.${verifier}`, expiresAt: expires };
}

const statusErr = (res, e) => res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong', ...(e.retryAfter ? { retryAfter: e.retryAfter } : {}) });

// ---- Public config & helpers --------------------------------------------------
authRouter.get('/config', lightLimiter, (req, res) => {
  const st = authSettings();
  res.json({
    registrationOpen: getSetting('registration_open', '1') === '1',
    emailVerification: verificationOn(),
    requirePhone: st.require_phone === '1',
    minAge: Number(st.min_signup_age) || 0,
    otpMinutes: Number(st.otp_ttl_minutes) || 10,
    platform: getSetting('platform_name', 'mig33'),
  });
});

// Best-guess country from the caller's IP (for pre-selecting the sign-up form).
authRouter.get('/geo', lightLimiter, async (req, res) => {
  const hdr = String(req.headers['cf-ipcountry'] || req.headers['x-vercel-ip-country'] || '').toUpperCase();
  if (COUNTRY_CODES.has(hdr)) return res.json({ country: hdr });
  try {
    const g = await fetchIpGeo(extractClientIp(req));
    const cc = String(g?.countryCode || '').toUpperCase();
    res.json({ country: COUNTRY_CODES.has(cc) ? cc : '' });
  } catch { res.json({ country: '' }); }
});

authRouter.get('/check', lightLimiter, (req, res) => {
  const out = {};
  if (req.query.username !== undefined) {
    const u = String(req.query.username).trim().toLowerCase();
    out.username = !USERNAME_RE.test(u) ? 'invalid' : RESERVED.has(u) ? 'reserved'
      : db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE').get(u) ? 'taken' : 'free';
  }
  res.json(out);
});

// ---- Register ----------------------------------------------------------------
authRouter.post('/register', authLimiter, async (req, res) => {
  try {
    if (getSetting('registration_open', '1') !== '1') return res.status(403).json({ error: 'Registration is currently closed' });
    const d = cleanSignup(req.body);
    assertAvailable(d);
    const hash = hashPassword(d.password);
    if (verificationOn()) {
      const { password, ...rest } = d;
      const info = await issueOtp(d.email, 'register', JSON.stringify({ ...rest, hash }));
      return res.json({ verify: true, email: d.email, ...info });
    }
    const user = createUser(d, hash, false, req);
    res.json(issueSession(user, req, { remember: !!req.body?.remember, isSignup: true, client: req.body?.client || {} }));
  } catch (e) { statusErr(res, e); }
});

authRouter.post('/resend', authLimiter, otpLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const purpose = req.body?.purpose === 'reset' ? 'reset' : 'register';
    const prev = db.prepare('SELECT payload FROM email_otps WHERE email = ? AND purpose = ? ORDER BY id DESC LIMIT 1').get(email, purpose);
    if (purpose === 'register') {
      if (!prev?.payload) return res.status(400).json({ error: 'Start sign-up again' });
      return res.json(await issueOtp(email, 'register', prev.payload));
    }
    if (db.prepare('SELECT 1 FROM users WHERE email = ? COLLATE NOCASE').get(email)) await issueOtp(email, 'reset');
    res.json({ ttlSeconds: (Number(authSettings().otp_ttl_minutes) || 10) * 60, resendIn: 60 });
  } catch (e) { statusErr(res, e); }
});

authRouter.post('/verify', authLimiter, (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const row = consumeOtp(email, 'register', req.body?.code);
    const d = JSON.parse(row.payload || '{}');
    if (!d.username || !d.hash) return res.status(400).json({ error: 'Start sign-up again' });
    assertAvailable(d);
    const user = createUser(d, d.hash, true, req);
    res.json(issueSession(user, req, { remember: !!req.body?.remember, isSignup: true, client: req.body?.client || {} }));
  } catch (e) { statusErr(res, e); }
});

// ---- Verify the email of an existing account (compulsory when the admin switches it on) ----
authRouter.post('/email/send', authRequired, authLimiter, otpLimiter, async (req, res) => {
  try {
    const u = req.user;
    const want = String(req.body?.email || u.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(want) || want.length > 254) return res.status(400).json({ error: 'Enter a valid email address' });
    if (want !== String(u.email || '').toLowerCase()
        && db.prepare('SELECT 1 FROM users WHERE email = ? COLLATE NOCASE AND id != ?').get(want, u.id)) {
      return res.status(409).json({ error: 'That email is already used by another account' });
    }
    if (!smtpReady()) return res.status(503).json({ error: 'Email is not available right now' });
    const info = await issueOtp(want, 'verify', JSON.stringify({ uid: u.id }));
    res.json({ email: want, ...info });
  } catch (e) { statusErr(res, e); }
});

authRouter.post('/email/confirm', authRequired, authLimiter, (req, res) => {
  try {
    const u = req.user;
    const email = String(req.body?.email || u.email || '').trim().toLowerCase();
    const row = consumeOtp(email, 'verify', req.body?.code);
    if (JSON.parse(row.payload || '{}').uid !== u.id) return res.status(400).json({ error: 'Code expired or not found. Request a new one.' });
    if (email !== String(u.email || '').toLowerCase()
        && db.prepare('SELECT 1 FROM users WHERE email = ? COLLATE NOCASE AND id != ?').get(email, u.id)) {
      return res.status(409).json({ error: 'That email is already used by another account' });
    }
    db.prepare('UPDATE users SET email = ?, email_verified = 1 WHERE id = ?').run(email, u.id);
    res.json({ ok: true, user: serialize(getUserById(u.id)) });
  } catch (e) { statusErr(res, e); }
});

// ---- Login -----------------------------------------------------------------
authRouter.post('/login', authLimiter, (req, res) => {
  const { login, password, client, remember } = req.body || {};
  const user = getUserByLogin(String(login || '').trim());
  if (user && user.locked_until > now()) {
    const mins = Math.ceil((user.locked_until - now()) / 60000);
    return res.status(429).json({ error: `Too many failed attempts. Try again in ${mins} min or reset your password.`, code: 'LOCKED' });
  }
  // Always run one bcrypt compare so timing never reveals whether the account exists.
  const ok = verifyPassword(String(password || ''), user ? user.password_hash : DUMMY_HASH) && !!user;
  if (!ok) {
    if (user) {
      const fails = (user.locked_until && user.locked_until <= now() ? 0 : user.failed_logins) + 1;
      if (fails >= MAX_FAILS) db.prepare('UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?').run(now() + LOCK_MS, user.id);
      else db.prepare('UPDATE users SET failed_logins = ? WHERE id = ?').run(fails, user.id);
    }
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (user.is_banned) return res.status(403).json({ error: 'You are banned', reason: user.ban_reason });
  if (user.failed_logins || user.locked_until) db.prepare('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?').run(user.id);
  applyDailyReward(user);
  res.json(issueSession(user, req, { remember: !!remember, client: client || {} }));
});

// Auto-login: swap a remember-me token for a fresh access token (and rotate the token).
authRouter.post('/refresh', refreshLimiter, (req, res) => {
  const [selector, verifier] = String(req.body?.refreshToken || '').split('.');
  const deny = (m = 'Please sign in again') => res.status(401).json({ error: m, code: 'REFRESH_INVALID' });
  if (!selector || !verifier) return deny();
  const row = db.prepare('SELECT * FROM remember_tokens WHERE selector = ?').get(selector);
  if (!row || row.expires_at < now()) return deny();
  if (!safeEq(row.token_hash, sha(verifier))) {
    db.prepare('DELETE FROM remember_tokens WHERE family = ?').run(row.family); // someone guessed a selector — kill the family
    return deny();
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user || user.is_banned) return deny();
  if (user.password_changed_at && Math.floor(row.created_at / 1000) < user.password_changed_at) {
    db.prepare('DELETE FROM remember_tokens WHERE user_id = ?').run(user.id);
    return deny();
  }
  if (user.active_session_id !== row.sid) { // another device took over this account
    db.prepare('DELETE FROM remember_tokens WHERE family = ?').run(row.family);
    return res.status(401).json({ error: 'Signed out: your account was logged in from another device.', code: 'SESSION_REPLACED' });
  }
  // Rotate; keep the old one alive for 2 minutes so a lost response doesn't sign the user out.
  db.prepare('UPDATE remember_tokens SET expires_at = ?, last_used = ? WHERE id = ?').run(Math.min(row.expires_at, now() + 120_000), now(), row.id);
  const remember = mintRemember(user.id, row.sid, row.family, row.device);
  db.prepare('DELETE FROM remember_tokens WHERE user_id = ? AND expires_at < ?').run(user.id, now());
  res.json({ token: signToken(user, row.sid), user: serialize(user), remember });
});

// ---- Forgot / reset password ---------------------------------------------------
authRouter.post('/forgot', authLimiter, otpLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const generic = { ok: true, ttlSeconds: (Number(authSettings().otp_ttl_minutes) || 10) * 60, resendIn: 60 };
  if (!smtpReady()) return res.status(503).json({ error: 'Password reset by email is not available right now. Contact support.' });
  if (!EMAIL_RE.test(email)) return res.json(generic);
  try {
    if (db.prepare('SELECT 1 FROM users WHERE email = ? COLLATE NOCASE').get(email)) await issueOtp(email, 'reset');
  } catch (e) { if (e.status === 429) return statusErr(res, e); }
  res.json(generic); // same answer whether or not the account exists
});

authRouter.post('/reset', authLimiter, (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);
    if (!user) { const e = new Error('Wrong code. 0 attempt(s) left.'); e.status = 400; throw e; }
    const pwErr = checkPassword(String(req.body?.password || ''), { username: user.username, email });
    if (pwErr) { const e = new Error(pwErr); e.status = 400; throw e; }
    consumeOtp(email, 'reset', req.body?.code);
    db.prepare('UPDATE users SET password_hash = ?, password_changed_at = ?, failed_logins = 0, locked_until = 0, email_verified = 1 WHERE id = ?')
      .run(hashPassword(String(req.body.password)), Math.floor(Date.now() / 1000), user.id);
    db.prepare('DELETE FROM remember_tokens WHERE user_id = ?').run(user.id);
    res.json({ ok: true });
  } catch (e) { statusErr(res, e); }
});

authRouter.post('/logout', authRequired, (req, res) => {
  const sid = req.sessionId || '';
  if (!sid || req.user.active_session_id === sid) {
    const revoked = `revoked:${crypto.randomBytes(6).toString('hex')}`;
    db.prepare("UPDATE users SET active_session_id = ?, active_device_label = '' WHERE id = ?").run(revoked, req.user.id);
  }
  db.prepare('DELETE FROM remember_tokens WHERE user_id = ?').run(req.user.id);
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
