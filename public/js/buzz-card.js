// A social-media style Buzz post card, shared by the Home feed and by profiles.
import { api } from './api.js';
import { State } from './app.js';
import { bindComments } from './comments.js';
import { isPhotoUrl } from './photo.js';
import { $, $$, esc, avatarHtml, roleBadge, roleColorClass, timeAgo, toast, modal } from './ui.js';
import { viewUser } from './views/usermodal.js';
import { openSharePost } from './shared-post.js';
import { eventChipHtml } from './event-card.js';
import { giftChipHtml } from './shared-post.js';
import { toggleSave, pickCollection, renderGrid } from './discover-ui.js';
import { REACTIONS, linkify, bindLinks, openReactors, openReport, openRepost, openTip, openTippers, loadSocialStrip } from './social-ui.js';

const AUD = { public: ['🌍', 'Public'], followers: ['👥', 'Followers'], friends: ['🤝', 'Friends'], private: ['🔒', 'Only me'] };

// The numbers and reactions live on the original post when a card is a repost.
const target = (it) => (it.original && !it.original.missing ? it.original : it);
const findData = (items, id) => {
  for (const x of items) {
    if (x.id === id) return x;
    if (x.original?.id === id) return x.original;
  }
  return null;
};

function summaryHtml(t) {
  const entries = Object.entries(t.reactions || {}).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((n, [, c]) => n + c, 0);
  const bits = [];
  if (total) bits.push(`<button type="button" class="bz-sum-r" data-rx="${t.id}">${entries.slice(0, 3).map(([e]) => e).join('')} <b>${total}</b></button>`);
  if (t.comments) bits.push(`<span data-ccount="${t.id}">${t.comments} comment${t.comments === 1 ? '' : 's'}</span>`);
  if (t.reposts) bits.push(`<span>${t.reposts} repost${t.reposts === 1 ? '' : 's'}</span>`);
  if (t.tips) bits.push(`<button type="button" class="tp-who" data-gifts="${t.id}">🎁 ${t.tips} · see who</button>`);
  return bits.join('');
}

function photosHtml(it) {
  const imgs = (it.images?.length ? it.images : it.imageUrl ? [it.imageUrl] : [])
    .filter((u) => isPhotoUrl(u) || /^\/img\/[\w.-]+\.(png|jpe?g|webp)$/.test(u)); // official posts use built-in graphics
  if (!imgs.length) return '';
  const img = (u) => `<img class="nx-bz-photo" data-photo src="${esc(u)}" alt="Photo by ${esc(it.actorName)}" loading="lazy"/>`;
  const heart = '<span class="bz-heart" aria-hidden="true">❤️</span>';
  // The whole photo is shown; a blurred copy of it fills whatever space is left around it.
  const bg = (u) => `style="--ph:url('${esc(u)}')"`;
  if (imgs.length === 1) return `<div class="bz-photos n1" ${bg(imgs[0])} data-dbl="${it.id}">${img(imgs[0])}${heart}</div>`;
  // Instagram-style carousel: swipe sideways, counter + dots.
  return `<div class="bz-car" data-dbl="${it.id}"><div class="bz-car-track" data-car>${imgs.map((u) => `<div class="bz-slide" ${bg(u)}>${img(u)}</div>`).join('')}</div>
    <button type="button" class="bz-nav prev" data-carnav="-1" aria-label="Previous photo">‹</button>
    <button type="button" class="bz-nav next" data-carnav="1" aria-label="Next photo">›</button>
    <span class="bz-count" data-carcount>1/${imgs.length}</span>
    <div class="bz-dots">${imgs.map((_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>${heart}</div>`;
}

