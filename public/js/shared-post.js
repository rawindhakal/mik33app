// Sharing a Buzz post into a chat. The message holds a token, `[post:ID]`, which every chat draws as
// a small card (author, text, first photo). Tap the card to read the whole post.
import { api } from './api.js';
import { State, openRoomTab } from './app.js';
import { Tabs } from './tabs.js';
import { esc, toast, modal, avatarHtml, giftIconHtml } from './ui.js';
import { bottomSheet, sheetDone } from './social-ui.js';

const cache = new Map();
const fetchPost = (id) => {
  if (!cache.has(id)) cache.set(id, api.get(`/buzz/${id}`).then((r) => r.item).catch(() => null));
  return cache.get(id);
};

function paintCard(el, item) {
  if (!item) { el.classList.add('gone'); el.innerHTML = '📰 Post unavailable'; return; }
  const photo = (item.images && item.images[0]) || item.imageUrl || '';
  const body = String(item.text || item.detail || '').trim();
  el.innerHTML = `
    ${photo ? `<img class="sp-img" src="${esc(photo)}" alt="" loading="lazy"/>` : ''}
    <div class="sp-body"><b>📰 @${esc(item.actorName || '')}</b>
      ${body ? `<span>${esc(body.length > 140 ? body.slice(0, 140) + '…' : body)}</span>` : ''}
      <small>Tap to open</small></div>`;
  el.onclick = (e) => {
    e.stopPropagation();
    modal(`@${item.actorName || ''}`, `${photo ? `<img src="${esc(photo)}" style="width:100%;border-radius:14px;margin-bottom:10px" alt=""/>` : ''}
      <p style="white-space:pre-wrap;margin:0 0 14px">${esc(body)}</p>
      <button class="btn-primary" data-close style="width:100%">Close</button>`);
  };
}

/** A gift someone sent or received, drawn on posts and inside chats. */
export const giftChipHtml = (g) => (g ? `<div class="gf-chip">${giftIconHtml(g.icon, 46)}<div><b>${esc(g.name)}</b><small>@${esc(g.from)} → @${esc(g.to)}</small></div></div>` : '');

function hydrate(root) {
  root.querySelectorAll?.('.sp-card[data-gift]:not([data-done])').forEach((el) => {
    el.dataset.done = '1';
    api.get(`/store/gifts/${el.dataset.gift}`).then(({ gift }) => { el.innerHTML = giftChipHtml(gift); })
      .catch(() => { el.classList.add('gone'); el.innerHTML = '🎁 Gift unavailable'; });
  });
  root.querySelectorAll?.('.sp-card[data-post]:not([data-done])').forEach((el) => {
    el.dataset.done = '1';
    fetchPost(Number(el.dataset.post)).then((item) => paintCard(el, item));
  });
  root.querySelectorAll?.('.sp-card[data-event]:not([data-done])').forEach((el) => {
    el.dataset.done = '1';
    api.get(`/events/${el.dataset.event}`).then(async ({ event: e }) => {
      const { eventWhen, eventMoney } = await import('./event-card.js');
      // One line: chat bubbles keep line breaks, which would show as gaps inside the card.
      el.innerHTML = `${e.coverUrl ? `<img class="sp-img" src="${esc(e.coverUrl)}" alt="" loading="lazy"/>` : ''}<div class="sp-body"><b>🎟️ ${esc(e.title)}</b><span>${esc(eventWhen(e.startsAt))} · ${esc(e.venue)}</span><small>${e.status === 'cancelled' ? 'Cancelled' : e.ended ? 'Finished' : `${esc(eventMoney(e.price))} · Tap for tickets`}</small></div>`;
      el.dataset.evopen = e.id;
    }).catch(() => { el.classList.add('gone'); el.innerHTML = '🎟️ Event unavailable'; });
  });
}
new MutationObserver((muts) => {
  for (const m of muts) m.addedNodes.forEach((n) => { if (n.nodeType === 1) hydrate(n.matches?.('.sp-card') ? n.parentNode : n); });
}).observe(document.documentElement, { childList: true, subtree: true });

/** Share sheet: pick people and chats, add a note, send once. Or copy the link / use the phone's share. */
export async function openSharePost(postId) {
  const item = await fetchPost(postId);
  const photo = (item?.images && item.images[0]) || item?.imageUrl || '';
  const body = String(item?.text || item?.detail || '').trim();
  return shareSheet({
    heading: 'Share post', token: `[post:${postId}]`, url: `${location.origin}/p/${postId}`, sent: 'Post sent',
    preview: item ? { photo, icon: '📝', title: `@${item.actorName || ''}`, text: body.slice(0, 90) || 'Photo post' } : null,
    logged: () => api.post(`/buzz/${postId}/share`, {}).catch(() => {}),
  });
}

/** An event goes to chats as a card, or onto your profile as a post that tags it. */
export function openShareEvent(event) {
  return shareSheet({
    heading: 'Share event', token: `[event:${event.id}]`, url: `${location.origin}/e/${event.id}`, sent: 'Event shared',
    preview: { photo: event.coverUrl, icon: '🎟️', title: event.title, text: [event.venue, event.city].filter(Boolean).join(', ') },
    onProfile: async () => (await import('./composer.js')).openComposer({ event, onPosted: () => toast('Posted on your profile', 'ok') }),
  });
}

