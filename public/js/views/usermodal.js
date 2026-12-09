import { api } from '../api.js';
import { State } from '../app.js';
import { openRoomTab } from './chat.js';
import { openTransferModal } from './transfer.js';
import { $, $$, el, esc, avatarHtml, giftIconHtml, roleBadge, roleColorClass } from '../ui.js';
import { countryLabel } from '../countries.js';

const GENDER = { male: '♂ Male', female: '♀ Female', other: '⚧ Other', prefer_not: '' };
const STATUS = { online: 'Online', busy: 'DND', away: 'Away', dnd: 'DND', offline: 'Offline' };

// Open a popup showing any user's profile, with Message / Add-friend actions.
export async function viewUser(userId) {
  if (!userId || userId === State.me?.id) {
    if (userId === State.me?.id) toast("That's you 🙂");
    return;
  }
  const root = $('#modal-root');
  const bg = el(`<div class="modal-bg"><div class="modal"><div class="muted" style="text-align:center;padding:20px">Loading…</div></div></div>`);
  root.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });

  let data;
  try { data = await api.get(`/users/${userId}`); }
  catch (e) { close(); return toast(e.message, 'err'); }

  const u = data.user;
  const rel = data.relation;
  const meta = [
    u.age != null ? `${u.age} yrs` : null,
    GENDER[u.gender] || null,
    u.country ? esc(countryLabel(u.country)) : null,
  ].filter(Boolean).join(' · ');

  bg.querySelector('.modal').innerHTML = `
    <div style="text-align:center">
      <div style="display:flex;justify-content:center;position:relative;margin-bottom:8px">
        ${avatarHtml(u.avatar, u.username, 'lg', u.activeFrame)}
        <span class="st-dot ${u.online ? 'online' : 'offline'}" style="position:absolute;right:calc(50% - 38px);bottom:2px;border:2px solid #ffffff"></span>
      </div>
      <div class="flex" style="justify-content:center;gap:6px;flex-wrap:wrap"><h3 class="uname ${roleColorClass(u, State.me?.id)}" style="margin:0;background:none;padding:0;color:inherit">@${esc(u.username)}</h3>${roleBadge(u, { full: true })}</div>
      <div class="muted">mig33 Level ${u.level} · ${STATUS[u.status] || 'Online'}</div>
      ${meta ? `<div class="muted" style="margin-top:4px">${meta}</div>` : ''}
      ${u.statusMessage ? `<div style="margin-top:6px;font-style:italic">"${esc(u.statusMessage)}"</div>` : ''}
      ${u.bio ? `<div style="margin-top:8px;font-size:13px">${esc(u.bio)}</div>` : ''}
      ${data.achievements?.length
        ? `<div class="flex" style="justify-content:center;flex-wrap:wrap;gap:6px;margin-top:10px">${data.achievements.map((a) => `<span title="${esc(a.name)}" style="font-size:18px">${a.icon}</span>`).join('')}</div>`
        : ''}
      <div class="muted" style="margin-top:10px;font-size:12px">🎁 ${u.giftsReceived || 0} gifts · 👣 ${u.footprints || 0} footprints</div>
      ${data.gifts?.length
        ? `<div class="flex" style="justify-content:center;flex-wrap:wrap;gap:6px;margin-top:6px">${data.gifts.map((g) => `<span title="${esc(g.name)}" style="display:inline-flex;align-items:center;gap:2px">${giftIconHtml(g.icon, 22)}<span style="font-size:11px" class="muted">×${g.c}</span></span>`).join('')}</div>`
        : ''}
      ${data.joinedRooms?.length
        ? `<div style="margin-top:10px"><div class="muted" style="font-size:11px;margin-bottom:4px">Currently in rooms</div><div class="flex" style="justify-content:center;flex-wrap:wrap;gap:5px">${data.joinedRooms.map((r) => `<button class="v2-pill-btn" data-jrm="${r.id}" data-jname="${esc(r.name)}" data-jic="${esc(r.icon || '💬')}">${esc(r.icon || '💬')} ${esc(r.name)}</button>`).join('')}</div></div>`
        : ''}
    </div>
    <div class="row" style="margin-top:16px">
      <button class="btn-primary" data-msg style="flex:1">💬 Message</button>
      ${rel === 'friend' ? '<button class="btn-ghost" disabled style="flex:1">✓ Friends</button>'
        : rel === 'pending' ? '<button class="btn-ghost" disabled style="flex:1">Request pending</button>'
        : '<button class="btn-ok" data-add style="flex:1">＋ Add friend</button>'}
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn-ghost" data-xfer style="flex:1">💳 Send Credits</button>
      <button class="btn-ghost" data-blk style="flex:1;color:#dc2626">${data.isBlocked ? '🔓 Unblock' : '🚫 Block'}</button>
      <button class="btn-ghost" data-close style="flex:1">Close</button>
    </div>`;

  $('[data-close]', bg).onclick = close;
  $('[data-xfer]', bg).onclick = () => { close(); openTransferModal(u.username); };
  $('[data-msg]', bg).onclick = async () => {
    try { const { room } = await api.post('/rooms/dm', { userId: u.id }); close(); openRoomTab(room); }
    catch (e) { toast(e.message, 'err'); }
  };
  const add = $('[data-add]', bg);
  if (add) add.onclick = async () => {
    try { await api.post('/friends/request', { userId: u.id }); toast('Friend request sent 👋', 'ok'); close(); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('[data-blk]', bg).onclick = async () => {
    try {
      if (data.isBlocked) {
        await api.del(`/community/blocks/${u.id}`);
        toast(`Unblocked @${u.username}`, 'ok');
      } else {
        await api.post('/community/blocks', { userId: u.id });
        toast(`Blocked @${u.username}`, 'ok');
      }
      close();
    } catch (e) { toast(e.message, 'err'); }
  };
  $$('[data-jrm]', bg).forEach((b) => (b.onclick = () => {
    close();
    openRoomTab({ id: Number(b.dataset.jrm), name: b.dataset.jname, icon: b.dataset.jic || '💬' });
  }));
}
