// The "Me" tab (everything about your account, each thing listed once), plus Edit profile and Visitors.
import { timeLeft } from './tournament.js';
import { mascotHtml } from '../level-mascot.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { State, refreshMe, openTab, logout } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, roleBadge, toast, timeAgo } from '../ui.js';
import { countryOptions } from '../countries.js';
import { openCamera } from '../camera.js';
import { viewUser } from './usermodal.js';
import { chips, coverStyle, profileSections } from '../profile-sections.js';
import { loadProfilePosts } from '../buzz-card.js';

const GENDER_OPTS = { '': '— select —', male: 'Male', female: 'Female', other: 'Other', prefer_not: 'Prefer not to say' };
const STATUS_MODES = [['online', 'Online', '#22c55e'], ['dnd', 'DND', '#ef4444'], ['away', 'Away', '#f59e0b'], ['offline', 'Offline', '#94a3b8']];
const STAFF = ['super_admin', 'platform_admin', 'admin', 'staff', 'moderator'];

// Resize & compress any picked gallery/camera image cleanly to a crisp 320x320 JPEG data URL.
function fileToCompressedDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const size = 320;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

const menuSections = (u) => [
  ['Social', [
    ['home', 'friends', 'Friends'],
    ['peoples', 'globe', 'Discover people', 'Most active right now'],
    ['leaderboard', 'trophy', 'Leaderboards'],
    ['tournament', 'swords', 'Room tournament', 'Weekly room vs room'],
    ['announcements', 'megaphone', 'Announcements'],
    ['notifications', 'bell', 'Notifications', State.unread ? `${State.unread} unread` : ''],
  ]],
  ['Style', [
    ['avatar_maker', 'palette', 'Avatar maker'],
    ['rewards', 'gift', 'Daily rewards', 'Spin, streak & missions'],
    ['market', 'store', 'Store', 'Frames, emotes and gifts'],
  ]],
  ['App', [
    ['settings', 'settings', 'Settings', 'Appearance, privacy, MPIN, password'],
    ['help', 'help', 'Help & support'],
    ['about', 'scroll', 'About & legal'],
    ['apk', 'phone', 'Get the Android app', State.release?.version ? `v${esc(State.release.version)}` : ''],
    ['invite', 'link', 'Invite & earn', 'Copy your link'],
    ...(STAFF.includes(u.role) ? [['admin', 'shield', 'Admin panel']] : []),
  ]],
];

const menuActions = {
  apk: () => { location.href = '/api/releases/download/latest'; },
  admin: () => { location.href = '/admin'; },
  logout: () => logout(),
  spin: async () => { const m = await import('./rewards.js'); m.openSpinPopup(); },
  invite: async () => {
    let link = location.origin;
    try { const r = await api.get('/engage/referral'); link = `${location.origin}/?ref=${r.code}`; } catch {}
    try { await navigator.clipboard.writeText(`Join me on mig33! ${link}`); toast('Invite link copied — you both earn credit when they join', 'ok'); }
    catch { toast(link, 'ok'); }
  },
};

