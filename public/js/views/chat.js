import { fx, isMyWin } from '../fx.js';
import { openMessageReactors } from '../social-ui.js';
import { stickerText } from '../stickers.js';
import { api } from '../api.js';
import { State } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, el, esc, avatarHtml, giftIconHtml, renderGiftTokensHtml, roleBadge, roleColorClass, toast, clockTime, modal, giftTierClass, nameClass } from '../ui.js';
import { renderEmoticonsHtml, openEmotePicker } from '../emoticons.js';
import { celebrate } from '../celebrate.js';
import { icon } from '../icons.js';
import { createGamePanelController } from '../room-game-ui.js';
import { pickPhotoLocal, uploadPhoto, progressRing, isPhotoUrl } from '../photo.js';
import { dmBanner } from '../banner.js';
import { openRoomMenu, applyChatPrefs } from '../room-menu.js';
import { openHowTo } from '../howto.js';
import { loadChatTheme, playEntryFx, playGiftFx } from '../chat-extras.js';


const REACTIONS = ['👍', '❤️', '😂', '🔥', '🎉', '😮'];

const QUICK_GAMES = [
  { icon: '🃏', name: 'LowCard', cmd: '/lowcard', needsBet: true, desc: 'Lowest card out each round' },
  { icon: '🎲', name: 'Dice', cmd: '/dice', needsBet: true, desc: 'Highest 2d6 roll wins pot' },
  { icon: '👑', name: 'Teen Patti', cmd: '/teenpatti', needsBet: true, desc: '3-card poker showdown' },
  { icon: '🏏', name: 'Cricket', cmd: '/cricket', needsBet: true, desc: '1-Over (6 balls) bat vs bat' },
  { icon: '🎴', name: 'Baccarat', cmd: '/baccarat', needsBet: false, desc: 'Instant solo hands — Player, Banker, Tie & side bets' },
  { icon: '🐤', name: 'Flappy Run', cmd: '/flappy', needsBet: true, desc: 'Starter sets the bet — top score takes the pot' },
];

// roomId -> { room, root, messagesEl, ... }
const views = new Map();

function gaChatMsgsEnabled() {
  try { return localStorage.getItem('mig33_ga_chat_filter_msgs') !== '0' && localStorage.getItem('mig33_ga_chat_msgs') !== '0'; }
  catch { return true; }
}

const FILTER_KEY = 'mig33_game_chat_filter';
let gameChatFilter = (() => {
  try { return localStorage.getItem(FILTER_KEY) === 'results' ? 'results' : 'all'; } catch { return 'all'; }
})();

function isGameActivityFlood(m) {
  if (!m?.isBot) return false;
  if (m.gameTag === 'result' || m.gameTag === 'bet_table') return false;
  if (m.gameTag === 'activity') return true;
  const txt = String(m.content || '');
  // Result & overlapped locked-bets messages ALWAYS stay visible
  if (/Bets locked|wins with|Hand-category result|No one wins|WINS|Showdown|won [\d,]+ credits|eliminated|winner/i.test(txt)) return false;
  // Bet / round-open / join spam gets filtered in Results Only mode
  if (/bet [\d,]+|Bets are OPEN|Arena is now LIVE|joined|drew /i.test(txt)) return true;
  return false;
}

function applyGameFilterAllViews() {
  const showGaBot = gaChatMsgsEnabled();
  for (const v of views.values()) {
    $$('[data-gfilter]', v.root).forEach((b) => b.classList.toggle('active', b.dataset.gfilter === gameChatFilter));
    $$('.msg[data-game-activity="1"]', v.messagesEl).forEach((el) => {
      el.classList.toggle('filtered-out', gameChatFilter === 'results');
    });
    $$('.msg[data-ga-bot-msg="1"]', v.messagesEl).forEach((el) => {
      el.classList.toggle('ga-hidden', !showGaBot);
    });
    if (v.pinnedToBottom) scrollToBottom(v, false);
  }
}

export function setGameChatFilter(mode) {
  gameChatFilter = mode === 'results' ? 'results' : 'all';
  try { localStorage.setItem(FILTER_KEY, gameChatFilter); } catch {}
  applyGameFilterAllViews();
}

function bumpSyncCursors(view, ev) {
  if (!view || !ev) return;
  const seq = Number(ev.syncSeq || ev.message?.syncSeq || ev.system?.syncSeq || 0);
  if (seq > (view.lastSyncSeq || 0)) view.lastSyncSeq = seq;
  const id = Number(ev.id || ev.message?.id || 0);
  if (id > (view.lastMsgId || 0)) view.lastMsgId = id;
}

function applySyncEvent(view, ev, isReplay = false) {
  if (!view || !ev) return;
  bumpSyncCursors(view, ev);
  const seq = Number(ev.syncSeq || ev.message?.syncSeq || ev.system?.syncSeq || 0);
  if (seq && view.seenSeqs.has(seq)) return;
  if (seq) view.seenSeqs.add(seq);
  const kind = ev.kind || (ev.content !== undefined || ev.message ? 'message' : ev.system ? 'system' : '');
  if (kind === 'message') {
    const msg = ev.message || ev;
    if (msg && (msg.id != null || msg.content !== undefined)) appendMessage(view, msg, isReplay);
  } else if (kind === 'system') {
    const sys = ev.system || ev;
    if (sys?.text) sysLine(view, sys.text, !!sys.private);
  } else if (kind === 'joined' || kind === 'left') {
    const txt = ev.text || ev.system?.text || '';
    if (txt) sysLine(view, txt, false);
  }
}

function applySyncPayload(roomId, payload = {}) {
  const v = views.get(Number(roomId));
  if (!v) return;
  // Dropped from the room while away and let back in: this is a new visit, so the old messages go.
  if (payload.reset) {
    [...v.messagesEl.children].forEach((n) => { if (!n.classList.contains('mx-room-welcome')) n.remove(); });
    v.seenSeqs.clear();
    v.lastMsgId = 0;
    v.lastSyncSeq = 0;
    v.unreadBelow = 0;
  }
  if (payload.notPresent) return; // not inside this room any more: nothing is delivered
  if (payload.game) v.gamePanel?.setGame(payload.game);
  if (Array.isArray(payload.events) && payload.events.length) {
    payload.events.forEach((ev) => applySyncEvent(v, ev, false));
  } else if (Array.isArray(payload.history) && payload.history.length) {
    payload.history.forEach((m) => applySyncEvent(v, m, false));
  }
  if (Array.isArray(payload.participants)) {
    paintParticipants(v, payload.participants, payload.capacity || null, payload.count ?? payload.participants.length);
  }
  const latest = Number(payload.latestSyncSeq || 0);
  if (latest > (v.lastSyncSeq || 0)) v.lastSyncSeq = latest;
}

// Removed for being quiet too long: the tab stays, covered, until the person rejoins.
const idleRooms = new Map(); // roomId -> minutes

export function roomWentIdle(roomId, minutes = 45) {
  idleRooms.set(roomId, minutes);
  const v = views.get(roomId);
  if (v) coverIdle(v, roomId);
}

function coverIdle(view, roomId) {
  if (view.root.querySelector('.mx-idle')) return;
  view.messagesEl.innerHTML = '';
  document.activeElement?.blur();
  const cover = document.createElement('div');
  cover.className = 'mx-idle';
  cover.innerHTML = `<div class="mx-idle-card">
    <div class="mx-idle-ic">💤</div>
    <b>Disconnected for inactivity</b>
    <p>You were quiet for ${idleRooms.get(roomId) || 45} minutes. Rejoin to see new messages.</p>
    <button data-rejoin>Rejoin room</button>
    <button class="ghost" data-close-room>Close</button>
  </div>`;
  (view.root.querySelector('.mx-room') || view.root).appendChild(cover);
  const tabId = 'room:' + roomId;
  cover.querySelector('[data-close-room]').onclick = () => Tabs.close(tabId);
  cover.querySelector('[data-rejoin]').onclick = () => {
    const room = view.room;
    Tabs.close(tabId); // a clean tab: old messages go, and the join is announced again
    openRoomTab({ id: room.id, slug: room.slug, name: room.name, icon: room.icon });
  };
}

