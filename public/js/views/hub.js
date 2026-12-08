// Modernized mig33 Home Hub — Personalized Hero, Appearance Switcher, Live Buzz Ticker & Quick Rooms.
import { api } from '../api.js';
import { State, openTab, openRoomTab } from '../app.js';
import { $, $$, esc, avatarHtml, giftIconHtml, roleBadge, timeAgo } from '../ui.js';
import { themeSwitcherHtml, bindThemeSwitcher } from '../theme.js';
import { focusStoreRewardsTab } from './market.js';

let container = null;

export async function renderHub(root) {
  container = root;
  const u = State.me;
  const prog = u.progress || { level: u.level, percent: 0, intoLevel: 0, neededForNext: 100 };

  const tiles = [
    { key: 'rooms', label: 'Chatrooms', sub: 'Join live rooms', icon: '💬', accent: '#189bd0' },
    { key: 'buzz', label: 'Live Buzz', sub: 'Gifts & big wins', icon: '⚡', accent: '#f37714' },
    { key: 'home', label: 'My Friends', sub: 'Contacts & DMs', icon: '👥', accent: '#10b981' },
    { key: 'funzone', label: 'Games', sub: '4 room games', icon: '🎮', accent: '#f45b69' },
    { key: 'market', label: 'Store & Avatar', sub: 'Frames & daily', icon: '🛒', accent: '#8b5cf6' },
    { key: 'nearby', label: 'migWorld', sub: 'Discover & ranks', icon: '🌍', accent: '#0ea5e9' },
  ];

  root.innerHTML = `
    <div class="mh-wrap">
      <div class="mh-topbar">
        <div class="mik-logo-mark sm"><img src="/icons/logo.png" alt="mig33" class="mig-logo-img sm" /></div>
        <span class="hub-beta-chip" id="hub-beta-chip">${State.release?.version ? `🧪 BETA v${esc(State.release.version)}` : '🧪 BETA'}</span>
        <span class="spacer"></span>
        ${themeSwitcherHtml(true)}
        <button class="mh-alert-btn" data-go="notifications" title="migAlerts">
          🔔 <span class="mh-badge ${State.unread ? '' : 'hidden'}" data-alert-count>${State.unread || ''}</span>
        </button>
      </div>

      <div class="mh-body">
        <!-- Hero User Card -->
        <div class="mh-hero" data-go="profile">
          <div class="mh-hero-row">
            ${avatarHtml(u.avatar, u.username, 'md', u.activeFrame)}
            <div class="mh-hero-info">
              <div class="flex" style="gap:6px">
                <span class="mh-hero-name">@${esc(u.username)}</span>
                ${roleBadge(u, { full: true })}
              </div>
              <div class="mh-hero-sub">Level <b>${u.level}</b> · ${u.xp.toLocaleString()} XP · 💳 <b>${(u.mikCredit ?? 0).toLocaleString()} migCredit</b></div>
              <div class="mh-xp-track"><div class="mh-xp-fill" style="width:${Math.min(100, prog.percent || 0)}%"></div></div>
            </div>
          </div>
        </div>

        <!-- Daily Activity Rewards Banner (Up to 1,000,000 coins/day) -->
        <div class="mh-rewards-card" id="mh-rewards-card">
          <div class="row-between" style="gap:8px">
            <div>
              <div class="mh-rw-title">🎁 Daily Activity Rewards — Up to 1,000,000 Coins!</div>
              <div class="mh-rw-sub" id="mh-rw-sub">Free Lucky Spin, 7-Day Streak &amp; Daily Activity Missions</div>
            </div>
            <button class="btn-primary btn-sm" id="mh-rw-go">Claim →</button>
          </div>
          <div class="rw-track" style="margin-top:8px"><div class="rw-fill" id="mh-rw-fill" style="width:0%"></div></div>
        </div>

        <!-- Beta Android App Download Banner -->
        <div class="mh-dl-card" id="mh-dl-card">
          <div class="mh-dl-left">
            <div class="mh-dl-title">📱 mig33 Android App <span class="beta-tag-sm" id="mh-dl-ver">BETA</span></div>
            <div class="mh-dl-sub" id="mh-dl-sub">Install the latest beta build directly on Android</div>
          </div>
          <a class="btn-primary btn-sm mh-dl-btn" id="mh-dl-link" href="/api/releases/download/latest" download>⬇️ Download APK</a>
        </div>

        <!-- Modern 6-tile grid -->
        <div class="mh-grid">
          ${tiles.map((t) => `
            <button class="mh-tile" data-go="${t.key}">
              <span class="mh-tile-ic" style="background:${t.accent}1f;color:${t.accent}">${t.icon}</span>
              <span class="mh-tile-lbl">${esc(t.label)}</span>
              <span class="mh-tile-sub">${esc(t.sub)}</span>
            </button>`).join('')}
        </div>

        <!-- Live Buzz Preview -->
        <div class="card mh-section">
          <div class="row-between" style="margin-bottom:8px">
            <h3 style="margin:0">⚡ Live Buzz</h3>
            <button class="btn-ghost btn-sm" data-go="buzz">See all →</button>
          </div>
          <div id="mh-buzz-preview" class="mh-buzz-list"><div class="muted" style="font-size:12.5px">Loading recent buzz…</div></div>
        </div>

        <!-- Active Chatrooms -->
        <div class="card mh-section">
          <div class="row-between" style="margin-bottom:8px">
            <h3 style="margin:0">💬 Active Chatrooms</h3>
            <button class="btn-ghost btn-sm" data-go="rooms">Browse all →</button>
          </div>
          <div id="mh-rooms-preview" class="mh-rooms-grid"><div class="muted" style="font-size:12.5px">Loading rooms…</div></div>
        </div>
      </div>
    </div>`;

  bindThemeSwitcher(root);
  $$('[data-go]', root).forEach((b) => (b.onclick = () => openTab(b.dataset.go)));
  const rwGo = $('#mh-rw-go', root);
  const rwCard = $('#mh-rewards-card', root);
  const openRewards = () => { focusStoreRewardsTab(); openTab('market'); };
  if (rwGo) rwGo.onclick = (e) => { e.stopPropagation(); openRewards(); };
  if (rwCard) rwCard.onclick = openRewards;

  loadHomeData();
}

