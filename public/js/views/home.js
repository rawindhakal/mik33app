// Friends Tab — exact layout & placements from Screenshot 3, styled in mig33 theme.
import { mascotHtml } from '../level-mascot.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { State, openRoomTab, openTab } from '../app.js';
import { $, $$, esc, avatarHtml, roleColorClass, toast, modal } from '../ui.js';
import { viewUser } from './usermodal.js';
import { openFindContacts, contactMatches, contactRow, bindContactRows } from '../find-contacts.js';

let container = null;
let bound = false;
let query = '';
let cachedData = { friends: [], followBack: [], roomMap: {} };
let showFindBox = false;

export async function renderHome(root) {
  container = root;
  const unreadMail = (State.unread || 0) + (cachedData.followBack?.length || 0);

  root.innerHTML = `
    <div class="v2-page">
      <div class="v2-search-wrap">
        <span class="v2-search-ic">${icon('search', 16)}</span>
        <input id="fr-search" class="v2-search-in" placeholder="Search friends and chats" value="${esc(query)}" autocomplete="off"/>
      </div>

      <div class="v2-quick-pills">
        <button class="v2-qpill ${showFindBox ? 'active' : ''}" id="fr-find-btn">
          <span class="v2-qp-ic">${icon('plus', 18)}</span>
          <span>Find friends</span>
        </button>
        <button class="v2-qpill" id="fr-contacts">
          <span class="v2-qp-ic">📇</span>
          <span>Contacts</span>
        </button>
      </div>

      <div id="fr-find-panel" class="v2-card v2-find-panel ${showFindBox ? '' : 'hidden'}">
        <div class="v2-find-head">
          <b>Find people on mig33</b>
          <button class="v2-text-btn" id="fr-find-close">Done</button>
        </div>
        <div class="v2-search-wrap compact" style="margin-top:8px">
          <span class="v2-search-ic">${icon('search', 16)}</span>
          <input id="fr-global-search" class="v2-search-in" placeholder="Search by @username or display name…" autocomplete="off"/>
        </div>
        <div id="fr-global-results" style="margin-top:8px"></div>
      </div>

      <div id="fr-incoming-host"></div>
      <div id="fr-contacts-host"></div>

      <div id="fr-online-section" class="hidden">
        <div class="v2-eyebrow-row">
          <span class="v2-eyebrow">ONLINE NOW <b id="fr-online-cnt" class="v2-green-num">0</b></span>
        </div>
        <div class="v2-online-strip" id="fr-online-strip"></div>
      </div>

      <div class="v2-eyebrow-row" style="margin-top:14px">
        <span class="v2-eyebrow">FRIENDS <b id="fr-total-cnt">0</b></span>
        <button class="v2-accent-link" id="fr-new-group">＋ New group</button>
      </div>

      <div class="v2-card v2-list-card" id="fr-list">
        <div class="v2-empty">Loading friends…</div>
      </div>
    </div>
  `;

  $('#fr-search', root).oninput = (e) => {
    query = e.target.value;
    paintFriends();
  };
  $('#fr-new-group', root).onclick = () => {
    if (!State.me?.unlocks?.canCreateRoom && !['admin', 'platform_admin', 'super_admin'].includes(State.me?.role)) {
      return toast('Reach level 3 to create a group chatroom', 'err');
    }
    modal('Create New Group', `
      <div class="field"><label>Group name</label><input id="ng-name" maxlength="40" placeholder="e.g. Squad Chat"/></div>
      <div class="field"><label>Topic / Description</label><input id="ng-desc" maxlength="200" placeholder="Friends hangout"/></div>
      <div class="field"><label>Icon</label><input id="ng-ic" maxlength="4" value="👥"/></div>
      <div class="row" style="margin-top:12px">
        <button class="btn-ghost" data-close style="flex:1">Cancel</button>
        <button class="btn-primary" id="ng-go" style="flex:1">Create Group</button>
      </div>`, (bg, close) => {
      $('#ng-go', bg).onclick = async () => {
        try {
          const { room } = await api.post('/rooms', {
            name: $('#ng-name', bg).value,
            description: $('#ng-desc', bg).value,
            icon: $('#ng-ic', bg).value || '👥',
          });
          close();
          toast('Group created!', 'ok');
          openRoomTab(room);
        } catch (e) { toast(e.message, 'err'); }
      };
    });
  };
  $('#fr-contacts', root).onclick = () => openFindContacts(() => { paintContacts(); loadFriends(); });
  $('#fr-find-btn', root).onclick = () => {
    showFindBox = !showFindBox;
    $('#fr-find-panel', root).classList.toggle('hidden', !showFindBox);
    $('#fr-find-btn', root).classList.toggle('active', showFindBox);
    if (showFindBox) $('#fr-global-search', root)?.focus();
  };
  $('#fr-find-close', root).onclick = () => {
    showFindBox = false;
    $('#fr-find-panel', root).classList.add('hidden');
    $('#fr-find-btn', root).classList.remove('active');
  };

  let sTimer = null;
  $('#fr-global-search', root).oninput = (e) => {
    clearTimeout(sTimer);
    const val = e.target.value.trim();
    if (!val) { $('#fr-global-results', root).innerHTML = ''; return; }
    sTimer = setTimeout(() => runGlobalSearch(val), 220);
  };

  bindEvents();
  paintContacts();
  await loadFriends();
}

