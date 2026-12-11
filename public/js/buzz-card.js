// A social-media style Buzz post card, shared by the Home feed and by profiles.
import { api } from './api.js';
import { State } from './app.js';
import { bindComments } from './comments.js';
import { isPhotoUrl } from './photo.js';
import { $$, esc, avatarHtml, roleBadge, roleColorClass, timeAgo, toast } from './ui.js';
import { viewUser } from './views/usermodal.js';

export function postCardHtml(it, { showAuthor = true } = {}) {
  const mine = it.actorId === State.me?.id;
  const text = it.text || '';
  const photo = isPhotoUrl(it.imageUrl);
  return `
    <article class="v2-card v2-post-card bz-card ${it.official ? 'is-official' : ''}" data-post="${it.id}">
      <div class="v2-post-head">
        ${showAuthor ? `<div class="v2-post-ava clickable" data-view="${it.actorId || ''}">${avatarHtml(it.actorAvatar, it.actorName, 'sm', it.actorFrame)}</div>` : ''}
        <div class="v2-post-meta">
          ${showAuthor ? `<div class="v2-post-author">
            ${roleBadge({ role: it.actorRole })}
            <b class="clickable uname ${roleColorClass({ id: it.actorId, role: it.actorRole })}" data-view="${it.actorId || ''}">@${esc(it.actorName)}</b>
            ${it.official ? '<span class="v2-post-tag bz-official">OFFICIAL</span>' : ''}
          </div>` : ''}
          <div class="v2-post-time">${esc(timeAgo(it.createdAt))}${it.audience === 'friends' ? ' · 👥 Friends' : ' · 🌍 Public'}</div>
        </div>
        ${mine ? `<button type="button" class="bz-more" data-del="${it.id}" title="Delete post" aria-label="Delete post">🗑</button>` : ''}
      </div>
      ${text ? `<div class="bz-text ${text.length > 160 ? 'long' : ''}" data-text>${esc(text)}</div>` : ''}
      ${photo ? `<div class="bz-photo-wrap" data-dbl="${it.id}"><img class="nx-bz-photo" data-photo src="${esc(it.imageUrl)}" alt="Photo by ${esc(it.actorName)}" loading="lazy"/><span class="bz-heart" aria-hidden="true">❤️</span></div>` : ''}
      <div class="v2-post-foot bz-foot">
        <button class="v2-post-act ${it.likedByMe ? 'liked' : ''}" data-like="${it.id}">${it.likedByMe ? '❤️' : '🤍'} <span data-lcnt="${it.id}">${it.likes || 0}</span></button>
        <button class="v2-post-act" data-cmt="${it.id}">💬 <span data-ccnt="${it.id}">${it.comments || 0}</span></button>
        <span class="bz-spacer"></span>
        <button class="v2-post-act" data-share="${it.id}">↗ Share</button>
      </div>
      <div class="nx-comments hidden" data-cbox="${it.id}"></div>
    </article>`;
}

async function toggleLike(host, items, id, btn) {
  try {
    const r = await api.post(`/buzz/${id}/like`);
    const item = items.find((x) => x.id === r.id);
    if (item) { item.likes = r.likes; item.likedByMe = r.likedByMe; }
    const b = btn || host.querySelector(`[data-like="${id}"]`);
    if (b) {
      b.classList.toggle('liked', r.likedByMe);
      b.innerHTML = `${r.likedByMe ? '❤️' : '🤍'} <span data-lcnt="${r.id}">${r.likes}</span>`;
      b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    }
    return r;
  } catch (e) { toast(e.message, 'err'); return null; }
}

/** Wire up a list of cards. `items` is the array the cards were drawn from; `onDeleted(id)` repaints. */
export function bindPostCards(host, items, { onDeleted } = {}) {
  bindComments(host);
  $$('[data-view]', host).forEach((b) => (b.onclick = () => { const id = Number(b.dataset.view); if (id) viewUser(id); }));
  $$('[data-like]', host).forEach((b) => (b.onclick = () => toggleLike(host, items, b.dataset.like, b)));
  // Double-tap a photo to like it.
  $$('[data-dbl]', host).forEach((w) => {
    let last = 0;
    w.addEventListener('click', async () => {
      const now = Date.now();
      if (now - last < 320) {
        const id = w.dataset.dbl;
        const item = items.find((x) => String(x.id) === id);
        w.classList.remove('boom'); void w.offsetWidth; w.classList.add('boom');
        if (item && !item.likedByMe) await toggleLike(host, items, id);
      }
      last = now;
    });
  });
  $$('[data-text].long', host).forEach((t) => (t.onclick = () => t.classList.toggle('open')));
  $$('[data-share]', host).forEach((b) => (b.onclick = async () => {
    const item = items.find((x) => String(x.id) === b.dataset.share);
    const line = `${item?.text ? `“${item.text.slice(0, 120)}” — ` : ''}@${item?.actorName || ''} on mig33 (${location.origin})`;
    try {
      if (navigator.share) await navigator.share({ text: line });
      else { await navigator.clipboard.writeText(line); toast('Copied to share!', 'ok'); }
    } catch {}
  }));
  $$('[data-del]', host).forEach((b) => (b.onclick = async () => {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Delete?'; setTimeout(() => { delete b.dataset.sure; b.textContent = '🗑'; }, 3000); return; }
    try { await api.del(`/buzz/${b.dataset.del}`); toast('Post deleted', 'ok'); onDeleted?.(Number(b.dataset.del)); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

/** Fill a profile's [data-posts] box with that person's posts. */
export async function loadProfilePosts(scope, userId, own = false) {
  const box = scope.querySelector('[data-posts]');
  if (!box) return;
  let items = [];
  const paint = () => {
    const cnt = scope.querySelector('[data-pcount]');
    if (cnt) cnt.textContent = items.length ? String(items.length) : '';
    if (!items.length) { box.innerHTML = `<p class="pf-empty">${own ? 'You haven’t posted yet. Share something from Home!' : 'No posts to show yet.'}</p>`; return; }
    box.innerHTML = `<div class="pf-post-list">${items.map((it) => postCardHtml(it, { showAuthor: false })).join('')}</div>`;
    bindPostCards(box, items, { onDeleted: (id) => { items = items.filter((x) => x.id !== id); paint(); } });
  };
  try { items = (await api.get(`/buzz/user/${userId}?limit=30`)).items || []; paint(); }
  catch (e) { box.innerHTML = `<p class="pf-empty">${esc(e.message)}</p>`; }
}
