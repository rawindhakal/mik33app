// Leaderboards & Detail Podium Screen — exact match to Screenshots 15 & 16 in mig33 theme.
import { api } from '../api.js';
import { openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, roleColorClass, toast } from '../ui.js';
import { viewUser } from './usermodal.js';

let container = null;
let period = 'daily'; // daily | weekly | monthly
let catFilter = 'all'; // all | gifts_rooms | games | levels
let activeBoardId = null; // null = overview, string = detail ranking view
let dataCache = null;

const BOARD_META = {
  top_chatrooms:      { ic: '🚪', bg: '#e0f2fe', unitWord: 'rooms' },
  top_gift_senders:   { ic: '➤',  bg: '#ede9fe', unitWord: 'participants' },
  top_gift_receivers: { ic: '🎁', bg: '#e0f2fe', unitWord: 'participants' },
  top_game_players:   { ic: '🎮', bg: '#ede9fe', unitWord: 'participants' },
  top_game_winners:   { ic: '🏆', bg: '#ede9fe', unitWord: 'participants' },
  top_royale:         { ic: '⚔️', bg: '#fee2e2', unitWord: 'participants' },
  top_lowcard:        { ic: '🃏', bg: '#fef3c7', unitWord: 'participants' },
  top_dice:           { ic: '🎲', bg: '#fee2e2', unitWord: 'participants' },
  top_teenpatti:      { ic: '👑', bg: '#ffedd5', unitWord: 'participants' },
  top_levels:         { ic: '⭐', bg: '#dcfce7', unitWord: 'players' },
};

export async function renderLeaderboard(root) {
  container = root;
  activeBoardId = null;
  await fetchAndPaint();
}

async function fetchAndPaint() {
  if (!container?.isConnected) return;
  try {
    dataCache = await api.get(`/community/leaderboards?period=${period}`);
    if (activeBoardId) paintDetail();
    else paintOverview();
  } catch (e) {
    container.innerHTML = `<div class="v2-sub-shell"><div class="v2-sub-header"><div class="v2-sh-row"><button class="v2-back-btn" id="lb-back">←</button><h2>Leaderboards</h2><span></span></div></div><div class="v2-page v2-sub-body"><div class="v2-card v2-empty">${esc(e.message)}</div></div></div>`;
    $('#lb-back', container).onclick = () => Tabs.goBack();
  }
}

function periodLabel() {
  return period === 'daily' ? 'Today' : period === 'weekly' ? 'This week' : 'This month';
}

function podiumHtml(board, { withPedestal = false } = {}) {
  const items = board?.items || [];
  if (!items.length) return '<div class="v2-empty" style="padding:18px 8px">No rankings yet for this period — jump into a room or game!</div>';
  const slots = [items[1], items[0], items[2]]; // 2nd (left), 1st (center), 3rd (right)
  const ranks = [2, 1, 3];
  const ringCols = ['#94a3b8', '#f59e0b', '#d97706'];

  return `
    <div class="v2-podium ${withPedestal ? 'with-ped' : ''}">
      ${slots.map((it, idx) => {
        const rk = ranks[idx];
        if (!it) return `<div class="v2-pod-col r${rk}"></div>`;
        const isFirst = rk === 1;
        return `
          <div class="v2-pod-col r${rk} clickable" data-pclick="${board.isRoom ? `room:${it.id}` : `user:${it.id}`}">
            ${isFirst ? '<div class="v2-crown">👑</div>' : '<div class="v2-crown-sp"></div>'}
            <div class="v2-pod-ring" style="border-color:${ringCols[idx]}">
              ${board.isRoom
                ? `<div class="v2-pod-room-ic">${esc(it.icon || '🚪')}</div>`
                : avatarHtml(it.avatar, it.username, isFirst ? 'md' : 'sm', it.activeFrame)}
              <span class="v2-pod-num" style="background:${ringCols[idx]}">${rk}</span>
            </div>
            <div class="v2-pod-name ${board.isRoom ? '' : `uname ${roleColorClass(it)}`}">${esc(board.isRoom ? it.name : it.username)}</div>
            <div class="v2-pod-score">${esc(it.scoreLabel || `${it.score}`)}</div>
            ${withPedestal ? `<div class="v2-pedestal p${rk}"></div>` : ''}
          </div>`;
      }).join('')}
    </div>`;
}

