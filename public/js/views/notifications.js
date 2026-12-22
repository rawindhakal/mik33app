// Notifications & Notification Settings — exact match to Screenshots 11, 12 & 13 in mig33 theme.
import { openBeam } from '../beam.js';
import { api } from '../api.js';
import { State, loadAlerts, markAlertRead, clearAllAlerts, markAllAlertsRead, deleteAlert, archiveAlert, unarchiveAlert, openTab, openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, giftIconHtml, timeAgo, toast } from '../ui.js';
import { viewUser } from './usermodal.js';

let container = null;
let bound = false;
let activeFilter = 'all'; // all | mentions | social | rewards | system | archived
let subView = 'list'; // list | settings
let prefs = null;

const FILTERS = [
  ['all', 'All'],
  ['mentions', 'Mentions'],
  ['social', 'Social'],
  ['rewards', 'Rewards'],
  ['system', 'System'],
  ['archived', 'Archived'],
];

// The three things people open this page for.
const ACTIVITY = [
  ['likes', '❤️', 'Likes', ['buzz_like']],
  ['followers', '👤', 'New followers', ['follow']],
  ['comments', '💬', 'Comments & @', ['buzz_comment', 'mention']],
];

function matchesFilter(a, f) {
  const tile = ACTIVITY.find((t) => t[0] === f);
  if (tile) return tile[3].includes(a.type);
  if (f === 'all' || f === 'archived') return true;
  if (f === 'mentions') return ['mention', 'dm'].includes(a.type);
  if (f === 'social') return ['friend_request', 'friend_accept', 'footprint', 'buzz_like', 'buzz_comment', 'buzz_repost', 'follow'].includes(a.type);
  if (f === 'rewards') return ['gift', 'credit', 'level_up', 'achievement'].includes(a.type);
  if (f === 'system') return ['system', 'announcement'].includes(a.type);
  return true;
}

// "Ram and 12 others reacted to your post" instead of thirteen separate cards.
function groupAlerts(list) {
  const out = [];
  const map = new Map();
  for (const a of list) {
    const b = a.body || {};
    const key = a.type === 'follow' ? 'follow' : ['buzz_like', 'buzz_comment', 'buzz_repost'].includes(a.type) && b.buzzId ? `${a.type}:${b.buzzId}` : null;
    if (!key) { out.push(a); continue; }
    let g = map.get(key);
    if (!g) { g = { ...a, groupIds: [a.id], names: [b.fromName].filter(Boolean) }; map.set(key, g); out.push(g); }
    else {
      g.groupIds.push(a.id);
      if (b.fromName && !g.names.includes(b.fromName)) g.names.push(b.fromName);
      if (!a.isRead) g.isRead = false;
    }
  }
  const VERB = { follow: 'started following you', buzz_like: 'reacted to your post', buzz_comment: 'commented on your post', buzz_repost: 'reposted your post' };
  for (const g of out) {
    if (!g.groupIds || g.groupIds.length < 2) continue;
    const n = g.names;
    const who = n.length <= 1 ? `@${n[0] || 'Someone'}` : n.length === 2 ? `@${n[0]} and @${n[1]}` : `@${n[0]}, @${n[1]} and ${n.length - 2} other${n.length - 2 === 1 ? '' : 's'}`;
    g.body = { ...g.body, message: `${who} ${VERB[g.type]}` };
  }
  return out;
}

function cornerBadge(a) {
  if (a.type === 'follow') return '<span class="v2-nc-b" style="background:#0ea5e9">➕</span>';
  if (a.type === 'buzz_like') return '<span class="v2-nc-b" style="background:#ef4444">❤️</span>';
  if (a.type === 'buzz_comment') return '<span class="v2-nc-b" style="background:#6366f1">💬</span>';
  if (a.type === 'buzz_repost') return '<span class="v2-nc-b" style="background:#10b981">🔁</span>';
  if (a.type === 'follow' || a.type === 'friend_request' || a.type === 'friend_accept') return '<span class="v2-nc-b" style="background:#3b82f6">👤+</span>';
  if (a.type === 'footprint') return '<span class="v2-nc-b" style="background:#14b8a6">👁</span>';
  if (a.type === 'gift') return '<span class="v2-nc-b" style="background:#ec4899">🎁</span>';
  if (a.type === 'mention') return '<span class="v2-nc-b" style="background:#8b5cf6">@</span>';
  if (a.type === 'beam_buzz' || a.type === 'beam_accept') return '<span class="v2-nc-b" style="background:#14b8a6">⚡</span>';
  if (a.type === 'credit') return '<span class="v2-nc-b" style="background:#f59e0b">💳</span>';
  if (a.type === 'level_up' || a.type === 'achievement') return '<span class="v2-nc-b" style="background:#eab308">🏆</span>';
  if (a.type === 'announcement') return '<span class="v2-nc-b" style="background:#14b8a6">📣</span>';
  return '<span class="v2-nc-b" style="background:var(--accent)">🔔</span>';
}

