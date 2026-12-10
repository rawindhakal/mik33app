// 24-hour stories rail, viewer and composer (friends only).
import { api } from './api.js';
import { State } from './app.js';
import { el, esc, avatarHtml, timeAgo } from './ui.js';
import { pickPhoto, isPhotoUrl } from './photo.js';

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
    <button class="nx-story add" data-add><span class="nx-story-ring"><b>＋</b></span><span class="nx-story-name">Add story</span></button>
    ${mine ? ring(mine) : ''}${others.map(ring).join('')}`;
  host.querySelector('[data-add]').onclick = compose;
  host.querySelectorAll('[data-story]').forEach((b) => (b.onclick = () => view(groups.findIndex((g) => g.userId === Number(b.dataset.story)))));
}

function compose() {
  let photo = '';
  const sheet = el(`<div class="nx-sheet-bg"><div class="nx-sheet" role="dialog" aria-label="Add a story">
    <b>New story · friends see it for 24 hours</b>
    <div class="nx-draft hidden"><img alt="Story photo"/></div>
    <textarea maxlength="200" rows="3" placeholder="Say something…"></textarea>
    <button data-act="photo"><span>📷</span>Add photo</button>
    <button data-act="share" class="nx-primary">Share story</button>
    <div class="nx-error" role="alert"></div>
    <button data-act="cancel" class="nx-cancel">Cancel</button>
  </div></div>`);
  document.body.appendChild(sheet);
  sheet.onclick = async (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (act === 'cancel' || e.target === sheet) return sheet.remove();
    if (act === 'photo') {
      const url = await pickPhoto();
      if (!url) return;
      photo = url;
      sheet.querySelector('.nx-draft').classList.remove('hidden');
      sheet.querySelector('.nx-draft img').src = url;
    }
    if (act === 'share') {
      const btn = sheet.querySelector('[data-act="share"]');
      btn.disabled = true;
      try {
        await api.post('/stories', { imageUrl: photo, text: sheet.querySelector('textarea').value.trim() });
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
      <div class="nx-viewer-head"><b>${esc(group.username)}</b><span>${esc(timeAgo(s.createdAt))}</span><button data-x aria-label="Close">✕</button></div>
      <div class="nx-viewer-body">
        ${isPhotoUrl(s.imageUrl) ? `<img src="${esc(s.imageUrl)}" alt="Story from ${esc(group.username)}"/>` : ''}
        ${s.text ? `<p class="${s.imageUrl ? 'caption' : 'solo'}">${esc(s.text)}</p>` : ''}
      </div>
      <div class="nx-viewer-foot">${group.mine ? `<span>👁 ${s.views || 0}</span><button data-del>Delete</button>` : ''}</div>`;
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
    timer = setTimeout(() => step(1), 6000);
  }
  box.onclick = (e) => {
    if (e.target.closest('button')) return;
    step(e.clientX < window.innerWidth / 3 ? -1 : 1);
  };
  show();
}

document.addEventListener('mik:story:new', () => { if (State.me && host?.isConnected) renderStoryRail(host); });
