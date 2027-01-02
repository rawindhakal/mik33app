import { setFeatures, screenOff } from './features.js';
import { watchLive } from './live.js';
import { openPostDetail } from './discover-ui.js';
import { showMaintenance } from './safety-ui.js';
import { hydrateIcons, icon } from './icons.js';
import { api, auth, collectClientMeta, refreshSession } from './api.js';
import { mountAuth } from './auth-ui.js';
import { showOnboarding } from './onboarding.js';
import { $, $$, el, esc, avatarHtml, toast, applyRoleStyles, setRoleMembers } from './ui.js';
import { initPush } from './push.js';
import './shared-post.js';
import { initLive } from './live.js';
import './pwa-install.js';
import { initTheme, themeSwitcherHtml, bindThemeSwitcher } from './theme.js';
import { gateEmail } from './verify-gate.js';
import { Tabs } from './tabs.js';
import { renderHub } from './views/hub.js';
import { renderHome } from './views/home.js';
import { renderRooms } from './views/rooms.js';
import { renderChats } from './views/chats.js';
import { renderMarket } from './views/market.js';
import { renderRewards, maybeSpinPopup } from './views/rewards.js';
import { renderLeaderboard } from './views/leaderboard.js';
import { renderEvents, openEvent } from './views/events.js';
import { renderLounge } from './views/lounge.js';
import { initDuels } from './lounge-games.js';
import { renderProfile, renderEditProfile, renderVisitors, promptCompleteProfile, openSideMenu } from './views/profile.js';
import { renderWallet } from './views/wallet.js';
import { renderNotifications, renderNotifSettings } from './views/notifications.js';
import { renderNearby } from './views/nearby.js';
import { renderPeoples } from './views/peoples.js';
import { renderAnnouncements } from './views/announcements.js';
import { renderSettings } from './views/settings.js';
import { renderHelp } from './views/help.js';
import { renderAbout } from './views/about.js';
import { renderAvatarMakerScreen } from './views/avatar-screen.js';
import { renderTerms, renderPrivacy } from './views/legal.js';
import { renderTransfer } from './views/transfer.js';
import { fx } from './fx.js';
import { stickerText } from './stickers.js';
import { initBackGuard } from './back.js';
import { mountRoomView, teardownRoomView, chatSocketHandlers, openRoomTab, receiveDmIncoming, rejoinOpenRooms, roomWentIdle } from './views/chat.js';
import { viewUser } from './views/usermodal.js';

// --- Global app state -------------------------------------------------------
export const State = {
  me: null,
  socket: null,
  online: new Set(),
  alerts: [],
  archivedAlerts: [],
  unread: 0,
  ownedEmotePacks: [],
  release: null,
};

async function loadReleaseInfo() {
  try {
    const r = await fetch('/api/version', { cache: 'no-store' }).then((x) => x.json());
    State.release = r;
    const badge = $('#auth-beta-badge');
    if (badge && r?.version) {
      badge.textContent = `${r.isBeta ? 'BETA RELEASE' : 'RELEASE'} · v${r.version}`;
    }
    const meta = $('#auth-dl-meta');
    if (meta && r?.version) {
      meta.textContent = `v${r.version}${r.apkSizeMb ? ` · ${r.apkSizeMb} MB` : ''} · Direct Android APK`;
    }
    const dlBox = $('#auth-dl-box');
    if (dlBox && r && r.apkAvailable === false) {
      const btn = $('#auth-apk-dl');
      if (btn) { btn.textContent = 'Building…'; btn.style.opacity = '0.6'; }
    }
  } catch {}
}

export { openRoomTab };

function loadRoles() {
  api.get('/role-styles').then((r) => { setRoleMembers(r.members, r.names); applyRoleStyles(r.styles); }).catch(() => {});
}

