// Slide-Out Profile & Navigation Drawer (mig33 theme).
import { icon } from './icons.js';
import { api } from './api.js';
import { State, openTab, logout } from './app.js';
import { focusStoreRewardsTab } from './views/market.js';
import { $, $$, esc, avatarHtml, eggSvg } from './ui.js';

let rewardsCache = null;

export function openDrawer() {
  renderDrawer();
  const d = $('#nav-drawer');
  const b = $('#drawer-backdrop');
  if (!d || !b) return;
  b.classList.remove('hidden');
  d.classList.add('open');
  d.setAttribute('aria-hidden', 'false');
}

export function closeDrawer() {
  const d = $('#nav-drawer');
  const b = $('#drawer-backdrop');
  if (!d || !b) return;
  d.classList.remove('open');
  d.setAttribute('aria-hidden', 'true');
  b.classList.add('hidden');
}

function roleCircle(role) {
  if (role === 'super_admin') return '<span class="drw-rc" style="background:#4cbb17">S</span>';
  if (role === 'platform_admin' || role === 'admin') return '<span class="drw-rc" style="background:#f59e0b">A</span>';
  if (role === 'staff') return '<span class="drw-rc" style="background:#10b981">S</span>';
  if (role === 'moderator') return '<span class="drw-rc" style="background:#8b5cf6">M</span>';
  return '<span class="drw-rc" style="background:#0ea5e9">U</span>';
}

