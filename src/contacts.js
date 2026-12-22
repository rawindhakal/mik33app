// "Find friends from your contacts": which numbers in someone's address book belong to people here
// who chose to be found. The numbers are compared and then forgotten: never stored, never logged.
import { db } from './db.js';
import { normalizePhone } from './whatsapp.js';
import { isBlockedEitherWay } from './social.js';

export const MAX_NUMBERS = 2000;

function findable(userId) {
  const row = db.prepare('SELECT privacy_json FROM user_preferences WHERE user_id = ?').get(userId);
  try { return JSON.parse(row?.privacy_json || '{}').find_by_phone === true; } catch { return false; }
}

export function myPhone(userId) {
  const u = db.prepare('SELECT phone, phone_verified FROM users WHERE id = ?').get(userId);
  return { phone: u?.phone || '', verified: !!u?.phone && u.phone === u.phone_verified, findable: findable(userId) };
}

/** Adds a number to an account that has none. A number already on the account stays. */
export function addPhone(userId, raw) {
  const phone = normalizePhone(raw);
  if (!phone || !String(raw).trim().startsWith('+')) return { status: 400, error: 'Enter your number with + and the country code, for example +977…' };
  if (db.prepare('SELECT phone FROM users WHERE id = ?').get(userId)?.phone) return { status: 409, error: 'Your account already has a phone number.' };
  if (db.prepare('SELECT 1 FROM users WHERE phone = ? AND id != ?').get(phone, userId)) return { status: 409, error: 'That phone number is already linked to another account' };
  db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(phone, userId);
  return { ok: true };
}

/**
 * Address books mix "+977 98…", "00977 98…" and plain "098…". A number with its country code must
 * match exactly. One without must be the end of a member's number, with only a country code in
 * front of it, and that member must be in the searcher's own country.
 */
export function matchContacts(me, numbers) {
  const members = db.prepare(`SELECT u.* FROM users u JOIN user_preferences p ON p.user_id = u.id
    WHERE u.phone != '' AND u.id != ? AND u.is_banned = 0 AND u.is_bot = 0 AND json_extract(p.privacy_json, '$.find_by_phone') = 1`).all(me.id);
  const byPhone = new Map(members.map((u) => [u.phone, u]));
  const byTail = new Map();
  for (const u of members) {
    if (me.country && u.country && u.country !== me.country) continue;
    const digits = u.phone.slice(1);
    for (let cc = 1; cc <= 3; cc++) {
      const tail = digits.slice(cc);
      if (tail.length >= 8 && !byTail.has(tail)) byTail.set(tail, u);
    }
  }
  const found = new Map(); // user id -> { user, number as the phone book wrote it }
  for (const given of numbers.slice(0, MAX_NUMBERS)) {
    const text = String(given || '').slice(0, 40).trim();
    let digits = text.replace(/\D/g, '');
    let user;
    if (text.startsWith('+')) user = byPhone.get(`+${digits}`);
    else if (digits.startsWith('00')) user = byPhone.get(`+${digits.slice(2)}`);
    else {
      digits = digits.replace(/^0+/, '');
      user = byPhone.get(`+${digits}`) || byTail.get(digits);
    }
    if (user && !found.has(user.id) && !isBlockedEitherWay(me.id, user.id)) found.set(user.id, { user, number: String(given) });
  }
  return [...found.values()];
}
