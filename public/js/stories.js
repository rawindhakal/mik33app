// 24-hour stories rail, viewer and composer (friends only).
import { api } from './api.js';
import { State } from './app.js';
import { el, esc, avatarHtml, timeAgo } from './ui.js';
import { snapPhoto, isPhotoUrl } from './photo.js';
import { pickVideo } from './video.js';
import { icon } from './icons.js';

let groups = [];
let host = null;

export async function renderStoryRail(root) {
  host = root;
  try { groups = (await api.get('/stories')).groups || []; } catch { /* keep the last list */ }
  paint();
}

function paint() {
  if (!host?.isConnected) return;
  const mine = groups.find((g) => g.mine);
  const others = groups.filter((g) => !g.mine);
  const ring = (g) => `<button class="nx-story ${g.unseen ? 'unseen' : ''}" data-story="${g.userId}">
      <span class="nx-story-ring">${avatarHtml(g.avatar, g.username, 'sm')}</span><span class="nx-story-name">${g.mine ? 'Your story' : esc(g.username)}</span></button>`;
  host.innerHTML = `
    <button class="nx-story add" data-add><span class="nx-story-ring"><b>${icon('camera', 24)}</b></span><span class="nx-story-name">Add story</span></button>
    <button class="nx-story add" data-radar><span class="nx-story-ring"><b>${icon('radar', 24)}</b></span><span class="nx-story-name">Story radar</span></button>
    ${mine ? ring(mine) : ''}${others.map(ring).join('')}`;
  host.querySelector('[data-add]').onclick = compose;
  host.querySelector('[data-radar]').onclick = radar;
  host.querySelectorAll('[data-story]').forEach((b) => (b.onclick = () => view(groups.findIndex((g) => g.userId === Number(b.dataset.story)))));
}