/** A gift goes to chats as a card, or onto your profile as a post. */
export function openShareGift(g) {
  return shareSheet({
    heading: 'Share gift', token: `[gift:${g.id}]`, url: location.origin, sent: 'Gift shared',
    preview: { photo: '', icon: giftIconHtml(g.icon, 30), title: g.name, text: `@${g.from} → @${g.to}` },
    onProfile: async () => (await import('./composer.js')).openComposer({ gift: g, onPosted: () => toast('Posted on your profile', 'ok') }),
  });
}

/** Your latest gifts, each one shareable. */
export async function openMyGifts() {
  let list = [];
  try { list = (await api.get('/store/gifts/mine')).gifts; } catch (e) { return toast(e.message, 'err'); }
  bottomSheet(`<h3 class="xs-title">My gifts</h3><div class="gf-list">${list.map((g, i) => `<div class="gf-row">${giftIconHtml(g.icon, 36)}<div><b>${esc(g.name)}</b><small>${g.toId === State.me.id ? `from @${esc(g.from)}` : `to @${esc(g.to)}`}</small></div><button type="button" data-i="${i}">Share</button></div>`).join('') || '<p class="muted">No gifts yet.</p>'}</div>`, (bg, close) => {
    bg.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { close(); openShareGift(list[Number(b.dataset.i)]); }));
  });
}

async function shareSheet({ heading, token, url, sent: sentText, preview, logged = () => {}, onProfile }) {
  const open = Tabs.openRooms();
  let friends = [];
  try { friends = (await api.get('/friends')).friends || []; } catch { /* none */ }
  const openPeers = new Set(open.map((t) => t.room?.peerId).filter(Boolean));
  const people = [
    ...friends.filter((f) => !openPeers.has(f.id)).map((f) => ({ key: `f${f.id}`, friend: f.id, name: f.displayName || f.username, icon: avatarHtml(f.avatar, f.username, 'md', f.activeFrame) })),
    ...open.map((t) => ({ key: `r${t.roomId}`, room: t.roomId, name: t.title, icon: `<span class="sh-room">${t.room?.isDm ? '✉️' : esc(t.icon || '💬')}</span>` })),
  ];
  bottomSheet(`
    <h3 class="xs-title">${esc(heading)}</h3>
    ${preview ? `<div class="sh-preview">${preview.photo ? `<img src="${esc(preview.photo)}" alt=""/>` : `<span>${preview.icon}</span>`}<div><b>${esc(preview.title)}</b><small>${esc(preview.text)}</small></div></div>` : ''}
    <div class="sh-people">${people.map((p) => `<button type="button" data-k="${p.key}" aria-pressed="false">${p.icon}<span>${esc(p.name)}</span></button>`).join('') || '<p class="muted sh-empty">Follow people who follow you back to send posts to them.</p>'}</div>
    <div class="sh-tools">
      ${onProfile ? '<button type="button" data-profile><i>👤</i><span>My profile</span></button>' : ''}
      <button type="button" data-copy><i>🔗</i><span>Copy link</span></button>
      ${navigator.share ? '<button type="button" data-native><i>📤</i><span>More apps</span></button>' : ''}
    </div>
    <div class="sh-send" hidden><input class="xs-input" data-note maxlength="200" placeholder="Add a message (optional)"/><button type="button" class="xs-cta" data-send>Send</button></div>
    <p class="xs-err" data-err></p>`, (bg, close) => {
    const picked = new Set();
    const send = bg.querySelector('[data-send]');
    bg.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.k;
      if (picked.has(k)) picked.delete(k); else picked.add(k);
      b.setAttribute('aria-pressed', String(picked.has(k)));
      bg.querySelector('.sh-send').hidden = !picked.size;
      send.textContent = picked.size > 1 ? `Send to ${picked.size}` : 'Send';
    }));
    const profile = bg.querySelector('[data-profile]');
    if (profile) profile.onclick = () => { close(); onProfile(); };
    bg.querySelector('[data-copy]').onclick = async () => {
      try { await navigator.clipboard.writeText(url); toast('Link copied', 'ok'); logged(); close(); }
      catch { bg.querySelector('[data-err]').textContent = url; }
    };
    const native = bg.querySelector('[data-native]');
    if (native) native.onclick = async () => { try { await navigator.share({ url, title: 'mivoo' }); logged(); close(); } catch { /* cancelled */ } };
    const emit = (roomId, content) => new Promise((ok, no) => State.socket.emit('message:send', { roomId, content }, (ack) => (ack?.error ? no(new Error(ack.error)) : ok())));
    send.onclick = async () => {
      send.disabled = true;
      const note = bg.querySelector('[data-note]').value.trim();
      const content = note ? `${note} ${token}` : token;
      let sent = 0, failed = '';
      for (const p of people.filter((x) => picked.has(x.key))) {
        try {
          if (p.room) await emit(p.room, content);
          else {
            const { room } = await api.post('/rooms/dm', { userId: p.friend });
            await new Promise((ok, no) => openRoomTab(room, { activate: false, opened: () => emit(room.id, content).then(ok, no) }));
          }
          sent += 1;
        } catch (e) { failed = e.message; }
      }
      if (sent) { logged(); sheetDone(bg, close, '📤', sent > 1 ? `Sent to ${sent} chats` : sentText, failed); }
      else { bg.querySelector('[data-err]').textContent = failed || 'Could not send'; send.disabled = false; }
    };
  });
}
