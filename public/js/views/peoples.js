// Peoples — most active, online, newest members and the team, each with a direct DM button.
import { api } from '../api.js';
import { openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, roleColorClass, toast } from '../ui.js';
import { viewUser } from './usermodal.js';

const TABS = [['active', '🔥 Most active'], ['online', '🟢 Online'], ['new', '✨ New'], ['team', '🛡️ Team']];
let tab = 'active';
let query = '';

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
      <div class="v2-page v2-sub-body" id="pp-body"><div class="v2-empty">Loading people…</div></div>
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

function personRow(u, rank) {
  const medal = rank == null ? '' : `<span class="nx-rank">${['🥇', '🥈', '🥉'][rank] || rank + 1}</span>`;
  return `
    <div class="v2-pp-row">
      ${medal}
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
        <div class="v2-pp-lvl">🏅 Lv. ${u.level || 1}${u.country ? ` · ${esc(u.country.slice(0, 14))}` : ''}${u.score ? ` · ⚡ ${u.score} this week` : ''}</div>
        ${u.statusMessage ? `<div class="v2-pp-bio">${esc(u.statusMessage)}</div>` : ''}
      </div>
      <button class="v2-dm-circle" data-dm="${u.id}" title="Message @${esc(u.username)}">💬</button>
    </div>`;
}

function paint(root, data) {
  const host = $('#pp-body', root);
  const lists = {
    active: data.mostActive || [],
    online: data.onlineNow || [],
    new: data.newMembers || [],
    team: [...(data.staff || []), ...(data.admins || []), ...(data.moderators || [])],
  };

  host.innerHTML = `
    <input class="nx-search" type="search" placeholder="Find someone…" aria-label="Find someone" value="${esc(query)}"/>
    <div class="bz-filters">${TABS.map(([k, label]) => `<button class="bz-chip ${tab === k ? 'active' : ''}" data-ptab="${k}">${label}</button>`).join('')}</div>
    <div class="v2-card v2-list-card" data-plist></div>`;

  const draw = () => {
    const q = query.trim().toLowerCase();
    const list = lists[tab].filter((u) => !q || u.username.toLowerCase().includes(q));
    const box = $('[data-plist]', host);
    box.innerHTML = list.map((u, i) => personRow(u, tab === 'active' && !q ? i : null)).join('') || '<div class="v2-empty">Nobody here yet.</div>';
    $$('[data-view]', box).forEach((el) => (el.onclick = () => viewUser(Number(el.dataset.view))));
    $$('[data-dm]', box).forEach((b) => (b.onclick = async () => {
      try {
        const { room } = await api.post('/rooms/dm', { userId: Number(b.dataset.dm) });
        openRoomTab(room);
      } catch (e) { toast(e.message, 'err'); }
    }));
  };
  $('.nx-search', host).oninput = (e) => { query = e.target.value; draw(); };
  $$('[data-ptab]', host).forEach((b) => (b.onclick = () => { tab = b.dataset.ptab; paint(root, data); }));
  draw();
}