export function rejoinOpenRooms() {
  const roomIds = [...views.keys()];
  if (!roomIds.length || !State.socket?.connected) return;
  const sinceSeqs = {};
  const sinceIds = {};
  for (const rid of roomIds) {
    const v = views.get(rid);
    sinceSeqs[rid] = v?.lastSyncSeq || 0;
    sinceIds[rid] = v?.lastMsgId || 0;
  }
  State.socket.emit('room:rejoin', { roomIds, sinceSeqs, sinceIds }, (ack) => {
    if (!ack?.ok) return;
    for (const rid of roomIds) {
      if (ack.idle?.[rid]) { roomWentIdle(rid); continue; }
      applySyncPayload(rid, {
        game: ack.games?.[rid],
        history: ack.histories?.[rid],
        events: ack.events?.[rid],
        participants: ack.participants?.[rid],
        count: ack.counts?.[rid],
        latestSyncSeq: ack.latestSyncSeqs?.[rid],
        reset: !!ack.resets?.[rid],
      });
    }
  });
}

export function openRoomTab(room, { activate = true, opened } = {}) {
  const tabId = 'room:' + room.id;
  if (activate) {
    document.querySelectorAll('.dc-overlay').forEach((o) => o.remove());
    document.body.classList.remove('dc-lock');
  }
  if (Tabs.has(tabId)) {
    if (activate) Tabs.activate(tabId);
    return;
  }
  const roomIsDm = !!(room.isDm || String(room.slug || '').startsWith('dm-'));
  // Opened by the user: switch to the chat at once (with a loading pane) so they never sit on the
  // room they were in while the join round-trip finishes. Background opens (incoming DMs) stay quiet.
  const optimistic = activate;
  if (optimistic) {
    Tabs.open({
      id: tabId,
      type: 'room',
      title: roomIsDm ? `@${String(room.name || '').replace(/^@/, '')}` : (room.name || 'Chatroom'),
      icon: roomIsDm ? '✉️' : (room.icon || '💬'),
      roomId: room.id,
      room,
      loading: true,
    }, { activate: true });
  }
  State.socket.emit('room:join', { roomId: room.id }, (ack) => {
    if (ack?.error) {
      if (optimistic) Tabs.close(tabId);
      return toast(ack.error, 'err');
    }
    const info = ack.roomInfo || {};
    const isDm = !!(room.isDm || info.isDm || String(room.slug || '').startsWith('dm-'));
    const cleanName = isDm ? String(info.name || room.name || '').replace(/^@/, '') : (room.name || info.name || 'Chatroom');
    const resolvedRoom = {
      ...room,
      isDm,
      name: cleanName,
      icon: isDm ? '✉️' : (room.icon || info.icon || '💬'),
      peerId: isDm ? (info.peerId || room.peerId || null) : room.peerId,
      peerRole: isDm ? (info.peerRole || room.peerRole || 'user') : room.peerRole,
      capacity: ack.capacity,
      initialGame: ack.game || null,
      history: ack.history || [],
      recentEvents: ack.recentEvents || [],
      latestSyncSeq: ack.latestSyncSeq || 0,
      initialParticipants: ack.participants || [],
      initialCount: ack.count,
      roomInfo: ack.roomInfo || null,
    };
    const title = isDm ? `@${cleanName}` : cleanName;
    const existing = Tabs.list.find((t) => t.id === tabId);
    if (existing) {
      // the loading pane the user is already looking at: fill it in
      Object.assign(existing, { title, icon: resolvedRoom.icon, room: resolvedRoom, loading: false, mounted: false });
      if (Tabs.active === tabId) Tabs.activate(tabId, { fromBack: true });
      else { Tabs.renderers.room?.(existing._el, existing); existing.mounted = true; Tabs.renderBar(); }
      opened?.();
      return;
    }
    Tabs.open({
      id: tabId,
      type: 'room',
      title,
      icon: resolvedRoom.icon,
      roomId: room.id,
      room: resolvedRoom,
    }, { activate });
    opened?.();
  });
}

export function teardownRoomView(roomId) {
  const v = views.get(roomId);
  v?.resizeObserver?.disconnect();
  if (v?.typingTimers) v.typingTimers.forEach((t) => clearTimeout(t));
  clearTimeout(v?.typingTimer);
  v?.gamePanel?.destroy();
  State.socket?.emit('room:leave', { roomId });
  views.delete(roomId);
  idleRooms.delete(roomId);
}

function scrollToBottom(view, force = false) {
  const box = view?.messagesEl;
  if (!box) return;
  // Never move the list while someone has a finger on it or has scrolled up to read.
  if (!force && (view.touching || !view.pinnedToBottom)) {
    if (!view.pinnedToBottom) view.scrollBtnEl?.classList.remove('hidden');
    return;
  }
  const snap = () => {
    box.scrollTop = box.scrollHeight;
    view.pinnedToBottom = true;
    view.unreadBelow = 0;
    if (view.scrollBtnEl) {
      view.scrollBtnEl.classList.add('hidden');
      view.scrollBtnEl.classList.remove('has-new');
      view.scrollBtnEl.textContent = '↓ Latest';
    }
  };
  snap();
  requestAnimationFrame(() => { if (view.pinnedToBottom && !view.touching) snap(); });
  setTimeout(() => { if (view.pinnedToBottom && !view.touching) snap(); }, 60);
}

