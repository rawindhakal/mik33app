// Places: check a post in at a real place (from OpenStreetMap data), and open a place page.
import { api } from './api.js';
import { $, $$, el, esc, toast } from './ui.js';

const dist = (m) => (m == null ? '' : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
let lastPos = null; // kept in memory only, never saved

/** Asks the browser for the position (needs a tap and the user's permission). Resolves { lat, lon } or null. */
export function getPosition({ quiet = false } = {}) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { if (!quiet) toast('This device cannot share its location', 'err'); return resolve(null); }
    navigator.geolocation.getCurrentPosition(
      (p) => { lastPos = { lat: p.coords.latitude, lon: p.coords.longitude }; resolve(lastPos); },
      (e) => { if (!quiet) toast(e.code === 1 ? 'Location is off. You can still search for the place by name.' : 'Could not find your location', 'err'); resolve(null); },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 }
    );
  });
}

/** True when the browser already has permission, so we can suggest a place without a pop-up. */
export async function locationAlreadyAllowed() {
  try { return (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted'; } catch { return false; }
}

export const placeApi = {
  nearby: (pos, radius = 500) => api.get(`/places/nearby?lat=${pos.lat}&lon=${pos.lon}&radius=${radius}&limit=25`),
  categories: () => api.get('/places/categories'),
  add: (body) => api.post('/places', body),
  search: (q, pos) => api.get(`/places/search?q=${encodeURIComponent(q)}${pos ? `&lat=${pos.lat}&lon=${pos.lon}` : ''}`),
};

const rowHtml = (p) => `<button type="button" class="pl-row" data-pid="${p.id}">
  <span class="pl-ic">${p.category.icon}</span>
  <span class="pl-tx"><b>${esc(p.name)}</b><small>${esc([p.category.label, p.address || p.city].filter(Boolean).join(' · '))}</small></span>
  ${p.distance != null ? `<span class="pl-d">${dist(p.distance)}</span>` : ''}</button>`;

/** Bottom sheet to choose a place. Resolves a place, { text } for a typed name, or null. */
export function pickPlace({ typed = '' } = {}) {
  return new Promise((resolve) => {
    const bg = el(`<div class="dc-overlay pl-sheet" role="dialog" aria-modal="true">
      <div class="dc-bar"><button class="dc-back" data-back aria-label="Close">✕</button><b>📍 Check in</b><span></span></div>
      <div class="pl-search"><input id="pl-q" maxlength="80" placeholder="Search a business or place…" autocomplete="off"/><button type="button" class="btn-ghost" id="pl-gps">📡 Near me</button></div>
      <div class="dc-scroll" id="pl-list"><div class="dc-loading">Finding places near you…</div></div></div>`);
    document.body.appendChild(bg);
    let done = false, pos = lastPos, seq = 0;
    const finish = (v) => { if (done) return; done = true; clearTimeout(retryTimer); bg.remove(); resolve(v); };
    const list = $('#pl-list', bg), q = $('#pl-q', bg);
    let items = [];
    const paint = (arr, note = '') => {
      items = arr;
      const t = q.value.trim();
      list.innerHTML = `${note ? `<p class="pl-note">${esc(note)}</p>` : ''}${arr.map(rowHtml).join('')}
        ${t.length >= 2 ? `<button type="button" class="pl-row pl-own" data-own><span class="pl-ic">✏️</span><span class="pl-tx"><b>Use “${esc(t)}”</b><small>Just write the place name</small></span></button>` : ''}
        ${!arr.length && !note ? '<p class="pl-note">No places found. Try another name.</p>' : ''}
        <button type="button" class="pl-row pl-own" data-add><span class="pl-ic">➕</span><span class="pl-tx"><b>Can’t find it? Add this place</b><small>Save it here so everyone can check in</small></span></button>`;
    };
    let retryTimer;
    const near = async (tries = 0) => {
      clearTimeout(retryTimer);
      const me = ++seq;
      if (!tries) list.innerHTML = '<div class="dc-loading">Finding places near you…</div>';
      pos = pos || (await getPosition());
      if (me !== seq) return;
      if (!pos) return paint([], 'Search for the place by name above.');
      try {
        const r = await placeApi.nearby(pos);
        if (me !== seq) return;
        paint(r.items, r.pending && !r.items.length ? 'The free map server is busy. Trying again…' : r.pending ? 'Showing what we have so far. The map is still loading.' : '');
        // The map data downloads once per area and can take a few tries; keep asking quietly.
        if (r.pending && tries < 5) { retryTimer = setTimeout(() => { if (me === seq && !done) near(tries + 1); }, 8000); }
        else if (r.pending && !r.items.length) paint([], 'The map server did not answer. Search for the place by name above.');
      } catch (e) { if (me === seq) paint([], e.message); }
    };
    let timer;
    q.addEventListener('input', () => {
      clearTimeout(timer);
      const t = q.value.trim();
      if (t.length < 2) { timer = setTimeout(near, 200); return; }
      timer = setTimeout(async () => {
        const me = ++seq;
        try { const r = await placeApi.search(t, pos); if (me === seq) paint(r.items); } catch (e) { if (me === seq) paint([], e.message); }
      }, 350);
    });
    $('#pl-gps', bg).onclick = () => { pos = null; q.value = ''; near(); };
    list.addEventListener('click', (e) => {
      if (e.target.closest('[data-add]')) return addForm();
      if (e.target.closest('[data-own]')) return finish({ text: q.value.trim().slice(0, 40) });
      const b = e.target.closest('[data-pid]');
      if (b) finish(items.find((p) => String(p.id) === b.dataset.pid) || null);
    });
    /** Form for a business the map data does not have. It is saved where the member is standing. */
    const addForm = async () => {
      clearTimeout(retryTimer); seq++;
      let cats = [];
      try { cats = (await placeApi.categories()).items; } catch {}
      list.innerHTML = `<form class="pl-add" id="pl-form">
        <h4>Add a place</h4>
        <label>Name<input name="name" maxlength="80" required value="${esc(q.value.trim().slice(0, 80))}" placeholder="e.g. Sherpa Trek Shop"/></label>
        <label>Type<select name="category">${cats.map((c) => `<option value="${esc(c.key)}">${c.icon} ${esc(c.label)}</option>`).join('')}</select></label>
        <label>Area / city (optional)<input name="city" maxlength="60" placeholder="e.g. Thamel"/></label>
        <label>Phone (optional)<input name="phone" maxlength="40" inputmode="tel"/></label>
        <p class="pl-note">📍 The place is saved at <b>your current location</b>, so be at the business when you add it. Your name is not shown on it.</p>
        <p class="pl-note pl-err" id="pl-err" role="alert" hidden></p>
        <button class="btn" type="submit">Save and check in</button> <button class="btn-ghost" type="button" id="pl-cancel">Cancel</button></form>`;
      $('#pl-cancel', list).onclick = () => near();
      $('#pl-form', list).onsubmit = async (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.target), btn = ev.target.querySelector('button[type=submit]');
        const err = $('#pl-err', list), say = (m) => { err.textContent = m; err.hidden = !m; };
        say(''); btn.disabled = true;
        const here = await getPosition({ quiet: true });
        if (!here) { say('We could not get your location. Turn on location for this site and try again at the business.'); btn.disabled = false; return; }
        try {
          const r = await placeApi.add({ name: f.get('name'), category: f.get('category'), city: f.get('city'), phone: f.get('phone'), lat: here.lat, lon: here.lon });
          finish(r.place);
        } catch (e) { say(e.message || 'Could not add the place'); btn.disabled = false; }
      };
    };
    $$('[data-back]', bg).forEach((b) => (b.onclick = () => finish(null)));
    bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(null); });
    if (typed) q.value = typed;
    typed ? q.dispatchEvent(new Event('input')) : near();
  });
}

