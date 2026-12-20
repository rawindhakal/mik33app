// Chatrooms Discovery Tab — exact layout & 6 subtabs from Screenshots 4–10, in mig33 theme.
// Subtabs: ✨ For you | 🎮 Games | 🛡️ Official | 🌐 Countries | 🔥 Popular | 👤 Mine (Starred)
import { icon } from '../icons.js';
import { api } from '../api.js';
import { State, openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, toast, modal } from '../ui.js';

let container = null;
let bound = false;
let subTab = 'foryou'; // foryou | games | official | countries | popular | mine
let gameFilter = 'all'; // all | royale | lowcard | teenpatti | dice
let searchQ = '';
let discoverData = null;

const RECENT_KEY = 'mig33_recent_rooms_v2';
function getRecentRoomIds() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; }
}
export function trackVisitedRoom(roomId) {
  try {
    const id = Number(roomId);
    if (!id) return;
    const prev = getRecentRoomIds().filter((x) => x !== id);
    prev.unshift(id);
    localStorage.setItem(RECENT_KEY, JSON.stringify(prev.slice(0, 8)));
  } catch {}
}

const SUBTABS = [
  ['foryou',    'For you',   '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2l2.2 6.2L20 10.5l-5.8 2.3L12 19l-2.2-6.2L4 10.5l5.8-2.3L12 2z"/></svg>'],
  ['games',     'Games',     '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M8 10.5v4M6 12.5h4"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="17.8" cy="13.5" r="1"/></svg>'],
  ['official',  'Official',  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"/><path d="M9.5 12.2l1.8 1.8 3.6-3.8"/></svg>'],
  ['countries', 'Countries', '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>'],
  ['popular',   'Popular',   '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2 3.5 5 5.3 5 9.5a5 5 0 1 1-10 0c0-2 1-3.8 2.2-5 .3 1.4 1.3 2.2 2.3 2.2C11.5 7 11.2 4.8 12 3z"/></svg>'],
  ['fav',       'Favourites', '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z"/></svg>'],
  ['mine',      'Mine',      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20c0-3.8 3.4-6.5 7.5-6.5s7.5 2.7 7.5 6.5"/></svg>'],
];

export async function renderRooms(root) {
  container = root;
  root.innerHTML = `
    <div class="v2-page v2-rooms-page">
      <div class="v2-search-wrap">
        <span class="v2-search-ic">${icon('search', 16)}</span>
        <input id="rm-search" class="v2-search-in" placeholder="Search chatrooms…" value="${esc(searchQ)}" autocomplete="off"/>
      </div>

      <div class="v2-subtab-bar" id="rm-subtabs">
        ${SUBTABS.map(([k, lbl, svg]) => `
          <button class="v2-st-btn ${subTab === k ? 'active' : ''}" data-st="${k}" title="${lbl}">
            ${svg}
            <span class="v2-st-lbl">${lbl}</span>
          </button>`).join('')}
      </div>

      <div id="rm-extra" class="rmx"></div>
      <div id="rm-body"><div class="v2-empty">Loading chatrooms…</div></div>

    </div>
  `;

  $('#rm-search', root).oninput = (e) => {
    searchQ = e.target.value;
    paintBody();
  };
  $$('[data-st]', root).forEach((b) => (b.onclick = () => {
    subTab = b.dataset.st;
    $$('[data-st]', root).forEach((x) => x.classList.toggle('active', x.dataset.st === subTab));
    paintBody();
  }));

  bindEvents();
  paintExtras(root);
  await loadDiscover();
}

// "Near you" city room + rooms picked from your habits, your friends and what is busy now.
async function paintExtras(root) {
  const host = $('#rm-extra', root);
  if (!host) return;
  const [city, recs] = await Promise.all([api.get('/extras/city-room').catch(() => null), api.get('/extras/recommended-rooms').catch(() => null)]);
  if (!host.isConnected) return;
  const open = (r) => { trackVisitedRoom(r.id); openRoomTab({ capacity: 100, ...r }); };
  const cityHtml = '';
  const picks = recs?.rooms?.length
    ? `<div><b>✨ Picked for you</b><div class="rmx-row">${recs.rooms.map((r) => `<button class="rmx-pick" data-pick="${r.id}"><span>${esc(r.icon || '💬')}</span><b>${esc(r.name)}</b><small>${r.online} online${r.why ? ` · ${esc(r.why)}` : ''}</small></button>`).join('')}</div></div>`
    : '';
  host.innerHTML = cityHtml + picks;
  $('[data-city]', host)?.addEventListener('click', () => open({ ...city.room, icon: '📍' }));
  $('[data-pickcity]', host)?.addEventListener('click', async () => {
    const c = prompt('Which city are you in?');
    if (!c) return;
    try { const r = await api.get(`/extras/city-room?city=${encodeURIComponent(c)}`); if (r.room) open(r.room); } catch (e) { toast(e.message, 'err'); }
  });
  $$('[data-pick]', host).forEach((b) => (b.onclick = () => open(recs.rooms.find((r) => r.id === Number(b.dataset.pick)))));
}

async function loadDiscover() {
  if (!container?.isConnected) return;
  try {
    discoverData = await api.get('/community/rooms/discover');
    paintBody();
  } catch (e) {
    const b = $('#rm-body', container);
    if (b) b.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`;
  }
}

function isRoomOpen(roomId) {
  return Tabs.has(`room:${roomId}`);
}

function roomAvatarTile(r) {
  const mark = r.countryFlag || r.icon || '';
  if (r.gameTag?.code === 'royale') return `<div class="v2-rm-tile" style="background:linear-gradient(135deg,#ef4444,#b91c1c);color:#fff">${icon('swords', 24)}</div>`;
  if (r.gameTag?.code === 'lowcard') return `<div class="v2-rm-tile" style="background:linear-gradient(135deg,#8b5cf6,#6d28d9);color:#fff">${icon('cards', 24)}</div>`;
  if (r.gameTag?.code === 'teenpatti') return `<div class="v2-rm-tile" style="background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff">${icon('crown', 24)}</div>`;
  if (r.gameTag?.code === 'dice') return `<div class="v2-rm-tile" style="background:linear-gradient(135deg,#10b981,#047857);color:#fff">${icon('dice', 24)}</div>`;
  if (r.gameTag?.code === 'cricket') return `<div class="v2-rm-tile" style="background:linear-gradient(135deg,#059669,#065f46);color:#fff">${icon('bat', 24)}</div>`;
  if (mark && mark !== '💬') return `<div class="v2-rm-tile soft">${esc(mark)}</div>`;
  const ch = (r.name || 'R').trim().charAt(0).toUpperCase();
  return `<div class="v2-rm-tile letter">${esc(ch)}</div>`;
}

function roomRowHtml(r, { showGameBadge = false } = {}) {
  const open = isRoomOpen(r.id);
  const pct = Math.min(100, Math.round(((r.live || 0) / Math.max(1, r.capacity || 50)) * 100));
  const isLiveGame = !!r.activeGame;
  const gameStatusPill = isLiveGame
    ? (r.activeGame.state === 'joining' || r.activeGame.state === 'betting'
        ? '<span class="v2-chip green">● Joining</span>'
        : '<span class="v2-chip red">● Live</span>')
    : '';
  return `
    <div class="v2-rm-row clickable" data-openroom="${r.id}">
      ${roomAvatarTile(r)}
      <div class="v2-rm-info">
        <div class="v2-rm-title">
          <span>${esc(r.name)}</span>
          ${r.isOfficial ? '<span class="v2-ver-shield" title="Official mig33 room">✓</span>' : ''}
          ${r.is_private ? '<span title="Private room">🔒</span>' : ''}
        </div>
        <div class="v2-rm-desc">${esc(r.description || `Welcome to ${r.name}`)}</div>
        <div class="v2-rm-chips">
          ${open ? '<span class="v2-chip accent">Open</span>' : ''}
          ${showGameBadge ? gameStatusPill : ''}
          <span class="v2-cap-chip" data-cap-room="${r.id}">
            <span class="v2-cap-bar"><i style="width:${Math.max(12, pct)}%"></i></span>
            <span class="v2-cap-txt">${r.live || 0}/${r.capacity || 50}</span>
          </span>
          ${showGameBadge && r.gameTag ? `<span class="v2-chip purple">${r.gameTag.icon} ${esc(r.gameTag.label)}</span>` : ''}
          ${r.countryCode ? '<span class="v2-chip amber">🎁 Local gifts</span>' : ''}
        </div>
      </div>
      <button class="v2-star-btn ${r.isStarred ? 'starred' : ''}" data-star="${r.id}" title="${r.isStarred ? 'Unstar room' : 'Star room'}">
        ${r.isStarred ? '★' : '☆'}
      </button>
    </div>`;
}

function paintBody() {
  const body = $('#rm-body', container);
  if (!body || !discoverData) return;
  const { totalOnline, activeRoomsCount, myCountry, friendsHere, liveGames, rooms } = discoverData;
  // one row per room, naming every friend in it
  const friendRooms = [...friendsHere.reduce((m, fh) => {
    if (!m.has(fh.roomId)) m.set(fh.roomId, { ...fh, names: [] });
    m.get(fh.roomId).names.push(fh.friend.username);
    return m;
  }, new Map()).values()];
  const hereLine = (n) => (n.length === 1 ? `${n[0]} is in this room`
    : `${n.length > 3 ? `${n.slice(0, 3).join(', ')} and ${n.length - 3} more` : n.join(', ')} are in this room`);
  const term = searchQ.trim().toLowerCase();

  // If user typed a search query, show instant filtered results across all rooms
  if (term) {
    const matched = rooms.filter((r) =>
      (r.name || '').toLowerCase().includes(term) ||
      (r.description || '').toLowerCase().includes(term) ||
      (r.gameTag?.label || '').toLowerCase().includes(term)
    );
    body.innerHTML = `
      <div class="v2-sec-head"><h3>Search results <span class="muted">${matched.length}</span></h3></div>
      <div class="v2-card v2-list-card">
        ${matched.length ? matched.map((r) => roomRowHtml(r, { showGameBadge: true })).join('') : `<div class="v2-empty">No chatrooms match "${esc(searchQ)}".</div>`}
      </div>`;
    wireRoomInteractions(body);
    return;
  }

  if (subTab === 'foryou') {
    const recentIds = getRecentRoomIds();
    const recentRooms = recentIds.map((id) => rooms.find((r) => r.id === id)).filter(Boolean);
    const jumpRooms = recentRooms.length ? recentRooms : rooms.slice(0, 4);
    const popularTop = [...rooms].sort((a, b) => (b.live || 0) - (a.live || 0)).slice(0, 5);
    const officialTop = rooms.filter((r) => r.isOfficial).slice(0, 5);

    body.innerHTML = `
      <div class="v2-ticker">
        <span class="v2-dot-live"></span>
        <b>${Number(totalOnline || 0).toLocaleString()}</b> online · <b>${activeRoomsCount || 0}</b> rooms active
      </div>

      <div class="v2-sec-head"><h3>Jump back in</h3></div>
      <div class="v2-hscroll">
        ${jumpRooms.map((r) => `
          <button class="v2-jump-pill" data-openroom="${r.id}">
            ${roomAvatarTile(r)}
            <div class="v2-jump-meta">
              <b>${esc(r.name)}</b>
              <span><i class="v2-mini-dot ${r.live > 0 ? 'on' : ''}"></i> ${r.live || 0} online</span>
            </div>
          </button>`).join('')}
      </div>

      ${friendsHere.length ? `
      <div class="v2-sec-head"><h3>Friends here</h3></div>
      <div class="v2-card v2-list-card">
        ${friendRooms.slice(0, 4).map((fh) => {
          const open = isRoomOpen(fh.roomId);
          return `
            <div class="v2-fh-row clickable" data-openroom="${fh.roomId}">
              ${avatarHtml(fh.friend.avatar, fh.friend.username, 'md', fh.friend.activeFrame)}
              <div class="v2-fh-mid">
                <b>${esc(fh.roomName)}</b>
                <span>${esc(hereLine(fh.names))}</span>
              </div>
              <button class="v2-soft-btn ${open ? 'open' : ''}" data-openroom="${fh.roomId}">${open ? 'Open' : 'Join'}</button>
            </div>`;
        }).join('')}
      </div>` : ''}

      <div class="v2-sec-head">
        <h3>Live games</h3>
        <button class="v2-see-all" data-jump-st="games">See all ›</button>
      </div>
      <div class="v2-hscroll">
        ${liveGames.slice(0, 6).map((r) => `
          <div class="v2-game-card">
            <div class="v2-gc-top">
              ${roomAvatarTile(r)}
              <span class="v2-chip ${r.activeGame ? 'green' : 'accent'}">● ${r.activeGame ? 'Joining' : 'Open'}</span>
            </div>
            <div class="v2-gc-name">${esc(r.name)}</div>
            <div class="v2-gc-sub">${esc(r.gameTag?.label || 'Arena')} · ${r.activeGame?.players || r.live || 0} joined</div>
            <button class="v2-gc-btn" data-openroom="${r.id}">${isRoomOpen(r.id) ? 'Open' : 'Join'}</button>
          </div>`).join('')}
      </div>

      <div class="v2-sec-head">
        <h3>Popular now</h3>
        <button class="v2-see-all" data-jump-st="popular">See all ›</button>
      </div>
      <div class="v2-card v2-list-card">
        ${popularTop.map((r) => roomRowHtml(r)).join('')}
      </div>

      <div class="v2-sec-head">
        <h3>Official rooms</h3>
        <button class="v2-see-all" data-jump-st="official">See all ›</button>
      </div>
      <div class="v2-card v2-list-card">
        ${officialTop.map((r) => roomRowHtml(r)).join('')}
      </div>
    `;
  } else if (subTab === 'games') {
    const counts = {
      royale: liveGames.filter((r) => r.gameTag?.code === 'royale').length,
      lowcard: liveGames.filter((r) => r.gameTag?.code === 'lowcard').length,
      teenpatti: liveGames.filter((r) => r.gameTag?.code === 'teenpatti').length,
      dice: liveGames.filter((r) => r.gameTag?.code === 'dice').length,
      baccarat: liveGames.filter((r) => r.gameTag?.code === 'baccarat').length,
    };
    const filtered = gameFilter === 'all' ? liveGames : liveGames.filter((r) => r.gameTag?.code === gameFilter);
    body.innerHTML = `
      <div class="v2-chip-scroll">
        <button class="v2-fchip ${gameFilter === 'all' ? 'active' : ''}" data-gf="all">All</button>
        <button class="v2-fchip ${gameFilter === 'royale' ? 'active' : ''}" data-gf="royale">Royale Battle <span>${counts.royale}</span></button>
        <button class="v2-fchip ${gameFilter === 'lowcard' ? 'active' : ''}" data-gf="lowcard">LowCard <span>${counts.lowcard}</span></button>
        <button class="v2-fchip ${gameFilter === 'teenpatti' ? 'active' : ''}" data-gf="teenpatti">Teen Patti <span>${counts.teenpatti}</span></button>
        <button class="v2-fchip ${gameFilter === 'dice' ? 'active' : ''}" data-gf="dice">Dice <span>${counts.dice}</span></button>
        <button class="v2-fchip ${gameFilter === 'baccarat' ? 'active' : ''}" data-gf="baccarat">Baccarat <span>${counts.baccarat}</span></button>
      </div>
      <div class="v2-sec-head"><h3>Playing now <span class="muted">${filtered.length}</span></h3></div>
      <div class="v2-card v2-list-card">
        ${filtered.length ? filtered.map((r) => roomRowHtml(r, { showGameBadge: true })).join('') : '<div class="v2-empty">No rooms in this game category yet — start one with /lowcard, /dice, or /teenpatti!</div>'}
      </div>`;
    $$('[data-gf]', body).forEach((b) => (b.onclick = () => { gameFilter = b.dataset.gf; paintBody(); }));
  } else if (subTab === 'official') {
    const list = rooms.filter((r) => r.isOfficial);
    body.innerHTML = `
      <div class="v2-sec-head"><h3>Official rooms <span class="muted">${list.length}</span></h3></div>
      <div class="v2-card v2-list-card">
        ${list.length ? list.map((r) => roomRowHtml(r)).join('') : '<div class="v2-empty">No official rooms found.</div>'}
      </div>`;
  } else if (subTab === 'countries') {
    const countryRooms = rooms.filter((r) => r.countryCode);
    const myC = String(myCountry || 'Nepal').toLowerCase();
    const mine = countryRooms.filter((r) => r.name.toLowerCase().includes(myC) || r.countryCode.toLowerCase() === myC);
    const others = countryRooms.filter((r) => !mine.includes(r));
    body.innerHTML = `
      ${mine.length ? `
        <div class="v2-sec-head"><h3>Your country</h3></div>
        <div class="v2-card v2-list-card">${mine.map((r) => roomRowHtml(r)).join('')}</div>` : ''}
      <div class="v2-sec-head"><h3>Around the world <span class="muted">${others.length}</span></h3></div>
      <div class="v2-card v2-list-card">
        ${others.length ? others.map((r) => roomRowHtml(r)).join('') : '<div class="v2-empty">No country rooms yet.</div>'}
      </div>`;
  } else if (subTab === 'popular') {
    const sorted = [...rooms].sort((a, b) => (b.live || 0) - (a.live || 0));
    body.innerHTML = `
      <div class="v2-sec-head"><h3>Busiest right now</h3></div>
      <div class="v2-card v2-list-card">
        ${sorted.map((r) => roomRowHtml(r)).join('')}
      </div>`;
  } else if (subTab === 'fav') {
    const favs = rooms.filter((r) => r.isStarred);
    body.innerHTML = `
      <div class="v2-sec-head"><h3>★ Favourites <span class="muted">${favs.length}</span></h3></div>
      <div class="v2-card v2-list-card">
        ${favs.length
          ? favs.map((r) => roomRowHtml(r, { showGameBadge: true })).join('')
          : '<div class="v2-empty">No favourites yet. Tap ☆ on a chatroom, or use ⋮ → Add to favourites inside a room.</div>'}
      </div>`;
  } else if (subTab === 'mine') {
    const starred = rooms.filter((r) => r.isStarred);
    const owned = rooms.filter((r) => r.owner_id === State.me?.id);
    body.innerHTML = `
      <div class="v2-sec-head"><h3>Starred <span class="muted">${starred.length}</span></h3></div>
      <div class="v2-card v2-list-card">
        ${starred.length
          ? starred.map((r) => roomRowHtml(r, { showGameBadge: true })).join('')
          : '<div class="v2-empty">Tap ☆ on any chatroom to pin it here for quick access.</div>'}
      </div>
      ${owned.length ? `
        <div class="v2-sec-head"><h3>My rooms <span class="muted">${owned.length}</span></h3></div>
        <div class="v2-card v2-list-card">${owned.map((r) => roomRowHtml(r)).join('')}</div>` : ''}`;
  }

  wireRoomInteractions(body);
}

function wireRoomInteractions(scope) {
  $$('[data-jump-st]', scope).forEach((b) => (b.onclick = () => {
    subTab = b.dataset.jumpSt;
    $$('[data-st]', container).forEach((x) => x.classList.toggle('active', x.dataset.st === subTab));
    paintBody();
  }));

  $$('[data-star]', scope).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    const id = Number(b.dataset.star);
    try {
      const res = await api.post(`/community/rooms/${id}/star`);
      const room = discoverData?.rooms?.find((r) => r.id === id);
      if (room) room.isStarred = !!res.starred;
      paintBody();
    } catch (err) { toast(err.message, 'err'); }
  }));

  $$('[data-openroom]', scope).forEach((el) => (el.onclick = (e) => {
    if (e.target.closest('[data-star]')) return;
    e.stopPropagation();
    const id = Number(el.dataset.openroom);
    const room = discoverData?.rooms?.find((r) => r.id === id);
    if (!room) return;
    const isGlobalAdmin = ['admin', 'platform_admin', 'super_admin'].includes(State.me?.role);
    if (!isGlobalAdmin && (room.liveHumans || 0) >= (room.capacity || 50) && !isRoomOpen(room.id)) {
      toast(`Room is full (${room.capacity} max)`, 'err');
      return;
    }
    trackVisitedRoom(room.id);
    openRoomTab(room);
  }));
}

async function createRoomDialog() {
  if (!State.me?.unlocks?.canCreateRoom && !['admin', 'platform_admin', 'super_admin'].includes(State.me?.role)) {
    return toast('Reach level 3 to create rooms', 'err');
  }
  const priv = State.me?.unlocks?.canCreatePrivateRoom || ['admin', 'platform_admin', 'super_admin'].includes(State.me?.role);
  modal('Create a Chatroom', `
    <div class="field"><label>Room name</label><input id="nr-name" maxlength="40" placeholder="e.g. Kathmandu Hangout"/></div>
    <div class="field"><label>Description</label><input id="nr-desc" maxlength="200" placeholder="What's this room about?"/></div>
    <div class="field"><label>Icon (emoji)</label><input id="nr-icon" maxlength="4" value="💬"/></div>
    ${priv ? `<label class="flex" style="margin:8px 0"><input type="checkbox" id="nr-priv" style="width:auto"/> Private (invite-only)</label>` : ''}
    <div class="row" style="margin-top:12px">
      <button class="btn-ghost" data-close style="flex:1">Cancel</button>
      <button class="btn-primary" id="nr-go" style="flex:1">Create</button>
    </div>`, (bg, close) => {
    $('#nr-go', bg).onclick = async () => {
      try {
        const { room } = await api.post('/rooms', {
          name: $('#nr-name', bg).value,
          description: $('#nr-desc', bg).value,
          icon: $('#nr-icon', bg).value || '💬',
          isPrivate: $('#nr-priv', bg)?.checked || false,
        });
        close();
        toast('Room created!', 'ok');
        trackVisitedRoom(room.id);
        openRoomTab(room);
        loadDiscover();
      } catch (e) { toast(e.message, 'err'); }
    };
  });
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:rooms-changed', () => { if (container?.isConnected) loadDiscover(); });
  document.addEventListener('mik:room:count', (e) => {
    const { roomId, live, liveHumans } = e.detail || {};
    if (!roomId) return;
    const syncList = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (item.id === roomId) {
          item.live = live;
          if (liveHumans != null) item.liveHumans = liveHumans;
        }
      }
    };
    syncList(discoverData?.rooms);
    syncList(discoverData?.liveGames);
    syncList(discoverData?.myCountry);
    syncList(discoverData?.friendsHere);
    if (!container?.isConnected) return;
    const matched = discoverData?.rooms?.find((r) => r.id === roomId);
    const cap = matched?.capacity || 50;
    const pct = Math.min(100, Math.round(((live || 0) / Math.max(1, cap)) * 100));
    $$(`[data-cap-room="${roomId}"]`, container).forEach((chip) => {
      const bar = $('i', chip);
      const txt = $('.v2-cap-txt', chip);
      if (bar) bar.style.width = `${Math.max(12, pct)}%`;
      if (txt) txt.textContent = `${live || 0}/${cap}`;
    });
  });
}