// --- Boot -------------------------------------------------------------------
async function boot() {
  initTheme();
  const at = document.getElementById('auth-theme');
  if (at) { at.innerHTML = themeSwitcherHtml(true); bindThemeSwitcher(at); }
  loadReleaseInfo();
  api.get('/app/status').then((s) => { setFeatures(s.features); if (s.maintenance.on && !localStorage.getItem('mig33_staff')) showMaintenance(s.maintenance.message); }).catch(() => {});
  await showOnboarding(); // first launch only: welcome, location and analytics choices
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  wireAuth();
  if (new URLSearchParams(location.search).has('register')) document.querySelector('[data-tab="register"]')?.click();
  if (!auth.token && auth.refresh) await refreshSession(); // remember-me: silent auto-login
  if (auth.token) {
    try { const { user } = await api.get('/auth/me'); await onAuthed(user); return; }
    catch (e) { if (e.status === 401 || e.status === 403) auth.token = null; else { /* offline: keep the session */ } }
  }
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
}

// --- Auth screen ------------------------------------------------------------
function wireAuth() {
  mountAuth({
    onSession: async (res, keep) => { auth.save(res, keep); await onAuthed(res.user); },
  });
}

// Pages with their own title bar get the same Menu and Notifications buttons as the main header.
function mountBarNav() {
  const area = document.getElementById('tabarea');
  if (!area || area.dataset.barnav || new URLSearchParams(location.search).has('embed')) return;
  area.dataset.barnav = '1';
  const make = (label, ic, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bar-nav';
    b.setAttribute('aria-label', label);
    b.innerHTML = icon(ic, 19);
    b.onclick = onClick;
    return b;
  };
  const add = () => area.querySelectorAll('.ui-bar, .view-head, .v2-sh-row').forEach((bar) => {
    Tabs.mountStrip(bar);
    if (bar.querySelector(':scope > .bar-nav')) return;
    if (Tabs.active === 'notifications') return; // its title bar is already full
    const menu = make('Menu', 'menu', () => openSideMenu());
    const back = bar.querySelector(':scope > [data-back], :scope > .v2-inline-back, :scope > button:first-child');
    bar.insertBefore(menu, back ? back.nextSibling : bar.firstChild);
    const bell = make('Notifications', 'bell', () => openTab('notifications'));
    bell.insertAdjacentHTML('beforeend', '<em data-alert-count class="hidden"></em>');
    bar.appendChild(bell);
    renderAlertBadge();
  });
  new MutationObserver(add).observe(area, { childList: true, subtree: true });
  add();
}

// A small edge tab (and a swipe from the left edge) that opens the side bar from any page, chat included.
function mountMenuHandle() {
  if (document.querySelector('.sm-handle')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sm-handle';
  b.setAttribute('aria-label', 'Open menu');
  b.innerHTML = '<span></span><span></span><span></span>';
  b.onclick = () => openSideMenu();
  document.body.appendChild(b);
  let x0 = null, y0 = 0;
  document.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    x0 = t.clientX < 18 ? t.clientX : null;
    y0 = t.clientY;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    if (x0 !== null && t.clientX - x0 > 60 && Math.abs(t.clientY - y0) < 50) openSideMenu();
    x0 = null;
  }, { passive: true });
}


// Swipe left/right on a main page to move between Home, Rooms, Chats, Wallet and Me.
// Inside a chat room a swipe to the right (not on a message) goes back to the Rooms list.
const SWIPE_ORDER = ['hub', 'rooms', 'chats', 'wallet', 'profile'];
function mountSwipeNav() {
  const area = document.getElementById('tabarea');
  if (!area || area.dataset.swipe) return;
  area.dataset.swipe = '1';
  let sx = 0, sy = 0, t0 = 0, ok = false;
  const blocked = (el) => {
    if (!el.closest) return true;
    if (el.closest('input, textarea, select, [contenteditable], .modal, #modal-root, .msg, .stories, .story-row, [data-noswipe]')) return true;
    // Don't hijack a row that can itself scroll sideways.
    for (let n = el; n && n !== area; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 8 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true;
    }
    return false;
  };
  area.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { ok = false; return; }
    const t = e.touches[0];
    sx = t.clientX; sy = t.clientY; t0 = Date.now();
    ok = sx > 24 && !blocked(e.target); // left edge is reserved for the side menu
  }, { passive: true });
  area.addEventListener('touchend', (e) => {
    if (!ok) return;
    ok = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - t0 > 700) return;
    const tab = Tabs.list.find((x) => x.id === Tabs.active);
    if (!tab) return;
    if (tab.type === 'room') {
      if (dx > 100) openTab('rooms');
      return;
    }
    const type = tab.type === 'home' ? 'chats' : tab.type;
    const i = SWIPE_ORDER.indexOf(type);
    if (i < 0) return;
    const next = SWIPE_ORDER[i + (dx < 0 ? 1 : -1)];
    if (!next) return;
    area.classList.add(dx < 0 ? 'swipe-in-r' : 'swipe-in-l');
    setTimeout(() => area.classList.remove('swipe-in-r', 'swipe-in-l'), 260);
    openTab(next);
  }, { passive: true });
}