function embeddedHtml(o) {
  if (o.missing) return '<div class="bz-embed bz-missing">This post is no longer available.</div>';
  return `<div class="bz-embed" data-embed="${o.id}">
    <div class="bz-embed-head">${avatarHtml(o.actorAvatar, o.actorName, 'sm', o.actorFrame)} <b class="uname ${roleColorClass({ id: o.actorId, role: o.actorRole })}" data-view="${o.actorId || ''}">@${esc(o.actorName)}</b> <span class="muted">· ${esc(timeAgo(o.createdAt))}</span></div>
    ${o.text ? `<div class="bz-text">${linkify(o.text)}</div>` : ''}
    ${photosHtml({ ...o, id: `e${o.id}` })}
    ${eventChipHtml(o.event)}${giftChipHtml(o.gift)}
  </div>`;
}

const isLongText = (t) => t.length > 220 || t.split('\n').length > 5;

const line = (d) => `<svg class="bz-ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC = {
  heart: line('<path d="M12 20s-7.5-4.5-9-9.3C2 7.5 4 4.8 7.2 4.8c2 0 3.6 1 4.8 2.7 1.2-1.7 2.8-2.7 4.8-2.7 3.2 0 5.2 2.7 4.200 5.9C19.5 15.5 12 20 12 20z"/>'),
  comment: line('<path d="M4 12a8 8 0 1 1 3.5 6.6L4 20l1.2-3.6A7.9 7.9 0 0 1 4 12z"/>'),
  repost: line('<path d="M7 7h10v5M17 17H7v-5M14.5 4.5 17 7l-2.5 2.5M9.5 19.5 7 17l2.5-2.5"/>'),
  save: line('<path d="M6.5 4.5h11v15L12 15.7l-5.5 3.800z"/>'),
  share: line('<path d="M14 5l6 6-6 6M20 11h-6c-5 0-9 2.5-10 8"/>'),
  flag: line('<path d="M6 21V4h11l-2 4 2 4H6"/>'),
};
IC.nope = line('<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3 3.7M6.4 7.5A17 17 0 0 0 2.5 12S6 18 12 18a9.6 9.6 0 0 0 3.8-.8M9.9 10a3 3 0 0 0 4.1 4.1"/>');
const likeInner = (mine, id, likes) => `${mine || IC.heart} <span data-lcnt="${id}">${likes}</span>`;
const saveInner = (t) => `${IC.save}${t.saves ? ` <span>${t.saves}</span>` : ''}`;

export function postCardHtml(it, { showAuthor = true } = {}) {
  const mine = it.actorId === State.me?.id;
  const isRepost = !!it.repostOf;
  const t = target(it);
  const text = isRepost ? it.detail : it.text || '';
  const aud = AUD[it.audience] || AUD.public;
  const reactBtn = `<button class="v2-post-act bz-react ${t.myReaction ? 'liked' : ''}" data-react="${t.id}" aria-label="React">${likeInner(t.myReaction, t.id, t.likes || 0)}</button>`;
  return `
    <article class="v2-card v2-post-card bz-card ${it.official ? 'is-official' : ''}" data-post="${it.id}">
      ${it.pinned ? '<div class="bz-banner">📌 Pinned post</div>' : ''}
      ${isRepost ? `<div class="bz-banner">🔁 <b class="clickable" data-view="${it.actorId || ''}">@${esc(it.actorName)}</b> reposted</div>` : ''}
      <div class="v2-post-head">
        ${showAuthor || isRepost ? `<div class="v2-post-ava clickable" data-view="${it.actorId || ''}">${avatarHtml(it.actorAvatar, it.actorName, 'sm', it.actorFrame)}</div>` : ''}
        <div class="v2-post-meta">
          ${showAuthor || isRepost ? `<div class="v2-post-author">
            ${roleBadge({ id: it.actorId, role: it.actorRole })}
            <b class="clickable uname ${roleColorClass({ id: it.actorId, role: it.actorRole })}" data-view="${it.actorId || ''}">@${esc(it.actorName)}</b>
            ${it.official ? '<span class="v2-post-tag bz-official">OFFICIAL</span>' : ''}
          </div>` : ''}
          <div class="v2-post-time">${esc(timeAgo(it.createdAt))} · ${aud[0]} ${aud[1]}${it.place ? ` · <a class="bz-place" ${it.placeId ? `data-place="${it.placeId}" href="#"` : ''}>📍 ${it.placeInfo ? esc(it.placeInfo.category.icon) + ' ' : ''}${esc(it.place)}</a>` : ''}${it.editedAt ? ' · edited' : ''}</div>
        </div>
        ${mine ? `<button type="button" class="bz-more" data-more="${it.id}" title="More" aria-label="More options">⋯</button>` : ''}
      </div>
      ${it.title && !isRepost ? `<h4 class="bz-title">${esc(it.title)}</h4>` : ''}
      ${text && !isRepost && it.cardStyle && !it.images?.length ? `<div class="dc-textcover bz-quote tc-${it.cardStyle}"><p>${linkify(text)}</p></div>` : text ? `<div class="bz-text ${isLongText(text) ? 'long' : ''}" data-text>${linkify(text)}</div>${isLongText(text) ? '<button type="button" class="bz-seemore" data-seemore>See more</button>' : ''}` : ''}
      ${isRepost ? embeddedHtml(it.original || { missing: true }) : (it.videoUrl ? `<video class="bz-video" src="${esc(it.videoUrl)}" controls playsinline preload="metadata" muted loop></video>` : '') + photosHtml(it)}
      ${isRepost ? '' : eventChipHtml(it.event) + giftChipHtml(it.gift)}
      <div class="bz-summary" data-rsum="${t.id}">${summaryHtml(t)}</div>
      <div class="v2-post-foot bz-foot">
        ${reactBtn}
        <button class="v2-post-act" data-cmt="${t.id}" title="Comment" aria-label="Comment">${IC.comment}${t.comments ? ` <span>${t.comments}</span>` : ''}</button>
        ${t.actorId === State.me?.id || (isRepost && t.missing) ? '' : `<button class="v2-post-act ${t.repostedByMe ? 'liked' : ''}" data-repost="${t.id}" aria-label="${t.repostedByMe ? 'Remove repost' : 'Repost'}" ${t.audience !== 'public' ? 'disabled title="Only public posts can be reposted"' : `title="${t.repostedByMe ? 'Reposted' : 'Repost'}"`}>${IC.repost}</button>`}
        ${t.missing ? '' : `<button class="v2-post-act bz-save ${t.savedByMe ? 'liked' : ''}" data-save="${t.id}" title="Save (hold to choose a collection)" aria-label="Save" aria-pressed="${!!t.savedByMe}">${saveInner(t)}</button>`}
        ${t.audience === 'public' && !(isRepost && t.missing) ? `<button class="v2-post-act" data-share="${t.id}" title="Share to a chat" aria-label="Share to a chat">${IC.share}</button>` : ''}
        ${t.actorId === State.me?.id || t.official ? '' : `<button class="v2-post-act" data-tip="${t.id}" title="Send the author a gift">🎁</button>`}
        <span class="bz-spacer"></span>
        ${t.actorId === State.me?.id || isRepost || t.official ? '' : `<button class="v2-post-act" data-nope="${t.id}" title="Not interested" aria-label="Not interested">${IC.nope}</button>`}
        ${t.actorId === State.me?.id ? '' : `<button class="v2-post-act" data-report="${t.id}" title="Report this post" aria-label="Report this post">${IC.flag}</button>`}
      </div>
      <div class="nx-comments hidden" data-cbox="${t.id}"></div>
    </article>`;
}

function applyReaction(host, items, id, r) {
  const t = findData(items, id);
  if (t) { t.reactions = r.reactions; t.likes = r.likes; if ('myReaction' in r) { t.myReaction = r.myReaction; t.likedByMe = !!r.myReaction; } }
  $$(`[data-lcnt="${id}"]`, host).forEach((n) => (n.textContent = String(r.likes)));
  $$(`[data-rsum="${id}"]`, host).forEach((n) => { if (t) n.innerHTML = summaryHtml(t); bindSummary(n); });
  if ('myReaction' in r) {
    $$(`[data-react="${id}"]`, host).forEach((b) => {
      b.classList.toggle('liked', !!r.myReaction);
      b.innerHTML = likeInner(r.myReaction, id, r.likes);
      b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    });
  }
}

function bindSummary(scope) {
  $$('[data-rx]', scope).forEach((b) => (b.onclick = () => openReactors(Number(b.dataset.rx))));
  $$('[data-gifts]', scope).forEach((b) => (b.onclick = () => openTippers(Number(b.dataset.gifts))));
}

async function react(host, items, id, emoji) {
  try {
    const r = await api.post(`/buzz/${id}/react`, { emoji });
    applyReaction(host, items, id, r);
    document.dispatchEvent(new CustomEvent('mik:buzz:liked', { detail: { id: Number(id), liked: !!r.myReaction, likes: r.likes } }));
    return r;
  }
  catch (e) { toast(e.message, 'err'); return null; }
}

function showPicker(host, items, btn, id) {
  document.querySelector('.bz-picker')?.remove();
  const pop = document.createElement('div');
  pop.className = 'bz-picker';
  pop.innerHTML = REACTIONS.map((e) => `<button type="button" data-e="${e}">${e}</button>`).join('');
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.left))}px`;
  pop.style.top = `${Math.max(8, r.top - pop.offsetHeight - 8)}px`;
  $$('button', pop).forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); pop.remove(); react(host, items, id, b.dataset.e); }));
  const away = (ev) => { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('pointerdown', away, true); } };
  setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
}