export function mountRoomView(root, room) {
  const info = room.roomInfo || {};
  const dm = !!(room.isDm || info.isDm || String(room.slug || '').startsWith('dm-'));
  const rName = dm ? String(info.name || room.name || '').replace(/^@/, '') : (info.name || room.name);
  const rIcon = dm ? '✉️' : (info.icon || room.icon || '');
  const rDesc = info.description || room.description || '';
  const rOwner = info.ownerName || 'admin';
  const rAnn = info.announcement || room.announcement || '';
  const peerId = info.peerId || room.peerId || null;
  const peerRole = info.peerRole || room.peerRole || 'user';

  const filterToggleHtml = dm ? '' : `
    <div class="mx-filter-seg hidden" data-gfilter-seg title="Filter game bot messages">
      <button class="${gameChatFilter === 'all' ? 'active' : ''}" data-gfilter="all">All</button>
      <button class="${gameChatFilter === 'results' ? 'active' : ''}" data-gfilter="results">Results</button>
    </div>`;

  const welcomeHtml = dm
    ? ''
    : `<div class="mx-room-welcome">
         <div class="sys-line"><b class="mx-sys-room">${esc(rName)}:</b> <b>${esc(rName)} ${esc(rIcon)}</b>${rDesc ? `\n${esc(rDesc)}` : ''}</div>
         <div class="sys-line"><b class="mx-sys-room">${esc(rName)}:</b> This chatroom is managed by <b>${esc(rOwner)}</b></div>
         <div class="sys-line mx-rw-parts" data-welcome-parts>Currently in room: loading…</div>
         ${rAnn ? `<div class="sys-line"><b class="mx-sys-room">${esc(rName)}:</b> 📢  (Announcement): ${esc(rAnn)}</div>` : ''}
       </div>`;

  root.innerHTML = `
    <div class="room-view mx-room ${dm ? 'is-dm' : ''}">
      <div class="mx-stage">
        <div class="room-gamepanel hidden" data-gamebar></div>
        <div class="chat-col">
          <div class="mx-room-head-wrap">
            <div class="mx-room-capsule">
              <span class="mx-online-dot"></span>
              <div class="mx-room-title-wrap">
                <span class="mx-room-name">${dm ? `${roleBadge({ id: peerId, role: peerRole })} <span class="uname clickable ${roleColorClass({ id: peerId, role: peerRole }, State.me.id)}" ${peerId ? `data-viewuser="${peerId}"` : ''}>@${esc(rName)}</span>` : esc(rName)}</span>
                <span class="mx-room-cap" data-cap>${dm ? 'Direct Message' : `1/${room.capacity || 2} online`}</span>
              </div>
              <div class="mx-head-actions">
                ${filterToggleHtml}
                <button class="mx-ic-btn" data-gift-btn title="Send a gift" aria-label="Send a gift">${icon('gift', 19)}</button>
                ${dm ? '' : `<button class="mx-ic-btn members-toggle" data-parts-toggle title="People in room">${icon('friends', 19)}</button>`}
                <button class="mx-ic-btn" data-menu-btn title="Room menu" aria-label="Room menu">⋮</button>
                <div class="flex" data-actions></div>
              </div>
            </div>
          </div>
          <div class="mx-chat-subhead hidden" data-gamesubhead>
            <span class="mx-cs-title">Chat</span>
            <span class="mx-cs-room">· ${esc(room.name)}</span>
            <span class="spacer"></span>
            ${filterToggleHtml}
          </div>
          <div class="messages mx-messages" data-messages>${welcomeHtml}</div>
          <button class="mx-scroll-btn hidden" data-scroll-bottom title="Jump to newest messages">↓ Latest</button>
          <div class="typing mx-typing" data-typing></div>
          <div class="mx-composer-wrap">
            <div class="mx-mention-pop hidden" data-mentions></div>
            <div class="mx-reply-bar hidden" data-replybar></div>
            <div class="mx-mini-gamebar hidden" data-minigame></div>
            <div class="composer mx-composer">
              <button class="mx-comp-ic" data-emote-btn title="Emoticons &amp; Emojis">${icon('smile', 22)}</button>
              <button class="mx-comp-ic" data-photo-btn title="Share a photo" aria-label="Share a photo">${icon('camera', 22)}</button>
              <input data-input placeholder="Type a message…" maxlength="2000" autocomplete="off"/>
              <button class="mx-send-btn" data-send title="Send">${icon('send', 20)}</button>
            </div>
          </div>
        </div>
      </div>
      ${dm ? '' : '<div class="members mx-members" data-parts><div class="muted" style="padding:10px">Loading…</div></div>'}
    </div>`;

  const view = {
    room,
    root,
    messagesEl: $('[data-messages]', root),
    scrollBtnEl: $('[data-scroll-bottom]', root),
    partsEl: $('[data-parts]', root),
    headEl: $('[data-cap]', root),
    gameBarEl: $('[data-gamebar]', root),
    miniGameEl: $('[data-minigame]', root),
    gameSubheadEl: $('[data-gamesubhead]', root),
    typingEl: $('[data-typing]', root),
    welcomePartsEl: $('[data-welcome-parts]', root),
    mentionEl: $('[data-mentions]', root),
    replyBarEl: $('[data-replybar]', root),
    replyTo: null,
    mentionIdx: 0,
    mentionList: [],
    typing: new Map(),
    typingTimers: new Map(),
    typingTimer: null,
    participants: [],
    pinnedToBottom: true,
    unreadBelow: 0,
    lastSyncSeq: Number(room.latestSyncSeq || 0),
    lastMsgId: 0,
    seenSeqs: new Set(),
    resizeObserver: null,
  };
  if (!dm && view.typingEl) view.typingEl.style.display = 'none';
  view.gamePanel = createGamePanelController(view, (cmd) => sendRaw(room.id, cmd));
  views.set(room.id, view);

  // Track user scroll position & keep chat auto-scrolled to the newest message.
  view.boxHeight = view.messagesEl.clientHeight;
  view.messagesEl.addEventListener('scroll', () => {
    const b = view.messagesEl;
    // The keyboard or a panel resizing the list also fires a scroll; that is not someone scrolling up.
    const resized = b.clientHeight !== view.boxHeight;
    view.boxHeight = b.clientHeight;
    if (resized && view.pinnedToBottom && !view.touching) { scrollToBottom(view, false); return; }
    const below = b.scrollHeight - b.scrollTop - b.clientHeight;
    const atBottom = below < 40;
    view.pinnedToBottom = atBottom;
    if (below > 150) view.scrollBtnEl?.classList.remove('hidden');
    if (atBottom) {
      view.unreadBelow = 0;
      if (view.scrollBtnEl) {
        view.scrollBtnEl.classList.add('hidden');
        view.scrollBtnEl.classList.remove('has-new');
        view.scrollBtnEl.textContent = '↓ Latest';
      }
    }
  }, { passive: true });
  if (view.scrollBtnEl) view.scrollBtnEl.onclick = () => scrollToBottom(view, true);
  view.messagesEl.addEventListener('touchstart', () => { view.touching = true; }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) {
    view.messagesEl.addEventListener(type, () => { view.touching = false; }, { passive: true });
  }
  // With a phone keyboard up, the game panel steps aside so the chat stays readable.
  const composer = $('[data-input]', root);
  const roomEl = $('.room-view', root);
  composer.addEventListener('focus', () => {
    if (!matchMedia('(pointer: coarse)').matches) return;
    roomEl.classList.add('kb-open');
    setTimeout(() => scrollToBottom(view, false), 250);
  });
  composer.addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement !== composer) roomEl.classList.remove('kb-open');
  }, 200));
  if (typeof ResizeObserver !== 'undefined') {
    view.resizeObserver = new ResizeObserver(() => {
      if (view.pinnedToBottom) scrollToBottom(view, false);
    });
    view.resizeObserver.observe(view.messagesEl);
    if (view.gameBarEl) view.resizeObserver.observe(view.gameBarEl);
  }
  if (room.initialGame) view.gamePanel.setGame(room.initialGame);
  else view.gamePanel.setGame(null); // idle game rooms show the bid + Start launcher
  $$('[data-gfilter]', root).forEach((b) => {
    b.onclick = () => setGameChatFilter(b.dataset.gfilter);
  });
  // Render persistent history + recent events without duplicates
  if (Array.isArray(room.history) && room.history.length) {
    room.history.forEach((m) => appendMessage(view, m, true));
  }
  if (Array.isArray(room.recentEvents) && room.recentEvents.length) {
    room.recentEvents.forEach((ev) => applySyncEvent(view, ev, true));
  }
  if (Array.isArray(room.initialParticipants) && room.initialParticipants.length) {
    paintParticipants(view, room.initialParticipants, room.capacity, room.initialCount ?? room.initialParticipants.length);
  }
  scrollToBottom(view, true);

  if (idleRooms.has(room.id)) coverIdle(view, room.id);

  const input = $('[data-input]', root);
  $('[data-send]', root).onclick = () => send(room.id);
  wireMentionPicker(view, input);

  // Swipe left / right to switch between open chatrooms seamlessly on mobile & touchpads
  {
    let sx = 0; let sy = 0; let tracking = false;
    root.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      if (e.target.closest('input, textarea, .rb-bets, .v2-hscroll, .tabbar, .emote-pop')) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });
    root.addEventListener('touchend', (e) => {
      if (!tracking || !e.changedTouches.length) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 68 && Math.abs(dx) > Math.abs(dy) * 1.7) {
        Tabs.switchAdjacentRoom(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }
  input.onkeydown = (e) => {
    if (handleMentionKeydown(view, input, e)) return;
    if (e.key === 'Enter') { e.preventDefault(); send(room.id); }
    else if (e.key === 'Escape' && view.replyTo) { clearReply(view); }
    else emitTyping(room.id);
  };

  // Tapping the message area closes the keyboard and the emoji panel.
  view.messagesEl.addEventListener('click', (e) => {
    if (e.target.closest('a, button, .reaction, .msg-img, img')) return;
    const pop = root.querySelector('.emote-pop') || document.querySelector('.emote-pop');
    if (pop) pop.remove();
    roomEl.classList.remove('emote-open');
    root.classList.remove('emote-open');
    const a = document.activeElement;
    if (a && a.matches?.('input, textarea') && root.contains(a)) a.blur();
  });
  $('[data-emote-btn]', root).onclick = (e) => {
    e.stopPropagation();
    openEmotePicker(e.currentTarget, (code) => {
      // Goes in where the cursor is, so it can sit between words.
      const start = input.selectionStart ?? input.value.length;
      const before = input.value.slice(0, start);
      const piece = `${before && !before.endsWith(' ') ? ' ' : ''}${code} `;
      input.value = before + piece + input.value.slice(input.selectionEnd ?? start).replace(/^ /, '');
      input.setSelectionRange(before.length + piece.length, before.length + piece.length);
      // Don't pop the phone keyboard over the picker.
      if (matchMedia('(pointer: fine)').matches) input.focus();
    }, State.ownedEmotePacks || [], (token) => {
      const replyTo = view.replyTo ? { ...view.replyTo } : null;
      clearReply(view);
      view.pinnedToBottom = true;
      sendRaw(room.id, token, replyTo);
    }, (() => {
      // Backspace: removes a whole emoji token (or one character) before the cursor.
      return () => {
        const pos = input.selectionStart ?? input.value.length;
        if (input.selectionEnd > pos) { input.setRangeText('', pos, input.selectionEnd, 'end'); return; }
        const before = input.value.slice(0, pos);
        const m = /:[a-z]{2}_[a-z]+: ?$/.exec(before);
        const cut = m ? m.index : [...before].slice(0, -1).join('').length;
        if (pos === 0) return;
        input.value = before.slice(0, cut) + input.value.slice(pos);
        input.setSelectionRange(cut, cut);
      };
    })());
  };

  // Gifts live in the room header, out of the message box.
  loadChatTheme();
  applyChatPrefs(root);
  view.refreshGamePrefs = applyGameFilterAllViews;
  $('[data-menu-btn]', root)?.addEventListener('click', () => openRoomMenu(view, {
    send: (text) => sendRaw(room.id, text),
    onParticipants: () => $('[data-parts-toggle]', root)?.click(),
    onExit: () => Tabs.close('room:' + room.id),
    onGift: () => openGiftModal(view),
  }));
  const giftBtn = $('[data-gift-btn]', root);
  if (giftBtn) giftBtn.onclick = () => openGiftModal(view);
  $('[data-photo-btn]', root).onclick = async () => {
    const local = await pickPhotoLocal();
    if (!local) return;
    const caption = input.value.trim();
    const replyTo = view.replyTo ? { ...view.replyTo } : null;
    input.value = '';
    clearReply(view);
    view.pinnedToBottom = true;
    // Show the photo straight away from the device, with a round progress ring while it uploads.
    const node = el(`<div class="msg mine up-msg"><div class="msg-line"><span class="msg-author uname">${esc(State.me.username)}</span><span class="msg-colon uname">:</span><span class="msg-text">${esc(caption)}</span></div><img class="msg-photo" src="${esc(local)}" alt="Uploading photo"/><button type="button" class="up-cancel" aria-label="Cancel upload">✕</button></div>`);
    view.messagesEl.appendChild(node);
    view.messagesEl.scrollTop = view.messagesEl.scrollHeight;
    const img = node.querySelector('.msg-photo');
    const wrap = el('<div class="up-box"></div>');
    img.replaceWith(wrap);
    wrap.appendChild(img);
    const ring = progressRing(wrap);
    let cancelled = false;
    node.querySelector('.up-cancel').onclick = () => { cancelled = true; node.remove(); };
    const go = async () => {
      ring.reset();
      try {
        const url = await uploadPhoto(local, (p) => ring.set(p));
        if (cancelled) return;
        node.remove();
        sendRaw(room.id, caption, replyTo, url);
      } catch (e) {
        if (cancelled) return;
        toast(e.message || 'Upload failed', 'err');
        ring.fail(go);
      }
    };
    go();
  };

  renderActions(view);
  if (!dm) {
    loadParticipants(room.id);
    const toggle = $('[data-parts-toggle]', root);
    if (toggle) toggle.onclick = () => $('.room-view', root)?.classList.toggle('show-members');
  }

  const queued = pendingDm.get(room.id);
  if (queued) { queued.forEach((m) => appendMessage(view, m)); pendingDm.delete(room.id); }
}

function sendRaw(roomId, text, replyTo = null, imageUrl = '') {
  const payload = { roomId, content: text };
  if (imageUrl) payload.imageUrl = imageUrl;
  if (replyTo && replyTo.username) payload.replyTo = replyTo;
  State.socket.emit('message:send', payload, (res) => { if (res?.error) toast(res.error, 'err'); });
}

function isReplyableUserMessage(m) {
  return !!(m && !m.isBot && !m.isAction && !m.isSystem && !m.isDeleted);
}

function setReplyTo(view, m) {
  if (!view || !isReplyableUserMessage(m)) return;
  const author = m.username || 'user';
  view.replyTo = { id: m.id, username: author, text: stickerText(m.content).slice(0, 140) };
  const bar = view.replyBarEl;
  if (!bar) return;
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <div class="mx-rb-body">
      <span class="mx-rb-ic">↩️</span>
      <div class="mx-rb-txt">
        <div class="mx-rb-who">Replying to <b>@${esc(author)}</b></div>
        <div class="mx-rb-snip">${esc(view.replyTo.text)}</div>
      </div>
      <button type="button" class="mx-rb-close" data-rb-x title="Cancel reply">✕</button>
    </div>`;
  $('[data-rb-x]', bar).onclick = () => clearReply(view);
  $('[data-input]', view.root)?.focus();
}

function clearReply(view) {
  if (!view) return;
  view.replyTo = null;
  if (view.replyBarEl) {
    view.replyBarEl.classList.add('hidden');
    view.replyBarEl.innerHTML = '';
  }
}

// --- Live @username Mention Autocomplete Picker -----------------------------
function getMentionQuery(input) {
  const pos = input.selectionStart ?? input.value.length;
  const before = input.value.slice(0, pos);
  const m = before.match(/(?:^|\s)@([a-zA-Z0-9_]{0,20})$/);
  if (!m) return null;
  const query = m[1].toLowerCase();
  const start = pos - m[1].length - 1; // index of '@'
  return { query, start, end: pos };
}

function hideMentionPop(view) {
  view.mentionList = [];
  view.mentionIdx = 0;
  if (view.mentionEl) {
    view.mentionEl.classList.add('hidden');
    view.mentionEl.innerHTML = '';
  }
}

function insertMention(view, input, username) {
  const ctx = getMentionQuery(input);
  if (!ctx) { hideMentionPop(view); return; }
  const clean = String(username || '').toLowerCase();
  const nextVal = input.value.slice(0, ctx.start) + `@${clean} ` + input.value.slice(ctx.end);
  const nextPos = ctx.start + clean.length + 2;
  input.value = nextVal;
  input.focus();
  try { input.setSelectionRange(nextPos, nextPos); } catch {}
  hideMentionPop(view);
}

function renderMentionPop(view, input) {
  if (!view.mentionEl || view.room.isDm) return;
  const ctx = getMentionQuery(input);
  if (!ctx) { hideMentionPop(view); return; }
  const q = ctx.query;
  const list = (view.participants || [])
    .filter((p) => p && p.id !== State.me?.id && p.username)
    .filter((p) => !q || String(p.username).toLowerCase().includes(q))
    .sort((a, b) => {
      // Prioritize real users first, then prefix matches
      const aReal = a.id > 0 ? 0 : 1;
      const bReal = b.id > 0 ? 0 : 1;
      if (aReal !== bReal) return aReal - bReal;
      const aPre = String(a.username).toLowerCase().startsWith(q) ? 0 : 1;
      const bPre = String(b.username).toLowerCase().startsWith(q) ? 0 : 1;
      if (aPre !== bPre) return aPre - bPre;
      return String(a.username).localeCompare(String(b.username));
    })
    .slice(0, 8);

  if (!list.length) { hideMentionPop(view); return; }
  view.mentionList = list;
  if (view.mentionIdx >= list.length) view.mentionIdx = 0;

  view.mentionEl.classList.remove('hidden');
  view.mentionEl.innerHTML = `
    <div class="mx-mp-head">Tag participant · tap or press Enter</div>
    ${list.map((p, i) => {
      const cls = unameClass({ id: p.id, role: p.role, roomRole: p.roomRole });
      return `<button type="button" class="mx-mp-row ${i === view.mentionIdx ? 'active' : ''}" data-mp-u="${esc(p.username)}">
        ${view.room?.isDm ? avatarHtml(p.avatar, p.username, 'sm', p.activeFrame) : ''}
        ${roleBadge({ id: p.id, role: p.role, roomRole: p.roomRole })}
        <span class="mx-mp-name uname ${cls}">@${esc(p.username)}</span>
        <span class="lvl-pill">Lv.${p.level || 1}</span>
      </button>`;
    }).join('')}`;

  $$('[data-mp-u]', view.mentionEl).forEach((btn) => {
    btn.onmousedown = (e) => { e.preventDefault(); insertMention(view, input, btn.dataset.mpU); };
    btn.onclick = (e) => { e.preventDefault(); insertMention(view, input, btn.dataset.mpU); };
  });
}

function wireMentionPicker(view, input) {
  input.addEventListener('input', () => renderMentionPop(view, input));
  input.addEventListener('click', () => renderMentionPop(view, input));
  input.addEventListener('blur', () => setTimeout(() => hideMentionPop(view), 160));
}

function handleMentionKeydown(view, input, e) {
  if (!view.mentionList || !view.mentionList.length) return false;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    view.mentionIdx = (view.mentionIdx + 1) % view.mentionList.length;
    renderMentionPop(view, input);
    return true;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    view.mentionIdx = (view.mentionIdx - 1 + view.mentionList.length) % view.mentionList.length;
    renderMentionPop(view, input);
    return true;
  }
  if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault();
    const chosen = view.mentionList[view.mentionIdx] || view.mentionList[0];
    if (chosen) insertMention(view, input, chosen.username);
    return true;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    hideMentionPop(view);
    return true;
  }
  return false;
}

function openRoomGamesModal(roomId) {
  let entryBet = 50;
  const root = $('#modal-root');
  const bg = el(`<div class="modal-bg"><div class="modal" style="max-width:440px">
    <h3>Start a Game</h3>
    <div class="field">
      <label>Entry / Boot Bet (for LowCard, Dice &amp; Teen Patti)</label>
      <div class="pill-row" id="rg-bets">
        ${[10, 50, 100, 500, 1000].map((v) => `<button class="btn-ghost btn-sm ${v === entryBet ? 'active' : ''}" data-eb="${v}">${v >= 1000 ? '1k' : v} 💳</button>`).join('')}
      </div>
    </div>
    <div class="rg-grid" style="grid-template-columns:1fr 1fr">
      ${QUICK_GAMES.map((g) => `<button class="rg-btn" data-gcmd="${g.cmd}" data-nb="${g.needsBet ? '1' : '0'}"><span>${g.icon}</span><b>${esc(g.name)}</b><small>${esc(g.desc)}</small></button>`).join('')}
    </div>
    <div class="row" style="gap:8px"><button class="btn-ghost" data-howto style="flex:1">❓ How to play</button><button class="btn-ghost" data-close style="flex:1">Close</button></div>
  </div></div>`);
  root.appendChild(bg);
  const close = () => bg.remove();
  $('[data-close]', bg).onclick = close;
  $('[data-howto]', bg).onclick = () => openHowTo();
  bg.onclick = (e) => { if (e.target === bg) close(); };
  $$('[data-eb]', bg).forEach((b) => (b.onclick = () => {
    entryBet = Number(b.dataset.eb);
    $$('[data-eb]', bg).forEach((x) => x.classList.toggle('active', x === b));
  }));
  $$('[data-gcmd]', bg).forEach((b) => (b.onclick = () => {
    const cmd = b.dataset.nb === '1' ? `${b.dataset.gcmd} ${entryBet}` : b.dataset.gcmd;
    sendRaw(roomId, cmd);
    close();
  }));
}

async function openGiftModal(view) {
  let cat;
  try { cat = await api.get('/store/catalog'); }
  catch (e) { return toast(e.message, 'err'); }

  const others = view.participants.filter((p) => p.id !== State.me.id);
  // In a country room that country's gifts open first; elsewhere they live under the Countries tab.
  const roomCc = /^country-([a-z]{2})$/.exec(view.room.slug || '')?.[1]?.toUpperCase() || '';
  let gCat = roomCc ? 'Local' : 'All';
  const inCat = (g) => (gCat === 'Local' ? g.country === roomCc : gCat === 'Countries' ? !!g.country : !g.country && (gCat === 'All' || g.category === gCat));
  let selectedGift = cat.gifts.find(inCat)?.code || cat.gifts[0]?.code || 'rose';

  const root = $('#modal-root');
  const bg = el(`<div class="modal-bg"><div class="modal" style="max-width:480px">
    <h3>Send a Virtual Gift (💳 ${cat.mikCredit.toLocaleString()})</h3>
    <div class="field"><label>Recipient</label>
      <select id="gm-to">
        ${!view.room.isDm ? '<option value="ALL">Everyone in the room (Gift Shower)</option>' : ''}
        ${others.map((p) => `<option value="${p.id}">@${esc(p.username)}</option>`).join('')}
      </select>
    </div>
    <div class="pill-row" id="gm-cats" style="margin-bottom:8px">
      ${[...(roomCc ? ['Local'] : []), 'All', 'Popular', 'Special', 'Event', 'Premium', 'Countries'].map((c) => `<button class="btn-ghost btn-sm ${c === gCat ? 'active' : ''}" data-gc="${c}">${c === 'Local' ? `${esc(view.room.icon || '')} ${esc(String(view.room.name || '').replace(' Official', ''))}` : c === 'Countries' ? '🌏 Countries' : c}</button>`).join('')}
    </div>
    <div class="gm-grid" id="gm-grid"></div>
    <div class="field" style="margin-top:8px"><label>Message (optional)</label><input id="gm-msg" maxlength="120" placeholder="Add a personal note…"/></div>
    <div class="row">
      <button class="btn-ghost" data-close style="flex:1">Cancel</button>
      <button class="btn-primary" id="gm-send" style="flex:1">Send Gift</button>
    </div>
  </div></div>`);
  root.appendChild(bg);
  const close = () => bg.remove();
  $('[data-close]', bg).onclick = close;
  bg.onclick = (e) => { if (e.target === bg) close(); };

  const paintGrid = () => {
    const list = cat.gifts.filter(inCat);
    const grid = $('#gm-grid', bg);
    grid.innerHTML = list.map((g) => `
      <button class="gm-item gift-tile ${giftTierClass(g.price)} ${g.code === selectedGift ? 'active' : ''}" style="--ga:${esc(g.color || '#dc2626')}" data-gcode="${g.code}">
        <span style="display:inline-flex;align-items:center;justify-content:center;height:${g.country ? 56 : 32}px">${giftIconHtml(g.icon, g.country ? 54 : 30)}</span>
        <b>${esc(g.name)}</b>
        <small class="gift-cost">💳 ${g.price.toLocaleString('en-US')}</small>
      </button>`).join('');
    $$('[data-gcode]', grid).forEach((b) => (b.onclick = () => {
      selectedGift = b.dataset.gcode;
      paintGrid();
    }));
  };
  paintGrid();

  $$('[data-gc]', bg).forEach((b) => (b.onclick = () => {
    gCat = b.dataset.gc;
    $$('[data-gc]', bg).forEach((x) => x.classList.toggle('active', x === b));
    paintGrid();
  }));

  $('#gm-send', bg).onclick = async () => {
    const toVal = $('#gm-to', bg).value;
    if (!toVal) return toast('No recipient available in room', 'err');
    try {
      const res = await api.post('/store/gift', {
        roomId: view.room.id,
        toAll: toVal === 'ALL',
        recipientId: toVal === 'ALL' ? null : Number(toVal),
        code: selectedGift,
        message: $('#gm-msg', bg).value,
      });
      State.me.mikCredit = res.mikCredit;
      toast('Gift sent! 🎁', 'ok');
      close();
    } catch (e) { toast(e.message, 'err'); }
  };
}

function paintGameBar(view, game) {
  const bar = view.gameBarEl;
  if (!bar) return;
  if (!game) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <span class="gb-info"><b>${esc(game.icon || '🎮')} ${esc(game.label || game.type)}</b> · ${esc(game.state || 'active')}${game.pot ? ` · Pot <b>${game.pot} 💳</b>` : ''}</span>
    <span class="spacer"></span>
    <div class="flex">
      ${(game.actions || []).map((a) => `<button class="btn-primary btn-sm" data-gact="${esc(a.cmd)}">${esc(a.label)}</button>`).join('')}
      ${view.room?.is_system && !['moderator', 'staff', 'admin', 'platform_admin', 'super_admin'].includes(State.me.role) ? '' : '<button class="btn-ghost btn-sm" data-gact="!stop" title="Stop game">Stop</button>'}
    </div>`;
  $$('[data-gact]', bar).forEach((b) => (b.onclick = () => sendRaw(view.room.id, b.dataset.gact)));
}

function renderActions(view) {
  const host = $('[data-actions]', view.root);
  const r = view.room;
  const canDelete = !r.is_system && !r.isDm && (r.owner_id === State.me.id || State.me.unlocks.isAdmin);
  host.innerHTML = `
    ${canDelete ? `<button class="mx-ic-btn" data-del title="Delete room">${icon('trash', 18)}</button>` : ''}
    <button class="mx-ic-btn" data-leave title="Leave room">${icon('close', 18)}</button>`;
  $('[data-leave]', host).onclick = () => Tabs.close('room:' + r.id);
  if (canDelete) $('[data-del]', host).onclick = async () => {
    if (!confirm(`Delete room "${r.name}"?`)) return;
    try { await api.del(`/rooms/${r.id}`); Tabs.close('room:' + r.id); } catch (e) { toast(e.message, 'err'); }
  };
}

export function unameClass({ id, role, roomRole, isBot } = {}) {
  return roleColorClass({ id, role, roomRole, isBot }, State.me?.id);
}

function canModerateCurrentRoom(view) {
  if (!view) return false;
  if (State.me.unlocks.isModerator || view.room.owner_id === State.me.id) return true;
  const mePart = (view.participants || []).find((p) => p.id === State.me.id);
  return !!(mePart && ['admin', 'mod'].includes(mePart.roomRole));
}

function openMessageSheet(m, view) {
  document.querySelector('.mx-msg-sheet-bg')?.remove();
  if (!view || !isReplyableUserMessage(m)) return;
  const mine = m.userId === State.me.id;
  const canDelete = mine || canModerateCurrentRoom(view);
  const author = m.username || 'user';
  const bg = el(`
    <div class="mx-msg-sheet-bg">
      <div class="mx-msg-sheet">
        <div class="mx-ms-head">
          <b>@${esc(author)}</b>
          <span class="mx-ms-snip">${esc(stickerText(m.content).slice(0, 90))}</span>
        </div>
        <div class="mx-ms-reacts">
          ${REACTIONS.map((e) => `<button type="button" class="mx-ms-em" data-ms-em="${e}">${e}</button>`).join('')}
        </div>
        <div class="mx-ms-list">
          ${!m.isDeleted ? '<button type="button" class="mx-ms-btn" data-ms-act="reply">↩️ Reply to this text</button>' : ''}
          ${!m.isDeleted ? '<button type="button" class="mx-ms-btn" data-ms-act="copy">Copy text</button>' : ''}
          ${!m.isBot && m.userId ? `<button type="button" class="mx-ms-btn" data-ms-act="tag">Tag @${esc(author)}</button>` : ''}
          ${!m.isBot && m.userId ? `<button type="button" class="mx-ms-btn" data-ms-act="profile">View @${esc(author)}</button>` : ''}
          ${canDelete ? '<button type="button" class="mx-ms-btn danger" data-ms-act="delete">Delete message</button>' : ''}
        </div>
      </div>
    </div>`);
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg) close(); };

  $$('[data-ms-em]', bg).forEach((b) => (b.onclick = () => {
    State.socket.emit('message:react', { messageId: m.id, roomId: view.room.id, emoji: b.dataset.msEm });
    close();
  }));
  $$('[data-ms-act]', bg).forEach((b) => (b.onclick = async () => {
    const act = b.dataset.msAct;
    close();
    if (act === 'reply') setReplyTo(view, m);
    else if (act === 'copy') {
      try { await navigator.clipboard.writeText(m.content || ''); toast('Copied!', 'ok'); } catch {}
    } else if (act === 'tag') {
      const inp = $('[data-input]', view.root);
      if (inp) {
        inp.value = (inp.value ? inp.value.trimEnd() + ' ' : '') + `@${author.toLowerCase()} `;
        inp.focus();
      }
    } else if (act === 'profile') {
      const fake = el(`<span data-viewuser="${m.userId}" style="display:none"></span>`);
      document.body.appendChild(fake);
      fake.click();
      fake.remove();
    } else if (act === 'delete') {
      try { await api.del(`/messages/${m.id}?roomId=${view.room.id}`); } catch (e) { toast(e.message, 'err'); }
    }
  }));
}

