import { $, esc } from './ui.js';

const PRIMARY_TYPES = new Set(['hub', 'home', 'rooms', 'chats']);

// Workspace manager supporting:
// - 4 Primary Pill Tabs (Home, Friends, Chatrooms, Chats) with curved mig33 header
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

  open(tab) {
    if (this.has(tab.id)) return this.activate(tab.id);
    tab.mounted = false;
    const content = document.createElement('div');
    content.className = 'tabpane';
    content.dataset.tab = tab.id;
    content.style.display = 'none';
    this.area.appendChild(content);
    tab._el = content;
    this.list.push(tab);
    this.renderBar();
    this.activate(tab.id);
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

    if (tab.type !== 'room' || !tab.mounted) {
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
    if (shellHeader) shellHeader.classList.toggle('hidden', !isPrimary);

    // Highlight active primary pill tab
    document.querySelectorAll('.spn-btn[data-primary]').forEach((b) => {
      b.classList.toggle('active', b.dataset.primary === tab.type);
    });

    // Show compact room tab switcher strip ONLY when viewing an open chatroom
    if (this.bar) {
      this.bar.classList.toggle('hidden', tab.type !== 'room');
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
    if (!this.bar) return;
    const rooms = this.openRooms();
    this.bar.innerHTML =
      `<button class="tab-back-btn" id="tab-back-chats" title="Back to Chats">←</button>` +
      rooms
        .map(
          (t) => `
        <div class="tab-chip ${t.id === this.active ? 'active' : ''} ${this.blinking.has(t.id) ? 'blink' : ''}" data-id="${esc(t.id)}">
          <span class="tc-icon">${esc(t.icon || '💬')}</span>
          <span class="tc-title">${esc(t.title)}</span>
          <span class="tc-close" data-close="${esc(t.id)}">✕</span>
        </div>`
        )
        .join('');
    const backBtn = $('#tab-back-chats', this.bar);
    if (backBtn) backBtn.onclick = () => this.activate('chats');
    this.bar.querySelectorAll('.tab-chip').forEach((chip) => {
      chip.onclick = (e) => {
        if (e.target.dataset.close) { this.close(e.target.dataset.close); return; }
        this.activate(chip.dataset.id);
      };
    });
    this.bar.querySelector('.tab-chip.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  },

  syncRail() {},
};