// --- After login ------------------------------------------------------------
async function onAuthed(user) {
  // Staff keep the app during maintenance; remember who they are for the next start.
  try { if (['super_admin', 'platform_admin', 'admin', 'staff', 'moderator'].includes(user.role)) localStorage.setItem('mig33_staff', '1'); else localStorage.removeItem('mig33_staff'); } catch {}
  State.me = user;
  initPush();
  if (!user.emailVerified && !user.isBot) {
    // Compulsory email verification: block the app until the code is confirmed.
    let must = false;
    try { must = (await api.get('/auth/config')).emailVerification; } catch {}
    if (must) {
      $('#auth').classList.add('hidden');
      const ok = await gateEmail(user, { onLogout: () => logout() });
      if (!ok) return;
    }
  }
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  // /p/:id links land here as /?post=:id and open that post.
  try {
    const pid = Number(new URLSearchParams(location.search).get('post'));
    if (pid) { history.replaceState(null, '', location.pathname); import('./discover-ui.js').then((m) => m.openPostDetail(pid)); }
  } catch {}

  loadRoles();
  // /u/:name links land here as /?u=name and open that profile.
  const who = new URLSearchParams(location.search).get('u');
  if (who) { history.replaceState(null, '', location.pathname); api.get(`/users/by-name/${encodeURIComponent(who)}`).then((r) => viewUser(r.id)).catch(() => toast('That profile is not available.', 'err')); }
  connectSocket();

  Tabs.init();
  initBackGuard();
  mountMenuHandle();
  mountSwipeNav();
  mountBarNav();
  Tabs.renderers = {
    hub: renderHub,
    home: renderHome,
    rooms: renderRooms,
    chats: renderChats,
    notifications: renderNotifications,
    notif_settings: renderNotifSettings,
    market: renderMarket,
    rewards: renderRewards,
    nearby: renderNearby,
    leaderboard: renderLeaderboard,
    profile: renderProfile,
    edit_profile: renderEditProfile,
    visitors: renderVisitors,
    wallet: renderWallet,
    peoples: renderPeoples,
    announcements: renderAnnouncements,
    settings: renderSettings,
    help: renderHelp,
    about: renderAbout,
    avatar_maker: renderAvatarMakerScreen,
    legal_terms: renderTerms,
    legal_privacy: renderPrivacy,
    transfer: renderTransfer,
    events: renderEvents,
    lounge: renderLounge,
    room: (elm, tab) => mountRoomView(elm, tab.room),
  };
  hydrateIcons();
  Tabs.onClose = (tab) => { if (tab.type === 'room') teardownRoomView(tab.roomId); };

  Tabs.open({ id: 'hub', type: 'hub', title: 'Buzz Feed', pinned: true });
  wireShellNav();
  // Shared event links (/e/:id) land here as /?event=:id.
  const eid = Number(new URLSearchParams(location.search).get('event'));
  if (eid) { history.replaceState(null, '', location.pathname); openEvent(eid); }
  // The Android app embeds the Lounge in a WebView (?embed=lounge): no shell chrome, Lounge only.
  if (new URLSearchParams(location.search).get('embed') === 'lounge') {
    document.body.classList.add('embed');
    openTab('lounge');
  }
  api.post('/auth/telemetry', collectClientMeta()).catch(() => {});
  api.get('/store/catalog').then((c) => { State.ownedEmotePacks = c.owned?.emotePacks || []; }).catch(() => {});
  await loadAlerts();

  // First sign-in: ask for gender + date of birth to complete the profile.
  if (!State.me.profileComplete) promptCompleteProfile();
  maybeSpinPopup();
}

