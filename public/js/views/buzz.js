// Public BUZZ Feed — Live community broadcast of gifts sent, game wins, level-ups & shoutouts.
import { api } from '../api.js';
import { $, $$, esc, avatarHtml, giftIconHtml, roleBadge, roleColorClass, timeAgo, toast } from '../ui.js';
import { Tabs } from '../tabs.js';
import { viewUser } from './usermodal.js';

let container = null;
let activeFilter = 'all';
let items = [];
let bound = false;

const FILTERS = [
  ['all', '⚡ All Buzz'],
  ['gift', '🎁 Gifts'],
  ['game', '🏆 Game Wins'],
  ['level', '⭐ Levels'],
  ['post', '📣 Shoutouts'],
];

const KIND_BADGE = {
  gift: { label: 'GIFT', cls: 'bz-gift' },
  game: { label: 'BIG WIN', cls: 'bz-game' },
  level: { label: 'LEVEL UP', cls: 'bz-level' },
  post: { label: 'BUZZ', cls: 'bz-post' },
};

export async function renderBuzz(root) {
  container = root;
  root.innerHTML = `
    <div class="view-head">
      <button class="v2-inline-back" id="bz-back" aria-label="Back">←</button>
      <h2>⚡ mig33 Buzz</h2>
      <div class="sub">Live gifts, game wins &amp; community news</div>
      <span class="spacer"></span>
      <button class="btn-ghost btn-sm" id="bz-refresh">↻ Refresh</button>
    </div>
    <div class="view-body">
      <div class="card bz-compose">
        <div class="flex" style="gap:8px">
          <input id="bz-input" maxlength="220" placeholder="Share a public Buzz shoutout with everyone…"/>
          <button class="btn-primary" id="bz-post">Post Buzz</button>
        </div>
      </div>

      <div class="bz-filters" id="bz-filters">
        ${FILTERS.map(([k, lbl]) => `<button class="bz-chip ${activeFilter === k ? 'active' : ''}" data-bf="${k}">${lbl}</button>`).join('')}
      </div>

      <div id="bz-list" class="bz-list"><div class="muted" style="padding:18px;text-align:center">Loading live Buzz…</div></div>
    </div>`;

  $('#bz-refresh', root).onclick = () => loadBuzz();
  $('#bz-back', root).onclick = () => Tabs.goBack();
  $$('[data-bf]', root).forEach((b) => (b.onclick = () => {
    activeFilter = b.dataset.bf;
    $$('[data-bf]', root).forEach((x) => x.classList.toggle('active', x.dataset.bf === activeFilter));
    loadBuzz();
  }));

  const submitPost = async () => {
    const inp = $('#bz-input', root);
    const text = inp.value.trim();
    if (text.length < 2) return toast('Write at least 2 characters', 'err');
    try {
      await api.post('/buzz', { text });
      inp.value = '';
      toast('Buzz posted!', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#bz-post', root).onclick = submitPost;
  $('#bz-input', root).onkeydown = (e) => { if (e.key === 'Enter') submitPost(); };

  bindEvents();
  await loadBuzz();
}

async function loadBuzz() {
  if (!container?.isConnected) return;
  try {
    const res = await api.get(`/buzz?filter=${encodeURIComponent(activeFilter)}&limit=60`);
    items = res.items || [];
    paintList();
  } catch (e) {
    const host = $('#bz-list', container);
    if (host) host.innerHTML = `<div class="muted">${esc(e.message)}</div>`;
  }
}

function paintList() {
  if (!container?.isConnected) return;
  const host = $('#bz-list', container);
  if (!host) return;
  if (!items.length) {
    host.innerHTML = `<div class="card"><div class="muted" style="text-align:center;padding:16px">No Buzz yet in this category — send a gift, win a game, or post a shoutout!</div></div>`;
    return;
  }
  host.innerHTML = items.map((it) => {
    const meta = KIND_BADGE[it.kind] || KIND_BADGE.post;
    return `
      <div class="card bz-card ${meta.cls}" data-bid="${it.id}">
        <div class="bz-card-top">
          <button class="bz-ava-btn" data-view="${it.actorId || ''}">
            ${avatarHtml(it.actorAvatar, it.actorName, 'sm', it.actorFrame)}
          </button>
          <div class="bz-main">
            <div class="bz-meta-row">
              <span class="bz-tag ${meta.cls}">${meta.label}</span>
              ${roleBadge({ role: it.actorRole })}
              <button class="bz-actor uname ${roleColorClass({ id: it.actorId, role: it.actorRole })}" data-view="${it.actorId || ''}">@${esc(it.actorName)}</button>
              ${it.roomName ? `<span class="bz-room">in #${esc(it.roomName)}</span>` : ''}
              <span class="spacer"></span>
              <span class="muted" style="font-size:11px">${esc(timeAgo(it.createdAt))}</span>
            </div>
            <div class="bz-headline"><span class="bz-big-ic">${giftIconHtml(it.icon, 22)}</span> ${esc(it.headline)}</div>
            ${it.detail ? `<div class="bz-detail">${esc(it.detail)}</div>` : ''}
          </div>
        </div>
        <div class="bz-card-foot">
          ${it.amount ? `<span class="bz-amt">💳 ${Number(it.amount).toLocaleString()} migCredit</span>` : '<span></span>'}
          <button class="bz-like-btn ${it.likedByMe ? 'liked' : ''}" data-like="${it.id}">
            ${it.likedByMe ? '❤️' : '🤍'} <span data-lcnt="${it.id}">${it.likes || 0}</span>
          </button>
        </div>
      </div>`;
  }).join('');

  $$('[data-view]', host).forEach((b) => (b.onclick = () => {
    const id = Number(b.dataset.view);
    if (id) viewUser(id);
  }));
  $$('[data-like]', host).forEach((b) => (b.onclick = async () => {
    try {
      const r = await api.post(`/buzz/${b.dataset.like}/like`);
      const item = items.find((x) => x.id === r.id);
      if (item) { item.likes = r.likes; item.likedByMe = r.likedByMe; }
      b.classList.toggle('liked', r.likedByMe);
      b.innerHTML = `${r.likedByMe ? '❤️' : '🤍'} <span data-lcnt="${r.id}">${r.likes}</span>`;
    } catch (e) { toast(e.message, 'err'); }
  }));
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:buzz:new', (e) => {
    const item = e.detail;
    if (!item || !container?.isConnected) return;
    if (activeFilter !== 'all' && item.kind !== activeFilter) return;
    if (items.some((x) => x.id === item.id)) return;
    items.unshift(item);
    if (items.length > 80) items.pop();
    paintList();
  });
  document.addEventListener('mik:buzz:like', (e) => {
    const { id, likes } = e.detail || {};
    const item = items.find((x) => x.id === id);
    if (item) item.likes = likes;
    const cnt = container?.querySelector(`[data-lcnt="${id}"]`);
    if (cnt) cnt.textContent = String(likes ?? 0);
  });
}
