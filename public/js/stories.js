// 24-hour stories rail, viewer and composer (friends only).
import { api } from './api.js';
import { reportSheet } from './safety-ui.js';
import { State } from './app.js';
import { el, esc, avatarHtml, timeAgo, nameClass } from './ui.js';
import { isPhotoUrl } from './photo.js';
import { openStoryStudio } from './story-studio.js';
import { icon } from './icons.js';
import { openBeam } from './beam.js';
import { onLives, currentLives, refreshLives, goLive, watchLive } from './live.js';

let groups = [];
let host = null;
onLives(() => paint());

export async function renderStoryRail(root) {
  host = root;
  try { groups = (await api.get('/stories')).groups || []; } catch { /* keep the last list */ }
  paint();
  refreshLives();
}

function paint() {
  if (!host?.isConnected) return;
  const mine = groups.find((g) => g.mine);
  const others = groups.filter((g) => !g.mine);
  const ring = (g) => `<button class="nx-story ${g.unseen ? 'unseen' : ''}" data-story="${g.userId}">
      <span class="nx-story-ring">${avatarHtml(g.avatar, g.username, 'sm')}</span><span class="nx-story-name ${g.mine ? '' : nameClass(g)}">${g.mine ? 'Your story' : esc(g.username)}</span></button>`;
  // One slim row: add yours, find people nearby, then friends' stories.
  host.classList.add('nx-hero');
  host.innerHTML = `
    <div class="nx-rail nx-slim">
      <button type="button" class="nx-story add" data-add><span class="nx-story-ring">${avatarHtml(State.me?.avatar, State.me?.username, 'sm')}<i>+</i></span><span class="nx-story-name">Add story</span></button>
      <button type="button" class="nx-story beam" data-radar title="Who is near you?"><span class="nx-story-ring"><em>${icon('radar', 24)}</em></span><span class="nx-story-name">BuzzBeam</span></button>
      <button type="button" class="nx-story live" data-golive><span class="nx-story-ring"><em>🔴</em></span><span class="nx-story-name">Go live</span></button>
      ${currentLives().map((l) => `<button type="button" class="nx-story live" data-live="${esc(l.id)}" title="${esc(l.title || 'Live')}"><span class="nx-story-ring">${avatarHtml(l.host.avatar, l.host.username, 'sm')}<i>LIVE ${l.viewers}</i></span><span class="nx-story-name ${nameClass(l.host)}">${esc(l.host.username)}</span></button>`).join('')}
      ${mine ? ring(mine) : ''}${others.map(ring).join('')}
    </div>`;
  host.querySelector('[data-golive]').onclick = goLive;
  host.querySelectorAll('[data-live]').forEach((b) => (b.onclick = () => watchLive(b.dataset.live)));
  host.querySelector('[data-add]').onclick = compose;
  host.querySelector('[data-radar]').onclick = openBeam;
  host.querySelectorAll('[data-story]').forEach((b) => (b.onclick = () => view(groups.findIndex((g) => g.userId === Number(b.dataset.story)))));
}

async function compose() {
  if (await openStoryStudio()) renderStoryRail(host);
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
      <div class="nx-viewer-head"><b class="${nameClass(group)}">${esc(group.username)}</b><span>${esc(timeAgo(s.createdAt))}</span><button data-x aria-label="Close">${icon('close', 20)}</button></div>
      ${s.place || s.lat != null ? `<div class="nx-viewer-place">${icon('pin', 15)} ${esc(s.place || 'Shared a location')}</div>` : ''}
      <div class="nx-viewer-body">
        ${s.videoUrl ? `<video src="${esc(s.videoUrl)}" autoplay muted playsinline loop></video>` : ''}
        ${isPhotoUrl(s.imageUrl) ? `<img src="${esc(s.imageUrl)}" alt="Story from ${esc(group.username)}"/>` : ''}
        ${s.text ? `<p class="${s.imageUrl ? 'caption' : 'solo'}">${esc(s.text)}</p>` : ''}
      </div>
      ${s.sticker ? stickerHtml(s, group.mine) : ''}
      <div class="nx-viewer-foot">${group.mine ? `<span>${icon('eye', 16)} ${s.views || 0}</span><button data-del>Delete</button>` : '<button data-report>Report</button>'}</div>`;
    const rep = box.querySelector('[data-report]');
    if (rep) rep.onclick = (e) => { e.stopPropagation(); clearTimeout(timer); reportSheet('story', s.id, 'Report this story', () => { if (box.isConnected) show(); }); };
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