async function loadHomeData() {
  if (!container?.isConnected) return;
  try {
    const [roomsRes, buzzRes, rewRes, relRes] = await Promise.all([
      api.get('/rooms').catch(() => ({ rooms: [] })),
      api.get('/buzz?limit=4').catch(() => ({ items: [] })),
      api.get('/store/rewards').catch(() => null),
      fetch('/api/version', { cache: 'no-store' }).then((x) => x.json()).catch(() => State.release),
    ]);

    if (relRes?.version) {
      State.release = relRes;
      const chip = $('#hub-beta-chip', container);
      if (chip) chip.textContent = `${relRes.isBeta ? '🧪 BETA' : 'RELEASE'} v${relRes.version}`;
      const ver = $('#mh-dl-ver', container);
      if (ver) ver.textContent = `${relRes.isBeta ? 'BETA' : 'RELEASE'} v${relRes.version}`;
      const sub = $('#mh-dl-sub', container);
      if (sub) {
        sub.textContent = `${relRes.apkSizeMb ? `${relRes.apkSizeMb} MB · ` : ''}Build #${relRes.buildNumber || 1}${relRes.downloads ? ` · ${relRes.downloads} downloads` : ''}`;
      }
    }

    if (rewRes) {
      const sub = $('#mh-rw-sub', container);
      const fill = $('#mh-rw-fill', container);
      const btn = $('#mh-rw-go', container);
      const pct = Math.min(100, Math.round(((rewRes.dailyClaimed || 0) / Math.max(1, rewRes.dailyMax || 1000000)) * 100));
      if (sub) sub.innerHTML = `Claimed <b>${(rewRes.dailyClaimed || 0).toLocaleString()} / ${(rewRes.dailyMax || 1000000).toLocaleString()} 💳</b> · 🔥 Day ${rewRes.streak?.days || 1} Streak · ${rewRes.spin?.claimed ? 'Spin used' : '🎡 Free Spin Ready!'}`;
      if (fill) fill.style.width = `${pct}%`;
      if (btn) btn.textContent = rewRes.readyCount > 0 ? `Claim (${rewRes.readyCount}) →` : 'View Rewards →';
    }

    const roomsHost = $('#mh-rooms-preview', container);
    if (roomsHost) {
      const pub = (roomsRes.rooms || []).filter((r) => !r.slug?.startsWith('dm-')).slice(0, 4);
      roomsHost.innerHTML = pub.length
        ? pub.map((r) => `
            <button class="mh-room-card" data-jroom='${esc(JSON.stringify({ id: r.id, name: r.name, icon: r.icon }))}'>
              <span class="mh-room-ic">${esc(r.icon)}</span>
              <div class="mh-room-meta">
                <b>${esc(r.name)}</b>
                <span>${r.live}/${r.capacity} online</span>
              </div>
            </button>`).join('')
        : '<div class="muted">No rooms yet.</div>';
      $$('[data-jroom]', roomsHost).forEach((b) => (b.onclick = () => openRoomTab(JSON.parse(b.dataset.jroom))));
    }

    const buzzHost = $('#mh-buzz-preview', container);
    if (buzzHost) {
      const list = buzzRes.items || [];
      buzzHost.innerHTML = list.length
        ? list.map((b) => `
            <div class="mh-buzz-row" data-go-buzz>
              <span class="mh-buzz-ic">${giftIconHtml(b.icon, 20)}</span>
              <div class="mh-buzz-txt">
                <b>${esc(b.headline)}</b>
                <span>${esc(timeAgo(b.createdAt))}</span>
              </div>
              ${b.amount ? `<span class="mh-buzz-amt">+${Number(b.amount).toLocaleString()}</span>` : ''}
            </div>`).join('')
        : '<div class="muted" style="font-size:12.5px">No recent Buzz yet — send a gift or win a game!</div>';
      $$('[data-go-buzz]', buzzHost).forEach((r) => (r.onclick = () => openTab('buzz')));
    }
  } catch {}
}