function bindMessageLongPress(node, m, view) {
  if (!node || !view) return;
  let timer = null;
  let startX = 0, startY = 0;
  let triggered = false;

  const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
  node.addEventListener('touchstart', (e) => {
    if (e.target.closest('button, a, .reaction')) return;
    const t = e.touches[0];
    startX = t.clientX; startY = t.clientY; triggered = false;
    timer = setTimeout(() => {
      triggered = true;
      try { navigator.vibrate?.(18); } catch {}
      openMessageSheet(m, view);
    }, 420);
  }, { passive: true });
  node.addEventListener('touchmove', (e) => {
    if (!timer) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - startX, t.clientY - startY) > 10) cancel();
  }, { passive: true });
  node.addEventListener('touchend', cancel, { passive: true });
  node.addEventListener('touchcancel', cancel, { passive: true });

  node.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('button, a, .reaction')) return;
    startX = e.clientX; startY = e.clientY; triggered = false;
    timer = setTimeout(() => {
      triggered = true;
      openMessageSheet(m, view);
    }, 460);
  });
  node.addEventListener('mousemove', (e) => {
    if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > 8) cancel();
  });
  node.addEventListener('mouseup', cancel);
  node.addEventListener('mouseleave', cancel);
  node.addEventListener('contextmenu', (e) => {
    if (e.target.closest('button, a')) return;
    e.preventDefault();
    cancel();
    openMessageSheet(m, view);
  });
  node.addEventListener('click', (e) => {
    if (triggered) { e.preventDefault(); e.stopPropagation(); triggered = false; }
  }, true);
}

