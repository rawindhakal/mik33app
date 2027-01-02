// Trust & safety screens of the admin panel. admin-app.js hands in its helpers.
const DURATIONS = [[24, '1 day'], [72, '3 days'], [168, '7 days'], [720, '30 days']];
const WARNINGS = [
  'Please stop spamming.',
  'Abusive or insulting language is not allowed.',
  'Harassing other people is not allowed.',
  'Adult or violent content is not allowed.',
];
const when = (s) => String(s || '').slice(0, 16).replace('T', ' ');

export function safetyViews({ api, $, $$, esc, toast, has, openUser }) {
  const host = () => $('#adm-content');

  // One dialog for warn / suspend / ban / note, used by the queue and the user page.
  function ask(kind, username, done) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    const title = { warn: 'Warn', suspend: 'Suspend', ban: 'Ban permanently', note: 'Staff note on' }[kind];
    bg.innerHTML = `<div class="modal">
      <h3>${title} @${esc(username)}</h3>
      ${kind === 'suspend' ? `<div class="field"><label>For how long</label><select id="sx-hours">${DURATIONS.map(([h, l]) => `<option value="${h}">${l}</option>`).join('')}</select></div>` : ''}
      ${kind === 'warn' ? `<div class="sx-chips">${WARNINGS.map((w) => `<button class="btn-ghost btn-sm" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>` : ''}
      <div class="field"><label>${kind === 'note' ? 'Only staff see this' : kind === 'warn' ? 'The person receives this message' : 'Reason (the person sees it)'}</label>
        <textarea id="sx-reason" rows="3" maxlength="300"></textarea></div>
      <div class="flex"><button class="btn-ghost" id="sx-no" style="flex:1">Cancel</button>
        <button class="${kind === 'note' || kind === 'warn' ? 'btn-primary' : 'btn-danger'}" id="sx-yes" style="flex:1">Confirm</button></div>
    </div>`;
    $('#adm-modal').appendChild(bg);
    const close = () => bg.remove();
    bg.onclick = (e) => { if (e.target === bg) close(); };
    $('#sx-no', bg).onclick = close;
    $$('[data-w]', bg).forEach((c) => (c.onclick = () => { $('#sx-reason', bg).value = c.dataset.w; }));
    $('#sx-yes', bg).onclick = async () => {
      const btn = $('#sx-yes', bg);
      btn.disabled = true;
      try {
        await done({ reason: $('#sx-reason', bg).value.trim(), hours: Number($('#sx-hours', bg)?.value) || 0 });
        close();
      } catch (e) { btn.disabled = false; toast(e.message, 'err'); }
    };
    $('#sx-reason', bg).focus();
  }

  // --- Action Center --------------------------------------------------------------------------
  async function queue(view = 'open') {
    host().innerHTML = '<div class="muted">Loading…</div>';
    const data = await api.get(`/admin/queue?view=${view}`);
    const tabs = `<div class="card flex" style="margin-bottom:14px">
      <button class="${view === 'open' ? 'btn-primary' : 'btn-ghost'} btn-sm" data-v="open">Waiting</button>
      <button class="${view === 'history' ? 'btn-primary' : 'btn-ghost'} btn-sm" data-v="history">Handled</button>
      <span class="muted" style="margin-left:auto">${view === 'open' ? 'Reports on the same thing are grouped. The most reported come first.' : 'The last 100 handled reports.'}</span>
    </div>`;

    if (view === 'history') {
      host().innerHTML = `${tabs}<div class="tbl-wrap"><table>
        <thead><tr><th>Reported</th><th>Reason</th><th>By</th><th>When</th><th>Outcome</th></tr></thead>
        <tbody>${data.history.map((r) => `<tr>
          <td><span class="pill user">${esc(r.kind)}</span> <b>@${esc(r.author || '?')}</b><div class="muted sx-prev">${esc(r.preview || '')}</div></td>
          <td>${esc(r.reason)}</td><td>@${esc(r.reporterName)}</td><td class="muted">${esc(when(r.createdAt))}</td>
          <td><span class="pill ${r.status === 'removed' ? 'bad' : ''}">${r.status === 'removed' ? 'actioned' : 'dismissed'}</span></td>
        </tr>`).join('') || '<tr><td colspan="5" class="muted">Nothing handled yet.</td></tr>'}</tbody></table></div>`;
    } else {
      const items = data.items;
      host().innerHTML = `${tabs}${items.map((g, i) => `<div class="card sx-item" data-i="${i}">
        <div class="row-between" style="flex-wrap:wrap;gap:8px">
          <div>
            <span class="pill user">${g.kind === 'user' ? 'person' : esc(g.kind)}</span>
            <span class="pill ${g.reports.length > 1 ? 'bad' : ''}">${g.reports.length} report${g.reports.length > 1 ? 's' : ''}</span>
            ${g.author ? `<button class="sx-link" data-user="${g.author.id}">@${esc(g.author.username)}</button>` : '<b>(account gone)</b>'}
            ${g.author?.prior ? `<span class="pill bad">${g.author.prior} earlier action${g.author.prior > 1 ? 's' : ''}</span>` : ''}
            ${g.author?.banned ? '<span class="pill bad">already banned</span>' : ''}
          </div>
          <span class="muted">${esc(when(g.latest))}</span>
        </div>
        ${g.urgent ? '<div class="pill bad" style="margin-top:8px">Child safety: look at this first</div>' : ''}
        <div class="sx-quote">${esc(g.preview || '(no text)')}</div>
        <div class="muted sx-reasons">${g.reports.slice(0, 4).map((r) => `<div>@${esc(r.by)}: ${esc(r.reason)}${r.note && g.kind !== 'user' ? ` · ${esc(r.note)}` : g.kind === 'user' && r.note !== g.preview ? ` · ${esc(r.note)}` : ''}</div>`).join('')}</div>
        <div class="flex sx-acts">
          <button class="btn-ghost btn-sm" data-a="dismiss">Dismiss</button>
          ${['post', 'comment', 'story', 'event'].includes(g.kind) ? '<button class="btn-orange btn-sm" data-a="remove">Remove content</button>' : ''}
          ${g.author ? `<button class="btn-ghost btn-sm" data-a="warn">Warn${['post', 'comment', 'story', 'event'].includes(g.kind) ? ' + remove' : ''}</button>` : ''}
          ${g.author && has('users.ban') ? `<button class="btn-danger btn-sm" data-a="suspend">Suspend</button>
          <button class="btn-danger btn-sm" data-a="ban">Ban</button>` : ''}
        </div>
      </div>`).join('') || '<div class="card muted" style="text-align:center;padding:36px">All clear. Nothing is waiting.</div>'}`;

      $$('.sx-item', host()).forEach((card) => {
        const g = items[Number(card.dataset.i)];
        const send = async (action, extra = {}) => {
          await api.post('/admin/queue/resolve', { kind: g.kind, targetId: g.targetId, action, ...extra });
          toast('Done', 'ok');
          queue('open');
          badge();
        };
        $$('[data-a]', card).forEach((b) => (b.onclick = () => {
          const a = b.dataset.a;
          if (a === 'dismiss' || a === 'remove') send(a).catch((e) => toast(e.message, 'err'));
          else ask(a, g.author.username, (extra) => send(a, extra));
        }));
      });
    }
    $$('[data-v]', host()).forEach((b) => (b.onclick = () => queue(b.dataset.v)));
    $$('[data-user]', host()).forEach((b) => (b.onclick = () => openUser(Number(b.dataset.user))));
  }

  // --- Live monitor ---------------------------------------------------------------------------
  async function lives() {
    const { lives: list } = await api.get('/admin/lives');
    host().innerHTML = `
      <div class="card row-between" style="margin-bottom:14px">
        <span class="muted">Video goes straight between phones and is never recorded. To watch one, open it in the app.</span>
        <button class="btn-ghost btn-sm" id="lv-re">Refresh</button>
      </div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Host</th><th>Title</th><th>Guests</th><th>Watching</th><th>Gifts</th><th>Started</th><th></th></tr></thead>
        <tbody>${list.map((l) => `<tr>
          <td><button class="sx-link" data-user="${l.host.userId}">@${esc(l.host.username)}</button></td>
          <td>${esc(l.title || '—')}</td>
          <td>${l.publishers.slice(1).map((p) => `@${esc(p.username)}`).join(', ') || '—'}</td>
          <td>${l.viewers}<span class="muted"> · peak ${l.peak}</span></td>
          <td>${l.coins}</td>
          <td class="muted">${esc(new Date(l.startedAt).toLocaleTimeString())}</td>
          <td><button class="btn-danger btn-sm" data-end="${esc(l.id)}" data-name="${esc(l.host.username)}">End live</button></td>
        </tr>`).join('') || '<tr><td colspan="7" class="muted">Nobody is live right now.</td></tr>'}</tbody></table></div>`;
    $('#lv-re').onclick = lives;
    $$('[data-user]', host()).forEach((b) => (b.onclick = () => openUser(Number(b.dataset.user))));
    $$('[data-end]', host()).forEach((b) => (b.onclick = async () => {
      if (!confirm(`End @${b.dataset.name}'s live for everyone?`)) return;
      try { await api.post(`/admin/lives/${b.dataset.end}/end`, {}); toast('Live ended', 'ok'); lives(); badge(); }
      catch (e) { toast(e.message, 'err'); }
    }));
  }

  // --- Blocked words, shown on the Bans & Mutes page ------------------------------------------
  async function wordsCard() {
    if (!has('content.moderate')) return;
    const { words } = await api.get('/admin/automod/words');
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<h3 style="margin:0 0 4px">Blocked words (${words.length})</h3>
      <div class="muted" style="margin-bottom:8px">Added to AutoMod's own list, for chatrooms and live chat. Whole words or phrases, one per line, in any language.</div>
      <textarea id="bw-list" rows="6" style="width:100%">${esc(words.join('\n'))}</textarea>
      <button class="btn-primary btn-sm" id="bw-save" style="margin-top:8px">Save words</button>`;
    host().appendChild(card);
    $('#bw-save', card).onclick = async () => {
      try {
        const r = await api.put('/admin/automod/words', { words: $('#bw-list', card).value.split(/[\n,]/) });
        $('#bw-list', card).value = r.words.join('\n');
        card.querySelector('h3').textContent = `Blocked words (${r.words.length})`;
        toast('Saved', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  // --- Moderation history on a user's page ----------------------------------------------------
  async function recordSection(modal, userId, username) {
    if (!has('content.moderate')) return;
    const r = await api.get(`/admin/users/${userId}/record`);
    modal.querySelector('#sx-record')?.remove();
    const box = document.createElement('div');
    box.id = 'sx-record';
    box.className = 'card';
    box.style.cssText = 'margin:0 0 12px;padding:12px';
    box.innerHTML = `
      <div class="row-between" style="flex-wrap:wrap;gap:8px">
        <h4 style="margin:0">Moderation record <span class="muted">· reported ${r.reportsAgainst} time${r.reportsAgainst === 1 ? '' : 's'}</span></h4>
        <div class="flex" style="gap:6px;flex-wrap:wrap">
          <button class="btn-ghost btn-sm" data-k="note">Add note</button>
          <button class="btn-ghost btn-sm" data-k="warn">Warn</button>
          ${has('users.ban') ? '<button class="btn-orange btn-sm" data-k="shadow">Shadow mute</button><button class="btn-ghost btn-sm" data-k="devices">Block devices</button>' : ''}
          ${has('users.manage') ? '<button class="btn-ghost btn-sm" data-k="notice">Send message</button>' : ''}
          ${has('users.credit') ? '<button class="btn-ghost btn-sm" data-k="freeze">Freeze wallet</button>' : ''}
          ${has('users.ban') ? '<button class="btn-danger btn-sm" data-k="suspend">Suspend</button><button class="btn-danger btn-sm" data-k="ban">Ban</button><button class="btn-ok btn-sm" data-k="unban">Unban</button>' : ''}
        </div>
      </div>
      <div class="sx-log">
        ${r.sanctions.map((s) => `<div><span class="pill ${['ban', 'suspend'].includes(s.kind) ? 'bad' : s.kind === 'unban' ? 'ok' : ''}">${esc(s.kind)}${s.hours ? ` ${s.hours}h` : ''}</span> ${esc(s.reason || '')} <span class="muted">· ${esc(s.byName)} · ${esc(when(s.at))}</span></div>`).join('') || '<div class="muted">No warnings, suspensions or notes.</div>'}
        ${r.roomActions.map((a) => `<div><span class="pill user">room ${esc(a.action)}</span> ${esc(a.room || '')} ${esc(a.reason || '')} <span class="muted">· ${esc(a.actor || '')} · ${esc(when(a.at))}</span></div>`).join('')}
      </div>`;
    const first = modal.querySelector('.two-col') || modal.firstElementChild;
    first.parentNode.insertBefore(box, first);
    const send = async (kind, extra = {}) => {
      await api.post(`/admin/users/${userId}/sanction`, { kind, ...extra });
      toast('Done', 'ok');
      await recordSection(modal, userId, username);
      badge();
    };
    $$('[data-k]', box).forEach((b) => (b.onclick = () => {
      const k = b.dataset.k;
      const direct = {
        shadow: () => confirm(`Shadow mute @${username}? Only they will see their chat messages.`) && api.post(`/admin/users/${userId}/shadow`, { on: true }),
        devices: () => confirm(`Block @${username}'s devices from opening new accounts?`) && api.post(`/admin/users/${userId}/block-devices`, {}),
        notice: () => { const message = prompt(`Private message to @${username} from the mivoo team:`); return message?.trim() && api.post(`/admin/users/${userId}/notice`, { message }); },
        freeze: () => confirm(`Freeze @${username}'s wallet?`) && api.post(`/admin/users/${userId}/freeze`, { frozen: true }),
      }[k];
      if (direct) {
        Promise.resolve(direct()).then((r) => { if (r) { toast('Done', 'ok'); recordSection(modal, userId, username); } }).catch((e) => toast(e.message, 'err'));
        return;
      }
      if (k === 'unban') send(k).catch((e) => toast(e.message, 'err'));
      else ask(k, username, (extra) => send(k, extra));
    }));
  }

  // --- Waiting work: sidebar badges and the dashboard strip ------------------------------------
  async function badge() {
    let a;
    try { a = await api.get('/admin/attention'); } catch { return null; }
    const set = (id, n) => { const el = $(id); if (!el) return; el.textContent = n; el.classList.toggle('hidden', !n); };
    set('#nav-queue-cnt', a.reports + a.confessions);
    set('#nav-appeal-cnt', a.appeals);
    set('#nav-support-cnt', a.support);
    set('#nav-live-cnt', a.lives);
    return a;
  }

  async function attentionStrip(go) {
    const a = await badge();
    if (!a || !has('content.moderate')) return;
    const strip = document.createElement('div');
    strip.className = 'card sx-attn';
    const tile = (tab, n, label, hot) => `<button data-go="${tab}" class="${hot && n ? 'hot' : ''}"><b>${n}</b><span>${label}</span></button>`;
    strip.innerHTML = tile('queue', a.reports, 'reports waiting', true)
      + tile('lounge', a.confessions, 'reported confessions', true)
      + tile('appeals', a.appeals, 'appeals', true)
      + tile('support', a.support, 'support requests', true)
      + tile('lives', a.lives, 'live right now')
      + tile('moderation', a.suspended, 'suspended accounts');
    host().prepend(strip);
    $$('[data-go]', strip).forEach((b) => (b.onclick = () => go(b.dataset.go)));
  }

  return { queue, lives, wordsCard, recordSection, badge, attentionStrip };
}