// Members from the phone book, shown by themselves.
async function paintContacts() {
  const host = $('#fr-contacts-host', container);
  if (!host) return;
  let users;
  try { users = await contactMatches(); } catch { return; }
  if (!host.isConnected) return;
  const head = (n) => `<div class="v2-eyebrow-row" style="margin-top:8px"><span class="v2-eyebrow">FROM YOUR CONTACTS ${n ? `<b class="v2-green-num">${n}</b>` : ''}</span></div>`;
  if (users === null) {
    host.innerHTML = `${head(0)}<div class="v2-card fc-ask"><span class="fc-mid"><b>See who you already know</b><small>Contact numbers are compared, never saved on mig33.</small></span><button type="button" class="v2-pill-btn primary" id="fr-allow">Allow</button></div>`;
    $('#fr-allow', host).onclick = () => openFindContacts(paintContacts);
  } else if (users.length) {
    host.innerHTML = `${head(users.length)}<div class="v2-card v2-list-card fc-list">${users.slice(0, 8).map(contactRow).join('')}</div>`;
    bindContactRows(host, loadFriends);
  } else host.innerHTML = '';
}

async function loadFriends() {
  if (!container?.isConnected) return;
  try {
    const [fData, pData] = await Promise.all([
      api.get('/friends'),
      api.get('/community/friends-presence').catch(() => ({ roomMap: {} })),
    ]);
    cachedData = {
      friends: fData.friends || [],
      followBack: fData.followBack || [],
      roomMap: pData.roomMap || {},
    };
    for (const f of cachedData.friends) {
      if (f.online) State.online.add(f.id);
      else State.online.delete(f.id);
    }
    paintFriends();
  } catch (e) {
    const list = $('#fr-list', container);
    if (list) list.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`;
  }
}

function paintFriends() {
  if (!container?.isConnected) return;
  const term = query.trim().toLowerCase();
  const { friends, followBack, roomMap } = cachedData;

  const unreadMail = (State.unread || 0) + followBack.length;
  const mailPill = $('#fr-mail-cnt', container);
  if (mailPill) {
    mailPill.textContent = unreadMail > 99 ? '99+' : String(unreadMail);
    mailPill.classList.toggle('hidden', unreadMail <= 0);
  }

  // People who follow you that you have not followed back.
  const incHost = $('#fr-incoming-host', container);
  if (incHost) {
    incHost.innerHTML = followBack.length
      ? `<div class="v2-eyebrow-row" style="margin-top:8px"><span class="v2-eyebrow">NEW FOLLOWERS <b class="v2-green-num">${followBack.length}</b></span></div>
         <div class="v2-card v2-list-card">
           ${followBack.slice(0, 5).map((u) => `
             <div class="v2-fr-row">
               <div class="v2-fr-ava" data-viewuser="${u.id}">${avatarHtml(u.avatar, u.username, 'md', u.activeFrame)}</div>
               <div class="v2-fr-mid">
                 <div class="v2-fr-name uname ${roleColorClass(u)}">${esc(u.username)}</div>
                 <div class="v2-fr-sub">Follows you</div>
               </div>
               <button class="v2-pill-btn primary" data-fback="${u.id}" data-name="${esc(u.username)}">Follow back</button>
             </div>`).join('')}
         </div>`
      : '';
    $$('[data-fback]', incHost).forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      try { await api.post(`/social/follow/${b.dataset.fback}`); toast(`You and @${b.dataset.name} are friends now 🎉`, 'ok'); loadFriends(); }
      catch (e) { toast(e.message, 'err'); b.disabled = false; }
    }));
  }

  // Sort: online first, then alphabetical
  const sorted = [...friends].sort((a, b) => {
    const ao = a.online || State.online.has(a.id) ? 1 : 0;
    const bo = b.online || State.online.has(b.id) ? 1 : 0;
    if (bo !== ao) return bo - ao;
    return (a.username || '').localeCompare(b.username || '');
  });

  const onlineList = sorted.filter((f) => f.online || State.online.has(f.id));
  const onlineSec = $('#fr-online-section', container);
  const onlineStrip = $('#fr-online-strip', container);
  const onlineCnt = $('#fr-online-cnt', container);
  if (onlineSec && onlineStrip) {
    onlineSec.classList.toggle('hidden', onlineList.length === 0);
    if (onlineCnt) onlineCnt.textContent = String(onlineList.length);
    onlineStrip.innerHTML = onlineList.map((f) => `
      <button class="v2-on-bubble" data-dm="${f.id}" title="Chat with @${esc(f.username)}">
        <div class="v2-on-ava">
          ${avatarHtml(f.avatar, f.username, 'md', f.activeFrame)}
          <span class="st-dot ${esc(f.status || 'online')}"></span>
        </div>
        <span class="v2-on-name uname ${roleColorClass(f)}">${esc(f.username)}</span>
      </button>`).join('');
    $$('[data-dm]', onlineStrip).forEach((b) => (b.onclick = () => openDm(Number(b.dataset.dm))));
  }

  const filtered = sorted.filter((f) => {
    if (!term) return true;
    const rm = roomMap[f.id]?.roomName || '';
    return (
      (f.username || '').toLowerCase().includes(term) ||
      (f.displayName || '').toLowerCase().includes(term) ||
      (f.statusMessage || '').toLowerCase().includes(term) ||
      rm.toLowerCase().includes(term)
    );
  });

  const totalCnt = $('#fr-total-cnt', container);
  if (totalCnt) totalCnt.textContent = String(filtered.length);

  const listEl = $('#fr-list', container);
  if (!listEl) return;
  if (!filtered.length) {
    listEl.innerHTML = `<div class="v2-empty">${term ? `No friends match "${esc(query)}".` : 'No friends yet — find people and follow them. When they follow back, you are friends!'}</div>`;
    return;
  }

  listEl.innerHTML = filtered.map((f) => {
    const isOn = f.online || State.online.has(f.id);
    const liveRoom = isOn ? roomMap[f.id] : null;
    const subText = liveRoom
      ? `@${liveRoom.roomName}`
      : (f.statusMessage || 'No status');
    return `
      <div class="v2-fr-row clickable" data-dm="${f.id}">
        <div class="v2-fr-ava" data-viewuser="${f.id}" title="View profile">
          ${avatarHtml(f.avatar, f.username, 'md', f.activeFrame)}
          <span class="st-dot ${isOn ? esc(f.status || 'online') : 'offline'}"></span>
        </div>
        <div class="v2-fr-mid">
          <div class="v2-fr-name uname ${roleColorClass(f)}">${esc(f.username)}</div>
          <div class="v2-fr-sub ${liveRoom ? 'in-room' : ''}">${esc(subText)}</div>
        </div>
      </div>`;
  }).join('');

  $$('[data-viewuser]', listEl).forEach((el) => (el.onclick = (e) => {
    e.stopPropagation();
    viewUser(Number(el.dataset.viewuser));
  }));
  $$('[data-dm]', listEl).forEach((el) => (el.onclick = () => openDm(Number(el.dataset.dm))));
}

async function openDm(userId) {
  try {
    const { room } = await api.post('/rooms/dm', { userId });
    openRoomTab(room);
  } catch (e) { toast(e.message, 'err'); }
}

async function runGlobalSearch(q) {
  const host = $('#fr-global-results', container);
  if (!host) return;
  try {
    const { users } = await api.get(`/friends/search?q=${encodeURIComponent(q)}`);
    if (!users.length) { host.innerHTML = '<div class="muted" style="font-size:12.5px;padding:6px 0">No users found.</div>'; return; }
    host.innerHTML = users.map((u) => `
      <div class="v2-fr-row">
        <div class="v2-fr-ava" data-viewuser="${u.id}">${avatarHtml(u.avatar, u.username, 'sm', u.activeFrame)}</div>
        <div class="v2-fr-mid">
          <div class="v2-fr-name uname ${roleColorClass(u)}">${esc(u.username)}</div>
          <div class="v2-fr-sub">${mascotHtml(u.level || 1, 18)} Level ${u.level || 1}${u.country ? ` · ${esc(u.country)}` : ''}</div>
        </div>
        ${u.relation === 'friend'
          ? `<button class="v2-pill-btn" data-dm="${u.id}">Message</button>`
          : u.following
            ? '<span class="v2-soft-tag">Following</span>'
            : `<button class="v2-pill-btn primary" data-add="${u.id}">${u.followedBy ? 'Follow back' : 'Follow'}</button>`}
      </div>`).join('');
    $$('[data-viewuser]', host).forEach((x) => (x.onclick = () => viewUser(Number(x.dataset.viewuser))));
    $$('[data-dm]', host).forEach((x) => (x.onclick = () => openDm(Number(x.dataset.dm))));
    $$('[data-add]', host).forEach((b) => (b.onclick = async () => {
      try { await api.post(`/social/follow/${b.dataset.add}`); toast('Following', 'ok'); runGlobalSearch(q); loadFriends(); }
      catch (e) { toast(e.message, 'err'); }
    }));
  } catch (e) { host.innerHTML = `<div class="muted">${esc(e.message)}</div>`; }
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:presence', () => { if (container?.isConnected) paintFriends(); });
  document.addEventListener('mik:friends-updated', () => { if (container?.isConnected) loadFriends(); });
  document.addEventListener('mik:alerts-updated', () => { if (container?.isConnected) paintFriends(); });
}
