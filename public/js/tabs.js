import { icon } from './icons.js';
import { $, esc, nameClass } from './ui.js';

const PRIMARY_TYPES = new Set(['hub', 'home', 'rooms', 'chats', 'wallet', 'profile']);
const TITLES = { hub: 'mivoo', home: 'Friends', rooms: 'Rooms', chats: 'Chats', wallet: 'Wallet', profile: 'Me' };

// Workspace manager supporting:
// - 4 Primary Pill Tabs (Home, Friends, Chatrooms, Chats) with curved mivoo header
// - Secondary full-screen views (Notifications, Settings, Leaderboards, Contests, etc.) with ← Back curved header
// - Persistent live Chatroom / DM panes that NEVER unmount while open!
export const Tabs = {
  list: [],
  active: null,
  lastPrimary: 'hub',
  historyStack: [],
  blinking: new Set(),
  renderers: {},
  onClose: null,

  // Last time each chat (room tab or friend DM) saw a message or was opened, kept on the device
  // so Chats can list the most recent conversation first.
  _recent: null,
  recentMap() {
    if (!this._recent) { try { this._recent = JSON.parse(localStorage.getItem('mig33_chat_recent') || '{}'); } catch { this._recent = {}; } }
    return this._recent;
  },
  touch(key, at = Date.now()) {
    if (!key) return;
    const m = this.recentMap();
    m[key] = at;
    const keys = Object.keys(m);
    if (keys.length > 300) keys.sort((a, b) => m[a] - m[b]).slice(0, keys.length - 300).forEach((k) => delete m[k]);
    try { localStorage.setItem('mig33_chat_recent', JSON.stringify(m)); } catch { /* full */ }
  },
  lastTouch(key) { return this.recentMap()[key] || 0; },

  init() {
    this.bar = $('#tabbar');
    this.area = $('#tabarea');
  },

  blink(id) {
    if (this.active === id || !this.has(id)) return;
    this.blinking.add(id);
    this.renderBar();
    this.syncOpenRoomsDot();
  },

  has(id) {
    return this.list.some((t) => t.id === id);
  },

  openRooms() {
    return this.list.filter((t) => t.type === 'room');
  },

  switchAdjacentRoom(delta) {
    const rooms = this.openRooms();
    if (rooms.length < 2) return false;
    const idx = rooms.findIndex((t) => t.id === this.active);
    if (idx < 0) return false;
    const nextIdx = (idx + delta + rooms.length) % rooms.length;
    this.activate(rooms[nextIdx].id, { fromBack: true });
    return true;
  },

  open(tab, { activate = true } = {}) {
    if (this.has(tab.id)) return activate ? this.activate(tab.id) : undefined;
    if (tab.type === 'room') this.touch(tab.id);
    tab.mounted = false;
    const content = document.createElement('div');
    content.className = 'tabpane';
    content.dataset.tab = tab.id;
    content.style.display = 'none';
    this.area.appendChild(content);
    tab._el = content;
    this.list.push(tab);
    this.renderBar();
    if (activate) return this.activate(tab.id);
    // opened in the background: build it now so new messages land in it, stay where we are
    this.renderers[tab.type]?.(content, tab);
    tab.mounted = true;
    this.renderBar();
    this.syncOpenRoomsDot();
  },

  activate(id, { fromBack = false } = {}) {
    const tab = this.list.find((t) => t.id === id);
    if (!tab) return;
    if (!fromBack && this.active && this.active !== id) {
      this.historyStack.push(this.active);
      if (this.historyStack.length > 20) this.historyStack.shift();
    }
    this.active = id;
    if (PRIMARY_TYPES.has(tab.type)) this.lastPrimary = tab.id;
    this.blinking.delete(id);
    for (const t of this.list) t._el.style.display = t.id === id ? '' : 'none';

    if (tab.loading) {
      tab._el.innerHTML = '<div class="room-loading"><span class="room-loading-dot"></span>Opening chat…</div>';
    } else if (tab.type !== 'room' || !tab.mounted) {
      this.renderers[tab.type]?.(tab._el, tab);
      tab.mounted = true;
    }
    this.syncChrome(tab);
    this.renderBar();
    this.syncOpenRoomsDot();
  },

  goBack() {
    while (this.historyStack.length) {
      const prev = this.historyStack.pop();
      if (prev !== this.active && this.has(prev)) {
        return this.activate(prev, { fromBack: true });
      }
    }
    this.activate(this.lastPrimary || 'hub', { fromBack: true });
  },

  close(id) {
    const i = this.list.findIndex((t) => t.id === id);
    if (i === -1) return;
    const tab = this.list[i];
    if (tab.pinned) return;
    this.onClose?.(tab);
    tab._el.remove();
    this.list.splice(i, 1);
    this.blinking.delete(id);
    if (this.active === id) {
      const openRoom = this.list.find((t) => t.type === 'room');
      if (tab.type === 'room' && openRoom) this.activate(openRoom.id, { fromBack: true });
      else this.activate(this.lastPrimary || 'chats', { fromBack: true });
    }
    this.renderBar();
    this.syncOpenRoomsDot();
  },

  refresh(id = this.active) {
    const tab = this.list.find((t) => t.id === id);
    if (tab && tab.type !== 'room') this.renderers[tab.type]?.(tab._el, tab);
  },

  syncChrome(tab) {
    const shellHeader = $('#shell-header');
    const isPrimary = PRIMARY_TYPES.has(tab.type);
    const showShell = isPrimary || tab.type === 'room';
    if (shellHeader) shellHeader.classList.toggle('hidden', !showShell);

    const inRoom = tab.type === 'room';
    document.querySelector('#app')?.classList.toggle('in-room', inRoom);
    document.querySelector('#app')?.classList.toggle('on-sub', !showShell);
    const title = $('#shell-title');
    if (title) title.textContent = TITLES[tab.type] || '';
    // Friends lives inside the Chats tab.
    const section = tab.type === 'home' ? 'chats' : tab.type;
    $('#shell-seg')?.classList.toggle('hidden', section !== 'chats');
    document.querySelectorAll('[data-seg]').forEach((b) => b.classList.toggle('on', b.dataset.seg === tab.type));

    // Highlight the active section in the bottom bar
    document.querySelectorAll('.spn-btn[data-primary]').forEach((b) => {
      b.classList.toggle('active', b.dataset.primary === section);
    });
    document.querySelectorAll('[data-pill-room]').forEach((b) => {
      b.classList.toggle('active', b.dataset.pillRoom === tab.id);
    });
    document.querySelector('.spn-room-pill:has(.spn-rp-main.active), .spn-room-pill.active')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });

    // Legacy #tabbar stays hidden; open rooms live horizontally inside #shell-open-pills.
    if (this.bar) {
      this.bar.classList.add('hidden');
    }
  },

  syncOpenRoomsDot() {
    const dot = $('#chats-open-dot');
    if (!dot) return;
    const hasOpen = this.openRooms().length > 0 || this.blinking.size > 0;
    dot.classList.toggle('hidden', !hasOpen);
    dot.classList.toggle('blink', this.blinking.size > 0);
  },

  renderBar() {
    if (this.bar) this.bar.classList.add('hidden');
    // the header strip plus the copies under the title bar of other panels
    document.querySelectorAll('#shell-open-pills, .sub-rooms-strip').forEach((s) => this.fillStrip(s));
  },

  // Panels with their own title bar (Settings, Notifications, Store...) get the open chats under it.
  mountStrip(bar) {
    const tab = this.list.find((t) => t.id === bar.closest('.tabpane')?.dataset.tab);
    if (!tab || tab.type === 'room' || PRIMARY_TYPES.has(tab.type)) return;
    const header = bar.closest('.v2-sub-header') || bar;
    const inside = header.classList.contains('v2-sub-header');
    const holder = inside ? header : header.parentElement;
    if (holder.querySelector(':scope > .sub-rooms-strip')) return;
    const strip = document.createElement('div');
    strip.className = 'spn-rooms-strip sub-rooms-strip';
    header.insertAdjacentElement(inside ? 'beforeend' : 'afterend', strip);
    this.fillStrip(strip);
  },

  fillStrip(strip) {
    const rooms = this.openRooms();
    strip.classList.toggle('hidden', !rooms.length);
    strip.innerHTML = rooms
      .map(
        (t) => `
        <div class="spn-room-pill ${t.id === this.active ? 'active' : ''} ${this.blinking.has(t.id) ? 'blink' : ''}">
          <button type="button" class="spn-rp-main" data-pill-room="${esc(t.id)}" title="${esc(t.title)}">
            <span class="spn-rp-ic">${!t.icon || t.icon === '💬' ? icon('rooms', 15) : t.icon === '✉️' ? icon('chats', 15) : esc(t.icon)}</span>
            <span class="spn-rp-name ${t.icon === '✉️' ? nameClass({ username: t.title.replace(/^@/, '') }) : ''}">${esc(t.title)}</span>
          </button>
          <button type="button" class="spn-rp-x" data-close-pill="${esc(t.id)}" aria-label="Close ${esc(t.title)}">✕</button>
        </div>`
      )
      .join('');
    strip.querySelectorAll('[data-pill-room]').forEach((btn) => {
      btn.onclick = () => this.activate(btn.dataset.pillRoom);
    });
    strip.querySelectorAll('[data-close-pill]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.close(btn.dataset.closePill);
      };
    });
    strip.querySelector('.spn-room-pill.active')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  },

  syncRail() {},
};
