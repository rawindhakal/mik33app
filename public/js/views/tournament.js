// Weekly room-vs-room tournament standings.
import { api } from '../api.js';
import { openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $$, esc } from '../ui.js';

export function timeLeft(iso) {
  const ms = Math.max(0, new Date(iso) - Date.now());
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  return d ? `${d}d ${h}h left` : `${h}h ${Math.floor((ms % 3600000) / 60000)}m left`;
}

export async function renderTournament(root) {
  root.innerHTML = '<div class="v2-page"><div class="v2-empty">Loading standings…</div></div>';
  let t;
  try { t = await api.get('/community/tournament'); }
  catch (e) { root.innerHTML = `<div class="v2-page"><div class="v2-empty">${esc(e.message)}</div></div>`; return; }
  const medal = (i) => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
  root.innerHTML = `
    <div class="v2-page">
      <div class="ui-bar"><button type="button" data-back aria-label="Back">←</button><h2>Room tournament</h2></div>
      <div class="v2-card nx-tour-hero">
        <b>Room vs Room</b><span>${esc(timeLeft(t.endsAt))}</span>
        <p>Play games in a room to score for it: 1 point a round, 2 more for a win (up to 60 a day per room).
          Each player with ${t.minPoints}+ points in a top-3 room gets ${t.prizes.map((p) => p.toLocaleString()).join(' / ')} 💳.</p>
      </div>
      ${t.rooms.map((r, i) => {
        const mine = t.mine.find((m) => m.roomId === r.roomId);
        return `<button class="v2-card nx-tour-row ${mine ? 'mine' : ''}" data-room="${r.roomId}">
          <span class="nx-tour-rank">${medal(i)}</span>
          <span class="nx-tour-info"><b>${esc(r.icon || '💬')} ${esc(r.name)}</b>
            <small>${r.players} players · ${r.top.map((p) => esc(p.username)).join(', ')}${mine ? ` · you: ${mine.points}` : ''}</small></span>
          <span class="nx-tour-pts">${r.points}</span></button>`;
      }).join('') || '<div class="v2-card v2-empty">No points yet this week. Start a game in any public room.</div>'}
      ${t.lastWeek.length ? `<div class="v2-card"><b>Last week</b>${t.lastWeek.map((r, i) => `<div>${medal(i)} ${esc(r.name)} · ${r.points} pts</div>`).join('')}</div>` : ''}
    </div>`;
  $$('[data-back]', root).forEach((b) => (b.onclick = () => Tabs.goBack()));
  $$('[data-room]', root).forEach((b) => (b.onclick = () => {
    const r = t.rooms.find((x) => x.roomId === Number(b.dataset.room));
    openRoomTab({ id: r.roomId, name: r.name, icon: r.icon });
  }));
}
