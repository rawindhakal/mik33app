// Short video clips (max ~10 MB, up to 15 s checked on the client) for Buzz posts and stories.
import fs from 'fs';
import crypto from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'uploads', 'videos');
fs.mkdirSync(DIR, { recursive: true });
export const MAX_VIDEO_BYTES = 10 * 1024 * 1024;

function sniff(buf) {
  if (buf.length < 16) return null;
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  return null;
}

export function saveVideo(userId, buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) return { error: 'No video received' };
  if (buf.length > MAX_VIDEO_BYTES) return { error: 'Video is too large (max 10 MB, about 15 seconds)' };
  const ext = sniff(buf);
  if (!ext) return { error: 'Only MP4 or WebM videos are supported' };
  const name = `${Number(userId)}-${crypto.randomBytes(16).toString('hex')}.${ext}`;
  fs.writeFileSync(join(DIR, name), buf);
  return { url: `/uploads/videos/${name}` };
}

// Accept only video URLs that this user uploaded through saveVideo().
export function ownVideoUrl(url, userId) {
  const s = String(url || '');
  const m = s.match(/^\/uploads\/videos\/(\d+)-[a-f0-9]{32}\.(mp4|webm)$/);
  return m && Number(m[1]) === Number(userId) && fs.existsSync(join(DIR, s.split('/').pop())) ? s : '';
}

export function removeVideo(url) {
  const name = String(url || '').match(/^\/uploads\/videos\/([\w.-]+)$/)?.[1];
  if (name) fs.rm(join(DIR, name), { force: true }, () => {});
}
