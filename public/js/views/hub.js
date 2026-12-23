// Home Tab (1st primary pill tab) — Modern social feed + Shoutout Composer + Quick Access + Android Beta Download.
import { postCardHtml, bindPostCards } from '../buzz-card.js';
import { renderStoryRail } from '../stories.js';
import { api } from '../api.js';
import { State, openTab, openRoomTab } from '../app.js';
import { $, $$, esc, avatarHtml, giftIconHtml, roleBadge, roleColorClass, timeAgo, toast } from '../ui.js';
import { viewUser } from './usermodal.js';
import { openComposer, openDrafts } from '../composer.js';
import { mixEvents, loadEventPlan, eventFeedCardHtml } from '../event-card.js';
import { getPosition, locationAlreadyAllowed } from '../places-ui.js';
import { openDiscover, openCollections, openInsights, openHistory, renderGrid, skeletonGrid } from '../discover-ui.js';

let container = null;
let feedFilter = 'foryou';
let feedView = (() => { try { return localStorage.getItem('mig33_feed_view') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } })();
let tagInfo = null;
let trending = [];
let gridAdd = null;
let loadingMore = false;
let exhausted = false;
let feedItems = [];
let eventPlan = []; // event cards and where they sit between the posts
let eventTurn = 0;
let bound = false;

let feedTag = '';

export async function renderHub(root) {
  container = root;
  feedItems = [];

  root.innerHTML = `
    <div class="v2-page">
      <div class="nx-stories" id="hm-stories" aria-label="Stories"></div>
      <!-- Feed tabs: Explore / Following / Nearby, with search, saved and a list-or-grid switch -->
      <div class="dc-top">
        <div class="dc-tabs-main" role="tablist">
          ${[['foryou', 'Explore'], ['following', 'Following'], ['nearby', 'Nearby']].map(([k, lbl]) => `
            <button role="tab" class="${feedFilter === k && !feedTag ? 'on' : ''}" data-hf="${k}">${lbl}</button>`).join('')}
        </div>
        <button type="button" class="dc-ic" id="hm-search" title="Search" aria-label="Search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg></button>
        <div class="hm-menuwrap">
          <button type="button" class="dc-ic" id="hm-more" title="More" aria-label="More" aria-haspopup="true" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg></button>
          <div class="hm-menu hidden" id="hm-menu">
            <button type="button" data-menu="saved">🔖 Saved</button>
            <button type="button" data-menu="history">🕘 History</button>
            <button type="button" data-menu="drafts">📝 Drafts</button>
            <button type="button" data-menu="insights">📊 Your insights</button>
            <button type="button" data-menu="view">${feedView === 'grid' ? '☰ Show as list' : '▦ Show as grid'}</button>
          </div>
        </div>
      </div>
      <div class="v2-chip-scroll" id="hm-chips">
        ${[['all', 'Latest'], ['friends', 'Friends'], ['photos', 'Photos'], ['tags', 'My tags']].map(([k, lbl]) => `
          <button class="v2-fchip ${feedFilter === k && !feedTag ? 'active' : ''}" data-hf="${k}">${lbl}</button>`).join('')}
        ${trending.map((t) => `<button class="v2-fchip dc-tagchip ${feedTag === t.name ? 'active' : ''}" data-tg="${esc(t.name)}">#${esc(t.display)}</button>`).join('')}
      </div>
      <div id="hm-taghead"></div>

      <div id="hm-feed" class="v2-feed-stack"><div class="v2-empty">Loading community feed…</div></div>
      <div class="hm-fabrow"><button type="button" class="hm-fab" id="hm-new" title="New post" aria-label="New post"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
    </div>
  `;


  $$('[data-hf]', root).forEach((b) => (b.onclick = () => {
    feedFilter = b.dataset.hf;
    feedTag = '';
    renderHub(root);
  }));
  $$('[data-tg]', $('#hm-chips', root)).forEach((b) => (b.onclick = () => { feedTag = feedTag === b.dataset.tg ? '' : b.dataset.tg; renderHub(root); }));
  $('#hm-search', root).onclick = () => openDiscover();
  const menu = $('#hm-menu', root), more = $('#hm-more', root);
  const showMenu = (on) => { menu.classList.toggle('hidden', !on); more.setAttribute('aria-expanded', String(on)); };
  more.onclick = (e) => { e.stopPropagation(); showMenu(menu.classList.contains('hidden')); };
  root.onclick = () => showMenu(false);
  const actions = {
    saved: () => openCollections(),
    history: () => openHistory(),
    drafts: () => openDrafts({ onPosted: () => loadFeed() }),
    insights: () => openInsights(),
    view: () => {
      feedView = feedView === 'grid' ? 'list' : 'grid';
      try { localStorage.setItem('mig33_feed_view', feedView); } catch {}
      renderHub(root);
    },
  };
  $$('[data-menu]', root).forEach((b) => (b.onclick = () => { showMenu(false); actions[b.dataset.menu](); }));
  $('#hm-new', root).onclick = () => openComposer({ text: feedTag ? `#${feedTag} ` : '', onPosted: () => loadFeed() });
  const tagChip = $('#hm-tagchip', root);
  if (tagChip) tagChip.onclick = () => { feedTag = ''; renderHub(root); };

  renderStoryRail($('#hm-stories', root));

  bindEvents();
  loadTagHead();
  loadTrending();
  await loadFeed();
}

