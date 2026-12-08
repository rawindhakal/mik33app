import { $, el, esc } from './ui.js';

// A lightweight tab workspace. Pinned tabs (Home, Rooms) can't be closed.
// Room tabs keep their DOM alive while open so chat state persists when you
// switch away; other tabs re-render on each activation for fresh data.
export const Tabs = {
  list: [],
  active: null,
  blinking: new Set(),
  renderers: {},      // type -> fn(contentEl, tab)
  onClose: null,      // optional hook(tab) before a tab is removed

  init() {
    this.bar = $('#tabbar');
    this.area = $('#tabarea');
  },

  // Make a tab chip blink to signal a new message (cleared when activated).
  blink(id) {
    if (this.active === id || !this.has(id)) return;
    this.blinking.add(id);
    this.renderBar();
  },

  has(id) {
    return this.list.some((t) => t.id === id);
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

  activate(id) {
    const tab = this.list.find((t) => t.id === id);
    if (!tab) return;
    this.active = id;
    this.blinking.delete(id);
    for (const t of this.list) t._el.style.display = t.id === id ? '' : 'none';

    // Rooms keep their mounted DOM; everything else re-renders each visit.
    if (tab.type !== 'room' || !tab.mounted) {
      this.renderers[tab.type]?.(tab._el, tab);
      tab.mounted = true;
    }
    this.renderBar();
    this.syncRail(tab.type);
  },

  close(id) {
    const i = this.list.findIndex((t) => t.id === id);
    if (i === -1) return;
    const tab = this.list[i];
    if (tab.pinned) return;
    this.onClose?.(tab);
    tab._el.remove();
    this.list.splice(i, 1);
    if (this.active === id) {
      const next = this.list[i - 1] || this.list[this.list.length - 1];
      if (next) this.activate(next.id);
    }
    this.renderBar();
  },

  // Re-run the active tab's renderer (used after data changes).
  refresh(id = this.active) {
    const tab = this.list.find((t) => t.id === id);
    if (tab && tab.type !== 'room') this.renderers[tab.type]?.(tab._el, tab);
  },

  renderBar() {
    this.bar.innerHTML = this.list
      .map(
        (t) => `
      <div class="tab-chip ${t.id === this.active ? 'active' : ''} ${this.blinking.has(t.id) ? 'blink' : ''}" data-id="${esc(t.id)}">
        <span class="tc-icon">${esc(t.icon || '•')}</span>
        <span class="tc-title">${esc(t.title)}</span>
        ${t.pinned ? '' : `<span class="tc-close" data-close="${esc(t.id)}">✕</span>`}
      </div>`
      )
      .join('');
    this.bar.querySelectorAll('.tab-chip').forEach((chip) => {
      chip.onclick = (e) => {
        if (e.target.dataset.close) { this.close(e.target.dataset.close); return; }
        this.activate(chip.dataset.id);
      };
    });
    this.bar.querySelector('.tab-chip.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  },

  // Keep the icon rail highlight in sync with the active tab.
  syncRail(type) {
    document.querySelectorAll('.rail-btn[data-open]').forEach((b) =>
      b.classList.toggle('active', b.dataset.open === type)
    );
  },
};
