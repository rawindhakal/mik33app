import { safetyViews } from './admin-safety.js';
import { opsViews } from './admin-ops.js';
import { deskViews } from './admin-desk.js';
import { icon, hydrateIcons } from './icons.js';
hydrateIcons();
// Standalone mivoo Super Admin Control Center (/admin) — Futuristic Maxton-Style OS
// Supports Dark / Light / Auto themes, real-time analytics charts, and 14 full social media modules.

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
const TOKEN_KEY = 'mig33_admin_token';
const THEME_KEY = 'mig33_admin_theme';

// The second sign-in step, when it is on: ask for the code once, then carry the pass.
const PASS_KEY = 'mig33_admin_pass';
let asking = null;
function askCode() {
  asking ||= new Promise((resolve) => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><h3>Two-step code</h3><p class="muted">Enter the 6-digit code from your authenticator, or a recovery code.</p>
      <input id="tf-in" inputmode="numeric" autocomplete="one-time-code" style="width:100%"/><p id="tf-err" class="adm-err"></p><button class="btn-primary" id="tf-go" style="width:100%">Continue</button></div>`;
    document.querySelector('#adm-modal').appendChild(bg);
    const go = async () => {
      try {
        const r = await api.req('POST', '/admin/2fa/verify', { code: bg.querySelector('#tf-in').value });
        sessionStorage.setItem(PASS_KEY, r.pass);
        bg.remove(); asking = null; resolve();
      } catch (e) { bg.querySelector('#tf-err').textContent = e.message; }
    };
    bg.querySelector('#tf-go').onclick = go;
    bg.querySelector('#tf-in').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    bg.querySelector('#tf-in').focus();
  });
  return asking;
}
// Two-step sign-in is compulsory: anyone without it sets it up before seeing anything else.
let settingUp = null;
function setUpTwoStep() {
  settingUp ||= new Promise((resolve) => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><h3>Set up two-step sign-in</h3><p class="muted">Every staff account needs it. You will use an authenticator app (Google Authenticator, Aegis, 1Password…).</p>
      <div id="su-body"><input id="su-pw" type="password" autocomplete="current-password" placeholder="Your password" style="width:100%"/></div><p id="su-err" class="adm-err"></p><button class="btn-primary" id="su-go" style="width:100%">Continue</button></div>`;
    document.querySelector('#adm-modal').appendChild(bg);
    const q = (s) => bg.querySelector(s);
    let stage = 'password';
    q('#su-go').onclick = async () => {
      q('#su-err').textContent = '';
      try {
        if (stage === 'password') {
          const s = await api.req('POST', '/admin/2fa/enrol', { password: q('#su-pw').value });
          q('#su-body').innerHTML = `<p>1. Add an account by key in your authenticator app:</p><p><code class="sx-key">${s.secret.match(/.{1,4}/g).join(' ')}</code></p><p><a class="sx-link" href="${s.uri.replace(/"/g, '&quot;')}">Or open an authenticator on this device</a></p><p>2. Type the 6-digit code it shows:</p><input id="su-code" inputmode="numeric" autocomplete="one-time-code" style="width:100%"/>`;
          stage = 'code';
        } else if (stage === 'code') {
          const r = await api.req('POST', '/admin/2fa/confirm', { code: q('#su-code').value });
          sessionStorage.setItem(PASS_KEY, r.pass);
          q('#su-body').innerHTML = `<p>Write these recovery codes down. Each works once if you lose your phone. <b>They are shown only now.</b></p><pre class="sx-key">${r.recovery.join('\n')}</pre>`;
          q('#su-go').textContent = 'I have saved them';
          stage = 'done';
        } else { bg.remove(); settingUp = null; resolve(); }
      } catch (e) { q('#su-err').textContent = e.message; }
    };
  });
  return settingUp;
}

