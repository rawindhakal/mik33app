// Photo sharing for chatrooms, DMs and Buzz. Files get unguessable names under public/uploads/photos.
import fs from 'fs';
import crypto from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'uploads', 'photos');
fs.mkdirSync(DIR, { recursive: true });
const MAX_BYTES = 2 * 1024 * 1024;

function sniff(buf) {
  if (buf.length > 12) {
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    if (buf.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  }
  return null;
}

export function saveImage(userId, data) {
  const b64 = String(data || '').replace(/^data:image\/[a-z+.-]+;base64,/i, '');
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length) return { error: 'No photo received' };
  if (buf.length > MAX_BYTES) return { error: 'Photo is too large (max 2 MB)' };
  const ext = sniff(buf);
  if (!ext) return { error: 'Only JPG, PNG, WebP or GIF photos are supported' };
  const name = `${Number(userId)}-${crypto.randomBytes(16).toString('hex')}.${ext}`;
  fs.writeFileSync(join(DIR, name), buf);
  return { url: `/uploads/photos/${name}` };
}

// Accept only photo URLs that this user uploaded through saveImage().
export function ownPhotoUrl(url, userId) {
  const s = String(url || '');
  const m = s.match(/^\/uploads\/photos\/(\d+)-[a-f0-9]{32}\.(jpg|png|webp|gif)$/);
  return m && Number(m[1]) === Number(userId) && fs.existsSync(join(DIR, s.split('/').pop())) ? s : '';
}

export function removePhoto(url) {
  const name = String(url || '').match(/^\/uploads\/photos\/([\w.-]+)$/)?.[1];
  if (name) fs.rm(join(DIR, name), { force: true }, () => {});
}
