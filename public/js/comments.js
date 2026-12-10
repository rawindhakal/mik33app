// Buzz comment threads, shared by the Home feed and the Buzz screen.
import { api } from './api.js';
import { esc, roleColorClass, timeAgo, toast } from './ui.js';

const open = new Set();

function render(root, id, list) {
  const box = root.querySelector(`[data-cbox="${id}"]`);
  if (!box) return;
  const draft = box.querySelector('input')?.value || '';
  box.classList.remove('hidden');
  box.innerHTML = `
    ${list.map((c) => `<div class="nx-comment"><b class="uname ${roleColorClass({ id: c.userId, role: c.role })}" data-viewuser="${c.userId}">${esc(c.username)}</b> ${esc(c.content)} <span class="muted">${esc(timeAgo(c.createdAt))}</span></div>`).join('') || '<div class="muted">No comments yet.</div>'}
    <form class="nx-comment-form"><input maxlength="220" placeholder="Add a comment…" aria-label="Add a comment"/><button class="btn-primary btn-sm">Send</button></form>`;
  box.querySelector('input').value = draft;
  box.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const input = box.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    try {
      const r = await api.post(`/buzz/${id}/comments`, { text });
      input.value = '';
      render(root, id, r.comments);
    } catch (err) { toast(err.message, 'err'); }
  };
}

async function show(root, id) {
  try { render(root, id, (await api.get(`/buzz/${id}/comments`)).comments); }
  catch (e) { toast(e.message, 'err'); }
}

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
  document.querySelectorAll(`[data-ccnt="${id}"]`).forEach((n) => (n.textContent = String(comments ?? 0)));
  const box = [...document.querySelectorAll(`[data-cbox="${id}"]`)].find((n) => !n.classList.contains('hidden'));
  if (box?.parentElement?.parentElement) show(box.parentElement.parentElement, id);
});