// A short burst of floating emoji over a fresh Gift Shower line.
function showerBurst(node) {
  if (!node.isConnected) return;
  const box = document.createElement('div');
  box.className = 'shower-burst';
  const bits = ['🎁', '✨', '🎉', '💝', '🎊', '⭐'];
  for (let i = 0; i < 14; i++) {
    const s = document.createElement('span');
    s.textContent = bits[i % bits.length];
    s.style.left = `${4 + Math.random() * 92}%`;
    s.style.animationDelay = `${Math.random() * 0.5}s`;
    s.style.fontSize = `${14 + Math.random() * 10}px`;
    box.appendChild(s);
  }
  node.appendChild(box);
  setTimeout(() => box.remove(), 2200);
}

function messageNode(m) {
  const view = views.get(m.roomId);
  const cls = unameClass({ id: m.userId, role: m.authorRole, roomRole: m.roomRole, isBot: m.isBot });
  const clickAttr = m.isBot ? '' : `data-viewuser="${m.userId}"`;

  if (m.isAction) {
    const isShower = String(m.content || '').includes('*GIFT SHOWER*');
    const safeAction = renderGiftTokensHtml(esc(m.content).replace(/\*([^*]+)\*/g, '<b>$1</b>'), 22);
    const gm = String(m.content || '').match(/\[gc:([0-9a-fA-F]{6})\|/);
    const node = el(`
      <div class="msg is-action ${isShower ? 'is-shower' : ''} ${gm ? `gift-line ${giftTierClass(gm[1])}` : ''}" ${gm ? `style="--ga:#${gm[1]}"` : ''} data-id="${m.id}" data-uid="${m.userId}" ${isShower && !m.isDeleted ? `data-viewuser="${m.userId}"` : ''} title="${esc(isShower ? 'Tap to view the sender' : clockTime(m.createdAt))}">
        <span class="msg-action ${m.isDeleted ? 'deleted' : ''} ${isShower ? 'shower-text' : `uname ${cls}`}">${isShower ? '' : '✦ '}${m.isDeleted ? 'action removed' : renderEmoticonsHtml(safeAction)}</span>
      </div>`);
    if (isShower && !m.isDeleted) {
      const t = new Date(String(m.createdAt || '').includes('T') ? m.createdAt : String(m.createdAt || '').replace(' ', 'T') + 'Z').getTime();
      if (t && Date.now() - t < 8000) setTimeout(() => showerBurst(node), 60);
    }
    return node;
  }
  const badgeHtml = roleBadge({ id: m.userId, role: m.authorRole, roomRole: m.roomRole, isBot: m.isBot });
  const isActivity = isGameActivityFlood(m);
  const isBetTable = m.gameTag === 'bet_table';
  const isGaBot = !!(m.isBot && m.gameTag);
  // Any bot message (game bots, helpers): no role badge icon next to the name.
  const isBotMsg = !!(m.isBot || m.authorRole === 'bot' || /\bBOT$/.test(m.displayName || ''));
  const filteredCls = isActivity && gameChatFilter === 'results' ? 'filtered-out' : '';
  const gaHiddenCls = isGaBot && !gaChatMsgsEnabled() ? 'ga-hidden' : '';
  const replyHtml = m.replyTo?.username
    ? `<div class="msg-reply-quote"><span class="mrq-ic">↩️</span><b class="${nameClass({ username: m.replyTo.username })}">@${esc(m.replyTo.username)}</b>: <span>${esc(stickerText(m.replyTo.text))}</span></div>`
    : '';
  const canLongPress = isReplyableUserMessage(m);
  const authorCls = isBetTable ? 'uname u-bot mx-bet-bot' : `uname ${cls}`;
  const textCls = `msg-text ${m.isDeleted ? 'deleted' : ''} ${isBetTable ? 'mx-msg-bet' : ''}`;
  const node = el(`
    <div class="msg ${m.userId === State.me.id ? 'mine' : ''} ${m.isBot ? 'is-bot' : ''} ${isBetTable ? 'is-bet-table' : ''} ${filteredCls} ${gaHiddenCls}" data-id="${m.id}" data-uid="${m.userId}" data-game-activity="${isActivity ? '1' : '0'}" data-ga-bot-msg="${isGaBot ? '1' : '0'}" title="${canLongPress ? 'Long-press for Reply / React / Delete · ' : ''}@${esc(m.username)} · ${esc(clockTime(m.createdAt))}">
      ${replyHtml}
      <div class="msg-line">
        ${isBetTable || isBotMsg ? '' : badgeHtml}
        <span class="msg-nm"><span class="msg-author ${authorCls}" ${clickAttr}>${m.isBot ? esc(m.displayName || 'BOT') : esc(m.username)}</span><span class="msg-colon uname ${isBetTable ? 'u-bot' : cls}">:</span></span>
        <span class="${textCls}">${m.isDeleted ? 'message deleted' : formatContent(m)}</span>
        <time class="msg-time" datetime="${esc(m.createdAt || '')}">${esc(clockTime(m.createdAt))}</time>
      </div>
      ${!m.isDeleted && isPhotoUrl(m.imageUrl) ? `<img class="msg-photo" data-photo src="${esc(m.imageUrl)}" alt="Photo from ${esc(m.username)}" loading="lazy"/>` : ''}
      <div class="reactions"></div>
    </div>`);
  renderReactions(node, m);
  if (canLongPress) bindMessageLongPress(node, m, view);
  return node;
}

function suitClass(s) {
  if (s === '♥') return 'suit-h'; // Pana -> Red
  if (s === '♠') return 'suit-s'; // Bhotey -> Black
  if (s === '♣') return 'suit-c'; // Chidi -> Yellow
  if (s === '♦') return 'suit-d'; // Itta -> Green
  return 'suit-s';
}

function formatContent(m) {
  let safe = esc(m.content);
  if (m.isBot) {
    safe = safe.replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
    safe = safe.replace(/\b(10|[2-9JQKA])([♠♥♦♣])/g, (_all, r, s) => {
      return `<span class="gk-mini-card ${suitClass(s)}"><span class="mc-r">${r}</span><span class="mc-s">${s}</span></span>`;
    });
  } else {
    const myU = (State.me?.username || '').toLowerCase();
    safe = safe.replace(/(^|\s)(@[a-zA-Z0-9_]{2,24})/g, (_all, pre, tag) => {
      const isMe = myU && tag.slice(1).toLowerCase() === myU;
      return `${pre}<span class="msg-mention ${isMe ? 'me' : ''}">${tag}</span>`;
    });
  }
  return renderGiftTokensHtml(renderEmoticonsHtml(safe), 20);
}

function renderReactions(node, m) {
  const host = $('.reactions', node);
  host.innerHTML = (m.reactions || [])
    .map((r) => `<span class="reaction ${r.users.includes(State.me.id) ? 'mine' : ''}" data-emoji="${esc(r.emoji)}">${esc(r.emoji)} ${r.count}</span>`)
    .join('');
  $$('.reaction', host).forEach((n) => (n.onclick = () => openMessageReactors(m, m.roomId, n.dataset.emoji)));
}

function openReactionPicker(anchor, messageId, roomId) {
  document.querySelector('.react-pop')?.remove();
  const pop = el(`<div class="react-pop card" style="position:absolute;z-index:50;display:flex;gap:6px;padding:6px">
    ${REACTIONS.map((e) => `<button class="btn-ghost btn-sm" data-e="${e}">${e}</button>`).join('')}</div>`);
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = `${r.bottom + 4}px`;
  pop.style.left = `${Math.min(r.left, window.innerWidth - 240)}px`;
  $$('button', pop).forEach((b) => (b.onclick = () => { State.socket.emit('message:react', { messageId, roomId, emoji: b.dataset.e }); pop.remove(); }));
  setTimeout(() => document.addEventListener('click', function h(e) {
    if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('click', h); }
  }), 0);
}

