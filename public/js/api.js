// Thin REST client. Stores the JWT in localStorage and attaches it to requests.
// One-time rename mik33_* -> mig33_* (keeps people signed in across the rename; old installed apps still write the old keys).
(function migrateLegacyKeys() {
  try {
    for (const st of [localStorage, sessionStorage]) {
      for (const k of Object.keys(st)) {
        if (!k.startsWith('mik33_')) continue;
        const nk = 'mig33_' + k.slice(6);
        if (st.getItem(nk) == null) st.setItem(nk, st.getItem(k));
        st.removeItem(k);
      }
    }
  } catch {}
})();
const TOKEN_KEY = 'mig33_token';
const REFRESH_KEY = 'mig33_refresh';

// Remember-me keeps the session in localStorage plus a rotating refresh token (auto-login);
// otherwise the session lives in sessionStorage and ends when the tab/browser closes.
export const auth = {
  get token() { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY); },
  set token(v) {
    if (v) { (sessionStorage.getItem(TOKEN_KEY) ? sessionStorage : localStorage).setItem(TOKEN_KEY, v); return; }
    localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(REFRESH_KEY);
  },
  get refresh() { try { return JSON.parse(localStorage.getItem(REFRESH_KEY) || 'null'); } catch { return null; } },
  // Store the session returned by login/register/verify/refresh.
  save({ token, remember }, keep) {
    sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
    if (keep && remember) { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(REFRESH_KEY, JSON.stringify(remember)); }
    else { sessionStorage.setItem(TOKEN_KEY, token); localStorage.removeItem(REFRESH_KEY); }
  },
};

let refreshing = null;
// Trade the remember-me token for a new session. Resolves to the user, or null if it can't.
export function refreshSession() {
  const r = auth.refresh;
  if (!r || r.expiresAt < Date.now()) return Promise.resolve(null);
  if (!refreshing) {
    refreshing = fetch('/api/auth/refresh', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: r.token }),
    }).then(async (res) => {
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.token) { auth.save(d, true); return d.user; }
      if (res.status === 401) { auth.token = null; if (d.code === 'SESSION_REPLACED') window.dispatchEvent(new CustomEvent('mik:session-kicked', { detail: { reason: d.error } })); }
      return null;
    }).catch(() => null).finally(() => { refreshing = null; });
  }
  return refreshing;
}

export const analyticsAllowed = () => localStorage.getItem('mig33_analytics') === '1';
export const setAnalytics = (on) => localStorage.setItem('mig33_analytics', on ? '1' : '0');

export function collectClientMeta() {
  if (!analyticsAllowed()) return { platform: 'web', analytics: false };
  try {
    const qs = new URLSearchParams(location.search);
    const savedUtm = JSON.parse(sessionStorage.getItem('mig33_utm') || '{}');
    const utmSource = qs.get('utm_source') || savedUtm.utmSource || '';
    const utmMedium = qs.get('utm_medium') || savedUtm.utmMedium || '';
    const utmCampaign = qs.get('utm_campaign') || savedUtm.utmCampaign || '';
    if (utmSource || utmMedium || utmCampaign) {
      sessionStorage.setItem('mig33_utm', JSON.stringify({ utmSource, utmMedium, utmCampaign }));
    }
    return {
      platform: 'web',
      analytics: true,
      screenRes: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      language: navigator.language || '',
      referrer: document.referrer || '',
      utmSource,
      utmMedium,
      utmCampaign,
    };
  } catch {
    return { platform: 'web' };
  }
}

// A random id for this browser, so a ban can't be dodged by just making another account.
export function deviceId() {
  try {
    let id = localStorage.getItem('mig33_device');
    if (!id) { id = `web-${crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`; localStorage.setItem('mig33_device', id); }
    return id;
  } catch { return ''; }
}

async function request(method, path, body, retried = false) {
  const headers = { 'Content-Type': 'application/json', 'X-Device-Id': deviceId() };
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`;
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && data.code === 'SESSION_REPLACED') {
      window.dispatchEvent(new CustomEvent('mik:session-kicked', { detail: { reason: data.error } }));
    } else if (res.status === 401 && !retried && !path.startsWith('/auth/') && auth.refresh) {
      if (await refreshSession()) return request(method, path, body, true); // silent auto-login
    }
    if (data.code === 'MAINTENANCE') window.dispatchEvent(new CustomEvent('mik:maintenance', { detail: { message: data.error } }));
    if (res.status === 403 && data.code === 'EMAIL_UNVERIFIED' && !window.__vgReload) { window.__vgReload = true; location.reload(); }
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.code = data.code; err.status = res.status; err.retryAfter = data.retryAfter;
    throw err;
  }
  return data;
}

// Raw upload of a short video file; resolves to the stored URL.
export async function uploadVideo(file) {
  const headers = { 'Content-Type': file.type || 'video/mp4' };
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`;
  const res = await fetch('/api/extras/video', { method: 'POST', headers, body: file });
  let data = {};
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
  return data.url;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
  put: (p, b) => request('PUT', p, b),
  patch: (p, b) => request('PATCH', p, b),
  del: (p, b) => request('DELETE', p, b),
};