function openMore(host, items, it, onChanged) {
  const t = it;
  const sheetHtml = `
    <div class="bz-menu">
      ${t.repostOf ? '' : `<button class="btn-ghost" data-act="edit">✏️ Edit text <small class="muted">(first 15 min)</small></button>`}
      <button class="btn-ghost" data-act="pin">${t.pinned ? '📌 Unpin from profile' : '📌 Pin to my profile'}</button>
      <button class="btn-ghost" data-act="aud">👁 Who can see this</button>
      <button class="btn-ghost" data-act="del" style="color:#dc2626">🗑 Delete</button>
    </div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Close</button></div>`;
  modal('Your post', sheetHtml, (bg, close) => {
    const act = (name, fn) => { const b = bg.querySelector(`[data-act="${name}"]`); if (b) b.onclick = async () => { try { await fn(close); } catch (e) { toast(e.message, 'err'); } }; };
    act('pin', async (c) => { const r = await api.post(`/buzz/${it.id}/pin`); toast(r.pinned ? 'Pinned to your profile' : 'Unpinned', 'ok'); c(); onChanged(); });
    act('del', async (c) => { if (!confirm('Delete this post?')) return; await api.del(`/buzz/${it.id}`); toast('Post deleted', 'ok'); c(); document.dispatchEvent(new CustomEvent('mik:buzz:hidden', { detail: it.id })); onChanged(it.id); });
    act('edit', async (c) => {
      c();
      modal('Edit post', `<div class="field"><textarea id="ed-t" maxlength="20000" rows="8" style="width:100%">${esc(it.detail || '')}</textarea></div>
        <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="ed-go" style="flex:1">Save</button></div>`, (b2, c2) => {
        $('#ed-go', b2).onclick = async () => {
          try { await api.patch(`/buzz/${it.id}`, { text: $('#ed-t', b2).value }); toast('Post updated', 'ok'); c2(); onChanged(); }
          catch (e) { toast(e.message, 'err'); }
        };
      });
    });
    act('aud', async (c) => {
      c();
      modal('Who can see this?', `<div class="bz-reasons">${Object.entries(AUD).map(([k, [ic, l]]) => `<label class="bz-reason"><input type="radio" name="au" value="${k}" ${it.audience === k ? 'checked' : ''}/> ${ic} ${l}</label>`).join('')}</div>
        <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="au-go" style="flex:1">Save</button></div>`, (b2, c2) => {
        $('#au-go', b2).onclick = async () => {
          try { await api.patch(`/buzz/${it.id}`, { audience: b2.querySelector('input[name="au"]:checked').value }); c2(); onChanged(); }
          catch (e) { toast(e.message, 'err'); }
        };
      });
    });
  });
}

