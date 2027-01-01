// Notifications & Notification Settings — exact match to Screenshots 11, 12 & 13 in mig33 theme.
import { watchLive } from '../live.js';
import { openEvent } from './events.js';
import { openBeam } from '../beam.js';
import { api } from '../api.js';
import { State, loadAlerts, markAlertRead, clearAllAlerts, markAllAlertsRead, deleteAlert, archiveAlert, unarchiveAlert, openTab, openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, giftIconHtml, timeAgo, toast } from '../ui.js';
import { viewUser } from './usermodal.js';
import { openPostDetail } from '../discover-ui.js';

let container = null;
let bound = false;
let activeFilter = 'all'; // a FILTERS key, or 'archived'
let subView = 'list'; // list | settings
let prefs = null;

const FILTERS = [
  ['all', 'All', null],
  ['likes', 'Likes', ['buzz_like']],
  ['comments', 'Comments', ['buzz_comment', 'mention', 'buzz_repost']],
  ['follows', 'Follows', ['follow', 'friend_request', 'friend_accept', 'footprint']],
  ['rewards', 'Rewards', ['gift', 'credit', 'level_up', 'achievement', 'tournament', 'event']],
  ['system', 'System', ['system', 'announcement']],
];

const matchesFilter = (a, f) => {
  const types = FILTERS.find((t) => t[0] === f)?.[2];
  return !types || types.includes(a.type);
};

// "Ram and 12 others reacted to your post" instead of thirteen separate rows.
function groupAlerts(list) {
  const out = [];
  const map = new Map();
  for (const a of list) {
    const b = a.body || {};
    const post = ['buzz_like', 'buzz_comment', 'buzz_repost'].includes(a.type) && b.buzzId;
    const key = a.type === 'footprint' ? `${a.type}:${a.isRead}` : post ? `${a.type}:${b.buzzId}` : null;
    if (!key) { out.push(a); continue; }
    let g = map.get(key);
    if (!g) { g = { ...a, groupIds: [a.id], names: [b.fromName].filter(Boolean) }; map.set(key, g); out.push(g); }
    else {
      g.groupIds.push(a.id);
      if (b.fromName && !g.names.includes(b.fromName)) g.names.push(b.fromName);
      if (!a.isRead) g.isRead = false;
    }
  }
  const VERB = { footprint: 'visited your profile', buzz_like: 'liked your post', buzz_comment: 'commented on your post', buzz_repost: 'reposted your post' };
  for (const g of out) {
    if (!g.groupIds || g.names.length < 2) continue;
    const n = g.names;
    const who = n.length === 2 ? `@${n[0]} and @${n[1]}` : `@${n[0]}, @${n[1]} and ${n.length - 2} other${n.length === 3 ? '' : 's'}`;
    g.body = { ...g.body, message: `${who} ${VERB[g.type]}` };
  }
  return out;
}

