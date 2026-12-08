// Global Appearance Manager: Light, Night (slate dark — never full black), and Auto (system).
const KEY = 'mig33_theme';
const VALID = new Set(['light', 'dark', 'auto']);
let mediaQuery = null;

export function getThemePref() {
  try {
    const v = localStorage.getItem(KEY);
    return VALID.has(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function resolveTheme(pref = getThemePref()) {
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(pref = getThemePref()) {
  const resolved = resolveTheme(pref);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePref = pref;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#131824' : '#1692c7');
  document.dispatchEvent(new CustomEvent('mik:theme-changed', { detail: { pref, resolved } }));
}

export function setThemePref(pref) {
  if (!VALID.has(pref)) pref = 'auto';
  try { localStorage.setItem(KEY, pref); } catch {}
  applyTheme(pref);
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