function send(roomId) {
  const view = views.get(roomId);
  if (!view) return;
  const input = $('[data-input]', view.root);
  const content = input.value.trim();
  if (!content) return;
  const replyPayload = view.replyTo ? { ...view.replyTo } : null;
  input.value = '';
  clearReply(view);
  hideMentionPop(view);
  view.pinnedToBottom = true;
  sendRaw(roomId, content, replyPayload);
  scrollToBottom(view, true);
  if (view.room?.isDm) {
    clearTimeout(view.typingTimer);
    State.socket.emit('typing', { roomId, isTyping: false });
  }
}

function emitTyping(roomId) {
  const view = views.get(roomId);
  if (!view || !view.room?.isDm) return;
  State.socket.emit('typing', { roomId, isTyping: true });
  clearTimeout(view.typingTimer);
  view.typingTimer = setTimeout(() => {
    if (view.room?.isDm) State.socket?.emit('typing', { roomId, isTyping: false });
  }, 1500);
}

function sysLine(view, text, isPrivate = false, kind = '') {
  if (isPrivate && kind === 'gift') {
    const card = el(`<div class="gift-receipt"><span class="gr-ic">🎁</span><div class="gr-tx"><b>Gift sent</b><span>${esc(String(text).replace(/^🎁\s*/, ''))}</span><em>Only visible to you</em></div></div>`);
    view.messagesEl.appendChild(card);
    scrollToBottom(view, false);
    return;
  }
  const isWarn = isPrivate || /^[⚠️❌🚫🔇🔒⏳⚔️]/.test(String(text || '').trim());
  const move = /\] has entered\.$/.test(String(text)) ? 'is-join' : /\] has left\.$/.test(String(text)) ? 'is-leave' : '';
  const node = el(`<div class="sys-line ${move} ${isWarn ? 'is-private-warn' : ''}">${isPrivate ? '<span class="priv-tag">Only visible to you</span> ' : ''}${esc(text)}</div>`);
  view.messagesEl.appendChild(node);
  scrollToBottom(view, false);
}