const BADGE = {
  follow: ['➕', '#0ea5e9'], friend_request: ['➕', '#0ea5e9'], friend_accept: ['🤝', '#0ea5e9'], footprint: ['👁', '#14b8a6'],
  buzz_like: ['❤️', '#ef4444'], buzz_comment: ['💬', '#6366f1'], buzz_repost: ['🔁', '#10b981'], mention: ['@', '#8b5cf6'],
  gift: ['🎁', '#ec4899'], dm: ['✉️', '#0284c7'], beam_buzz: ['⚡', '#14b8a6'], beam_accept: ['⚡', '#14b8a6'], credit: ['💳', '#f59e0b'],
};
const ICON = { level_up: '🎉', achievement: '🏆', credit: '💳', announcement: '📣', tournament: '🏆', gift: '🎁', event: '🎟️' };
const LEAD = /^[^\p{L}\p{N}@#"“]+/u; // the emoji a message starts with: the picture beside it says the same

function createdAt(ts) {
  return new Date(String(ts || '').includes('T') ? ts : `${String(ts).replace(' ', 'T')}Z`);
}
const isToday = (ts) => !!ts && createdAt(ts).toDateString() === new Date().toDateString();

export async function renderNotifications(root, opts = {}) {
  container = root;
  subView = opts?.subView === 'settings' ? 'settings' : 'list';
  bindEvents();
  if (subView === 'settings') return paintSettings();
  await loadAlerts();
  paintList();
}

export async function renderNotifSettings(root) {
  return renderNotifications(root, { subView: 'settings' });
}

function renderRow(a, archived) {
  const b = a.body || {};
  const raw = String(b.message || a.type);
  const fromName = b.fromName || b.username || '';
  const lead = (raw.match(LEAD)?.[0] || '').trim();
  let text = raw.replace(LEAD, '') || raw;
  const quote = a.type === 'gift' ? text.match(/:\s*"([^"]+)"/) : null;
  if (quote) text = text.replace(quote[0], '');
  const [glyph, color] = BADGE[a.type] || ['', ''];
  const isFollow = ['follow', 'friend_request', 'friend_accept'].includes(a.type) && b.fromId;
  const action = archived
    ? `<button type="button" class="nt-btn" data-unarch="${a.id}">Restore</button>`
    : isFollow
      ? (b.followingBack ? '<span class="nt-done">Following</span>' : `<button type="button" class="nt-btn primary" data-fback="${b.fromId}" data-al="${a.id}">Follow back</button>`)
      : a.type === 'gift' && b.giftId
        ? `<span class="nt-gift">${giftIconHtml(b.giftIcon, 30)}</span><button type="button" class="nt-btn" data-gshare="${Number(b.giftId)}">Share</button>`
      : a.type === 'gift' && b.giftIcon
        ? `<span class="nt-gift">${giftIconHtml(b.giftIcon, 34)}</span>`
        : a.type === 'beam_buzz' ? '<button type="button" class="nt-btn primary" data-go>View</button>' : '';
  return `
    <div class="nt-row ${a.isRead ? '' : 'unread'}" data-aid="${a.id}" data-gids="${(a.groupIds || [a.id]).join(',')}" role="button" tabindex="0">
      <div class="nt-ava" ${b.fromId ? `data-uid="${b.fromId}"` : ''}>
        ${fromName ? avatarHtml({}, fromName, 'md') : `<span class="nt-ic">${esc(ICON[a.type] || (/^\p{Extended_Pictographic}/u.test(lead) ? lead : '🔔'))}</span>`}
        ${fromName && glyph ? `<i style="background:${color}">${glyph}</i>` : ''}
      </div>
      <div class="nt-main">
        <div class="nt-msg">${esc(text).replace(/@[A-Za-z0-9_]{2,24}/g, '<b>$&</b>')}</div>
        ${quote ? `<div class="nt-quote">“${esc(quote[1])}”</div>` : ''}
        <div class="nt-time">${esc(timeAgo(a.createdAt))}</div>
      </div>
      ${action}
      ${archived ? '' : '<button type="button" class="nt-x" data-arch title="Archive" aria-label="Archive">×</button>'}
    </div>`;
}