const SM_TINTS = ['#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#ef4444', '#06b6d4', '#84cc16'];
const SM_MOODS = STATUS_MODES;
const smCompact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(n % 1e3 ? 1 : 0)}K` : Number(n).toLocaleString('en-US'));

/** The slide-in side bar (same layout as the Android app): profile header, coin card, then Social / Style / App. */
export function openSideMenu() {
  if (document.querySelector('.sm-root')) return;
  const u = State.me;
  if (!u) return;
  const p = u.progress || { level: u.level, percent: 0 };
  const status = u.status === 'busy' ? 'dnd' : (u.status || 'online');
  const toGo = Math.max(0, (p.neededForNext || 0) - (p.intoLevel || 0));
  let n = 0;
  // Rewards, Room vs Room and the Game Lounge live in the "Play & earn" block above the lists.
  const inPlay = new Set(['rewards', 'tournament', 'lounge']);
  const list = menuSections(u).map(([title, items], i) => [title, (i ? items : [['hub', 'home', 'Buzz Feed'], ...items]).filter(([go]) => !inPlay.has(go))]);
  const sections = list.map(([title, items]) => `
    <h4 class="sx-h">${title}</h4>
    <section class="sx-card">
      ${items.map(([go, ic, label, hint]) => `<button type="button" class="sx-row" data-go="${go}" style="--t:${SM_TINTS[n++ % SM_TINTS.length]}">
        <span class="sx-ic">${icon(ic, 20)}</span><span class="sx-tx"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>${go === 'notifications' && State.unread ? `<em class="sx-badge">${State.unread}</em>` : ''}<span class="sx-chev">›</span></button>`).join('')}
    </section>`).join('');

  const root = document.createElement('div');
  root.className = 'sm-root';
  root.innerHTML = `
    <div class="sm-backdrop" data-sm-close></div>
    <aside class="sm-panel sx-panel" role="dialog" aria-modal="true" aria-label="Menu">
      <header class="sx-head">
        <button type="button" class="sm-x" data-sm-close aria-label="Close menu">${icon('close', 18)}</button>
        <button type="button" class="sx-user" data-go="edit_profile">
          <span class="sx-av">${avatarHtml(u.avatar, u.username, 'lg', u.activeFrame)}</span>
          <span class="sx-who"><b>${esc(u.displayName || u.username)}</b><span class="sx-sub">${roleBadge(u)}<small>@${esc(u.username)}</small></span></span>
          <span class="sx-go">›</span>
        </button>
        <button type="button" class="sx-status" data-status-msg><i>${icon('comment', 18)}</i><span>${u.statusMessage ? esc(u.statusMessage) : '<em>Set a status message</em>'}</span><i>${icon('edit', 16)}</i></button>
        <div class="sx-moods">${SM_MOODS.map(([k, l, c]) => `<button type="button" data-mood="${k}" class="${status === k ? 'on' : ''}"><i style="background:${c}"></i>${l}</button>`).join('')}</div>
        <div class="sx-lvl"><span>${mascotHtml(p.level, 40)} Level ${p.level}</span><small>${toGo.toLocaleString('en-US')} XP to Lv ${p.level + 1}</small></div>
        <div class="sx-xp"><em style="width:${Math.max(3, p.percent || 0)}%"></em></div>
      </header>
      <nav class="sx-nav">
        <section class="sx-coin">
          <button type="button" class="sx-bal" data-go="wallet"><span class="sx-coinic"></span><span><small>Coin balance</small><b>${smCompact(u.mikCredit ?? 0)}</b></span><span class="sx-chev">›</span></button>
          <div class="sx-coin-btns"><button type="button" class="sx-buy" data-go="wallet">＋ Buy coins</button><button type="button" class="sx-store" data-go="market">${icon('store', 18)} Store</button></div>
          <button type="button" class="sx-spin" data-go="spin"><span class="sx-spinic">🎰</span><span class="sx-tx"><b>Daily lucky draw</b><small data-spin-sub>Your free spin is ready</small></span><span class="sx-chev">›</span></button>
        </section>
        <h4 class="sx-h">Play &amp; earn</h4>
        <section class="sx-play">
          <button type="button" class="sx-streak" data-go="rewards"><span class="sx-pic fire">${icon('flame', 20)}</span><span class="sx-tx"><b data-streak>Daily streak</b><small data-missions>Missions and bonuses</small></span><em data-claim></em><i class="sx-bar"><u data-bar></u></i></button>
          <button type="button" class="sx-tile gold" data-go="tournament"><span class="sx-pic">${icon('trophy', 20)}</span><b>Room vs Room</b><small data-tour>Weekly room battle</small></button>
          <button type="button" class="sx-tile violet" data-go="lounge"><span class="sx-pic">${icon('game', 20)}</span><b>Game Lounge</b><small>Crash · Duels · Clans</small></button>
        </section>
        ${sections}
      </nav>
      <footer class="sm-foot"><button type="button" class="sm-logout" data-go="logout">${icon('logout', 18)} Log out</button></footer>
    </aside>`;
  document.body.appendChild(root);
  requestAnimationFrame(() => root.classList.add('open'));

  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close(then) {
    root.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { root.remove(); if (then) then(); }, 220);
  }
  document.addEventListener('keydown', onKey);
  $$('[data-sm-close]', root).forEach((b) => (b.onclick = () => close()));
  $$('[data-go]', root).forEach((b) => (b.onclick = () => close(() => (menuActions[b.dataset.go] || (() => openTab(b.dataset.go)))())));

  // today's spin, streak and tournament state
  api.get('/store/rewards').then((d) => {
    const set = (sel, text) => { const n = $(sel, root); if (n) n.textContent = text; };
    set('[data-spin-sub]', d.spin?.claimed ? 'Claimed today · come back tomorrow' : 'Your free spin is ready');
    const done = d.missions.filter((m) => m.claimed || m.ready).length;
    set('[data-streak]', `${d.streak.days}-day streak`);
    set('[data-missions]', `${done} of ${d.missions.length} missions done`);
    set('[data-claim]', d.readyCount ? `Claim ${d.readyCount}` : '');
    const bar = $('[data-bar]', root);
    if (bar) bar.style.width = `${d.missions.length ? (done / d.missions.length) * 100 : 0}%`;
  }).catch(() => {});
  api.get('/community/tournament').then((t) => {
    const n = $('[data-tour]', root);
    if (n) n.textContent = t.rooms[0] ? `🥇 ${t.rooms[0].name} · ${timeLeft(t.endsAt)}` : timeLeft(t.endsAt);
  }).catch(() => {});

  $('[data-status-msg]', root).onclick = async () => {
    const v = prompt('Status message', State.me.statusMessage || '');
    if (v === null) return;
    try { await api.patch('/users/me/status', { status: State.me.status || 'online', statusMessage: v.trim().slice(0, 80) }); await refreshMe(); toast('Status message saved', 'ok'); close(() => openSideMenu()); } catch (e) { toast(e.message, 'err'); }
  };
  $$('[data-mood]', root).forEach((b) => (b.onclick = async () => {
    try {
      await api.patch('/users/me/status', { status: b.dataset.mood, statusMessage: State.me.statusMessage || '' });
      await refreshMe();
      $$('[data-mood]', root).forEach((x) => x.classList.toggle('on', x === b));
    } catch (e) { toast(e.message, 'err'); }
  }));

  // swipe left on the panel to close
  const panel = $('.sm-panel', root);
  let x0 = null;
  panel.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  panel.addEventListener('touchend', (e) => {
    if (x0 !== null && x0 - e.changedTouches[0].clientX > 70) close();
    x0 = null;
  }, { passive: true });
}

const TILE_COLORS = {
  home: '#3b82f6', peoples: '#06b6d4', leaderboard: '#f59e0b', tournament: '#ef4444', announcements: '#ec4899', notifications: '#8b5cf6',
  avatar_maker: '#d946ef', rewards: '#f97316', market: '#10b981', settings: '#64748b', help: '#0ea5e9', about: '#6366f1',
  apk: '#22c55e', invite: '#14b8a6', admin: '#dc2626',
};
const STATUS_HINT = {
  online: 'You show as online and can receive everything.',
  away: 'People who message you see a polite “I’m away” note.',
  dnd: 'Do Not Disturb: nobody can send you private messages.',
  offline: 'You appear offline but can still use the app.',
};
const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(n % 1e3 ? 1 : 0)}K` : String(n));

