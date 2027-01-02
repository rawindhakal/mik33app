// Chats Tab (4th primary pill tab) — Open Chatrooms + Direct Messages Inbox.
import { icon } from '../icons.js';
import { api } from '../api.js';
import { State, openRoomTab, openTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, roleColorClass, toast, nameClass } from '../ui.js';

let container = null;
let query = '';
let dmFriends = [];
let favRooms = [];

export async function renderChats(root) {
  container = root;
  root.innerHTML = `
    <div class="v2-page">
      <div class="v2-search-wrap">
        <span class="v2-search-ic">${icon('search', 16)}</span>
        <input id="ch-search" class="v2-search-in" placeholder="Search open rooms and direct chats…" value="${esc(query)}" autocomplete="off"/>
      </div>
      <div id="ch-body"><div class="v2-empty">Loading conversations…</div></div>
    </div>
  `;
  $('#ch-search', root).oninput = (e) => { query = e.target.value; paint(); };
  try {
    const { friends } = await api.get('/friends');
    dmFriends = friends || [];
  } catch {}
  paint();
  loadFavRooms();
}

async function loadFavRooms() {
  try {
    const [{ ids }, { rooms }] = await Promise.all([api.get('/rooms/favs'), api.get('/rooms')]);
    const set = new Set(ids);
    favRooms = (rooms || []).filter((r) => set.has(r.id) && !r.isDm);
  } catch { favRooms = []; }
  if (container?.isConnected) paint();
}

function paint() {
  const host = $('#ch-body', container);
  if (!host) return;
  const term = query.trim().toLowerCase();
  const openRooms = Tabs.openRooms().filter((t) => !term || (t.title || '').toLowerCase().includes(term));
  const byRecent = (a, b) => Tabs.lastTouch(b.id) - Tabs.lastTouch(a.id);
  const chatrooms = openRooms.filter((t) => !t.room?.isDm && !t.room?.slug?.startsWith('dm-')).sort(byRecent);
  const openDms = openRooms.filter((t) => t.room?.isDm || t.room?.slug?.startsWith('dm-')).sort(byRecent);
  const friendsFiltered = dmFriends.filter((f) => !term || (f.username || '').toLowerCase().includes(term))
    .sort((a, b) => Tabs.lastTouch('dm:' + b.id) - Tabs.lastTouch('dm:' + a.id));

  const favFiltered = favRooms.filter((r) => !term || (r.name || '').toLowerCase().includes(term));
  host.innerHTML = `
    ${favFiltered.length ? `
    <div class="v2-sec-head"><h3>★ Favourite Rooms <span class="muted">${favFiltered.length}</span></h3></div>
    <div class="v2-card v2-list-card">
      ${favFiltered.map((r) => `
        <div class="v2-rm-row clickable" data-favroom="${r.id}">
          <div class="v2-rm-tile soft">${esc(r.icon || '💬')}</div>
          <div class="v2-rm-info">
            <div class="v2-rm-title"><span>${esc(r.name)}</span> ${Tabs.has('room:' + r.id) ? '<span class="v2-chip green">● Open</span>' : ''}</div>
            <div class="v2-rm-desc">${r.live || 0} online · tap to ${Tabs.has('room:' + r.id) ? 'open' : 'join'}</div>
          </div>
          <span class="v2-star-btn starred">★</span>
        </div>`).join('')}
    </div>` : ''}
    <div class="v2-sec-head">
      <h3>Active Chatrooms <span class="muted">${chatrooms.length}</span></h3>
      <button class="v2-see-all" id="ch-browse-rooms">Browse rooms ›</button>
    </div>
    <div class="v2-card v2-list-card">
      ${chatrooms.length
        ? chatrooms.map((t) => `
            <div class="v2-rm-row clickable" data-act="${esc(t.id)}">
              <div class="v2-rm-tile soft">${esc(t.icon || '💬')}</div>
              <div class="v2-rm-info">
                <div class="v2-rm-title"><span>${esc(t.title)}</span> ${Tabs.blinking.has(t.id) ? '<span class="v2-chip red">New</span>' : '<span class="v2-chip green">● Open</span>'}</div>
                <div class="v2-rm-desc">Tap to jump right back into this live room</div>
              </div>
              <button class="v2-pill-btn" data-leave="${esc(t.id)}" title="Leave room">Leave</button>
            </div>`).join('')
        : '<div class="v2-empty">No open chatrooms yet — join any room from the Chatrooms tab!</div>'}
    </div>

    ${openDms.length ? `
    <div class="v2-sec-head"><h3>Open Direct Chats <span class="muted">${openDms.length}</span></h3></div>
    <div class="v2-card v2-list-card">
      ${openDms.map((t) => {
        const uname = String(t.room?.name || t.title || '').replace(/^@/, '');
        return `
        <div class="v2-rm-row clickable" data-act="${esc(t.id)}">
          <div class="v2-rm-tile soft">✉️</div>
          <div class="v2-rm-info">
            <div class="v2-rm-title"><span class="${nameClass({ username: uname })}">@${esc(uname)}</span> ${Tabs.blinking.has(t.id) ? '<span class="v2-chip red">New</span>' : ''}</div>
            <div class="v2-rm-desc">Direct message</div>
          </div>
          <button class="v2-pill-btn" data-leave="${esc(t.id)}">✕</button>
        </div>`;
      }).join('')}
    </div>` : ''}

    <div class="v2-sec-head">
      <h3>Quick Message Friends</h3>
      <button class="v2-see-all" id="ch-go-friends">All friends ›</button>
    </div>
    <div class="v2-card v2-list-card">
      ${friendsFiltered.length
        ? friendsFiltered.slice(0, 12).map((f) => `
            <div class="v2-fr-row clickable" data-startdm="${f.id}">
              <div class="v2-fr-ava">
                ${avatarHtml(f.avatar, f.username, 'md', f.activeFrame)}
                <span class="st-dot ${f.online || State.online.has(f.id) ? esc(f.status || 'online') : 'offline'}"></span>
              </div>
              <div class="v2-fr-mid">
                <div class="v2-fr-name uname ${roleColorClass(f)}">${esc(f.username)}</div>
                <div class="v2-fr-sub">${esc(f.statusMessage || 'Tap to message')}</div>
              </div>
              <span class="v2-dm-circle">💬</span>
            </div>`).join('')
        : '<div class="v2-empty">Follow people — when they follow you back, you can message them here.</div>'}
    </div>
  `;

  $$('[data-favroom]', host).forEach((el) => (el.onclick = () => {
    const r = favRooms.find((x) => x.id === Number(el.dataset.favroom));
    if (r) openRoomTab({ capacity: 100, ...r });
  }));
  $('#ch-browse-rooms', host).onclick = () => openTab('rooms');
  $('#ch-go-friends', host).onclick = () => openTab('home');
  $$('[data-act]', host).forEach((el) => (el.onclick = (e) => {
    if (e.target.closest('[data-leave]')) return;
    Tabs.activate(el.dataset.act);
  }));
  $$('[data-leave]', host).forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    Tabs.close(b.dataset.leave);
    paint();
  }));
  $$('[data-startdm]', host).forEach((el) => (el.onclick = async () => {
    try {
      const { room } = await api.post('/rooms/dm', { userId: Number(el.dataset.startdm) });
      openRoomTab(room);
    } catch (e) { toast(e.message, 'err'); }
  }));
}
