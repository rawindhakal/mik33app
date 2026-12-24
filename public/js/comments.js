// Buzz comment threads (with replies, likes, report and delete), shared by the Home feed and profiles.
import { api } from './api.js';
import { State } from './app.js';
import { esc, roleColorClass, timeAgo, toast, avatarHtml } from './ui.js';
import { linkify, bindLinks, openReport } from './social-ui.js';
import { viewUser } from './views/usermodal.js';

const open = new Set();
let sortMode = 'new'; // 'new' | 'top'

function commentHtml(c, { reply = false, postAuthorId = 0 } = {}) {
  const mine = c.userId === State.me?.id;
  return `
    <div class="bz-c ${reply ? 'is-reply' : ''}" data-c="${c.id}">
      <span class="bz-c-ava" data-vu="${c.userId}">${avatarHtml(c.avatar, c.username, 'sm', c.activeFrame)}</span>
      <div class="bz-c-main">
        <div class="bz-c-bubble"><b class="uname ${roleColorClass({ id: c.userId, role: c.role })}" data-vu="${c.userId}">${esc(c.username)}</b>${c.isAuthor ? ' <span class="bz-author">Author</span>' : ''}</div>
        <div class="bz-c-text">${linkify(c.content)}${c.pinned ? ' <span class="bz-pinned">📌 Pinned</span>' : ''}</div>
        <div class="bz-c-meta">
          <span>${esc(timeAgo(c.createdAt))}</span>
          <button type="button" data-clike="${c.id}" class="${c.likedByMe ? 'on' : ''}">${c.likedByMe ? '❤️' : '🤍'} ${c.likes || ''}</button>
          ${c.authorLiked ? '<span class="bz-alike">Author liked</span>' : ''}
          <button type="button" data-creply="${c.id}" data-cname="${esc(c.username)}">Reply</button>
          ${!reply && postAuthorId === State.me?.id ? `<button type="button" data-cpin="${c.id}">${c.pinned ? 'Unpin' : 'Pin'}</button>` : ''}
          ${mine ? '' : `<button type="button" data-creport="${c.id}">Report</button>`}
          ${mine || postAuthorId === State.me?.id ? `<button type="button" data-cdel="${c.id}">Delete</button>` : ''}
        </div>
        <div class="bz-c-replybox" data-rbox="${c.id}"></div>
      </div>
    </div>`;
}

