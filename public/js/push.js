// Web push for the PWA via Firebase Cloud Messaging. The Firebase SDK is served from /vendor (CSP: same-origin only).
import { api } from './api.js';

const LS = 'mig33_push_token';
let cfgP = null;
const getCfg = () => (cfgP ||= api.get('/push/config').catch(() => ({ enabled: false })));

const loadScript = (src) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
});

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function pushAvailable() { return pushSupported() && !!(await getCfg()).enabled; }
export const pushOn = () => pushSupported() && Notification.permission === 'granted' && !!localStorage.getItem(LS);

async function messaging() {
  const cfg = await getCfg();
  await loadScript('/vendor/firebase-app-compat.js');
  await loadScript('/vendor/firebase-messaging-compat.js');
  const fb = window.firebase;
  if (!fb.apps.length) fb.initializeApp(cfg.config);
  return { m: fb.messaging(), cfg };
}

/** Asks for permission (needs a user gesture), registers this browser's token with the server. */
export async function enablePush() {
  if (!(await pushAvailable())) throw new Error('Push notifications are not set up on this server yet');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications are blocked — allow them in your browser settings');
  return syncPush();
}

/** Re-registers the token silently when permission was already granted (token can rotate). */
export async function syncPush() {
  if (!(await pushAvailable()) || Notification.permission !== 'granted') return false;
  const { m, cfg } = await messaging();
  const reg = await navigator.serviceWorker.ready;
  const token = await m.getToken({ vapidKey: cfg.vapidKey, serviceWorkerRegistration: reg });
  if (!token) return false;
  await api.post('/push/register', { token, platform: 'web' });
  localStorage.setItem(LS, token);
  return true;
}

export async function disablePush() {
  const token = localStorage.getItem(LS);
  localStorage.removeItem(LS);
  if (token) { try { await api.post('/push/unregister', { token }); } catch { /* offline */ } }
  try { const { m } = await messaging(); await m.deleteToken(); } catch { /* ignore */ }
}

/** Called after login: keep a granted browser registered; never prompts by itself. */
export function initPush() {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  syncPush().catch(() => {});
}
