// Fully functional interactive migAlerts inbox:
// - Live Socket.IO updates + category filters (All, Unread, Friends, Gifts & Coins, Activity)
// - Inline actionable buttons: Accept/Decline friend requests, Message, Open Room, Open Wallet, Open Buzz, View Profile
// - Per-alert mark read, Mark all read, Dismiss single alert, Clear read alerts
import { api } from '../api.js';
import {
  State,
  loadAlerts,
  markAlertsRead,
  markAlertRead,
  deleteAlert,
  clearAlerts,
  openTab,
  openRoomTab,
} from '../app.js';
import { $, $$, esc, giftIconHtml, toast, timeAgo } from '../ui.js';
import { viewUser } from './usermodal.js';

let container = null;
let bound = false;
let activeFilter = 'all';

const ICON = {
  friend_request: '👋',
  friend_accept: '🤝',
  gift: '🎁',
  credit: '💳',
  mention: '💬',
  dm: '✉️',
  footprint: '👣',
  buzz_like: '❤️',
  level_up: '⭐',
  system: '📣',
};

const FILTERS = [
  ['all', 'All'],
  ['unread', 'Unread'],
  ['friends', 'Friends'],
  ['economy', 'Gifts & Coins'],
  ['activity', 'Activity'],
];

function matchesFilter(a, filter) {
  if (filter === 'all') return true;
  if (filter === 'unread') return !a.isRead;
  if (filter === 'friends') return ['friend_request', 'friend_accept', 'dm'].includes(a.type);
  if (filter === 'economy') return ['gift', 'credit'].includes(a.type);
  if (filter === 'activity') return ['mention', 'footprint', 'buzz_like', 'level_up', 'system'].includes(a.type);
  return true;
}

export async function renderNotifications(root) {
  container = root;
  root.innerHTML = `
    <div class="view-head">
      <span class="mig-alert-ic">!</span>
      <h2>migAlerts</h2>
      <span class="sub" id="notif-summary"></span>
      <span class="spacer"></span>
      <button class="btn-ghost btn-sm" id="notif-refresh" title="Refresh alerts">↻ Refresh</button>
      <button class="btn-cyan btn-sm" id="notif-markall">✓ Mark all read</button>
      <button class="btn-ghost btn-sm" id="notif-clearread" title="Remove already-read alerts">🗑 Clear read</button>
    </div>
    <div class="view-body">
      <div class="bz-filters" id="notif-filters" style="margin-bottom:12px"></div>
      <div id="notif-list" class="flex-col" style="gap:8px"></div>
    </div>`;

  $('#notif-refresh', root).onclick = async () => {
    await loadAlerts();
    paint();
    toast('migAlerts refreshed', 'ok');
  };
  $('#notif-markall', root).onclick = async () => {
    await markAlertsRead();
    paint();
    toast('All alerts marked read', 'ok');
  };
  $('#notif-clearread', root).onclick = async () => {
    await clearAlerts(false);
    paint();
    toast('Cleared read alerts', 'ok');
  };

  paint();
  await loadAlerts();
  paint();
  bindEvents();
}

function actionButtonsHtml(a) {
  const b = a.body || {};
  const btns = [];

  if (a.type === 'friend_request') {
    if (b.pending && b.reqId) {
      btns.push(`<button class="btn-ok btn-sm" data-act="accept" data-reqid="${b.reqId}" data-aid="${a.id}">✓ Accept</button>`);
      if (b.fromId) btns.push(`<button class="btn-ghost btn-sm" data-act="decline" data-uid="${b.fromId}" data-aid="${a.id}">✕ Decline</button>`);
    } else if (b.reqId) {
      btns.push(`<span class="muted" style="font-size:11px;font-weight:700">Handled</span>`);
    }
  }
  if ((a.type === 'friend_accept' || a.type === 'dm') && b.fromId) {
    btns.push(`<button class="btn-cyan btn-sm" data-act="dm" data-uid="${b.fromId}" data-aid="${a.id}">💬 Message</button>`);
  }
  if ((a.type === 'gift' || a.type === 'mention') && b.roomId) {
    btns.push(`<button class="btn-cyan btn-sm" data-act="room" data-rid="${b.roomId}" data-aid="${a.id}">💬 Open Room</button>`);
  }
  if (a.type === 'credit') {
    btns.push(`<button class="btn-cyan btn-sm" data-act="wallet" data-aid="${a.id}">💳 Wallet</button>`);
  }
  if (a.type === 'buzz_like') {
    btns.push(`<button class="btn-cyan btn-sm" data-act="buzz" data-aid="${a.id}">⚡ Open Buzz</button>`);
  }
  if (a.type === 'level_up') {
    btns.push(`<button class="btn-cyan btn-sm" data-act="profile-self" data-aid="${a.id}">🏅 My Profile</button>`);
  }
  if (b.fromId) {
    btns.push(`<button class="btn-ghost btn-sm" data-act="view" data-uid="${b.fromId}" data-aid="${a.id}">👤 Profile</button>`);
  }
  return btns.length ? `<div class="ar-actions">${btns.join('')}</div>` : '';
}

