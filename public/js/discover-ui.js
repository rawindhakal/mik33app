// Discover: search, trending, the two-column notes grid, post detail, saves and collections.
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, el, esc, avatarHtml, toast, modal } from './ui.js';
import { postCardHtml, bindPostCards } from './buzz-card.js';
import { viewUser } from './views/usermodal.js';

const RECENT_KEY = 'mig33_recent_searches';
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').slice(0, 8); } catch { return []; } };
const remember = (q) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([q, ...recent().filter((x) => x !== q)].slice(0, 8))); } catch {} };
const abbr = (n) => (n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n || 0));

// ---- saves ---------------------------------------------------------------------------------------------
export async function toggleSave(id, saved) {
  return saved ? api.del(`/buzz/${id}/save`) : api.post(`/buzz/${id}/save`, {});
}

/** Hold-to-save: choose (or create) a collection. Resolves { saved, collectionId } or null. */
export function pickCollection(postId) {
  return new Promise(async (resolve) => {
    let list = [];
    try { list = (await api.get('/discover/collections')).collections || []; } catch (e) { toast(e.message, 'err'); return resolve(null); }
    let done = false;
    const finish = (v, close) => { if (done) return; done = true; close?.(); resolve(v); };
    modal('Save to…', `
      <div class="dc-coll-pick">${list.map((c) => `<button type="button" class="btn-ghost dc-coll-row" data-col="${c.id}">🔖 ${esc(c.name)} <small class="muted">${c.count}</small></button>`).join('')}</div>
      <div class="field"><input id="dc-newcol" maxlength="40" placeholder="New collection name…"/></div>
      <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="dc-mk" style="flex:1">Create and save</button></div>`,
    (bg, close) => {
      bg.addEventListener('click', (e) => { if (e.target === bg) finish(null, close); });
      $$('[data-close]', bg).forEach((b) => (b.onclick = () => finish(null, close)));
      $$('[data-col]', bg).forEach((b) => (b.onclick = async () => {
        try { const r = await api.post(`/buzz/${postId}/save`, { collectionId: Number(b.dataset.col) }); toast(`Saved to ${b.textContent.replace(/\d+$/, '').trim()}`, 'ok'); finish(r, close); }
        catch (e) { toast(e.message, 'err'); }
      }));
      $('#dc-mk', bg).onclick = async () => {
        const name = $('#dc-newcol', bg).value.trim();
        if (!name) return toast('Name your collection', 'err');
        try {
          const c = await api.post('/discover/collections', { name });
          const r = await api.post(`/buzz/${postId}/save`, { collectionId: c.id });
          toast(`Saved to ${name}`, 'ok'); finish(r, close);
        } catch (e) { toast(e.message, 'err'); }
      };
    });
  });
}

// ---- the grid ---------------------------------------------------------------------------------------------
const hue = (id) => (id * 47) % 360;

export function gridCardHtml(it) {
  const body = it.cover
    ? `<div class="dc-cover" style="aspect-ratio:${it.ratio || 1}"><img src="${esc(it.cover)}" alt="" loading="lazy" decoding="async"/>${it.imageCount > 1 ? `<span class="dc-multi">▦ ${it.imageCount}</span>` : ''}</div>`
    : `<div class="dc-cover dc-textcover" style="--h:${hue(it.id)}"><p>${esc(it.title || it.text || '')}</p></div>`;
  const title = it.cover ? it.title : '';
  return `<article class="dc-card" data-open="${it.id}" tabindex="0" role="button" aria-label="${esc(it.title || 'Open post')}">
    ${body}
    ${title ? `<h4 class="dc-title">${esc(title)}</h4>` : ''}
    <div class="dc-meta">
      <span class="dc-who" data-who="${it.actorId || ''}">${avatarHtml(it.actorAvatar, it.actorName, 'xs', it.actorFrame)}<span>${esc(it.actorName)}</span></span>
      <span class="dc-like">${it.likedByMe ? '❤️' : '🤍'} ${abbr(it.likes)}</span>
    </div>
  </article>`;
}

/** Fills `host` with a two-column staggered grid; each card lands in the shorter column. Returns an `append(items)` function. */
export function renderGrid(host, items, { onOpen } = {}) {
  host.classList.add('dc-grid');
  host.innerHTML = '<div class="dc-col"></div><div class="dc-col"></div>';
  const cols = $$('.dc-col', host);
  const heights = [0, 0];
  const seen = new Set();
  const add = (list) => {
    for (const it of list) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      const i = heights[0] <= heights[1] ? 0 : 1;
      cols[i].insertAdjacentHTML('beforeend', gridCardHtml(it));
      heights[i] += (it.cover ? 1 / (it.ratio || 1) : 0.9) + 0.32;
    }
    $$('[data-open]', host).forEach((c) => {
      if (c._b) return; c._b = true;
      c.onclick = (e) => { if (e.target.closest('[data-who]')) return; (onOpen || openPostDetail)(Number(c.dataset.open)); };
      c.onkeydown = (e) => { if (e.key === 'Enter') c.click(); };
    });
    $$('[data-who]', host).forEach((w) => { if (w._b) return; w._b = true; w.onclick = (e) => { e.stopPropagation(); const id = Number(w.dataset.who); if (id) viewUser(id); }; });
  };
  add(items);
  return add;
}

