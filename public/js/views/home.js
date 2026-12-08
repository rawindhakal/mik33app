import { api } from '../api.js';
import { State, openRoomTab, openTab, renderRailUser } from '../app.js';
import { $, $$, esc, avatarHtml, roleBadge, roleColorClass, toast, modal, eggSvg } from '../ui.js';
import { flagFor } from '../countries.js';

const STATUS_ORDER = ['online', 'away', 'busy', 'dnd'];
const STATUS = {
  online: 'Online', busy: 'Busy', away: 'Away', dnd: 'Do Not Disturb', offline: 'Offline',
};

let container = null;
let bound = false;
const collapsed = { offline: false, rooms: false, games: true, people: true };

export async function renderHome(root) {
  container = root;
  const u = State.me;
  root.innerHTML = `
    <div class="mig-friends-wrap">
      <!-- Vivid mig33 Orange Profile & Status Banner (Image 2) -->
      <div class="mig-status-banner">
        <div class="mig-banner-ava" id="mig-go-profile" title="Edit profile">
          ${avatarHtml(u.avatar, u.username, 'md', u.activeFrame)}
        </div>
        <div class="mig-banner-info">
          <div class="mig-banner-top">
            <button class="mig-status-btn" id="mig-cycle-status" title="Status: ${STATUS[u.status] || 'Online'} (click to change)">
              <span class="st-dot lg ${u.status || 'online'}"></span>
            </button>
            <span class="mig-banner-name">${esc(u.username)}</span>
            ${roleBadge(u, { full: true })}
            ${u.country ? `<span title="${esc(u.country)}">${flagFor(u.country)}</span>` : ''}
          </div>
          <div class="mig-status-edit-row">
            <input
              id="mig-status-msg"
              class="mig-status-input"
              maxlength="100"
              value="${esc(u.statusMessage || '')}"
              placeholder="<Enter your status...>"
              title="Click to update your status message"
            />
          </div>
        </div>
        <div class="mig-banner-right">
          <div class="mig-egg-badge" id="mig-egg-profile" title="mig33 Level ${u.level} — click to view profile">
            ${eggSvg()}<span>${u.level}</span>
          </div>
          <span class="mig-credit-chip" title="migCredit balance">💳 ${(u.mikCredit ?? 0).toLocaleString()}</span>
        </div>
      </div>

      <!-- Classic White Contact List Rows -->
      <div class="mig-list">
        <div class="mig-row clickable-row" id="mig-row-rooms">
          <span class="mig-inbox-ic">💬</span>
          <span class="mig-row-title" style="flex:1">Chatrooms <span class="muted" id="mig-room-count"></span></span>
          <button class="btn-primary btn-sm" id="add-friend">＋ Add Friend</button>
        </div>

        <div class="mig-row clickable-row" id="mig-row-alerts">
          <span class="mig-alert-ic">!</span>
          <span class="mig-alert-text" style="flex:1">migAlerts (<span id="mig-alerts-num">${State.unread || 0}</span>)</span>
          <span class="muted" style="font-size:12px">${State.alerts.length} total</span>
        </div>

        <div id="add-friend-box" class="mig-search-bar hidden">
          <input id="friend-search" placeholder="Search users by username…" autocomplete="off"/>
          <div id="friend-results" class="flex-col" style="margin-top:8px"></div>
        </div>

        <div id="incoming"></div>
        <div id="friends-online"><div class="mig-row"><span class="muted">Loading friends…</span></div></div>
      </div>

      <!-- Pale Ice-Blue Collapsible Sections (Image 2 bottom groups) -->
      <div class="mig-group-head" data-grp="offline">
        <span class="mig-group-toggle"><span class="mig-pm" data-pm="offline">${collapsed.offline ? '+' : '−'}</span><span>Offline Friends (<span id="cnt-offline">0</span>)</span></span>
      </div>
      <div class="mig-group-body ${collapsed.offline ? 'collapsed' : ''}" id="grp-offline"></div>

      <div class="mig-group-head" data-grp="rooms">
        <span class="mig-group-toggle"><span class="mig-pm" data-pm="rooms">${collapsed.rooms ? '+' : '−'}</span><span>Recommended Rooms (<span id="cnt-rooms">0</span>)</span></span>
      </div>
      <div class="mig-group-body ${collapsed.rooms ? 'collapsed' : ''}" id="grp-rooms"></div>

      <div class="mig-group-head" data-grp="games">
        <span class="mig-group-toggle"><span class="mig-pm" data-pm="games">${collapsed.games ? '+' : '−'}</span><span>Games (<span id="cnt-games">0</span>)</span></span>
      </div>
      <div class="mig-group-body ${collapsed.games ? 'collapsed' : ''}" id="grp-games"></div>

      <div class="mig-group-head" data-grp="people">
        <span class="mig-group-toggle"><span class="mig-pm" data-pm="people">${collapsed.people ? '+' : '−'}</span><span>People You May Know (<span id="cnt-people">0</span>)</span></span>
      </div>
      <div class="mig-group-body ${collapsed.people ? 'collapsed' : ''}" id="grp-people"></div>
    </div>`;

  $('#mig-go-profile', container).onclick = () => openTab('profile');
  $('#mig-egg-profile', container).onclick = () => openTab('profile');
  $('#mig-row-alerts', container).onclick = () => openTab('notifications');
  $('#mig-row-rooms', container).onclick = (e) => {
    if (e.target.closest('#add-friend')) return;
    openTab('rooms');
  };

  wireStatusEditor();
  wireGroups();
  wireFriends();
  loadRecommendations();
  await loadFriends();
  bindEvents();
}