function isToday(ts) {
  if (!ts) return false;
  const d = new Date(String(ts).includes('T') ? ts : String(ts).replace(' ', 'T') + 'Z');
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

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

function paintList() {
  if (!container?.isConnected) return;
  const isArchivedTab = activeFilter === 'archived';
  const source = isArchivedTab ? (State.archivedAlerts || []) : State.alerts;
  const filtered = (isArchivedTab ? source : groupAlerts(source)).filter((a) => matchesFilter(a, activeFilter));
  const todayList = filtered.filter((a) => isToday(a.createdAt));
  const earlierList = filtered.filter((a) => !isToday(a.createdAt));

  const renderCard = (a) => {
    const b = a.body || {};
    const msg = b.message || a.type;
    const fromName = b.fromName || b.username || '';
    const isGift = a.type === 'gift';
    const isFollow = ['follow', 'friend_request', 'friend_accept'].includes(a.type) && b.fromId;
    const quoteMatch = isGift ? String(msg).match(/:\s*"([^"]+)"/) : null;
    const cleanHeadline = quoteMatch ? String(msg).replace(/:\s*"[^"]+"/, '') : msg;

    return `
      <div class="v2-card v2-notif-card ${a.isRead ? '' : 'unread'}" data-aid="${a.id}" data-gids="${(a.groupIds || [a.id]).join(',')}">
        <div class="v2-notif-ava" data-uid="${b.fromId || ''}">
          ${fromName
            ? avatarHtml({}, fromName, 'md')
            : `<div class="v2-notif-ic-circle">${a.type === 'announcement' ? esc(b.icon || '📣') : a.type === 'level_up' ? '🏆' : a.type === 'credit' ? '💳' : '🔔'}</div>`}
          ${cornerBadge(a)}
        </div>
        <div class="v2-notif-body">
          <div class="v2-notif-txt">${esc(cleanHeadline)}</div>
          ${quoteMatch ? `<div class="v2-notif-quote">“${esc(quoteMatch[1])}”</div>` : ''}
          <div class="v2-notif-time">${esc(timeAgo(a.createdAt))}${a.isRead ? '' : ' · <b style="color:var(--accent)">New</b>'}</div>
        </div>
        <div class="v2-notif-right">
          ${isArchivedTab
            ? `<button class="v2-pill-btn" data-unarch="${a.id}" title="Restore to notifications">Restore</button>`
            : isGift && b.giftIcon
              ? `<div class="v2-notif-gift-thumb">${giftIconHtml(b.giftIcon, 34)}</div>`
              : isFollow
                ? (b.followingBack
                  ? '<span class="v2-soft-tag">Following</span>'
                  : `<button class="v2-pill-btn primary" data-fback="${b.fromId}" data-al="${a.id}">Follow back</button>`)
                : a.type === 'beam_buzz'
                    ? '<button class="v2-pill-btn primary" data-beam>View</button>'
                    : a.type === 'announcement'
                    ? `<button class="v2-pill-btn" data-openann="${a.id}">View</button>`
                    : b.roomId
                      ? `<button class="v2-pill-btn" data-openrm="${b.roomId}" data-rmname="${esc(a.type === 'dm' ? (b.fromName || b.roomName || 'DM') : (b.roomName || 'Room'))}" data-isdm="${a.type === 'dm' || b.isDm ? '1' : '0'}" data-peerid="${b.fromId || ''}">Open</button>`
                      : `<button class="v2-icon-x" data-arch="${a.id}" title="Archive">📥</button>`}
        </div>
      </div>`;
  };

  container.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header has-pill">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="nt-back" aria-label="Back">←</button>
          <h2>Notifications</h2>
          <div class="flex" style="gap:4px">
            ${!isArchivedTab && State.alerts.length ? `<button class="v2-sh-act nt-txt" id="nt-readall" title="Mark all as read">Read all</button><button class="v2-sh-act nt-txt nt-danger" id="nt-clear" title="Clear all notifications">Clear</button>` : ''}
            <button class="v2-sh-act" id="nt-settings-btn" title="Notification Settings">⚙️</button>
          </div>
        </div>
        <div class="v2-float-tabs">
          ${FILTERS.map(([k, lbl]) => `
            <button class="v2-ft-btn ${activeFilter === k ? 'active' : ''}" data-nf="${k}">${lbl}</button>`).join('')}
        </div>
      </div>

      <div class="v2-page v2-sub-body">
        ${isArchivedTab ? '' : `<div class="nt-tiles">${ACTIVITY.map(([k, ic, lbl, types]) => {
          const unread = State.alerts.filter((a) => !a.isRead && types.includes(a.type)).length;
          return `<button type="button" class="nt-tile nt-${k} ${activeFilter === k ? 'active' : ''}" data-tile="${k}" aria-pressed="${activeFilter === k}"><i>${ic}${unread ? `<u>${unread > 99 ? '99+' : unread}</u>` : ''}</i><span>${lbl}</span></button>`;
        }).join('')}</div>`}
        ${!filtered.length
          ? `<div class="v2-card v2-empty">${isArchivedTab ? 'No archived notifications yet. Swipe left on any notification to archive it.' : 'You’re all caught up — no notifications here yet!'}</div>`
          : `
            ${todayList.length ? `<div class="v2-sec-head"><h3>Today</h3></div><div class="v2-stack">${todayList.map(renderCard).join('')}</div>` : ''}
            ${earlierList.length ? `<div class="v2-sec-head"><h3>Earlier</h3></div><div class="v2-stack">${earlierList.map(renderCard).join('')}</div>` : ''}
          `}
      </div>
    </div>
  `;

  $('#nt-back', container).onclick = () => Tabs.goBack();
  const readAll = $('#nt-readall', container);
  if (readAll) readAll.onclick = async () => { await markAllAlertsRead(); paintList(); toast('All marked as read', 'ok'); };
  const clearBtn = $('#nt-clear', container);
  if (clearBtn) clearBtn.onclick = async () => {
    if (!confirm('Clear all notifications? Archived ones are kept.')) return;
    await clearAllAlerts();
    paintList();
    toast('Notifications cleared', 'ok');
  };
  $('#nt-settings-btn', container).onclick = () => { subView = 'settings'; paintSettings(); };
  $$('[data-nf]', container).forEach((b) => (b.onclick = () => { activeFilter = b.dataset.nf; paintList(); }));
  $$('[data-tile]', container).forEach((b) => (b.onclick = () => { activeFilter = activeFilter === b.dataset.tile ? 'all' : b.dataset.tile; paintList(); }));
  $$('.v2-notif-card', container).forEach((row) => {
    row.onclick = (e) => {
      if (e.target.closest('button')) return;
      (row.dataset.gids || row.dataset.aid).split(',').forEach((x) => markAlertRead(Number(x)));
      row.classList.remove('unread');
    };
    if (!isArchivedTab) {
      let sx = 0; let sy = 0; let dragging = false;
      const startDrag = (x, y) => { sx = x; sy = y; dragging = true; };
      const moveDrag = (x, y) => {
        if (!dragging) return;
        const dx = x - sx; const dy = y - sy;
        if (dx < -10 && Math.abs(dx) > Math.abs(dy)) {
          row.classList.add('swiping');
          row.style.transform = `translateX(${Math.max(-130, dx)}px)`;
          row.style.opacity = String(Math.max(0.35, 1 + dx / 180));
        }
      };
      const endDrag = async (x, y) => {
        if (!dragging) return;
        dragging = false;
        const dx = x - sx; const dy = y - sy;
        row.classList.remove('swiping');
        if (dx < -60 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          row.style.transition = 'transform .18s ease, opacity .18s ease';
          row.style.transform = 'translateX(-110%)';
          row.style.opacity = '0';
          const gids = (row.dataset.gids || row.dataset.aid).split(',').map(Number);
          setTimeout(async () => { for (const g of gids) await archiveAlert(g); paintList(); }, 180);
        } else {
          row.style.transform = '';
          row.style.opacity = '';
        }
      };
      row.addEventListener('touchstart', (e) => { if (e.touches.length === 1) startDrag(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
      row.addEventListener('touchmove', (e) => { if (e.touches.length === 1) moveDrag(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
      row.addEventListener('touchend', (e) => { if (e.changedTouches.length) endDrag(e.changedTouches[0].clientX, e.changedTouches[0].clientY); }, { passive: true });
      row.addEventListener('mousedown', (e) => { if (e.button === 0 && !e.target.closest('button')) startDrag(e.clientX, e.clientY); });
      row.addEventListener('mousemove', (e) => { if (dragging) moveDrag(e.clientX, e.clientY); });
      row.addEventListener('mouseup', (e) => { if (dragging) endDrag(e.clientX, e.clientY); });
      row.addEventListener('mouseleave', () => { if (dragging) { dragging = false; row.classList.remove('swiping'); row.style.transform = ''; row.style.opacity = ''; } });
    }
  });
  $$('[data-uid]', container).forEach((el) => (el.onclick = (e) => {
    const id = Number(el.dataset.uid);
    if (id) { e.stopPropagation(); viewUser(id); }
  }));
  $$('[data-del]', container).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    await deleteAlert(Number(b.dataset.del));
    paintList();
  }));
  $$('[data-arch]', container).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    await archiveAlert(Number(b.dataset.arch));
    paintList();
  }));
  $$('[data-unarch]', container).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    await unarchiveAlert(Number(b.dataset.unarch));
    paintList();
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
  $$('[data-openann]', container).forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    markAlertRead(Number(b.dataset.openann));
    openTab('announcements');
  }));
  $$('[data-beam]', container).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); openBeam(); }));
  $$('[data-openrm]', container).forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const isDm = b.dataset.isdm === '1';
    openRoomTab({
      id: Number(b.dataset.openrm),
      name: b.dataset.rmname || (isDm ? 'user' : 'Chatroom'),
      icon: isDm ? '✉️' : '💬',
      isDm,
      peerId: b.dataset.peerid ? Number(b.dataset.peerid) : null,
    });
  }));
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
          ${sw('push_enabled', '🔔', '#e0f2fe', 'Push Notifications', 'Receive push notifications for new messages and coins')}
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
          ${sw('post_comments', '💬', '#dcfce7', 'Comments on your posts')}
          ${sw('mentions', '@', '#ede9fe', 'Mentions')}
          ${sw('reel_repost', '🔔', '#f1f5f9', 'Reel repost')}
          ${sw('comment_like', '🔔', '#f1f5f9', 'Comment like')}
        </div>

        <div class="v2-sec-lbl">Stories</div>
        <div class="v2-card v2-list-card">
          ${sw('story_mention', '@', '#ede9fe', 'Story mention')}
          ${sw('story_repost', '📖', '#fae8ff', 'Story repost')}
        </div>

        <div class="v2-sec-lbl">Achievements</div>
        <div class="v2-card v2-list-card">
          ${sw('achievements', '🏆', '#fef9c3', 'Achievements')}
        </div>

        <div class="v2-sec-lbl">Missions</div>
        <div class="v2-card v2-list-card">
          ${sw('mission_reminder', '🔔', '#f1f5f9', 'Mission reminder')}
        </div>

        <div class="v2-sec-lbl">Live</div>
        <div class="v2-card v2-list-card">
          ${sw('live_started', '🔔', '#f1f5f9', 'Live started')}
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
    host.innerHTML = `<div class="v2-row"><span class="v2-set-ic" style="background:#f1f5f9">📵</span><span class="v2-set-tx"><b>Alerts on this device</b><small>Push notifications are not available in this browser</small></span></div>`;
    return;
  }
  const draw = () => {
    const on = pushOn();
    host.innerHTML = `<button class="v2-row" id="ns-dev-btn" style="width:100%;text-align:left;background:none;border:0">
      <span class="v2-set-ic" style="background:#e0f2fe">📲</span>
      <span class="v2-set-tx"><b>Alerts on this device</b><small>${on ? 'On — you get alerts even when mig33 is closed. Tap to turn off.' : 'Get alerts even when mig33 is closed. Tap to turn on.'}</small></span></button>`;
    $('#ns-dev-btn', host).onclick = async () => {
      try { if (on) await disablePush(); else await enablePush(); } catch (e) { toast(e.message, 'err'); }
      draw();
    };
  };
  draw();
}