export function renderProfile(root) {
  const u = State.me;
  const p = u.progress || { level: u.level, percent: 0, intoLevel: 0, neededForNext: 100 };
  const status = u.status === 'busy' ? 'dnd' : (u.status || 'online');
  const modeColor = Object.fromEntries(STATUS_MODES.map(([k, , c]) => [k, c]));
  let n = 0;
  const tiles = menuSections(u).map(([title, items]) => `
    <h4 class="pf2-h">${title}</h4>
    <div class="pf2-grid">${items.map(([go, ic, label, hint]) => `
      <button type="button" class="pf2-tile" data-go="${go}" style="--tc:${TILE_COLORS[go] || '#64748b'};--i:${n++}">
        <span class="pf2-ti">${icon(ic, 22)}${go === 'notifications' && State.unread ? `<em>${State.unread > 99 ? '99+' : State.unread}</em>` : ''}</span>
        <b>${label}</b>${hint && go !== 'notifications' ? `<small>${hint}</small>` : ''}
      </button>`).join('')}</div>`).join('');

  root.innerHTML = `
    <div class="v2-page ui-page pf2">
      <section class="pf2-hero">
        <div class="pf2-cover" style="${coverStyle(u.username)}"><i></i><i></i><i></i></div>
        <div class="pf2-ava"><button type="button" data-go="edit_profile" aria-label="Edit profile">${avatarHtml(u.avatar, u.username, 'lg', u.activeFrame)}</button><span class="pf2-dot" data-dot style="background:${modeColor[status]}"></span></div>
        <h2>${esc(u.displayName || u.username)}</h2>
        <div class="pf2-handle">@${esc(u.username)} ${roleBadge(u, { full: true })}</div>
        <p class="pf2-sub">${esc(u.statusMessage || u.bio || 'Add a status below')}</p>
        <div class="pf-chips">${chips(u)}</div>
        <div class="pf2-actions">
          <button type="button" class="pf2-edit" data-go="edit_profile">${icon('edit', 17)} Edit profile</button>
          <button type="button" class="pf2-share" data-go="invite" aria-label="Copy invite link">${icon('link', 17)}</button>
        </div>
      </section>

      <section class="pf2-stats">
        <div class="pf2-stat"><span class="pf2-mas">${mascotHtml(p.level, 40)}</span><b>Lv ${p.level}</b><small>${Math.max(0, (p.neededForNext || 0) - (p.intoLevel || 0)).toLocaleString('en-US')} XP to go</small></div>
        <button type="button" class="pf2-stat pf2-coin" data-go="wallet"><span class="pf2-big">${icon('wallet', 22)}</span><b>${compact(u.mikCredit ?? 0)}</b><small>migCredit</small></button>
        <div class="pf2-stat"><span class="pf2-big">🔥</span><b>${u.loginStreak || 0}</b><small>day streak</small></div>
        <div class="pf2-stat"><span class="pf2-big">🎁</span><b>${compact(u.giftsReceived || 0)}</b><small>gifts</small></div>
      </section>
      <div class="pf2-xp"><i><em style="width:${Math.max(3, p.percent || 0)}%"></em></i></div>

      <section class="pf2-card">
        <h4 class="pf2-h" style="margin-top:0">Your status</h4>
        <div class="ui-seg">${STATUS_MODES.map(([k, l, c]) => `<button type="button" data-mood="${k}" class="${status === k ? 'on' : ''}"><i style="background:${c}"></i>${l}</button>`).join('')}</div>
        <p class="pf2-hint" data-hint>${STATUS_HINT[status]}</p>
        <div class="pf-moodedit"><input data-msg-in maxlength="100" placeholder="💬 Status message (shown when you are away)" value="${esc(u.statusMessage || '')}"/><button class="btn-primary btn-sm" data-msg-save>Save</button></div>
        <div class="pf-moodedit"><input data-mood-in maxlength="60" placeholder="🎧 Your mood or what you are listening to" value="${esc(State.me.mood || '')}"/><button class="btn-primary btn-sm" data-mood-save>Set</button></div>
      </section>

      <div class="pf-body" data-sections></div>

      ${tiles}
      <button type="button" class="pf2-logout" data-go="logout">${icon('logout', 18)} Log out</button>
    </div>`;

  const wire = (scope) => $$('[data-go]', scope).forEach((b) => (b.onclick = () => (menuActions[b.dataset.go] || (() => openTab(b.dataset.go)))()));
  wire(root);
  api.get(`/users/${u.id}`).then((data) => {
    const host = $('[data-sections]', root);
    if (!host) return;
    host.innerHTML = profileSections(data, { own: true });
    wire(host);
    host.insertAdjacentHTML('beforeend', profileExtrasSection());
    loadProfileExtras(host, u.id);
    loadProfilePosts(host, u.id, true);
  }).catch(() => {});
  $('[data-msg-save]', root)?.addEventListener('click', async () => {
    try { await api.patch('/users/me/status', { statusMessage: $('[data-msg-in]', root).value }); await refreshMe(); toast('Status message saved', 'ok'); } catch (e) { toast(e.message, 'err'); }
  });
  $('[data-mood-save]', root)?.addEventListener('click', async () => {
    try { const r = await api.put('/engage/mood', { mood: $('[data-mood-in]', root).value }); State.me.mood = r.mood; } catch (e) { toast(e.message, 'err'); }
  });
  $$('[data-mood]', root).forEach((b) => (b.onclick = async () => {
    try {
      await api.patch('/users/me/status', { status: b.dataset.mood, statusMessage: State.me.statusMessage || '' });
      await refreshMe();
      $$('[data-mood]', root).forEach((x) => x.classList.toggle('on', x === b));
      const k = b.dataset.mood;
      $('[data-hint]', root).textContent = STATUS_HINT[k] || '';
      $('[data-dot]', root).style.background = modeColor[k] || '#94a3b8';
    } catch (e) { toast(e.message, 'err'); }
  }));
}

