// Peoples Directory — exact match to Screenshot 14 (Staff, Admins, Moderators with direct DM button).
import { api } from '../api.js';
import { openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, roleColorClass, toast } from '../ui.js';
import { viewUser } from './usermodal.js';

const collapsed = { staff: false, admins: false, mods: false };

function roleBadgeCircle(role) {
  if (role === 'super_admin') return '<span class="v2-rb" style="background:#4cbb17">S</span>';
  if (role === 'staff') return '<span class="v2-rb" style="background:#10b981">S</span>';
  if (role === 'admin' || role === 'platform_admin') return '<span class="v2-rb" style="background:#f59e0b">A</span>';
  if (role === 'moderator') return '<span class="v2-rb" style="background:#8b5cf6">M</span>';
  return '<span class="v2-rb" style="background:#0ea5e9">U</span>';
}

export async function renderPeoples(root) {
  root.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="pp-back" aria-label="Back">←</button>
          <h2>Peoples</h2>
          <button class="v2-sh-act" data-open-drawer title="Menu">☰</button>
        </div>
      </div>
      <div class="v2-page v2-sub-body" id="pp-body"><div class="v2-empty">Loading staff directory…</div></div>
    </div>
  `;
  $('#pp-back', root).onclick = () => Tabs.goBack();

  try {
    const data = await api.get('/community/peoples');
    paint(root, data);
  } catch (e) {
    $('#pp-body', root).innerHTML = `<div class="v2-card v2-empty">${esc(e.message)}</div>`;
  }
}

function paint(root, data) {
  const host = $('#pp-body', root);
  const groups = [
    ['staff', 'Staff', data.staff || []],
    ['admins', 'Admins', data.admins || []],
    ['mods', 'Moderators', data.moderators || []],
  ].filter(([, , list]) => list.length > 0);

  if (!groups.length) {
    host.innerHTML = '<div class="v2-card v2-empty">No staff accounts found yet.</div>';
    return;
  }

  host.innerHTML = groups.map(([key, title, list]) => `
    <button class="v2-acc-head" data-ptog="${key}">
      <span class="v2-acc-title">${title} <span class="v2-cnt-pill">${list.length}</span></span>
      <span class="v2-acc-chev">${collapsed[key] ? '⌄' : '⌃'}</span>
    </button>
    <div class="v2-card v2-list-card ${collapsed[key] ? 'hidden' : ''}">
      ${list.map((u) => `
        <div class="v2-pp-row">
          <div class="v2-fr-ava clickable" data-view="${u.id}">
            ${avatarHtml(u.avatar, u.username, 'md', u.activeFrame)}
            <span class="st-dot ${u.online ? esc(u.status || 'online') : 'offline'}"></span>
          </div>
          <div class="v2-pp-mid clickable" data-view="${u.id}">
            <div class="v2-pp-name">
              ${roleBadgeCircle(u.role)}
              ${u.verified ? '<span class="v2-ver-check" title="Verified">✓</span>' : ''}
              <b class="uname ${roleColorClass(u)}">${esc(u.username)}</b>
            </div>
            <div class="v2-pp-lvl">🏅 Lv. ${u.level || 1}${u.country ? ` · ${esc(u.country.slice(0, 14))}` : ''}</div>
            ${u.statusMessage ? `<div class="v2-pp-bio">${esc(u.statusMessage)}</div>` : ''}
          </div>
          <button class="v2-dm-circle" data-dm="${u.id}" title="Message @${esc(u.username)}">💬</button>
        </div>`).join('')}
    </div>
  `).join('');

  $$('[data-ptog]', host).forEach((b) => (b.onclick = () => {
    collapsed[b.dataset.ptog] = !collapsed[b.dataset.ptog];
    paint(root, data);
  }));
  $$('[data-view]', host).forEach((el) => (el.onclick = () => viewUser(Number(el.dataset.view))));
  $$('[data-dm]', host).forEach((b) => (b.onclick = async () => {
    try {
      const { room } = await api.post('/rooms/dm', { userId: Number(b.dataset.dm) });
      openRoomTab(room);
    } catch (e) { toast(e.message, 'err'); }
  }));
}