// --- Top Curved Shell Nav & Floating 4-Tab Pill Bar -------------------------
function wireShellNav() {
  $$('[data-primary]').forEach((b) => (b.onclick = () => {
    const t = b.dataset.primary;
    // Chats opens on Friends; keep the Friends|Chats choice if already inside that section.
    openTab(t === 'chats' ? (Tabs.active === 'chats' ? 'chats' : 'home') : t);
  }));
  const menu = $('#shell-menu-btn');
  if (menu) menu.onclick = () => openSideMenu();
  const bell = $('#shell-bell-btn');
  if (bell) bell.onclick = () => openTab('notifications');
  const back = $('#shell-back-btn');
  if (back) back.onclick = () => Tabs.goBack();
  $$('[data-seg]').forEach((b) => (b.onclick = () => openTab(b.dataset.seg)));
}

const TAB_META = {
  hub: ['hub', '🏠', 'Buzz Feed', true],
  home: ['home', '👥', 'Friends', true],
  rooms: ['rooms', '💬', 'Chatrooms', true],
  chats: ['chats', '🗨️', 'Chats', true],
  notifications: ['notifications', '🔔', 'Notifications', false],
  notif_settings: ['notif_settings', '⚙️', 'Notification Settings', false],
  market: ['market', '🛒', 'Store', false],
  rewards: ['rewards', '🎁', 'Daily Rewards', false],
  nearby: ['nearby', '🌍', 'mivooWorld', false],
  leaderboard: ['leaderboard', '🏆', 'Leaderboards', false],
  profile: ['profile', '👤', 'Me', true],
  wallet: ['wallet', '💳', 'Wallet', true],
  edit_profile: ['edit_profile', '👤', 'Edit profile', false],
  visitors: ['visitors', '👣', 'Visitors', false],
  peoples: ['peoples', '👥', 'Peoples', false],
  announcements: ['announcements', '📢', 'Announcements', false],
  settings: ['settings', '⚙️', 'Settings', false],
  help: ['help', '❓', 'Help & Support', false],
  about: ['about', 'ℹ️', 'About', false],
  avatar_maker: ['avatar_maker', '🎨', 'Avatar Maker', false],
  legal_terms: ['legal_terms', '📜', 'Terms of Use', false],
  legal_privacy: ['legal_privacy', '🛡️', 'Privacy Policy', false],
  transfer: ['transfer', '💳', 'Transfer Credits', false],
  events: ['events', '🎟️', 'Events', false],
  lounge: ['lounge', '🎮', 'Game Lounge', false],
};

export function openTab(type) {
  const m = TAB_META[type];
  if (!m) return;
  if (screenOff(type)) return toast(`${m[2]} is turned off right now.`, 'err');
  // Post, search and place pages sit over the app: going somewhere in the app has to close them.
  document.querySelectorAll('.dc-overlay').forEach((o) => o.remove());
  document.body.classList.remove('dc-lock');
  Tabs.open({ id: m[0], type, icon: m[1], title: m[2], pinned: m[3] });
}

// Repaints the Me tab after the account changes.
export function renderRailUser() {
  if (Tabs.active === 'profile') Tabs.refresh('profile');
}

let sessionKickedHandling = false;
function handleSessionKicked(reason) {
  if (sessionKickedHandling) return;
  sessionKickedHandling = true;
  auth.token = null;
  try {
    if (State.socket) {
      State.socket.io.opts.reconnection = false;
      State.socket.disconnect();
      State.socket = null;
    }
  } catch {}
  State.me = null;
  $('#app')?.classList.add('hidden');
  $('#auth')?.classList.remove('hidden');
  const errEl = $('#auth-error');
  if (errEl) errEl.textContent = reason || 'You were signed out. Please log in again.';
  toast(reason || 'You were signed out', 'err');
  setTimeout(() => { sessionKickedHandling = false; }, 1500);
}

window.addEventListener('mik:session-kicked', (e) => handleSessionKicked(e.detail?.reason));

