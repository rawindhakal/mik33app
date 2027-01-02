// Admin-editable name colour and badge picture for each role / room position.
import fs from 'fs';
import crypto from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { getSetting, setSetting } from './db.js';

export const BADGE_TIERS = ['founder', 'super_admin', 'platform_admin', 'admin', 'staff', 'moderator', 'country_admin', 'country_mod', 'support',
  'merchant_manager', 'merchant', 'room_owner', 'room_mod', 'game_master', 'ambassador', 'vip_plus', 'vip', 'verified', 'user', 'new_user', 'bot'];
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'uploads', 'badges');
const MAX_BYTES = 300 * 1024;

export function roleStyles() {
  try { return JSON.parse(getSetting('role_styles', '{}') || '{}'); } catch { return {}; }
}

function sniff(buf) {
  if (buf.length < 13) return null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  return null;
}

const removeFile = (url) => {
  const name = String(url || '').match(/^\/uploads\/badges\/([\w.-]+)$/)?.[1];
  if (name) fs.rm(join(DIR, name), { force: true }, () => {});
};

// change = { color?: '#rrggbb' | '', image?: dataUrl, removeImage?: true }
export function saveRoleStyle(tier, change = {}) {
  if (!BADGE_TIERS.includes(tier)) return { error: 'Unknown role' };
  const all = roleStyles();
  const style = { ...(all[tier] || {}) };

  if (change.color !== undefined) {
    if (change.color === '') delete style.color;
    else if (/^#[0-9a-f]{6}$/i.test(String(change.color))) style.color = String(change.color).toLowerCase();
    else return { error: 'Colour must look like #2ff924' };
  }

  let oldBadge = '';
  if (change.image) {
    const buf = Buffer.from(String(change.image).replace(/^data:image\/[a-z+.-]+;base64,/i, ''), 'base64');
    if (buf.length > MAX_BYTES) return { error: 'Badge picture must be under 300 KB' };
    const ext = sniff(buf);
    if (!ext) return { error: 'Upload a PNG, JPG, WebP or GIF picture' };
    const name = `${tier}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(join(DIR, name), buf);
    oldBadge = style.badge;
    style.badge = `/uploads/badges/${name}`;
  } else if (change.removeImage) {
    oldBadge = style.badge;
    delete style.badge;
  }

  if (Object.keys(style).length) all[tier] = style;
  else delete all[tier];
  setSetting('role_styles', JSON.stringify(all));
  removeFile(oldBadge);
  return { styles: all };
}
