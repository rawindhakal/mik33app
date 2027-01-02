// A person's profile as its own full page — yours and everyone else's look the same.
import { reportSheet } from '../safety-ui.js';
import { api } from '../api.js';
import { State, openTab } from '../app.js';
import { openRoomTab } from './chat.js';
import { openTransferModal } from './transfer.js';
import { $, $$, esc, avatarHtml, roleBadge, roleColorClass, toast, nameClass } from '../ui.js';
import { chips, coverStyle, levelBar, profileSections, compact } from '../profile-sections.js';
import { loadProfileExtras, profileExtrasSection } from '../profile-extras.js';
import { overlay, renderGrid, skeletonGrid, openCollections } from '../discover-ui.js';
import { openPeople } from '../social-ui.js';
import { openChallenge } from '../lounge-games.js';

const STATUS = { online: 'Online', busy: 'DND', away: 'Away', dnd: 'DND', offline: 'Offline' };
const STAFF_ROLES = ['super_admin', 'platform_admin', 'admin', 'staff', 'moderator'];

/** The one button that says how you two are connected. */
export function followLabel(r) {
  if (r.friend) return '🤝 Friends';
  if (r.following) return '✓ Following';
  return r.followedBy ? '＋ Follow back' : '＋ Follow';
}

export async function viewUser(userId) {
  if (!userId) return;
  const own = userId === State.me?.id;
  const { bg, close } = overlay(`
    <div class="dc-bar pp-bar">
      <button class="dc-back" data-back aria-label="Back">←</button>
      <b class="pp-bar-name" data-barname></b>
      <button class="dc-saved" data-menu title="More" aria-label="More options" hidden>⋯</button>
    </div>
    <div class="dc-scroll pp-scroll"><div class="pp-load">Loading…</div></div>`, 'pp-page');
  const page = $('.pp-scroll', bg);

  let data, social;
  const load = async () => { [data, social] = await Promise.all([api.get(`/users/${userId}`), api.get(`/social/profile/${userId}`)]); };
  try { await load(); }
  catch (e) { page.innerHTML = `<p class="pf-empty">${esc(e.message)}</p>`; return; }
  if (!bg.isConnected) return;

  const relation = () => social.relation;
  const canMessage = () => !own && (relation().friend || data.user.isBot || STAFF_ROLES.includes(State.me?.role));

  function header() {
    const u = data.user;
    const r = relation();
    $('[data-barname]', bg).textContent = `@${u.username}`;
    $('[data-barname]', bg).className = nameClass(u);
    const count = (n, label, list) => `<${list ? `button type="button" data-pl="${list}"` : 'div'}><b>${compact(n)}</b><span>${label}</span></${list ? 'button' : 'div'}>`;
    const note = own || data.isBlocked || u.isBot || r.official ? ''
      : r.friend ? 'You follow each other — you can message and see friends-only posts.'
        : r.following ? `Waiting for @${esc(u.username)} to follow you back to unlock messages.`
          : r.followedBy ? `@${esc(u.username)} follows you. Follow back to become friends.` : '';
    $('[data-head]', page).innerHTML = `
      <div class="pp-cover" style="${coverStyle(u.username)}"></div>
      <div class="pp-head">
        <span class="pp-ava">${avatarHtml(u.avatar, u.username, 'lg', u.activeFrame)}<span class="st-dot ${u.online ? 'online' : 'offline'}"></span></span>
        <h2 class="uname ${roleColorClass(u, State.me?.id)}">${esc(u.displayName || u.username)}</h2>
        <div class="pp-sub">@${esc(u.username)} ${roleBadge(u, { full: true })} · ${u.online ? STATUS[u.status] || 'Online' : 'Offline'}</div>
        ${u.mood ? `<p class="pp-mood">${esc(u.mood)}</p>` : ''}
        ${u.bio || u.statusMessage ? `<p class="pp-bio">${esc(u.bio || u.statusMessage)}</p>` : ''}
        <div class="pp-counts">
          ${count(social.posts, 'Posts')}${count(social.followers, 'Followers', 'followers')}${count(social.following, 'Following', 'following')}${count(social.friends, 'Friends')}
        </div>
        <div class="pp-actions">${own
          ? '<button type="button" class="pp-main ghost" data-edit>✏️ Edit profile</button><button type="button" class="pp-main ghost" data-saved>🔖 Saved</button>'
          : data.isBlocked
            ? '<button type="button" class="pp-main" data-unblock>Unblock</button>'
            : `<button type="button" class="pp-main ${r.following ? 'ghost' : ''}" data-follow ${r.official ? 'disabled' : ''}>${followLabel(r)}</button>
               ${canMessage() ? '<button type="button" class="pp-main dark" data-msg>💬 Message</button>' : ''}
               <button type="button" class="pp-ic" data-xfer title="Send credits" aria-label="Send credits">💳</button>
               ${u.isBot ? '' : '<button type="button" class="pp-ic" data-duel title="Challenge" aria-label="Challenge">⚔️</button>'}`}
        </div>
        ${note ? `<p class="pp-note">${note}</p>` : ''}
      </div>`;
    $('[data-menu]', bg).hidden = own;
    bind();
  }

  async function follow() {
    const u = data.user;
    const r = relation();
    const b = $('[data-follow]', page);
    if (r.following && !b.dataset.sure) {
      b.dataset.sure = '1'; b.textContent = 'Tap again to unfollow';
      setTimeout(() => { if (b.isConnected && b.dataset.sure) { delete b.dataset.sure; b.textContent = followLabel(relation()); } }, 3000);
      return;
    }
    b.disabled = true;
    try {
      const res = r.following ? await api.del(`/social/follow/${userId}`) : await api.post(`/social/follow/${userId}`);
      social = { ...social, ...res, posts: social.posts };
      data.relation = res.relation.friend ? 'friend' : 'none';
      toast(!res.relation.following ? `Unfollowed @${u.username}` : res.relation.friend ? `You and @${u.username} are friends now 🎉` : `Following @${u.username}`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
    header();
  }

  function bind() {
    const u = data.user;
    const on = (sel, fn) => { const b = $(sel, page); if (b) b.onclick = fn; };
    $$('[data-pl]', page).forEach((b) => (b.onclick = () => openPeople(userId, b.dataset.pl)));
    on('[data-follow]', follow);
    on('[data-edit]', () => { close(); openTab('edit_profile'); });
    on('[data-saved]', () => openCollections());
    on('[data-xfer]', () => openTransferModal(u.username));
    on('[data-duel]', () => { close(); openChallenge(u); });
    on('[data-unblock]', () => block(false));
    on('[data-msg]', async () => {
      try { const { room } = await api.post('/rooms/dm', { userId: u.id }); openRoomTab(room); }
      catch (e) { toast(e.message, 'err'); }
    });
  }

  async function block(yes) {
    const u = data.user;
    try {
      if (yes) await api.post('/community/blocks', { userId: u.id }); else await api.del(`/community/blocks/${u.id}`);
      toast(yes ? `Blocked @${u.username}` : `Unblocked @${u.username}`, 'ok');
      await load(); header();
    } catch (e) { toast(e.message, 'err'); }
  }

  $('[data-menu]', bg).onclick = () => {
    const u = data.user;
    const r = relation();
    const sheet = document.createElement('div');
    sheet.className = 'modal-bg xs-bg';
    sheet.innerHTML = `<div class="modal xs"><i class="xs-grip"></i>
      ${r.official ? '' : `<button type="button" class="xs-row" data-a="mute">${r.muted ? '🔔 Show their posts' : '🔕 Mute their posts'}</button>`}
      <button type="button" class="xs-row" data-a="link">🔗 Copy profile link</button>
      <button type="button" class="xs-row danger" data-a="block">${data.isBlocked ? 'Unblock' : '🚫 Block'} @${esc(u.username)}</button>
      <button type="button" class="xs-row" data-a="report">🚩 Report @${esc(u.username)}</button>
      <button type="button" class="xs-row" data-a="x">Cancel</button></div>`;
    $('#modal-root').appendChild(sheet);
    sheet.onclick = async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a && e.target !== sheet) return;
      sheet.remove();
      if (a === 'link') navigator.clipboard.writeText(`${location.origin}/u/${u.username}`).then(() => toast('Link copied', 'ok'), () => toast(`${location.origin}/u/${u.username}`));
      if (a === 'report') reportSheet('user', u.id, `Report @${u.username}`);
      if (a === 'block') await block(!data.isBlocked);
      if (a === 'mute') {
        try {
          const res = r.muted ? await api.del(`/social/mute/${userId}`) : await api.post(`/social/mute/${userId}`);
          social.relation = res.relation;
          toast(res.relation.muted ? 'Their posts are muted' : 'Unmuted', 'ok');
        } catch (err) { toast(err.message, 'err'); }
      }
    };
  };

  page.innerHTML = `
    <div data-head></div>
    <div class="pp-tabs" role="tablist"><button type="button" class="on" data-tab="posts">Posts</button><button type="button" data-tab="about">About</button></div>
    <div data-pane="posts">${skeletonGrid(4)}</div>
    <div data-pane="about" class="pp-about pf-body" hidden></div>`;
  header();

  let aboutDone = false;
  const about = () => {
    if (aboutDone) return; aboutDone = true;
    const u = data.user;
    const host = $('[data-pane="about"]', page);
    host.innerHTML = `<div class="pf-chips">${chips(u)}</div>${levelBar(u)}
      ${data.joinedRooms?.length ? `<div class="pf-rooms">${data.joinedRooms.map((r) => `<button class="v2-pill-btn" data-jrm="${r.id}" data-jname="${esc(r.name)}" data-jic="${esc(r.icon || '💬')}">In ${esc(r.icon || '💬')} ${esc(r.name)}</button>`).join('')}</div>` : ''}
      ${profileSections(data, { own, posts: false })}${profileExtrasSection()}`;
    loadProfileExtras(host, u.id);
    $$('[data-person]', host).forEach((b) => (b.onclick = () => viewUser(Number(b.dataset.person))));
    $$('[data-go]', host).forEach((b) => (b.onclick = () => { close(); openTab(b.dataset.go); }));
    $$('[data-jrm]', host).forEach((b) => (b.onclick = () => openRoomTab({ id: Number(b.dataset.jrm), name: b.dataset.jname, icon: b.dataset.jic || '💬' })));
  };
  $$('[data-tab]', page).forEach((t) => (t.onclick = () => {
    $$('[data-tab]', page).forEach((x) => x.classList.toggle('on', x === t));
    $$('[data-pane]', page).forEach((p) => { p.hidden = p.dataset.pane !== t.dataset.tab; });
    if (t.dataset.tab === 'about') about();
  }));

  const posts = $('[data-pane="posts"]', page);
  try {
    const { items } = await api.get(`/buzz/user/${userId}?limit=60&layout=grid`);
    posts.innerHTML = '';
    if (!items?.length) posts.innerHTML = `<p class="pf-empty">${own ? 'You haven’t posted yet. Tap ＋ on the feed to share something!' : 'No posts to show yet.'}</p>`;
    else renderGrid(posts, items);
  } catch (e) { posts.innerHTML = `<p class="pf-empty">${esc(e.message)}</p>`; }
}