async function logout() {
  // Signing out is the one thing that takes you out of your rooms.
  if (State.socket?.connected) await new Promise((done) => { State.socket.timeout(2000).emit('rooms:exit', {}, done); });
  try { await api.post('/auth/logout'); } catch {}
  auth.token = null;
  State.socket?.disconnect();
  location.reload();
}
export { logout };

// --- Alerts (mikAlert) ------------------------------------------------------
export async function loadAlerts() {
  try {
    const { alerts, archived } = await api.get('/friends/alerts?includeArchived=1');
    State.alerts = alerts || [];
    State.archivedAlerts = archived || [];
    State.unread = State.alerts.filter((a) => !a.isRead).length;
    renderAlertBadge();
    emit('alerts-updated');
  } catch {}
}
function renderAlertBadge() {
  const badge = $('#alert-badge');
  if (badge) {
    badge.textContent = State.unread > 99 ? '99+' : String(State.unread);
    badge.classList.toggle('hidden', State.unread === 0);
  }
  document.querySelectorAll('[data-alert-count]').forEach((el) => {
    el.textContent = State.unread > 99 ? '99+' : String(State.unread);
    el.classList.toggle('hidden', State.unread === 0);
  });
}
export async function markAlertsRead() {
  if (State.unread === 0) return;
  try { await api.post('/friends/alerts/read'); } catch {}
  State.alerts = State.alerts.map((a) => ({ ...a, isRead: true }));
  State.unread = 0;
  renderAlertBadge();
  emit('alerts-updated');
}
export async function markAlertRead(id) {
  const target = State.alerts.find((a) => a.id === id);
  if (!target || target.isRead) return;
  target.isRead = true;
  State.unread = State.alerts.filter((a) => !a.isRead).length;
  renderAlertBadge();
  emit('alerts-updated');
  try { await api.post(`/friends/alerts/${id}/read`); } catch {}
}
export async function clearAllAlerts() {
  State.alerts = [];
  State.unread = 0;
  renderAlertBadge();
  emit('alerts-updated');
  try { await api.del('/friends/alerts?scope=active'); } catch {}
}
export async function markAllAlertsRead() {
  State.alerts.forEach((a) => { a.isRead = true; });
  State.unread = 0;
  renderAlertBadge();
  emit('alerts-updated');
  try { await api.post('/friends/alerts/read'); } catch {}
}
export async function deleteAlert(id) {
  State.alerts = State.alerts.filter((a) => a.id !== id);
  State.archivedAlerts = State.archivedAlerts.filter((a) => a.id !== id);
  State.unread = State.alerts.filter((a) => !a.isRead).length;
  renderAlertBadge();
  emit('alerts-updated');
  try { await api.del(`/friends/alerts/${id}`); } catch {}
}
export async function archiveAlert(id) {
  const item = State.alerts.find((a) => a.id === id);
  State.alerts = State.alerts.filter((a) => a.id !== id);
  if (item) State.archivedAlerts.unshift({ ...item, isRead: true, isArchived: true });
  State.unread = State.alerts.filter((a) => !a.isRead).length;
  renderAlertBadge();
  emit('alerts-updated');
  try { await api.post(`/friends/alerts/${id}/archive`); } catch {}
}
export async function unarchiveAlert(id) {
  const item = State.archivedAlerts.find((a) => a.id === id);
  State.archivedAlerts = State.archivedAlerts.filter((a) => a.id !== id);
  if (item) State.alerts.unshift({ ...item, isArchived: false });
  State.unread = State.alerts.filter((a) => !a.isRead).length;
  renderAlertBadge();
  emit('alerts-updated');
  try { await api.post(`/friends/alerts/${id}/unarchive`); } catch {}
}
export async function clearAlerts(all = false) {
  try { await api.del(all ? '/friends/alerts?all=1' : '/friends/alerts'); } catch {}
  State.alerts = all ? [] : State.alerts.filter((a) => !a.isRead);
  State.unread = State.alerts.filter((a) => !a.isRead).length;
  renderAlertBadge();
  emit('alerts-updated');
}