/** Place page: details of the business and the public posts checked in there. */
export async function openPlace(id) {
  const bg = el(`<div class="dc-overlay" role="dialog" aria-modal="true">
    <div class="dc-bar"><button class="dc-back" data-back aria-label="Back">←</button><b>Place</b><span></span></div>
    <div class="dc-scroll" id="pp-body"><div class="dc-loading">Loading…</div></div></div>`);
  document.querySelectorAll('#modal-root .modal-bg').forEach((m) => m.remove());
  document.body.appendChild(bg);
  $('[data-back]', bg).onclick = () => bg.remove();
  const body = $('#pp-body', bg);
  try {
    const { place: p, posts } = await api.get(`/places/${id}?layout=grid&limit=30`);
    const map = `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=18/${p.lat}/${p.lon}`;
    body.innerHTML = `<div class="pl-head"><span class="pl-ic big">${p.category.icon}</span><div><h3>${esc(p.name)}</h3>
      <small>${esc([p.category.label, p.address, p.city].filter(Boolean).join(' · '))}</small>
      ${p.hours ? `<small>🕒 ${esc(p.hours)}</small>` : ''}${p.phone ? `<small>📞 ${esc(p.phone)}</small>` : ''}</div></div>
      <div class="pl-links"><a href="${map}" target="_blank" rel="noopener noreferrer">🗺️ Open map</a>${p.website ? `<a href="${esc(p.website)}" target="_blank" rel="noopener noreferrer">🌐 Website</a>` : ''}</div>
      <h5 class="dc-h">Posts from here</h5><div id="pp-posts"></div>
      <p class="pl-credit">Map data © OpenStreetMap contributors</p>`;
    const host = $('#pp-posts', bg);
    if (!posts.length) host.innerHTML = '<p class="pl-note">No posts from here yet. Be the first to check in!</p>';
    else {
      const { renderGrid, openPostDetail } = await import('./discover-ui.js');
      renderGrid(host, posts, { onOpen: (pid) => openPostDetail(pid) });
    }
  } catch (e) { body.innerHTML = `<p class="pl-note">${esc(e.message)}</p>`; }
}