export function skeletonGrid(n = 6) {
  const hs = [1.3, 1, 1.25, 0.8, 1.1, 1.4];
  return `<div class="dc-grid"><div class="dc-col">${[0, 2, 4].map((i) => `<div class="dc-skel" style="aspect-ratio:1/${hs[i % 6]}"></div>`).join('')}</div><div class="dc-col">${[1, 3, 5].map((i) => `<div class="dc-skel" style="aspect-ratio:1/${hs[i % 6]}"></div>`).join('')}</div></div>`;
}

// ---- overlays ---------------------------------------------------------------------------------------------
function overlay(inner, cls = '') {
  const bg = el(`<div class="dc-overlay ${cls}" role="dialog" aria-modal="true">${inner}</div>`);
  document.body.appendChild(bg);
  document.body.classList.add('dc-lock');
  const close = () => {
    bg.remove();
    if (!document.querySelector('.dc-overlay')) document.body.classList.remove('dc-lock');
  };
  const onKey = (e) => { if (e.key === 'Escape' && bg === [...document.querySelectorAll('.dc-overlay')].pop()) { close(); document.removeEventListener('keydown', onKey); } };
  document.addEventListener('keydown', onKey);
  $$('[data-back]', bg).forEach((b) => (b.onclick = close));
  return { bg, close };
}

/** One post, full size, with its comments open and the bottom action bar. */
export async function openPostDetail(id) {
  const { bg } = overlay(`
    <div class="dc-bar"><button class="dc-back" data-back aria-label="Back">←</button><b>Post</b><button class="dc-saved" data-link title="Share link" aria-label="Share link">🔗</button></div>
    <div class="dc-scroll" data-body><div class="dc-loading">Loading…</div></div>`, 'dc-detail');
  $('[data-link]', bg).onclick = async () => {
    const url = `${location.origin}/p/${id}`;
    try {
      if (navigator.share) await navigator.share({ url, title: 'mig33' });
      else { await navigator.clipboard.writeText(url); toast('Link copied', 'ok'); }
      api.post(`/buzz/${id}/share`, {}).catch(() => {});
    } catch {}
  };
  const body = $('[data-body]', bg);
  try {
    const { item } = await api.get(`/buzz/${id}?view=1`);
    const items = [item];
    const paint = () => {
      body.innerHTML = `<div class="dc-detail-card">${postCardHtml(item)}</div>`;
      bindPostCards(body, items, {
        onDeleted: () => bg.querySelector('[data-back]').click(),
        onChanged: async () => { Object.assign(item, (await api.get(`/buzz/${id}`)).item); paint(); },
        onTag: (t) => { bg.querySelector('[data-back]').click(); openTag(t); },
      });
      body.querySelector(`[data-cmt="${item.id}"]`)?.click(); // comments open straight away
    };
    paint();
  } catch (e) { body.innerHTML = `<div class="dc-loading">${esc(e.message)}</div>`; }
}

export function openTag(name) { document.dispatchEvent(new CustomEvent('mik:open-tag', { detail: name })); }

const trendRow = (t) => `<button type="button" class="dc-trend" data-tg="${esc(t.name)}"><span class="dc-rank">${t.rank}</span><b>#${esc(t.display)}</b><small>${t.posts} new · ${t.authors} people</small></button>`;

