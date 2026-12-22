// Global Appearance Manager:
// - Light / Night (slate dark) / Auto mode
// - User-selectable Theme Color (mig33 Blue default, Orange, Green, Red, Purple)
// - Font scale & spacing density
const KEY = 'mig33_theme';
const ACCENT_KEY = 'mig33_accent';
const SCALE_KEY = 'mig33_font_scale';
const DENSITY_KEY = 'mig33_density';
const COMFORT_KEY = 'mig33_comfort';
const CHATSIZE_KEY = 'mig33_chat_size';

const VALID = new Set(['light', 'dark', 'auto']);

export const THEME_ACCENTS = {
  zokko:  { name: 'mig33',  hex: '#ff2e63', dark: '#8b5cf6', grad: 'linear-gradient(135deg, #ff2e63 0%, #8b5cf6 100%)', soft: 'rgba(255, 46, 99, 0.14)' },
  rose:   { name: 'Rose',   hex: '#f92756', dark: '#d81f5a', grad: 'linear-gradient(135deg, #ff5c7d 0%, #f92756 60%, #d81f5a 100%)', soft: 'rgba(249, 39, 86, 0.12)' },
  orange: { name: 'Orange', hex: '#f36523', dark: '#d64b10', grad: 'linear-gradient(135deg, #ff8547 0%, #f36523 52%, #db4c12 100%)', soft: 'rgba(243, 101, 35, 0.13)' },
  green:  { name: 'Green',  hex: '#22a854', dark: '#15803d', grad: 'linear-gradient(135deg, #34c769 0%, #22a854 52%, #15803d 100%)', soft: 'rgba(34, 168, 84, 0.13)' },
  red:    { name: 'Red',    hex: '#ef4444', dark: '#c92a2a', grad: 'linear-gradient(135deg, #fb6666 0%, #ef4444 52%, #c92a2a 100%)', soft: 'rgba(239, 68, 68, 0.13)' },
  purple: { name: 'Purple', hex: '#8b5cf6', dark: '#6d28d9', grad: 'linear-gradient(135deg, #a78bfa 0%, #8b5cf6 52%, #6d28d9 100%)', soft: 'rgba(139, 92, 246, 0.14)' },
};

let mediaQuery = null;

export function getThemePref() {
  try {
    const v = localStorage.getItem(KEY);
    return VALID.has(v) ? v : 'dark';
  } catch {
    return 'dark';
  }
}

export function getAccentPref() {
  try {
    const v = localStorage.getItem(ACCENT_KEY);
    return THEME_ACCENTS[v] && v !== 'blue' ? v : 'zokko';
  } catch {
    return 'zokko';
  }
}

export function getFontScale() {
  try {
    const v = Number(localStorage.getItem(SCALE_KEY) || '100');
    return [90, 100, 110].includes(v) ? v : 100;
  } catch {
    return 100;
  }
}

export function getDensityPref() {
  try {
    const v = localStorage.getItem(DENSITY_KEY);
    return ['compact', 'comfortable', 'spacious'].includes(v) ? v : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

export function getComfort() { try { return localStorage.getItem(COMFORT_KEY) === '1'; } catch { return false; } }
export function getChatSize() { try { const v = localStorage.getItem(CHATSIZE_KEY); return ['small', 'medium', 'large'].includes(v) ? v : 'medium'; } catch { return 'medium'; } }
export function setComfort(on) { try { localStorage.setItem(COMFORT_KEY, on ? '1' : '0'); } catch {} applyTheme(); }
export function setChatSize(v) { try { localStorage.setItem(CHATSIZE_KEY, v); } catch {} applyTheme(); }

export function resolveTheme(pref = getThemePref()) {
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(pref = getThemePref()) {
  const resolved = resolveTheme(pref);
  const accentKey = getAccentPref();
  const accent = THEME_ACCENTS[accentKey] || THEME_ACCENTS.zokko;
  const scale = getFontScale();
  const density = getDensityPref();

  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themePref = pref;
  root.dataset.accent = accentKey;
  root.dataset.density = density;
  root.dataset.comfort = getComfort() ? 'on' : 'off';
  root.dataset.chatsize = getChatSize();
  root.style.setProperty('--accent', accent.hex);
  root.style.setProperty('--accent-dark', accent.dark);
  root.style.setProperty('--accent-grad', accent.grad);
  root.style.setProperty('--accent-soft', accent.soft);
  root.style.setProperty('--brand', accent.hex);
  root.style.setProperty('--brand-dark', accent.dark);
  root.style.setProperty('--ui-scale', String(scale / 100));

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#09090f' : '#f6f7fb');
  document.dispatchEvent(new CustomEvent('mik:theme-changed', { detail: { pref, resolved, accent: accentKey, scale, density } }));
}

export function setThemePref(pref) {
  if (!VALID.has(pref)) pref = 'auto';
  try { localStorage.setItem(KEY, pref); } catch {}
  applyTheme(pref);
}

export function setAccentPref(accentKey) {
  if (!THEME_ACCENTS[accentKey]) accentKey = 'zokko';
  try { localStorage.setItem(ACCENT_KEY, accentKey); } catch {}
  applyTheme();
}

export function setFontScale(scale) {
  const v = [90, 100, 110].includes(Number(scale)) ? Number(scale) : 100;
  try { localStorage.setItem(SCALE_KEY, String(v)); } catch {}
  applyTheme();
}

export function setDensityPref(density) {
  const v = ['compact', 'comfortable', 'spacious'].includes(density) ? density : 'comfortable';
  try { localStorage.setItem(DENSITY_KEY, v); } catch {}
  applyTheme();
}

export function initTheme() {
  applyTheme();
  if (!mediaQuery && window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener?.('change', () => {
      if (getThemePref() === 'auto') applyTheme('auto');
    });
  }
}

export function themeSwitcherHtml(compact = false) {
  const pref = getThemePref();
  const opts = [
    ['light', '☀️', 'Light'],
    ['dark', '🌙', 'Night'],
    ['auto', '🔄', 'Auto'],
  ];
  return `<div class="theme-seg ${compact ? 'compact' : ''}" data-theme-seg>
    ${opts.map(([k, ic, lbl]) => `
      <button type="button" class="theme-seg-btn ${pref === k ? 'active' : ''}" data-set-theme="${k}">
        <span>${ic}</span><span>${lbl}</span>
      </button>`).join('')}
  </div>`;
}

export function bindThemeSwitcher(root) {
  root.querySelectorAll('[data-set-theme]').forEach((b) => {
    b.onclick = () => {
      setThemePref(b.dataset.setTheme);
      root.querySelectorAll('[data-set-theme]').forEach((x) => {
        x.classList.toggle('active', x.dataset.setTheme === b.dataset.setTheme);
      });
    };
  });
}
