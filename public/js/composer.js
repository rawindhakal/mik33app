// The "+" composer: photos or a quote card, audience, check-in, #tag suggestions and local drafts.
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, esc, timeAgo } from './ui.js';
import { pickPhotoLocal, uploadPhoto, progressRing } from './photo.js';
import { pickPlace, getPosition, locationAlreadyAllowed, placeApi } from './places-ui.js';
import { overlay } from './discover-ui.js';
import { CARD_STYLES } from './card-style.js';
import { pickEvent, eventWhen } from './event-card.js';

const CARD_MAX = 200; // longer text posts read better as ordinary text
const draftKey = () => `mig33_drafts_${State.me?.id || 0}`;
export const listDrafts = () => { try { const d = JSON.parse(localStorage.getItem(draftKey()) || '[]'); return Array.isArray(d) ? d : []; } catch { return []; } };
const storeDrafts = (list) => { try { localStorage.setItem(draftKey(), JSON.stringify(list.slice(0, 20))); } catch {} };
export const deleteDraft = (id) => storeDrafts(listDrafts().filter((d) => d.id !== id));

/** Opens the composer. `onPosted` runs after a successful post. Closing with something written keeps it as a draft. */
export function openComposer({ text = '', draft = null, event = null, gift = null, onPosted } = {}) {
  const { bg, close } = overlay(`
    <div class="dc-bar"><button class="dc-back" data-x aria-label="Close">✕</button><b>New post</b>
      <button type="button" class="cp-drafts" data-drafts></button><button type="button" class="cp-post" data-post disabled>Post</button></div>
    <div class="dc-scroll cp-body">
      <p class="cp-msg hidden" data-msg role="alert"></p>
      <input class="cp-title" data-title maxlength="40" placeholder="Title (optional)" aria-label="Title"/>
      <textarea class="cp-text" data-text rows="4" maxlength="20000" placeholder="What's on your mind?" aria-label="Post text"></textarea>
      <div class="dc-tagsug hidden" data-sug></div>
      <div class="bz-draft hidden" data-photos></div>
      <div class="cp-cardwrap hidden" data-cardwrap>
        <div class="dc-textcover cp-card" data-card><p></p></div>
        <div class="cp-styles" role="radiogroup" aria-label="Card style">${CARD_STYLES.map((s) => `<button type="button" role="radio" class="tc-${s}" data-style="${s}" title="${s}" aria-label="${s} card"></button>`).join('')}</div>
      </div>
      <div data-place></div>
      <div data-event></div>
      ${gift ? `<span class="pl-chip">🎁 ${esc(gift.name)} · @${esc(gift.from)} → @${esc(gift.to)}</span>` : ''}
      <div class="cp-tools">
        <button type="button" class="nx-comp-tool" data-photo><i>🖼️</i><span>Photo</span></button>
        <label class="nx-comp-tool nx-aud-wrap" title="Who can see this"><select class="nx-aud" data-aud aria-label="Who can see this">
          <option value="public">🌍 Public</option><option value="followers">👥 Followers</option><option value="friends">🤝 Friends</option><option value="private">🔒 Only me</option></select></label>
        <button type="button" class="nx-comp-tool" data-checkin><i>📍</i><span>Check in</span></button>
        <button type="button" class="nx-comp-tool" data-tagevent><i>🎟️</i><span>Event</span></button>
      </div>
    </div>`, 'cp-overlay');

  const area = $('[data-text]', bg), title = $('[data-title]', bg), aud = $('[data-aud]', bg), msg = $('[data-msg]', bg);
  const id = draft?.id || Date.now();
  let place = draft?.place || null;
  let style = draft?.style || CARD_STYLES[Math.floor(Math.random() * 6)];
  let cover = draft?.cover || 0;
  let tagged = event ? { id: event.id, title: event.title, startsAt: event.startsAt } : draft?.event || null;
  let photos = (draft?.photos || []).map((p) => ({ local: p.url, url: p.url, w: p.w, h: p.h }));
  let posted = false, sending = false;

  area.value = draft?.text ?? text;
  title.value = draft?.title || '';
  aud.value = draft?.audience || 'public';

  const say = (t) => { msg.textContent = t || ''; msg.classList.toggle('hidden', !t); };
  const hasContent = () => !!(area.value.trim() || title.value.trim() || photos.length || tagged || gift);
  const sync = () => {
    const t = area.value.trim();
    $('[data-post]', bg).disabled = sending || !(t.length >= 2 || photos.length || tagged || gift || title.value.trim().length >= 2);
    const card = !photos.length && t.length >= 2 && t.length <= CARD_MAX;
    $('[data-cardwrap]', bg).classList.toggle('hidden', !card);
    if (card) {
      $('[data-card]', bg).className = `dc-textcover cp-card tc-${style}`;
      $('[data-card] p', bg).textContent = title.value.trim() || t;
      $$('[data-style]', bg).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.style === style)));
    }
    const n = listDrafts().filter((d) => d.id !== id).length;
    $('[data-drafts]', bg).textContent = n ? `Drafts ${n}` : '';
  };

  const paintPlace = () => {
    const box = $('[data-place]', bg);
    box.innerHTML = place ? `<span class="pl-chip">📍 ${place.icon ? `${esc(place.icon)} ` : ''}${esc(place.name || place.text)}<button type="button" aria-label="Remove place">✕</button></span>` : '';
    const x = box.querySelector('button');
    if (x) x.onclick = () => { place = null; paintPlace(); };
  };

  const paintEvent = () => {
    const box = $('[data-event]', bg);
    box.innerHTML = tagged ? `<span class="pl-chip">🎟️ ${esc(tagged.title)} · ${esc(eventWhen(tagged.startsAt))}<button type="button" aria-label="Remove event">✕</button></span>` : '';
    const x = box.querySelector('button');
    if (x) x.onclick = () => { tagged = null; paintEvent(); };
    sync();
  };
  $('[data-tagevent]', bg).onclick = async () => {
    const e = await pickEvent();
    if (e) { tagged = { id: e.id, title: e.title, startsAt: e.startsAt }; paintEvent(); }
  };

  const startUpload = (d) => {
    d.error = false; d.pct = 0; d.ring?.reset();
    uploadPhoto(d.local, (p) => { d.pct = p; d.ring?.set(p); })
      .then((url) => { d.url = url; d.ring?.done(); })
      .catch((e) => { d.error = true; d.ring?.fail(() => startUpload(d)); say(e.message || 'Upload failed'); });
  };
  const paintPhotos = () => {
    const box = $('[data-photos]', bg);
    box.classList.toggle('hidden', !photos.length);
    box.innerHTML = photos.map((d, i) => `<span class="bz-draft-it ${i === cover && photos.length > 1 ? 'is-cover' : ''}" data-di="${i}"><img src="${esc(d.local)}" alt="Photo ${i + 1}"/><button type="button" data-rm="${i}" aria-label="Remove photo">✕</button>${photos.length > 1 ? `<button type="button" class="bz-dcv" data-cv="${i}" title="Use as cover" aria-label="Use as cover">${i === cover ? '★' : '☆'}</button>${i > 0 ? `<button type="button" class="bz-dmv" data-mv="${i}" title="Move left" aria-label="Move left">◀</button>` : ''}` : ''}</span>`).join('');
    $$('[data-cv]', box).forEach((b) => (b.onclick = () => { cover = Number(b.dataset.cv); paintPhotos(); }));
    $$('[data-mv]', box).forEach((b) => (b.onclick = () => {
      const i = Number(b.dataset.mv);
      [photos[i - 1], photos[i]] = [photos[i], photos[i - 1]];
      if (cover === i) cover = i - 1; else if (cover === i - 1) cover = i;
      paintPhotos();
    }));
    $$('[data-rm]', box).forEach((b) => (b.onclick = () => {
      const i = Number(b.dataset.rm);
      photos.splice(i, 1);
      if (i < cover) cover -= 1;
      cover = Math.max(0, Math.min(cover, photos.length - 1));
      paintPhotos();
    }));
    // Photos still going up (or failed) get their progress ring back after a repaint.
    $$('[data-di]', box).forEach((w) => {
      const d = photos[Number(w.dataset.di)];
      if (d.url) { d.ring = null; return; }
      d.ring = progressRing(w);
      if (d.error) d.ring.fail(() => startUpload(d)); else d.ring.set(d.pct || 0);
    });
    $('[data-photo] span', bg).textContent = photos.length ? `Photo ${photos.length}/10` : 'Photo';
    sync();
  };

  const saveDraft = () => {
    if (posted) return;
    const rest = listDrafts().filter((d) => d.id !== id);
    if (!hasContent()) return storeDrafts(rest);
    storeDrafts([{ id, at: new Date().toISOString(), text: area.value, title: title.value, audience: aud.value, style, cover, place, event: tagged,
      photos: photos.filter((p) => p.url).map((p) => ({ url: p.url, w: p.w, h: p.h })) }, ...rest]);
  };
  const leave = () => { saveDraft(); close(); };
  $('[data-x]', bg).onclick = leave;
  // Escape closes the overlay itself; keep the draft on that path too.
  new MutationObserver((_, obs) => { if (!bg.isConnected) { saveDraft(); obs.disconnect(); } }).observe(document.body, { childList: true });

  $('[data-drafts]', bg).onclick = () => { leave(); openDrafts({ onPosted }); };
  $$('[data-style]', bg).forEach((b) => (b.onclick = () => { style = b.dataset.style; sync(); }));
  $('[data-photo]', bg).onclick = async () => {
    if (photos.length >= 10) return say('You can add up to 10 photos');
    const local = await pickPhotoLocal();
    if (!local) return;
    const d = { local, url: '', pct: 0, error: false, ring: null, w: 0, h: 0 };
    const im = new Image(); im.onload = () => { d.w = im.naturalWidth; d.h = im.naturalHeight; }; im.src = local;
    photos.push(d);
    paintPhotos();
    startUpload(d);
  };
  $('[data-checkin]', bg).onclick = async () => {
    const r = await pickPlace({});
    if (!r) return;
    place = r.id ? { id: r.id, name: r.name, icon: r.category.icon } : r.text ? { text: r.text } : null;
    paintPlace();
  };

  // "#" suggestions while typing.
  const sug = $('[data-sug]', bg);
  let tm = null;
  const hideSug = () => { sug.classList.add('hidden'); sug.innerHTML = ''; };
  area.addEventListener('input', () => {
    say(''); sync();
    clearTimeout(tm);
    const m = area.value.slice(0, area.selectionStart).match(/(^|\s)#([\p{L}\p{M}\p{N}_]{1,30})$/u);
    if (!m) return hideSug();
    tm = setTimeout(async () => {
      try {
        const d = await api.get(`/discover/suggest?q=${encodeURIComponent(m[2])}`);
        if (!d.tags.length) return hideSug();
        sug.classList.remove('hidden');
        sug.innerHTML = d.tags.map((t) => `<button type="button" data-ins="${esc(t.display)}">#${esc(t.display)} <small>${t.posts}</small></button>`).join('');
        $$('[data-ins]', sug).forEach((b) => (b.onmousedown = (e) => {
          e.preventDefault();
          const pos = area.selectionStart, before = area.value.slice(0, pos).replace(/#[\p{L}\p{M}\p{N}_]*$/u, `#${b.dataset.ins} `);
          area.value = before + area.value.slice(pos); area.selectionStart = area.selectionEnd = before.length;
          hideSug(); area.focus(); sync();
        }));
      } catch { hideSug(); }
    }, 250);
  });
  area.addEventListener('blur', () => setTimeout(hideSug, 150));
  title.addEventListener('input', sync);

  const submit = async () => {
    const t = area.value.trim();
    if (photos.some((d) => d.error)) return say('A photo failed to upload — tap it to retry or remove it');
    if (photos.some((d) => !d.url)) return say('Wait for the photo to finish uploading…');
    sending = true; say(''); sync();
    try {
      await api.post('/buzz', {
        text: t, images: photos.map((d) => d.url), audience: aud.value, title: title.value.trim(),
        ...(place?.id ? { placeId: place.id } : place?.text ? { place: place.text } : {}),
        ...(tagged ? { eventId: tagged.id } : {}),
        ...(gift ? { giftId: gift.id } : {}),
        coverIndex: cover, imagesMeta: photos.map((d) => ({ w: d.w || 0, h: d.h || 0 })),
        ...(!photos.length && t.length <= CARD_MAX ? { cardStyle: style } : {}),
      });
      posted = true;
      deleteDraft(id);
      close();
      onPosted?.();
    } catch (e) { say(e.message); sending = false; sync(); }
  };
  $('[data-post]', bg).onclick = submit;
  area.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !$('[data-post]', bg).disabled) { e.preventDefault(); submit(); } });

  paintPlace();
  paintPhotos();
  paintEvent();
  area.focus();
  // If location is already allowed, offer the nearest business. Nothing is attached until it is tapped.
  (async () => {
    if (place || !(await locationAlreadyAllowed())) return;
    const pos = await getPosition({ quiet: true });
    if (!pos || place) return;
    try {
      const p = (await placeApi.nearby(pos, 150)).items[0];
      if (!p || place) return;
      const box = $('[data-place]', bg);
      box.innerHTML = `<button type="button" class="pl-suggest">📍 Check in at ${esc(p.category.icon)} ${esc(p.name)}?</button>`;
      box.firstElementChild.onclick = () => { place = { id: p.id, name: p.name, icon: p.category.icon }; paintPlace(); };
    } catch {}
  })();
}