/** Full-screen search: recent searches, trending tags, suggested rooms; typeahead; results by Posts / Tags / People / Rooms. */
export function openDiscover(initial = '') {
  const { bg, close } = overlay(`
    <div class="dc-bar">
      <button class="dc-back" data-back aria-label="Back">←</button>
      <div class="dc-search"><span>🔎</span><input id="dc-q" type="search" maxlength="80" autocomplete="off" placeholder="Search posts, #tags, people, rooms" aria-label="Search"/></div>
      <button class="dc-saved" id="dc-saved" title="Saved">🔖</button>
    </div>
    <div class="dc-scroll" id="dc-body"></div>`, 'dc-discover');
  const input = $('#dc-q', bg), body = $('#dc-body', bg);
  let tab = 'posts', timer = null, token = 0;

  const bindNav = () => {
    $$('[data-tg]', bg).forEach((b) => (b.onclick = () => { close(); openTag(b.dataset.tg); }));
    $$('[data-q]', bg).forEach((b) => (b.onclick = () => { input.value = b.dataset.q; run(); }));
    $$('[data-room]', bg).forEach((b) => (b.onclick = async () => {
      close();
      const { openRoomTab } = await import('./app.js');
      try { const r = await api.get(`/rooms`); const room = (r.rooms || r).find?.((x) => x.id === Number(b.dataset.room)); if (room) openRoomTab(room, { activate: true }); }
      catch (e) { toast(e.message, 'err'); }
    }));
    $$('[data-uid]', bg).forEach((b) => (b.onclick = () => viewUser(Number(b.dataset.uid))));
  };

  const home = async () => {
    const mine = ++token;
    const rec = recent();
    body.innerHTML = `${rec.length ? `<h5 class="dc-h">Recent</h5><div class="dc-chips">${rec.map((q) => `<button type="button" class="dc-chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}<button type="button" class="dc-chip dc-clear" id="dc-clr">Clear</button></div>` : ''}
      <h5 class="dc-h">🔥 Trending now</h5><div id="dc-trend" class="dc-trends"><div class="dc-loading">Loading…</div></div>
      <h5 class="dc-h">💬 Rooms to join</h5><div id="dc-rooms" class="dc-rooms"></div>`;
    const clr = $('#dc-clr', bg); if (clr) clr.onclick = () => { localStorage.removeItem(RECENT_KEY); home(); };
    try {
      const d = await api.get('/discover/trending');
      if (mine !== token) return;
      $('#dc-trend', bg).innerHTML = d.tags.length ? d.tags.map(trendRow).join('') : '<div class="muted dc-pad">No trending tags yet. Post with a #tag to start one!</div>';
      $('#dc-rooms', bg).innerHTML = (d.rooms || []).map((r) => `<button type="button" class="dc-room" data-room="${r.id}"><i>${esc(r.icon || '💬')}</i><b>${esc(r.name)}</b></button>`).join('');
    } catch (e) { $('#dc-trend', bg).innerHTML = `<div class="muted dc-pad">${esc(e.message)}</div>`; }
    bindNav();
  };

  const suggestions = async () => {
    const q = input.value.trim();
    if (!q) return home();
    const mine = ++token;
    try {
      const d = await api.get(`/discover/suggest?q=${encodeURIComponent(q)}`);
      if (mine !== token) return;
      body.innerHTML = `
        <button type="button" class="dc-go" data-q="${esc(q)}">🔎 Search “${esc(q)}”</button>
        ${d.tags.map((t) => `<button type="button" class="dc-sug" data-tg="${esc(t.name)}"><b>#${esc(t.display)}</b><small>${t.posts} post${t.posts === 1 ? '' : 's'}</small></button>`).join('')}
        ${d.people.map((u) => `<button type="button" class="dc-sug" data-uid="${u.id}">${avatarHtml(u.avatar, u.username, 'xs')}<b>@${esc(u.username)}</b></button>`).join('')}
        ${d.rooms.map((r) => `<button type="button" class="dc-sug" data-room="${r.id}"><i>${esc(r.icon || '💬')}</i><b>${esc(r.name)}</b></button>`).join('')}`;
      bindNav();
    } catch {}
  };

  const results = async () => {
    const q = input.value.trim();
    if (!q) return home();
    remember(q);
    const mine = ++token;
    body.innerHTML = `<div class="dc-tabs">${['posts', 'tags', 'people', 'rooms'].map((t) => `<button type="button" class="${t === tab ? 'on' : ''}" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div><div id="dc-res">${tab === 'posts' ? skeletonGrid() : '<div class="dc-loading">Searching…</div>'}</div>`;
    $$('[data-tab]', bg).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; results(); }));
    const host = $('#dc-res', bg);
    try {
      const d = await api.get(`/discover/search?q=${encodeURIComponent(q)}&type=${tab}${tab === 'posts' ? '&layout=grid&limit=30' : ''}`);
      if (mine !== token) return;
      if (!d.items.length) { host.innerHTML = `<div class="dc-empty">No ${tab} found for “${esc(q)}”.<br><small>Try a different word or a #tag.</small></div>`; return; }
      if (tab === 'posts') renderGrid(host, d.items);
      else {
        host.innerHTML = d.items.map((x) => tab === 'tags'
          ? `<button type="button" class="dc-sug" data-tg="${esc(x.name)}"><b>#${esc(x.display)}</b><small>${x.posts} post${x.posts === 1 ? '' : 's'}</small></button>`
          : tab === 'people'
            ? `<button type="button" class="dc-sug" data-uid="${x.id}">${avatarHtml(x.avatar, x.username, 'xs')}<b>@${esc(x.username)}</b><small>Level ${x.level || 1}</small></button>`
            : `<button type="button" class="dc-sug" data-room="${x.id}"><i>${esc(x.icon || '💬')}</i><b>${esc(x.name)}</b><small>${esc(x.description || '')}</small></button>`).join('');
        bindNav();
      }
    } catch (e) { host.innerHTML = `<div class="dc-empty">${esc(e.message)}</div>`; }
  };
  const run = () => { clearTimeout(timer); results(); };

  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(suggestions, 250); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
  $('#dc-saved', bg).onclick = () => openCollections();
  if (initial) { input.value = initial; run(); } else { home(); input.focus(); }
}