async function loadParticipants(roomId) {
  const view = views.get(roomId);
  if (!view) return;
  try {
    const data = await api.get(`/rooms/${roomId}/participants`);
    paintParticipants(view, data.participants, data.capacity, data.count);
  } catch {}
}

function paintParticipants(view, participants, capacity, count) {
  view.participants = participants || [];
  if (capacity) view.room.capacity = capacity;
  const shownCount = count ?? view.participants.length;
  if (view.headEl) {
    view.headEl.textContent = view.room.isDm ? 'Direct Message' : `${shownCount}/${view.room.capacity} online`;
  }
  if (!view.room.isDm && view.welcomePartsEl) {
    const listHtml = view.participants.length
      ? view.participants.map((p) => {
          const c = unameClass({ id: p.id, role: p.role, roomRole: p.roomRole });
          return `<span class="uname clickable ${c}" data-viewuser="${p.id}">${esc(p.username)}</span>`;
        }).join(', ')
      : '<span class="muted">No one yet</span>';
    view.welcomePartsEl.innerHTML = `<b>Currently in room (${view.participants.length}):</b> ${listHtml}`;
  }
  if (!view.partsEl) return;
  const host = view.partsEl;
  const room = view.room;
  const iCanMod = State.me.unlocks.isModerator || room.owner_id === State.me.id ||
    participants.find((m) => m.id === State.me.id && ['admin', 'mod'].includes(m.roomRole));
  const iAmOwner = room.owner_id === State.me.id || State.me.unlocks.isAdmin;

  host.innerHTML = `<h4 class="members-head">In room · ${shownCount}/${room.capacity}<button class="members-close" data-parts-close title="Close">✕</button></h4>` +
    participants.map((m) => {
      const cls = unameClass({ id: m.id, role: m.role, roomRole: m.roomRole });
      return `
      <div class="member">
        <span class="st-dot ${m.status || 'online'}"></span>
        ${room.isDm ? avatarHtml(m.avatar, m.username, 'sm', m.activeFrame) : ''}
        ${roleBadge({ id: m.id, role: m.role, roomRole: m.roomRole })}
        <span class="m-name uname ${cls}" data-viewuser="${m.id}">${esc(m.username)}</span>
        <span class="lvl-pill">${m.level}</span>
        ${iCanMod && m.id !== State.me.id && !room.isDm ? `<button class="btn-ghost btn-sm" data-mod="${m.id}" data-name="${esc(m.username)}">⋯</button>` : ''}
      </div>`;
    }).join('');

  $$('[data-mod]', host).forEach((b) => (b.onclick = () => memberMenu(room, b.dataset.mod, b.dataset.name, iAmOwner)));
  const close = $('[data-parts-close]', host);
  if (close) close.onclick = () => $('.room-view', view.root)?.classList.remove('show-members');
}

