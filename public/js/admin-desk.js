// Two admin screens: the staff desk (Customer Support and country staff) and money waiting for a second admin.
export function deskViews({ api, $, $$, esc, toast }) {
  const host = () => $('#adm-content');
  const when = (s) => String(s || '').slice(0, 16).replace('T', ' ');
  const act = async (fn, again, done = 'Done') => {
    try { const r = await fn(); toast(r?.message || done, 'ok'); again(); } catch (e) { toast(e.message, 'err'); }
  };

  async function desk(query = '') {
    const d = await api.get('/admin/desk');
    const again = () => desk(query);
    const [{ users }, reports, tickets] = await Promise.all([
      api.get(`/admin/desk/users?q=${encodeURIComponent(query)}`),
      d.moderation ? api.get('/admin/desk/reports') : { items: [] },
      d.tickets ? api.get('/admin/desk/tickets') : { tickets: [] },
    ]);
    const button = (key, label, cls = 'ghost') => `<button type="button" class="btn-${cls} btn-sm" data-k="${key}">${label}</button>`;
    const actions = (u) => {
      if (!u.canAct) return '';
      if (d.tickets) return button(`reset:${u.id}`, 'Send password reset');
      return d.limits.kinds.map((k) => button(`${k}:${u.id}`, { warn: 'Warn', note: 'Note', restrict: 'Restrict', suspend: 'Suspend' }[k])).join('')
        + (d.appoint && ['user', 'country_mod'].includes(u.role) ? button(`mod:${u.id}`, u.role === 'country_mod' ? 'Remove moderator' : 'Make country moderator') : '');
    };

    host().innerHTML = `
      <div class="card" style="margin-bottom:14px"><b>${d.tickets ? 'Find an account' : `Members in ${esc(d.country || '— no country set —')}`}</b>
        <div class="flex" style="gap:6px;margin-top:8px"><input id="dk-q" value="${esc(query)}" placeholder="${d.tickets ? 'Username (3+ letters) or exact email' : 'Username'}" style="flex:1"/><button class="btn-primary btn-sm" id="dk-go">Search</button></div>
        ${users.map((u) => `<div class="row-between" style="padding:8px 0;border-top:1px solid var(--border);margin-top:8px;flex-wrap:wrap;gap:8px">
          <div><b>@${esc(u.username)}</b> <span class="muted">Level ${u.level} · ${esc(u.country || '—')} · joined ${esc(when(u.joined).slice(0, 10))}${u.email ? ` · ${esc(u.email)}${u.emailVerified ? ' ✓' : ''}` : ''}</span>
            ${u.banned ? '<span class="pill bad">suspended</span>' : ''}${u.restricted ? '<span class="pill bad">restricted</span>' : ''}</div>
          <div class="flex" style="gap:6px;flex-wrap:wrap">${actions(u)}</div></div>`).join('')}
      </div>
      ${d.moderation ? `<div class="card" style="margin-bottom:14px"><b>Reports</b>${reports.items.map((g, i) => `<div style="border-top:1px solid var(--border);margin-top:8px;padding-top:8px">
        <div><b>@${esc(g.author.username)}</b> · ${esc(g.kind)} ${g.urgent ? '<span class="pill bad">child safety</span>' : ''}</div><div class="sx-quote">${esc(g.preview || '')}</div>
        <div class="muted">${g.reports.map((r) => `${esc(r.reason)} (${esc(r.by)})`).join(', ')}</div>
        <div class="flex" style="gap:6px;margin-top:6px">${g.urgent ? '' : button(`r-dismiss:${i}`, 'Dismiss')}${['post', 'comment', 'story', 'event'].includes(g.kind) ? button(`r-remove:${i}`, 'Remove') : ''}${button(`r-warn:${i}`, 'Warn')}${d.limits.kinds.includes('suspend') ? button(`r-suspend:${i}`, 'Suspend 24h', 'danger') : ''}</div></div>`).join('') || '<div class="muted">Nothing waiting.</div>'}</div>` : ''}
      ${d.tickets ? `<div class="card"><b>Support requests</b>${tickets.tickets.map((t) => `<div style="border-top:1px solid var(--border);margin-top:8px;padding-top:8px">
        <div>${t.priority ? '⭐ ' : ''}<b>${esc(t.subject)}</b> · @${esc(t.username)} <span class="pill ${t.status === 'open' ? 'bad' : 'ok'}">${esc(t.status)}</span></div>
        ${t.messages.map((m) => `<div class="sx-quote ${m.staff ? 'sx-staff' : ''}"><b>${esc(m.by)}</b> ${esc(m.body)}</div>`).join('')}
        <textarea rows="2" maxlength="1500" data-reply="${t.id}" placeholder="Reply…" style="width:100%"></textarea>
        <div class="flex" style="gap:6px">${button(`reply:${t.id}`, 'Send reply', 'primary')}${button(`close:${t.id}`, 'Close request')}</div></div>`).join('') || '<div class="muted">Nothing waiting.</div>'}</div>` : ''}`;

    const search = () => desk($('#dk-q').value.trim());
    $('#dk-go').onclick = search;
    $('#dk-q').onkeydown = (e) => { if (e.key === 'Enter') search(); };
    $$('[data-k]', host()).forEach((b) => (b.onclick = () => {
      const [k, id] = b.dataset.k.split(':');
      if (k === 'reset') return act(() => api.post(`/admin/desk/users/${id}/send-reset`, {}), again, 'Reset code sent to their email');
      if (k === 'reply') return act(() => api.post(`/admin/desk/tickets/${id}/reply`, { body: $(`[data-reply="${id}"]`, host()).value }), again);
      if (k === 'close') return act(() => api.post(`/admin/desk/tickets/${id}/close`, {}), again);
      if (k === 'mod') return act(() => api.post(`/admin/desk/users/${id}/country-mod`, { on: b.textContent.startsWith('Make') }), again);
      if (k.startsWith('r-')) {
        const g = reports.items[Number(id)], action = k.slice(2);
        const reason = action === 'dismiss' ? '' : prompt('Reason:');
        if (reason === null) return null;
        return act(() => api.post('/admin/desk/reports/resolve', { kind: g.kind, targetId: g.targetId, action, reason, hours: 24 }), again);
      }
      const reason = prompt('Reason:');
      if (!reason) return null;
      let hours = 0;
      if (k === 'restrict' || k === 'suspend') {
        hours = Number(prompt(`How many hours? (up to ${d.limits.hours})`, '24'));
        if (!hours) return null;
      }
      return act(() => api.post(`/admin/desk/users/${id}/action`, { kind: k, reason, hours }), again);
    }));
  }

  async function approvals(isSuper) {
    const { items, over, me } = await api.get('/admin/approvals');
    host().innerHTML = `<div class="card" style="margin-bottom:14px"><b>Coins above ${over.toLocaleString()}, or to your own account, need a second admin.</b>
        <div class="muted">With no other admin who can approve, they go through at once and are written to the audit log.</div>
        ${isSuper ? `<div class="flex" style="gap:6px;margin-top:8px"><input id="ap-over" type="number" min="0" value="${over}" style="width:160px"/><button class="btn-ghost btn-sm" id="ap-save">Change the limit</button></div>` : ''}</div>
      ${items.map((r) => `<div class="card row-between" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
        <div><b>${esc(r.summary)}</b><div class="muted">Asked by @${esc(r.requester)} · ${esc(when(r.at))}${r.decidedBy ? ` · ${esc(r.status)} by @${esc(r.decidedBy)}` : ''}</div></div>
        ${r.status === 'waiting' ? `<div class="flex" style="gap:6px">${r.requestedBy === me || r.targetId === me ? '<span class="pill">waiting for another admin</span>' : `<button class="btn-primary btn-sm" data-ok="${r.id}">Approve</button>`}<button class="btn-ghost btn-sm" data-no="${r.id}">${r.requestedBy === me ? 'Withdraw' : 'Reject'}</button></div>` : `<span class="pill ${r.status === 'approved' ? 'ok' : 'bad'}">${esc(r.status)}</span>`}
      </div>`).join('') || '<div class="card muted">No requests yet.</div>'}`;
    const again = () => approvals(isSuper);
    $$('[data-ok]', host()).forEach((b) => (b.onclick = () => act(() => api.post(`/admin/approvals/${b.dataset.ok}`, { approve: true }), again, 'Approved')));
    $$('[data-no]', host()).forEach((b) => (b.onclick = () => act(() => api.post(`/admin/approvals/${b.dataset.no}`, { approve: false }), again, 'Rejected')));
    if ($('#ap-save')) $('#ap-save').onclick = () => act(() => api.post('/admin/approvals/threshold', { over: $('#ap-over').value }), again, 'Limit changed');
  }

  return { desk, approvals };
}