const PAGE = 24;

function feedUrl({ more = false } = {}) {
  const grid = feedView === 'grid';
  const q = [`filter=${encodeURIComponent(feedFilter)}`, `limit=${grid ? PAGE : 40}`];
  if (feedTag) q.push(`tag=${encodeURIComponent(feedTag)}`);
  if (grid) q.push('layout=grid');
  if (more) {
    if (feedFilter === 'foryou') q.push(`offset=${feedItems.length}`);
    else q.push(`before=${feedItems[feedItems.length - 1]?.id || 0}`);
  }
  return `/buzz?${q.join('&')}`;
}

async function loadTagHead() {
  const host = $('#hm-taghead', container);
  if (!host) return;
  tagInfo = null;
  if (!feedTag) { host.innerHTML = ''; return; }
  host.innerHTML = `<div class="dc-taghead"><h3>#${esc(feedTag)}</h3></div>`;
  try {
    tagInfo = await api.get(`/discover/tag/${encodeURIComponent(feedTag)}`);
    if (!container?.isConnected || !$('#hm-taghead', container)) return;
    host.innerHTML = `<div class="dc-taghead">
      <div><h3>#${esc(tagInfo.display)}</h3>
        <small>${tagInfo.posts} post${tagInfo.posts === 1 ? '' : 's'} · ${tagInfo.authors} ${tagInfo.authors === 1 ? 'person' : 'people'}${tagInfo.trendingRank ? ` · 🔥 #${tagInfo.trendingRank} trending` : ''}</small></div>
      <div class="dc-taghead-act">
        ${tagInfo.room ? `<button class="btn-primary btn-sm" id="th-room">💬 Join ${esc(tagInfo.room.name)}</button>` : ''}
        <button class="btn-ghost btn-sm" id="th-follow">${tagInfo.following ? '✓ Following' : '＋ Follow'}</button>
        <button class="btn-ghost btn-sm" id="th-x" aria-label="Close tag">✕</button>
      </div></div>`;
    $('#th-x', host).onclick = () => { feedTag = ''; renderHub(container); };
    $('#th-follow', host).onclick = async (e) => {
      try { const r = await api.post(`/discover/tag/${encodeURIComponent(feedTag)}/follow`); tagInfo.following = r.following; e.target.textContent = r.following ? '✓ Following' : '＋ Follow'; toast(r.following ? `Following #${tagInfo.display}` : 'Unfollowed', 'ok'); } catch (err) { toast(err.message, 'err'); }
    };
    const room = $('#th-room', host);
    if (room) room.onclick = async () => { try { const { rooms } = await api.get('/rooms'); const r = rooms.find((x) => x.id === tagInfo.room.id); if (r) openRoomTab(r, { activate: true }); } catch (err) { toast(err.message, 'err'); } };
  } catch { host.innerHTML = `<div class="dc-taghead"><h3>#${esc(feedTag)}</h3><div class="dc-taghead-act"><button class="btn-ghost btn-sm" id="th-x">✕</button></div></div>`; $('#th-x', host).onclick = () => { feedTag = ''; renderHub(container); }; }
}

async function loadTrending() {
  try {
    const d = await api.get('/discover/trending?limit=8');
    const same = JSON.stringify(d.tags.map((t) => t.name)) === JSON.stringify(trending.map((t) => t.name));
    trending = d.tags;
    if (same || !container?.isConnected) return;
    const chips = $('#hm-chips', container);
    if (!chips) return;
    $$('.dc-tagchip', chips).forEach((n) => n.remove());
    chips.insertAdjacentHTML('beforeend', trending.map((t) => `<button class="v2-fchip dc-tagchip ${feedTag === t.name ? 'active' : ''}" data-tg="${esc(t.name)}">#${esc(t.display)}</button>`).join(''));
    $$('[data-tg]', chips).forEach((b) => (b.onclick = () => { feedTag = feedTag === b.dataset.tg ? '' : b.dataset.tg; renderHub(container); }));
  } catch {}
}