function paint() {
  if (!container?.isConnected) return;
  const summary = $('#notif-summary', container);
  const unread = State.alerts.filter((a) => !a.isRead).length;
  if (summary) summary.textContent = unread ? `${unread} unread` : `${State.alerts.length} total`;

  const filterBar = $('#notif-filters', container);
  if (filterBar) {
    filterBar.innerHTML = FILTERS.map(([k, label]) => {
      const count = State.alerts.filter((a) => matchesFilter(a, k)).length;
      return `<button class="bz-chip ${activeFilter === k ? 'active' : ''}" data-nf="${k}">${label}${count ? ` (${count})` : ''}</button>`;
    }).join('');
    $$('[data-nf]', filterBar).forEach((b) => (b.onclick = () => {
      activeFilter = b.dataset.nf;
      paint();
    }));
  }

  const host = $('#notif-list', container);
  if (!host) return;
  const list = State.alerts.filter((a) => matchesFilter(a, activeFilter));
  if (!list.length) {
    host.innerHTML = `<div class="card muted" style="text-align:center;padding:36px">${
      activeFilter === 'unread' ? 'You are all caught up — no unread alerts!' : 'No alerts in this category yet.'
    }</div>`;
    return;
  }

  host.innerHTML = list.map((a) => {
    const icon = a.body?.giftIcon || ICON[a.type] || '📣';
    const msg = a.body?.message || a.type;
    return `
      <div class="alert-row ${a.isRead ? '' : 'unread'}" data-alert-id="${a.id}">
        <span class="ar-icon">${giftIconHtml(icon, 24)}</span>
        <div class="ar-body">
          <div class="ar-msg">${esc(msg)}</div>
          <div class="ar-meta">
            <span>${timeAgo(a.createdAt)}</span>
            ${a.isRead ? '' : '<span class="ar-dot">● New</span>'}
          </div>
          ${actionButtonsHtml(a)}
        </div>
        <button class="ar-del" data-del-alert="${a.id}" title="Dismiss">✕</button>
      </div>`;
  }).join('');

  // Click card to mark read
  $$('.alert-row', host).forEach((row) => {
    row.onclick = (e) => {
      if (e.target.closest('button')) return;
      markAlertRead(Number(row.dataset.alertId));
    };
  });

  // Dismiss single alert
  $$('[data-del-alert]', host).forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      deleteAlert(Number(b.dataset.delAlert));
    };
  });

  // Inline alert actions
  $$('[data-act]', host).forEach((b) => {
    b.onclick = async (e) => {
      e.stopPropagation();
      const act = b.dataset.act;
      const aid = Number(b.dataset.aid);
      if (aid) markAlertRead(aid);

      if (act === 'accept') {
        try {
          await api.post('/friends/accept', { reqId: Number(b.dataset.reqid) });
          toast('Friend request accepted! 🤝', 'ok');
          await loadAlerts();
          paint();
        } catch (err) { toast(err.message, 'err'); }
      } else if (act === 'decline') {
        try {
          await api.post('/friends/remove', { userId: Number(b.dataset.uid) });
          toast('Friend request declined', 'ok');
          await loadAlerts();
          paint();
        } catch (err) { toast(err.message, 'err'); }
      } else if (act === 'dm') {
        try {
          const { room } = await api.post('/rooms/dm', { userId: Number(b.dataset.uid) });
          openRoomTab(room);
        } catch (err) { toast(err.message, 'err'); }
      } else if (act === 'room') {
        try {
          const { rooms } = await api.get('/rooms');
          const r = rooms.find((x) => x.id === Number(b.dataset.rid));
          if (r) openRoomTab(r);
          else { toast('Room is no longer available', 'err'); openTab('rooms'); }
        } catch (err) { toast(err.message, 'err'); }
      } else if (act === 'wallet' || act === 'profile-self') {
        openTab('profile');
      } else if (act === 'buzz') {
        openTab('buzz');
      } else if (act === 'view') {
        viewUser(Number(b.dataset.uid));
      }
    };
  });
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:mikAlert', () => { if (container?.isConnected) paint(); });
  document.addEventListener('mik:alerts-updated', () => { if (container?.isConnected) paint(); });
}
