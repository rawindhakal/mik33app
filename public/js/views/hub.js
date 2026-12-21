// Home Tab (1st primary pill tab) — Modern social feed + Shoutout Composer + Quick Access + Android Beta Download.
import { pickPhotoLocal, uploadPhoto, progressRing, isPhotoUrl } from '../photo.js';
import { postCardHtml, bindPostCards } from '../buzz-card.js';
import { renderStoryRail } from '../stories.js';
import { api } from '../api.js';
import { State, openTab, openRoomTab } from '../app.js';
import { $, $$, esc, avatarHtml, giftIconHtml, roleBadge, roleColorClass, timeAgo, toast } from '../ui.js';
import { viewUser } from './usermodal.js';
import { pickPlace, getPosition, locationAlreadyAllowed, placeApi } from '../places-ui.js';
import { openDiscover, openCollections, openInsights, renderGrid, skeletonGrid, openPostDetail } from '../discover-ui.js';

let container = null;
let feedFilter = 'foryou';
let feedView = (() => { try { return localStorage.getItem('mig33_feed_view') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } })();
let tagInfo = null;
let trending = [];
let gridAdd = null;
let loadingMore = false;
let exhausted = false;
let draftCover = 0;
let feedItems = [];
let bound = false;

let draftPhotos = [];
let feedTag = '';