// Files that need the sign-in headers can't be plain links.
async function download(path, name) {
  const r = await fetch('/api' + path, { headers: api.headers() });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Download failed');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob());
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

const api = {
  headers() {
    const h = { 'Content-Type': 'application/json' };
    if (this.token) h.Authorization = 'Bearer ' + this.token;
    const pass = sessionStorage.getItem(PASS_KEY);
    if (pass) h['X-Admin-Pass'] = pass;
    return h;
  },
  get token() { return localStorage.getItem(TOKEN_KEY) || localStorage.getItem('mig33_token'); },
  set token(v) { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); },
  async req(method, path, body) {
    const r = await fetch('/api' + path, { method, headers: this.headers(), body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (d.code === 'TOTP_REQUIRED') { await askCode(); return this.req(method, path, body); }
    if (d.code === 'TOTP_SETUP') { await setUpTwoStep(); return this.req(method, path, body); }
    if (!r.ok) throw new Error(d.error || 'Request failed');
    return d;
  },
  get: (p) => api.req('GET', p),
  post: (p, b) => api.req('POST', p, b),
  put: (p, b) => api.req('PUT', p, b),
  patch: (p, b) => api.req('PATCH', p, b),
  del: (p) => api.req('DELETE', p),
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isGiftImg = (icon) => /^\/uploads\/gifts\/[a-zA-Z0-9._-]{4,120}$/.test(String(icon || '').trim());
const giftIconHtml = (icon, size = 28) => {
  const s = String(icon || '🎁').trim();
  if (isGiftImg(s)) {
    return `<img src="${esc(s)}" alt="gift" style="width:${size}px;height:${size}px;object-fit:contain;vertical-align:middle;border-radius:7px;background:rgba(255,255,255,0.06)"/>`;
  }
  return `<span style="font-size:${Math.round(size * 0.8)}px;line-height:1;vertical-align:middle">${esc(s || '🎁')}</span>`;
};
async function uploadGiftImageFile(file) {
  if (!file) throw new Error('No image selected');
  if (file.size > 2 * 1024 * 1024) throw new Error('Image must be under 2 MB');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
  const res = await api.post('/admin/gifts/upload-image', { image: dataUrl });
  if (!res?.url) throw new Error('Upload failed');
  return res.url;
}
const fmtCompact = (n) => {
  n = Number(n || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString();
};

function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'adm-toast ' + kind;
  t.textContent = msg;
  $('#adm-toasts').appendChild(t);
  setTimeout(() => t.remove(), 3400);
}

// --- Light / Dark / Auto Theme Engine ---------------------------------------
const mediaDark = window.matchMedia?.('(prefers-color-scheme: dark)');

function resolveTheme(pref) {
  if (pref === 'light') return 'light';
  if (pref === 'dark') return 'dark';
  return mediaDark?.matches ? 'dark' : 'light';
}

function applyAdminTheme(pref = localStorage.getItem(THEME_KEY) || 'dark') {
  const mode = ['light', 'dark', 'auto'].includes(pref) ? pref : 'dark';
  localStorage.setItem(THEME_KEY, mode);
  const resolved = resolveTheme(mode);
  document.documentElement.dataset.theme = resolved;
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0f1219' : '#f1f5fa');
  $$('[data-adm-theme]').forEach((b) => b.classList.toggle('active', b.dataset.admTheme === mode));
}

function initAdminTheme() {
  applyAdminTheme(localStorage.getItem(THEME_KEY) || 'dark');
  $$('[data-adm-theme]').forEach((b) => (b.onclick = () => applyAdminTheme(b.dataset.admTheme)));
  mediaDark?.addEventListener?.('change', () => {
    if ((localStorage.getItem(THEME_KEY) || 'dark') === 'auto') applyAdminTheme('auto');
  });
}

// --- Global State & Boot ----------------------------------------------------
let ME = null;
let TAB = 'overview';
const isAdmin = () => ['admin', 'platform_admin', 'super_admin'].includes(ME?.role);
let PERMS = [];
const has = (p) => ME?.role === 'super_admin' || PERMS.includes(p);
// Sections that need more than basic panel access.
const TAB_PERM = { approvals: 'users.credit', appeals: 'users.ban', evasion: 'users.ban', support: 'content.moderate', media: 'content.moderate', chatcontrols: 'content.moderate', events: 'content.moderate', merchants: 'users.manage', wallets: 'users.credit', schedule: 'broadcast', platform: 'settings.edit', features: 'settings.edit', moderation: 'content.moderate', messages: 'content.moderate', queue: 'content.moderate', lives: 'content.moderate', badges: 'settings.edit', lounge: 'content.moderate' };
const isStaff = () => ['moderator', 'staff', 'admin', 'platform_admin', 'super_admin'].includes(ME?.role);

const TAB_META = {
  desk:          { title: 'Staff Desk',   sub: 'Your area only' },
  approvals:     { title: 'Economy',      sub: 'Money waiting for a second admin' },
  overview:      { title: 'Dashboard',    sub: 'Analytics & Platform Overview' },
  users:         { title: 'Community',    sub: 'Users, Usernames & Role Permissions' },
  audience:      { title: 'Ad Intelligence', sub: 'Structured User Data, Locations, Demographics & Ad Export' },
  rooms:         { title: 'Community',    sub: 'Chatrooms, Topics & Live Occupancy' },
  bots:       { title: 'Bot Army',     sub: '5,000 Autonomous 24/7 Nepali & English Community Bots' },
  buzz:       { title: 'Social Feed',  sub: 'Buzz Posts & Official Announcements' },
  queue:      { title: 'Action Center', sub: 'Everything people have reported, ready to act on' },
  lives:      { title: 'Moderation',   sub: 'Live video on air now' },
  media:      { title: 'Moderation',   sub: 'Newest photos and videos' },
  appeals:    { title: 'Moderation',   sub: 'Banned people asking to come back' },
  support:    { title: 'Support',      sub: 'Questions and problems from users' },
  evasion:    { title: 'Safety',       sub: 'Shadow mutes, shared devices and blocked sign-ups' },
  chatcontrols: { title: 'Safety',     sub: 'Slow mode, locked rooms and link rules' },
  events:     { title: 'Community',    sub: 'Events, ticket sales and refunds' },
  merchants:  { title: 'Economy',      sub: 'Merchant accounts and their sales' },
  wallets:    { title: 'Economy',      sub: 'Unusual transfers and frozen wallets' },
  schedule:   { title: 'Operations',   sub: 'Announcements sent later' },
  growth:     { title: 'Dashboard',    sub: 'Growth and retention' },
  features:   { title: 'Features',     sub: 'Turn any part of the app on or off' },
  platform:   { title: 'System',       sub: 'Maintenance, deletions and backups' },
  security:   { title: 'System',       sub: 'Your two-step sign-in' },
  messages:   { title: 'Moderation',   sub: 'Live Chat Logs & Message Purge' },
  lounge:     { title: 'Game Lounge',  sub: 'Clans, Collectibles, Confessions & Engagement Stats' },
  games:         { title: 'Games',        sub: 'All-Game Win Rates, Game Arena Control & Room Games' },
  gifts:      { title: 'Economy',      sub: 'Virtual Gifts Store Catalog' },
  rewards:    { title: 'Economy',      sub: 'Daily Rewards, Spins & Coin Drops' },
  accounting: { title: 'Economy',      sub: 'Full Credit Accounting & Ledger' },
  moderation:    { title: 'Safety',       sub: 'Banned Users, Mutes & AutoMod' },
  announcements: { title: 'Operations',   sub: 'Official App Announcements & Push Notices' },
  broadcast:     { title: 'Operations',   sub: 'Platform-Wide Broadcast Center' },
  audit:      { title: 'Operations',   sub: 'Admin Audit Trail & Recent Activity' },
  releases:   { title: 'Releases',     sub: 'Beta Version Control, APK Uploads & Downloads' },
  settings:      { title: 'System',       sub: 'Platform Configuration & Rules' },
  legal:         { title: 'Legal & Compliance', sub: 'Edit Terms of Use (EULA) & Privacy Policy Live' },
  roles:         { title: 'Safety', sub: 'Choose what each role can do in chat, DMs and this panel' },
  badges:        { title: 'Appearance', sub: 'Name colours and badge pictures for each role and room position' },
  system:        { title: 'System',       sub: 'Server Health, Memory & SQLite Diagnostics' },
};

async function boot() {
  initAdminTheme();
  wireLogin();
  if (api.token) {
    try {
      const { user } = await api.get('/auth/me');
      if (await mayOpen(user)) {
        ME = user;
        return showShell();
      }
    } catch {}
  }
  $('#admin-auth').classList.remove('hidden');
}

// Platform and super admins, and any role given report access.
async function mayOpen(user) {
  if (['platform_admin', 'super_admin'].includes(user.role) || DESK_ROLES.includes(user.role)) return true;
  try { return (await api.get('/admin/me-permissions')).permissions.includes('panel.reports'); } catch { return false; }
}
const DESK_ROLES = ['support', 'country_admin', 'country_mod'];
const deskOnly = () => DESK_ROLES.includes(ME?.role);
const reportsOnly = () => !['platform_admin', 'super_admin'].includes(ME?.role) && !deskOnly();
const REPORT_TABS = ['queue', 'lives', 'media'];

function wireLogin() {
  $('#adm-login-form').onsubmit = async (e) => {
    e.preventDefault();
    $('#adm-auth-err').textContent = '';
    const f = new FormData(e.target);
    try {
      const { token, user } = await api.post('/auth/login', {
        login: String(f.get('login') || '').trim().toLowerCase(),
        password: f.get('password'),
      });
      api.token = token;
      if (!(await mayOpen(user))) {
        api.token = null;
        throw new Error('This account has no access to the admin panel.');
      }
      localStorage.setItem('mig33_token', token);
      ME = user;
      showShell();
    } catch (err) {
      $('#adm-auth-err').textContent = err.message;
    }
  };
}

const ROLE_NAMES = {
  user: 'User', support: 'Customer Support', country_mod: 'Country Moderator', country_admin: 'Country Administrator', moderator: 'Global Moderator',
  staff: 'Staff', admin: 'Administrator (no panel)', platform_admin: 'Administrator', super_admin: 'Super Admin',
};
const roleOptions = (selected = '') => Object.entries(ROLE_NAMES).map(([k, n]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${n}</option>`).join('');

function roleLabel(r) { return ROLE_NAMES[r] || 'User'; }

function rolePill(r) {
  const cls = { super_admin: 'super', platform_admin: 'padmin', admin: 'admin', staff: 'staff', moderator: 'mod', country_admin: 'admin', country_mod: 'mod', support: 'staff' }[r] || 'user';
  return `<span class="pill ${cls}">${roleLabel(r)}</span>`;
}

async function showShell() {
  try { PERMS = (await api.get('/admin/me-permissions')).permissions || []; } catch { PERMS = []; }
  $$('[data-tab]').forEach((b) => {
    const need = TAB_PERM[b.dataset.tab];
    const hidden = (need && !has(need)) || (b.dataset.tab === 'roles' && ME.role !== 'super_admin') || (reportsOnly() && !REPORT_TABS.includes(b.dataset.tab));
    b.classList.toggle('hidden', deskOnly() ? b.dataset.tab !== 'desk' : b.dataset.tab === 'desk' || !!hidden);
  });
  $('#admin-auth').classList.add('hidden');
  $('#admin-shell').classList.remove('hidden');
  $('#adm-me').textContent = '@' + ME.username;
  $('#adm-me-role').textContent = roleLabel(ME.role);
  $('#adm-ava').textContent = (ME.username || 'A').slice(0, 1).toUpperCase();

  const side = $('#adm-side');
  const backdrop = $('#adm-backdrop');
  const closeDrawer = () => { side.classList.remove('open'); backdrop.classList.add('hidden'); };

  $('#adm-menu-toggle').onclick = () => {
    if (window.innerWidth <= 960) {
      const open = side.classList.toggle('open');
      backdrop.classList.toggle('hidden', !open);
    } else {
      $('#admin-shell').classList.toggle('collapsed');
    }
  };
  $('#adm-side-close').onclick = closeDrawer;
  backdrop.onclick = closeDrawer;

  $$('[data-tab]').forEach((b) => (b.onclick = () => {
    TAB = b.dataset.tab;
    closeDrawer();
    route();
  }));
  $('#adm-refresh').onclick = () => route();
  $('#adm-quick-broadcast').onclick = () => { TAB = 'broadcast'; route(); };
  $('#adm-quick-settings').onclick = () => { TAB = 'settings'; route(); };
  $('#adm-logout').onclick = () => { api.token = null; sessionStorage.removeItem(PASS_KEY); location.reload(); };

  if (reportsOnly() || deskOnly()) {
    TAB = deskOnly() ? 'desk' : 'queue';
    $$('.adm-nav-group').forEach((g) => g.classList.toggle('hidden', deskOnly()));
    $('.adm-search-wrap').classList.add('hidden');
    ['#adm-quick-broadcast', '#adm-quick-settings', '#adm-live-chip'].forEach((s) => $(s)?.classList.add('hidden'));
  } else wireGlobalSearch();
  route();
  safety.badge();
  setInterval(() => { if (!document.hidden) safety.badge(); }, 30000);
}

const go = (tab) => { TAB = tab; route(); };
// Report-only roles get the moderation record without the full private dossier.
function openUser(id, name) {
  if (!reportsOnly()) return openUserDossier(id);
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal"><div class="two-col"></div><button class="btn-ghost" style="width:100%">Close</button></div>`;
  $('#adm-modal').appendChild(bg);
  bg.querySelector(':scope .modal > button').onclick = () => bg.remove();
  safety.recordSection(bg.querySelector('.modal'), id, name || 'user').catch((e) => toast(e.message, 'err'));
}
const safety = safetyViews({ api, $, $$, esc, toast, has, openUser });
const staff = deskViews({ api, $, $$, esc, toast });
const ops = opsViews({ api, $, $$, esc, toast, has, openUser, download });

function wireGlobalSearch() {
  const inp = $('#adm-global-search');
  const drop = $('#adm-search-drop');
  let timer;
  inp.oninput = () => {
    clearTimeout(timer);
    const q = inp.value.trim();
    if (!q) { drop.classList.add('hidden'); drop.innerHTML = ''; return; }
    timer = setTimeout(async () => {
      try {
        const res = await api.get(`/admin/search?q=${encodeURIComponent(q)}`);
        const hasAny = res.users.length || res.rooms.length || res.buzz.length;
        if (!hasAny) {
          drop.innerHTML = '<div class="muted" style="padding:10px;text-align:center">No matches found</div>';
          drop.classList.remove('hidden');
          return;
        }
        drop.innerHTML = `
          ${res.users.length ? `<div class="sd-sec">Users</div>${res.users.map((u) => `
            <button class="sd-item" data-sd-user="${esc(u.username)}">
              <span><b>@${esc(u.username)}</b> <span class="muted">Lvl ${u.level}</span></span>
              ${rolePill(u.role)}
            </button>`).join('')}` : ''}
          ${res.rooms.length ? `<div class="sd-sec">Chatrooms</div>${res.rooms.map((r) => `
            <button class="sd-item" data-sd-tab="rooms">
              <span>${esc(r.icon)} <b>${esc(r.name)}</b></span>
              <span class="muted">Cap ${r.capacity}</span>
            </button>`).join('')}` : ''}
          ${res.buzz.length ? `<div class="sd-sec">Buzz Feed</div>${res.buzz.map((b) => `
            <button class="sd-item" data-sd-tab="buzz">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.icon)} ${esc(b.headline)}</span>
              <span class="pill user">${esc(b.kind)}</span>
            </button>`).join('')}` : ''}`;
        drop.classList.remove('hidden');
        $$('[data-sd-user]', drop).forEach((b) => (b.onclick = () => {
          drop.classList.add('hidden');
          TAB = 'users';
          route().then(() => {
            const uq = $('#u-q');
            if (uq) { uq.value = b.dataset.sdUser; loadUsers(); }
          });
        }));
        $$('[data-sd-tab]', drop).forEach((b) => (b.onclick = () => {
          drop.classList.add('hidden');
          TAB = b.dataset.sdTab;
          route();
        }));
      } catch {}
    }, 220);
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.adm-search-wrap')) drop.classList.add('hidden');
  });
}

async function route() {
  $$('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === TAB));
  const meta = TAB_META[TAB] || { title: 'Dashboard', sub: '' };
  $('#adm-page-title').textContent = meta.title;
  $('#adm-page-sub').textContent = meta.sub;
  const views = {
    desk: () => staff.desk(), approvals: () => staff.approvals(ME.role === 'super_admin'),
    overview, users, audience, rooms, bots, buzz, queue: () => safety.queue(), lives: () => safety.lives(), media: () => ops.media(), appeals: () => ops.appeals(), support: () => ops.support(), evasion: () => ops.evasion(), chatcontrols: () => ops.chatControls(), events: () => ops.events(), merchants: () => ops.merchants(), wallets: () => ops.wallets(), schedule: () => ops.schedule(), growth: () => ops.growth(), platform: () => ops.platform(), features: () => ops.features(), security: () => ops.security(), lounge, messages, games, gifts, rewards,
    accounting, moderation, announcements, broadcast, audit, releases, settings, legal, system, roles, badges,
  };
  try { await (views[TAB] || overview)(); }
  catch (e) { $('#adm-content').innerHTML = `<div class="card muted">${esc(e.message)}</div>`; return; }
  if (TAB === 'overview') await safety.attentionStrip(go);
  else if (TAB === 'moderation') await safety.wordsCard();
}

// --- SVG Sparklines & Donut Builders (Maxton Aesthetic) ---------------------
function svgAreaSpark(values, stroke, fillId, fillCol) {
  const vals = values.length ? values : [2, 5, 3, 7, 4, 8, 6];
  const max = Math.max(1, ...vals);
  const W = 180, H = 44, pad = 4;
  const pts = vals.map((v, i) => {
    const x = pad + (i / Math.max(1, vals.length - 1)) * (W - pad * 2);
    const y = H - pad - (v / max) * (H - pad * 2.4);
    return [x, y];
  });
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = ((x0 + x1) / 2).toFixed(1);
    d += ` C ${cx} ${y0.toFixed(1)}, ${cx} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  const area = `${d} L ${pts[pts.length - 1][0].toFixed(1)} ${H} L ${pts[0][0].toFixed(1)} ${H} Z`;
  return `<svg class="mx-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="${fillId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${fillCol}" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="${fillCol}" stop-opacity="0.0"/>
    </linearGradient></defs>
    <path d="${area}" fill="url(#${fillId})"/>
    <path d="${d}" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`;
}

function svgMiniBars(values) {
  const vals = values.length ? values : [3, 6, 4, 8, 5, 9, 7, 5, 6, 8];
  const max = Math.max(1, ...vals);
  return `<svg class="mx-spark" viewBox="0 0 180 44" preserveAspectRatio="none">
    <defs><linearGradient id="mxb" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f97316"/>
    </linearGradient></defs>
    ${vals.map((v, i) => {
      const h = Math.max(6, (v / max) * 36);
      const x = 4 + i * (172 / vals.length);
      return `<rect x="${x.toFixed(1)}" y="${(42 - h).toFixed(1)}" width="8" height="${h.toFixed(1)}" rx="4" fill="url(#mxb)"/>`;
    }).join('')}
  </svg>`;
}

function svgMiniGauge(pct, color) {
  const r = 22, c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0.06, Math.min(1, pct / 100)));
  return `<svg width="56" height="56" viewBox="0 0 56 56" style="flex-shrink:0">
    <circle cx="28" cy="28" r="${r}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="5.5"/>
    <circle cx="28" cy="28" r="${r}" fill="none" stroke="${color}" stroke-width="5.5"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"
      stroke-linecap="round" transform="rotate(-90 28 28)"/>
  </svg>`;
}

function svgMultiDonut(segments, centerBig, centerSub) {
  const r = 68, c = 2 * Math.PI * r;
  const total = Math.max(1, segments.reduce((s, x) => s + x.val, 0));
  let acc = 0;
  const circles = segments.map((seg) => {
    const frac = Math.max(0.03, seg.val / total);
    const len = frac * c - 3;
    const off = -acc * c;
    acc += frac;
    return `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${seg.color}" stroke-width="11"
      stroke-dasharray="${Math.max(2, len).toFixed(1)} ${c.toFixed(1)}"
      stroke-dashoffset="${off.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 90 90)"/>`;
  }).join('');
  return `<div class="mx-donut-wrap">
    <svg width="180" height="180" viewBox="0 0 180 180">
      <circle cx="90" cy="90" r="${r}" fill="none" stroke="rgba(148,163,184,0.12)" stroke-width="11"/>
      ${circles}
    </svg>
    <div class="mx-donut-center">
      <div class="mx-donut-pct">${esc(centerBig)}</div>
      <div class="mx-donut-sub">${esc(centerSub)}</div>
    </div>
  </div>`;
}

// ============================================================================
// 1. FUTURISTIC MAXTON OVERVIEW & ANALYTICS DASHBOARD
// ============================================================================
async function overview() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading platform telemetry…</div>';
  const s = await api.get('/admin/stats');

  // Update topbar online chip, moderation badge & bot army badge
  $('#adm-online-txt').textContent = `${s.online} users · ${fmtCompact(s.botsActive || 0)} bots`;
  const banBadge = $('#nav-ban-cnt');
  if (banBadge) {
    const modCnt = (s.banned || 0) + (s.muted || 0);
    banBadge.textContent = String(modCnt);
    banBadge.classList.toggle('hidden', modCnt === 0);
  }
  const botBadge = $('#nav-bot-cnt');
  if (botBadge && s.botsActive !== undefined) {
    botBadge.textContent = fmtCompact(s.botsActive);
  }

  const days = s.series7d || [];
  const msgSeries = days.map((d) => d.messages);
  const usrSeries = days.map((d) => d.signups + 1);
  const socialSeries = days.map((d) => d.gifts + d.rewards + d.buzz);
  const barSeries10 = [...days.map((d) => d.messages + d.rewards + 1), s.online + 2, s.giftsToday + 3, s.rewardsClaimsToday + 2].slice(0, 10);

  const activePct = s.users > 0 ? Math.min(100, Math.round(((s.users - s.banned) / s.users) * 100)) : 100;
  const maxBar = Math.max(1, ...days.map((d) => Math.max(d.messages, (d.gifts + d.rewards + d.buzz) * 3)));

  const donutSegs = [
    { label: 'Active Members', val: Math.max(1, s.roleBreakdown?.regular || 0), color: '#3b82f6' },
    { label: 'Staff & Admins', val: Math.max(1, (s.admins || 0) + (s.staff || 0) + (s.moderators || 0)), color: '#f97316' },
    { label: 'Buzz & Gifts',   val: Math.max(1, (s.buzzPosts || 0) + (s.gifts || 0)), color: '#ec4899' },
    { label: 'Games Played',   val: Math.max(1, s.gamesPlayed || 0), color: '#22c55e' },
  ];

  host.innerHTML = `
    <!-- Top Row: Welcome Hero + 4 Sparkline KPI Cards -->
    <div class="mx-dash-top">
      <div class="mx-card mx-welcome-card">
        <div>
          <div class="mx-w-title">Welcome back, @${esc(ME.username)}</div>
          <div class="mx-w-sub">mivoo Social Platform · Live Control Center</div>
          <div class="mx-w-big">💳 ${fmtCompact(s.circulation)}</div>
          <div class="mx-w-meta">Total coins in circulation · ${s.activeGames} live game${s.activeGames === 1 ? '' : 's'} running</div>
          <button class="btn-grad" id="ov-go-users">Manage Community →</button>
        </div>
        <div class="mx-w-art">${icon('chart', 96)}</div>
      </div>

      <div class="mx-card mx-kpi-card">
        <div class="mx-kpi-top">
          <span class="mx-kpi-ic blue">${icon('friends', 22)}</span>
          <span class="mx-delta up">+${s.newUsersToday} today ↑</span>
        </div>
        <div>
          <div class="mx-kpi-val">${fmtCompact(s.users)}</div>
          <div class="mx-kpi-lbl">Total Members</div>
        </div>
        ${svgAreaSpark(usrSeries, '#3b82f6', 'sp-blue', '#3b82f6')}
      </div>

      <div class="mx-card mx-kpi-card">
        <div class="mx-kpi-top">
          <span class="mx-kpi-ic green">${icon('rooms', 22)}</span>
          <span class="mx-delta up">+${s.messagesToday} today ↑</span>
        </div>
        <div>
          <div class="mx-kpi-val">${fmtCompact(s.messages)}</div>
          <div class="mx-kpi-lbl">Total Messages</div>
        </div>
        ${svgAreaSpark(msgSeries, '#22c55e', 'sp-green', '#22c55e')}
      </div>

      <div class="mx-card mx-kpi-card">
        <div class="mx-kpi-top">
          <span class="mx-kpi-ic cyan">${icon('globe', 22)}</span>
          <span class="mx-delta up">${s.rooms} rooms</span>
        </div>
        <div>
          <div class="mx-kpi-val">${s.online}</div>
          <div class="mx-kpi-lbl">Online Right Now</div>
        </div>
        ${svgAreaSpark(socialSeries.map((v) => v + s.online), '#06b6d4', 'sp-cyan', '#06b6d4')}
      </div>

      <div class="mx-card mx-kpi-card">
        <div class="mx-kpi-top">
          <span class="mx-kpi-ic amber">${icon('coin', 22)}</span>
          <span class="mx-delta warn">${s.rewardsClaimsToday} claims ↑</span>
        </div>
        <div>
          <div class="mx-kpi-val">${fmtCompact(s.rewardsToday)}</div>
          <div class="mx-kpi-lbl">Daily Rewards Paid</div>
        </div>
        ${svgMiniBars(barSeries10)}
      </div>
    </div>

    <!-- Bottom Row: Community Breakdown Donut + 7-Day Activity Bar Chart & Dual Gauges -->
    <div class="mx-dash-bot">
      <div class="mx-card">
        <div class="row-between">
          <h3 style="margin:0">Community Status</h3>
          <span class="pill ok">${activePct}% healthy</span>
        </div>
        ${svgMultiDonut(donutSegs, `${activePct}%`, 'Active Health')}
        <div class="mx-legend">
          <div class="mx-leg-row">
            <span class="mx-leg-l"><span class="mx-leg-dot" style="border-color:#3b82f6"></span>Regular Members</span>
            <span class="mx-leg-val">${(s.roleBreakdown?.regular || 0).toLocaleString()}</span>
          </div>
          <div class="mx-leg-row">
            <span class="mx-leg-l"><span class="mx-leg-dot" style="border-color:#f97316"></span>Mods, Staff &amp; Admins</span>
            <span class="mx-leg-val">${((s.admins || 0) + (s.staff || 0) + (s.moderators || 0)).toLocaleString()}</span>
          </div>
          <div class="mx-leg-row">
            <span class="mx-leg-l"><span class="mx-leg-dot" style="border-color:#ec4899"></span>Buzz Posts &amp; Gifts</span>
            <span class="mx-leg-val">${((s.buzzPosts || 0) + (s.gifts || 0)).toLocaleString()}</span>
          </div>
          <div class="mx-leg-row">
            <span class="mx-leg-l"><span class="mx-leg-dot" style="border-color:#22c55e"></span>Games Played</span>
            <span class="mx-leg-val">${(s.gamesPlayed || 0).toLocaleString()}</span>
          </div>
          <div class="mx-leg-row">
            <span class="mx-leg-l"><span class="mx-leg-dot" style="border-color:#ef4444"></span>Banned / Muted</span>
            <span class="mx-leg-val">${s.banned || 0} / ${s.muted || 0}</span>
          </div>
        </div>
      </div>

      <div class="mx-card">
        <div class="row-between" style="margin-bottom:4px">
          <h3 style="margin:0">7-Day Engagement &amp; Social Activity</h3>
          <div class="flex" style="gap:6px">
            <button class="btn-ghost btn-sm" id="ov-go-buzz">Buzz (${s.buzzPosts})</button>
            <button class="btn-ghost btn-sm" id="ov-go-games">Game Arena</button>
          </div>
        </div>

        <div class="mx-bar-chart">
          ${days.map((d) => {
            const hA = Math.max(6, Math.round((d.messages / maxBar) * 144));
            const hB = Math.max(6, Math.round((((d.gifts + d.rewards + d.buzz) * 3) / maxBar) * 144));
            return `<div class="mx-bar-col" title="${d.date}: ${d.messages} msgs, ${d.gifts} gifts, ${d.rewards} rewards, ${d.buzz} buzz">
              <div class="mx-bar-pair">
                <div class="mx-bar a" style="height:${hA}px"></div>
                <div class="mx-bar b" style="height:${hB}px"></div>
              </div>
              <span class="mx-bar-lbl">${esc(d.label)}</span>
            </div>`;
          }).join('')}
        </div>

        <div class="mx-chart-legend">
          <span><span class="mx-cl-sw" style="background:linear-gradient(180deg,#fbbf24,#f97316)"></span>Chat Messages</span>
          <span><span class="mx-cl-sw" style="background:linear-gradient(180deg,#38bdf8,#2563eb)"></span>Gifts, Buzz &amp; Rewards</span>
        </div>

        <div class="mx-gauge-strip">
          <div class="mx-gauge-item">
            ${svgMiniGauge(Math.min(100, Math.round((s.messagesMonth / Math.max(1, s.messages)) * 100)), '#38bdf8')}
            <div>
              <div class="mx-gauge-lbl">30-Day Messages</div>
              <div class="mx-gauge-val">${Number(s.messagesMonth || 0).toLocaleString()}</div>
              <div class="mx-gauge-sub">+${s.signupsMonth} new members this month</div>
            </div>
          </div>
          <div class="mx-gauge-item">
            ${svgMiniGauge(Math.min(100, Math.round(((s.gifts + s.buzzPosts) / Math.max(1, s.gifts + s.buzzPosts + 10)) * 100)), '#fbbf24')}
            <div>
              <div class="mx-gauge-lbl">All-Time Social Actions</div>
              <div class="mx-gauge-val">${Number((s.gifts || 0) + (s.buzzPosts || 0) + (s.gamesPlayed || 0)).toLocaleString()}</div>
              <div class="mx-gauge-sub">${s.gifts} gifts · ${s.buzzPosts} buzz · ${s.gamesPlayed} games</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Quick Action Shortcuts -->
    <div class="card">
      <div class="row-between">
        <div>
          <h3 style="margin:0">Quick Operations</h3>
          <div class="muted">Jump straight into everyday social media moderation &amp; community tools</div>
        </div>
        <div class="flex">
          <button class="btn-orange btn-sm" id="qa-add-user">＋ Add User</button>
          <button class="btn-primary btn-sm" id="qa-drop">Coin Drop</button>
          <button class="btn-ghost btn-sm" id="qa-bc">Broadcast</button>
          <button class="btn-ghost btn-sm" id="qa-msgs">Chat Logs</button>
          <button class="btn-ghost btn-sm" id="qa-sys">Health</button>
        </div>
      </div>
    </div>`;

  $('#ov-go-users').onclick = () => { TAB = 'users'; route(); };
  $('#ov-go-buzz').onclick = () => { TAB = 'buzz'; route(); };
  $('#ov-go-games').onclick = () => { TAB = 'games'; route(); };
  $('#qa-add-user').onclick = () => { TAB = 'users'; route().then(() => { if (has('users.manage')) openAddUserModal(); }); };
  $('#qa-drop').onclick = () => { TAB = 'rewards'; route(); };
  $('#qa-bc').onclick = () => { TAB = 'broadcast'; route(); };
  $('#qa-msgs').onclick = () => { TAB = 'messages'; route(); };
  $('#qa-sys').onclick = () => { TAB = 'system'; route(); };
}

// ============================================================================
// 2. USERS & ROLES MANAGEMENT
// ============================================================================
async function users() {
  const host = $('#adm-content');
  host.innerHTML = `
    <div class="card flex" style="margin-bottom:14px">
      <input id="u-q" placeholder="Search @username, email, country, city, or IP…" style="flex:2;min-width:220px"/>
      <select id="u-role" style="width:170px">
        <option value="">All roles</option>
        ${roleOptions()}
      </select>
      <select id="u-ver" style="width:160px"><option value="">Email: all</option><option value="1">✓ Verified</option><option value="0">✗ Not verified</option></select>
      <label class="flex" style="font-size:13px;font-weight:700"><input type="checkbox" id="u-ban" style="width:auto"/> Banned only</label>
      <span style="flex:1"></span>
      ${has('users.manage') ? '<button class="btn-grad btn-sm" id="u-add-btn">＋ Add User</button>' : ''}
    </div>
    <div id="u-table" class="tbl-wrap"></div>`;
  let t;
  const go = () => loadUsers();
  $('#u-q').oninput = () => { clearTimeout(t); t = setTimeout(go, 220); };
  $('#u-role').onchange = go;
  $('#u-ban').onchange = go;
  $('#u-ver').onchange = go;
  if ($('#u-add-btn')) $('#u-add-btn').onclick = openAddUserModal;
  go();
}

function openAddUserModal() {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">
    <h3>＋ Add New User</h3>
    <div class="field"><label>Username (any length, lowercase)</label><input id="nu-user" placeholder="e.g. x, etf, kaley" autocomplete="off"/></div>
    <div class="field"><label>Email</label><input id="nu-email" type="email" placeholder="user@example.com"/></div>
    <div class="field"><label>Password (min 6 chars)</label><input id="nu-pw" type="password" placeholder="Set initial password"/></div>
    <div class="field"><label>Display Name (optional)</label><input id="nu-name" placeholder="Defaults to username"/></div>
    <div class="flex" style="gap:8px">
      <div class="field" style="flex:1"><label>Role</label>
        <select id="nu-role">
          ${roleOptions()}
        </select>
      </div>
      <div class="field" style="width:90px"><label>Level</label><input id="nu-lvl" type="number" min="1" max="1000" value="1"/></div>
      <div class="field" style="width:130px"><label>Coins</label><input id="nu-cr" type="number" min="0" value="1000000"/></div>
    </div>
    <div class="flex" style="gap:8px;margin-top:12px">
      <button class="btn-ghost" id="nu-cancel" style="flex:1">Cancel</button>
      <button class="btn-grad" id="nu-create" style="flex:1">Create User</button>
    </div>
  </div>`;
  $('#adm-modal').appendChild(bg);
  const close = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg) close(); };
  $('#nu-cancel', bg).onclick = close;
  const nuInput = $('#nu-user', bg);
  if (nuInput) nuInput.oninput = () => { nuInput.value = nuInput.value.toLowerCase(); };
  $('#nu-create', bg).onclick = async () => {
    try {
      await api.post('/admin/users', {
        username: $('#nu-user', bg).value.trim().toLowerCase(),
        email: $('#nu-email', bg).value.trim(),
        password: $('#nu-pw', bg).value,
        displayName: $('#nu-name', bg).value.trim(),
        role: $('#nu-role', bg).value,
        level: Number($('#nu-lvl', bg).value) || 1,
        mikCredit: Number($('#nu-cr', bg).value) || 0,
      });
      toast('User created!', 'ok');
      close();
      loadUsers();
    } catch (e) { toast(e.message, 'err'); }
  };
}

async function loadUsers() {
  const q = $('#u-q')?.value || '';
  const role = $('#u-role')?.value || '';
  const banned = $('#u-ban')?.checked ? '1' : '';
  const ver = $('#u-ver')?.value || '';
  const { users: list } = await api.get(`/admin/users?q=${encodeURIComponent(q)}&role=${encodeURIComponent(role)}&banned=${banned}&verified=${ver}`);
  $('#u-table').innerHTML = `<table>
    <thead><tr><th>Member</th><th>Demographics</th><th>Location &amp; IP</th><th>Device &amp; Session</th><th>Level &amp; Coins</th><th>Role / Status</th><th>Actions</th></tr></thead>
    <tbody>${list.map((u) => {
      const t = u.telemetry || {};
      const loc = [t.geoCity && t.geoCity !== 'Localhost' ? t.geoCity : '', t.geoCountry && t.geoCountry !== 'Local / Private' ? t.geoCountry : (u.country || '')].filter(Boolean).join(', ') || '—';
      const demo = [u.gender ? u.gender : '', u.age != null ? `${u.age}y (${u.ageBracket})` : ''].filter(Boolean).join(' · ') || '—';
      return `<tr>
      <td><b>@${esc(u.username)}</b> ${u.online ? '<span class="pill ok">online</span>' : ''}<div class="muted" style="font-size:11px">${esc(u.email)} ${u.emailVerified ? '<span class="pill ok" title="Email verified">✓ verified</span>' : `<span class="pill bad" title="Email not verified">✗ unverified</span>${has('users.manage') ? ` <button class="btn-ghost btn-sm" style="padding:0 6px;font-size:10px" data-vfy="${u.id}">Mark verified</button>` : ''}`}</div></td>
      <td style="font-size:12px"><div>${esc(demo)}</div><div class="muted" style="font-size:11px">Logins: ${t.loginCount || 0}</div></td>
      <td style="font-size:12px"><div>📍 ${esc(loc)}</div><div class="muted" style="font-size:11px">${esc(t.lastIp || '—')}${t.geoTimezone ? ` · ${esc(t.geoTimezone)}` : ''}</div></td>
      <td style="font-size:12px">
        <div>${t.deviceType ? `<span class="pill user">${esc(t.deviceType)}</span>` : '<span class="muted">—</span>'} ${t.hasActiveSession ? '<span class="pill ok" title="Single active device lock">1 device</span>' : ''}</div>
        <div class="muted" style="font-size:11px">${esc([t.deviceOs, t.appVersion || t.browserName].filter(Boolean).join(' · ') || 'No session')}</div>
      </td>
      <td>Lvl <b>${u.level}</b><div class="muted" style="font-size:11px">💳 ${(u.mikCredit ?? 0).toLocaleString()}</div></td>
      <td>${rolePill(u.role)} ${u.isBanned ? '<span class="pill bad">banned</span>' : '<span class="pill ok">active</span>'}</td>
      <td class="flex" style="gap:6px">
        <button class="btn-ghost btn-sm" data-dossier="${u.id}">Dossier</button>
        <button class="btn-primary btn-sm" data-m='${esc(JSON.stringify(u))}'>Manage</button>
      </td>
    </tr>`;
    }).join('') || '<tr><td colspan="7" class="muted">No users found.</td></tr>'}</tbody></table>`;
  $$('[data-vfy]', $('#u-table')).forEach((b) => (b.onclick = async () => {
    try { await api.post(`/admin/users/${b.dataset.vfy}/verify-email`, { verified: true }); toast('Email marked verified'); loadUsers(); } catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-m]', $('#u-table')).forEach((b) => (b.onclick = () => manageUser(JSON.parse(b.dataset.m))));
  $$('[data-dossier]', $('#u-table')).forEach((b) => (b.onclick = () => openUserDossier(Number(b.dataset.dossier))));
}

async function openUserDossier(userId) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal" style="max-width:860px;width:95vw;max-height:90vh;overflow-y:auto">
    <div class="row-between" style="margin-bottom:10px">
      <h3 style="margin:0">Loading User Dossier…</h3>
      <button class="btn-ghost btn-sm" id="dos-x">${icon('close', 15)}</button>
    </div>
    <div class="muted">Fetching full structured profile, location, device &amp; ad telemetry…</div>
  </div>`;
  $('#adm-modal').appendChild(bg);
  const close = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg) close(); };
  $('#dos-x', bg).onclick = close;

  try {
    const d = await api.get(`/admin/users/${userId}/dossier`);
    const id = d.identity || {};
    const loc = d.location || {};
    const dev = d.deviceAndSession || {};
    const attr = d.attribution || {};
    const eng = d.engagement || {};
    const kv = (k, v) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px solid var(--border);font-size:12.5px"><span class="muted">${k}</span><b style="text-align:right;word-break:break-word">${esc(v === '' || v == null ? '—' : String(v))}</b></div>`;

    bg.querySelector('.modal').innerHTML = `
      <div class="row-between" style="margin-bottom:12px;flex-wrap:wrap;gap:8px">
        <div>
          <h3 style="margin:0">📋 @${esc(id.username)} <span class="muted" style="font-size:13px;font-weight:600">#${id.id}</span></h3>
          <div class="muted" style="font-size:12px">${esc(id.email)} · ${rolePill(id.role)} ${id.online ? '<span class="pill ok">Online Now</span>' : '<span class="pill">Offline</span>'} ${dev.hasActiveSession ? '<span class="pill ok">Single-Device Active</span>' : '<span class="pill">No Active Session</span>'}</div>
        </div>
        <div class="flex" style="gap:6px">
          ${has('users.manage') && dev.hasActiveSession ? '<button class="btn-danger btn-sm" id="dos-kick">Force Sign Out Device</button>' : ''}
          <button class="btn-ghost btn-sm" id="dos-close">Close</button>
        </div>
      </div>

      ${(d.adSegments || []).length ? `
      <div style="margin-bottom:12px;padding:10px 12px;border-radius:12px;background:var(--surface);border:1px solid var(--border)">
        <div class="muted" style="font-size:11px;font-weight:800;margin-bottom:6px;text-transform:uppercase;letter-spacing:.5px">Auto-Computed Ad Targeting Segments</div>
        <div class="flex" style="flex-wrap:wrap;gap:6px">
          ${d.adSegments.map((s) => `<span class="pill ok">${esc(s)}</span>`).join('')}
        </div>
      </div>` : ''}

      <div class="two-col" style="margin-bottom:12px">
        <div class="card" style="margin:0;padding:12px">
          <h4 style="margin:0 0 8px">Identity &amp; Demographics</h4>
          ${kv('Display Name', id.displayName)}
          ${kv('Email', id.email)}
          ${kv('Gender', id.gender || 'Not set')}
          ${kv('Date of Birth', id.dob || 'Not set')}
          ${kv('Age / Bracket', id.age != null ? `${id.age} yrs (${id.ageBracket})` : 'Unknown')}
          ${kv('Profile Country', loc.profileCountry || 'Not set')}
          ${kv('Signed Up', (id.createdAt || '').slice(0, 19))}
          ${kv('Last Login', (id.lastLoginAt || '').slice(0, 19))}
          ${kv('Total Logins / Streak', `${id.loginCount || 0} logins · ${eng.loginStreak || 0}d streak`)}
        </div>

        <div class="card" style="margin:0;padding:12px">
          <h4 style="margin:0 0 8px">Location &amp; Network Intelligence</h4>
          ${kv('Geo Country', loc.geoCountry ? `${loc.geoCountry}${loc.geoCountryCode ? ` (${loc.geoCountryCode})` : ''}` : 'Pending / Local')}
          ${kv('Region / State', loc.geoRegion)}
          ${kv('City', loc.geoCity || loc.profileLocationName)}
          ${kv('Timezone', loc.geoTimezone)}
          ${kv('ISP / Carrier', loc.geoIsp)}
          ${kv('Last IP', loc.lastIp)}
          ${kv('Signup IP', loc.signupIp)}
          ${kv('GPS / Geo Lat, Lon', (loc.gpsLat ?? loc.geoLat) != null ? `${Number(loc.gpsLat ?? loc.geoLat).toFixed(4)}, ${Number(loc.gpsLon ?? loc.geoLon).toFixed(4)}` : '—')}
          ${kv('Language', loc.language)}
        </div>

        <div class="card" style="margin:0;padding:12px">
          <h4 style="margin:0 0 8px">Active Device &amp; Single-Device Lock</h4>
          ${kv('Session Status', dev.hasActiveSession ? `Active (${dev.activeSessionMask})` : 'Signed out')}
          ${kv('Active Device', dev.activeDeviceLabel)}
          ${kv('Device Type', dev.deviceType)}
          ${kv('Operating System', dev.deviceOs)}
          ${kv('Browser / Client', dev.browserName)}
          ${kv('Device Model', dev.deviceModel)}
          ${kv('App Version', dev.appVersion)}
          ${kv('Screen Resolution', dev.screenRes)}
        </div>

        <div class="card" style="margin:0;padding:12px">
          <h4 style="margin:0 0 8px">Engagement, Monetization &amp; Attribution</h4>
          ${kv('Level & XP', `Lv.${id.level} (${(id.xp || 0).toLocaleString()} XP)`)}
          ${kv('Coin Balance', `💳 ${(id.mikCredit || 0).toLocaleString()}`)}
          ${kv('Coins In / Out', `+${(eng.creditEarned || 0).toLocaleString()} / -${(eng.creditSpent || 0).toLocaleString()}`)}
          ${kv('Messages / Buzz / Friends', `${eng.messagesSent} msgs · ${eng.buzzCount} buzz · ${eng.friendsCount} friends`)}
          ${kv('Gifts Sent / Received', `${eng.giftsSent} (${(eng.giftsSentWorth || 0).toLocaleString()}) / ${eng.giftsReceived} (${(eng.giftsReceivedWorth || 0).toLocaleString()})`)}
          ${kv('Games Played', eng.gamesPlayed)}
          ${kv('UTM Source / Medium', [attr.utmSource || 'direct', attr.utmMedium].filter(Boolean).join(' / '))}
          ${kv('UTM Campaign', attr.utmCampaign)}
          ${kv('Referrer', attr.referrer)}
        </div>
      </div>

      ${(d.rooms || []).length ? `
      <div class="card" style="margin:0 0 12px;padding:12px">
        <h4 style="margin:0 0 8px">Joined Chatrooms (${d.rooms.length})</h4>
        <div class="flex" style="flex-wrap:wrap;gap:6px">
          ${d.rooms.map((r) => `<span class="pill user">${esc(r.icon || '💬')} ${esc(r.name)}</span>`).join('')}
        </div>
      </div>` : ''}

      <div class="card" style="margin:0;padding:12px">
        <h4 style="margin:0 0 8px">Login &amp; Device Session History (${(d.loginHistory || []).length})</h4>
        <div class="tbl-wrap"><table>
          <thead><tr><th>Status</th><th>Device / OS</th><th>IP Address</th><th>Location &amp; ISP</th><th>App / Screen</th><th>Signed In</th></tr></thead>
          <tbody>${(d.loginHistory || []).map((h) => `<tr>
            <td>${h.is_active ? '<span class="pill ok">Active</span>' : '<span class="pill">Ended</span>'}</td>
            <td><b>${esc(h.device_type || '—')}</b><div class="muted" style="font-size:11px">${esc([h.device_model || h.browser, h.device_os].filter(Boolean).join(' · '))}</div></td>
            <td><code>${esc(h.ip || '—')}</code></td>
            <td style="font-size:12px">${esc([h.city, h.region, h.country].filter(Boolean).join(', ') || '—')}<div class="muted" style="font-size:11px">${esc(h.isp || h.timezone || '')}</div></td>
            <td class="muted" style="font-size:11.5px">${esc([h.app_version, h.screen_res].filter(Boolean).join(' · ') || '—')}</td>
            <td class="muted" style="font-size:11.5px;white-space:nowrap">${esc((h.created_at || '').slice(0, 16))}</td>
          </tr>`).join('') || '<tr><td colspan="6" class="muted">No recorded login sessions yet.</td></tr>'}</tbody>
        </table></div>
      </div>`;

    $('#dos-close', bg).onclick = close;
    safety.recordSection(bg.querySelector('.modal'), id.id, id.username).catch(() => {});
    const kickBtn = $('#dos-kick', bg);
    if (kickBtn) {
      kickBtn.onclick = async () => {
        if (!confirm(`Force sign-out @${id.username} from their active device right now?`)) return;
        try {
          await api.post(`/admin/users/${id.id}/kick-session`, {});
          toast(`Signed out @${id.username}'s active device`, 'ok');
          close();
          if (TAB === 'users') loadUsers();
          else if (TAB === 'audience') audience();
        } catch (e) { toast(e.message, 'err'); }
      };
    }
  } catch (e) {
    bg.querySelector('.modal').innerHTML = `<h3>Error</h3><div class="muted">${esc(e.message)}</div><button class="btn-ghost" style="margin-top:12px" id="dos-err-x">Close</button>`;
    $('#dos-err-x', bg).onclick = close;
  }
}

// Founder, commercial, membership, specialist and verification roles, which sit beside the global role.
async function showBadges(u, bg) {
  const box = $('#m-badges', bg);
  let d;
  try { d = await api.get(`/admin/users/${u.id}/badges`); } catch { return; }
  box.innerHTML = `<label>Badges (a person can hold several)</label>
    <div style="display:flex;flex-wrap:wrap;gap:8px 14px;margin-bottom:8px">${d.catalog.map((r) => `<label class="sx-check"><input type="checkbox" data-badge="${r.key}" ${d.badges.includes(r.key) ? 'checked' : ''}/> ${esc(r.label)}</label>`).join('')}</div>
    <div class="flex" style="gap:6px">
      <input id="m-vipdays" type="number" min="0" placeholder="${d.vipUntil ? `VIP until ${d.vipUntil.slice(0, 10)}` : 'VIP days (empty = no end)'}" style="flex:1"/>
      <input id="m-rcountry" value="${esc(d.country)}" maxlength="2" placeholder="Country role: NP" style="width:140px"/>
      <button class="btn-primary btn-sm" id="m-badges-go">Save Badges</button>
    </div>
    ${d.isFounder ? '<div class="muted" style="margin-top:8px">👑 This account is the Founder / Owner.</div>'
      : ME?.role === 'super_admin' && u.role === 'super_admin' ? '<button class="btn-ghost btn-sm" id="m-founder" style="margin-top:8px">👑 Make Founder / Owner</button>' : ''}`;
  $('#m-badges-go', bg).onclick = async () => {
    try {
      await api.post(`/admin/users/${u.id}/badges`, { badges: $$('[data-badge]', box).filter((b) => b.checked).map((b) => b.dataset.badge), vipDays: $('#m-vipdays', bg).value, country: $('#m-rcountry', bg).value });
      toast('Badges saved', 'ok'); showBadges(u, bg);
    } catch (e) { toast(e.message, 'err'); }
  };
  if (ME?.role === 'super_admin' && u.id !== ME.id && (u.role !== 'user')) {
    box.insertAdjacentHTML('beforeend', '<button class="btn-ghost btn-sm" id="m-2fa" style="margin-top:8px">🔐 Reset two-step sign-in (lost phone)</button>');
    $('#m-2fa', bg).onclick = async () => {
      if (!confirm(`Reset two-step sign-in for @${u.username}? They set it up again at their next panel sign-in.`)) return;
      try { await api.post(`/admin/users/${u.id}/reset-2fa`, {}); toast('Reset', 'ok'); } catch (e) { toast(e.message, 'err'); }
    };
  }
  if ($('#m-founder', bg)) $('#m-founder', bg).onclick = async () => {
    if (!confirm(`Make @${u.username} the Founder / Owner? Only the founder can hand this on afterwards.`)) return;
    try { await api.post(`/admin/users/${u.id}/founder`, {}); toast('Founder set', 'ok'); showBadges(u, bg); } catch (e) { toast(e.message, 'err'); }
  };
}

function manageUser(u) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">
    <h3 id="m-title">Manage @${esc(u.username)}</h3>
    ${has('users.manage') ? `
    <div class="field"><label>Change Username (any length, lowercase)</label>
      <div class="flex"><input id="m-uname" value="${esc(u.username)}" placeholder="new username" autocomplete="off" style="flex:1"/><button class="btn-orange btn-sm" id="m-uname-go">Rename</button></div></div>` : ''}
    <div class="field"><label>Grant / Deduct XP</label>
      <div class="flex"><input id="m-xp" type="number" value="100" style="flex:1"/><button class="btn-ghost btn-sm" id="m-xp-go">Apply XP</button></div></div>
    ${has('users.manage') ? `
    <div class="field"><label>Grant / Deduct Coins (mivooCredit)</label>
      <div class="flex"><input id="m-cr" type="number" value="50000" style="flex:1"/><button class="btn-orange btn-sm" id="m-cr-go">Apply Coins</button></div></div>
    <div class="field"><label>Set Level (1–1000)</label>
      <div class="flex"><input id="m-lv" type="number" min="1" max="1000" value="${u.level}" style="flex:1"/><button class="btn-ghost btn-sm" id="m-lv-go">Set Level</button></div></div>
    <div class="field"><label>Global Role</label>
      <div class="flex">
        <select id="m-role" style="flex:1">
          ${roleOptions(u.role)}
        </select>
        <button class="btn-primary btn-sm" id="m-role-go">Save Role</button>
      </div></div>
    <div class="field" id="m-badges"></div>
    <div class="field"><label>Reset Password (min 6 chars)</label>
      <div class="flex"><input id="m-pw" type="password" placeholder="New password" style="flex:1"/><button class="btn-ghost btn-sm" id="m-pw-go">Reset</button></div></div>
    <div class="field"><label>Edit Profile (Display Name / Email / Country)</label>
      <div class="flex" style="gap:6px;margin-bottom:6px">
        <input id="m-dname" value="${esc(u.displayName || u.username)}" placeholder="Display name" style="flex:1"/>
        <input id="m-country" value="${esc(u.country || '')}" placeholder="Country" style="width:110px"/>
      </div>
      <div class="flex" style="gap:6px">
        <input id="m-email" value="${esc(u.email || '')}" placeholder="Email" style="flex:1"/>
        <button class="btn-primary btn-sm" id="m-prof-go">Save Info</button>
      </div>
    </div>
    ${u.hasTransferPin ? `<div class="field"><button class="btn-ghost btn-sm" id="m-pin-clr" style="width:100%">Clear User's Transfer PIN</button></div>` : ''}
    ` : ''}
    <hr style="border:none;border-top:1px solid var(--border);margin:12px 0"/>
    <div class="flex">
      <button class="${u.isBanned ? 'btn-ok' : 'btn-danger'}" id="m-ban" style="flex:1">${u.isBanned ? 'Unban' : 'Ban User'}</button>
      ${has('users.manage') ? '<button class="btn-danger" id="m-del">Delete</button>' : ''}
    </div>
    <div style="margin-top:10px"><button class="btn-ghost" id="m-close" style="width:100%">Close</button></div>
  </div>`;
  $('#adm-modal').appendChild(bg);
  const close = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg) close(); };
  $('#m-close', bg).onclick = close;

  const run = (fn) => async () => { try { const r = await fn(); toast(r?.pending ? r.message : 'Updated', 'ok'); loadUsers(); } catch (e) { toast(e.message, 'err'); } };
  $('#m-xp-go', bg).onclick = run(() => api.post(`/admin/users/${u.id}/xp`, { amount: $('#m-xp', bg).value }));
  if (has('users.manage')) {
    const muInput = $('#m-uname', bg);
    if (muInput) muInput.oninput = () => { muInput.value = muInput.value.toLowerCase(); };
    $('#m-uname-go', bg).onclick = async () => {
      const nextName = $('#m-uname', bg).value.trim().replace(/^@/, '').toLowerCase();
      if (!nextName) return toast('Enter a username', 'err');
      try {
        const res = await api.patch(`/admin/users/${u.id}`, { username: nextName });
        const updated = res.user?.username || nextName;
        u.username = updated;
        $('#m-uname', bg).value = updated;
        const h = $('#m-title', bg);
        if (h) h.textContent = `Manage @${updated}`;
        toast(`Username changed to @${updated}`, 'ok');
        loadUsers();
      } catch (e) { toast(e.message, 'err'); }
    };
    $('#m-cr-go', bg).onclick = run(() => api.post(`/admin/users/${u.id}/credit`, { amount: $('#m-cr', bg).value }));
    $('#m-lv-go', bg).onclick = run(() => api.post(`/admin/users/${u.id}/level`, { level: $('#m-lv', bg).value }));
    $('#m-role-go', bg).onclick = run(() => api.post(`/admin/users/${u.id}/role`, { role: $('#m-role', bg).value }));
    showBadges(u, bg);
    $('#m-pw-go', bg).onclick = run(() => api.post(`/admin/users/${u.id}/password`, { password: $('#m-pw', bg).value }));
    $('#m-prof-go', bg).onclick = run(() => api.patch(`/admin/users/${u.id}`, {
      displayName: $('#m-dname', bg).value,
      email: $('#m-email', bg).value,
      country: $('#m-country', bg).value,
    }));
    if ($('#m-pin-clr', bg)) {
      $('#m-pin-clr', bg).onclick = run(() => api.patch(`/admin/users/${u.id}`, { clearTransferPin: true }));
    }
    $('#m-del', bg).onclick = async () => {
      if (!confirm(`Delete @${u.username}?`)) return;
      try { await api.del(`/admin/users/${u.id}`); toast('Deleted', 'ok'); close(); loadUsers(); } catch (e) { toast(e.message, 'err'); }
    };
  }
  $('#m-ban', bg).onclick = async () => {
    try {
      if (u.isBanned) await api.post(`/admin/users/${u.id}/ban`, { banned: false });
      else {
        const reason = prompt('Ban reason:', 'Violation of platform rules');
        if (reason === null) return;
        await api.post(`/admin/users/${u.id}/ban`, { banned: true, reason });
      }
      toast('Done', 'ok'); close(); loadUsers();
    } catch (e) { toast(e.message, 'err'); }
  };
}

// ============================================================================
// 3. CHATROOMS MANAGEMENT
// ============================================================================
async function rooms() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading rooms…</div>';
  const { rooms: list } = await api.get('/admin/rooms');
  host.innerHTML = `
    ${has('rooms.manage') ? `
    <div class="card">
      <h3>＋ Create Official Chatroom</h3>
      <div class="flex">
        <input id="r-name" placeholder="Room name (e.g. LowCard Arena)" style="flex:2;min-width:160px"/>
        <input id="r-icon" value="🎮" style="width:66px"/>
        <input id="r-cap" type="number" value="50" style="width:90px" title="Capacity"/>
        <input id="r-desc" placeholder="Topic / welcome description" style="flex:2;min-width:180px"/>
        <button class="btn-grad btn-sm" id="r-create">Create Room</button>
      </div>
    </div>` : ''}
    <div class="tbl-wrap"><table>
      <thead><tr><th>Room</th><th>Manager</th><th>Live / Cap</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${list.map((r) => `<tr>
        <td><b>${esc(r.icon)} ${esc(r.name)}</b> ${r.is_system ? '<span class="pill mod">official</span>' : ''}<div class="muted" style="font-size:11px">${esc(r.description || '')}</div></td>
        <td>@${esc(r.owner_name || 'admin')}</td>
        <td><b>${r.live}</b> / ${r.capacity}</td>
        <td>${r.is_locked ? '<span class="pill bad">locked</span>' : '<span class="pill ok">open</span>'}</td>
        <td class="flex" style="gap:6px">
          <button class="btn-primary btn-sm" data-redit='${esc(JSON.stringify(r))}'>Edit</button>
          <button class="btn-ghost btn-sm" data-lock="${r.id}" data-cur="${r.is_locked ? 1 : 0}">${r.is_locked ? 'Unlock' : 'Lock'}</button>
          <button class="btn-ghost btn-sm" data-ann="${r.id}">Announce</button>
          ${has('rooms.manage') && r.slug !== 'lobby' ? `<button class="btn-danger btn-sm" data-rdel="${r.id}">${icon('trash', 15)}</button>` : ''}
        </td>
      </tr>`).join('')}</tbody></table></div>`;

  if ($('#r-create')) {
    $('#r-create').onclick = async () => {
      try {
        await api.post('/admin/rooms', {
          name: $('#r-name').value, icon: $('#r-icon').value,
          capacity: $('#r-cap').value, description: $('#r-desc').value, isSystem: true,
        });
        toast('Room created', 'ok'); rooms();
      } catch (e) { toast(e.message, 'err'); }
    };
  }
  $$('[data-redit]', host).forEach((b) => (b.onclick = () => openEditRoomModal(JSON.parse(b.dataset.redit))));
  $$('[data-lock]', host).forEach((b) => (b.onclick = async () => {
    try { await api.patch(`/admin/rooms/${b.dataset.lock}`, { isLocked: b.dataset.cur !== '1' }); toast('Updated', 'ok'); rooms(); }
    catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-ann]', host).forEach((b) => (b.onclick = async () => {
    const msg = prompt('Room announcement message:');
    if (!msg) return;
    try { await api.patch(`/admin/rooms/${b.dataset.ann}`, { announcement: msg }); toast('Announced', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-rdel]', host).forEach((b) => (b.onclick = async () => {
    if (!confirm('Delete this room?')) return;
    try { await api.del(`/admin/rooms/${b.dataset.rdel}`); toast('Deleted', 'ok'); rooms(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

function openEditRoomModal(r) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">
    <h3>Manage Room: ${esc(r.name)}</h3>
    <div class="field"><label>Room Name</label><input id="er-name" value="${esc(r.name)}"/></div>
    <div class="field"><label>Description / Welcome Message</label><textarea id="er-desc" rows="3">${esc(r.description || '')}</textarea></div>
    <div class="field"><label>Announcement (📢 shown on join)</label><textarea id="er-ann" rows="2">${esc(r.announcement || '')}</textarea></div>
    <div class="flex" style="gap:8px">
      <div class="field" style="flex:1"><label>Managed by (username)</label><input id="er-owner" value="${esc(r.owner_name || 'admin')}"/></div>
      <div class="field" style="width:110px"><label>Capacity</label><input id="er-cap" type="number" min="5" max="500" value="${r.capacity || 50}"/></div>
    </div>
    <div class="flex" style="gap:8px;margin-top:12px">
      <button class="btn-ghost" id="er-cancel" style="flex:1">Cancel</button>
      <button class="btn-grad" id="er-save" style="flex:1">Save Room</button>
    </div>
  </div>`;
  $('#adm-modal').appendChild(bg);
  const close = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg) close(); };
  $('#er-cancel', bg).onclick = close;
  $('#er-save', bg).onclick = async () => {
    try {
      await api.patch(`/admin/rooms/${r.id}`, {
        name: $('#er-name', bg).value.trim(),
        description: $('#er-desc', bg).value,
        announcement: $('#er-ann', bg).value,
        ownerUsername: $('#er-owner', bg).value.trim(),
        capacity: Number($('#er-cap', bg).value) || 50,
      });
      toast('Room updated!', 'ok'); close(); rooms();
    } catch (e) { toast(e.message, 'err'); }
  };
}

// ============================================================================
// 4. BUZZ & SOCIAL FEED MODERATION
// ============================================================================
async function buzz(kind = 'all', q = '') {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading Buzz feed…</div>';
  const { items } = await api.get(`/admin/buzz?kind=${encodeURIComponent(kind)}&q=${encodeURIComponent(q)}`);
  host.innerHTML = `
    ${has('broadcast') ? `
    <div class="card">
      <h3>Post Official Buzz Announcement</h3>
      <div class="flex">
        <input id="bz-ic" value="📢" style="width:66px"/>
        <input id="bz-hl" placeholder="Headline (e.g. Weekend 2× Coin Event is LIVE!)" style="flex:2;min-width:200px"/>
        <input id="bz-dt" placeholder="Optional detail…" style="flex:2;min-width:180px"/>
        <button class="btn-grad btn-sm" id="bz-post">Post to Buzz</button>
      </div>
    </div>` : ''}
    <div class="card flex" style="margin-bottom:14px">
      <input id="bz-q" value="${esc(q)}" placeholder="Search Buzz headlines or @username…" style="flex:2;min-width:200px"/>
      <select id="bz-kind" style="width:160px">
        ${['all', 'post', 'gift', 'game', 'level'].map((k) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${k.toUpperCase()}</option>`).join('')}
      </select>
    </div>
    <div class="tbl-wrap"><table>
      <thead><tr><th>Post</th><th>Type</th><th>User</th><th>Likes</th><th>When</th><th>Action</th></tr></thead>
      <tbody>${items.map((b) => `<tr>
        <td><b>${esc(b.icon)} ${esc(b.headline)}</b><div class="muted" style="font-size:11px">${esc(b.detail || '')}</div></td>
        <td><span class="pill user">${esc(b.kind)}</span></td>
        <td>@${esc(b.actor_name || 'system')}</td>
        <td>❤️ ${b.likes || 0}</td>
        <td class="muted">${esc((b.created_at || '').slice(0, 16))}</td>
        <td><button class="btn-danger btn-sm" data-bdel="${b.id}">Delete</button></td>
      </tr>`).join('') || '<tr><td colspan="6" class="muted">No Buzz items match.</td></tr>'}</tbody></table></div>`;

  if ($('#bz-post')) {
    $('#bz-post').onclick = async () => {
      try {
        await api.post('/admin/buzz', { icon: $('#bz-ic').value, headline: $('#bz-hl').value, detail: $('#bz-dt').value });
        toast('Posted to Live Buzz!', 'ok');
        buzz(kind, q);
      } catch (e) { toast(e.message, 'err'); }
    };
  }
  let t;
  $('#bz-q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => buzz($('#bz-kind').value, e.target.value), 250); };
  $('#bz-kind').onchange = (e) => buzz(e.target.value, $('#bz-q').value);
  $$('[data-bdel]', host).forEach((b) => (b.onclick = async () => {
    if (!confirm('Delete this Buzz post?')) return;
    try { await api.del(`/admin/buzz/${b.dataset.bdel}`); toast('Deleted', 'ok'); buzz(kind, q); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

async function lounge() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading Lounge…</div>';
  const d = await api.get('/admin/lounge');
  const st = d.stats;
  const tile = (n, l) => `<div class="card" style="min-width:130px"><div style="font-size:24px;font-weight:800">${Number(n).toLocaleString()}</div><div class="muted">${l}</div></div>`;
  host.innerHTML = `
    <div class="flex" style="flex-wrap:wrap;gap:10px;margin-bottom:14px">
      ${tile(st.duelGames, 'Duel games played')}${tile(st.clans, 'Clans')}${tile(st.referrals, 'Referrals')}${tile(st.premiumPass, 'Premium passes')}${tile(st.luckyTickets, 'Lucky Draw tickets')}
      ${tile(st.collectiblesMinted, 'Collectibles minted')}${tile(st.collectiblesListed, 'On the marketplace')}${tile(st.customStickers, 'Custom stickers')}${tile(st.videoPosts, 'Video posts')}${tile(st.cityRooms, 'City rooms')}
      ${tile(st.confessions, 'Live confessions')}${tile(st.confessionsRemoved, 'Hidden confessions')}
    </div>
    <h3>Confessions (anonymous to users — authors visible to moderators only)</h3>
    <div class="tbl-wrap"><table><thead><tr><th>Text</th><th>Author</th><th>❤️</th><th>Reports</th><th>Status</th><th>Action</th></tr></thead>
    <tbody>${d.confessions.map((c) => `<tr><td style="max-width:420px">${esc(c.text)}</td><td>@${esc(c.author || '?')}</td><td>${c.hearts}</td><td>${c.reports}</td><td>${esc(c.status)}</td>
      <td>${c.status === 'ok' ? `<button class="btn-danger btn-sm" data-cf="${c.id}" data-st="removed">Hide</button>` : `<button class="btn-ghost btn-sm" data-cf="${c.id}" data-st="ok">Restore</button>`}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No confessions yet.</td></tr>'}</tbody></table></div>
    <h3 style="margin-top:18px">Marketplace listings</h3>
    <div class="tbl-wrap"><table><thead><tr><th>Item</th><th>Owner</th><th>Price</th></tr></thead>
    <tbody>${d.market.map((m) => `<tr><td>${esc(m.series)} #${m.serial}</td><td>@${esc(m.owner)}</td><td>${Number(m.list_price).toLocaleString()}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Nothing listed.</td></tr>'}</tbody></table></div>`;
  $$('[data-cf]', host).forEach((b) => (b.onclick = async () => { try { await api.post(`/admin/lounge/confessions/${b.dataset.cf}`, { status: b.dataset.st }); lounge(); } catch (e) { toast(e.message, 'err'); } }));
}

// ============================================================================
// 5. LIVE CHAT MESSAGES & CONTENT MODERATION
// ============================================================================
async function messages(q = '', roomId = 0) {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading chat logs…</div>';
  const { messages: list, rooms: roomList } = await api.get(`/admin/messages?q=${encodeURIComponent(q)}&roomId=${roomId}`);
  host.innerHTML = `
    <div class="card flex" style="margin-bottom:14px">
      <input id="mg-q" value="${esc(q)}" placeholder="Filter messages by text, @username, or room…" style="flex:2;min-width:200px"/>
      <select id="mg-room" style="width:180px">
        <option value="0">All Public Rooms</option>
        ${roomList.map((r) => `<option value="${r.id}" ${Number(roomId) === r.id ? 'selected' : ''}>${esc(r.icon)} ${esc(r.name)}</option>`).join('')}
      </select>
      <input id="mg-purge-u" placeholder="Purge @username" style="width:160px"/>
      <button class="btn-danger btn-sm" id="mg-purge-btn">Purge User Msgs</button>
      <button class="btn-danger btn-sm" id="mg-del-sel" disabled>Delete selected</button>
    </div>
    <div class="tbl-wrap"><table>
      <thead><tr><th><input type="checkbox" id="mg-all" aria-label="Select all"/></th><th>Room</th><th>Author</th><th>Message</th><th>When</th><th>Action</th></tr></thead>
      <tbody>${list.map((m) => `<tr>
        <td><input type="checkbox" data-msel="${m.id}" aria-label="Select message"/></td>
        <td><span class="pill user">${esc(m.room_name)}</span></td>
        <td><button class="sx-link" data-muser="${m.user_id}">@${esc(m.username || 'bot')}</button> ${m.is_bot ? '<span class="pill ok">BOT</span>' : ''}</td>
        <td style="max-width:440px;white-space:pre-wrap;word-break:break-word">${esc(m.content)}</td>
        <td class="muted" style="white-space:nowrap">${esc((m.created_at || '').slice(0, 16))}</td>
        <td><button class="btn-danger btn-sm" data-mdel="${m.id}">${icon('trash', 15)}</button></td>
      </tr>`).join('') || '<tr><td colspan="6" class="muted">No messages found.</td></tr>'}</tbody></table></div>`;

  let t;
  $('#mg-q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => messages(e.target.value, Number($('#mg-room').value)), 280); };
  $('#mg-room').onchange = (e) => messages($('#mg-q').value, Number(e.target.value));
  $('#mg-purge-btn').onclick = async () => {
    const uname = $('#mg-purge-u').value.trim().replace(/^@/, '');
    if (!uname) return toast('Enter a username to purge', 'err');
    if (!confirm(`Purge all messages by @${uname}?`)) return;
    try {
      const r = await api.post('/admin/messages/purge', { username: uname, roomId: Number($('#mg-room').value) || 0 });
      toast(`Purged ${r.deleted} messages`, 'ok');
      messages($('#mg-q').value, Number($('#mg-room').value));
    } catch (e) { toast(e.message, 'err'); }
  };
  const picked = () => $$('[data-msel]:checked', host).map((c) => Number(c.dataset.msel));
  const sync = () => { const n = picked().length; $('#mg-del-sel').disabled = !n; $('#mg-del-sel').textContent = n ? `Delete selected (${n})` : 'Delete selected'; };
  $$('[data-msel]', host).forEach((c) => (c.onchange = sync));
  $('#mg-all').onchange = (e) => { $$('[data-msel]', host).forEach((c) => (c.checked = e.target.checked)); sync(); };
  $('#mg-del-sel').onclick = async () => {
    const ids = picked();
    if (!confirm(`Delete ${ids.length} messages?`)) return;
    try { const r = await api.post('/admin/messages/bulk-delete', { ids }); toast(`Deleted ${r.deleted} messages`, 'ok'); messages(q, roomId); }
    catch (e) { toast(e.message, 'err'); }
  };
  $$('[data-muser]', host).forEach((b) => (b.onclick = () => openUserDossier(Number(b.dataset.muser))));
  $$('[data-mdel]', host).forEach((b) => (b.onclick = async () => {
    try { await api.del(`/admin/messages/${b.dataset.mdel}`); toast('Message removed', 'ok'); messages(q, roomId); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// ============================================================================
// 6. VIRTUAL GIFTS CATALOG
// ============================================================================
const effectOptions = (cur) => [['', 'Auto (by price)'], ['float', 'Float'], ['burst', 'Burst'], ['rain', 'Rain'], ['royal', 'Royal (big)']]
  .map(([v, l]) => `<option value="${v}" ${v === (cur || '') ? 'selected' : ''}>${l}</option>`).join('');

async function gifts() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading gifts…</div>';
  const { gifts: list } = await api.get('/admin/gifts');
  const { colors: tc } = await api.get('/admin/gift-colors');
  const tierRows = [['t5', 'Price 5 and below'], ['t20', 'Price 6 – 20'], ['t60', 'Price 21 – 60'], ['t200', 'Price above 60']];

  host.innerHTML = `
    <div class="card">
      <h3>🎨 Gift colours by price</h3>
      <div class="flex" style="align-items:flex-end;flex-wrap:wrap;gap:14px">
        ${tierRows.map(([k, label]) => `
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700">${label}
            <span style="display:flex;align-items:center;gap:8px"><input type="color" data-tc="${k}" value="${esc(tc[k])}" ${has('gifts.manage') ? '' : 'disabled'} style="width:48px;height:34px;padding:0;border:1px solid var(--border);border-radius:8px;background:none"/><code data-tcv="${k}">${esc(tc[k])}</code></span>
          </label>`).join('')}
        ${has('gifts.manage') ? '<button class="btn-grad btn-sm" id="tc-save">Save colours</button><button class="btn-ghost btn-sm" id="tc-reset">Reset to default</button>' : ''}
      </div>
      <div class="muted" style="font-size:11.5px;margin-top:8px">Used for gift tiles, store cards, gift lines and gift showers in chat (web and Android). New gifts use the new colours straight away.</div>
    </div>
    ${has('gifts.manage') ? `
    <div class="card">
      <h3>＋ Add New Virtual Gift</h3>
      <div class="flex" style="align-items:flex-end;flex-wrap:wrap;gap:10px">
        <div style="display:flex;align-items:center;gap:8px">
          <div id="g-icon-preview" style="width:46px;height:46px;border-radius:11px;border:1px solid var(--border);background:var(--bg);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0">
            ${giftIconHtml('🎁', 34)}
          </div>
          <div class="field" style="width:155px;margin:0">
            <label>Icon / Image</label>
            <input id="g-icon" value="🎁" maxlength="200" placeholder="🎁 or upload image"/>
          </div>
          <input id="g-icon-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none"/>
          <button type="button" class="btn-ghost btn-sm" id="g-icon-upload" title="Upload PNG/JPG/WebP/GIF (max 2MB)">Upload</button>
          <button type="button" class="btn-ghost btn-sm" id="g-icon-clear" title="Reset to emoji" style="display:none">${icon('close', 15)}</button>
        </div>
        <div class="field" style="flex:2;min-width:140px;margin:0"><label>Gift Name</label><input id="g-name" placeholder="e.g. Dragon, Momo, Pizza"/></div>
        <div class="field" style="flex:1;min-width:110px;margin:0"><label>Code</label><input id="g-code" placeholder="auto-slug"/></div>
        <div class="field" style="width:105px;margin:0"><label>Price (💳)</label><input id="g-price" type="number" min="1" value="25"/></div>
        <div class="field" style="width:105px;margin:0"><label>Bonus (💳)</label><input id="g-rew" type="number" min="0" value="0"/></div>
        <div class="field" style="width:125px;margin:0"><label>Category</label>
          <select id="g-cat"><option>Popular</option><option>Special</option><option>Event</option><option>Premium</option></select>
        </div>
        <div class="field" style="width:135px;margin:0"><label>Live effect</label><select id="g-effect">${effectOptions('')}</select></div>
        <button class="btn-grad btn-sm" id="g-create">＋ Add Gift</button>
      </div>
      <div class="muted" style="font-size:11.5px;margin-top:8px">Tip: Upload a transparent PNG, WebP, JPG, or animated GIF (max 2 MB) in place of an emoji icon, or type any emoji directly.</div>
    </div>` : ''}
    <div class="tbl-wrap"><table>
      <thead><tr><th>Gift</th><th>Command</th><th>Category</th><th>Price</th><th>Bonus</th><th>Sent</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${list.map((g) => `<tr>
        <td><span style="display:inline-flex;align-items:center;gap:8px">${giftIconHtml(g.icon, 30)}<b>${esc(g.name)}</b>${isGiftImg(g.icon) ? '<span class="pill ok" style="font-size:10px;padding:1px 6px">IMG</span>' : ''}</span></td>
        <td><code>/gift @user ${esc(g.code)}</code></td>
        <td><span class="pill user">${esc(g.category)}</span></td>
        <td><b>💳 ${Number(g.price || 0).toLocaleString()}</b></td>
        <td>${g.reward ? `+${g.reward} 💳` : '<span class="muted">—</span>'}</td>
        <td>${g.sentCount || 0}</td>
        <td>${g.isActive ? '<span class="pill ok">active</span>' : '<span class="pill bad">hidden</span>'}</td>
        <td class="flex" style="gap:6px">
          ${has('gifts.manage') ? `
            <button class="btn-primary btn-sm" data-gedit='${esc(JSON.stringify(g))}'>Edit</button>
            <button class="btn-ghost btn-sm" data-gtog="${esc(g.code)}" data-cur="${g.isActive ? 1 : 0}">${g.isActive ? 'Hide' : 'Show'}</button>
            <button class="btn-danger btn-sm" data-gdel="${esc(g.code)}">${icon('trash', 15)}</button>
          ` : ''}
        </td>
      </tr>`).join('')}</tbody></table></div>`;

  if ($('#g-create')) {
    const syncPreview = () => {
      const val = $('#g-icon').value.trim() || '🎁';
      $('#g-icon-preview').innerHTML = giftIconHtml(val, 34);
      $('#g-icon-clear').style.display = isGiftImg(val) ? '' : 'none';
    };
    $('#g-icon').oninput = syncPreview;
    $('#g-icon-upload').onclick = () => $('#g-icon-file').click();
    $('#g-icon-clear').onclick = () => { $('#g-icon').value = '🎁'; syncPreview(); };
    $('#g-icon-file').onchange = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const btn = $('#g-icon-upload');
      btn.disabled = true; btn.textContent = 'Uploading…';
      try {
        const url = await uploadGiftImageFile(file);
        $('#g-icon').value = url;
        syncPreview();
        toast('Gift image uploaded!', 'ok');
      } catch (err) { toast(err.message, 'err'); }
      finally { btn.disabled = false; btn.textContent = 'Upload'; }
    };
    $('#g-create').onclick = async () => {
      try {
        await api.post('/admin/gifts', {
          icon: $('#g-icon').value.trim(), name: $('#g-name').value.trim(), code: $('#g-code').value.trim(),
          price: Number($('#g-price').value), reward: Number($('#g-rew').value) || 0, category: $('#g-cat').value, effect: $('#g-effect').value,
        });
        toast('Gift added!', 'ok'); gifts();
      } catch (e) { toast(e.message, 'err'); }
    };
  }
  $$('[data-gedit]', host).forEach((b) => (b.onclick = () => openEditGiftModal(JSON.parse(b.dataset.gedit))));
  $$('[data-tc]', host).forEach((i) => (i.oninput = () => { const c = host.querySelector(`[data-tcv="${i.dataset.tc}"]`); if (c) c.textContent = i.value; }));
  const tcSave = $('#tc-save', host);
  if (tcSave) tcSave.onclick = async () => {
    const body = {}; $$('[data-tc]', host).forEach((i) => (body[i.dataset.tc] = i.value));
    try { await api.put('/admin/gift-colors', body); toast('Gift colours saved', 'ok'); } catch (e) { toast(e.message, 'err'); }
  };
  const tcReset = $('#tc-reset', host);
  if (tcReset) tcReset.onclick = async () => {
    try { await api.put('/admin/gift-colors', { t5: '', t20: '', t60: '', t200: '' }); toast('Reset', 'ok'); gifts(); } catch (e) { toast(e.message, 'err'); }
  };
  $$('[data-gtog]', host).forEach((b) => (b.onclick = async () => {
    try { await api.patch(`/admin/gifts/${encodeURIComponent(b.dataset.gtog)}`, { isActive: b.dataset.cur !== '1' }); toast('Updated', 'ok'); gifts(); }
    catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-gdel]', host).forEach((b) => (b.onclick = async () => {
    if (!confirm(`Delete gift "${b.dataset.gdel}"?`)) return;
    try { await api.del(`/admin/gifts/${encodeURIComponent(b.dataset.gdel)}`); toast('Deleted', 'ok'); gifts(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

function openEditGiftModal(g) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">
    <h3 style="display:flex;align-items:center;gap:8px">Edit Gift: ${giftIconHtml(g.icon, 26)} ${esc(g.name)}</h3>
    <div class="flex" style="align-items:center;gap:10px;margin-bottom:10px">
      <div id="eg-icon-preview" style="width:56px;height:56px;border-radius:12px;border:1px solid var(--border);background:var(--bg);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0">
        ${giftIconHtml(g.icon, 42)}
      </div>
      <div style="flex:1">
        <div class="flex" style="gap:6px;margin-bottom:6px">
          <input id="eg-icon-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none"/>
          <button type="button" class="btn-primary btn-sm" id="eg-icon-upload">Upload Image</button>
          <button type="button" class="btn-ghost btn-sm" id="eg-icon-clear" style="${isGiftImg(g.icon) ? '' : 'display:none'}">Use Emoji</button>
        </div>
        <input id="eg-icon" value="${esc(g.icon)}" maxlength="200" placeholder="🎁 emoji or uploaded /uploads/gifts/…"/>
      </div>
    </div>
    <div class="field"><label>Name</label><input id="eg-name" value="${esc(g.name)}"/></div>
    <div class="field"><label>Live effect</label><select id="eg-effect">${effectOptions(g.effect)}</select></div>
    <div class="flex"><div class="field" style="flex:1"><label>Price</label><input id="eg-price" type="number" min="1" value="${g.price}"/></div>
      <div class="field" style="flex:1"><label>Bonus</label><input id="eg-rew" type="number" min="0" value="${g.reward || 0}"/></div></div>
    <div class="field"><label>Category</label><select id="eg-cat">${['Popular', 'Special', 'Event', 'Premium', 'Country'].map((c) => `<option ${g.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div class="flex" style="margin-top:12px"><button class="btn-ghost" id="eg-cancel" style="flex:1">Cancel</button><button class="btn-grad" id="eg-save" style="flex:1">Save Gift</button></div>
  </div>`;
  $('#adm-modal').appendChild(bg);
  const close = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg) close(); };
  $('#eg-cancel', bg).onclick = close;
  const syncEditPreview = () => {
    const val = $('#eg-icon', bg).value.trim() || '🎁';
    $('#eg-icon-preview', bg).innerHTML = giftIconHtml(val, 42);
    $('#eg-icon-clear', bg).style.display = isGiftImg(val) ? '' : 'none';
  };
  $('#eg-icon', bg).oninput = syncEditPreview;
  $('#eg-icon-upload', bg).onclick = () => $('#eg-icon-file', bg).click();
  $('#eg-icon-clear', bg).onclick = () => { $('#eg-icon', bg).value = '🎁'; syncEditPreview(); };
  $('#eg-icon-file', bg).onchange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const btn = $('#eg-icon-upload', bg);
    btn.disabled = true; btn.textContent = 'Uploading…';
    try {
      const url = await uploadGiftImageFile(file);
      $('#eg-icon', bg).value = url;
      syncEditPreview();
      toast('Gift image uploaded!', 'ok');
    } catch (err) { toast(err.message, 'err'); }
    finally { btn.disabled = false; btn.textContent = 'Upload Image'; }
  };
  $('#eg-save', bg).onclick = async () => {
    try {
      await api.patch(`/admin/gifts/${encodeURIComponent(g.code)}`, {
        icon: $('#eg-icon', bg).value.trim(), effect: bg.querySelector('#eg-effect').value,
        name: $('#eg-name', bg).value.trim(),
        price: Number($('#eg-price', bg).value), reward: Number($('#eg-rew', bg).value) || 0, category: $('#eg-cat', bg).value,
      });
      toast('Gift saved!', 'ok'); close(); gifts();
    } catch (e) { toast(e.message, 'err'); }
  };
}

// ============================================================================
// 7. GAMES, WIN RATES & GAME ARENA OUTCOME CONTROL
// ============================================================================
async function games() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading games…</div>';
  const { active, totals, royaleControl, winRates, bigGameMinBet } = await api.get('/admin/games');
  const rc = royaleControl || { side: 'auto', hand: 'auto', mode: 'once' };
  const wr = winRates || { royalebattle: 50, lowcard: 50, dice: 50, teenpatti: 50, cricket: 50 };
  const isOverride = rc.side !== 'auto' || rc.hand !== 'auto';

  const rateList = [
    ['royalebattle', 'Game Arena', 'Human win bias vs house'],
    ['lowcard', 'LowCard / Big Game', 'Human win bias vs bots'],
    ['dice', 'Dice', 'Human high-roll bias'],
    ['teenpatti', 'Teen Patti', 'Human showdown bias'],
    ['cricket', 'Cricket', 'Human boundary & wicket bias'],
  ];

  host.innerHTML = `
    ${has('games.manage') ? `
    <div class="card">
      <div class="row-between" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
        <div>
          <h3 style="margin:0">Win Rate Control — All Games</h3>
          <div class="muted" style="font-size:12.5px">Adjust player win rate percentage for every game (<b>50%</b> = purely fair random; &gt;50% favors players; &lt;50% favors house/bots).</div>
        </div>
        <button class="btn-ghost btn-sm" id="wr-reset">Reset All to 50% Fair</button>
      </div>
      <div class="two-col" style="margin-bottom:12px">
        ${rateList.map(([k, lbl, desc]) => `
          <div style="padding:12px;border-radius:12px;border:1px solid var(--border);background:var(--surface)">
            <div class="row-between" style="margin-bottom:6px">
              <div><b>${lbl}</b><div class="muted" style="font-size:11px">${desc}</div></div>
              <span class="pill ${wr[k] > 55 ? 'ok' : wr[k] < 45 ? 'bad' : 'user'}" id="wr-val-${k}">${wr[k] ?? 50}%</span>
            </div>
            <input type="range" min="5" max="95" step="1" value="${wr[k] ?? 50}" data-wr-slider="${k}" style="width:100%"/>
          </div>`).join('')}
        <div style="padding:12px;border-radius:12px;border:1px solid var(--border);background:var(--surface)">
          <div class="row-between" style="margin-bottom:6px">
            <div><b>Big Game Minimum Bid</b><div class="muted" style="font-size:11px">Always-on LowCard room minimum entry</div></div>
            <span class="pill ok">${Number(bigGameMinBet || 20000).toLocaleString()}</span>
          </div>
          <input id="wr-biggame-min" type="number" min="1000" max="10000000" value="${Number(bigGameMinBet || 20000)}" style="width:100%"/>
        </div>
      </div>
      <button class="btn-grad" id="wr-save" style="width:100%">Save Win Rates &amp; Big Game Settings</button>
    </div>

    <div class="card" style="border-color:${isOverride ? '#f59e0b' : 'var(--border)'}">
      <div class="row-between" style="margin-bottom:10px">
        <h3 style="margin:0">Game Arena — Manual Outcome Control</h3>
        <span class="pill ${isOverride ? 'bad' : 'ok'}">${isOverride ? `OVERRIDE ACTIVE (${rc.side.toUpperCase()} / ${rc.hand.toUpperCase()} · ${rc.mode})` : 'AUTO (RANDOM)'}</span>
      </div>
      <div class="muted" style="margin-bottom:12px">Pick the winning side and/or 3-card hand for Game Arena. Takes effect on the resolving round.</div>
      <div class="flex" style="margin-bottom:12px">
        <div class="field" style="flex:1;min-width:160px;margin:0"><label>Winning Side</label>
          <select id="rb-side">
            <option value="auto" ${rc.side === 'auto' ? 'selected' : ''}>Auto (Random)</option>
            <option value="red" ${rc.side === 'red' ? 'selected' : ''}>Red (1.8×)</option>
            <option value="blue" ${rc.side === 'blue' ? 'selected' : ''}>Blue (1.8×)</option>
          </select>
        </div>
        <div class="field" style="flex:1;min-width:180px;margin:0"><label>Winning Hand</label>
          <select id="rb-hand">
            <option value="auto" ${rc.hand === 'auto' ? 'selected' : ''}>Auto (Random)</option>
            <option value="high" ${rc.hand === 'high' ? 'selected' : ''}>High Card (Side Only)</option>
            <option value="jutt" ${rc.hand === 'jutt' ? 'selected' : ''}>Jutt — Pair (2.5×)</option>
            <option value="color" ${rc.hand === 'color' ? 'selected' : ''}>Color — Flush (10×)</option>
            <option value="run" ${rc.hand === 'run' ? 'selected' : ''}>Run — Sequence (15×)</option>
            <option value="doublerun" ${rc.hand === 'doublerun' ? 'selected' : ''}>Double Run (100×)</option>
            <option value="tirel" ${rc.hand === 'tirel' ? 'selected' : ''}>Tirel — Trio (150×)</option>
          </select>
        </div>
        <div class="field" style="flex:1;min-width:170px;margin:0"><label>Mode</label>
          <select id="rb-mode">
            <option value="once" ${rc.mode === 'once' ? 'selected' : ''}>Next Round Only</option>
            <option value="sticky" ${rc.mode === 'sticky' ? 'selected' : ''}>Every Round (Sticky)</option>
          </select>
        </div>
      </div>
      <div class="flex">
        <button class="btn-orange" id="rb-apply">Apply Game Arena Control</button>
        <button class="btn-ghost" id="rb-reset">Reset to Auto</button>
        ${rc.updatedBy ? `<span class="muted" style="margin-left:auto">Last updated by @${esc(rc.updatedBy)}</span>` : ''}
      </div>
    </div>` : ''}

    <div class="two-col">
      <div class="card">
        <h3>Live Running Room Games (${active.length})</h3>
        ${active.length ? `<div class="tbl-wrap"><table><thead><tr><th>Room</th><th>Game</th><th>State</th><th></th></tr></thead><tbody>
          ${active.map((g) => `<tr><td>#${g.roomId}</td><td><b>${esc(g.type)}</b></td><td><span class="pill ok">${esc(g.state || 'running')}</span></td>
            <td><button class="btn-danger btn-sm" data-stop="${g.roomId}">Force Stop</button></td></tr>`).join('')}
        </tbody></table></div>` : '<div class="muted">No active games right now.</div>'}
      </div>
      <div class="card">
        <h3>All-Time Game Stats</h3>
        <div class="tbl-wrap"><table><thead><tr><th>Game</th><th>Plays</th><th>Wins</th><th>Total Paid</th></tr></thead><tbody>
          ${totals.length ? totals.map((t) => `<tr><td><b>${esc(t.game)}</b></td><td>${t.plays}</td><td>${t.wins}</td><td>💳 ${Number(t.total_won || 0).toLocaleString()}</td></tr>`).join('')
            : '<tr><td colspan="4" class="muted">No recorded games yet.</td></tr>'}
        </tbody></table></div>
      </div>
    </div>`;

  $$('[data-wr-slider]', host).forEach((s) => {
    s.oninput = () => {
      const k = s.dataset.wrSlider;
      const badge = $(`#wr-val-${k}`);
      if (badge) badge.textContent = `${s.value}%`;
    };
  });
  if ($('#wr-reset')) {
    $('#wr-reset').onclick = () => {
      $$('[data-wr-slider]', host).forEach((s) => { s.value = 50; s.oninput(); });
    };
  }
  if ($('#wr-save')) {
    $('#wr-save').onclick = async () => {
      const payload = { bigGameMinBet: Number($('#wr-biggame-min')?.value || 20000) };
      $$('[data-wr-slider]', host).forEach((s) => { payload[s.dataset.wrSlider] = Number(s.value); });
      try {
        await api.patch('/admin/games/win-rates', payload);
        toast('All game win rates saved!', 'ok');
        games();
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  if ($('#rb-apply')) {
    $('#rb-apply').onclick = async () => {
      try {
        await api.post('/admin/games/royale-control', { side: $('#rb-side').value, hand: $('#rb-hand').value, mode: $('#rb-mode').value });
        toast('Game Arena outcome saved', 'ok'); games();
      } catch (e) { toast(e.message, 'err'); }
    };
  }
  if ($('#rb-reset')) {
    $('#rb-reset').onclick = async () => {
      try { await api.post('/admin/games/royale-control', { side: 'auto', hand: 'auto', mode: 'once' }); toast('Reset to Auto', 'ok'); games(); }
      catch (e) { toast(e.message, 'err'); }
    };
  }
  $$('[data-stop]', host).forEach((b) => (b.onclick = async () => {
    try { await api.post(`/admin/games/${b.dataset.stop}/stop`); toast('Stopped', 'ok'); games(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// ============================================================================
// 8. DAILY REWARDS, LUCKY SPIN & BULK COIN DROP
// ============================================================================
async function rewards() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading rewards analytics…</div>';
  const r = await api.get('/admin/rewards-stats');
  const st = (n, l, c = '') => `<div class="stat ${c}"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  host.innerHTML = `
    <div class="stat-grid">
      ${st(`💳 ${fmtCompact(r.todayCoins)}`, 'Rewards Paid Today', 'org')}
      ${st(r.todayClaims.toLocaleString(), 'Claims Today')}
      ${st(`${r.spinsTodayCount} (${fmtCompact(r.spinsTodayCoins)})`, 'Lucky Spins Today', 'pink')}
      ${st(`💳 ${fmtCompact(r.allTimeCoins)}`, 'All-Time Rewards Paid')}
    </div>
    ${has('users.credit') ? `
    <div class="card">
      <h3>Community Bulk Coin Drop</h3>
      <div class="muted" style="margin-bottom:10px">Instantly reward online users or the entire active community with bonus coins + a migAlert!</div>
      <div class="flex" style="align-items:flex-end">
        <div class="field" style="width:160px;margin:0"><label>Coins per User</label><input id="bd-amt" type="number" min="1" max="5000000" value="50000"/></div>
        <div class="field" style="width:170px;margin:0"><label>Target Audience</label>
          <select id="bd-scope"><option value="online">Online Users Now</option><option value="all">All Active Members</option></select>
        </div>
        <div class="field" style="flex:1;min-width:180px;margin:0"><label>Event Reason</label><input id="bd-reason" value="Community Bonus Drop 🎉"/></div>
        <button class="btn-grad btn-sm" id="bd-go">Send Coin Drop</button>
      </div>
    </div>` : ''}
    <div class="card">
      <h3>Recent Daily Reward &amp; Spin Claims</h3>
      <div class="tbl-wrap"><table>
        <thead><tr><th>User</th><th>Reward Type</th><th>Date</th><th>Amount</th><th>Claimed At</th></tr></thead>
        <tbody>${(r.recent || []).map((c) => `<tr>
          <td><b>@${esc(c.username || 'user')}</b></td>
          <td><span class="pill user">${esc(c.reward_type)}</span></td>
          <td class="muted">${esc(c.claim_date)}</td>
          <td style="font-weight:800;color:var(--green)">+${Number(c.amount || 0).toLocaleString()} 💳</td>
          <td class="muted">${esc((c.created_at || '').slice(0, 16))}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="muted">No reward claims yet.</td></tr>'}</tbody></table></div>
    </div>`;

  if ($('#bd-go')) {
    $('#bd-go').onclick = async () => {
      const scope = $('#bd-scope').value;
      const amt = Number($('#bd-amt').value);
      if (!confirm(`Drop +${amt.toLocaleString()} coins to ${scope === 'online' ? 'all ONLINE users' : 'ALL active users'}?`)) return;
      try {
        const res = await api.post('/admin/bulk-credit', { amount: amt, scope, reason: $('#bd-reason').value });
        toast(res.pending ? res.message : `Dropped ${res.totalDistributed.toLocaleString()} coins to ${res.count} user(s)!`, 'ok');
        rewards();
      } catch (e) { toast(e.message, 'err'); }
    };
  }
}

// ============================================================================
// 9. CREDIT ACCOUNTING & LEDGER
// ============================================================================
async function accounting(q = '') {
  const host = $('#adm-content');
  if (!has('users.credit')) { host.innerHTML = '<div class="muted">Admin only.</div>'; return; }
  const { ledger, summary } = await api.get(`/admin/credit-history?q=${encodeURIComponent(q)}`);
  const c = (n, l, cls = '') => `<div class="stat ${cls}"><div class="n">${Number(n || 0).toLocaleString()}</div><div class="l">${l}</div></div>`;
  host.innerHTML = `
    <div class="stat-grid">
      ${c(summary.circulation, 'In Circulation', 'org')}
      ${c(summary.transferred, 'P2P Transferred')}
      ${c(summary.giftsVolume, 'Gift Volume', 'pink')}
      ${c(summary.gameCommission, 'House Commission')}
      ${c(summary.totalLogEntries, 'Ledger Entries')}
    </div>
    <div class="card">
      <div class="field"><input id="ac-q" placeholder="Filter ledger by username or reason…" value="${esc(q)}"/></div>
      <div class="tbl-wrap"><table><thead><tr><th>User</th><th>Amount</th><th>Reason</th><th>When</th></tr></thead><tbody>
        ${ledger.map((l) => `<tr>
          <td><b>@${esc(l.username || 'system')}</b></td>
          <td style="font-weight:800;color:${l.amount >= 0 ? 'var(--green)' : 'var(--danger)'}">${l.amount >= 0 ? '+' : ''}${Number(l.amount || 0).toLocaleString()}</td>
          <td class="muted">${esc(l.reason || '')}</td>
          <td class="muted">${esc((l.created_at || '').slice(0, 16))}</td>
        </tr>`).join('') || '<tr><td colspan="4" class="muted">No entries.</td></tr>'}
      </tbody></table></div>
    </div>`;
  let t;
  $('#ac-q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => accounting(e.target.value), 280); };
}

// ============================================================================
// 10. MODERATION CENTER (BANS, MUTES & AUTOMOD)
// ============================================================================
async function moderation() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading moderation queue…</div>';
  const m = await api.get('/admin/moderation');
  host.innerHTML = `
    <div class="card row-between">
      <div>
        <h3 style="margin:0">AutoMod Anti-Abuse &amp; Spam Shield</h3>
        <div class="muted">Automatically warns privately, mutes, and protects chatrooms from abuse &amp; spam.</div>
      </div>
      ${has('settings.edit') ? `<button class="${m.automodEnabled ? 'btn-ok' : 'btn-danger'} btn-sm" id="mod-am-tog">${m.automodEnabled ? 'AutoMod ACTIVE' : 'AutoMod OFF'}</button>` : `<span class="pill ${m.automodEnabled ? 'ok' : 'bad'}">${m.automodEnabled ? 'ACTIVE' : 'OFF'}</span>`}
    </div>
    <div class="two-col">
      <div class="card">
        <h3>Banned Accounts (${m.banned.length})</h3>
        <div class="tbl-wrap"><table><thead><tr><th>User</th><th>Reason</th><th></th></tr></thead><tbody>
          ${m.banned.map((u) => `<tr>
            <td><b>@${esc(u.username)}</b><div class="muted" style="font-size:11px">${esc(u.email)}</div></td>
            <td class="muted">${esc(u.ban_reason || 'Rule violation')}</td>
            <td><button class="btn-ok btn-sm" data-unban="${u.id}">Unban</button></td>
          </tr>`).join('') || '<tr><td colspan="3" class="muted">No banned users.</td></tr>'}
        </tbody></table></div>
      </div>
      <div class="card">
        <h3>Active Room Mutes (${m.muted.length})</h3>
        <div class="tbl-wrap"><table><thead><tr><th>User</th><th>Room</th><th>Until</th><th></th></tr></thead><tbody>
          ${m.muted.map((u) => `<tr>
            <td><b>@${esc(u.username)}</b></td>
            <td><span class="pill user">${esc(u.room_name)}</span></td>
            <td class="muted">${esc((u.muted_until || 'Permanent').slice(0, 16))}</td>
            <td><button class="btn-primary btn-sm" data-unmute-r="${u.room_id}" data-unmute-u="${u.user_id}">Unmute</button></td>
          </tr>`).join('') || '<tr><td colspan="4" class="muted">No muted room members.</td></tr>'}
        </tbody></table></div>
      </div>
    </div>`;

  if ($('#mod-am-tog')) {
    $('#mod-am-tog').onclick = async () => {
      try {
        await api.patch('/admin/settings', { automod_enabled: m.automodEnabled ? '0' : '1' });
        toast(`AutoMod ${m.automodEnabled ? 'disabled' : 'enabled'}`, 'ok');
        moderation();
      } catch (e) { toast(e.message, 'err'); }
    };
  }
  $$('[data-unban]', host).forEach((b) => (b.onclick = async () => {
    try { await api.post(`/admin/users/${b.dataset.unban}/ban`, { banned: false }); toast('User unbanned', 'ok'); moderation(); }
    catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-unmute-u]', host).forEach((b) => (b.onclick = async () => {
    try {
      await api.post('/admin/moderation/unmute', { roomId: Number(b.dataset.unmuteR), userId: Number(b.dataset.unmuteU) });
      toast('User unmuted', 'ok'); moderation();
    } catch (e) { toast(e.message, 'err'); }
  }));
}

// ============================================================================
// 11. BROADCAST CENTER
// ============================================================================
async function broadcast() {
  const host = $('#adm-content');
  if (!has('broadcast')) { host.innerHTML = '<div class="muted">Admin only.</div>'; return; }
  host.innerHTML = `
    <div class="card" style="max-width:600px">
      <h3>Platform-Wide Broadcast Center</h3>
      <div class="muted" style="margin-bottom:12px">Reach every member simultaneously via migAlerts, live chatrooms, and the Live Buzz feed.</div>
      <div class="field"><label>Announcement Message</label><textarea id="bc-msg" rows="4" maxlength="300" placeholder="Write an official platform announcement…"></textarea></div>
      <div class="flex" style="margin-bottom:16px;gap:14px">
        <label class="flex"><input type="checkbox" id="bc-alerts" checked style="width:auto"/> Push migAlert to all users</label>
        <label class="flex"><input type="checkbox" id="bc-rooms" checked style="width:auto"/> Post in active chatrooms</label>
        <label class="flex"><input type="checkbox" id="bc-buzz" checked style="width:auto"/> Pin to Live Buzz feed</label>
      </div>
      <button class="btn-grad" id="bc-send">Send Broadcast Now</button>
    </div>`;
  $('#bc-send').onclick = async () => {
    try {
      const r = await api.post('/admin/broadcast', {
        message: $('#bc-msg').value,
        toAlerts: $('#bc-alerts').checked,
        toRooms: $('#bc-rooms').checked,
        toBuzz: $('#bc-buzz').checked,
      });
      toast(`Broadcast sent (${r.alertCount} alerts, ${r.roomBroadcasts} rooms${r.toBuzz ? ', Buzz' : ''})`, 'ok');
      $('#bc-msg').value = '';
    } catch (e) { toast(e.message, 'err'); }
  };
}

// ============================================================================
// 12. AUDIT TRAIL & LIVE ACTIVITY
// ============================================================================
async function audit() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading audit trail…</div>';
  const [{ logs }, act, { actions: modActs }] = await Promise.all([api.get('/admin/audit'), api.get('/admin/activity'), api.get('/admin/mod-actions').catch(() => ({ actions: [] }))]);
  host.innerHTML = `
    <div class="card">
      <h3>Admin Audit Trail (${logs.length})</h3>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Admin</th><th>Action</th><th>Target</th><th>Details</th><th>When</th></tr></thead>
        <tbody>${logs.map((l) => `<tr>
          <td><b>@${esc(l.admin_name)}</b></td>
          <td><code>${esc(l.action)}</code></td>
          <td>${esc(l.target)}</td>
          <td class="muted">${esc(l.detail)}</td>
          <td class="muted" style="white-space:nowrap">${esc((l.created_at || '').slice(0, 16))}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="muted">No admin actions logged yet.</td></tr>'}</tbody></table></div>
    </div>
    <div class="card">
      <h3>Room moderation trail (${modActs.length})</h3>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Mod</th><th>Action</th><th>Target</th><th>Room</th><th>Reason</th><th>When</th></tr></thead>
        <tbody>${modActs.map((a) => `<tr>
          <td><b>@${esc(a.actor || '—')}</b></td><td><code>${esc(a.action)}</code></td><td>${a.target ? '@' + esc(a.target) : '—'}</td>
          <td>${esc(a.room || '')}</td><td class="muted">${esc([a.reason, a.detail].filter(Boolean).join(' · '))}</td>
          <td class="muted" style="white-space:nowrap">${esc((a.created_at || '').slice(0, 16))}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No kicks, bans or silences yet.</td></tr>'}</tbody></table></div>
    </div>
    <div class="two-col">
      <div class="card">
        <h3>Recent XP Grants</h3>
        <div class="tbl-wrap"><table><tbody>
          ${act.xp.map((x) => `<tr><td><b>@${esc(x.username)}</b></td><td style="color:var(--green);font-weight:800">${x.amount >= 0 ? '+' : ''}${x.amount} XP</td><td class="muted">${esc(x.reason)}</td></tr>`).join('') || '<tr><td class="muted">None</td></tr>'}
        </tbody></table></div>
      </div>
      <div class="card">
        <h3>Recent Virtual Gifts</h3>
        <div class="tbl-wrap"><table><tbody>
          ${act.gifts.map((g) => `<tr><td><span style="display:inline-flex;align-items:center;gap:6px">${giftIconHtml(g.icon, 22)}<b>${esc(g.name)}</b></span></td><td>@${esc(g.sender || '?')} → @${esc(g.recipient || '?')}</td><td class="muted">💳 ${g.price}</td></tr>`).join('') || '<tr><td class="muted">None</td></tr>'}
        </tbody></table></div>
      </div>
    </div>`;
}

// ============================================================================
// 13. PLATFORM SETTINGS
// ============================================================================
async function settings() {
  const host = $('#adm-content');
  if (!has('settings.edit')) { host.innerHTML = '<div class="muted">Admin only.</div>'; return; }
  const { settings: s } = await api.get('/admin/settings');
  const fields = [
    ['platform_name', 'Platform Name', 'text'],
    ['welcome_message', 'Welcome Tagline', 'text'],
    ['registration_open', 'Open Registration (1 = yes, 0 = closed)', 'text'],
    ['automod_enabled', 'AutoMod Protection (1 = on, 0 = off)', 'text'],
    ['xp_per_message', 'XP per Message', 'number'],
    ['daily_reward_xp', 'Daily Login XP', 'number'],
    ['lowcard_default_bet', 'Default Room Game Bet (coins)', 'number'],
    ['lowcard_commission_pct', 'House Commission %', 'number'],
    ['p2p_daily_limit', 'Daily Transfer Limit per User (0 = off)', 'number'],
    ['level_to_create_room', 'Min Level to Create Room', 'number'],
    ['level_to_private_room', 'Min Level for Private Room', 'number'],
  ];
  host.innerHTML = `<div class="card" style="max-width:620px">
    <h3>Platform Configuration</h3>
    <div class="two-col">
      ${fields.map(([k, l, t]) => `<div class="field"><label>${l}</label><input data-k="${k}" type="${t}" value="${esc(s[k] ?? '')}"/></div>`).join('')}
    </div>
    <button class="btn-grad" id="st-save" style="width:100%;margin-top:6px">Save Platform Settings</button>
  </div>`;
  $('#st-save').onclick = async () => {
    const payload = {};
    $$('[data-k]', host).forEach((i) => (payload[i.dataset.k] = i.value));
    try { await api.patch('/admin/settings', payload); toast('Settings saved!', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };

  // ---- Email (SMTP) & sign-up security -----------------------------------
  const wrap = document.createElement('div');
  host.appendChild(wrap);
  const render = async () => {
    const { settings: m, ready } = await api.get('/admin/email-settings');
    const chk = (k, label, hint) => `<label class="em-toggle"><input type="checkbox" data-em="${k}" ${m[k] === '1' ? 'checked' : ''}/><span class="em-sw"></span><span><b>${label}</b><small>${hint}</small></span></label>`;
    wrap.innerHTML = `<div class="card" style="max-width:620px;margin-top:14px">
      <h3>✉️ Email (SMTP) &amp; sign-up security <span class="em-pill ${ready ? 'ok' : 'off'}">${ready ? 'Email ready' : 'Not configured'}</span></h3>
      <p class="muted">New members verify their email with a 6-digit code, and members can reset a forgotten password by email. Works with any SMTP provider (Gmail app password, Brevo, Mailgun, SES, your own server).</p>
      ${chk('smtp_enabled', 'Enable email sending', 'Turn on once the details below are filled in')}
      ${chk('require_email_verification', 'Require email verification (OTP) at sign-up', 'Only enforced while email sending is enabled')}
      ${chk('require_phone', 'Require phone number at sign-up', 'Collected and stored, not SMS-verified')}
      <div class="two-col" style="margin-top:10px">
        <div class="field"><label>SMTP host</label><input data-em="smtp_host" placeholder="smtp.example.com" value="${esc(m.smtp_host)}"/></div>
        <div class="field"><label>Port</label><input data-em="smtp_port" type="number" value="${esc(m.smtp_port)}"/></div>
        <div class="field"><label>Security</label><select data-em="smtp_secure">
          <option value="starttls" ${m.smtp_secure === 'starttls' ? 'selected' : ''}>STARTTLS (port 587)</option>
          <option value="ssl" ${m.smtp_secure === 'ssl' ? 'selected' : ''}>SSL / TLS (port 465)</option>
          <option value="none" ${m.smtp_secure === 'none' ? 'selected' : ''}>None (testing only)</option></select></div>
        <div class="field"><label>Username</label><input data-em="smtp_user" autocomplete="off" value="${esc(m.smtp_user)}"/></div>
        <div class="field"><label>Password ${m.smtp_pass_set === '1' ? '<span class="em-pill ok">saved</span>' : ''}</label><input data-em="smtp_pass" type="password" autocomplete="new-password" placeholder="${m.smtp_pass_set === '1' ? 'Leave blank to keep the saved password' : 'SMTP password / app password'}"/></div>
        <div class="field"><label>From name</label><input data-em="smtp_from_name" value="${esc(m.smtp_from_name)}"/></div>
        <div class="field"><label>From email</label><input data-em="smtp_from_email" type="email" placeholder="no-reply@yourdomain.com" value="${esc(m.smtp_from_email)}"/></div>
        <div class="field"><label>Code lifetime (minutes)</label><input data-em="otp_ttl_minutes" type="number" min="3" max="60" value="${esc(m.otp_ttl_minutes)}"/></div>
        <div class="field"><label>Minimum sign-up age</label><input data-em="min_signup_age" type="number" min="0" max="21" value="${esc(m.min_signup_age)}"/></div>
      </div>
      <p class="muted" style="font-size:12px;margin-top:6px">🔒 The password is stored encrypted and is never shown again.</p>
      <button class="btn-grad" id="em-save" style="width:100%;margin-top:6px">Save email settings</button>
      <div class="em-test"><input id="em-to" type="email" placeholder="Send a test email to…"/><button class="btn-sm" id="em-send">Send test</button></div>
    </div>`;
    $('#em-save', wrap).onclick = async () => {
      const body = {};
      $$('[data-em]', wrap).forEach((i) => { body[i.dataset.em] = i.type === 'checkbox' ? (i.checked ? '1' : '0') : i.value; });
      if (!body.smtp_pass) delete body.smtp_pass;
      try { await api.put('/admin/email-settings', body); toast('Email settings saved', 'ok'); await render(); }
      catch (e) { toast(e.message, 'err'); }
    };
    $('#em-send', wrap).onclick = async () => {
      const btn = $('#em-send', wrap); btn.disabled = true; btn.textContent = 'Sending…';
      try { await api.post('/admin/email-test', { to: $('#em-to', wrap).value.trim() }); toast('Test email sent — check the inbox', 'ok'); }
      catch (e) { toast(e.message, 'err'); }
      btn.disabled = false; btn.textContent = 'Send test';
    };
  };
  await render();
}

// ============================================================================
// BADGES & COLOURS
// ============================================================================
const BADGE_ROWS = [
  ['founder', 'Founder / Owner', '#d4af37'], ['super_admin', 'Super Admin', '#dc2626'], ['platform_admin', 'Administrator', '#ea580c'],
  ['admin', 'Administrator (no panel)', '#ea580c'], ['staff', 'Staff', '#0f766e'], ['moderator', 'Global Moderator', '#9333ea'],
  ['country_admin', 'Country Administrator', '#db2777'], ['country_mod', 'Country Moderator', '#0891b2'], ['support', 'Customer Support', '#64748b'],
  ['merchant_manager', 'Merchant Manager', '#92400e'], ['merchant', 'Merchant', '#16a34a'], ['room_owner', 'Room Owner', '#2563eb'],
  ['room_mod', 'Room Moderator', '#0d9488'], ['game_master', 'Game Master', '#6366f1'], ['ambassador', 'Ambassador', '#e11d48'],
  ['vip_plus', 'VIP Plus', '#ca8a04'], ['vip', 'VIP', '#7c3aed'], ['verified', 'Verified User', '#008bcb'],
  ['user', 'Member', '#1269b0'], ['new_user', 'New User', '#9ca3af'], ['bot', 'Bot', '#475569'],
];

async function badges() {
  const host = $('#adm-content');
  if (!has('settings.edit')) { host.innerHTML = '<div class="muted">Admin only.</div>'; return; }
  const { styles } = await api.get('/role-styles');
  host.innerHTML = `<div class="card" style="max-width:860px">
    <h3>Role badges &amp; name colours</h3>
    <p class="muted">Chatrooms show the badge next to each name instead of a profile picture. Use a square PNG, WebP or GIF under 300 KB. Changes reach open apps straight away.</p>
    <div style="overflow-x:auto"><table style="width:100%">
      <thead><tr><th style="text-align:left">Role</th><th>Preview</th><th>Name colour</th><th>Badge picture</th></tr></thead>
      <tbody>${BADGE_ROWS.map(([tier, label, fallback]) => {
        const s = styles[tier] || {};
        const color = s.color || fallback;
        return `<tr data-tier="${tier}">
          <td style="padding:8px 6px">${label}</td>
          <td style="padding:8px 6px;white-space:nowrap;text-align:center">
            ${s.badge ? `<img src="${esc(s.badge)}" alt="" style="width:26px;height:26px;object-fit:contain;vertical-align:middle"/>` : `<span style="display:inline-block;width:18px;height:18px;border-radius:5px;background:${color};vertical-align:middle"></span>`}
            <b style="color:${color};margin-left:6px">username</b></td>
          <td style="padding:8px 6px;white-space:nowrap;text-align:center">
            <input type="color" data-color value="${color}" style="width:52px;height:34px;padding:2px;vertical-align:middle"/>
            ${s.color ? '<button class="btn-sm" data-reset-color>Default</button>' : ''}</td>
          <td style="padding:8px 6px">
            <input type="file" data-file accept="image/png,image/webp,image/gif,image/jpeg" style="max-width:210px"/>
            ${s.badge ? '<button class="btn-danger btn-sm" data-remove>Remove</button>' : ''}</td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>
  </div>`;

  $$('tr[data-tier]', host).forEach((row) => {
    const save = async (change) => {
      try { await api.put(`/admin/role-styles/${row.dataset.tier}`, change); toast('Saved', 'ok'); await badges(); }
      catch (e) { toast(e.message, 'err'); }
    };
    $('[data-color]', row).onchange = (e) => save({ color: e.target.value });
    const reset = $('[data-reset-color]', row);
    if (reset) reset.onclick = () => save({ color: '' });
    const remove = $('[data-remove]', row);
    if (remove) remove.onclick = () => save({ removeImage: true });
    $('[data-file]', row).onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 300 * 1024) { toast('Badge picture must be under 300 KB', 'err'); return; }
      const reader = new FileReader();
      reader.onload = () => save({ image: String(reader.result || '') });
      reader.readAsDataURL(file);
    };
  });
}

// ============================================================================
// ROLE ACCESS (Super Admin only)
// ============================================================================
async function roles() {
  const host = $('#adm-content');
  if (ME.role !== 'super_admin') { host.innerHTML = '<div class="muted">Super Admin only.</div>'; return; }
  const { roles: list, permissions, matrix } = await api.get('/admin/role-permissions');
  let group = '';
  const rows = permissions.map((p) => {
    const head = p.group !== group ? `<tr><th colspan="${list.length + 1}" style="text-align:left;padding-top:16px">${esc((group = p.group))}</th></tr>` : '';
    return `${head}<tr><td>${esc(p.label)}</td>${list.map((r) =>
      `<td style="text-align:center"><input type="checkbox" data-role="${r}" data-perm="${p.key}" aria-label="${esc(roleLabel(r))}: ${esc(p.label)}" ${matrix[r].includes(p.key) ? 'checked' : ''} ${p.key === 'panel.view' && r !== 'platform_admin' ? 'disabled title="Only Platform Admin and Super Admin can open the panel"' : ''}/></td>`).join('')}</tr>`;
  }).join('');
  host.innerHTML = `<div class="card">
    <h3>Role Access</h3>
    <div class="muted" style="margin-bottom:10px">Super Admin always has every permission. Only Platform Admin and Super Admin can open this panel; Admin, Staff and Moderators keep their chat powers. Others can only manage accounts ranked below their own.</div>
    <div style="overflow-x:auto"><table class="adm-table" style="width:100%">
      <thead><tr><th style="text-align:left">Permission</th>${list.map((r) => `<th>${esc(roleLabel(r))}</th>`).join('')}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <button class="btn-grad" id="rp-save" style="width:100%;margin-top:12px">Save Role Access</button>
  </div>`;
  $('#rp-save').onclick = async () => {
    const next = Object.fromEntries(list.map((r) => [r, []]));
    $$('[data-perm]', host).forEach((c) => { if (c.checked) next[c.dataset.role].push(c.dataset.perm); });
    try { await api.put('/admin/role-permissions', { matrix: next }); toast('Role access saved', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };
}

// ============================================================================
// 14. SYSTEM HEALTH & DIAGNOSTICS
// ============================================================================
async function system() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Reading system metrics…</div>';
  const sys = await api.get('/admin/system');
  const hrs = Math.floor(sys.uptimeSec / 3600);
  const mins = Math.floor((sys.uptimeSec % 3600) / 60);
  const st = (n, l, c = '') => `<div class="stat ${c}"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  host.innerHTML = `
    <div class="stat-grid">
      ${st(`${hrs}h ${mins}m`, 'Server Uptime', 'org')}
      ${st(`${sys.rssMb} MB`, `RAM RSS (Heap ${sys.heapUsedMb}/${sys.heapTotalMb} MB)`)}
      ${st(`${sys.dbSizeMb} MB`, 'SQLite Database Size', 'pink')}
      ${st(`${sys.sockets}`, `WebSockets (${sys.onlineUsers} users)`)}
      ${st(`${sys.activeGames}`, 'Running Games')}
      ${st(esc(sys.nodeVersion), `Node.js (${esc(sys.platform)})`)}
    </div>
    <div class="card">
      <h3>Database Table Counts</h3>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Table</th><th>Rows</th><th>Status</th></tr></thead>
        <tbody>
          ${Object.entries(sys.counts || {}).map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td><b>${Number(v).toLocaleString()}</b></td><td><span class="pill ok">Healthy</span></td></tr>`).join('')}
        </tbody></table></div>
    </div>`;
}

// ============================================================================
// 15. BOT ARMY MANAGER (5,000 AUTONOMOUS 24/7 NEPALI & ENGLISH BOTS)
// ============================================================================
const botFilterState = { q: '', roomId: '', status: 'all', lang: 'all', page: 1 };

async function bots() {
  const host = $('#adm-content');
  if (!$('#bt-q', host)) host.innerHTML = '<div class="muted">Loading 24/7 Bot Army…</div>';
  const qs = new URLSearchParams({
    q: botFilterState.q,
    roomId: botFilterState.roomId,
    status: botFilterState.status,
    lang: botFilterState.lang,
    page: String(botFilterState.page),
    limit: '40',
  });
  const data = await api.get(`/admin/bots?${qs.toString()}`);
  const { summary, rooms: roomList, bots: rows, giftsCatalog = [], pagination } = data;
  const cfg = summary.config || {};
  const botBadge = $('#nav-bot-cnt');
  if (botBadge) botBadge.textContent = fmtCompact(summary.liveOnline);

  const st = (n, l, c = '') => `<div class="stat ${c}"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  const roomOpts = (sel = '', includeAll = true) =>
    (includeAll ? `<option value="">All Public Rooms</option>` : '') +
    roomList.map((r) => `<option value="${r.id}" ${String(r.id) === String(sel) ? 'selected' : ''}>${esc(r.icon || '💬')} ${esc(r.name)} (${r.active_bots.toLocaleString()})</option>`).join('');
  const giftOpts = `<option value="">Random Gift</option>` +
    giftsCatalog.map((g) => `<option value="${esc(g.code)}">${isGiftImg(g.icon) ? '🖼️' : esc(g.icon || '🎁')} ${esc(g.name)} (${g.price})</option>`).join('');

  const manage = has('bots.manage');
  const silentLeft = Math.max(0, Math.ceil(((cfg.silentUntil || 0) - Date.now()) / 60000));
  const silent = cfg.silent || silentLeft > 0;
  const sw = (key, on, title, sub) => `<label style="display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--surface);cursor:pointer">
    <input type="checkbox" data-bq="${key}" ${on ? 'checked' : ''} style="width:18px;height:18px;margin-top:2px;flex:none"/>
    <span><b>${title}</b><div class="muted" style="font-size:11.5px">${sub}</div></span></label>`;
  const opt = (v, t, cur) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${t}</option>`;
  const speed = [4000, 7000, 10000, 18000, 30000].reduce((a, v) => (Math.abs(v - cfg.intervalMs) < Math.abs(a - cfg.intervalMs) ? v : a));

  const labOpen = !!$('#bt-lab')?.open;
  host.innerHTML = `
    <div class="stat-grid">
      ${st(summary.liveOnline.toLocaleString(), 'Bots Online Now', summary.liveOnline ? 'ok' : 'org')}
      ${st(summary.total.toLocaleString(), 'Total Bots')}
      ${st(silent ? 'Silent' : 'Talking', silentLeft && !cfg.silent ? `${silentLeft} min left` : 'Bot Chat', silent ? 'org' : 'ok')}
      ${st(summary.totalMessagesSent.toLocaleString(), 'Messages Sent', 'org')}
      ${st((summary.runtimeGiftsSent || 0).toLocaleString(), 'Gifts Sent (Session)', 'pink')}
    </div>

    ${manage ? `
    <div class="card">
      <h3>Bots Online</h3>
      <div class="muted" style="margin-bottom:10px">Kati jana bot online rakhne? Number halnu wa slider tannu, ani Apply thichnu.</div>
      <div class="flex" style="align-items:center;gap:12px;flex-wrap:wrap">
        <input id="bq-range" type="range" min="0" max="${summary.total}" step="10" value="${summary.liveOnline}" style="flex:1;min-width:200px"/>
        <input id="bq-num" type="number" min="0" max="${summary.total}" value="${summary.liveOnline}" style="width:110px"/>
        <button class="btn-grad btn-sm" id="bq-apply">Apply</button>
      </div>
      <div class="flex" style="margin-top:10px;flex-wrap:wrap">
        ${[0, 100, 500, 1000, 2500].filter((n) => n < summary.total).map((n) => `<button class="btn-ghost btn-sm" data-bq-n="${n}">${n ? n.toLocaleString() : 'All offline'}</button>`).join('')}
        <button class="btn-ghost btn-sm" data-bq-n="${summary.total}">All online</button>
      </div>
    </div>

    <div class="card">
      <h3>Silence Bots</h3>
      <div class="muted" style="margin-bottom:10px">Silent bhayeko bot online nai dekhinchha, tara bolne ra gift pathaune kaam gardaina.</div>
      <div class="flex" style="flex-wrap:wrap">
        ${silent
          ? '<button class="btn-grad btn-sm" data-bq-silent="off">🔊 Let bots talk again</button>'
          : '<button class="btn-orange btn-sm" data-bq-silent="on">🔇 Silence all bots</button>'}
        ${[10, 30, 60, 180].map((m) => `<button class="btn-ghost btn-sm" data-bq-silent="${m}">Silence ${m < 60 ? `${m} min` : `${m / 60} hr`}</button>`).join('')}
      </div>
    </div>

    <div class="card">
      <h3>What Bots Do</h3>
      <div class="muted" style="margin-bottom:10px">Switches apply immediately.</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">
        ${sw('enabled', cfg.enabled, 'Bot engine', 'Off = every bot goes offline')}
        ${sw('welcomeEnabled', cfg.welcomeEnabled, 'Welcome users', 'Greet people who enter a room')}
        ${sw('replyEnabled', cfg.replyEnabled, 'Reply to users', 'Answer real chat messages')}
        ${sw('gamesEnabled', cfg.gamesEnabled, 'Play games', 'Join and bet in room games')}
        ${sw('giftsEnabled', cfg.giftsEnabled, 'Send gifts', 'Occasional virtual gifts')}
        ${sw('roamingEnabled', cfg.roamingEnabled, 'Move between rooms', 'A few bots change room every 2 minutes')}
      </div>
      <div class="two-col" style="margin-top:12px">
        <div class="field" style="margin:0"><label>Chat speed</label><select data-bq-sel="intervalMs">
          ${opt(4000, 'Fast (every 4s)', speed)}${opt(7000, 'Lively (every 7s)', speed)}${opt(10000, 'Normal (every 10s)', speed)}${opt(18000, 'Relaxed (every 18s)', speed)}${opt(30000, 'Calm (every 30s)', speed)}
        </select></div>
        <div class="field" style="margin:0"><label>Language</label><select data-bq-sel="languageMode">
          ${opt('mixed', 'Nepali + English', cfg.languageMode)}${opt('nepali', 'Nepali only', cfg.languageMode)}${opt('english', 'English only', cfg.languageMode)}
        </select></div>
      </div>
    </div>` : ''}

    <div class="card">
      <h3>Room Controls</h3>
      <div class="muted" style="margin-bottom:10px">Room ma kati jana bot rakhne tesko number halera Set thichnu. Set gareko room "Fixed" hunchha, bot afai aaune jaane gardaina.</div>
      <div class="tbl-wrap"><table style="white-space:nowrap">
        <thead><tr><th>Room</th><th>Bots now</th>${manage ? '<th>Set bots</th><th>Chat</th><th>Games</th><th>Fixed</th>' : ''}<th></th></tr></thead>
        <tbody>${roomList.map((r) => `<tr>
          <td><b>${esc(r.icon || '💬')} ${esc(r.name)}</b></td>
          <td><span class="pill ok">${r.active_bots.toLocaleString()}</span></td>
          ${manage ? `
            <td><div class="flex" style="flex-wrap:nowrap"><input type="number" min="0" max="2000" value="${r.active_bots}" data-rc="${r.id}" style="width:80px"/><button class="btn-grad btn-sm" data-rc-set="${r.id}">Set</button></div></td>
            <td><button class="${r.rule.silent ? 'btn-orange' : 'btn-ghost'} btn-sm" data-rr="silent" data-rid="${r.id}" data-on="${r.rule.silent ? 1 : 0}">${r.rule.silent ? '🔇 Silent' : '🔊 Talking'}</button></td>
            <td><button class="${r.rule.noGames ? 'btn-orange' : 'btn-ghost'} btn-sm" data-rr="noGames" data-rid="${r.id}" data-on="${r.rule.noGames ? 1 : 0}">${r.rule.noGames ? 'Off' : 'On'}</button></td>
            <td><button class="${r.rule.hold ? 'btn-orange' : 'btn-ghost'} btn-sm" data-rr="hold" data-rid="${r.id}" data-on="${r.rule.hold ? 1 : 0}">${r.rule.hold ? '📌 Fixed' : 'Auto'}</button></td>` : ''}
          <td><div class="flex" style="flex-wrap:nowrap">
            <button class="btn-ghost btn-sm" data-bt-filter-room="${r.id}">Bot list</button>
            ${manage ? `<button class="btn-ghost btn-sm" data-bt-wave="${r.id}">Start chat</button>` : ''}
          </div></td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>

    ${has('bots.manage') ? `
    <details class="card" id="bt-lab">
      <summary style="cursor:pointer;font-weight:900">Advanced: testing lab, bulk actions &amp; scripts</summary>
      <h3 style="margin-top:14px">Live Bot Testing Lab</h3>
      <div class="muted" style="margin-bottom:14px">Enter or remove bots from any room, trigger natural multi-turn Nepali/English conversations, send custom text, run stress-test text floods, play room games, or send virtual gifts live.</div>

      <div class="two-col" style="margin-bottom:14px">
        <!-- 1. Room Entry & Removal -->
        <div style="padding:14px;border-radius:14px;border:1px solid var(--border);background:var(--surface)">
          <div style="font-weight:900;margin-bottom:10px">Enter / Remove Bots from Room</div>
          <div class="two-col" style="margin-bottom:8px">
            <div class="field" style="margin:0"><label>Target Room</label><select id="lab-rm-room">${roomOpts('', false)}</select></div>
            <div class="field" style="margin:0"><label>Number of Bots</label><input id="lab-rm-cnt" type="number" min="1" max="2000" value="25"/></div>
          </div>
          <div class="flex" style="margin-top:10px">
            <button class="btn-grad btn-sm" id="lab-enter-go">Enter Room</button>
            <button class="btn-orange btn-sm" id="lab-remove-go">Remove from Room</button>
            <button class="btn-danger btn-sm" id="lab-empty-go">Empty All Bots</button>
          </div>
        </div>

        <!-- 2. Send Custom Text & Multi-Turn Convo -->
        <div style="padding:14px;border-radius:14px;border:1px solid var(--border);background:var(--surface)">
          <div style="font-weight:900;margin-bottom:10px">Send Bot Text &amp; Start Human Convo</div>
          <div class="two-col" style="margin-bottom:8px">
            <div class="field" style="margin:0"><label>Target Room</label><select id="lab-txt-room">${roomOpts('', false)}</select></div>
            <div class="field" style="margin:0"><label>Message Text (with live typing)</label><input id="lab-txt-val" placeholder="Namaste sabai lai! K xa halkhabar? 😊"/></div>
          </div>
          <div class="flex" style="margin-top:10px">
            <button class="btn-grad btn-sm" id="lab-txt-go">Send as Bot</button>
            <button class="btn-ghost btn-sm" id="lab-convo-ne">Nepali Convo</button>
            <button class="btn-ghost btn-sm" id="lab-convo-en">English Convo</button>
          </div>
        </div>

        <!-- 3. Flood / Stress Tester -->
        <div style="padding:14px;border-radius:14px;border:1px solid var(--border);background:var(--surface)">
          <div style="font-weight:900;margin-bottom:10px">Text Flood / Load Stress Tester</div>
          <div class="two-col" style="margin-bottom:8px">
            <div class="field" style="margin:0"><label>Target Room</label><select id="lab-fl-room">${roomOpts('', false)}</select></div>
            <div class="field" style="margin:0"><label>Message Count (1–200)</label><input id="lab-fl-cnt" type="number" min="1" max="200" value="30"/></div>
            <div class="field" style="margin:0"><label>Interval (ms)</label>
              <select id="lab-fl-ms">
                <option value="60">Extreme (60ms)</option>
                <option value="150" selected>Fast (150ms)</option>
                <option value="350">Medium (350ms)</option>
                <option value="800">Slow (800ms)</option>
              </select>
            </div>
            <div class="field" style="margin:0"><label>Custom Flood Text (optional, {n})</label><input id="lab-fl-txt" placeholder="Leave blank for mixed test lines"/></div>
          </div>
          <div class="flex" style="margin-top:10px">
            <button class="btn-orange btn-sm" id="lab-fl-go">Start Text Flood</button>
            <button class="btn-danger btn-sm" id="lab-fl-stop">Stop All Floods${(summary.activeFloodRooms || []).length ? ` (${summary.activeFloodRooms.length})` : ''}</button>
          </div>
        </div>

        <!-- 4. Force Bot Gameplay & Gift Rain -->
        <div style="padding:14px;border-radius:14px;border:1px solid var(--border);background:var(--surface)">
          <div style="font-weight:900;margin-bottom:10px">Force Bots to Play Games</div>
          <div class="two-col" style="margin-bottom:8px">
            <div class="field" style="margin:0"><label>Room</label><select id="lab-gm-room">${roomOpts('', false)}</select></div>
            <div class="field" style="margin:0"><label>Game</label>
              <select id="lab-gm-type">
                <option value="lowcard">LowCard</option>
                <option value="dice">Dice</option>
                <option value="cricket">Cricket</option>
                <option value="teenpatti">Teen Patti</option>
                <option value="royalebattle">Game Arena (Bets)</option>
              </select>
            </div>
            <div class="field" style="margin:0"><label>Bots Joining (1–12)</label><input id="lab-gm-cnt" type="number" min="1" max="12" value="4"/></div>
            <div class="field" style="margin:0"><label>Bet Amount (coins)</label><input id="lab-gm-bet" type="number" min="10" max="500000" value="100"/></div>
          </div>
          <button class="btn-grad btn-sm" id="lab-gm-go" style="width:100%">Start / Join Game with Bots</button>
        </div>
      </div>

      <!-- 5. Gift Rain Tester -->
      <div style="padding:14px;border-radius:14px;border:1px solid var(--border);background:var(--surface)">
        <div style="font-weight:900;margin-bottom:10px">Bot Gift Sender &amp; Gift Rain Tester</div>
        <div class="flex" style="align-items:flex-end">
          <div class="field" style="min-width:160px;flex:1;margin:0"><label>Room</label><select id="lab-gf-room">${roomOpts('', false)}</select></div>
          <div class="field" style="min-width:160px;flex:1;margin:0"><label>Virtual Gift</label><select id="lab-gf-code">${giftOpts}</select></div>
          <div class="field" style="width:100px;margin:0"><label>Count</label><input id="lab-gf-cnt" type="number" min="1" max="25" value="3"/></div>
          <div class="field" style="min-width:140px;flex:1;margin:0"><label>Target @user (blank = room)</label><input id="lab-gf-user" placeholder="optional username"/></div>
          <div class="field" style="min-width:160px;flex:1;margin:0"><label>Gift Note</label><input id="lab-gf-msg" placeholder="Enjoy! 😊"/></div>
          <button class="btn-grad btn-sm" id="lab-gf-go">Send Gifts</button>
        </div>
      </div>
    </div>

    </div>

    <div>
      <div style="margin-top:14px">
        <h3>Fleet Bulk Actions &amp; Custom Scripts</h3>
        <div class="muted" style="margin-bottom:12px">Control all ${summary.total.toLocaleString()} bots in one click (${(summary.unassigned || 0).toLocaleString()} currently outside rooms).</div>
        <div class="flex" style="margin-bottom:10px">
          <button class="btn-grad btn-sm" id="bt-act-all">▶ Activate All</button>
          <button class="btn-orange btn-sm" id="bt-pause-all">Pause All</button>
          <button class="btn-ghost btn-sm" id="bt-rebal">Rebalance All Rooms</button>
          <button class="btn-ghost btn-sm" id="bt-wave-all">Start Convos All Rooms</button>
        </div>
        <div class="flex" style="margin-bottom:12px">
          <button class="btn-ghost btn-sm" id="bt-new-one">+ Create Custom Bot</button>
          <button class="btn-ghost btn-sm" id="bt-spawn-500">+ Spawn 500 Bots</button>
          <button class="btn-danger btn-sm" id="bt-del-paused">Delete Paused</button>
        </div>
        <div style="border-top:1px solid var(--border);padding-top:10px">
          <div style="font-size:12px;font-weight:800;margin-bottom:6px">Custom Welcome &amp; Conversation Scripts (1 per line)</div>
          <div class="two-col">
            <div class="field" style="margin:0"><label>Custom Welcomes ({user}, {room})</label>
              <textarea id="bt-custom-wel" rows="3" placeholder="Namaste @{user}! Swagat xa {room} ma 🙏">${esc((cfg.customGreetings || []).join('\n'))}</textarea>
            </div>
            <div class="field" style="margin:0"><label>Custom Conversation Lines</label>
              <textarea id="bt-custom-msg" rows="3" placeholder="Chiya khanu bhayo sabai le? ☕">${esc((cfg.customMessages || []).join('\n'))}</textarea>
            </div>
          </div>
          <button class="btn-ghost btn-sm" id="bt-save-scripts" style="margin-top:8px">Save Custom Scripts</button>
        </div>
      </div>
    </details>` : ''}

    <div class="card">
      <h3>Bot Roster (${pagination.total.toLocaleString()} matching · Page ${pagination.page} of ${pagination.pages})</h3>
      <div class="toolbar">
        <input id="bt-q" placeholder="Search bot username or bio…" value="${esc(botFilterState.q)}" style="flex:1;min-width:180px"/>
        <select id="bt-f-room">${roomOpts(botFilterState.roomId)}</select>
        <select id="bt-f-status">
          <option value="all" ${botFilterState.status === 'all' ? 'selected' : ''}>All Status</option>
          <option value="active" ${botFilterState.status === 'active' ? 'selected' : ''}>Active Only</option>
          <option value="paused" ${botFilterState.status === 'paused' ? 'selected' : ''}>Paused Only</option>
        </select>
        <select id="bt-f-lang">
          <option value="all" ${botFilterState.lang === 'all' ? 'selected' : ''}>All Languages</option>
          <option value="both" ${botFilterState.lang === 'both' ? 'selected' : ''}>Nepali + English</option>
          <option value="ne" ${botFilterState.lang === 'ne' ? 'selected' : ''}>Nepali</option>
          <option value="en" ${botFilterState.lang === 'en' ? 'selected' : ''}>English</option>
        </select>
        <button class="btn-grad btn-sm" id="bt-search-go">Filter</button>
      </div>

      <div class="tbl-wrap"><table>
        <thead><tr><th>Bot Username</th><th>Room</th><th>Lang</th><th>Personality</th><th>Level</th><th>Msgs</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${rows.map((b) => `<tr>
          <td><b>@${esc(b.username)}</b><div class="muted" style="font-size:11px">${esc(b.bio || '')}</div></td>
          <td>${b.room_id ? `${esc(b.room_icon || '💬')} ${esc(b.room_name || 'Room')}` : '<span class="muted">Outside room</span>'}</td>
          <td><span class="pill user">${b.lang === 'ne' ? '🇳🇵 NE' : b.lang === 'en' ? '🇬🇧 EN' : '🇳🇵🇬🇧 Both'}</span></td>
          <td class="muted">${esc(b.personality || 'friendly')}</td>
          <td>Lv.${b.level || 1}</td>
          <td><b>${Number(b.messages_sent || 0).toLocaleString()}</b></td>
          <td>${b.is_active && b.room_id ? '<span class="pill ok">Active</span>' : '<span class="pill ban">Paused/Out</span>'}</td>
          <td class="flex">
            ${has('bots.manage') ? `
              <button class="btn-grad btn-sm" data-bt-say="${b.id}" data-bname="${esc(b.username)}" data-broom="${b.room_id || ''}">Say</button>
              <button class="btn-ghost btn-sm" data-bt-toggle="${b.id}" data-active="${b.is_active ? 1 : 0}">${b.is_active ? 'Pause' : '▶ Resume'}</button>
              <button class="${b.is_silent ? 'btn-orange' : 'btn-ghost'} btn-sm" data-bt-mute="${b.id}" data-on="${b.is_silent ? 1 : 0}">${b.is_silent ? '🔇 Silent' : 'Silence'}</button>
              <button class="btn-ghost btn-sm" data-bt-edit="${b.id}">Edit</button>
              <button class="btn-danger btn-sm" data-bt-del="${b.id}" data-bname="${esc(b.username)}">${icon('close', 15)}</button>
            ` : '<span class="muted">View only</span>'}
          </td>
        </tr>`).join('') || '<tr><td colspan="8" class="muted">No bots match this filter.</td></tr>'}</tbody>
      </table></div>

      <div class="flex" style="justify-content:space-between;margin-top:12px">
        <span class="muted">Showing ${rows.length} of ${pagination.total.toLocaleString()} bots</span>
        <div class="flex">
          <button class="btn-ghost btn-sm" id="bt-prev" ${pagination.page <= 1 ? 'disabled' : ''}>← Prev</button>
          <span class="muted" style="padding:0 6px">Page ${pagination.page} / ${pagination.pages}</span>
          <button class="btn-ghost btn-sm" id="bt-next" ${pagination.page >= pagination.pages ? 'disabled' : ''}>Next →</button>
        </div>
      </div>
    </div>`;

  if (labOpen && $('#bt-lab')) $('#bt-lab').open = true;

  // Wire filters & pagination
  const applyFilters = () => {
    botFilterState.q = $('#bt-q').value.trim();
    botFilterState.roomId = $('#bt-f-room').value;
    botFilterState.status = $('#bt-f-status').value;
    botFilterState.lang = $('#bt-f-lang').value;
    botFilterState.page = 1;
    bots();
  };
  $('#bt-search-go').onclick = applyFilters;
  $('#bt-q').onkeydown = (e) => { if (e.key === 'Enter') applyFilters(); };
  $('#bt-f-room').onchange = applyFilters;
  $('#bt-f-status').onchange = applyFilters;
  $('#bt-f-lang').onchange = applyFilters;
  $('#bt-prev').onclick = () => { if (botFilterState.page > 1) { botFilterState.page--; bots(); } };
  $('#bt-next').onclick = () => { if (botFilterState.page < pagination.pages) { botFilterState.page++; bots(); } };

  $$('[data-bt-filter-room]', host).forEach((btn) => (btn.onclick = () => {
    botFilterState.roomId = btn.dataset.btFilterRoom;
    botFilterState.page = 1;
    bots();
  }));

  if (!has('bots.manage')) return;

  // --- Wire Testing Lab Controls ---
  $('#lab-enter-go').onclick = async () => {
    try {
      const r = await api.post('/admin/bots/room-enter', { roomId: Number($('#lab-rm-room').value), count: Number($('#lab-rm-cnt').value) });
      toast(`➕ ${r.entered} bots entered ${r.roomName}!`, 'ok'); bots();
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#lab-remove-go').onclick = async () => {
    try {
      const r = await api.post('/admin/bots/room-remove', { roomId: Number($('#lab-rm-room').value), count: Number($('#lab-rm-cnt').value) });
      toast(`➖ ${r.removed} bots removed from ${r.roomName}`, 'ok'); bots();
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#lab-empty-go').onclick = async () => {
    if (!confirm('Remove ALL bots from the selected room?')) return;
    try {
      const r = await api.post('/admin/bots/room-remove', { roomId: Number($('#lab-rm-room').value), all: true });
      toast(`Removed all ${r.removed} bots from ${r.roomName}`, 'ok'); bots();
    } catch (e) { toast(e.message, 'err'); }
  };

  $('#lab-txt-go').onclick = async () => {
    const text = $('#lab-txt-val').value.trim();
    if (!text) return toast('Enter a message first', 'err');
    try {
      const r = await api.post('/admin/bots/send-text', { roomId: Number($('#lab-txt-room').value), text, withTyping: true });
      toast(`💬 @${r.bot} is typing & sending live!`, 'ok');
      $('#lab-txt-val').value = '';
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#lab-convo-ne').onclick = async () => {
    try { await api.post('/admin/bots/convo', { roomId: Number($('#lab-txt-room').value), lang: 'nepali' }); toast('Nepali multi-turn conversation started!', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('#lab-convo-en').onclick = async () => {
    try { await api.post('/admin/bots/convo', { roomId: Number($('#lab-txt-room').value), lang: 'english' }); toast('English multi-turn conversation started!', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };

  $('#lab-fl-go').onclick = async () => {
    try {
      const r = await api.post('/admin/bots/flood', {
        roomId: Number($('#lab-fl-room').value),
        count: Number($('#lab-fl-cnt').value),
        intervalMs: Number($('#lab-fl-ms').value),
        text: $('#lab-fl-txt').value.trim(),
      });
      toast(`Flooding ${r.scheduled} messages (every ${r.intervalMs}ms)!`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#lab-fl-stop').onclick = async () => {
    try { const r = await api.post('/admin/bots/flood-stop', {}); toast(`Stopped ${r.stopped} active flood(s)`, 'ok'); bots(); }
    catch (e) { toast(e.message, 'err'); }
  };

  $('#lab-gm-go').onclick = async () => {
    try {
      const r = await api.post('/admin/bots/play-game', {
        roomId: Number($('#lab-gm-room').value),
        game: $('#lab-gm-type').value,
        count: Number($('#lab-gm-cnt').value),
        bet: Number($('#lab-gm-bet').value),
      });
      toast(`🎮 ${r.players} bots playing ${r.game || r.action}!`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  $('#lab-gf-go').onclick = async () => {
    try {
      const r = await api.post('/admin/bots/send-gift', {
        roomId: Number($('#lab-gf-room').value),
        giftCode: $('#lab-gf-code').value,
        count: Number($('#lab-gf-cnt').value),
        targetUsername: $('#lab-gf-user').value.trim(),
        message: $('#lab-gf-msg').value.trim(),
      });
      toast(`Sending ${r.scheduled} bot gifts live!`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  // --- Quick controls ---
  const act = async (fn, done) => {
    try { const r = await fn(); toast(typeof done === 'function' ? done(r) : done, 'ok'); }
    catch (e) { toast(e.message, 'err'); }
    bots();
  };
  const config = (patch, done = 'Saved') => act(() => api.patch('/admin/bots/config', patch), done);
  const setOnline = (count) => act(() => api.post('/admin/bots/online', { count }), (r) => `${r.online.toLocaleString()} bots online`);
  $('#bq-range').oninput = (e) => { $('#bq-num').value = e.target.value; };
  $('#bq-num').oninput = (e) => { $('#bq-range').value = e.target.value; };
  $('#bq-num').onkeydown = (e) => { if (e.key === 'Enter') setOnline(Number(e.target.value)); };
  $('#bq-apply').onclick = () => setOnline(Number($('#bq-num').value));
  $$('[data-bq-n]', host).forEach((b) => (b.onclick = () => setOnline(Number(b.dataset.bqN))));
  $$('[data-bq-silent]', host).forEach((b) => (b.onclick = () => {
    const v = b.dataset.bqSilent;
    if (v === 'on') config({ silent: true }, 'All bots are silent');
    else if (v === 'off') config({ silent: false }, 'Bots can talk again');
    else config({ silentForMinutes: Number(v) }, `Bots silent for ${v} minutes`);
  }));
  $$('[data-bq]', host).forEach((b) => (b.onchange = () => config({ [b.dataset.bq]: b.checked })));
  $$('[data-bq-sel]', host).forEach((b) => (b.onchange = () => {
    const key = b.dataset.bqSel;
    config({ [key]: key === 'intervalMs' ? Number(b.value) : b.value });
  }));
  const roomSet = (body, done) => act(() => api.post('/admin/bots/room-set', body), done);
  $$('[data-rc-set]', host).forEach((b) => (b.onclick = () => {
    const rid = b.dataset.rcSet;
    roomSet({ roomId: Number(rid), count: Number($(`[data-rc="${rid}"]`, host).value) }, (r) => `${r.roomName}: ${r.count} bots`);
  }));
  $$('[data-rr]', host).forEach((b) => (b.onclick = () => roomSet({ roomId: Number(b.dataset.rid), [b.dataset.rr]: b.dataset.on !== '1' }, 'Room updated')));
  $$('[data-bt-mute]', host).forEach((b) => (b.onclick = () => act(() => api.patch(`/admin/bots/${b.dataset.btMute}`, { isSilent: b.dataset.on !== '1' }), 'Bot updated')));

  // --- Bulk Actions ---
  $('#bt-save-scripts').onclick = async () => {
    const customGreetings = $('#bt-custom-wel').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const customMessages = $('#bt-custom-msg').value.split('\n').map((s) => s.trim()).filter(Boolean);
    try {
      await api.patch('/admin/bots/config', { customGreetings, customMessages });
      toast(`Saved ${customGreetings.length} welcomes & ${customMessages.length} chat lines!`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  $('#bt-act-all').onclick = async () => {
    try { const r = await api.post('/admin/bots/bulk', { action: 'activate_all' }); toast(`Activated ${r.affected.toLocaleString()} bots!`, 'ok'); bots(); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('#bt-pause-all').onclick = async () => {
    if (!confirm('Pause all community bots?')) return;
    try { const r = await api.post('/admin/bots/bulk', { action: 'pause_all' }); toast(`Paused ${r.affected.toLocaleString()} bots`, 'ok'); bots(); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('#bt-rebal').onclick = async () => {
    try { const r = await api.post('/admin/bots/bulk', { action: 'rebalance' }); toast(`Rebalanced ${r.moved.toLocaleString()} bots across all public rooms!`, 'ok'); bots(); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('#bt-wave-all').onclick = async () => {
    try { const r = await api.post('/admin/bots/bulk', { action: 'trigger_wave' }); toast(`Started human conversations in ${r.sent} rooms!`, 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('#bt-spawn-500').onclick = async () => {
    if (!confirm('Spawn 500 additional random Nepali & English bots across public rooms?')) return;
    try { const r = await api.post('/admin/bots/bulk', { action: 'spawn', count: 500 }); toast(`Spawned +${r.created} new bots!`, 'ok'); bots(); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('#bt-del-paused').onclick = async () => {
    if (!confirm('Permanently delete all paused bots?')) return;
    try { const r = await api.post('/admin/bots/bulk', { action: 'delete_paused' }); toast(`Deleted ${r.deleted} paused bots`, 'ok'); bots(); }
    catch (e) { toast(e.message, 'err'); }
  };

  $$('[data-bt-wave]', host).forEach((btn) => (btn.onclick = async () => {
    try { await api.post('/admin/bots/convo', { roomId: Number(btn.dataset.btWave) }); toast('Multi-turn human convo started!', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  }));

  $('#bt-new-one').onclick = () => {
    openModal('Create Custom Community Bot', `
      <div class="two-col">
        <div class="field"><label>Username (lowercase)</label><input id="nb-u" placeholder="sabin_ktm99"/></div>
        <div class="field"><label>Level</label><input id="nb-lv" type="number" min="1" max="99" value="12"/></div>
      </div>
      <div class="two-col">
        <div class="field"><label>Room</label><select id="nb-r">${roomList.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Language</label>
          <select id="nb-l"><option value="both">Nepali + English</option><option value="ne">Nepali Only</option><option value="en">English Only</option></select>
        </div>
      </div>
      <div class="field"><label>Bio</label><input id="nb-bio" value="Chiya ra guff lover from Kathmandu ☕"/></div>
      <button class="btn-grad" id="nb-go" style="width:100%">+ Create Bot</button>`, (m) => {
      $('#nb-go', m).onclick = async () => {
        try {
          await api.post('/admin/bots', {
            username: $('#nb-u', m).value.trim().toLowerCase(),
            roomId: Number($('#nb-r', m).value),
            lang: $('#nb-l', m).value,
            level: Number($('#nb-lv', m).value),
            bio: $('#nb-bio', m).value.trim(),
          });
          toast('Custom bot created & active!', 'ok'); closeModal(); bots();
        } catch (e) { toast(e.message, 'err'); }
      };
    });
  };

  $$('[data-bt-say]', host).forEach((btn) => (btn.onclick = () => {
    openModal(`Make @${btn.dataset.bname} Speak Live`, `
      <div class="field"><label>Target Room</label>
        <select id="bs-room">${roomList.map((r) => `<option value="${r.id}" ${String(r.id) === String(btn.dataset.broom) ? 'selected' : ''}>${esc(r.icon || '💬')} ${esc(r.name)}</option>`).join('')}</select>
      </div>
      <div class="field"><label>Message (Nepali or English)</label>
        <input id="bs-txt" placeholder="Namaste sabai lai! K xa halkhabar? 😊"/>
      </div>
      <button class="btn-grad" id="bs-go" style="width:100%">Send Live Message</button>`, (m) => {
      $('#bs-go', m).onclick = async () => {
        try {
          await api.post(`/admin/bots/${btn.dataset.btSay}/say`, {
            roomId: Number($('#bs-room', m).value),
            text: $('#bs-txt', m).value.trim(),
          });
          toast(`@${btn.dataset.bname} spoke live!`, 'ok'); closeModal();
        } catch (e) { toast(e.message, 'err'); }
      };
    });
  }));

  $$('[data-bt-toggle]', host).forEach((btn) => (btn.onclick = async () => {
    const next = btn.dataset.active !== '1';
    try { await api.patch(`/admin/bots/${btn.dataset.btToggle}`, { isActive: next }); toast(next ? 'Bot activated' : 'Bot paused', 'ok'); bots(); }
    catch (e) { toast(e.message, 'err'); }
  }));

  $$('[data-bt-edit]', host).forEach((btn) => (btn.onclick = () => {
    const b = rows.find((x) => String(x.id) === String(btn.dataset.btEdit));
    if (!b) return;
    openModal(`Edit Bot @${b.username}`, `
      <div class="two-col">
        <div class="field"><label>Username</label><input id="eb-u" value="${esc(b.username)}"/></div>
        <div class="field"><label>Level</label><input id="eb-lv" type="number" min="1" max="99" value="${b.level || 1}"/></div>
      </div>
      <div class="two-col">
        <div class="field"><label>Assigned Room</label>
          <select id="eb-r"><option value="">Outside room (unassigned)</option>${roomList.map((r) => `<option value="${r.id}" ${r.id === b.room_id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
        </div>
        <div class="field"><label>Language</label>
          <select id="eb-l">
            <option value="both" ${b.lang === 'both' ? 'selected' : ''}>Nepali + English</option>
            <option value="ne" ${b.lang === 'ne' ? 'selected' : ''}>Nepali</option>
            <option value="en" ${b.lang === 'en' ? 'selected' : ''}>English</option>
          </select>
        </div>
      </div>
      <div class="field"><label>Bio</label><input id="eb-bio" value="${esc(b.bio || '')}"/></div>
      <button class="btn-grad" id="eb-go" style="width:100%">Save Bot</button>`, (m) => {
      $('#eb-go', m).onclick = async () => {
        try {
          await api.patch(`/admin/bots/${b.id}`, {
            username: $('#eb-u', m).value.trim().toLowerCase(),
            level: Number($('#eb-lv', m).value),
            roomId: $('#eb-r', m).value ? Number($('#eb-r', m).value) : null,
            lang: $('#eb-l', m).value,
            bio: $('#eb-bio', m).value.trim(),
          });
          toast('Bot updated!', 'ok'); closeModal(); bots();
        } catch (e) { toast(e.message, 'err'); }
      };
    });
  }));

  $$('[data-bt-del]', host).forEach((btn) => (btn.onclick = async () => {
    if (!confirm(`Delete bot @${btn.dataset.bname}?`)) return;
    try { await api.del(`/admin/bots/${btn.dataset.btDel}`); toast('Bot deleted', 'ok'); bots(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// ============================================================================
// 16. BETA RELEASES, VERSION CONTROL & APK UPLOAD MANAGER
// ============================================================================
async function releases() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading release history…</div>';
  const r = await api.get('/admin/releases');
  const nextBeta = (() => {
    const m = String(r.version || '1.0.0-beta.1').match(/^(\d+\.\d+\.\d+)-beta\.(\d+)$/);
    return m ? `${m[1]}-beta.${Number(m[2]) + 1}` : '1.0.0-beta.2';
  })();
  const subEl = $('#adm-ver-sub');
  if (subEl) subEl.textContent = `Super Admin · v${r.version}`;
  const navPill = $('#nav-rel-ver');
  if (navPill) navPill.textContent = `v${r.version}`;

  const st = (n, l, c = '') => `<div class="stat ${c}"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  host.innerHTML = `
    <div class="stat-grid">
      ${st(`v${esc(r.version)}`, r.isBeta ? 'Current Beta Version' : 'Current Release', 'org')}
      ${st(`#${r.buildNumber}`, 'Build Number')}
      ${st(r.apkAvailable ? `${r.apkSizeMb} MB` : 'Not uploaded', 'Active Android APK', r.apkAvailable ? 'ok' : 'pink')}
      ${st(Number(r.totalDownloads || 0).toLocaleString(), 'Total APK Downloads')}
    </div>

    <div class="card">
      <div class="row-between" style="flex-wrap:wrap;gap:10px;margin-bottom:8px">
        <div>
          <h3 style="margin:0">Current Public Beta Download</h3>
          <div class="muted" style="margin-top:4px">${esc(r.notes || 'Beta Release')}</div>
          ${r.apkSha256 ? `<div class="muted" style="font-size:11px;margin-top:4px">SHA-256: <code>${esc(r.apkSha256.slice(0, 32))}…</code></div>` : ''}
        </div>
        <div class="flex">
          <a class="btn-grad btn-sm" href="/api/releases/download/latest" download style="text-decoration:none">Download Latest APK</a>
          <button class="btn-ghost btn-sm" id="rel-copy-url">Copy Download URL</button>
        </div>
      </div>
    </div>

    ${has('releases.manage') ? `
    <div class="card">
      <h3>Upload New Android Beta APK Release</h3>
      <div class="muted" style="margin-bottom:12px">Upload a freshly built <code>.apk</code> directly here (or run <code>npm run release</code> from terminal to auto-bump version, git tag, build APK, and upload to production).</div>
      <div class="two-col" style="margin-bottom:10px">
        <div class="field"><label>Version Tag</label><input id="rel-ver" value="${esc(nextBeta)}" placeholder="1.0.0-beta.2"/></div>
        <div class="field"><label>Build Number</label><input id="rel-build" type="number" min="1" value="${(r.buildNumber || 1) + 1}"/></div>
        <div class="field"><label>Release Channel</label>
          <select id="rel-chan">
            <option value="beta" selected>Beta Release</option>
            <option value="stable">Stable Release</option>
          </select>
        </div>
        <div class="field"><label>Select APK File (.apk)</label><input id="rel-file" type="file" accept=".apk,application/vnd.android.package-archive"/></div>
      </div>
      <div class="field"><label>Release Notes / Changelog</label>
        <textarea id="rel-notes" rows="2" placeholder="What changed in this beta build…"></textarea>
      </div>
      <div id="rel-prog-wrap" class="hidden" style="margin-bottom:10px">
        <div style="height:8px;background:var(--border);border-radius:99px;overflow:hidden">
          <div id="rel-prog-bar" style="width:0%;height:100%;background:linear-gradient(90deg,#00a6e8,#4cbb17);transition:width .15s"></div>
        </div>
        <div id="rel-prog-txt" class="muted" style="font-size:11.5px;margin-top:4px">Uploading…</div>
      </div>
      <button class="btn-grad" id="rel-upload-go" style="width:100%">Upload &amp; Publish Beta Release</button>
    </div>` : ''}

    <div class="card">
      <h3>Release History (${(r.history || []).length})</h3>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Version</th><th>Channel</th><th>Size</th><th>Downloads</th><th>Notes</th><th>Published</th><th>Actions</th></tr></thead>
        <tbody>${(r.history || []).map((h) => `<tr>
          <td><b>v${esc(h.version)}</b> <span class="muted">#${h.buildNumber}</span> ${h.isCurrent ? '<span class="pill ok">Active</span>' : ''}</td>
          <td><span class="pill ${h.isBeta ? 'mod' : 'ok'}">${h.isBeta ? 'BETA' : 'STABLE'}</span></td>
          <td>${h.apkSizeMb ? `${h.apkSizeMb} MB` : '—'}</td>
          <td><b>${Number(h.downloads || 0).toLocaleString()}</b></td>
          <td class="muted" style="max-width:260px">${esc(h.notes || '')}</td>
          <td class="muted">${esc((h.releasedAt || '').slice(0, 16))}</td>
          <td class="flex">
            ${h.apkAvailable ? `<a class="btn-ghost btn-sm" href="${esc(h.downloadUrl)}" download style="text-decoration:none">APK</a>` : ''}
            ${has('releases.manage') && !h.isCurrent ? `<button class="btn-grad btn-sm" data-rel-act="${h.id}">Set Active</button>` : ''}
            ${has('releases.manage') && !h.isCurrent ? `<button class="btn-danger btn-sm" data-rel-del="${h.id}" data-rver="${esc(h.version)}">${icon('close', 15)}</button>` : ''}
          </td>
        </tr>`).join('') || '<tr><td colspan="7" class="muted">No releases yet.</td></tr>'}</tbody>
      </table></div>
    </div>`;

  $('#rel-copy-url').onclick = async () => {
    const url = `${location.origin}/api/releases/download/latest`;
    try { await navigator.clipboard.writeText(url); toast(`Copied ${url}`, 'ok'); } catch {}
  };

  if (!has('releases.manage')) return;

  $('#rel-upload-go').onclick = () => {
    const file = $('#rel-file').files?.[0];
    const ver = $('#rel-ver').value.trim();
    const build = $('#rel-build').value.trim();
    const chan = $('#rel-chan').value;
    const notes = $('#rel-notes').value.trim();
    if (!ver) return toast('Enter a version tag (e.g. 1.0.0-beta.2)', 'err');
    if (!file) return toast('Choose a .apk file to upload', 'err');

    const wrap = $('#rel-prog-wrap');
    const bar = $('#rel-prog-bar');
    const txt = $('#rel-prog-txt');
    wrap.classList.remove('hidden');
    $('#rel-upload-go').disabled = true;

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/releases/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${api.token}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('x-release-version', ver);
    xhr.setRequestHeader('x-release-build', build);
    xhr.setRequestHeader('x-release-channel', chan);
    xhr.setRequestHeader('x-release-notes', encodeURIComponent(notes));

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const pct = Math.round((ev.loaded / ev.total) * 100);
        bar.style.width = `${pct}%`;
        txt.textContent = `Uploading ${file.name}… ${pct}% (${(ev.loaded / 1048576).toFixed(1)} / ${(ev.total / 1048576).toFixed(1)} MB)`;
      }
    };
    xhr.onload = () => {
      $('#rel-upload-go').disabled = false;
      try {
        const resp = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          toast(`Published Beta v${ver} live!`, 'ok');
          releases();
        } else {
          toast(resp.error || `Upload failed (${xhr.status})`, 'err');
        }
      } catch {
        toast(`Upload failed (${xhr.status})`, 'err');
      }
    };
    xhr.onerror = () => {
      $('#rel-upload-go').disabled = false;
      toast('Network error during APK upload', 'err');
    };
    xhr.send(file);
  };

  $$('[data-rel-act]', host).forEach((b) => (b.onclick = async () => {
    try { await api.patch(`/admin/releases/${b.dataset.relAct}/activate`); toast('Active release switched!', 'ok'); releases(); }
    catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-rel-del]', host).forEach((b) => (b.onclick = async () => {
    if (!confirm(`Delete release v${b.dataset.rver} and its APK file?`)) return;
    try { await api.del(`/admin/releases/${b.dataset.relDel}`); toast('Release deleted', 'ok'); releases(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// --- 17. Announcements Manager ----------------------------------------------
async function announcements() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading announcements…</div>';
  const data = await api.get('/admin/announcements');
  const list = data.announcements || [];
  const iconPresets = ['📢', '🎉', '🚀', '🎁', '⚡', '🛡️', '🔥', '🛠️', '🏆', '💬'];

  host.innerHTML = `
    <div class="stat-grid">
      <div class="stat"><div class="stat-lbl">Published Announcements</div><div class="stat-val">${list.length}</div><div class="stat-sub">Visible on Web &amp; Mobile App</div></div>
      <div class="stat"><div class="stat-lbl">Latest Announcement</div><div class="stat-val" style="font-size:15px">${list[0] ? esc(list[0].title.slice(0, 32)) : 'None yet'}</div><div class="stat-sub">${list[0] ? esc((list[0].created_at || '').slice(0, 16)) : 'Publish your first notice below'}</div></div>
    </div>

    ${has('broadcast') ? `
    <div class="card">
      <h3>Publish New Announcement</h3>
      <div class="muted" style="margin-bottom:12px">Announcements appear immediately in the <b>Announcements</b> screen on Web and Android Mobile App, and can optionally send a real-time push notification to all users.</div>
      <div class="two-col" style="margin-bottom:10px">
        <div class="field" style="margin:0">
          <label>Title</label>
          <input id="ann-title" maxlength="140" placeholder="e.g. Welcome to mivoo v2 &amp; Weekend Coin Event!"/>
        </div>
        <div class="field" style="margin:0">
          <label>Icon (Emoji)</label>
          <div class="flex" style="gap:6px;flex-wrap:wrap;align-items:center">
            <input id="ann-icon" value="📢" maxlength="12" style="width:74px;text-align:center;font-size:18px"/>
            ${iconPresets.map((ic) => `<button type="button" class="btn-ghost btn-sm" data-ann-ic="${ic}" style="padding:6px 8px;font-size:15px">${ic}</button>`).join('')}
          </div>
        </div>
      </div>
      <div class="field">
        <label>Announcement Message</label>
        <textarea id="ann-body" rows="4" maxlength="2000" placeholder="Write the full announcement details for mivoo users…"></textarea>
      </div>
      <label class="flex" style="gap:8px;align-items:center;margin-bottom:12px;cursor:pointer;font-size:13px;font-weight:700">
        <input id="ann-notify" type="checkbox" checked style="width:16px;height:16px"/>
        <span>Also send live notification &amp; mobile push alert to all active users</span>
      </label>
      <button class="btn-grad" id="ann-create-btn" style="width:100%">Publish Announcement</button>
    </div>` : ''}

    <div class="card">
      <h3>All Announcements (${list.length})</h3>
      ${!list.length
        ? '<div class="muted" style="padding:18px 0">No announcements published yet.</div>'
        : `<div class="tbl-wrap"><table>
            <thead><tr><th>Icon</th><th>Title &amp; Message</th><th>Author</th><th>Posted</th><th>Actions</th></tr></thead>
            <tbody>${list.map((a) => `<tr>
              <td style="font-size:22px;width:44px;text-align:center">${esc(a.icon || '📢')}</td>
              <td style="max-width:440px">
                <div style="font-weight:800;margin-bottom:3px">${esc(a.title)}</div>
                <div class="muted" style="font-size:12.5px;white-space:pre-wrap;line-height:1.45">${esc(a.body)}</div>
              </td>
              <td class="muted">${a.author_username ? `@${esc(a.author_username)}` : 'System'}</td>
              <td class="muted" style="white-space:nowrap">${esc((a.created_at || '').slice(0, 16))}</td>
              <td class="flex" style="gap:6px">
                ${has('broadcast') ? `<button class="btn-ghost btn-sm" data-ann-edit="${a.id}">Edit</button>` : ''}
                ${has('broadcast') ? `<button class="btn-danger btn-sm" data-ann-del="${a.id}" data-atitle="${esc(a.title)}">Delete</button>` : ''}
              </td>
            </tr>`).join('')}</tbody>
          </table></div>`}
    </div>`;

  if (!has('broadcast')) return;

  $$('[data-ann-ic]', host).forEach((b) => (b.onclick = () => { $('#ann-icon').value = b.dataset.annIc; }));

  $('#ann-create-btn').onclick = async () => {
    const title = $('#ann-title').value.trim();
    const body = $('#ann-body').value.trim();
    const icon = $('#ann-icon').value.trim() || '📢';
    const notifyUsers = $('#ann-notify').checked;
    if (title.length < 2) return toast('Enter an announcement title', 'err');
    if (body.length < 3) return toast('Enter the announcement message', 'err');
    const btn = $('#ann-create-btn');
    btn.disabled = true;
    try {
      const r = await api.post('/admin/announcements', { title, body, icon, notifyUsers });
      toast(notifyUsers ? `Announcement published & notified ${r.notified} users!` : 'Announcement published!', 'ok');
      announcements();
    } catch (e) {
      toast(e.message, 'err');
      btn.disabled = false;
    }
  };

  $$('[data-ann-edit]', host).forEach((b) => (b.onclick = () => {
    const item = list.find((x) => x.id === Number(b.dataset.annEdit));
    if (!item) return;
    openModal(`Edit Announcement #${item.id}`, `
      <div class="two-col">
        <div class="field"><label>Title</label><input id="ea-title" maxlength="140" value="${esc(item.title)}"/></div>
        <div class="field"><label>Icon</label><input id="ea-icon" maxlength="12" value="${esc(item.icon || '📢')}"/></div>
      </div>
      <div class="field"><label>Message</label><textarea id="ea-body" rows="5" maxlength="2000">${esc(item.body)}</textarea></div>
      <button class="btn-grad" id="ea-save" style="width:100%">Save Changes</button>
    `);
    $('#ea-save').onclick = async () => {
      try {
        await api.patch(`/admin/announcements/${item.id}`, {
          title: $('#ea-title').value.trim(),
          icon: $('#ea-icon').value.trim() || '📢',
          body: $('#ea-body').value.trim(),
        });
        closeModal();
        toast('Announcement updated!', 'ok');
        announcements();
      } catch (e) { toast(e.message, 'err'); }
    };
  }));

  $$('[data-ann-del]', host).forEach((b) => (b.onclick = async () => {
    if (!confirm(`Delete announcement "${b.dataset.atitle}"?`)) return;
    try {
      await api.del(`/admin/announcements/${b.dataset.annDel}`);
      toast('Announcement deleted', 'ok');
      announcements();
    } catch (e) { toast(e.message, 'err'); }
  }));
}

// --- 18. Audience, Location & Ad-Targeting Intelligence ---------------------
const AUD_STATE = { q: '', country: '', gender: '', ageBracket: '', deviceType: '', minLevel: '' };

async function audience() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading structured audience &amp; ad-targeting intelligence…</div>';
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(AUD_STATE)) if (v) qs.set(k, v);
  const data = await api.get(`/admin/audience?${qs.toString()}`);
  const s = data.summary || {};
  const b = data.breakdowns || {};
  const opts = data.filterOptions || {};
  const list = data.users || [];

  const barCard = (title, items, emptyTxt = 'No data yet') => `
    <div class="card" style="margin:0;padding:14px">
      <h4 style="margin:0 0 10px">${title}</h4>
      ${items && items.length
        ? items.map((it) => `
          <div style="margin-bottom:8px">
            <div class="row-between" style="font-size:12.5px;margin-bottom:3px">
              <span style="font-weight:700">${esc(it.label)}</span>
              <span class="muted"><b>${it.count}</b> (${it.pct}%)</span>
            </div>
            <div style="height:6px;border-radius:99px;background:var(--border);overflow:hidden">
              <div style="height:100%;width:${Math.max(4, it.pct)}%;background:linear-gradient(90deg,#00a6e8,#4cbb17);border-radius:99px"></div>
            </div>
          </div>`).join('')
        : `<div class="muted" style="font-size:12.5px">${emptyTxt}</div>`}
    </div>`;

  host.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;gap:8px">
        <div>
          <h3 style="margin:0">Audience Builder &amp; Structured Ad-Targeting Data</h3>
          <div class="muted" style="font-size:12.5px">Filter real users by country, age bracket, gender, device &amp; level, then export structured CSV/JSON for Meta, Google, or TikTok Ads.</div>
        </div>
        ${has('audience.export') ? `
        <div class="flex" style="gap:8px">
          <button class="btn-grad btn-sm" id="aud-exp-csv">Export CSV (${s.matchedUsers || 0})</button>
          <button class="btn-ghost btn-sm" id="aud-exp-json">Export JSON</button>
        </div>` : ''}
      </div>

      <div class="flex" style="flex-wrap:wrap;gap:8px">
        <input id="aud-q" value="${esc(AUD_STATE.q)}" placeholder="Search user, city, IP, UTM, segment…" style="flex:2;min-width:190px"/>
        <select id="aud-country" style="min-width:140px">
          <option value="">All Countries</option>
          ${(opts.countries || []).map((c) => `<option value="${esc(c)}" ${AUD_STATE.country === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        <select id="aud-gender" style="min-width:120px">
          <option value="">All Genders</option>
          ${['male', 'female', 'other', 'unknown'].map((g) => `<option value="${g}" ${AUD_STATE.gender === g ? 'selected' : ''}>${g}</option>`).join('')}
        </select>
        <select id="aud-age" style="min-width:120px">
          <option value="">All Ages</option>
          ${['<18', '18-24', '25-34', '35-44', '45-54', '55+', 'Unknown'].map((a) => `<option value="${a}" ${AUD_STATE.ageBracket === a ? 'selected' : ''}>${a}</option>`).join('')}
        </select>
        <select id="aud-dev" style="min-width:140px">
          <option value="">All Devices</option>
          ${(opts.devices || []).map((d) => `<option value="${esc(d)}" ${AUD_STATE.deviceType === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
        </select>
        <input id="aud-lvl" type="number" min="0" value="${esc(AUD_STATE.minLevel)}" placeholder="Min Lv" style="width:90px"/>
        <button class="btn-primary btn-sm" id="aud-apply">Apply</button>
        <button class="btn-ghost btn-sm" id="aud-reset">Reset</button>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat"><div class="stat-lbl">Matched Reachable Audience</div><div class="stat-val">${(s.matchedUsers || 0).toLocaleString()}</div><div class="stat-sub">of ${(s.totalUsers || 0).toLocaleString()} total real users</div></div>
      <div class="stat"><div class="stat-lbl">Active (24h / 7d / 30d)</div><div class="stat-val">${s.active24h || 0} / ${s.active7d || 0}</div><div class="stat-sub">30d active: ${s.active30d || 0} · Online now: ${s.onlineNow || 0}</div></div>
      <div class="stat"><div class="stat-lbl">Platform Split</div><div class="stat-val">${s.androidAppUsers || 0} App</div><div class="stat-sub">${s.webUsers || 0} Web · ${s.activeSessions || 0} locked active sessions</div></div>
      <div class="stat"><div class="stat-lbl">Ad Profile Completeness</div><div class="stat-val">${s.matchedUsers ? Math.round((s.profileComplete / s.matchedUsers) * 100) : 0}%</div><div class="stat-sub">DOB+Gender: ${s.profileComplete || 0} · Geo-located: ${s.withGeoData || 0}</div></div>
    </div>

    <div class="two-col" style="margin-bottom:14px">
      ${barCard('Countries (Geo + Profile)', b.countries)}
      ${barCard('Top Cities', b.cities, 'Cities populate automatically as users log in')}
      ${barCard('Age Brackets (Ad Targeting)', b.ageBrackets)}
      ${barCard('Gender Breakdown', b.genders)}
      ${barCard('Device & Platform', b.devices)}
      ${barCard('Acquisition Sources (UTM) & Languages', [...(b.sources || []).slice(0, 5), ...(b.languages || []).slice(0, 5)])}
    </div>

    ${(b.segments || []).length ? `
    <div class="card" style="margin-bottom:14px">
      <h4 style="margin:0 0 8px">Top Auto-Tagged Ad Segments</h4>
      <div class="flex" style="flex-wrap:wrap;gap:6px">
        ${b.segments.map((sg) => `<button class="btn-ghost btn-sm" data-aud-seg="${esc(sg.label)}">${esc(sg.label)} <b>(${sg.count})</b></button>`).join('')}
      </div>
    </div>` : ''}

    <div class="card">
      <h3>Structured User Intelligence Directory (${list.length}${s.matchedUsers > list.length ? ` of ${s.matchedUsers}` : ''})</h3>
      <div class="tbl-wrap"><table>
        <thead><tr><th>User</th><th>Age / Gender</th><th>Location &amp; ISP</th><th>Device / App</th><th>Acquisition</th><th>Activity &amp; Value</th><th>Ad Segments</th><th>Dossier</th></tr></thead>
        <tbody>${list.map((u) => `<tr>
          <td><b>@${esc(u.username)}</b> ${u.online ? '<span class="pill ok">live</span>' : ''}<div class="muted" style="font-size:11px">${esc(u.email)}</div></td>
          <td style="font-size:12px"><b>${esc(u.gender)}</b><div class="muted" style="font-size:11px">${u.age != null ? `${u.age}y (${u.ageBracket})` : 'Age unset'}</div></td>
          <td style="font-size:12px"><div>📍 ${esc([u.city, u.region, u.country].filter(Boolean).join(', '))}</div><div class="muted" style="font-size:11px">${esc([u.lastIp, u.isp].filter(Boolean).join(' · ') || '—')}</div></td>
          <td style="font-size:12px"><div>${esc(u.deviceType)} ${u.hasActiveSession ? '<span class="pill ok">1 dev</span>' : ''}</div><div class="muted" style="font-size:11px">${esc([u.deviceOs, u.deviceModel || u.browser, u.appVersion].filter(Boolean).join(' · ') || '—')}</div></td>
          <td style="font-size:11.5px"><div>${esc(u.utmSource || 'direct')}</div><div class="muted">${esc([u.utmMedium, u.utmCampaign].filter(Boolean).join(' / ') || u.language || '—')}</div></td>
          <td style="font-size:11.5px"><div>Lv.${u.level} · 💳 ${u.mikCredit.toLocaleString()}</div><div class="muted">${u.messagesSent}m · ${u.giftsSent}g · ${u.gamesPlayed}gm</div></td>
          <td style="max-width:200px"><div class="flex" style="flex-wrap:wrap;gap:3px">${(u.adSegments || []).slice(0, 4).map((tg) => `<span class="pill user" style="font-size:10px">${esc(tg)}</span>`).join('')}</div></td>
          <td><button class="btn-ghost btn-sm" data-aud-dos="${u.id}">View</button></td>
        </tr>`).join('') || '<tr><td colspan="8" class="muted">No users match these filters.</td></tr>'}</tbody>
      </table></div>
    </div>`;

  const apply = () => {
    AUD_STATE.q = $('#aud-q').value.trim();
    AUD_STATE.country = $('#aud-country').value;
    AUD_STATE.gender = $('#aud-gender').value;
    AUD_STATE.ageBracket = $('#aud-age').value;
    AUD_STATE.deviceType = $('#aud-dev').value;
    AUD_STATE.minLevel = $('#aud-lvl').value.trim();
    audience();
  };
  $('#aud-apply').onclick = apply;
  $('#aud-q').onkeydown = (e) => { if (e.key === 'Enter') apply(); };
  $('#aud-reset').onclick = () => {
    Object.keys(AUD_STATE).forEach((k) => { AUD_STATE[k] = ''; });
    audience();
  };
  $$('[data-aud-seg]', host).forEach((btn) => (btn.onclick = () => {
    AUD_STATE.q = btn.dataset.audSeg;
    audience();
  }));
  $$('[data-aud-dos]', host).forEach((btn) => (btn.onclick = () => openUserDossier(Number(btn.dataset.audDos))));

  const doExport = async (fmt) => {
    try {
      const expQs = new URLSearchParams(qs);
      expQs.set('format', fmt);
      const r = await fetch(`/api/admin/audience/export?${expQs.toString()}`, {
        headers: { Authorization: 'Bearer ' + api.token },
      });
      if (!r.ok) throw new Error('Export failed');
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mig33-audience-${new Date().toISOString().slice(0, 10)}.${fmt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(`Exported ${s.matchedUsers || 0} users as ${fmt.toUpperCase()}!`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
  if ($('#aud-exp-csv')) $('#aud-exp-csv').onclick = () => doExport('csv');
  if ($('#aud-exp-json')) $('#aud-exp-json').onclick = () => doExport('json');
}

// --- 19. Terms of Use & Privacy Policy Editor ---------------------------------
async function legal() {
  const host = $('#adm-content');
  host.innerHTML = '<div class="muted">Loading legal documents…</div>';
  const data = await api.get('/admin/legal');
  host.innerHTML = `
    <div class="card">
      <div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;gap:8px">
        <div>
          <h3 style="margin:0">Terms of Use (EULA) &amp; Privacy Policy</h3>
          <div class="muted" style="font-size:12.5px">Changes apply immediately in the dedicated Terms &amp; Privacy windows on both Web and Android App.</div>
        </div>
        ${data.updatedAt ? `<span class="pill user">Updated ${esc(data.updatedAt.slice(0, 19).replace('T', ' '))}</span>` : ''}
      </div>
      <div class="two-col" style="margin-bottom:12px">
        <div class="field" style="margin:0">
          <label>Terms of Use (EULA)</label>
          <textarea id="leg-terms" rows="16" style="font-family:inherit;line-height:1.5">${esc(data.terms || '')}</textarea>
        </div>
        <div class="field" style="margin:0">
          <label>Privacy Policy</label>
          <textarea id="leg-priv" rows="16" style="font-family:inherit;line-height:1.5">${esc(data.privacy || '')}</textarea>
        </div>
      </div>
      ${has('legal.edit') ? '<button class="btn-grad" id="leg-save" style="width:100%">Save &amp; Publish Terms &amp; Privacy</button>' : ''}
    </div>`;

  if ($('#leg-save')) {
    $('#leg-save').onclick = async () => {
      try {
        await api.patch('/admin/legal', {
          terms: $('#leg-terms').value,
          privacy: $('#leg-priv').value,
        });
        toast('Terms of Use & Privacy Policy updated live!', 'ok');
        legal();
      } catch (e) { toast(e.message, 'err'); }
    };
  }
}

boot();