/** My collections, then one collection as a grid. */
export async function openCollections() {
  const { bg } = overlay(`
    <div class="dc-bar"><button class="dc-back" data-back aria-label="Back">←</button><b data-title>Saved</b><button class="dc-saved" id="dc-newc" title="New collection">＋</button></div>
    <div class="dc-scroll" data-body><div class="dc-loading">Loading…</div></div>`, 'dc-collections');
  const body = $('[data-body]', bg);
  const list = async () => {
    try {
      const { collections } = await api.get('/discover/collections');
      body.innerHTML = `<div class="dc-colls">${collections.map((c) => `
        <button type="button" class="dc-coll" data-c="${c.id}" data-name="${esc(c.name)}">
          <span class="dc-coll-cover">${c.cover ? `<img src="${esc(c.cover)}" alt="" loading="lazy"/>` : '🔖'}</span>
          <b>${esc(c.name)}</b><small>${c.count} post${c.count === 1 ? '' : 's'}${c.isPrivate ? ' · 🔒' : ''}</small>
        </button>`).join('')}</div>`;
      $$('[data-c]', body).forEach((b) => (b.onclick = () => one(Number(b.dataset.c), b.dataset.name)));
    } catch (e) { body.innerHTML = `<div class="dc-loading">${esc(e.message)}</div>`; }
  };
  const one = async (id, name) => {
    body.innerHTML = skeletonGrid();
    try {
      const d = await api.get(`/discover/collections/${id}/items?layout=grid`);
      body.innerHTML = `<div class="dc-coll-head"><button class="btn-ghost btn-sm" id="dc-cb">← All</button><b>${esc(name)}</b>${name !== 'Saved' ? '<button class="btn-ghost btn-sm" id="dc-cdel" style="color:#dc2626">Delete</button>' : '<span></span>'}</div><div id="dc-cg"></div>`;
      $('#dc-cb', body).onclick = list;
      const del = $('#dc-cdel', body);
      if (del) del.onclick = async () => { if (confirm(`Delete “${name}”? Posts stay on mig33.`)) { try { await api.del(`/discover/collections/${id}`); list(); } catch (e) { toast(e.message, 'err'); } } };
      if (!d.items.length) $('#dc-cg', body).innerHTML = '<div class="dc-empty">Nothing here yet.<br><small>Tap 🔖 Save on any post.</small></div>';
      else renderGrid($('#dc-cg', body), d.items);
    } catch (e) { body.innerHTML = `<div class="dc-loading">${esc(e.message)}</div>`; }
  };
  $('#dc-newc', bg).onclick = async () => {
    const name = window.prompt('Name your collection');
    if (!name) return;
    try { await api.post('/discover/collections', { name }); list(); } catch (e) { toast(e.message, 'err'); }
  };
  list();
}

/** Author-only numbers for the last 30 days. */
export async function openInsights() {
  try {
    const d = await api.get('/discover/insights');
    const n = (v) => Number(v || 0).toLocaleString();
    modal('📊 Your creator insights', `
      <div class="dc-ins">${[['Posts', d.posts], ['Views', d.views], ['Likes', d.likes], ['Comments', d.comments], ['Saves', d.saves], ['Shares', d.shares], ['Followers', d.followers], ['New (30d)', d.newFollowers30d]]
        .map(([k, v]) => `<div><b>${n(v)}</b><small>${k}</small></div>`).join('')}</div>
      ${d.tags.length ? `<h5 class="dc-h">Your top tags</h5><div class="dc-chips">${d.tags.map((t) => `<span class="dc-chip">#${esc(t.display)} · ${t.posts}</span>`).join('')}</div>` : ''}
      ${d.top.length ? `<h5 class="dc-h">Top posts</h5>${d.top.map((p) => `<div class="dc-toprow"><span>${esc(p.title || p.text || `Post ${p.id}`)}</span><small>👁 ${n(p.views)} · ❤️ ${n(p.likes)} · 🔖 ${n(p.saves)}</small></div>`).join('')}` : ''}
      <div class="row"><button class="btn-ghost" data-close style="flex:1">Close</button></div>`, () => {});
  } catch (e) { toast(e.message, 'err'); }
}
