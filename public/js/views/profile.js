// The "Me" tab (everything about your account, each thing listed once), plus Edit profile and Visitors.
import { icon } from '../icons.js';
import { api } from '../api.js';
import { State, refreshMe, openTab, logout } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, roleBadge, toast, timeAgo } from '../ui.js';
import { countryOptions } from '../countries.js';
import { openCamera } from '../camera.js';
import { viewUser } from './usermodal.js';
import { chips, coverStyle, profileSections } from '../profile-sections.js';

const GENDER_OPTS = { '': '— select —', male: 'Male', female: 'Female', other: 'Other', prefer_not: 'Prefer not to say' };
const STATUS_MODES = [['online', 'Online', '#22c55e'], ['away', 'Away', '#f59e0b'], ['dnd', 'Busy', '#ef4444'], ['offline', 'Invisible', '#94a3b8']];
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

const row = (go, ic, label, hint = '') => `<button type="button" class="ui-row" data-go="${go}">
  <span class="ui-row-ic">${icon(ic, 20)}</span><span class="ui-row-main"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span><span class="ui-chev">›</span></button>`;

const group = (title, rows) => `<h3 class="ui-label">${title}</h3><div class="ui-card">${rows.join('')}</div>`;

export function renderProfile(root) {
  const u = State.me;
  const p = u.progress || { level: u.level, percent: 0, intoLevel: 0, neededForNext: 100 };
  const status = u.status === 'busy' ? 'dnd' : (u.status || 'online');

  root.innerHTML = `
    <div class="v2-page ui-page">
      <section class="ui-me pf-me">
        <div class="pf-cover" style="${coverStyle(u.username)}"></div>
        <div class="ui-me-top">
          <button type="button" class="ui-me-ava" data-go="edit_profile" aria-label="Edit profile">${avatarHtml(u.avatar, u.username, 'lg', u.activeFrame)}</button>
          <div class="ui-me-id">
            <h2>${esc(u.displayName || u.username)}</h2>
            <div>@${esc(u.username)} ${roleBadge(u, { full: true })}</div>
            <p>${esc(u.statusMessage || u.bio || 'Add a status in Edit profile')}</p>
          </div>
        </div>
        <div class="ui-xp"><span>Level ${p.level}</span><i><em style="width:${Math.max(3, p.percent || 0)}%"></em></i><span>${Math.max(0, (p.neededForNext || 0) - (p.intoLevel || 0)).toLocaleString()} XP to go</span></div>
        <div class="pf-chips">${chips(u)}</div>
        ${u.bio && u.statusMessage ? `<p class="pf-bio">${esc(u.bio)}</p>` : ''}
        <button type="button" class="pf-wallet" data-go="wallet"><span>migCredit balance</span><b>${(u.mikCredit ?? 0).toLocaleString('en-US')}</b><i>Wallet ›</i></button>
        <button type="button" class="ui-primary" data-go="edit_profile">${icon('edit', 18)} Edit profile</button>
      </section>

      <div class="ui-seg">${STATUS_MODES.map(([k, l, c]) => `<button type="button" data-mood="${k}" class="${status === k ? 'on' : ''}"><i style="background:${c}"></i>${l}</button>`).join('')}</div>
      <div class="pf-body" data-sections></div>

      ${group('Social', [
        row('home', 'friends', 'Friends'),
        row('peoples', 'globe', 'Discover people', 'Most active right now'),
        row('leaderboard', 'trophy', 'Leaderboards'),
        row('tournament', 'swords', 'Room tournament', 'Weekly room vs room'),
        row('announcements', 'megaphone', 'Announcements'),
      ])}
      ${group('Style', [row('avatar_maker', 'palette', 'Avatar maker'), row('market', 'store', 'Store', 'Frames, emotes and rewards')])}
      ${group('App', [
        row('settings', 'settings', 'Settings', 'Appearance, privacy, MPIN, password'),
        row('help', 'help', 'Help & support'),
        row('about', 'scroll', 'About & legal'),
        row('apk', 'phone', 'Get the Android app', State.release?.version ? `v${esc(State.release.version)}` : ''),
        row('invite', 'link', 'Copy invite link'),
        ...(STAFF.includes(u.role) ? [row('admin', 'shield', 'Admin panel')] : []),
      ])}
      <button type="button" class="ui-logout" data-go="logout">${icon('logout', 18)} Log out</button>
    </div>`;

  const actions = {
    apk: () => { location.href = '/api/releases/download/latest'; },
    admin: () => { location.href = '/admin'; },
    logout: () => logout(),
    invite: async () => {
      try { await navigator.clipboard.writeText(location.origin); toast('Invite link copied', 'ok'); }
      catch { toast(location.origin, 'ok'); }
    },
  };
  const wire = (scope) => $$('[data-go]', scope).forEach((b) => (b.onclick = () => (actions[b.dataset.go] || (() => openTab(b.dataset.go)))()));
  wire(root);
  api.get(`/users/${u.id}`).then((data) => {
    const host = $('[data-sections]', root);
    if (!host) return;
    host.innerHTML = profileSections(data, { own: true });
    wire(host);
  }).catch(() => {});
  $$('[data-mood]', root).forEach((b) => (b.onclick = async () => {
    try {
      await api.patch('/users/me/status', { status: b.dataset.mood, statusMessage: State.me.statusMessage || '' });
      await refreshMe();
      $$('[data-mood]', root).forEach((x) => x.classList.toggle('on', x === b));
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
        <div class="field"><label>Country</label><select id="p-country">${countryOptions(u.country || '')}</select></div>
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
        country: $('#p-country', root).value,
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
          <span class="ui-row-main"><b>@${esc(v.username)}</b><small>Level ${v.level} · ${esc(timeAgo(v.viewedAt))}</small></span><span class="ui-chev">›</span></button>`).join('')
      : '<div class="ui-pad muted">No visitors yet.</div>';
    $$('[data-vis]', list).forEach((b) => (b.onclick = () => viewUser(Number(b.dataset.vis))));
  } catch (e) { list.innerHTML = `<div class="ui-pad muted">${esc(e.message)}</div>`; }
}

export function promptCompleteProfile() {
  // Lightweight non-blocking nudge via toast so users aren't trapped by an annoying modal.
  toast('Tip: Upload your photo & set your details in My Profile!', 'ok');
}
