// Free phone verification over WhatsApp ("reverse OTP"): the user sends us a one-time code, we never message them.
// Messages arrive from a self-hosted WAHA gateway (https://github.com/devlikeapro/waha) as signed webhooks.
import crypto from 'crypto';
import { db } from './db.js';

function ensureColumn(table, column, ddl) {
  const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
db.exec(`CREATE TABLE IF NOT EXISTS whatsapp_codes (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code       TEXT NOT NULL UNIQUE,
  phone      TEXT NOT NULL,
  expires_at INTEGER NOT NULL
)`);
// The number that was proven. Verified only while it still equals users.phone.
ensureColumn('users', 'phone_verified', "phone_verified TEXT DEFAULT ''");

const TTL_MS = 10 * 60 * 1000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /\bMIG-([A-HJ-NP-Z2-9]{8})\b/i;

const config = () => ({
  number: String(process.env.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
  hmacKey: process.env.WHATSAPP_HOOK_HMAC_KEY || '',
  url: String(process.env.WAHA_URL || '').replace(/\/$/, ''),
  apiKey: process.env.WAHA_API_KEY || '',
});
export const whatsappEnabled = () => { const c = config(); return !!(c.number && c.hmacKey); };

export function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : '';
}

export function phoneStatus(userId) {
  const u = db.prepare('SELECT phone, phone_verified FROM users WHERE id = ?').get(userId);
  return { enabled: whatsappEnabled(), phone: u?.phone || '', verified: !!u?.phone && u.phone === u.phone_verified };
}

export function startVerification(user, rawPhone) {
  if (!whatsappEnabled()) return { status: 503, error: 'WhatsApp verification is not available yet.' };
  const row = db.prepare('SELECT phone FROM users WHERE id = ?').get(user.id);
  // A number already on the account stays; only an account without one may add it here.
  const phone = row?.phone || normalizePhone(rawPhone);
  if (!phone) return { status: 400, error: 'Enter your phone number with the country code.' };
  if (db.prepare('SELECT 1 FROM users WHERE phone = ? AND id != ?').get(phone, user.id)) {
    return { status: 409, error: 'That phone number is already linked to another account' };
  }
  const code = Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
  db.prepare(`INSERT INTO whatsapp_codes (user_id, code, phone, expires_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET code = excluded.code, phone = excluded.phone, expires_at = excluded.expires_at`)
    .run(user.id, code, phone, Date.now() + TTL_MS);
  // The account name is in the message so nobody can be talked into verifying someone else's account unknowingly.
  const text = `MIG-${code}\nI am verifying my number for the mig33 account @${user.username}`;
  return { phone, link: `https://wa.me/${config().number}?text=${encodeURIComponent(text)}` };
}

export function validSignature(raw, header) {
  const { hmacKey } = config();
  if (!hmacKey || !Buffer.isBuffer(raw)) return false;
  const expected = Buffer.from(crypto.createHmac('sha512', hmacKey).update(raw).digest('hex'));
  const given = Buffer.from(String(header || '').toLowerCase());
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

const jidPhone = (jid) => {
  const m = String(jid || '').match(/^(\d+)(?::\d+)?@(c\.us|s\.whatsapp\.net)$/);
  return m ? `+${m[1]}` : '';
};

// WhatsApp often hides the sender behind an "@lid" id; the real number is elsewhere in the payload or via the API.
async function senderPhone(payload, session) {
  const direct = jidPhone(payload.from) || jidPhone(payload._data?.key?.remoteJidAlt) || jidPhone(payload._data?.Info?.SenderAlt);
  if (direct) return direct;
  const { url, apiKey } = config();
  if (!url || !String(payload.from).endsWith('@lid')) return '';
  try {
    const res = await fetch(`${url}/api/${encodeURIComponent(session || 'default')}/lids/${encodeURIComponent(payload.from)}`, {
      headers: apiKey ? { 'X-Api-Key': apiKey } : {}, signal: AbortSignal.timeout(5000),
    });
    return res.ok ? jidPhone((await res.json()).pn) : '';
  } catch { return ''; }
}

// Returns the verified user id, or 0 when the message is not a valid verification.
export async function handleMessage(event) {
  const p = event?.payload;
  if (event?.event !== 'message' || !p || p.fromMe) return 0;
  if (!/@(c\.us|lid|s\.whatsapp\.net)$/.test(String(p.from))) return 0; // groups, channels, status
  const code = String(p.body || '').match(CODE_RE)?.[1]?.toUpperCase();
  if (!code) return 0;
  const pending = db.prepare('SELECT * FROM whatsapp_codes WHERE code = ? AND expires_at > ?').get(code, Date.now());
  if (!pending) return 0;
  if ((await senderPhone(p, event.session)) !== pending.phone) return 0;
  return db.transaction(() => {
    // Used once, even if the gateway delivers the same message twice.
    if (!db.prepare('DELETE FROM whatsapp_codes WHERE code = ?').run(code).changes) return 0;
    if (db.prepare('SELECT 1 FROM users WHERE phone = ? AND id != ?').get(pending.phone, pending.user_id)) return 0;
    db.prepare('UPDATE users SET phone = ?, phone_verified = ? WHERE id = ?').run(pending.phone, pending.phone, pending.user_id);
    return pending.user_id;
  })();
}