function paintOverview() {
  const boards = dataCache?.boards || {};
  const featured = boards.top_gift_senders?.items?.length ? boards.top_gift_senders : boards.top_chatrooms;
  const giftsRoomsList = ['top_chatrooms', 'top_gift_senders', 'top_gift_receivers'].map((k) => boards[k]).filter(Boolean);
  const gamesList = ['top_game_players', 'top_game_winners', 'top_royale', 'top_lowcard', 'top_dice', 'top_teenpatti'].map((k) => boards[k]).filter(Boolean);
  const funList = ['top_levels'].map((k) => boards[k]).filter(Boolean);

  const rowHtml = (b) => {
    const m = BOARD_META[b.id] || { ic: '🏆', bg: '#e0f2fe', unitWord: 'participants' };
    const n = b.items?.length || 0;
    return `
      <button class="v2-lb-cat-row" data-openboard="${b.id}">
        <span class="v2-set-ic" style="background:${m.bg}">${m.ic}</span>
        <span class="v2-set-txt">
          <b>${esc(b.title)}</b>
          <small>${n > 0 ? `${n} ${m.unitWord}` : 'No one yet'}</small>
        </span>
        <span class="v2-chev">›</span>
      </button>`;
  };

  container.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header has-pill">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="lb-back">←</button>
          <h2>Leaderboards</h2>
          <div class="flex" style="gap:4px">
            <button class="v2-sh-act" id="lb-ref" title="Refresh">↻</button>
            <button class="v2-sh-act" data-open-drawer title="Menu">☰</button>
          </div>
        </div>
        <div class="v2-float-tabs three">
          ${[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([k, lbl]) => `
            <button class="v2-ft-btn ${period === k ? 'active' : ''}" data-per="${k}">${lbl}</button>`).join('')}
        </div>
      </div>

      <div class="v2-page v2-sub-body">
        <div class="v2-chip-scroll">
          <button class="v2-fchip ${catFilter === 'all' ? 'active' : ''}" data-cf="all">⊞ All</button>
          <button class="v2-fchip ${catFilter === 'gifts_rooms' ? 'active' : ''}" data-cf="gifts_rooms">🎁 Gifts &amp; rooms</button>
          <button class="v2-fchip ${catFilter === 'games' ? 'active' : ''}" data-cf="games">🎮 Games</button>
          <button class="v2-fchip ${catFilter === 'levels' ? 'active' : ''}" data-cf="levels">⭐ Levels</button>
        </div>

        ${featured ? `
        <div class="v2-card v2-podium-card">
          <div class="v2-pc-head">
            <span class="v2-set-ic" style="background:#ede9fe">${BOARD_META[featured.id]?.ic || '🏆'}</span>
            <div style="flex:1">
              <b>${esc(featured.title)}</b>
              <div class="muted" style="font-size:12px">${periodLabel()} · top 3</div>
            </div>
            <button class="v2-see-all" data-openboard="${featured.id}">See all ›</button>
          </div>
          ${podiumHtml(featured)}
        </div>` : ''}

        ${(catFilter === 'all' || catFilter === 'gifts_rooms') ? `
        <div class="v2-sec-head"><h3>Gifts &amp; chatrooms</h3><span class="muted">${giftsRoomsList.length}</span></div>
        <div class="v2-card v2-list-card">${giftsRoomsList.map(rowHtml).join('')}</div>` : ''}

        ${(catFilter === 'all' || catFilter === 'games') ? `
        <div class="v2-sec-head"><h3>Chatroom games</h3><span class="muted">${gamesList.length}</span></div>
        <div class="v2-card v2-list-card">${gamesList.map(rowHtml).join('')}</div>` : ''}

        ${(catFilter === 'all' || catFilter === 'levels') ? `
        <div class="v2-sec-head"><h3>Community Levels</h3><span class="muted">${funList.length}</span></div>
        <div class="v2-card v2-list-card">${funList.map(rowHtml).join('')}</div>` : ''}
      </div>
    </div>
  `;

  $('#lb-back', container).onclick = () => Tabs.goBack();
  $('#lb-ref', container).onclick = fetchAndPaint;
  $$('[data-per]', container).forEach((b) => (b.onclick = () => { period = b.dataset.per; fetchAndPaint(); }));
  $$('[data-cf]', container).forEach((b) => (b.onclick = () => { catFilter = b.dataset.cf; paintOverview(); }));
  $$('[data-openboard]', container).forEach((b) => (b.onclick = () => { activeBoardId = b.dataset.openboard; paintDetail(); }));
  wireClicks();
}

function paintDetail() {
  const board = dataCache?.boards?.[activeBoardId];
  if (!board) { activeBoardId = null; return paintOverview(); }
  const rest = (board.items || []).slice(3);

  container.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header has-pill">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="lbd-back">←</button>
          <h2>${esc(board.title)}</h2>
          <div class="flex" style="gap:4px">
            <button class="v2-sh-act" id="lbd-ref" title="Refresh">↻</button>
            <button class="v2-sh-act" id="lbd-info" title="About rankings">?</button>
            <button class="v2-sh-act" data-open-drawer title="Menu">☰</button>
          </div>
        </div>
        <div class="v2-float-tabs three">
          ${[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([k, lbl]) => `
            <button class="v2-ft-btn ${period === k ? 'active' : ''}" data-per="${k}">${lbl}</button>`).join('')}
        </div>
      </div>

      <div class="v2-page v2-sub-body">
        <div class="v2-card v2-podium-card">
          ${podiumHtml(board, { withPedestal: true })}
        </div>

        <div class="v2-sec-head"><h3>Rankings</h3><span class="muted">${periodLabel()}</span></div>
        <div class="v2-card v2-list-card">
          ${rest.length
            ? rest.map((it) => `
              <div class="v2-rk-row clickable" data-pclick="${board.isRoom ? `room:${it.id}` : `user:${it.id}`}">
                <span class="v2-rk-num">${it.rank}</span>
                ${board.isRoom
                  ? `<span class="v2-set-ic" style="background:var(--accent-soft)">${esc(it.icon || '🚪')}</span>`
                  : avatarHtml(it.avatar, it.username, 'sm', it.activeFrame)}
                <div class="v2-rk-mid">
                  <b class="${board.isRoom ? '' : `uname ${roleColorClass(it)}`}">${esc(board.isRoom ? it.name : it.username)}</b>
                  <small>${board.isRoom ? `by @${esc(it.ownerName || 'mig33')}` : `Level ${it.level || 1}`}</small>
                </div>
                <div class="v2-rk-val">${esc(it.scoreLabel || String(it.score))}</div>
              </div>`).join('')
            : '<div class="v2-empty">Top 3 shown on podium above!</div>'}
        </div>
      </div>
    </div>
  `;

  $('#lbd-back', container).onclick = () => { activeBoardId = null; paintOverview(); };
  $('#lbd-ref', container).onclick = fetchAndPaint;
  $('#lbd-info', container).onclick = () => toast(`${board.title} updates automatically from live mig33 activity!`, 'ok');
  $$('[data-per]', container).forEach((b) => (b.onclick = () => { period = b.dataset.per; fetchAndPaint(); }));
  wireClicks();
}

function wireClicks() {
  $$('[data-pclick]', container).forEach((el) => (el.onclick = () => {
    const [kind, rawId] = String(el.dataset.pclick || '').split(':');
    const id = Number(rawId);
    if (!id) return;
    if (kind === 'user') viewUser(id);
    else if (kind === 'room') {
      const item = dataCache?.boards?.top_chatrooms?.items?.find((r) => r.id === id);
      openRoomTab({ id, name: item?.name || 'Chatroom', icon: item?.icon || '💬' });
    }
  }));
}
