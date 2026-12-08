// Interactive MigX-style Profile:
// - Gallery / Camera Photo Upload (replaces Custom Image URL)
// - Interactive Mood/Status chips, Bio, Stats, Achievements & Footprints
// - Wallet: Peer-to-peer Coin Transfer + 4-6 Digit Transfer PIN Protection
// - Appearance Switcher (Light / Night / Auto) + Change Password
import { api } from '../api.js';
import { State, refreshMe, openTab, logout } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, roleBadge, toast, timeAgo } from '../ui.js';
import { countryOptions } from '../countries.js';
import { themeSwitcherHtml, bindThemeSwitcher } from '../theme.js';
import { viewUser } from './usermodal.js';

const GENDER_OPTS = { '': '— select —', male: 'Male', female: 'Female', other: 'Other', prefer_not: 'Prefer not to say' };
const STATUS_MODES = [
  ['online', '🟢', 'Online'],
  ['away', '🟡', 'Away'],
  ['busy', '🔴', 'Busy'],
  ['dnd', '⛔', 'Do Not Disturb'],
];

let activeSub = 'overview';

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

export async function renderProfile(root) {
  const u = State.me;
  const p = u.progress || { level: u.level, percent: 0, intoLevel: 0, neededForNext: 100 };

  root.innerHTML = `
    <div class="view-head">
      <button class="v2-inline-back" id="pf-back" aria-label="Back">←</button>
      <h2>My Profile</h2>
      <div class="sub">@${esc(u.username)} · Level ${u.level}</div>
      <span class="spacer"></span>
      <button class="btn-ghost btn-sm" id="pf-logout">Log out</button>
    </div>
    <div class="view-body">
      <!-- Interactive MigX-Style Profile Cover & Hero -->
      <div class="card pf-hero-card">
        <div class="pf-cover">
          <div class="pf-cover-badges">
            ${roleBadge(u, { full: true })}
            <span class="pf-credit-pill">💳 ${(u.mikCredit ?? 0).toLocaleString()} migCredit</span>
          </div>
        </div>
        <div class="pf-hero-body">
          <div class="pf-ava-col">
            <div class="pf-ava-wrap" id="pf-ava-preview" title="Tap to upload photo">
              ${avatarHtml(u.avatar, u.username, 'lg', u.activeFrame)}
              <span class="pf-ava-cam">📷</span>
            </div>
            <div class="flex" style="gap:6px;margin-top:6px;flex-wrap:wrap;justify-content:center">
              <button class="btn-cyan btn-sm" id="pf-upload-gallery">🖼️ Gallery</button>
              <button class="btn-ghost btn-sm" id="pf-upload-camera">📸 Camera</button>
              <button class="btn-ghost btn-sm" id="pf-open-maker">🎨 Chibi</button>
            </div>
            <input type="file" id="pf-file-gallery" accept="image/*" class="hidden"/>
            <input type="file" id="pf-file-camera" accept="image/*" capture="user" class="hidden"/>
          </div>
          <div class="pf-identity">
            <h3 class="pf-name">${esc(u.displayName || u.username)} <span class="muted" style="font-size:13px">@${esc(u.username)}</span></h3>
            <div class="pf-bio">${u.bio ? esc(u.bio) : '<span class="muted">Tap Edit below to add a bio…</span>'}</div>
            <div class="pf-mood-row">
              ${STATUS_MODES.map(([k, ic, lbl]) => `
                <button class="pf-mood-chip ${u.status === k ? 'active' : ''}" data-mood="${k}">${ic} ${lbl}</button>`).join('')}
            </div>
            <div class="pf-xp-row">
              <span>Level <b>${p.level}</b></span>
              <span class="muted">${p.intoLevel} / ${p.neededForNext} XP (${p.percent}%)</span>
            </div>
            <div class="xp-bar"><div class="xp-fill" style="width:${p.percent}%"></div></div>
          </div>
        </div>
        <div class="pf-stats-strip">
          <div class="pf-stat"><b>${u.level}</b><span>Level</span></div>
          <div class="pf-stat"><b>${u.footprints ?? 0}</b><span>Visitors</span></div>
          <div class="pf-stat"><b>${u.giftsReceived ?? 0}</b><span>Gifts</span></div>
          <div class="pf-stat"><b>${u.loginStreak ?? 0}d</b><span>Streak</span></div>
          <div class="pf-stat"><b>${u.hasTransferPin ? '🔒 ON' : '🔓 OFF'}</b><span>PIN Lock</span></div>
        </div>
      </div>

      <!-- Inner Interactive Profile Tabs -->
      <div class="pf-tabs">
        <button class="pf-tab ${activeSub === 'overview' ? 'active' : ''}" data-pftab="overview">👤 Profile &amp; Badges</button>
        <button class="pf-tab ${activeSub === 'wallet' ? 'active' : ''}" data-pftab="wallet">💳 Wallet &amp; PIN</button>
        <button class="pf-tab ${activeSub === 'visitors' ? 'active' : ''}" data-pftab="visitors">👣 Visitors</button>
        <button class="pf-tab ${activeSub === 'settings' ? 'active' : ''}" data-pftab="settings">⚙️ Appearance &amp; Security</button>
      </div>

      <div id="pf-panel"></div>
    </div>`;

  $('#pf-back', root).onclick = () => Tabs.goBack();
  $('#pf-logout', root).onclick = () => logout();
  $('#pf-open-maker', root).onclick = () => openTab('avatar_maker');

  // Wire Gallery & Camera Photo Uploaders
  const galInput = $('#pf-file-gallery', root);
  const camInput = $('#pf-file-camera', root);
  $('#pf-upload-gallery', root).onclick = () => galInput.click();
  $('#pf-ava-preview', root).onclick = () => galInput.click();
  $('#pf-upload-camera', root).onclick = () => camInput.click();

  const handlePhotoPick = async (file) => {
    if (!file) return;
    try {
      toast('Uploading photo…', 'ok');
      const dataUrl = await fileToCompressedDataUrl(file);
      const res = await api.post('/users/me/avatar-upload', { image: dataUrl });
      if (res.user) State.me = res.user;
      await refreshMe();
      toast('Profile photo updated!', 'ok');
      renderProfile(root);
    } catch (e) {
      toast(e.message || 'Upload failed', 'err');
    }
  };
  galInput.onchange = (e) => handlePhotoPick(e.target.files?.[0]);
  camInput.onchange = (e) => handlePhotoPick(e.target.files?.[0]);

  // Interactive Mood Switcher
  $$('[data-mood]', root).forEach((b) => (b.onclick = async () => {
    try {
      await api.patch('/users/me/status', { status: b.dataset.mood, statusMessage: State.me.statusMessage || '' });
      await refreshMe();
      $$('[data-mood]', root).forEach((x) => x.classList.toggle('active', x.dataset.mood === b.dataset.mood));
      toast(`Status set to ${b.dataset.mood}`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }));

  $$('[data-pftab]', root).forEach((b) => (b.onclick = () => {
    activeSub = b.dataset.pftab;
    $$('[data-pftab]', root).forEach((x) => x.classList.toggle('active', x.dataset.pftab === activeSub));
    paintSubPanel($('#pf-panel', root), root);
  }));

  paintSubPanel($('#pf-panel', root), root);
}

async function paintSubPanel(panel, root) {
  const u = State.me;
  if (activeSub === 'overview') {
    panel.innerHTML = `
      <div class="two-col">
        <div class="card">
          <h3>Edit Details</h3>
          <div class="field"><label>Display Name</label><input id="p-name" value="${esc(u.displayName)}" maxlength="40"/></div>
          <div class="field"><label>Status Message</label><input id="p-stmsg" value="${esc(u.statusMessage || '')}" maxlength="80" placeholder="What's on your mind?"/></div>
          <div class="field"><label>Bio</label><textarea id="p-bio" rows="3" maxlength="280">${esc(u.bio)}</textarea></div>
          <div class="two-col" style="gap:10px">
            <div class="field"><label>Gender</label>
              <select id="p-gender">${Object.entries(GENDER_OPTS).map(([v, l]) => `<option value="${v}" ${u.gender === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            </div>
            <div class="field"><label>Date of Birth</label><input id="p-dob" type="date" value="${esc(u.dob || '')}"/></div>
          </div>
          <div class="field"><label>Country</label><select id="p-country">${countryOptions(u.country || '')}</select></div>
          <button class="btn-primary" id="p-save" style="width:100%">Save Profile</button>
        </div>

        <div class="card">
          <h3>Unlocks &amp; Achievements</h3>
          <div id="pf-unlocks" style="margin-bottom:14px"></div>
          <h4 style="margin:0 0 8px">Earned Badges</h4>
          <div id="pf-achs" class="flex" style="flex-wrap:wrap;gap:6px"><span class="muted">Loading…</span></div>
        </div>
      </div>`;

    const unlocks = [
      ['📷', 'Gallery & Camera Profile Photo', true, 'Available'],
      ['🏛️', 'Create Public Chatrooms', u.unlocks?.canCreateRoom, 'Level 3'],
      ['🔒', 'Create Private Invite-Only Rooms', u.unlocks?.canCreatePrivateRoom, 'Level 20'],
    ];
    $('#pf-unlocks', panel).innerHTML = unlocks.map(([ic, label, on, req]) => `
      <div class="row-between" style="padding:7px 0;border-bottom:1px solid var(--border)">
        <span>${ic} ${label}</span>
        <span class="${on ? 'pill-ok' : 'muted'}" style="font-size:11.5px;font-weight:700">${on ? 'Unlocked' : '🔒 ' + req}</span>
      </div>`).join('');

    $('#p-save', panel).onclick = async () => {
      try {
        await api.patch('/users/me', {
          displayName: $('#p-name', panel).value,
          bio: $('#p-bio', panel).value,
          gender: $('#p-gender', panel).value,
          dob: $('#p-dob', panel).value,
          country: $('#p-country', panel).value,
        });
        await api.patch('/users/me/status', {
          status: State.me.status || 'online',
          statusMessage: $('#p-stmsg', panel).value.trim(),
        });
        await refreshMe();
        toast('Profile updated!', 'ok');
        renderProfile(root);
      } catch (e) { toast(e.message, 'err'); }
    };

    try {
      const { achievements } = await api.get(`/users/${u.id}`);
      $('#pf-achs', panel).innerHTML = achievements?.length
        ? achievements.map((a) => `<span class="ach-chip">${a.icon} ${esc(a.name)}</span>`).join('')
        : '<span class="muted">No achievements yet — chat and play games to earn badges!</span>';
    } catch {}
    return;
  }

  if (activeSub === 'wallet') {
    panel.innerHTML = '<div class="card"><div class="muted">Loading wallet &amp; PIN status…</div></div>';
    try {
      const [lim, hist] = await Promise.all([api.get('/credits/limit'), api.get('/credits/history')]);
      const hasPin = Boolean(lim.hasPin ?? u.hasTransferPin);
      panel.innerHTML = `
        <div class="two-col">
          <div class="card">
            <h3>💸 Transfer Coins (migCredit)</h3>
            <div class="muted" style="font-size:12.5px;margin-bottom:10px">
              Balance: <b>💳 ${(u.mikCredit ?? 0).toLocaleString()}</b> ·
              ${lim.unlimited ? 'Unlimited daily transfers' : `Daily limit: <b>${lim.left}/${lim.dailyLimit}</b> left today`}
            </div>
            <div class="field"><label>Recipient Username</label><input id="tx-to" placeholder="@username"/></div>
            <div class="field"><label>Amount (migCredit)</label><input id="tx-amt" type="number" min="1" placeholder="100"/></div>
            ${hasPin ? `<div class="field"><label>🔒 Transfer PIN (4–6 digits)</label><input id="tx-pin" type="password" inputmode="numeric" maxlength="6" placeholder="Enter your Transfer PIN"/></div>` : ''}
            <button class="btn-primary" id="tx-send" style="width:100%">Send Coins</button>
          </div>

          <div class="card">
            <h3>🔒 Transfer PIN Protection</h3>
            <div class="muted" style="font-size:12.5px;margin-bottom:10px">
              Status: <b style="color:${hasPin ? 'var(--ok)' : 'var(--brand-2)'}">${hasPin ? 'Enabled (PIN required to send coins)' : 'Disabled (recommended to enable)'}</b>
            </div>
            ${hasPin ? `<div class="field"><label>Current PIN or Account Password</label><input id="pin-cur" type="password" placeholder="Verify current PIN or password"/></div>` : `<div class="field"><label>Account Password (optional verify)</label><input id="pin-cur" type="password" placeholder="Optional"/></div>`}
            <div class="field"><label>${hasPin ? 'New Transfer PIN (4–6 digits)' : 'Set Transfer PIN (4–6 digits)'}</label><input id="pin-new" type="password" inputmode="numeric" maxlength="6" placeholder="e.g. 1234"/></div>
            <div class="flex" style="gap:8px">
              <button class="btn-cyan" id="pin-save" style="flex:1">${hasPin ? 'Update PIN' : 'Enable PIN Lock'}</button>
              ${hasPin ? `<button class="btn-danger" id="pin-disable">Disable PIN</button>` : ''}
            </div>
          </div>
        </div>

        <div class="card" style="margin-top:12px">
          <h3>📒 Recent Coin Activity</h3>
          ${hist.history?.length ? hist.history.slice(0, 15).map((h) => `
            <div class="row-between" style="padding:7px 0;border-bottom:1px solid var(--border);font-size:13px">
              <span>${esc(h.reason || 'activity')}</span>
              <b style="color:${h.amount >= 0 ? 'var(--ok)' : 'var(--danger)'}">${h.amount >= 0 ? '+' : ''}${h.amount}</b>
            </div>`).join('') : '<div class="muted">No transactions yet.</div>'}
        </div>`;

      $('#tx-send', panel).onclick = async () => {
        try {
          await api.post('/credits/transfer', {
            to: $('#tx-to', panel).value.trim(),
            amount: Number($('#tx-amt', panel).value),
            pin: $('#tx-pin', panel)?.value || '',
          });
          await refreshMe();
          toast('Coins transferred!', 'ok');
          renderProfile(root);
        } catch (e) { toast(e.message, 'err'); }
      };

      $('#pin-save', panel).onclick = async () => {
        try {
          const cur = $('#pin-cur', panel).value.trim();
          const nextPin = $('#pin-new', panel).value.trim();
          const body = { pin: nextPin };
          if (cur) {
            if (/^\d{4,6}$/.test(cur) && hasPin) body.currentPin = cur;
            else body.currentPassword = cur;
          }
          await api.post('/credits/pin', body);
          await refreshMe();
          toast('Transfer PIN protection enabled!', 'ok');
          renderProfile(root);
        } catch (e) { toast(e.message, 'err'); }
      };

      const disBtn = $('#pin-disable', panel);
      if (disBtn) {
        disBtn.onclick = async () => {
          const cur = $('#pin-cur', panel).value.trim();
          if (!cur) return toast('Enter your current PIN or password first', 'err');
          try {
            const body = { disable: true };
            if (/^\d{4,6}$/.test(cur)) body.currentPin = cur;
            else body.currentPassword = cur;
            await api.post('/credits/pin', body);
            await refreshMe();
            toast('Transfer PIN disabled', 'ok');
            renderProfile(root);
          } catch (e) { toast(e.message, 'err'); }
        };
      }
    } catch (e) { panel.innerHTML = `<div class="card"><div class="muted">${esc(e.message)}</div></div>`; }
    return;
  }

  if (activeSub === 'visitors') {
    panel.innerHTML = '<div class="card"><div class="muted">Loading profile visitors…</div></div>';
    try {
      const { visitors } = await api.get('/users/me/visitors');
      panel.innerHTML = `<div class="card">
        <h3>👣 Recent Profile Visitors (${visitors.length})</h3>
        ${visitors.length ? visitors.map((v) => `
          <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border);cursor:pointer" data-vis="${v.id}">
            <div class="flex" style="gap:10px">
              ${avatarHtml(v.avatar, v.username, 'sm', v.activeFrame)}
              <div>
                <b>@${esc(v.username)}</b> <span class="lvl-pill">Lv.${v.level}</span>
                <div class="muted" style="font-size:11.5px">Visited ${esc(timeAgo(v.viewedAt))}</div>
              </div>
            </div>
            <span class="muted">›</span>
          </div>`).join('') : '<div class="muted">No visitors yet — hang out in chatrooms!</div>'}
      </div>`;
      $$('[data-vis]', panel).forEach((row) => (row.onclick = () => viewUser(Number(row.dataset.vis))));
    } catch (e) { panel.innerHTML = `<div class="card"><div class="muted">${esc(e.message)}</div></div>`; }
    return;
  }

  // Settings: Appearance (Light / Night / Auto) + Change Password
  panel.innerHTML = `
    <div class="two-col">
      <div class="card">
        <h3>🎨 Appearance</h3>
        <div class="muted" style="font-size:12.5px;margin-bottom:12px">Choose Light, Night (sleek dark slate), or Auto to match your device theme across all chatrooms, games, and screens.</div>
        ${themeSwitcherHtml(false)}
      </div>

      <div class="card">
        <h3>🔑 Change Password</h3>
        <div class="field"><label>Current Password</label><input id="pw-cur" type="password"/></div>
        <div class="field"><label>New Password (min 6)</label><input id="pw-new" type="password"/></div>
        <button class="btn-primary" id="pw-save" style="width:100%">Update Password</button>
      </div>
    </div>`;

  bindThemeSwitcher(panel);
  $('#pw-save', panel).onclick = async () => {
    try {
      await api.patch('/users/me/password', {
        currentPassword: $('#pw-cur', panel).value,
        newPassword: $('#pw-new', panel).value,
      });
      toast('Password updated — please log in again.', 'ok');
      setTimeout(() => logout(), 700);
    } catch (e) { toast(e.message, 'err'); }
  };
}

export function promptCompleteProfile() {
  // Lightweight non-blocking nudge via toast so users aren't trapped by an annoying modal.
  toast('Tip: Upload your photo & set your details in My Profile!', 'ok');
}
