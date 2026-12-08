import { api } from '../api.js';
import { State, openRoomTab } from '../app.js';
import { $, $$, esc, toast, modal } from '../ui.js';

let container = null;
let allRooms = [];
let bound = false;

export async function renderRooms(root) {
  container = root;
  root.innerHTML = `
    <div class="view-head">
      <h2>💬 Chatrooms</h2><span class="spacer"></span>
      <button class="btn-primary btn-sm" id="new-room">＋ New room</button>
    </div>
    <div class="view-body">
      <input id="room-search" placeholder="🔍 Search rooms…" autocomplete="off" style="margin-bottom:14px"/>
      <div id="rooms-grid" class="grid"><div class="muted">Loading…</div></div>
    </div>`;

  $('#new-room', container).onclick = createRoomDialog;
  $('#room-search', container).oninput = (e) => paint(e.target.value);
  await load();
  bindEvents();
}

async function load() {
  try {
    const { rooms } = await api.get('/rooms');
    allRooms = rooms;
    paint($('#room-search', container)?.value || '');
  } catch (e) {
    const g = $('#rooms-grid', container);
    if (g) g.innerHTML = `<div class="muted">${esc(e.message)}</div>`;
  }
}

function paint(q = '') {
  const grid = $('#rooms-grid', container);
  if (!grid) return;
  const term = q.trim().toLowerCase();
  const rooms = allRooms
    .filter((r) => !r.slug.startsWith('dm-'))
    .filter((r) => !term || r.name.toLowerCase().includes(term) || (r.description || '').toLowerCase().includes(term));

  const isGlobalAdmin = ['admin', 'platform_admin', 'super_admin'].includes(State.me?.role);
  grid.innerHTML = rooms.length
    ? rooms.map((r) => {
        const full = r.live >= r.capacity;
        const blocked = full && !isGlobalAdmin;
        return `
        <div class="card room-card" data-room="${r.id}">
          <div class="flex" style="gap:10px">
            <span style="font-size:30px">${esc(r.icon)}</span>
            <div style="flex:1;min-width:0">
              <h3>${esc(r.name)}${r.is_private ? ' 🔒' : ''}</h3>
              <div class="muted" style="font-size:12px">${esc(r.description || 'No description')}</div>
            </div>
          </div>
          <div class="row-between" style="margin-top:12px">
            <span class="cap-pill ${full ? 'full' : ''}">👥 ${r.live}/${r.capacity}</span>
            <button class="btn-primary btn-sm" data-join="${r.id}" ${blocked ? 'disabled' : ''}>${blocked ? 'Full' : 'Join'}</button>
          </div>
        </div>`;
      }).join('')
    : `<div class="muted">No rooms match “${esc(q)}”. Create one!</div>`;

  $$('[data-join]', grid).forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const room = allRooms.find((r) => r.id === Number(b.dataset.join));
    if (room) openRoomTab(room);
  }));
}

async function createRoomDialog() {
  if (!State.me.unlocks.canCreateRoom) return toast('Reach level 3 to create rooms', 'err');
  const priv = State.me.unlocks.canCreatePrivateRoom;
  await modal(
    'Create a room',
    `<div class="field"><label>Room name</label><input data-name placeholder="My cool room" maxlength="40"/></div>
     <div class="field"><label>Icon (emoji)</label><input data-icon value="💬" maxlength="4"/></div>
     <div class="field"><label>Description</label><input data-desc placeholder="What's it about?" maxlength="200"/></div>
     <p class="muted" style="font-size:12px">Capacity is set from your level — currently up to <b>${10 + State.me.level * 5}</b> members.</p>
     ${priv ? `<label class="flex"><input type="checkbox" data-priv style="width:auto"/> Private (invite-only)</label>` : ''}`,
    {
      okText: 'Create',
      onOk: async (body) => {
        const name = body.querySelector('[data-name]').value.trim();
        if (name.length < 3) { toast('Name too short', 'err'); return false; }
        try {
          const { room } = await api.post('/rooms', {
            name,
            icon: body.querySelector('[data-icon]').value || '💬',
            description: body.querySelector('[data-desc]').value,
            isPrivate: body.querySelector('[data-priv]')?.checked,
          });
          await load();
          openRoomTab(room);
          toast('Room created!', 'ok');
        } catch (e) { toast(e.message, 'err'); return false; }
      },
    }
  );
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:rooms-changed', () => { if (container?.isConnected) load(); });
  document.addEventListener('mik:room:count', (e) => {
    const r = allRooms.find((x) => x.id === e.detail.roomId);
    if (r) { r.live = e.detail.live; if (container?.isConnected) paint($('#room-search', container)?.value || ''); }
  });
}
