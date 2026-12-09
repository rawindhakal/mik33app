// Announcements Screen — exact match to Screenshot 18 in mig33 theme.
import { api } from '../api.js';
import { Tabs } from '../tabs.js';
import { $, esc, timeAgo } from '../ui.js';

export async function renderAnnouncements(root) {
  root.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="an-back">←</button>
          <h2>Announcements</h2>
          <button class="v2-sh-act" data-open-drawer title="Menu">☰</button>
        </div>
      </div>
      <div class="v2-page v2-sub-body" id="an-body"><div class="v2-empty">Loading announcements…</div></div>
    </div>
  `;
  $('#an-back', root).onclick = () => Tabs.goBack();

  try {
    const { announcements = [] } = await api.get('/community/announcements');
    const host = $('#an-body', root);
    if (!announcements.length) {
      host.innerHTML = '<div class="v2-card v2-empty">No announcements yet.</div>';
      return;
    }
    host.innerHTML = `<div class="v2-stack">
      ${announcements.map((a) => `
        <article class="v2-card v2-ann-card">
          <div class="v2-ann-head">
            <span class="v2-set-ic" style="background:var(--accent-soft);color:var(--accent)">${esc(a.icon || '📢')}</span>
            <div class="v2-ann-meta">
              <b>${esc(a.title)}</b>
              <small>Posted ${esc(timeAgo(a.created_at))}</small>
            </div>
          </div>
          <div class="v2-ann-body">${esc(a.body).replace(/\n/g, '<br/>')}</div>
        </article>`).join('')}
    </div>`;
  } catch (e) {
    $('#an-body', root).innerHTML = `<div class="v2-card v2-empty">${esc(e.message)}</div>`;
  }
}