export function renderDrawer() {
  const host = $('#nav-drawer');
  if (!host || !State.me) return;
  const u = State.me;
  const p = u.progress || { level: u.level || 1, percent: 0, intoLevel: 0, neededForNext: 100 };
  const xpLeft = Math.max(0, (p.neededForNext || 100) - (p.intoLevel || 0));
  const curStatus = u.status === 'busy' ? 'dnd' : (u.status || 'online');
  const isStaff = ['super_admin', 'platform_admin', 'admin', 'staff', 'moderator'].includes(u.role);

  const statuses = [
    ['online', 'Online', '#22c55e'],
    ['dnd', 'DND', '#ef4444'],
    ['away', 'Away', '#f59e0b'],
    ['offline', 'Offline', '#94a3b8'],
  ];
  const rw = rewardsCache;
  const rwPct = rw ? Math.min(100, Math.round(((rw.dailyClaimed || 0) / Math.max(1, rw.dailyMax || 1000000)) * 100)) : 0;
  const rwReadyCount = rw
    ? ((rw.missions || []).filter((m) => m.ready).length + (rw.streak && !rw.streak.claimed ? 1 : 0) + (rw.milestones || []).filter((m) => m.ready).length)
    : 0;

  host.innerHTML = `
    <div class="drw-head">
      <div class="drw-profile-row" id="drw-open-profile">
        <div class="drw-ava-wrap">
          ${avatarHtml(u.avatar, u.username, 'md', u.activeFrame)}
          <span class="st-dot ${esc(curStatus)}"></span>
        </div>
        <div class="drw-user-meta">
          <div class="drw-disp">${esc(u.displayName || u.username)}</div>
          <div class="drw-uname">${roleCircle(u.role)} <span>@${esc(u.username)}</span></div>
        </div>
        <span class="drw-chev">›</span>
      </div>

      <div class="drw-status-pill">
        <span class="drw-sp-ic">${icon('chats', 18)}</span>
        <input id="drw-status-input" maxlength="100" value="${esc(u.statusMessage || '')}" placeholder="Set a status message"/>
        <button id="drw-status-save" class="drw-sp-edit" title="Save status">${icon('edit', 16)}</button>
      </div>

      <div class="drw-presence-bar">
        ${statuses.map(([k, lbl, col]) => `
          <button type="button" class="drw-pres-btn ${curStatus === k ? 'active' : ''}" data-pres="${k}">
            <span class="drw-pres-dot" style="background:${col}"></span>${lbl}
          </button>`).join('')}
      </div>

      <div class="drw-lvl-row">
        <span class="drw-lvl-left"><span class="drw-egg">${eggSvg()}</span> <b>Level ${p.level}</b></span>
        <span class="drw-lvl-right">${xpLeft.toLocaleString()} XP to Lv ${p.level + 1}</span>
      </div>
      <div class="drw-xp-track"><div class="drw-xp-fill" style="width:${Math.max(4, p.percent || 0)}%"></div></div>

      <button type="button" class="drw-rw-box" id="drw-daily-rw">
        <div class="drw-rw-top">
          <span>Daily Rewards${rw?.streak?.days ? ` · 🔥 ${rw.streak.days}d` : ''}</span>
          <b id="drw-rw-lbl">${rw ? (rwReadyCount > 0 ? `${rwReadyCount} Ready!` : `${(rw.dailyClaimed || 0).toLocaleString()} / ${(rw.dailyMax || 1000000).toLocaleString()}`) : 'Loading…'}</b>
        </div>
        <div class="drw-xp-track"><div class="drw-rw-fill" id="drw-rw-fill" style="width:${Math.max(4, rwPct)}%"></div></div>
      </button>
    </div>

    <div class="drw-body">
      <div class="drw-card">
        <button class="drw-item" data-go="market">
          <span class="drw-ic" style="background:#0ea5e9">${icon('store')}</span>
          <span class="drw-lbl">Store &amp; Rewards</span>
          <span class="drw-credit-pill">💳 ${(u.mikCredit ?? 0).toLocaleString()}</span>
        </button>
        <button class="drw-item" data-go="avatar_maker">
          <span class="drw-ic" style="background:#f97316">${icon('palette')}</span>
          <span class="drw-lbl">Avatar Maker</span>
        </button>
        <button class="drw-item" data-go="peoples">
          <span class="drw-ic" style="background:#3b82f6">${icon('friends')}</span>
          <span class="drw-lbl">Peoples</span>
        </button>
        <button class="drw-item" data-go="leaderboard">
          <span class="drw-ic" style="background:#f59e0b">${icon('trophy')}</span>
          <span class="drw-lbl">Leaderboards</span>
        </button>
        <button class="drw-item" data-go="announcements">
          <span class="drw-ic" style="background:#14b8a6">${icon('megaphone')}</span>
          <span class="drw-lbl">Announcements</span>
        </button>
      </div>

      <div class="drw-sec-lbl">YOU</div>
      <div class="drw-card">
        <button class="drw-item" data-go="profile">
          <span class="drw-ic" style="background:#6366f1">${icon('user')}</span>
          <span class="drw-lbl">My Profile</span>
        </button>
        <button class="drw-item" data-go="transfer">
          <span class="drw-ic" style="background:#10b981">${icon('wallet')}</span>
          <span class="drw-lbl">Transfer Credits</span>
          <span class="drw-credit-pill">MPIN</span>
        </button>
        ${isStaff ? `
        <a class="drw-item" href="/admin" style="text-decoration:none">
          <span class="drw-ic" style="background:#4cbb17">${icon('shield')}</span>
          <span class="drw-lbl">Super Admin Panel</span>
        </a>` : ''}
      </div>

      <div class="drw-sec-lbl">HELP &amp; SETTINGS</div>
      <div class="drw-card">
        <button class="drw-item" data-go="settings">
          <span class="drw-ic" style="background:#64748b">${icon('settings')}</span>
          <span class="drw-lbl">Settings</span>
        </button>
        <button class="drw-item" data-go="help">
          <span class="drw-ic" style="background:#0ea5e9">${icon('help')}</span>
          <span class="drw-lbl">Help &amp; Support</span>
        </button>
        <button class="drw-item" data-go="about">
          <span class="drw-ic" style="background:#94a3b8">${icon('scroll')}</span>
          <span class="drw-lbl">About</span>
        </button>
      </div>

      <div class="drw-social-row">
        <a class="drw-soc-btn" href="/api/releases/download/latest" download title="Download Android APK">${icon('phone')}</a>
        <button class="drw-soc-btn" id="drw-copy-link" title="Copy mig33 invite link">${icon('link')}</button>
        <button class="drw-soc-btn" data-go="buzz" title="Live Buzz">${icon('buzz')}</button>
      </div>

      <button class="drw-logout-btn" id="drw-logout">↪ Log out</button>
    </div>
  `;

  $('#drw-open-profile', host).onclick = () => { closeDrawer(); openTab('profile'); };
  const rwBox = $('#drw-daily-rw', host);
  if (rwBox) {
    rwBox.onclick = () => {
      focusStoreRewardsTab();
      closeDrawer();
      openTab('market');
    };
  }
  api.get('/store/rewards').then((data) => {
    rewardsCache = data;
    const lbl = $('#drw-rw-lbl', host);
    const fill = $('#drw-rw-fill', host);
    if (!lbl || !fill || !host.isConnected) return;
    const pct = Math.min(100, Math.round(((data.dailyClaimed || 0) / Math.max(1, data.dailyMax || 1000000)) * 100));
    const readyCount =
      (data.missions || []).filter((m) => m.ready).length +
      (data.streak && !data.streak.claimed ? 1 : 0) +
      (data.milestones || []).filter((m) => m.ready).length;
    lbl.textContent = readyCount > 0
      ? `${readyCount} Ready!`
      : `${(data.dailyClaimed || 0).toLocaleString()} / ${(data.dailyMax || 1000000).toLocaleString()}`;
    fill.style.width = `${Math.max(4, pct)}%`;
  }).catch(() => {});

  $$('[data-go]', host).forEach((b) => (b.onclick = () => { closeDrawer(); openTab(b.dataset.go); }));
  $('#drw-logout', host).onclick = () => { closeDrawer(); logout(); };

  const copyBtn = $('#drw-copy-link', host);
  if (copyBtn) {
    copyBtn.onclick = async () => {
      try { await navigator.clipboard.writeText(location.origin); } catch {}
    };
  }

  // Save inline status message
  const statusInput = $('#drw-status-input', host);
  const saveStatus = async () => {
    const val = statusInput.value.trim();
    if (val === (State.me.statusMessage || '')) return;
    try {
      await api.post('/users/me/status', { status: State.me.status || 'online', statusMessage: val });
      State.me.statusMessage = val;
      State.socket?.emit('status:set', { status: State.me.status || 'online', statusMessage: val });
    } catch {}
  };
  $('#drw-status-save', host).onclick = saveStatus;
  statusInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); statusInput.blur(); saveStatus(); } });

  // Switch presence
  $$('[data-pres]', host).forEach((btn) => (btn.onclick = async () => {
    const next = btn.dataset.pres;
    try {
      await api.post('/users/me/status', { status: next, statusMessage: State.me.statusMessage || '' });
      State.me.status = next;
      State.socket?.emit('status:set', { status: next, statusMessage: State.me.statusMessage || '' });
      renderDrawer();
    } catch {}
  }));
}

export function initDrawerShell() {
  const menuBtn = $('#shell-menu-btn');
  const backdrop = $('#drawer-backdrop');
  if (menuBtn) menuBtn.onclick = openDrawer;
  if (backdrop) backdrop.onclick = closeDrawer;
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-drawer]')) openDrawer();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  document.addEventListener('mik:me-updated', () => {
    if ($('#nav-drawer')?.classList.contains('open')) renderDrawer();
  });
}