/** Unfinished posts kept on this device. */
export function openDrafts({ onPosted } = {}) {
  const { bg, close } = overlay(`
    <div class="dc-bar"><button class="dc-back" data-back aria-label="Back">←</button><b>Drafts</b><span></span></div>
    <div class="dc-scroll" data-body></div>`, 'cp-overlay');
  const body = $('[data-body]', bg);
  const paint = () => {
    const list = listDrafts();
    body.innerHTML = list.length ? list.map((d) => `<div class="cp-draft">
      <button type="button" class="cp-draft-main" data-open="${d.id}">${d.photos?.[0] ? `<img src="${esc(d.photos[0].url)}" alt=""/>` : '<i>📝</i>'}<span><b>${esc(d.title || d.text || 'Photo draft')}</b><small>${esc(timeAgo(d.at))}</small></span></button>
      <button type="button" class="cp-draft-del" data-del="${d.id}" aria-label="Delete draft">✕</button></div>`).join('')
      : '<div class="dc-empty">No drafts.<br><small>Close a half-written post and it waits here.</small></div>';
    $$('[data-open]', body).forEach((b) => (b.onclick = () => { const d = listDrafts().find((x) => x.id === Number(b.dataset.open)); close(); if (d) openComposer({ draft: d, onPosted }); }));
    $$('[data-del]', body).forEach((b) => (b.onclick = () => { if (confirm('Delete this draft?')) { deleteDraft(Number(b.dataset.del)); paint(); } }));
  };
  paint();
}