function memberMenu(room, userId, name, iAmOwner) {
  const root = $('#modal-root');
  const bg = el(`
    <div class="modal-bg"><div class="modal">
      <h3>Manage ${esc(name)}</h3>
      <div class="flex-col">
        <button class="btn-warn" data-act="mute">Mute 10 min</button>
        <button class="btn-ghost" data-act="unmute">Unmute</button>
        <button class="btn-danger" data-act="kick">Kick from room</button>
        ${iAmOwner ? `<hr style="border-color:var(--line)"/>
          <button class="btn-ghost" data-act="mod">Make room moderator</button>
          <button class="btn-ghost" data-act="member">↩ Remove as moderator</button>` : ''}
      </div>
      <div class="row"><button class="btn-ghost" data-cancel style="flex:1">Close</button></div>
    </div></div>`);
  root.appendChild(bg);
  const close = () => bg.remove();
  $('[data-cancel]', bg).onclick = close;
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  $$('[data-act]', bg).forEach((btn) => (btn.onclick = async () => {
    const act = btn.dataset.act;
    try {
      if (act === 'mute') await api.post(`/rooms/${room.id}/mute`, { userId, minutes: 10 });
      if (act === 'unmute') await api.post(`/rooms/${room.id}/unmute`, { userId });
      if (act === 'kick') await api.post(`/rooms/${room.id}/kick`, { userId });
      if (['mod', 'member'].includes(act)) await api.post(`/rooms/${room.id}/role`, { userId, role: act });
      toast('Done', 'ok'); close(); loadParticipants(room.id);
    } catch (err) { toast(err.message, 'err'); }
  }));
}

function appendMessage(view, m, isReplay = false) {
  const box = view.messagesEl;
  if (!box || !m) return;
  bumpSyncCursors(view, m);
  if ($(`.msg[data-id="${m.id}"]`, box)) return;
  const isMine = m.userId === State.me.id;
  const mNode = messageNode(m);
  box.appendChild(mNode);
  if (!isReplay) {
    const at = Date.parse(m.createdAt) || Date.now();
    Tabs.touch('room:' + view.room.id, at);
    if (view.room?.isDm && view.room.peerId) Tabs.touch('dm:' + view.room.peerId, at);
  }
  // Keep the DOM light for multi-hour sessions: drop the oldest lines once we are well past the cap.
  if (view.pinnedToBottom && box.children.length > 450) {
    for (let i = 0; i < 50 && box.firstElementChild; i++) { const f = box.firstElementChild; if (f.classList.contains('mx-room-welcome')) { if (!f.nextElementSibling) break; f.nextElementSibling.remove(); } else f.remove(); }
  }
  if (m.isAction && !m.isDeleted) {
    const gm = String(m.content || '').match(/\[gc:([0-9a-fA-F]{6})\|/);
    const age = Date.now() - new Date(String(m.createdAt || '').replace(' ', 'T') + (String(m.createdAt || '').includes('Z') ? '' : 'Z')).getTime();
    if (gm && age < 8000) playGiftFx(view, giftTierClass(gm[1]));
  }
  if (view.room?.isDm) {
    view.typing.delete(m.userId);
    const tt = view.typingTimers?.get(m.userId);
    if (tt) { clearTimeout(tt); view.typingTimers.delete(m.userId); }
    renderTyping(view);
  }
  if (!isReplay && !isMine && !view.pinnedToBottom && view.scrollBtnEl) {
    view.unreadBelow = (view.unreadBelow || 0) + 1;
    view.scrollBtnEl.textContent = `↓ ${view.unreadBelow} new`;
    view.scrollBtnEl.classList.add('has-new');
    view.scrollBtnEl.classList.remove('hidden');
  }
  scrollToBottom(view, isMine);
}

const pendingDm = new Map();

function notifyDm(room, message) {
  dmBanner({
    from: message.username || room.name,
    text: stickerText(message.content),
    onOpen: () => openRoomTab(room, { activate: true }),
  });
}

// Fired when a DM arrives and its tab is not open: open it in the background and tell the user,
// without switching away from where they are.
export function receiveDmIncoming({ room, message }) {
  const view = views.get(room.id);
  if (view) { appendMessage(view, message); Tabs.blink('room:' + room.id); }
  else openRoomTab(room, { activate: false, opened: () => Tabs.blink('room:' + room.id) });
  notifyDm(room, message);
}

export function chatSocketHandlers(socket) {
  socket.on('message:new', (m) => {
    const view = views.get(m.roomId);
    if (!view) return;
    appendMessage(view, m);
    if (m.userId !== State.me.id) {
      Tabs.blink('room:' + m.roomId);
      if (isMyWin(m.content, State.me.username)) fx('win');
      else if (view.room?.isDm) {
        if (Tabs.active !== 'room:' + m.roomId) notifyDm(view.room, m);
        else fx('message');
      }
    }
  });

  socket.on('room:fx', ({ roomId, kind, title, subtitle }) => {
    if (!views.has(roomId) || Tabs.active !== 'room:' + roomId) return;
    fx(kind);
    if (title) celebrate(kind, title, subtitle || '');
  });

  socket.on('room:game', ({ roomId, game }) => {
    const view = views.get(roomId);
    if (view) {
      view.gamePanel?.setGame(game);
      if (view.pinnedToBottom) scrollToBottom(view, false);
    }
  });

  socket.on('room:game:tick', (tick) => {
    const view = views.get(tick?.roomId);
    if (view) view.gamePanel?.syncTick?.(tick);
  });

  socket.on('room:game:hand', ({ roomId, cards, seen }) => {
    const view = views.get(roomId);
    if (view) view.gamePanel?.setHand({ cards, seen });
  });

  socket.on('room:entry', (d) => {
    // Your own entry can arrive before the room screen is built, so wait a moment for it.
    const play = (tries) => {
      const v = views.get(d.roomId);
      if (v?.root?.isConnected) playEntryFx(v, d);
      else if (tries) setTimeout(() => play(tries - 1), 300);
    };
    play(10);
  });
  socket.on('message:deleted', ({ id, roomId }) => {
    const view = views.get(roomId);
    if (!view) return;
    const text = $(`.msg[data-id="${id}"] .msg-text`, view.root);
    if (text) { text.textContent = 'message deleted'; text.classList.add('deleted'); }
    $(`.msg[data-id="${id}"] .msg-photo`, view.root)?.remove();
    const action = $(`.msg[data-id="${id}"] .msg-action`, view.root);
    if (action) { action.textContent = '✦ action removed'; action.classList.add('deleted'); }
  });

  socket.on('message:reactions', (m) => {
    const view = views.get(m.roomId);
    const node = view && $(`.msg[data-id="${m.id}"]`, view.root);
    if (node) renderReactions(node, m);
  });

  socket.on('room:purge', ({ roomId, userId }) => {
    const view = views.get(roomId);
    if (!view) return;
    $$(`.msg[data-uid="${userId}"]`, view.root).forEach((n) => n.remove());
  });

  socket.on('room:participants', ({ roomId, participants, count }) => {
    const view = views.get(roomId);
    if (view) paintParticipants(view, participants, null, count);
  });

  socket.on('room:system', ({ roomId, text, private: isPriv, syncSeq, kind }) => {
    const view = views.get(roomId);
    if (view) {
      if (syncSeq) bumpSyncCursors(view, { syncSeq });
      sysLine(view, text, !!isPriv, kind);
    }
  });

  socket.on('typing', ({ roomId, userId, username, isTyping }) => {
    const view = views.get(roomId);
    if (!view || !view.room?.isDm || userId === State.me.id) return;
    const prevTimer = view.typingTimers.get(userId);
    if (prevTimer) { clearTimeout(prevTimer); view.typingTimers.delete(userId); }
    if (isTyping) {
      view.typing.set(userId, username);
      view.typingTimers.set(userId, setTimeout(() => {
        view.typing.delete(userId);
        view.typingTimers.delete(userId);
        renderTyping(view);
      }, 4000));
    } else {
      view.typing.delete(userId);
    }
    renderTyping(view);
  });

  if (!window.__migChatSyncBound) {
    window.__migChatSyncBound = true;
    document.addEventListener('mik:ga-prefs-changed', applyGameFilterAllViews);
    setInterval(() => {
      if (!State.socket?.connected || !views.size) return;
      for (const [rid, v] of views.entries()) {
        State.socket.emit('room:sync', {
          roomId: rid,
          sinceSeq: v.lastSyncSeq || 0,
          sinceId: v.lastMsgId || 0,
        }, (ack) => {
          if (ack?.ok) applySyncPayload(rid, ack);
        });
      }
    }, 12000);
  }
}

function renderTyping(view) {
  if (!view.typingEl) return;
  if (!view.room?.isDm) {
    view.typingEl.textContent = '';
    return;
  }
  const names = [...view.typing.values()];
  view.typingEl.textContent = names.length
    ? `${names.slice(0, 3).join(', ')} ${names.length === 1 ? 'is' : 'are'} typing…`
    : '';
}