const subHead = (title) => `<div class="ui-bar"><button type="button" data-back aria-label="Back">←</button><h2>${title}</h2></div>`;

export function renderEditProfile(root) {
  const u = State.me;
  root.innerHTML = `
    <div class="v2-page ui-page">
      ${subHead('Edit profile')}
      <div class="ui-card ui-pad ui-center">
        ${avatarHtml(u.avatar, u.username, 'lg', u.activeFrame)}
        <div class="ui-btns">
          <button type="button" class="ui-soft" data-cam>${icon('camera', 18)} Camera</button>
          <button type="button" class="ui-soft" data-gal>${icon('image', 18)} Gallery</button>
          <button type="button" class="ui-soft" data-maker>${icon('palette', 18)} Avatar maker</button>
        </div>
        <input type="file" accept="image/*" class="hidden" data-file/>
      </div>
      <div class="ui-card ui-pad">
        <div class="field"><label>Display name</label><input id="p-name" value="${esc(u.displayName)}" maxlength="40"/></div>
        <div class="field"><label>Status message</label><input id="p-stmsg" value="${esc(u.statusMessage || '')}" maxlength="80" placeholder="What's on your mind?"/></div>
        <div class="field"><label>Bio</label><textarea id="p-bio" rows="3" maxlength="280">${esc(u.bio)}</textarea></div>
        <div class="two-col">
          <div class="field"><label>Gender</label><select id="p-gender">${Object.entries(GENDER_OPTS).map(([v, l]) => `<option value="${v}" ${u.gender === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label>Date of birth</label><input id="p-dob" type="date" value="${esc(u.dob || '')}"/></div>
        </div>
        <div class="field"><label>Country ${u.country ? '🔒' : ''}</label><select id="p-country" ${u.country ? 'disabled' : ''}>${countryOptions(u.country || '')}</select>
          <small class="muted">${u.country ? 'Your country is locked and cannot be changed.' : 'Choose carefully — once saved, your country cannot be changed.'}</small></div>
        ${u.phone ? `<div class="field"><label>Phone 🔒</label><input value="${esc(u.phone)}" disabled/></div>` : ''}
        <button type="button" class="ui-primary" id="p-save">Save changes</button>
      </div>
      <h3 class="ui-label">Badges</h3>
      <div class="ui-card ui-pad" data-badges>Loading…</div>
    </div>`;

  $('[data-back]', root).onclick = () => Tabs.goBack();
  $('[data-maker]', root).onclick = () => openTab('avatar_maker');

  const upload = async (blob) => {
    if (!blob) return;
    try {
      toast('Uploading photo…', 'ok');
      const res = await api.post('/users/me/avatar-upload', { image: await fileToCompressedDataUrl(blob) });
      if (res.user) State.me = res.user;
      await refreshMe();
      renderEditProfile(root);
    } catch (e) { toast(e.message || 'Upload failed', 'err'); }
  };
  const file = $('[data-file]', root);
  file.onchange = () => upload(file.files?.[0]);
  $('[data-gal]', root).onclick = () => file.click();
  $('[data-cam]', root).onclick = async () => {
    const shot = await openCamera();
    if (!shot) return;
    const bytes = Uint8Array.from(atob(shot.split(',')[1]), (c) => c.charCodeAt(0));
    upload(new Blob([bytes], { type: 'image/jpeg' }));
  };

  $('#p-save', root).onclick = async () => {
    try {
      await api.patch('/users/me', {
        displayName: $('#p-name', root).value,
        bio: $('#p-bio', root).value,
        gender: $('#p-gender', root).value,
        dob: $('#p-dob', root).value,
        country: $('#p-country', root).disabled ? undefined : $('#p-country', root).value,
      });
      await api.patch('/users/me/status', { status: State.me.status || 'online', statusMessage: $('#p-stmsg', root).value.trim() });
      await refreshMe();
      toast('Profile saved', 'ok');
      Tabs.goBack();
    } catch (e) { toast(e.message, 'err'); }
  };

  api.get(`/users/${u.id}`).then(({ achievements }) => {
    $('[data-badges]', root).innerHTML = achievements?.length
      ? achievements.map((a) => `<span class="ach-chip">${a.icon} ${esc(a.name)}</span>`).join('')
      : '<span class="muted">Chat and play games to earn badges.</span>';
  }).catch(() => {});
}

export async function renderVisitors(root) {
  root.innerHTML = `<div class="v2-page ui-page">${subHead('Profile visitors')}<div class="ui-card" data-list><div class="ui-pad">Loading…</div></div></div>`;
  $('[data-back]', root).onclick = () => Tabs.goBack();
  const list = $('[data-list]', root);
  try {
    const { visitors } = await api.get('/users/me/visitors');
    list.innerHTML = visitors.length
      ? visitors.map((v) => `<button type="button" class="ui-row" data-vis="${v.id}">
          ${avatarHtml(v.avatar, v.username, 'sm', v.activeFrame)}
          <span class="ui-row-main"><b>@${esc(v.username)}</b><small>${mascotHtml(v.level, 18)} Level ${v.level} · ${esc(timeAgo(v.viewedAt))}</small></span><span class="ui-chev">›</span></button>`).join('')
      : '<div class="ui-pad muted">No visitors yet.</div>';
    $$('[data-vis]', list).forEach((b) => (b.onclick = () => viewUser(Number(b.dataset.vis))));
  } catch (e) { list.innerHTML = `<div class="ui-pad muted">${esc(e.message)}</div>`; }
}

export function promptCompleteProfile() {
  // Lightweight non-blocking nudge via toast so users aren't trapped by an annoying modal.
  toast('Tip: Upload your photo & set your details in My Profile!', 'ok');
}