async function loadFeed() {
  if (!container?.isConnected) return;
  exhausted = false; loadingMore = false;
  const host = $('#hm-feed', container);
  if (host && !feedItems.length) host.innerHTML = feedView === 'grid' ? skeletonGrid() : '<div class="v2-empty">Loading community feed…</div>';
  try {
    const data = await api.get(feedUrl());
    feedItems = data.items || [];
    exhausted = feedItems.length < (feedView === 'grid' ? PAGE : 40);
    eventPlan = [];
    paintFeed();
    addEventCards();
  } catch (e) {
    const host2 = $('#hm-feed', container);
    if (host2) host2.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`;
  }
}

const listHtml = (it) => (it.eventCard ? eventFeedCardHtml(it) : postCardHtml(it));

// Cards arrive after the posts, so the feed never waits for them or for a location.
async function addEventCards() {
  if (feedTag || !['foryou', 'all', 'following', 'nearby'].includes(feedFilter)) return;
  const turn = ++eventTurn;
  try {
    const pos = (await locationAlreadyAllowed()) ? await getPosition({ quiet: true }) : null;
    const plan = await loadEventPlan(pos);
    if (turn !== eventTurn || !plan.length || !feedItems.length || !container?.isConnected) return;
    // A short feed still shows the first card, after the last post.
    plan[0].at = Math.min(plan[0].at, feedItems.length);
    eventPlan = plan;
    paintFeed();
  } catch {}
}

async function loadMore() {
  if (loadingMore || exhausted || !feedItems.length || !container?.isConnected) return;
  loadingMore = true;
  try {
    const data = await api.get(feedUrl({ more: true }));
    const items = (data.items || []).filter((x) => !feedItems.some((y) => y.id === x.id));
    if (!items.length || (data.items || []).length < (feedView === 'grid' ? PAGE : 40)) exhausted = true;
    feedItems = feedItems.concat(items);
    if (feedView === 'grid') gridAdd?.(items);
    else {
      const host = $('#hm-feed', container);
      host.querySelector('.dc-sentinel')?.insertAdjacentHTML('beforebegin', items.map((it) => postCardHtml(it)).join(''));
      bindPostCards(host, feedItems, feedHandlers());
    }
  } catch {} finally { loadingMore = false; }
}

const feedHandlers = () => ({
  onDeleted: (id) => { feedItems = feedItems.filter((x) => x.id !== id); paintFeed(); },
  onChanged: () => loadFeed(),
  onTag: (tag) => { feedTag = tag; renderHub(container); },
});

let sentinelObs = null;
function paintFeed() {
  const host = $('#hm-feed', container);
  if (!host) return;
  sentinelObs?.disconnect();
  if (!feedItems.length) {
    const msg = feedFilter === 'nearby' && !feedTag
      ? 'Nothing nearby yet. Nearby shows posts from people in your city. Set your location in your profile to see them.'
      : feedFilter === 'tags' ? 'Follow a #tag (open one and tap Follow) and its posts show up here.'
      : feedFilter === 'following' ? 'Follow people to see their posts here.'
      : 'No posts yet — be the first to share something!';
    host.classList.remove('dc-grid');
    host.innerHTML = `<div class="v2-card v2-empty">${msg}</div>`;
    return;
  }
  if (feedView === 'grid') {
    host.classList.remove('v2-feed-stack');
    gridAdd = renderGrid(host, mixEvents(feedItems, eventPlan));
    host.insertAdjacentHTML('beforeend', '');
  } else {
    host.classList.add('v2-feed-stack'); host.classList.remove('dc-grid');
    host.innerHTML = mixEvents(feedItems, eventPlan).map(listHtml).join('');
    bindPostCards(host, feedItems, feedHandlers());
  }
  // Infinite scroll: one sentinel below the feed loads the next page.
  let sent = container.querySelector('.dc-sentinel');
  if (!sent) { sent = document.createElement('div'); sent.className = 'dc-sentinel'; host.after(sent); }
  if (typeof IntersectionObserver !== 'undefined') {
    sentinelObs = new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) loadMore(); }, { rootMargin: '600px' });
    sentinelObs.observe(sent);
  }
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:buzz:new', (e) => {
    const item = e.detail;
    if (!item || !container?.isConnected) return;
    if (feedTag) return;
    if (feedFilter !== 'all') return; // ranked and filtered feeds refresh with the next load; nothing jumps under your thumb
    if (feedView === 'grid') return loadFeed();
    feedItems = [item, ...feedItems.filter((x) => x.id !== item.id)].slice(0, 80);
    paintFeed();
  });
  document.addEventListener('mik:open-tag', (e) => {
    feedTag = e.detail || '';
    document.querySelectorAll('#modal-root .modal-bg').forEach((m) => m.remove());
    openTab('hub');
    if (container?.isConnected) renderHub(container);
  });
  document.addEventListener('mik:buzz:hidden', (e) => {
    if (!container?.isConnected || !feedItems.some((x) => x.id === e.detail)) return;
    feedItems = feedItems.filter((x) => x.id !== e.detail);
    paintFeed();
  });
  document.addEventListener('mik:buzz:edit', () => { if (container?.isConnected) loadFeed(); });
  document.addEventListener('mik:buzz:delete', (e) => {
    if (!container?.isConnected) return;
    feedItems = feedItems.filter((x) => x.id !== e.detail?.id);
    paintFeed();
  });
}
