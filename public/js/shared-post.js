// Sharing a Buzz post into a chat. The message holds a token, `[post:ID]`, which every chat draws as
// a small card (author, text, first photo). Tap the card to read the whole post.
import { api } from './api.js';
import { State, openRoomTab } from './app.js';
import { Tabs } from './tabs.js';
import { esc, toast, modal, avatarHtml } from './ui.js';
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

function hydrate(root) {
  root.querySelectorAll?.('.sp-card[data-post]:not([data-done])').forEach((el) => {
    el.dataset.done = '1';
    fetchPost(Number(el.dataset.post)).then((item) => paintCard(el, item));
  });
}
new MutationObserver((muts) => {
  for (const m of muts) m.addedNodes.forEach((n) => { if (n.nodeType === 1) hydrate(n.matches?.('.sp-card') ? n.parentNode : n); });
}).observe(document.documentElement, { childList: true, subtree: true });

/** Share sheet: pick people and chats, add a note, send once. Or copy the link / use the phone's share. */
export async function openSharePost(postId) {
  const open = Tabs.openRooms();
  let friends = [];
  try { friends = (await api.get('/friends')).friends || []; } catch { /* none */ }
  const item = await fetchPost(postId);
  const openPeers = new Set(open.map((t) => t.room?.peerId).filter(Boolean));
  const people = [
    ...friends.filter((f) => !openPeers.has(f.id)).map((f) => ({ key: `f${f.id}`, friend: f.id, name: f.displayName || f.username, icon: avatarHtml(f.avatar, f.username, 'md', f.activeFrame) })),
    ...open.map((t) => ({ key: `r${t.roomId}`, room: t.roomId, name: t.title, icon: `<span class="sh-room">${t.room?.isDm ? '✉️' : esc(t.icon || '💬')}</span>` })),
  ];
  const photo = (item?.images && item.images[0]) || item?.imageUrl || '';
  const body = String(item?.text || item?.detail || '').trim();
  const url = `${location.origin}/p/${postId}`;
  const logged = () => api.post(`/buzz/${postId}/share`, {}).catch(() => {});
  bottomSheet(`
    <h3 class="xs-title">Share post</h3>
    ${item ? `<div class="sh-preview">${photo ? `<img src="${esc(photo)}" alt=""/>` : '<span>📝</span>'}<div><b>@${esc(item.actorName || '')}</b><small>${esc(body.slice(0, 90) || 'Photo post')}</small></div></div>` : ''}
    <div class="sh-people">${people.map((p) => `<button type="button" data-k="${p.key}" aria-pressed="false">${p.icon}<span>${esc(p.name)}</span></button>`).join('') || '<p class="muted sh-empty">Follow people who follow you back to send posts to them.</p>'}</div>
    <div class="sh-tools">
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
    bg.querySelector('[data-copy]').onclick = async () => {
      try { await navigator.clipboard.writeText(url); toast('Link copied', 'ok'); logged(); close(); }
      catch { bg.querySelector('[data-err]').textContent = url; }
    };
    const native = bg.querySelector('[data-native]');
    if (native) native.onclick = async () => { try { await navigator.share({ url, title: 'mig33' }); logged(); close(); } catch { /* cancelled */ } };
    const emit = (roomId, content) => new Promise((ok, no) => State.socket.emit('message:send', { roomId, content }, (ack) => (ack?.error ? no(new Error(ack.error)) : ok())));
    send.onclick = async () => {
      send.disabled = true;
      const note = bg.querySelector('[data-note]').value.trim();
      const content = note ? `${note} [post:${postId}]` : `[post:${postId}]`;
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
      if (sent) { logged(); sheetDone(bg, close, '📤', sent > 1 ? `Sent to ${sent} chats` : 'Post sent', failed); }
      else { bg.querySelector('[data-err]').textContent = failed || 'Could not send'; send.disabled = false; }
    };
  });
}