export async function renderHub(root) {
  container = root;
  feedItems = [];
  const u = State.me;
  const rel = State.release;

  root.innerHTML = `
    <div class="v2-page">
      <div class="nx-stories" id="hm-stories" aria-label="Stories"></div>
      <!-- Social Post / Buzz Composer Card (matching background of Screenshot 1) -->
      <div class="v2-card v2-composer-card nx-comp">
        <div class="nx-comp-row">
          ${avatarHtml(u.avatar, u.username, 'sm', u.activeFrame)}
          <textarea id="hm-post-in" class="v2-comp-input v2-comp-area" rows="2" maxlength="20000" placeholder="What's on your mind?"></textarea>
        </div>
        <div class="nx-extra">
          <input class="nx-title" id="hm-title" maxlength="40" placeholder="Title (optional, shown on your note)" aria-label="Title"/>
          <div class="pl-chiprow" id="hm-placechip"></div>
        </div>
        <div class="dc-tagsug hidden" id="hm-tagsug"></div>
        <div class="bz-draft hidden" id="hm-draft"></div>
        <div class="nx-comp-bar">
          <button type="button" class="nx-comp-tool" id="hm-photo" title="Add photos"><i>🖼️</i><span>Photo</span></button>
          <label class="nx-comp-tool nx-aud-wrap" title="Who can see this">
            <select class="nx-aud" id="hm-audience" aria-label="Who can see this">
              <option value="public">🌍 Public</option><option value="followers">👥 Followers</option><option value="friends">🤝 Friends</option><option value="private">🔒 Only me</option>
            </select>
          </label>
          <button type="button" class="nx-comp-tool" id="hm-checkin" title="Check in at a place"><i>📍</i><span>Check in</span></button>
          <button class="v2-comp-post-btn nx-post" id="hm-post-btn" title="Post to mig33 feed" disabled>Post</button>
        </div>
      </div>

      <!-- Feed tabs: Explore / Following / Nearby, with search, saved and a list-or-grid switch -->
      <div class="dc-top">
        <div class="dc-tabs-main" role="tablist">
          ${[['foryou', 'Explore'], ['following', 'Following'], ['nearby', 'Nearby']].map(([k, lbl]) => `
            <button role="tab" class="${feedFilter === k && !feedTag ? 'on' : ''}" data-hf="${k}">${lbl}</button>`).join('')}
        </div>
        <button type="button" class="dc-ic" id="hm-search" title="Search" aria-label="Search">🔎</button>
        <button type="button" class="dc-ic" id="hm-saved" title="Saved" aria-label="Saved">🔖</button>
        <button type="button" class="dc-ic" id="hm-ins" title="Your insights" aria-label="Your insights">📊</button>
        <button type="button" class="dc-ic" id="hm-view" title="${feedView === 'grid' ? 'Switch to list' : 'Switch to grid'}" aria-label="Switch layout">${feedView === 'grid' ? '☰' : '▦'}</button>
      </div>
      <div class="v2-chip-scroll" id="hm-chips">
        ${[['all', 'Latest'], ['friends', 'Friends'], ['photos', 'Photos'], ['tags', 'My tags']].map(([k, lbl]) => `
          <button class="v2-fchip ${feedFilter === k && !feedTag ? 'active' : ''}" data-hf="${k}">${lbl}</button>`).join('')}
        ${trending.map((t) => `<button class="v2-fchip dc-tagchip ${feedTag === t.name ? 'active' : ''}" data-tg="${esc(t.name)}">#${esc(t.display)}</button>`).join('')}
      </div>
      <div id="hm-taghead"></div>

      <div id="hm-feed" class="v2-feed-stack"><div class="v2-empty">Loading community feed…</div></div>
    </div>
  `;


  // The composer stays small until you use it: title and place only show once you start writing.
  let draftPlace = null; // { id, name, icon } from the map data, or { text } typed by hand
  const comp = $('.nx-comp', root);
  const syncOpen = () => comp.classList.toggle('open', document.activeElement === $('#hm-post-in', root) || !!$('#hm-post-in', root).value || !!$('#hm-title', root).value || draftPhotos.length > 0 || !!draftPlace);
  const paintPlace = () => {
    const box = $('#hm-placechip', root);
    box.innerHTML = draftPlace ? `<span class="pl-chip">📍 ${draftPlace.icon ? esc(draftPlace.icon) + ' ' : ''}${esc(draftPlace.name || draftPlace.text)}<button type="button" aria-label="Remove place" id="hm-placex">✕</button></span>` : '';
    const x = $('#hm-placex', root); if (x) x.onclick = () => { draftPlace = null; paintPlace(); syncOpen(); };
  };
  const chooseSuggestion = async () => {
    // If location is already allowed, offer the nearest business with one tap. Nothing is attached until you tap it.
    if (draftPlace || !(await locationAlreadyAllowed())) return;
    const pos = await getPosition({ quiet: true });
    if (!pos || draftPlace) return;
    try {
      const r = await placeApi.nearby(pos, 150);
      const p = r.items[0];
      if (!p) return;
      const box = $('#hm-placechip', root);
      box.innerHTML = `<button type="button" class="pl-suggest" id="hm-placesug">📍 Check in at ${esc(p.category.icon)} ${esc(p.name)}?</button>`;
      $('#hm-placesug', root).onclick = () => { draftPlace = { id: p.id, name: p.name, icon: p.category.icon }; paintPlace(); syncOpen(); };
    } catch {}
  };
  $('#hm-checkin', root).onclick = async () => {
    const r = await pickPlace({});
    if (!r) return;
    draftPlace = r.id ? { id: r.id, name: r.name, icon: r.category.icon } : r.text ? { text: r.text } : null;
    paintPlace(); syncOpen();
  };
  $('#hm-post-in', root).addEventListener('focus', () => { syncOpen(); chooseSuggestion(); });
  $('#hm-post-in', root).addEventListener('blur', () => setTimeout(syncOpen, 200));
  $('#hm-post-in', root).addEventListener('input', syncOpen);

  const submitPost = async () => {
    const inp = $('#hm-post-in', root);
    const text = inp.value.trim();
    if (draftPhotos.some((d) => d.error)) return toast('A photo failed to upload — tap it to retry or remove it', 'err');
    if (draftPhotos.some((d) => !d.url)) return toast('Wait for the photo to finish uploading…', 'err');
    if (!draftPhotos.length && text.length < 2 && $('#hm-title', root).value.trim().length < 2) return toast('Write something or add a photo', 'err');
    const btn = $('#hm-post-btn', root);
    btn.disabled = true;
    try {
      await api.post('/buzz', {
        text, images: draftPhotos.map((d) => d.url), audience: $('#hm-audience', root).value,
        title: $('#hm-title', root).value.trim(),
        ...(draftPlace?.id ? { placeId: draftPlace.id } : draftPlace?.text ? { place: draftPlace.text } : {}),
        coverIndex: draftCover, imagesMeta: draftPhotos.map((d) => ({ w: d.w || 0, h: d.h || 0 })),
      });
      $('#hm-title', root).value = ''; draftPlace = null; paintPlace(); draftCover = 0; syncOpen();
      inp.value = ''; inp.style.height = '';
      draftPhotos = [];
      paintDraft();
      refreshPost();
      toast('Posted to mig33 Home!', 'ok');
      await loadFeed();
    } catch (e) { toast(e.message, 'err'); }
    finally { refreshPost(); }
  };
  const startUpload = (d) => {
    d.error = false;
    d.pct = 0;
    d.ring?.reset();
    uploadPhoto(d.local, (p) => { d.pct = p; d.ring?.set(p); })
      .then((url) => { d.url = url; d.ring?.done(); })
      .catch((e) => { d.error = true; d.ring?.fail(() => startUpload(d)); toast(e.message || 'Upload failed', 'err'); });
  };
  const refreshPost = () => {
    const btn = $('#hm-post-btn', root), inp = $('#hm-post-in', root);
    if (btn && inp) btn.disabled = !(inp.value.trim().length >= 2 || draftPhotos.length || ($('#hm-title', root)?.value.trim().length >= 2));
  };
  const paintDraft = () => {
    const box = $('#hm-draft', root);
    box.classList.toggle('hidden', !draftPhotos.length);
    box.innerHTML = draftPhotos.map((d, i) => `<span class="bz-draft-it ${i === draftCover && draftPhotos.length > 1 ? 'is-cover' : ''}" data-di="${i}"><img src="${esc(d.local)}" alt="Photo ${i + 1}"/><button type="button" data-rm="${i}" aria-label="Remove photo">✕</button>${draftPhotos.length > 1 ? `<button type="button" class="bz-dcv" data-cv="${i}" title="Use as cover" aria-label="Use as cover">${i === draftCover ? '★' : '☆'}</button>${i > 0 ? `<button type="button" class="bz-dmv" data-mv="${i}" title="Move left" aria-label="Move left">◀</button>` : ''}` : ''}</span>`).join('');
    $$('[data-cv]', box).forEach((b) => (b.onclick = () => { draftCover = Number(b.dataset.cv); paintDraft(); }));
    $$('[data-mv]', box).forEach((b) => (b.onclick = () => {
      const i = Number(b.dataset.mv);
      [draftPhotos[i - 1], draftPhotos[i]] = [draftPhotos[i], draftPhotos[i - 1]];
      if (draftCover === i) draftCover = i - 1; else if (draftCover === i - 1) draftCover = i;
      paintDraft();
    }));
    $$('[data-rm]', box).forEach((b) => (b.onclick = () => { const i = Number(b.dataset.rm); draftPhotos.splice(i, 1); if (draftCover >= draftPhotos.length || i < draftCover) draftCover = Math.max(0, draftCover - (i < draftCover ? 1 : 0)); draftCover = Math.min(draftCover, Math.max(0, draftPhotos.length - 1)); paintDraft(); }));
    // Photos still going up (or failed) get their progress ring back after a repaint.
    $$('[data-di]', box).forEach((w) => {
      const d = draftPhotos[Number(w.dataset.di)];
      if (d.url) { d.ring = null; return; }
      d.ring = progressRing(w);
      if (d.error) d.ring.fail(() => startUpload(d)); else d.ring.set(d.pct || 0);
    });
    $('#hm-photo span', root).textContent = draftPhotos.length ? `Photo ${draftPhotos.length}/10` : 'Photo';
    refreshPost();
  };
  paintDraft();
  $('#hm-photo', root).onclick = async () => {
    if (draftPhotos.length >= 10) return toast('You can add up to 10 photos', 'err');
    const local = await pickPhotoLocal();
    if (!local) return;
    const d = { local, url: '', pct: 0, error: false, ring: null, w: 0, h: 0 };
    const im = new Image(); im.onload = () => { d.w = im.naturalWidth; d.h = im.naturalHeight; }; im.src = local;
    draftPhotos.push(d);
    paintDraft();
    startUpload(d);
  };
  $('#hm-post-btn', root).onclick = submitPost;
  const area = $('#hm-post-in', root);
  const grow = () => { area.style.height = 'auto'; area.style.height = Math.min(area.scrollHeight, 220) + 'px'; };
  area.addEventListener('input', () => { grow(); refreshPost(); });
  area.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submitPost(); } });

  $$('[data-hf]', root).forEach((b) => (b.onclick = () => {
    feedFilter = b.dataset.hf;
    feedTag = '';
    renderHub(root);
  }));
  $$('[data-tg]', $('#hm-chips', root)).forEach((b) => (b.onclick = () => { feedTag = feedTag === b.dataset.tg ? '' : b.dataset.tg; renderHub(root); }));
  $('#hm-search', root).onclick = () => openDiscover();
  $('#hm-saved', root).onclick = () => openCollections();
  $('#hm-ins', root).onclick = () => openInsights();
  $('#hm-view', root).onclick = () => {
    feedView = feedView === 'grid' ? 'list' : 'grid';
    try { localStorage.setItem('mig33_feed_view', feedView); } catch {}
    renderHub(root);
  };
  // "#" suggestions while typing a post.
  {
    const box = $('#hm-tagsug', root);
    let tm = null;
    const hide = () => { box.classList.add('hidden'); box.innerHTML = ''; };
    area.addEventListener('input', () => {
      clearTimeout(tm);
      const upto = area.value.slice(0, area.selectionStart);
      const m = upto.match(/(^|\s)#([\p{L}\p{M}\p{N}_]{1,30})$/u);
      if (!m) return hide();
      tm = setTimeout(async () => {
        try {
          const d = await api.get(`/discover/suggest?q=${encodeURIComponent(m[2])}`);
          if (!d.tags.length) return hide();
          box.classList.remove('hidden');
          box.innerHTML = d.tags.map((t) => `<button type="button" data-ins="${esc(t.display)}">#${esc(t.display)} <small>${t.posts}</small></button>`).join('');
          $$('[data-ins]', box).forEach((b) => (b.onmousedown = (e) => {
            e.preventDefault();
            const pos = area.selectionStart, before = area.value.slice(0, pos).replace(/#[\p{L}\p{M}\p{N}_]*$/u, `#${b.dataset.ins} `);
            area.value = before + area.value.slice(pos); area.selectionStart = area.selectionEnd = before.length;
            hide(); area.focus(); refreshPost();
          }));
        } catch { hide(); }
      }, 250);
    });
    area.addEventListener('blur', () => setTimeout(hide, 150));
  }
  $('#hm-title', root).addEventListener('input', refreshPost);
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
    paintFeed();
  } catch (e) {
    const host2 = $('#hm-feed', container);
    if (host2) host2.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`;
  }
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
    gridAdd = renderGrid(host, feedItems);
    host.insertAdjacentHTML('beforeend', '');
  } else {
    host.classList.add('v2-feed-stack'); host.classList.remove('dc-grid');
    host.innerHTML = feedItems.map((it) => postCardHtml(it)).join('');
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
  document.addEventListener('mik:buzz:edit', () => { if (container?.isConnected) loadFeed(); });
  document.addEventListener('mik:buzz:delete', (e) => {
    if (!container?.isConnected) return;
    feedItems = feedItems.filter((x) => x.id !== e.detail?.id);
    paintFeed();
  });
}
