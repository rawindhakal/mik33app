import { api } from '../api.js';
import { State } from '../app.js';
import { $, $$, esc, avatarHtml, roleBadge, roleColorClass } from '../ui.js';

let container = null;
let tab = 'players';

export async function renderLeaderboard(root) {
  container = root;
  root.innerHTML = `
    <div class="view-head"><h2>🏆 Leaderboard</h2><span class="spacer"></span>
      <div class="pill-row">
        <button class="btn-ghost btn-sm" data-lb="players">⭐ Top Levels</button>
        <button class="btn-ghost btn-sm" data-lb="active">💬 Most Active</button>
        <button class="btn-ghost btn-sm" data-lb="games">🎮 Game Wins</button>
        <button class="btn-ghost btn-sm" data-lb="gifts">🎁 Top Gifters</button>
      </div>
    </div>
    <div class="view-body" id="lb-body"><div class="muted">Loading…</div></div>`;
  $$('[data-lb]', root).forEach((b) => (b.onclick = () => { tab = b.dataset.lb; paint(); }));
  paint();
}

async function paint() {
  $$('[data-lb]', container).forEach((b) => b.classList.toggle('active', b.dataset.lb === tab));
  const body = $('#lb-body', container);
  body.innerHTML = '<div class="muted">Loading…</div>';
  try {
    if (tab === 'players') {
      const { leaders } = await api.get('/users/board/leaderboard');
      body.innerHTML = leaders.map((u) =>
        row(u, `Level ${u.level}`, `${(u.xp ?? 0).toLocaleString()} XP${u.streak > 1 ? ` · 🔥 ${u.streak}d streak` : ''}`)
      ).join('') || '<div class="muted">No players yet.</div>';
    } else if (tab === 'active') {
      const { leaders } = await api.get('/users/board/active');
      body.innerHTML = leaders.map((u) =>
        row(u, `💬 ${(u.messages ?? 0).toLocaleString()} msgs`, `Level ${u.level}${u.streak > 0 ? ` · 🔥 ${u.streak}d streak` : ''}`)
      ).join('') || '<div class="muted">No active chatters yet.</div>';
    } else if (tab === 'games') {
      const { leaders } = await api.get('/users/board/games');
      body.innerHTML = leaders.length
        ? leaders.map((u) => row(u, `🏆 ${u.wins} wins`, `${u.games} games · ${u.winRate ?? 0}% win rate`)).join('')
        : '<div class="muted">No game winners yet — play ⚔️ Royale Battle, 🃏 LowCard, or 🎲 Dice!</div>';
    } else {
      const { senders, receivers } = await api.get('/users/board/gifts');
      const section = (title, rows, verb) => `
        <h3 style="margin:6px 0 8px">${title}</h3>
        ${rows.length ? rows.map((u) => row(u, `🎁 ${u.cnt} gift${u.cnt === 1 ? '' : 's'}`, `${verb} · Level ${u.level}`)).join('') : '<div class="muted">None yet.</div>'}`;
      body.innerHTML = `
        <div class="two-col" style="gap:18px">
          <div>${section('💝 Top Gift Senders', senders, 'Top sender')}</div>
          <div>${section('🏅 Top Gift Receivers', receivers, 'Most gifted')}</div>
        </div>`;
    }
  } catch (e) { body.innerHTML = `<div class="muted">${esc(e.message)}</div>`; }
}

function row(u, big, small) {
  const me = u.id === State.me.id;
  return `
    <div class="lb-row" style="${me ? 'border-color:var(--brand)' : ''}">
      <span class="lb-rank ${u.rank <= 3 ? 'top' : ''}">${u.rank <= 3 ? ['🥇','🥈','🥉'][u.rank-1] : u.rank}</span>
      ${avatarHtml(u.avatar, u.username, '', u.activeFrame)}
      <div style="flex:1;min-width:0">
        <div class="flex">${roleBadge(u)} <b class="clickable uname ${roleColorClass(u, State.me.id)}" data-viewuser="${u.id}">@${esc(u.username)}</b>
          <span class="dot ${State.online.has(u.id) ? 'on' : ''}"></span></div>
      </div>
      <div style="text-align:right">
        <div class="lvl-pill">${big}</div>
        <div class="muted" style="font-size:11px;margin-top:3px">${small}</div>
      </div>
    </div>`;
}