// --- Inline status & presence orb switcher ----------------------------------
function wireStatusEditor() {
  const statusBtn = $('#mig-cycle-status', container);
  statusBtn.onclick = async () => {
    const cur = STATUS_ORDER.indexOf(State.me.status || 'online');
    const next = STATUS_ORDER[(cur + 1) % STATUS_ORDER.length];
    try {
      await api.patch('/users/me/status', { status: next, statusMessage: State.me.statusMessage || '' });
      State.me.status = next;
      statusBtn.title = `Status: ${STATUS[next]} (click to change)`;
      statusBtn.innerHTML = `<span class="st-dot lg ${next}"></span>`;
      renderRailUser();
      toast(`Status set to ${STATUS[next]}`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  const inp = $('#mig-status-msg', container);
  let lastSaved = State.me.statusMessage || '';
  const saveMsg = async () => {
    const val = inp.value.trim();
    if (val === lastSaved) return;
    try {
      await api.patch('/users/me/status', { status: State.me.status || 'online', statusMessage: val });
      State.me.statusMessage = val;
      lastSaved = val;
      toast('Status updated', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
  inp.onblur = saveMsg;
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } };
}

function wireGroups() {
  $$('.mig-group-head[data-grp]', container).forEach((hdr) => {
    hdr.onclick = () => {
      const k = hdr.dataset.grp;
      collapsed[k] = !collapsed[k];
      $(`#grp-${k}`, container)?.classList.toggle('collapsed', collapsed[k]);
      const pm = $(`[data-pm="${k}"]`, hdr);
      if (pm) pm.textContent = collapsed[k] ? '+' : '−';
    };
  });
}

// --- Recommendations (Rooms / Games / People in collapsible ice-blue groups) -
async function loadRecommendations() {
  try {
    const { rooms, games, people } = await api.get('/users/me/recommendations');
    const rc = $('#mig-room-count', container);
    if (rc && rooms.length) rc.textContent = `(${rooms.length})`;

    const cRooms = $('#cnt-rooms', container);
    const gRooms = $('#grp-rooms', container);
    if (cRooms) cRooms.textContent = rooms.length;
    if (gRooms) {
      gRooms.innerHTML = rooms.length
        ? rooms.map((r) => `
            <div class="mig-row">
              <span style="font-size:18px">${esc(r.icon)}</span>
              <div style="flex:1;min-width:0">
                <div class="mig-row-title">${esc(r.name)}</div>
                <div class="mig-row-sub">${r.member_count} members</div>
              </div>
              <button class="btn-cyan btn-sm" data-joinroom='${esc(JSON.stringify({ id: r.id, name: r.name, icon: r.icon }))}'>Join</button>
            </div>`).join('')
        : '<div class="mig-row"><span class="muted">Open Chatrooms to browse all rooms.</span></div>';
      $$('[data-joinroom]', gRooms).forEach((b) => (b.onclick = () => openRoomTab(JSON.parse(b.dataset.joinroom))));
    }

    const cGames = $('#cnt-games', container);
    const gGames = $('#grp-games', container);
    if (cGames) cGames.textContent = games.length;
    if (gGames) {
      gGames.innerHTML = games.length
        ? games.map((g) => `
            <div class="mig-row">
              <span style="font-size:18px">${g.icon}</span>
              <div style="flex:1;min-width:0">
                <div class="mig-row-title">${esc(g.name)}</div>
                <div class="mig-row-sub">${esc(g.tip)}</div>
              </div>
              <button class="btn-ghost btn-sm" data-open-games>Play</button>
            </div>`).join('')
        : '<div class="mig-row"><span class="muted">Open Games & Fun Zone to play!</span></div>';
      $$('[data-open-games]', gGames).forEach((b) => (b.onclick = () => openTab('funzone')));
    }

    const cPeople = $('#cnt-people', container);
    const gPeople = $('#grp-people', container);
    if (cPeople) cPeople.textContent = people.length;
    if (gPeople) {
      gPeople.innerHTML = people.length
        ? people.map((u) => `
            <div class="mig-row">
              ${avatarHtml(u.avatar, u.username, 'sm')}
              <div style="flex:1;min-width:0">
                <div class="mig-row-title"><span class="clickable" data-viewuser="${u.id}">@${esc(u.username)}</span> ${roleBadge(u)}</div>
                <div class="mig-row-sub">${u.shared} shared rooms</div>
              </div>
              <button class="btn-ghost btn-sm" data-addreco="${u.id}">＋ Add</button>
            </div>`).join('')
        : '<div class="mig-row"><span class="muted">Join rooms or visit migWorld to meet people!</span></div>';
      $$('[data-addreco]', gPeople).forEach((b) => (b.onclick = async () => {
        try { await api.post('/friends/request', { userId: Number(b.dataset.addreco) }); toast('Request sent', 'ok'); b.disabled = true; b.textContent = 'Sent'; }
        catch (e) { toast(e.message, 'err'); }
      }));
    }
  } catch {}
}

// --- Friends ----------------------------------------------------------------
function wireFriends() {
  const box = $('#add-friend-box', container);
  $('#add-friend', container).onclick = () => {
    box.classList.toggle('hidden');
    if (!box.classList.contains('hidden')) $('#friend-search', container)?.focus();
  };
  let timer;
  $('#friend-search', container).oninput = (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => searchUsers(e.target.value), 250);
  };
}

async function searchUsers(q) {
  const host = $('#friend-results', container);
  if (!q) { host.innerHTML = ''; return; }
  const { users } = await api.get(`/friends/search?q=${encodeURIComponent(q)}`);
  host.innerHTML = users.length
    ? users.map((u) => `
        <div class="mig-row" style="border:1px solid var(--line);border-radius:7px">
          ${avatarHtml(u.avatar, u.username, 'sm')}
          <div style="flex:1;min-width:0"><b class="clickable" data-viewuser="${u.id}">@${esc(u.username)}</b> ${roleBadge(u)}</div>
          ${u.relation === 'friend' ? '<span class="muted">friend</span>'
            : u.relation === 'pending' ? '<span class="muted">pending</span>'
            : `<button class="btn-primary btn-sm" data-add="${u.id}">Add</button>`}
        </div>`).join('')
    : '<div class="muted">No users found.</div>';
  $$('[data-add]', host).forEach((b) => (b.onclick = async () => {
    try { await api.post('/friends/request', { userId: Number(b.dataset.add) }); toast('Request sent', 'ok'); searchUsers(q); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

async function loadFriends() {
  try {
    const { friends, incoming } = await api.get('/friends');
    renderIncoming(incoming);
    renderFriendLists(friends);
  } catch (e) {
    const host = $('#friends-online', container);
    if (host) host.innerHTML = `<div class="mig-row"><span class="muted">${esc(e.message)}</span></div>`;
  }
}

function renderIncoming(incoming) {
  const host = $('#incoming', container);
  if (!host) return;
  host.innerHTML = incoming.length
    ? `<div class="mig-group-head" style="cursor:default"><span>Friend Requests (${incoming.length})</span></div>` +
      incoming.map((u) => `
        <div class="mig-row" style="background:color-mix(in srgb,var(--orange) 10%,var(--surface))">
          ${avatarHtml(u.avatar, u.username, 'sm')}
          <div style="flex:1;min-width:0"><b class="clickable" data-viewuser="${u.id}">@${esc(u.username)}</b> ${roleBadge(u)}</div>
          <button class="btn-ok btn-sm" data-accept="${u.reqId}">Accept</button>
          <button class="btn-ghost btn-sm" data-decline="${u.id}">✕</button>
        </div>`).join('')
    : '';
  $$('[data-accept]', host).forEach((b) => (b.onclick = async () => {
    try { await api.post('/friends/accept', { reqId: Number(b.dataset.accept) }); toast('Friend added 🤝', 'ok'); loadFriends(); }
    catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-decline]', host).forEach((b) => (b.onclick = async () => {
    await api.post('/friends/remove', { userId: Number(b.dataset.decline) }); loadFriends();
  }));
}

function friendRowHtml(f) {
  const st = f.status || 'offline';
  return `
    <div class="mig-row" data-fid="${f.id}">
      <span class="st-dot xl ${st}" title="${STATUS[st] || 'Offline'}"></span>
      ${avatarHtml(f.avatar, f.username, 'sm', f.activeFrame)}
      <div style="flex:1;min-width:0">
        <div class="mig-row-title">${roleBadge(f)} <span class="clickable uname ${roleColorClass(f, State.me.id)}" data-viewuser="${f.id}">${esc(f.username)}</span></div>
        ${f.statusMessage ? `<div class="mig-row-sub">${esc(f.statusMessage)}</div>` : ''}
      </div>
      <button class="btn-ghost btn-sm" data-send="${f.id}" data-name="${esc(f.username)}" title="Send migCredit">💳</button>
      <button class="btn-cyan btn-sm" data-dm="${f.id}">Chat</button>
      <button class="btn-ghost btn-sm" data-unfriend="${f.id}" title="Remove friend">✕</button>
    </div>`;
}

function renderFriendLists(friends) {
  const onlineHost = $('#friends-online', container);
  const offlineHost = $('#grp-offline', container);
  const cntOff = $('#cnt-offline', container);
  if (!onlineHost || !offlineHost) return;

  const online = friends.filter((f) => f.status && f.status !== 'offline');
  const offline = friends.filter((f) => !f.status || f.status === 'offline');

  if (!friends.length) {
    onlineHost.innerHTML = `<div class="mig-row"><span class="muted">No friends yet — click <b>＋ Add Friend</b> above or explore <b>migWorld</b>!</span></div>`;
  } else if (!online.length) {
    onlineHost.innerHTML = `<div class="mig-row"><span class="muted">No friends online right now.</span></div>`;
  } else {
    onlineHost.innerHTML = online.map(friendRowHtml).join('');
  }

  if (cntOff) cntOff.textContent = offline.length;
  offlineHost.innerHTML = offline.length
    ? offline.map(friendRowHtml).join('')
    : '<div class="mig-row"><span class="muted">No offline friends.</span></div>';

  const wireHost = (host) => {
    $$('[data-dm]', host).forEach((b) => (b.onclick = async () => {
      try { const { room } = await api.post('/rooms/dm', { userId: Number(b.dataset.dm) }); openRoomTab(room); }
      catch (e) { toast(e.message, 'err'); }
    }));
    $$('[data-send]', host).forEach((b) => (b.onclick = () => sendCredit(Number(b.dataset.send), b.dataset.name)));
    $$('[data-unfriend]', host).forEach((b) => (b.onclick = async () => {
      if (!confirm('Remove this friend?')) return;
      await api.post('/friends/remove', { userId: Number(b.dataset.unfriend) }); loadFriends();
    }));
  };
  wireHost(onlineHost);
  wireHost(offlineHost);
}

async function sendCredit(userId, name) {
  let hint = 'Transfers are instant and final.';
  try {
    const lim = await api.get('/credits/limit');
    if (!lim.unlimited) hint = `You can send up to ${lim.left} more migCredit today (limit ${lim.dailyLimit}/day).`;
  } catch {}
  await modal(
    `Send migCredit to ${name}`,
    `<div class="field"><label>Amount (you have 💳 ${State.me.mikCredit ?? 0})</label>
       <input data-amt type="number" min="1" value="10"/></div>
     <p class="muted" style="font-size:12px">${esc(hint)}</p>`,
    {
      okText: 'Send',
      onOk: async (body) => {
        const amount = Number(body.querySelector('[data-amt]').value);
        if (!(amount > 0)) { toast('Enter a valid amount', 'err'); return false; }
        try {
          const { mikCredit } = await api.post('/credits/transfer', { to: userId, amount });
          State.me.mikCredit = mikCredit;
          toast(`Sent ${amount} migCredit to ${name} 💳`, 'ok');
          renderHome(container);
        } catch (e) { toast(e.message, 'err'); return false; }
      },
    }
  );
}

function bindEvents() {
  if (bound) return;
  bound = true;
  let refreshTimer = null;
  const refresh = () => {
    if (!container?.isConnected) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { if (container?.isConnected) loadFriends(); }, 300);
  };
  document.addEventListener('mik:friend:status', refresh);
  document.addEventListener('mik:friend:update', refresh);
  document.addEventListener('mik:alerts-updated', () => {
    const elNum = container?.isConnected && $('#mig-alerts-num', container);
    if (elNum) elNum.textContent = State.unread || 0;
  });
}
