// Contests Screen — exact match to Screenshot 17 (Live / Upcoming / Ended with live ticking countdown).
import { api } from '../api.js';
import { openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { setDrawerContestCount } from '../drawer.js';
import { $, $$, esc } from '../ui.js';

let container = null;
let filter = 'all'; // all | live | upcoming | ended
let data = null;
let tickTimer = null;

function formatCountdown(isoStr) {
  if (!isoStr) return '';
  const target = new Date(String(isoStr).includes('T') ? isoStr : String(isoStr).replace(' ', 'T') + 'Z').getTime();
  const diff = Math.max(0, Math.floor((target - Date.now()) / 1000));
  if (diff <= 0) return 'Ended';
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function renderContests(root) {
  container = root;
  if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  await loadContests();
}

async function loadContests() {
  if (!container?.isConnected) return;
  try {
    data = await api.get('/community/contests');
    setDrawerContestCount(data.liveCount || 0);
    paint();
    if (!tickTimer) {
      tickTimer = setInterval(() => {
        if (!container?.isConnected) { clearInterval(tickTimer); tickTimer = null; return; }
        $$('[data-ends]', container).forEach((el) => {
          el.textContent = `⏱ Ends in ${formatCountdown(el.dataset.ends)}`;
        });
      }, 1000);
    }
  } catch (e) {
    container.innerHTML = `<div class="v2-sub-shell"><div class="v2-sub-header"><div class="v2-sh-row"><button class="v2-back-btn" id="ct-back">←</button><h2>Contests</h2><span></span></div></div><div class="v2-page v2-sub-body"><div class="v2-card v2-empty">${esc(e.message)}</div></div></div>`;
    $('#ct-back', container).onclick = () => Tabs.goBack();
  }
}

function contestCardHtml(c) {
  const gradMap = {
    cyan:   'linear-gradient(135deg, #22c1f8 0%, #008ad1 60%, #0b5d99 100%)',
    gold:   'linear-gradient(135deg, #f59e0b 0%, #ea580c 55%, #b45309 100%)',
    purple: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 60%, #4c1d95 100%)',
  };
  const bg = gradMap[c.bannerStyle] || gradMap.cyan;
  const top3 = (c.prizes || []).slice(0, 3);
  const extra = Math.max(0, (c.prizes || []).length - 3);
  const statusPill = c.status === 'live'
    ? '<span class="v2-ct-pill live">● Live</span>'
    : c.status === 'upcoming'
      ? '<span class="v2-ct-pill up">🕒 Upcoming</span>'
      : '<span class="v2-ct-pill end">🏳️ Ended</span>';

  return `
    <div class="v2-card v2-ct-card">
      <div class="v2-ct-banner" style="background:${bg}">
        <div class="v2-ct-trophy">🏆</div>
        <div class="v2-ct-banner-pills">
          ${statusPill}
          ${c.status === 'live'
            ? `<span class="v2-ct-pill time" data-ends="${esc(c.endsAt)}">⏱ Ends in ${formatCountdown(c.endsAt)}</span>`
            : c.status === 'upcoming'
              ? '<span class="v2-ct-pill time">🕒 Starting soon</span>'
              : '<span class="v2-ct-pill time">⏱ Completed</span>'}
        </div>
      </div>
      <div class="v2-ct-body">
        <div class="v2-ct-title-row">
          <b>${esc(c.title)}</b>
          <span class="v2-ct-pool">🪙 ${Number(c.prizePool || 0).toLocaleString()}</span>
        </div>
        <div class="v2-ct-meta">📊 ${esc(c.category)}</div>
        ${c.qualifyingRule ? `<div class="v2-ct-rule">${esc(c.qualifyingRule)}</div>` : ''}
        ${c.roomId ? `
          <button class="v2-ct-room-pill" data-ctroom="${c.roomId}" data-ctname="${esc(c.roomName)}">
            🚪 ${esc(c.roomName)} ›
          </button>` : ''}
        ${top3.length ? `
          <div class="v2-ct-prizes">
            ${top3.map((amt, i) => `
              <span class="v2-ct-pchip">
                <i class="v2-medal m${i + 1}">${i + 1}</i> ${Number(amt).toLocaleString()}
              </span>`).join('')}
            ${extra > 0 ? `<span class="v2-ct-pchip">+${extra}</span>` : ''}
          </div>` : ''}
      </div>
    </div>`;
}

function paint() {
  const items = data?.contests || [];
  const live = items.filter((c) => c.status === 'live');
  const upcoming = items.filter((c) => c.status === 'upcoming');
  const ended = items.filter((c) => c.status === 'ended');

  container.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="ct-back">←</button>
          <h2>Contests</h2>
          <button class="v2-sh-act" id="ct-ref" title="Refresh">↻</button>
        </div>
      </div>

      <div class="v2-page v2-sub-body">
        <div class="v2-chip-scroll">
          <button class="v2-fchip ${filter === 'all' ? 'active' : ''}" data-cf="all">🏆 All</button>
          <button class="v2-fchip ${filter === 'live' ? 'active' : ''}" data-cf="live">⚡ Live <span>${live.length}</span></button>
          <button class="v2-fchip ${filter === 'upcoming' ? 'active' : ''}" data-cf="upcoming">🕒 Upcoming <span>${upcoming.length}</span></button>
          <button class="v2-fchip ${filter === 'ended' ? 'active' : ''}" data-cf="ended">🏳️ Ended</button>
        </div>

        ${(filter === 'all' || filter === 'live') && live.length ? `
          <div class="v2-sec-head"><h3>Live now</h3><span class="muted">${live.length}</span></div>
          <div class="v2-stack">${live.map(contestCardHtml).join('')}</div>` : ''}

        ${(filter === 'all' || filter === 'upcoming') && upcoming.length ? `
          <div class="v2-sec-head"><h3>Upcoming</h3><span class="muted">${upcoming.length}</span></div>
          <div class="v2-stack">${upcoming.map(contestCardHtml).join('')}</div>` : ''}

        ${(filter === 'all' || filter === 'ended') && ended.length ? `
          <div class="v2-sec-head"><h3>Ended</h3><span class="muted">${ended.length}</span></div>
          <div class="v2-stack">${ended.map(contestCardHtml).join('')}</div>` : ''}

        ${!items.length ? '<div class="v2-card v2-empty">No contests active right now — check back soon!</div>' : ''}
      </div>
    </div>
  `;

  $('#ct-back', container).onclick = () => Tabs.goBack();
  $('#ct-ref', container).onclick = loadContests;
  $$('[data-cf]', container).forEach((b) => (b.onclick = () => { filter = b.dataset.cf; paint(); }));
  $$('[data-ctroom]', container).forEach((b) => (b.onclick = () => {
    openRoomTab({ id: Number(b.dataset.ctroom), name: b.dataset.ctname || 'Contest Room', icon: '🏆' });
  }));
}