const myPosition = () => new Promise((resolve) => {
  if (!navigator.geolocation) return resolve(null);
  navigator.geolocation.getCurrentPosition(
    (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
    () => resolve(null),
    { timeout: 8000, maximumAge: 300000 },
  );
});

function distanceKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Friends' located stories plotted around you. Your own position never leaves the device.
async function radar() {
  const box = el(`<div class="nx-radar" role="dialog" aria-label="Story radar">
    <div class="nx-viewer-head"><b>Story radar</b><span data-sub>Finding you…</span><button data-x aria-label="Close">${icon('close', 20)}</button></div>
    <div class="nx-scope"><i></i><span class="nx-me" title="You"></span></div>
    <ul class="nx-radar-list"></ul>
  </div>`);
  document.body.appendChild(box);
  box.querySelector('[data-x]').onclick = () => box.remove();
  const me = await myPosition();
  if (!box.isConnected) return;
  const sub = box.querySelector('[data-sub]');
  if (!me) { sub.textContent = 'Allow location to see who is near.'; return; }
  const spots = groups.filter((g) => !g.mine).map((g) => {
    const s = [...g.stories].reverse().find((x) => x.lat != null && x.lng != null);
    return s && { g, s, km: distanceKm(me, s) };
  }).filter(Boolean).sort((a, b) => a.km - b.km);
  sub.textContent = spots.length ? `${spots.length} friend${spots.length > 1 ? 's' : ''} on the map` : 'No friend has shared a location in the last 24 hours.';
  const far = Math.max(5, ...spots.map((x) => x.km));
  const scope = box.querySelector('.nx-scope');
  const list = box.querySelector('.nx-radar-list');
  const open = (g) => { box.remove(); view(groups.indexOf(g)); };
  const label = (x) => `${x.s.place ? `${x.s.place} · ` : ''}${x.km < 2 ? 'close by' : `${Math.round(x.km).toLocaleString()} km`}`;
  for (const x of spots) {
    // Log scale keeps neighbours apart while friends abroad still fit.
    const d = 12 + 30 * (Math.log1p(x.km) / Math.log1p(far));
    const bearing = Math.atan2((x.s.lng - me.lng) * Math.cos(me.lat * Math.PI / 180), x.s.lat - me.lat);
    const pin = el(`<button class="nx-blip" title="${esc(x.g.username)}">${avatarHtml(x.g.avatar, x.g.username, 'sm')}</button>`);
    pin.style.left = `${50 + d * Math.sin(bearing)}%`;
    pin.style.top = `${50 - d * Math.cos(bearing)}%`;
    pin.onclick = () => open(x.g);
    scope.appendChild(pin);
    const row = el(`<li><button>${icon('pin', 18)}<b>${esc(x.g.username)}</b><span>${esc(label(x))}</span></button></li>`);
    row.querySelector('button').onclick = () => open(x.g);
    list.appendChild(row);
  }
}

function compose() {
  let photo = '';
  let video = '';
  let sticker = null;
  let spot = null;
  const sheet = el(`<div class="nx-sheet-bg"><div class="nx-sheet" role="dialog" aria-label="Add a story">
    <b>New story · friends see it for 24 hours</b>
    <div class="nx-draft hidden"><img alt="Story photo"/></div>
    <textarea maxlength="200" rows="3" placeholder="Say something…"></textarea>
    <button data-act="photo"><span>${icon('camera')}</span>Open camera</button>
    <button data-act="video"><span>🎬</span><em data-vid>Add a short video (15 s)</em></button>
    <button data-act="sticker"><span>🏷️</span><em data-stk>Add a sticker (poll · question · slider)</em></button>
    <div class="nx-stk hidden"></div>
    <button data-act="where"><span>${icon('pin')}</span><em data-where>Add my location</em></button>
    <input class="nx-place hidden" maxlength="40" placeholder="Name this place (optional)"/>
    <button data-act="share" class="nx-primary">Share story</button>
    <div class="nx-error" role="alert"></div>
    <button data-act="cancel" class="nx-cancel">Cancel</button>
  </div></div>`);
  document.body.appendChild(sheet);
  sheet.onclick = async (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (act === 'cancel' || e.target === sheet) return sheet.remove();
    if (act === 'where') {
      const text = sheet.querySelector('[data-where]');
      if (spot) {
        spot = null;
        text.textContent = 'Add my location';
      } else {
        text.textContent = 'Finding you…';
        spot = await myPosition();
        text.textContent = spot ? 'Location added (about 1 km) · tap to remove' : 'Could not get your location';
      }
      sheet.querySelector('.nx-place').classList.toggle('hidden', !spot);
    }
    if (act === 'video') {
      const u = await pickVideo();
      if (u) { video = u; sheet.querySelector('[data-vid]').textContent = 'Video added ✓ · tap to replace'; const d = sheet.querySelector('.nx-draft'); d.classList.remove('hidden'); d.innerHTML = `<video src="${u}" muted playsinline autoplay loop></video>`; }
    }
    if (act === 'sticker') {
      const box = sheet.querySelector('.nx-stk');
      box.classList.remove('hidden');
      box.innerHTML = `<select data-st><option value="">No sticker</option><option value="poll">📊 Poll</option><option value="ask">❓ Question box</option><option value="slider">😍 Emoji slider</option></select>
        <input data-q maxlength="80" placeholder="Question / title"/><input data-a maxlength="24" placeholder="Option A" class="hidden"/><input data-b maxlength="24" placeholder="Option B" class="hidden"/><input data-e maxlength="2" value="😍" class="hidden"/>`;
      const sel = box.querySelector('[data-st]');
      sel.onchange = () => {
        box.querySelector('[data-a]').classList.toggle('hidden', sel.value !== 'poll');
        box.querySelector('[data-b]').classList.toggle('hidden', sel.value !== 'poll');
        box.querySelector('[data-e]').classList.toggle('hidden', sel.value !== 'slider');
      };
    }
    if (act === 'photo') {
      const url = await snapPhoto();
      if (!url) return;
      photo = url;
      sheet.querySelector('.nx-draft').classList.remove('hidden');
      sheet.querySelector('.nx-draft img').src = url;
    }
    if (act === 'share') {
      const btn = sheet.querySelector('[data-act="share"]');
      btn.disabled = true;
      try {
        const box = sheet.querySelector('.nx-stk');
        const kind = box?.querySelector('[data-st]')?.value;
        if (kind) sticker = { t: kind, q: box.querySelector('[data-q]').value, a: box.querySelector('[data-a]').value, b: box.querySelector('[data-b]').value, e: box.querySelector('[data-e]').value };
        await api.post('/stories', { imageUrl: photo, videoUrl: video, sticker, text: sheet.querySelector('textarea').value.trim(), ...(spot ? { ...spot, place: sheet.querySelector('.nx-place').value.trim() } : {}) });
        sheet.remove();
        renderStoryRail(host);
      } catch (err) {
        sheet.querySelector('.nx-error').textContent = err.message;
        btn.disabled = false;
      }
    }
  };
}

function view(groupIndex) {
  let g = groupIndex;
  let i = Math.max(0, groups[g].stories.findIndex((s) => !s.viewed));
  let timer = null;
  const box = el('<div class="nx-viewer" role="dialog" aria-label="Story"></div>');
  document.body.appendChild(box);
  const close = () => { clearTimeout(timer); box.remove(); paint(); };
  const step = (d) => {
    i += d;
    if (i >= groups[g].stories.length) { g++; i = 0; }
    if (i < 0) { if (g > 0) g--; i = 0; }
    if (g >= groups.length) return close();
    show();
  };
  function show() {
    clearTimeout(timer);
    const group = groups[g];
    const s = group.stories[i];
    box.innerHTML = `
      <div class="nx-bars">${group.stories.map((_, n) => `<i class="${n < i ? 'done' : n === i ? 'now' : ''}"></i>`).join('')}</div>
      <div class="nx-viewer-head"><b>${esc(group.username)}</b><span>${esc(timeAgo(s.createdAt))}</span><button data-x aria-label="Close">${icon('close', 20)}</button></div>
      ${s.place || s.lat != null ? `<div class="nx-viewer-place">${icon('pin', 15)} ${esc(s.place || 'Shared a location')}</div>` : ''}
      <div class="nx-viewer-body">
        ${s.videoUrl ? `<video src="${esc(s.videoUrl)}" autoplay muted playsinline loop></video>` : ''}
        ${isPhotoUrl(s.imageUrl) ? `<img src="${esc(s.imageUrl)}" alt="Story from ${esc(group.username)}"/>` : ''}
        ${s.text ? `<p class="${s.imageUrl ? 'caption' : 'solo'}">${esc(s.text)}</p>` : ''}
      </div>
      ${s.sticker ? stickerHtml(s, group.mine) : ''}
      <div class="nx-viewer-foot">${group.mine ? `<span>${icon('eye', 16)} ${s.views || 0}</span><button data-del>Delete</button>` : ''}</div>`;
    box.querySelector('[data-x]').onclick = close;
    const del = box.querySelector('[data-del]');
    if (del) del.onclick = async (e) => {
      e.stopPropagation();
      try { await api.del(`/stories/${s.id}`); } catch { return; }
      close();
      renderStoryRail(host);
    };
    if (!s.viewed) {
      s.viewed = true;
      group.unseen = Math.max(0, group.unseen - 1);
      api.post(`/stories/${s.id}/view`).catch(() => {});
    }
    bindSticker(box, s, group.mine, () => { clearTimeout(timer); }, show);
    timer = setTimeout(() => step(1), s.sticker && !group.mine && s.sticker.mine == null ? 20000 : s.videoUrl ? 15000 : 6000);
  }
  box.onclick = (e) => {
    if (e.target.closest('button')) return;
    step(e.clientX < window.innerWidth / 3 ? -1 : 1);
  };
  show();
}

document.addEventListener('mik:story:new', () => { if (State.me && host?.isConnected) renderStoryRail(host); });

function stickerHtml(s, mine) {
  const k = s.sticker;
  if (k.t === 'poll') {
    const tot = (k.a_n || 0) + (k.b_n || 0), pa = tot ? Math.round((k.a_n / tot) * 100) : 0;
    const done = k.mine != null || mine;
    return `<div class="nx-stkcard"><b>${esc(k.q)}</b>${done
      ? `<div class="nx-bar"><i style="width:${pa}%"></i><span>${esc(k.a)} ${pa}%</span></div><div class="nx-bar"><i style="width:${tot ? 100 - pa : 0}%"></i><span>${esc(k.b)} ${tot ? 100 - pa : 0}%</span></div><small>${tot} vote${tot === 1 ? '' : 's'}</small>`
      : `<div class="nx-opts"><button data-vote="a">${esc(k.a)}</button><button data-vote="b">${esc(k.b)}</button></div>`}</div>`;
  }
  if (k.t === 'slider') {
    return `<div class="nx-stkcard"><b>${esc(k.q)}</b>${mine ? '' : `<input type="range" min="0" max="100" value="${k.mine ?? 50}" data-slide ${k.mine != null ? 'disabled' : ''}/><div class="nx-emo">${esc(k.e)}</div>`}<small>${k.count ? `Average ${k.avg}% · ${k.count} response${k.count === 1 ? '' : 's'}` : 'No responses yet'}</small></div>`;
  }
  return `<div class="nx-stkcard"><b>${esc(k.q)}</b>${mine ? `<small>${k.count || 0} answer${k.count === 1 ? '' : 's'} · they arrive as alerts</small>` : (k.mine != null ? '<small>Answer sent ✓</small>' : '<input data-ans maxlength="200" placeholder="Type your answer…"/><button data-send-ans>Send</button>')}</div>`;
}
function bindSticker(box, s, mine, pause, redraw) {
  const k = s.sticker;
  if (!k) return;
  const send = async (value) => {
    try { const r = await api.post(`/stories/${s.id}/sticker`, { value }); s.sticker = r.sticker; redraw(); } catch { /* ignore */ }
  };
  box.querySelectorAll('[data-vote]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); send(b.dataset.vote); }));
  const sl = box.querySelector('[data-slide]');
  if (sl) { sl.onclick = (e) => e.stopPropagation(); sl.onchange = () => send(sl.value); sl.oninput = pause; }
  const ans = box.querySelector('[data-ans]');
  if (ans) { ans.onclick = ans.onfocus = (e) => { e.stopPropagation(); pause(); }; box.querySelector('[data-send-ans]').onclick = (e) => { e.stopPropagation(); if (ans.value.trim()) send(ans.value.trim()); }; }
}