function render(root, id, list, postAuthorId) {
  const box = root.querySelector(`[data-cbox="${id}"]`);
  if (!box) return;
  // On a post's own page the comment field sits in the bottom bar, next to like and save.
  const dock = root.closest('.dc-overlay')?.querySelector('[data-dock]');
  const draft = (box.querySelector('[data-main-in]') || dock?.querySelector('[data-main-in]'))?.value || '';
  box.classList.remove('hidden');
  const top = list.filter((c) => !c.parentId);
  const kids = new Map();
  list.filter((c) => c.parentId).forEach((c) => { if (!kids.has(c.parentId)) kids.set(c.parentId, []); kids.get(c.parentId).push(c); });
  box.innerHTML = `
    ${top.length > 1 ? `<div class="bz-sort"><button type="button" data-sort="top" class="${sortMode === 'top' ? 'on' : ''}">Top</button><button type="button" data-sort="new" class="${sortMode === 'new' ? 'on' : ''}">Newest</button></div>` : ''}
    ${top.map((c) => commentHtml(c, { postAuthorId }) + (kids.get(c.id) || []).map((r) => commentHtml(r, { reply: true, postAuthorId })).join('')).join('') || '<div class="muted">No comments yet — be the first.</div>'}
    <form class="nx-comment-form" data-main><input data-main-in maxlength="220" placeholder="Add a comment…" aria-label="Add a comment"/><button class="btn-primary btn-sm">Send</button></form>`;
  const form = box.querySelector('[data-main]');
  const field = form.querySelector('[data-main-in]');
  field.value = draft;
  dock?.replaceChildren(form);
  bindLinks(box);

  const refresh = async () => render(root, id, (await api.get(`/buzz/${id}/comments?sort=${sortMode}`)).comments, postAuthorId);
  box.querySelectorAll('[data-sort]').forEach((b) => (b.onclick = () => { sortMode = b.dataset.sort; refresh(); }));
  box.querySelectorAll('[data-cpin]').forEach((b) => (b.onclick = async () => {
    try { await api.post(`/buzz/comments/${b.dataset.cpin}/pin`); await refresh(); } catch (err) { toast(err.message, 'err'); }
  }));
  const send = async (text, parentId) => {
    try {
      const r = await api.post(`/buzz/${id}/comments`, { text, parentId });
      render(root, id, r.comments, postAuthorId);
    } catch (err) { toast(err.message, 'err'); }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = field.value.trim();
    if (text) { field.value = ''; send(text, null); }
  };
  box.querySelectorAll('[data-vu]').forEach((n) => (n.onclick = () => viewUser(Number(n.dataset.vu))));
  box.querySelectorAll('[data-clike]').forEach((b) => (b.onclick = async () => {
    try { await api.post(`/buzz/comments/${b.dataset.clike}/like`); await refresh(); } catch (err) { toast(err.message, 'err'); }
  }));
  box.querySelectorAll('[data-cdel]').forEach((b) => (b.onclick = async () => {
    if (!confirm('Delete this comment?')) return;
    try { await api.del(`/buzz/comments/${b.dataset.cdel}`); await refresh(); } catch (err) { toast(err.message, 'err'); }
  }));
  box.querySelectorAll('[data-creport]').forEach((b) => (b.onclick = () => openReport('comment', Number(b.dataset.creport))));
  box.querySelectorAll('[data-creply]').forEach((b) => (b.onclick = () => {
    const rbox = box.querySelector(`[data-rbox="${b.dataset.creply}"]`);
    if (rbox.innerHTML) { rbox.innerHTML = ''; return; }
    box.querySelectorAll('[data-rbox]').forEach((x) => (x.innerHTML = ''));
    rbox.innerHTML = `<form class="nx-comment-form"><input maxlength="220" placeholder="Reply to @${esc(b.dataset.cname)}…" aria-label="Reply"/><button class="btn-primary btn-sm">Reply</button></form>`;
    const input = rbox.querySelector('input');
    input.focus();
    rbox.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (text) send(text, Number(b.dataset.creply));
    };
  }));
}

async function show(root, id) {
  try {
    const card = root.querySelector(`[data-cbox="${id}"]`)?.closest('[data-post]');
    const authorId = Number(card?.querySelector('[data-view]')?.dataset.view) || 0;
    render(root, id, (await api.get(`/buzz/${id}/comments?sort=${sortMode}`)).comments, authorId);
  } catch (e) { toast(e.message, 'err'); }
}

/** Have this thread open the next time its card is wired. */
export const openThread = (id) => open.add(Number(id));

// Wire every [data-cmt] button inside root; threads left open are restored after a repaint.
export function bindComments(root) {
  root.querySelectorAll('[data-cmt]').forEach((btn) => {
    const id = Number(btn.dataset.cmt);
    btn.onclick = () => {
      if (open.delete(id)) root.querySelector(`[data-cbox="${id}"]`).classList.add('hidden');
      else { open.add(id); show(root, id); }
    };
    if (open.has(id)) show(root, id);
  });
}

document.addEventListener('mik:buzz:comment', (e) => {
  const { id, comments } = e.detail || {};
  document.querySelectorAll(`[data-ccount="${id}"]`).forEach((n) => { n.textContent = `${comments} comment${comments === 1 ? '' : 's'}`; });
  const box = [...document.querySelectorAll(`[data-cbox="${id}"]`)].find((n) => !n.classList.contains('hidden'));
  if (box?.parentElement?.parentElement) show(box.parentElement.parentElement, id);
});