// --- Socket -----------------------------------------------------------------
function connectSocket() {
  const socket = io({
    auth: (cb) => cb({ token: auth.token }),
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
  State.socket = socket;
  initDuels(socket);
  initLive(socket);
  // Say goodbye when the page unloads, so friends see the right status. Rooms are kept.
  if (!window.__mikPageHide) {
    window.__mikPageHide = true;
    window.addEventListener('pagehide', (e) => { if (!e.persisted) try { State.socket?.disconnect(); } catch {} });
  }
  // Rooms this device is still in (after a refresh): put their tabs back without switching to them.
  socket.on('rooms:held', (rooms) => {
    for (const room of rooms || []) openRoomTab(room, { activate: false });
  });
  let hasConnectedOnce = false;
  socket.on('connect', () => {
    if (hasConnectedOnce) rejoinOpenRooms();
    hasConnectedOnce = true;
  });
  socket.on('connect_error', (e) => {
    if (e.message === 'session_replaced') {
      handleSessionKicked('You were signed out. Please log in again.');
    } else if (e.message === 'unauthorized') {
      logout();
    }
  });
  socket.on('maintenance', (m) => showMaintenance(m?.message));
  // Arrived from a tapped notification.
  if (pendingOpen) { const t = pendingOpen; pendingOpen = ''; socket.once('connect', () => openTarget(t)); }
  socket.on('session:kicked', (d) => {
    handleSessionKicked(d?.reason || 'You were signed out. Please log in again.');
  });

  // Keep session & rooms alive when minimizing/switching tabs!
  if (!window.__migKeepAliveBound) {
    window.__migKeepAliveBound = true;
    const syncOnActive = () => {
      if (!State.socket) return;
      if (!State.socket.connected) State.socket.connect();
      else rejoinOpenRooms();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncOnActive();
    });
    window.addEventListener('focus', syncOnActive);
    setInterval(() => {
      if (State.socket?.connected) State.socket.emit('session:ping');
    }, 30000);
  }

  socket.on('friend:status', (d) => {
    if (d?.userId) d.online ? State.online.add(d.userId) : State.online.delete(d.userId);
    emit('friend:status', d);
  });
  socket.on('friend:update', () => emit('friend:update', {}));

  socket.on('mikAlert', (alert) => {
    fx('notify');
    State.alerts.unshift(alert);
    State.unread++;
    renderAlertBadge();
    emit('mikAlert', alert);
    if (alert.type === 'buzz_repost') toast(alert.body?.message || '🔁 Someone reposted your post', 'ok');
    emit('alerts-updated');
  });

  socket.on('styles:update', applyRoleStyles);
  socket.on('roles:changed', loadRoles);
  socket.on('xp', (p) => { State.me.progress = p; State.me.xp = p.xp; State.me.level = p.level; emit('me-updated'); });
  socket.on('credit', ({ mikCredit }) => { State.me.mikCredit = mikCredit; emit('me-updated'); });
  socket.on('gift:received', (g) => {
    State.me.giftsReceived = (State.me.giftsReceived || 0) + 1;
    State.me.giftsWorth = (State.me.giftsWorth || 0) + (g.price || 0);
  });
  socket.on('dm:offline', (list) => showOfflineDMs(list));
  socket.on('dm:incoming', (data) => { receiveDmIncoming(data); });
  socket.on('levelup', ({ level }) => {
    State.me.level = level;
    refreshMe();
  });
  socket.on('achievement', () => {});
  socket.on('sale', () => {});
  socket.on('role-changed', () => { refreshMe(); });
  socket.on('profile-updated', () => { refreshMe(); });
  socket.on('app:features', setFeatures);
  socket.on('banned', ({ reason }) => { alert(`You have been banned. ${reason || ''}`); logout(); });

  socket.on('room:created', () => emit('rooms-changed'));
  socket.on('room:deleted', ({ roomId }) => { emit('rooms-changed'); Tabs.close('room:' + roomId); });
  socket.on('room:count', (d) => emit('room:count', d));
  socket.on('room:idle', ({ roomId, minutes }) => { roomWentIdle(roomId, minutes); emit('rooms-changed'); });
  socket.on('room:kicked', ({ roomId }) => { Tabs.close('room:' + roomId); emit('rooms-changed'); toast('👢 You were removed from the room (you can rejoin after the cooldown)', 'err'); });
  socket.on('room:muted', (d) => toast(`🔇 You have been silenced${d?.minutes ? ` for ${d.minutes} min` : ''}${d?.by ? ` by @${d.by}` : ''}. You can read but not send messages.`, 'err'));
  socket.on('room:unmuted', () => toast('🔊 You can chat again', 'ok'));
  socket.on('buzz:new', (item) => emit('buzz:new', item));
  socket.on('buzz:like', (d) => emit('buzz:like', d));
  socket.on('buzz:delete', (d) => emit('buzz:delete', d));
  socket.on('buzz:comment', (d) => emit('buzz:comment', d));
  socket.on('buzz:react', (d) => emit('buzz:react', d));
  socket.on('buzz:tip', (d) => emit('buzz:tip', d));
  socket.on('buzz:edit', (d) => emit('buzz:edit', d));
  socket.on('story:new', (d) => emit('story:new', d));

  chatSocketHandlers(socket);
}

// Dispatch a DOM event so whichever view is mounted can react.
function emit(name, detail = {}) { document.dispatchEvent(new CustomEvent('mik:' + name, { detail })); }
export { emit };

// Re-fetch self + repaint views that depend on it.
export async function refreshMe() {
  try {
    const { user } = await api.get('/auth/me');
    State.me = user;
    renderRailUser();
    api.get('/store/catalog').then((c) => { State.ownedEmotePacks = c.owned?.emotePacks || []; }).catch(() => {});
    emit('me-updated');
  } catch {}
}

document.addEventListener('mik:me-updated', () => {
  if (Tabs.active === 'home') Tabs.refresh('home');
  if (Tabs.active === 'hub') Tabs.refresh('hub');
});

// Auto-popup messages that arrived while the user was offline.
function showOfflineDMs(list) {
  if (!list?.length) return;
  const root = $('#modal-root');
  const bg = el(`
    <div class="modal-bg"><div class="modal">
      <h3>Messages while you were away</h3>
      <div class="flex-col" style="max-height:50vh;overflow-y:auto">
        ${list.map((m) => `
          <div class="card" style="padding:10px">
            <div class="row-between"><b>@${esc(m.from || 'someone')}</b>
              <button class="btn-primary btn-sm" data-open="${m.senderId}">Open chat</button></div>
            <div style="margin-top:4px">${esc(stickerText(m.content))}</div>
          </div>`).join('')}
      </div>
      <div class="row" style="margin-top:12px"><button class="btn-ghost" data-close style="flex:1">Close</button></div>
    </div></div>`);
  root.appendChild(bg);
  const close = () => bg.remove();
  bg.querySelector('[data-close]').onclick = close;
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  bg.querySelectorAll('[data-open]').forEach((b) => (b.onclick = async () => {
    try { const { room } = await api.post('/rooms/dm', { userId: Number(b.dataset.open) }); close(); openRoomTab(room); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// Clicking any element marked [data-viewuser="<id>"] opens that user's profile.
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-viewuser]');
  if (t && t.dataset.viewuser) { e.preventDefault(); viewUser(Number(t.dataset.viewuser)); }
});

// "post:12" or "live:abc" from a notification.
let pendingOpen = new URLSearchParams(location.search).get('open') || '';
if (pendingOpen) history.replaceState(null, '', location.pathname);
function openTarget(target) {
  const [kind, id] = String(target).split(':');
  if (kind === 'post') openPostDetail(Number(id));
  else if (kind === 'live') watchLive(id);
}
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.open && State.me) openTarget(e.data.open); });

boot();

// iOS keeps the page full height behind the keyboard, so size the app to what is actually visible.
if (window.visualViewport) {
  const fit = () => {
    const keyboard = window.innerHeight - window.visualViewport.height > 120;
    document.documentElement.style.setProperty('--app-h', keyboard ? `${window.visualViewport.height}px` : '100dvh');
    if (keyboard) window.scrollTo(0, 0);
  };
  window.visualViewport.addEventListener('resize', fit);
}
