// Sharing a Buzz post into a chat. The message holds a token, `[post:ID]`, which every chat draws as
// a small card (author, text, first photo). Tap the card to read the whole post.
import { api } from './api.js';
import { State, openRoomTab } from './app.js';
import { Tabs } from './tabs.js';
import { esc, toast, modal } from './ui.js';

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

/** Share dialog: your open chatrooms and DMs, plus friends you can message. */
export async function openSharePost(postId) {
  const open = Tabs.openRooms();
  let friends = [];
  try { friends = (await api.get('/friends')).friends || []; } catch { /* none */ }
  const openPeers = new Set(open.map((t) => t.room?.peerId).filter(Boolean));
  const friendRows = friends.filter((f) => !openPeers.has(f.id));
  const row = (attrs, icon, name, sub) => `<button class="sp-row" ${attrs}><span class="sp-ic">${icon}</span><span class="sp-nm"><b>${esc(name)}</b><small>${esc(sub)}</small></span><span>➤</span></button>`;
  const body = `
    <input class="input" id="sp-note" maxlength="200" placeholder="Add a message (optional)" style="width:100%;margin-bottom:10px"/>
    <div class="sp-list">
      ${open.length ? '<div class="sp-sec">YOUR OPEN CHATS</div>' : ''}
      ${open.map((t) => row(`data-room="${t.roomId}"`, t.room?.isDm ? '✉️' : (t.icon || '💬'), t.title, t.room?.isDm ? 'Direct message' : 'Chatroom')).join('')}
      ${friendRows.length ? '<div class="sp-sec">FRIENDS</div>' : ''}
      ${friendRows.map((f) => row(`data-friend="${f.id}"`, '👤', f.displayName || f.username, 'Send as direct message')).join('')}
      ${!open.length && !friendRows.length ? '<p class="muted">Open a chat or add a friend first.</p>' : ''}
    </div>
    <button class="btn-ghost" data-close style="width:100%;margin-top:10px">Cancel</button>`;
  modal('Share post', body, (bg, close) => {
    const content = () => {
      const n = (bg.querySelector('#sp-note')?.value || '').trim();
      return n ? `${n} [post:${postId}]` : `[post:${postId}]`;
    };
    bg.querySelectorAll('[data-room]').forEach((b) => (b.onclick = () => {
      State.socket.emit('message:send', { roomId: Number(b.dataset.room), content: content() }, (ack) => {
        if (ack?.error) return toast(ack.error, 'err');
        toast('Post shared', 'ok');
        close();
      });
    }));
    bg.querySelectorAll('[data-friend]').forEach((b) => (b.onclick = async () => {
      try {
        const text = content();
        const { room } = await api.post('/rooms/dm', { userId: Number(b.dataset.friend) });
        close();
        openRoomTab(room, {
          activate: false,
          opened: () => State.socket.emit('message:send', { roomId: room.id, content: text }, (ack) => (ack?.error ? toast(ack.error, 'err') : toast('Post shared', 'ok'))),
        });
      } catch (e) { toast(e.message, 'err'); }
    }));
  });
}
