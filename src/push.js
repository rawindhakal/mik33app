// Firebase Cloud Messaging (push) for the PWA and the Android app.
// Credentials live ONLY in the server environment (never in git):
//   FIREBASE_SERVICE_ACCOUNT_FILE=/path/to/service-account.json   (or FIREBASE_SERVICE_ACCOUNT='{"type":...}')
//   FIREBASE_WEB_CONFIG='{"apiKey":"…","authDomain":"…","projectId":"…","messagingSenderId":"…","appId":"…"}'
//   FIREBASE_VAPID_KEY=<Web Push certificate key pair from Firebase console>
//   FIREBASE_ANDROID_CONFIG='{"apiKey":"…","appId":"…","projectId":"…","messagingSenderId":"…"}'
// Without them every function here is a harmless no-op.
import { readFileSync } from 'node:fs';
import { db } from './db.js';
import { isOnline } from './realtime.js';

db.exec(`
CREATE TABLE IF NOT EXISTS push_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL DEFAULT 'web',
  created_at TEXT DEFAULT (datetime('now')),
  last_used TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens(user_id);`);

let messagingP = null;
function serviceAccount() {
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT) return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    if (process.env.FIREBASE_SERVICE_ACCOUNT_FILE) return JSON.parse(readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE, 'utf8'));
  } catch (e) { console.error('[push] bad service account:', e.message); }
  return null;
}
export const pushConfigured = () => !!(process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_FILE);

function getMessaging() {
  if (!messagingP) {
    messagingP = (async () => {
      const sa = serviceAccount();
      if (!sa) return null;
      try {
        const { initializeApp, cert } = await import('firebase-admin/app');
        const { getMessaging: gm } = await import('firebase-admin/messaging');
        return gm(initializeApp({ credential: cert(sa) }, 'mig33-push'));
      } catch (e) { console.error('[push] firebase-admin unavailable:', e.message); return null; }
    })();
  }
  return messagingP;
}

const parseEnv = (k) => { try { return process.env[k] ? JSON.parse(process.env[k]) : null; } catch { return null; } };

export function webPushConfig() {
  const cfg = parseEnv('FIREBASE_WEB_CONFIG');
  const vapidKey = process.env.FIREBASE_VAPID_KEY || '';
  return cfg && vapidKey && pushConfigured() ? { config: cfg, vapidKey } : null;
}

/** Android app options (apiKey, appId, projectId, messagingSenderId) — lets the APK start Firebase without google-services.json. */
export function androidPushConfig() {
  const cfg = parseEnv('FIREBASE_ANDROID_CONFIG');
  return cfg && pushConfigured() ? cfg : null;
}

export function saveToken(userId, token, platform) {
  const plat = platform === 'android' ? 'android' : 'web';
  db.prepare(`INSERT INTO push_tokens (user_id, token, platform) VALUES (?, ?, ?)
    ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform, last_used = datetime('now')`).run(userId, String(token).slice(0, 4096), plat);
  // One device keeps one account: cap tokens per user so a stale list cannot grow forever.
  db.prepare('DELETE FROM push_tokens WHERE user_id = ? AND id NOT IN (SELECT id FROM push_tokens WHERE user_id = ? ORDER BY last_used DESC LIMIT 8)').run(userId, userId);
}
export const dropToken = (token, userId = null) => userId
  ? db.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').run(token, userId)
  : db.prepare('DELETE FROM push_tokens WHERE token = ?').run(token);

const TITLES = {
  dm: '✉️ New message', mention: '📣 You were mentioned', gift: '🎁 Gift received', follow: '➕ New follower', friend_request: '➕ New follower',
  friend_accept: '🤝 You are friends now', beam_buzz: '⚡ BuzzBeam', beam_accept: '⚡ Buzz accepted', buzz_repost: '🔁 Reposted', credit: '💳 mivooCredit', level_up: '🎉 Level up!', achievement: '🏆 Achievement', announcement: '📢 mivoo',
  buzz_comment: '💬 New comment', live_started: '🔴 Live now', post_suggestion: '✨ New for you', buzz_like: '❤️ New like', event: '🎟️ Events', system: 'mivoo',
};

/** Pushes to every device of the user — only when they are offline (an open app already shows it live). */
export async function sendPush(userId, { title, body, data = {} }, { force = false } = {}) {
  if (!force && isOnline(userId)) return 0;
  const rows = db.prepare('SELECT token, platform FROM push_tokens WHERE user_id = ?').all(userId);
  if (!rows.length) return 0;
  const messaging = await getMessaging();
  if (!messaging) return 0;
  const strData = Object.fromEntries(Object.entries({ ...data, title, body }).map(([k, v]) => [k, String(v ?? '')]));
  let sent = 0;
  await Promise.all(rows.map(async (r) => {
    try {
      await messaging.send({
        token: r.token,
        data: strData,
        ...(r.platform === 'android'
          ? { notification: { title, body }, android: { priority: 'high', notification: { channelId: 'mig33_push', sound: 'default', tag: strData.tag || undefined } } }
          : { webpush: { headers: { Urgency: 'high', TTL: '86400' } } }),
      });
      sent++;
    } catch (e) {
      const code = e?.errorInfo?.code || e?.code || '';
      if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test(code)) dropToken(r.token);
      else console.error('[push] send failed:', code || e.message);
    }
  }));
  return sent;
}

/** Called from pushAlert(): turns an in-app alert into a push. Never throws. */
export function pushForAlert(userId, type, payload = {}) {
  try {
    if (!pushConfigured()) return;
    // "Push notifications" off silences the phone only; the in-app list still fills.
    const prefs = db.prepare('SELECT notif_json FROM user_preferences WHERE user_id = ?').get(userId);
    const must = ['credit', 'dm', 'system', 'announcement'].includes(type);
    if (!must && prefs?.notif_json && JSON.parse(prefs.notif_json).push_enabled === false) return;
    const body = String(payload.message || payload.snippet || '').replace(/:[a-z]{2,10}_[a-z]+:/g, '🙂').replace(/^[^\p{L}\p{N}@"]+/u, '').slice(0, 140) || 'Open mivoo to see what is new';
    const data = { type, tag: `${type}:${payload.roomId || payload.fromId || ''}` };
    if (payload.roomId) data.roomId = payload.roomId;
    if (payload.isDm) data.dm = '1';
    if (payload.eventId) data.eventId = String(payload.eventId);
    if (payload.buzzId) data.buzzId = String(payload.buzzId);
    if (payload.liveId) data.liveId = String(payload.liveId);
    if (payload.fromId) data.fromId = String(payload.fromId);
    sendPush(userId, { title: TITLES[type] || 'mivoo', body, data }).catch(() => {});
  } catch { /* push must never break the alert flow */ }
}