/** Wire up a list of cards. `items` is the array the cards were drawn from; `onDeleted(id)` repaints; `onChanged()` reloads. */
export function bindPostCards(host, items, { onDeleted, onChanged, onTag } = {}) {
  bindComments(host);
  bindLinks(host, { onTag });
  $$('[data-view]', host).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const id = Number(b.dataset.view); if (id) viewUser(id); }));
  bindSummary(host);

  // Tap = ❤️ (or remove your reaction). Hold or hover = pick any reaction.
  $$('[data-react]', host).forEach((b) => {
    const id = Number(b.dataset.react);
    let timer = null;
    let held = false;
    const start = () => { held = false; timer = setTimeout(() => { held = true; showPicker(host, items, b, id); }, 420); };
    const cancel = () => clearTimeout(timer);
    b.addEventListener('pointerdown', start);
    b.addEventListener('pointerup', cancel);
    b.addEventListener('pointerleave', cancel);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('mouseenter', () => { if (matchMedia('(hover: hover)').matches) { timer = setTimeout(() => showPicker(host, items, b, id), 650); } });
    b.addEventListener('mouseleave', cancel);
    b.onclick = () => {
      if (held) { held = false; return; }
      const t = findData(items, id);
      react(host, items, id, t?.myReaction || '❤️');
    };
  });

  // Carousel: keep the counter and dots in step with the swipe.
  $$('[data-car]', host).forEach((t) => {
    const wrap = t.parentElement;
    const dots = wrap.querySelectorAll('.bz-dots i');
    t.addEventListener('scroll', () => {
      const i = Math.round(t.scrollLeft / Math.max(1, t.clientWidth));
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
      wrap.querySelector('[data-carcount]').textContent = `${i + 1}/${dots.length}`;
    }, { passive: true });
  });

  $$('[data-carnav]', host).forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const t = b.closest('.bz-car').querySelector('[data-car]');
    t.scrollBy({ left: Number(b.dataset.carnav) * t.clientWidth, behavior: 'smooth' });
  }));

  // Double-tap a photo to like it.
  $$('[data-dbl]', host).forEach((w) => {
    let last = 0;
    w.addEventListener('click', async () => {
      const now = Date.now();
      if (now - last < 320) {
        const card = w.closest('[data-post]');
        const row = items.find((x) => String(x.id) === card?.dataset.post);
        const t = row ? target(row) : null;
        w.classList.remove('boom'); void w.offsetWidth; w.classList.add('boom');
        if (t && !t.myReaction) await react(host, items, t.id, '❤️');
      }
      last = now;
    });
  });
  $$('[data-seemore]', host).forEach((b) => (b.onclick = () => {
    const t = b.previousElementSibling; if (!t) return;
    t.classList.toggle('open'); b.textContent = t.classList.contains('open') ? 'See less' : 'See more';
  }));

  $$('[data-repost]', host).forEach((b) => (b.onclick = () => {
    const id = Number(b.dataset.repost);
    const t = findData(items, id);
    openRepost(t || { id }, (yes) => {
      if (t) { t.repostedByMe = yes; t.reposts = Math.max(0, (t.reposts || 0) + (yes ? 1 : -1)); }
      $$(`[data-repost="${id}"]`, host).forEach((x) => { x.classList.toggle('liked', yes); x.title = yes ? 'Reposted' : 'Repost'; });
      $$(`[data-rsum="${id}"]`, host).forEach((n) => { if (t) { n.innerHTML = summaryHtml(t); bindSummary(n); } });
      onChanged?.();
    });
  }));
  $$('[data-share]', host).forEach((b) => (b.onclick = () => openSharePost(Number(b.dataset.share))));
  // Tap = save to "Saved" (or remove). Hold = pick a collection.
  $$('[data-save]', host).forEach((b) => {
    const id = Number(b.dataset.save);
    let timer = null, held = false;
    const paint = (t) => { b.classList.toggle('liked', !!t.savedByMe); b.setAttribute('aria-pressed', String(!!t.savedByMe)); b.innerHTML = saveInner(t); };
    b.addEventListener('pointerdown', () => { held = false; timer = setTimeout(async () => { held = true; const r = await pickCollection(id); if (r) { const t = findData(items, id); if (t) { t.savedByMe = r.saved; paint(t); } } }, 480); });
    for (const ev of ['pointerup', 'pointerleave']) b.addEventListener(ev, () => clearTimeout(timer));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.onclick = async () => {
      if (held) { held = false; return; }
      const t = findData(items, id);
      if (!t) return;
      try {
        const r = await toggleSave(id, !!t.savedByMe);
        t.savedByMe = r.saved; t.saves = Math.max(0, (t.saves || 0) + (r.saved ? 1 : -1));
        paint(t);
        toast(r.saved ? 'Saved 🔖' : 'Removed from saved', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    };
  });
  $$('[data-nope]', host).forEach((n) => (n.onclick = async () => {
    const id = Number(n.dataset.nope);
    if (!confirm('Not interested? This post leaves your feed and you will see fewer like it.')) return;
    n.disabled = true;
    try {
      await api.post(`/buzz/${id}/not-interested`, {});
      document.dispatchEvent(new CustomEvent('mik:buzz:hidden', { detail: id }));
      host.querySelector(`[data-post="${id}"]`)?.remove();
      onDeleted?.(id);
    } catch (e) { n.disabled = false; n.title = e.message; }
  }));
  $$('[data-report]', host).forEach((b) => (b.onclick = () => openReport('post', Number(b.dataset.report))));
  $$('[data-tip]', host).forEach((b) => (b.onclick = () => openTip(findData(items, Number(b.dataset.tip)) || { id: Number(b.dataset.tip) }, (tips) => {
    const t = findData(items, Number(b.dataset.tip));
    if (t) t.tips = tips;
    $$(`[data-rsum="${b.dataset.tip}"]`, host).forEach((n) => { if (t) { n.innerHTML = summaryHtml(t); bindSummary(n); } });
  })));
  $$('[data-more]', host).forEach((b) => (b.onclick = () => {
    const it = items.find((x) => String(x.id) === b.dataset.more);
    if (it) openMore(host, items, it, (deleted) => (deleted ? onDeleted?.(deleted) : onChanged?.()));
  }));
}

// Live counts from other people's reactions / tips.
document.addEventListener('mik:buzz:react', (e) => {
  const d = e.detail || {};
  document.querySelectorAll(`[data-lcnt="${d.id}"]`).forEach((n) => (n.textContent = String(d.likes)));
});

/** Fill a profile's [data-posts] box with that person's posts, laid out like the feed. */
export async function loadProfilePosts(scope, userId, own = false) {
  const box = scope.querySelector('[data-posts]');
  if (!box) return;
  loadSocialStrip(scope, userId, own);
  try {
    const items = (await api.get(`/buzz/user/${userId}?limit=60&layout=grid`)).items || [];
    const cnt = scope.querySelector('[data-pcount]');
    if (cnt) cnt.textContent = items.length ? String(items.length) : '';
    box.innerHTML = '';
    if (!items.length) box.innerHTML = `<p class="pf-empty">${own ? 'You haven’t posted yet. Share something from Home!' : 'No posts to show yet.'}</p>`;
    else renderGrid(box, items);
  } catch (e) { box.innerHTML = `<p class="pf-empty">${esc(e.message)}</p>`; }
}
