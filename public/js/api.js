// Thin REST client. Stores the JWT in localStorage and attaches it to requests.
const TOKEN_KEY = 'mik33_token';

export const auth = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set token(v) { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); },
};

export function collectClientMeta() {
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

async function request(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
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
    }
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
  put: (p, b) => request('PUT', p, b),
  patch: (p, b) => request('PATCH', p, b),
  del: (p, b) => request('DELETE', p, b),
};
