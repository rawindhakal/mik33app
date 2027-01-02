// Two-step sign-in for the admin panel (TOTP, RFC 6238), and who may reach which admin route.
import crypto from 'crypto';
import { db } from './db.js';
import { config } from './config.js';
import { can, hasPanelAccess } from './perms.js';
import { DESK_ROLES } from './roles.js';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASS_HOURS = 12;

export function base32(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return bits ? out + B32[(value << (5 - bits)) & 31] : out;
}
function unbase32(s) {
  let bits = 0, value = 0; const out = [];
  for (const ch of s) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export function codeAt(secret, step) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', unbase32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
const stepNow = () => Math.floor(Date.now() / 30000);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const row = (id) => db.prepare('SELECT * FROM admin_totp WHERE user_id = ?').get(id);

export const enabled = (userId) => !!row(userId)?.enabled;

export function enrol(user) {
  if (enabled(user.id)) return { error: 'Two-step sign-in is already on.' };
  const secret = base32(crypto.randomBytes(20));
  db.prepare('INSERT INTO admin_totp (user_id, secret) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET secret = excluded.secret').run(user.id, secret);
  return { secret, uri: `otpauth://totp/mivoo%20admin:${encodeURIComponent(user.username)}?secret=${secret}&issuer=mivoo%20admin` };
}

// A code works once. A recovery code may be used in its place, also once.
export function checkCode(userId, code) {
  const r = row(userId);
  if (!r) return false;
  const given = String(code || '').replace(/[\s-]/g, '').toLowerCase();
  const now = stepNow();
  for (const step of [now - 1, now, now + 1]) {
    if (step > r.last_step && codeAt(r.secret, step) === given) {
      db.prepare('UPDATE admin_totp SET last_step = ? WHERE user_id = ?').run(step, userId);
      return true;
    }
  }
  const left = JSON.parse(r.recovery || '[]');
  const i = left.indexOf(sha(given));
  if (i < 0) return false;
  left.splice(i, 1);
  db.prepare('UPDATE admin_totp SET recovery = ? WHERE user_id = ?').run(JSON.stringify(left), userId);
  return true;
}

export function confirm(userId, code) {
  if (!checkCode(userId, code)) return null;
  const recovery = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex'));
  db.prepare('UPDATE admin_totp SET enabled = 1, recovery = ? WHERE user_id = ?').run(JSON.stringify(recovery.map(sha)), userId);
  return recovery;
}
export const disable = (userId) => db.prepare('DELETE FROM admin_totp WHERE user_id = ?').run(userId);

const sign = (userId, sid, exp) => crypto.createHmac('sha256', config.jwtSecret).update(`2fa.${userId}.${sid}.${exp}`).digest('hex');
export function mintPass(userId, sid) {
  const exp = Date.now() + PASS_HOURS * 3600000;
  return `${exp}.${sign(userId, sid, exp)}`;
}
function passOk(req) {
  const [exp, mac] = String(req.headers['x-admin-pass'] || '').split('.');
  if (!mac || Number(exp) < Date.now()) return false;
  const want = sign(req.user.id, req.sessionId, exp);
  return mac.length === want.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want));
}
export function secondStep(req, res, next) {
  if (req.path.startsWith('/2fa') || req.path === '/me-permissions') return next();
  // Two-step sign-in is compulsory for everyone who can use the panel.
  if (!enabled(req.user.id)) return res.status(403).json({ error: 'Set up two-step sign-in to use the admin panel.', code: 'TOTP_SETUP' });
  if (passOk(req)) return next();
  res.status(401).json({ error: 'Enter your two-step code.', code: 'TOTP_REQUIRED' });
}

// Roles given "see reports" but not the whole panel reach these and nothing else.
const REPORT_ROUTES = [/^\/queue(\/resolve)?$/, /^\/attention$/, /^\/me-permissions$/, /^\/lives(\/[\w-]+\/end)?$/, /^\/media(\/remove)?$/, /^\/2fa/, /^\/users\/\d+\/record$/];
export function panelGate(req, res, next) {
  if (hasPanelAccess(req.user)) return next();
  if (DESK_ROLES.includes(req.user.role) && /^\/(desk(\/|$)|2fa|me-permissions$)/.test(req.path)) return next();
  if (can(req.user, 'panel.reports') && REPORT_ROUTES.some((r) => r.test(req.path))) return next();
  res.status(403).json({ error: 'The admin panel is only for Platform Admin and Super Admin accounts' });
}