function paintList() {
  if (!container?.isConnected) return;
  const archived = activeFilter === 'archived';
  const source = archived ? (State.archivedAlerts || []) : State.alerts;
  const shown = archived ? source : groupAlerts(source.filter((a) => matchesFilter(a, activeFilter)));
  const groups = [
    ['New', shown.filter((a) => !archived && !a.isRead)],
    ['Today', shown.filter((a) => (archived || a.isRead) && isToday(a.createdAt))],
    ['Earlier', shown.filter((a) => (archived || a.isRead) && !isToday(a.createdAt))],
  ].filter(([, l]) => l.length);
  const unreadIn = (f) => source.filter((a) => !a.isRead && matchesFilter(a, f)).length;
  const byId = new Map(shown.map((a) => [a.id, a]));

  container.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header has-pill">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="nt-back" aria-label="Back">←</button>
          <h2>${archived ? 'Archived' : 'Notifications'}</h2>
          <div class="flex" style="gap:4px">
            ${!archived && State.alerts.some((a) => !a.isRead) ? '<button class="v2-sh-act" id="nt-readall" title="Mark all as read" aria-label="Mark all as read"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12.5l4.5 4.5L17 6.5"/><path d="M12.5 16.5l.5.5L22 8"/></svg></button>' : ''}
            <button class="v2-sh-act" id="nt-more" title="More" aria-label="More" aria-expanded="false"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/></svg></button>
          </div>
        </div>
        ${archived ? '' : `<div class="v2-float-tabs nt-tabs">${FILTERS.map(([k, lbl]) => {
          const n = k === 'all' ? 0 : unreadIn(k);
          return `<button type="button" class="v2-ft-btn ${activeFilter === k ? 'active' : ''}" data-nf="${k}">${lbl}${n ? `<u>${n > 99 ? '99+' : n}</u>` : ''}</button>`;
        }).join('')}</div>`}
        <div class="nt-menu hidden" id="nt-menu" role="menu">
          <button type="button" role="menuitem" data-menu="settings">⚙️ Settings</button>
          <button type="button" role="menuitem" data-menu="archived">📥 ${archived ? 'Back to notifications' : 'Archived'}</button>
          ${!archived && State.alerts.length ? '<button type="button" role="menuitem" class="danger" data-menu="clear">🗑 Clear all</button>' : ''}
        </div>
      </div>
      <div class="v2-page v2-sub-body nt-body">
        ${groups.length
          ? groups.map(([title, l]) => `<h3 class="nt-head">${title}</h3><div class="nt-list">${l.map((a) => renderRow(a, archived)).join('')}</div>`).join('')
          : `<div class="nt-empty"><span>${archived ? '📥' : '🔔'}</span><b>${archived ? 'Nothing archived' : 'You’re all caught up'}</b><small>${archived ? 'Archived notifications are kept here.' : 'Likes, comments and new followers show up here.'}</small></div>`}
      </div>
    </div>`;

  $('#nt-back', container).onclick = () => { if (archived) { activeFilter = 'all'; paintList(); } else Tabs.goBack(); };
  const readAll = $('#nt-readall', container);
  if (readAll) readAll.onclick = async () => { await markAllAlertsRead(); paintList(); toast('All marked as read', 'ok'); };
  const menu = $('#nt-menu', container);
  $('#nt-more', container).onclick = (e) => { const open = menu.classList.toggle('hidden'); e.currentTarget.setAttribute('aria-expanded', String(!open)); };
  $$('[data-menu]', container).forEach((m) => (m.onclick = async () => {
    menu.classList.add('hidden');
    if (m.dataset.menu === 'settings') { subView = 'settings'; return paintSettings(); }
    if (m.dataset.menu === 'archived') { activeFilter = archived ? 'all' : 'archived'; return paintList(); }
    if (!confirm('Clear all notifications? Archived ones are kept.')) return;
    await clearAllAlerts();
    paintList();
    toast('Notifications cleared', 'ok');
  }));
  $$('[data-nf]', container).forEach((b) => (b.onclick = () => { activeFilter = b.dataset.nf; paintList(); }));

  const seen = (row) => {
    row.dataset.gids.split(',').forEach((x) => markAlertRead(Number(x)));
    row.classList.remove('unread');
  };
  const putAway = async (row) => {
    for (const id of row.dataset.gids.split(',')) await archiveAlert(Number(id));
    paintList();
  };
  $$('.nt-row', container).forEach((row) => {
    const a = byId.get(Number(row.dataset.aid));
    let sx = null; let sy = 0; let swiped = false;
    row.onclick = (e) => {
      if (swiped || e.target.closest('button, [data-uid]') && !e.target.closest('[data-go]')) return;
      seen(row);
      openAlert(a);
    };
    row.onkeydown = (e) => { if (e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); row.click(); } };
    if (archived) return;
    // Swipe left to archive (touch screens; a mouse gets the × button).
    row.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; swiped = false; }, { passive: true });
    row.addEventListener('touchmove', (e) => {
      const dx = e.touches[0].clientX - sx; const dy = e.touches[0].clientY - sy;
      if (dx < -10 && Math.abs(dx) > Math.abs(dy)) { swiped = true; row.style.transform = `translateX(${Math.max(-130, dx)}px)`; }
    }, { passive: true });
    row.addEventListener('touchend', (e) => {
      if (swiped && e.changedTouches[0].clientX - sx < -70) putAway(row);
      else row.style.transform = '';
    }, { passive: true });
  });
  $$('[data-uid]', container).forEach((el) => (el.onclick = (e) => { e.stopPropagation(); seen(el.closest('.nt-row')); viewUser(Number(el.dataset.uid)); }));
  $$('[data-arch]', container).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); putAway(b.closest('.nt-row')); }));
  $$('[data-unarch]', container).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    await unarchiveAlert(Number(b.dataset.unarch));
    paintList();
  }));
  $$('[data-gshare]', container).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    try { const { gift } = await api.get(`/store/gifts/${b.dataset.gshare}`); (await import('../shared-post.js')).openShareGift(gift); }
    catch (err) { toast(err.message, 'err'); }
  }));
  $$('[data-fback]', container).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    b.disabled = true;
    try {
      const r = await api.post(`/social/follow/${b.dataset.fback}`);
      toast(r.relation.friend ? 'You are friends now 🎉' : 'Following', 'ok');
      await markAlertRead(Number(b.dataset.al));
      await loadAlerts();
      paintList();
    } catch (err) { toast(err.message, 'err'); b.disabled = false; }
  }));
}

/** Tapping a row goes to the thing it is about. */
function openAlert(a) {
  const b = a.body || {};
  const room = (isDm) => openRoomTab({ id: Number(b.roomId), name: (isDm ? b.fromName : b.roomName) || 'Chat', icon: isDm ? '✉️' : '💬', isDm, peerId: b.fromId || null });
  if (b.liveId) return watchLive(b.liveId);
  if (b.buzzId) return openPostDetail(Number(b.buzzId));
  if (b.eventId) return openEvent(b.eventId);
  if (a.type === 'announcement') return openTab('announcements');
  if (a.type === 'beam_buzz') return openBeam();
  if (b.roomId) return room(a.type === 'dm' || a.type === 'beam_accept' || !!b.isDm);
  if (b.fromId) return viewUser(Number(b.fromId));
}

async function paintSettings() {
  if (!container?.isConnected) return;
  if (!prefs) {
    try {
      const data = await api.get('/community/settings');
      prefs = data.notifications || {};
    } catch { prefs = {}; }
  }

  const sw = (key, icon, bg, label, sub = '') => `
    <label class="v2-set-row">
      <span class="v2-set-ic" style="background:${bg}">${icon}</span>
      <span class="v2-set-txt">
        <b>${label}</b>
        ${sub ? `<small>${sub}</small>` : ''}
      </span>
      <span class="v2-switch">
        <input type="checkbox" data-npref="${key}" ${prefs[key] !== false ? 'checked' : ''}/>
        <span class="v2-sw-track"></span>
      </span>
    </label>`;

  container.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="ns-back" aria-label="Back">←</button>
          <h2>Notification Settings</h2>
        </div>
      </div>
      <div class="v2-page v2-sub-body">
        <div class="v2-card v2-list-card" id="ns-device"></div>
        <div class="v2-card v2-list-card">
          ${sw('push_enabled', '🔔', '#e0f2fe', 'Push Notifications', 'Turn off to keep your phone quiet; this list still fills')}
        </div>
        <div class="v2-helper-txt">Choose what mig33 notifies you about. These apply to your account on every device.</div>

        <div class="v2-sec-lbl">Gifts &amp; coins</div>
        <div class="v2-card v2-list-card">
          ${sw('gifts_received', '🎁', '#fce7f3', 'Gifts received')}
        </div>

        <div class="v2-sec-lbl">Social</div>
        <div class="v2-card v2-list-card">
          ${sw('new_followers', '👤+', '#dbeafe', 'New followers')}
          ${sw('profile_visits', '👁', '#ccfbf1', 'Profile visits')}
        </div>

        <div class="v2-sec-lbl">Posts</div>
        <div class="v2-card v2-list-card">
          ${sw('comment_like', '❤️', '#fee2e2', 'Likes')}
          ${sw('post_comments', '💬', '#dcfce7', 'Comments')}
          ${sw('live_started', '🔴', '#fee2e2', 'Live video', 'When someone you follow goes live')}
          ${sw('post_suggestions', '✨', '#fef9c3', 'Posts you may like', 'Now and then, when you have been away')}
          ${sw('post_reposts', '🔁', '#dcfce7', 'Reposts')}
          ${sw('mentions', '@', '#ede9fe', 'Mentions')}
        </div>

        <div class="v2-sec-lbl">Achievements</div>
        <div class="v2-card v2-list-card">
          ${sw('achievements', '🏆', '#fef9c3', 'Levels and achievements')}
        </div>

        <div class="v2-lock-note">Coins you receive and direct messages always come through. Those cannot be switched off.</div>
      </div>
    </div>
  `;

  paintDevicePush($('#ns-device', container));

  $('#ns-back', container).onclick = () => {
    if (Tabs.active === 'notif_settings') Tabs.goBack();
    else { subView = 'list'; paintList(); }
  };

  $$('[data-npref]', container).forEach((inp) => (inp.onchange = async () => {
    const key = inp.dataset.npref;
    prefs[key] = inp.checked;
    try {
      await api.patch('/community/settings', { notifications: { [key]: inp.checked } });
    } catch (e) { toast(e.message, 'err'); }
  }));
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:alerts-updated', () => {
    if (container?.isConnected && subView === 'list') paintList();
  });
}

// "This device" row: lets the browser receive push even when mig33 is closed.
async function paintDevicePush(host) {
  if (!host) return;
  const { pushAvailable, pushOn, enablePush, disablePush } = await import('../push.js');
  if (!(await pushAvailable())) {
    host.innerHTML = `<div class="v2-set-row"><span class="v2-set-ic" style="background:#f1f5f9">📵</span><span class="v2-set-txt"><b>Alerts on this device</b><small>Push notifications are not available in this browser</small></span></div>`;
    return;
  }
  const draw = () => {
    const on = pushOn();
    host.innerHTML = `<button class="v2-set-row" id="ns-dev-btn" style="width:100%;text-align:left;background:none;border:0">
      <span class="v2-set-ic" style="background:#e0f2fe">📲</span>
      <span class="v2-set-txt"><b>Alerts on this device</b><small>${on ? 'On — you get alerts even when mig33 is closed. Tap to turn off.' : 'Get alerts even when mig33 is closed. Tap to turn on.'}</small></span></button>`;
    $('#ns-dev-btn', host).onclick = async () => {
      try { if (on) await disablePush(); else await enablePush(); } catch (e) { toast(e.message, 'err'); }
      draw();
    };
  };
  draw();
}
