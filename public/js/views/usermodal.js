import { api } from '../api.js';
import { State } from '../app.js';
import { openRoomTab } from './chat.js';
import { openTransferModal } from './transfer.js';
import { $, $$, el, esc, avatarHtml, roleBadge, roleColorClass, toast } from '../ui.js';
import { chips, coverStyle, levelBar, profileSections } from '../profile-sections.js';
import { loadProfilePosts } from '../buzz-card.js';
import { loadProfileExtras, profileExtrasSection } from '../profile-extras.js';
import { openChallenge } from '../lounge-games.js';

const STATUS = { online: 'Online', busy: 'Do Not Disturb', away: 'Away', dnd: 'Do Not Disturb', offline: 'Offline' };

// Open a popup showing any user's profile, with friend, message, credit and block actions.
export async function viewUser(userId) {
  if (!userId || userId === State.me?.id) {
    if (userId === State.me?.id) toast("That's you 🙂");
    return;
  }
  const root = $('#modal-root');
  const bg = el(`<div class="modal-bg"><div class="modal pf-modal" style="position:relative"><div class="muted" style="text-align:center;padding:30px">Loading…</div></div></div>`);
  root.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  const box = bg.querySelector('.modal');

  let data;
  const load = async () => { data = await api.get(`/users/${userId}`); };
  try { await load(); }
  catch (e) { close(); return toast(e.message, 'err'); }

  // Run a friend or block action, then show the profile as it now stands.
  const act = async (request, done) => {
    try {
      await request();
      if (done) toast(done, 'ok');
      await load();
      paint();
    } catch (e) { toast(e.message, 'err'); }
  };

  function friendButtons() {
    if (data.user.isBot || data.isBlocked) return '';
    if (data.relation === 'friend') return '<button class="btn-ghost" data-unfriend>✓ Friends</button>';
    if (data.incomingRequestId) return '<button class="btn-ok" data-accept>Accept request</button><button class="btn-ghost" data-decline>Decline</button>';
    if (data.relation === 'pending') return '<button class="btn-ghost" disabled>Request sent</button>';
    return '<button class="btn-ok" data-add>＋ Add friend</button>';
  }

  const STAFF_ROLES = ['super_admin', 'platform_admin', 'admin', 'staff', 'moderator'];
  // Direct Messages are for friends (staff and bots are the exception).
  const canMessage = () => data.relation === 'friend' || data.user.isBot || STAFF_ROLES.includes(State.me?.role);

  function paint() {
    const u = data.user;
    box.innerHTML = `
      <button type="button" class="pf-x" data-close aria-label="Close">✕</button>
      <div class="pf-cover" style="${coverStyle(u.username)}"></div>
      <div class="pf-head">
        <span class="pf-ava">${avatarHtml(u.avatar, u.username, 'lg', u.activeFrame)}<span class="st-dot ${u.online ? 'online' : 'offline'}"></span></span>
        <h3 class="uname ${roleColorClass(u, State.me?.id)}" style="background:none;padding:0">${esc(u.displayName || u.username)}</h3>
        <div class="muted">@${esc(u.username)} ${roleBadge(u, { full: true })} · ${u.online ? STATUS[u.status] || 'Online' : 'Offline'}</div>
        ${u.mood ? `<p class="pf-mood">${esc(u.mood)}</p>` : ''}
        ${u.statusMessage ? `<p class="pf-quote">“${esc(u.statusMessage)}”</p>` : ''}
        ${u.bio ? `<p class="pf-bio" style="margin-top:8px">${esc(u.bio)}</p>` : ''}
        <div class="pf-chips">${chips(u)}</div>
        ${levelBar(u)}
        <div class="pf-actions">${friendButtons()}${canMessage() ? '<button class="btn-primary" data-msg>Message</button>' : ''}</div>
        ${canMessage() ? '' : '<p class="muted" style="font-size:12px;text-align:center;margin:2px 0 0">Add as a friend to send messages</p>'}
        <div class="pf-actions">
          <button class="btn-ghost" data-xfer>Send credits</button>
          ${u.isBot || u.id === State.me?.id ? '' : '<button class="btn-ghost" data-duel>⚔️ Challenge</button>'}
          <button class="btn-ghost" data-blk style="color:#dc2626">${data.isBlocked ? 'Unblock' : 'Block'}</button>
        </div>
        ${data.joinedRooms?.length
          ? `<div class="pf-rooms">${data.joinedRooms.map((r) => `<button class="v2-pill-btn" data-jrm="${r.id}" data-jname="${esc(r.name)}" data-jic="${esc(r.icon || '💬')}">In ${esc(r.icon || '💬')} ${esc(r.name)}</button>`).join('')}</div>`
          : ''}
      </div>
      <div class="pf-body">${profileSections(data)}${profileExtrasSection()}</div>`;

    loadProfilePosts(box, u.id, false);
    loadProfileExtras(box, u.id);
    $('[data-duel]', box)?.addEventListener('click', () => { close(); openChallenge(u); });
    $('[data-close]', box).onclick = close;
    $('[data-xfer]', box).onclick = () => { close(); openTransferModal(u.username); };
    const msgBtn = $('[data-msg]', box);
    if (msgBtn) msgBtn.onclick = async () => {
      try { const { room } = await api.post('/rooms/dm', { userId: u.id }); close(); openRoomTab(room); }
      catch (e) { toast(e.message, 'err'); }
    };
    const on = (selector, handler) => { const b = $(selector, box); if (b) b.onclick = () => handler(b); };
    on('[data-add]', () => act(() => api.post('/friends/request', { userId: u.id }), 'Friend request sent 👋'));
    on('[data-accept]', () => act(() => api.post(`/friends/request/${data.incomingRequestId}/respond`, { accept: true }), 'You are now friends'));
    on('[data-decline]', () => act(() => api.post(`/friends/request/${data.incomingRequestId}/respond`, { accept: false })));
    on('[data-unfriend]', (b) => {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Tap again to unfriend'; return; }
      act(() => api.post('/friends/remove', { userId: u.id }), `Removed @${u.username}`);
    });
    on('[data-blk]', () => act(
      () => (data.isBlocked ? api.del(`/community/blocks/${u.id}`) : api.post('/community/blocks', { userId: u.id })),
      data.isBlocked ? `Unblocked @${u.username}` : `Blocked @${u.username}`));
    $$('[data-person]', box).forEach((b) => (b.onclick = () => { close(); viewUser(Number(b.dataset.person)); }));
    $$('[data-jrm]', box).forEach((b) => (b.onclick = () => {
      close();
      openRoomTab({ id: Number(b.dataset.jrm), name: b.dataset.jname, icon: b.dataset.jic || '💬' });
    }));
  }

  paint();
}
