// Screens for the platform tools: appeals, support, media, chat controls, events, merchants,
// wallets, ban evasion, schedule, growth, platform settings and two-step sign-in.
const when = (s) => (typeof s === 'number' ? new Date(s).toLocaleString() : String(s || '').slice(0, 16).replace('T', ' '));

export function opsViews({ api, $, $$, esc, toast, has, openUser, download }) {
  const host = () => $('#adm-content');
  const paint = (html) => { host().innerHTML = html; };
  const table = (heads, rows, empty) => `<div class="tbl-wrap"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('') || `<tr><td colspan="${heads.length}" class="muted">${empty}</td></tr>`}</tbody></table></div>`;
  const card = (title, body, note = '') => `<div class="card" style="margin-bottom:14px"><h3 style="margin:0 0 6px">${title}</h3>${note ? `<div class="muted" style="margin-bottom:10px">${note}</div>` : ''}${body}</div>`;
  const who = (id, name) => `<button class="sx-link" data-user="${id}">@${esc(name)}</button>`;
  const btn = (key, label, kind = 'ghost') => `<button class="btn-${kind} btn-sm" data-k="${key}">${label}</button>`;
  const check = (id, label, on) => `<label class="sx-check"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}/> ${label}</label>`;

  // Wire every [data-k="name:arg"] button, and every username, after painting.
  function wire(actions, again) {
    $$('[data-user]', host()).forEach((b) => (b.onclick = () => openUser(Number(b.dataset.user), b.textContent.replace('@', ''))));
    $$('[data-k]', host()).forEach((b) => (b.onclick = async () => {
      const [name, ...rest] = b.dataset.k.split(':');
      b.disabled = true;
      try {
        const done = await actions[name](rest.join(':'), b);
        if (done !== false) { toast('Done', 'ok'); await again(); }
      } catch (e) { toast(e.message, 'err'); }
      b.disabled = false;
    }));
  }

  async function appeals() {
    const { appeals: list } = await api.get('/admin/appeals');
    paint(list.map((a) => `<div class="card sx-item">
      <div class="row-between"><div>${who(a.userId, a.username)} <span class="pill ${a.status === 'open' ? 'bad' : ''}">${esc(a.status)}</span></div><span class="muted">${esc(when(a.at))}</span></div>
      <div class="muted" style="margin-top:6px">Banned for: ${esc(a.banReason || '—')}</div>
      <div class="sx-quote">${esc(a.body)}</div>
      ${a.status === 'open' ? `<div class="flex sx-acts">${btn(`accept:${a.id}`, 'Accept and unban', 'ok')}${btn(`reject:${a.id}`, 'Decline', 'danger')}</div>`
        : `<div class="muted">${esc(a.byName)}${a.reply ? `: ${esc(a.reply)}` : ''}</div>`}
    </div>`).join('') || '<div class="card muted" style="text-align:center;padding:36px">No appeals.</div>');
    wire({
      accept: (id) => (confirm('Unban this account?') ? api.post(`/admin/appeals/${id}`, { accept: true }) : false),
      reject: (id) => { const reply = prompt('Note for the record (optional):', ''); return reply === null ? false : api.post(`/admin/appeals/${id}`, { accept: false, reply }); },
    }, appeals);
  }

  async function support(status = 'open') {
    const { tickets } = await api.get(`/admin/support?status=${status}`);
    paint(`<div class="card flex" style="margin-bottom:14px">${btn('view:open', 'Waiting', status === 'open' ? 'primary' : 'ghost')}${btn('view:closed', 'Closed', status === 'closed' ? 'primary' : 'ghost')}</div>
      ${tickets.map((t) => `<div class="card sx-item">
        <div class="row-between"><div>${t.priority ? '⭐ ' : ''}<b>${esc(t.subject)}</b> · ${who(t.user_id, t.username)} <span class="pill ${t.status === 'open' ? 'bad' : 'ok'}">${esc(t.status)}</span></div><span class="muted">${esc(when(t.updated_at))}</span></div>
        ${t.messages.map((m) => `<div class="sx-quote ${m.staff ? 'sx-staff' : ''}"><b>${esc(m.by)}</b> ${esc(m.body)}</div>`).join('')}
        ${status === 'open' ? `<textarea rows="2" maxlength="1500" data-reply="${t.id}" placeholder="Reply…" style="width:100%"></textarea>
        <div class="flex sx-acts">${btn(`reply:${t.id}`, 'Send reply', 'primary')}${btn(`close:${t.id}`, 'Close request')}</div>` : ''}
      </div>`).join('') || '<div class="card muted" style="text-align:center;padding:36px">Nothing waiting.</div>'}`);
    $$('[data-k^="view:"]', host()).forEach((b) => (b.onclick = () => support(b.dataset.k.slice(5))));
    const again = () => support(status);
    $$('[data-user]', host()).forEach((b) => (b.onclick = () => openUser(Number(b.dataset.user), b.textContent.replace('@', ''))));
    $$('[data-k^="reply:"],[data-k^="close:"]', host()).forEach((b) => (b.onclick = async () => {
      const [k, id] = b.dataset.k.split(':');
      try {
        if (k === 'reply') await api.post(`/admin/support/${id}`, { body: $(`[data-reply="${id}"]`, host()).value });
        else await api.post(`/admin/support/${id}/close`, {});
        toast('Done', 'ok'); again();
      } catch (e) { toast(e.message, 'err'); }
    }));
  }

  async function media(kind = 'post') {
    const { items } = await api.get(`/admin/media?kind=${kind}`);
    paint(`<div class="card flex" style="margin-bottom:14px">${[['post', 'Posts'], ['story', 'Stories'], ['chat', 'Chat photos'], ['avatar', 'Profile photos']]
      .map(([k, l]) => btn(`view:${k}`, l, k === kind ? 'primary' : 'ghost')).join('')}</div>
      <div class="sx-grid">${items.map((m) => `<figure class="card">
        ${m.video ? `<video src="${esc(m.video)}" controls preload="metadata"></video>` : `<a href="${esc(m.image)}" target="_blank" rel="noopener"><img src="${esc(m.image)}" alt="" loading="lazy"/></a>`}
        <figcaption>${who(m.userId, m.username)}<span class="muted">${esc(when(m.at))}</span>${btn(`rm:${m.id}`, 'Remove', 'danger')}</figcaption>
      </figure>`).join('') || '<div class="card muted">No uploads here.</div>'}</div>`);
    wire({ rm: (id) => (confirm('Remove this for everyone? The file is deleted.') ? api.post('/admin/media/remove', { kind, id: Number(id) }) : false) }, () => media(kind));
    $$('[data-k^="view:"]', host()).forEach((b) => (b.onclick = () => media(b.dataset.k.slice(5))));
  }

  async function chatControls() {
    const d = await api.get('/admin/chat-controls');
    paint(`${has('settings.edit') ? card('Rules for everyone', `
        <div class="field"><label>Links allowed from level (0 = everyone)</label><input id="cc-level" type="number" min="0" value="${d.linkMinLevel}"/></div>
        <div class="field"><label>Blocked web addresses, one per line</label><textarea id="cc-dom" rows="4" placeholder="bad-site.com">${esc(d.domains.join('\n'))}</textarea></div>
        <div class="field"><label>Hide a post or story after this many reports (0 = never)</label><input id="cc-hide" type="number" min="0" value="${d.autoHide}"/></div>
        ${btn('rules', 'Save rules', 'primary')}`) : ''}
      ${table(['Room', 'Slow mode', 'Locked', ''], d.rooms.map((r) => `<tr>
        <td>${esc(r.icon || '')} ${esc(r.name)}</td>
        <td><select data-slow="${r.id}">${[[0, 'Off'], [5, '5s'], [15, '15s'], [30, '30s'], [60, '1 min'], [300, '5 min']].map(([v, l]) => `<option value="${v}" ${r.slow === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
        <td><input type="checkbox" data-lock="${r.id}" ${r.locked ? 'checked' : ''} aria-label="Locked"/></td>
        <td>${btn(`room:${r.id}`, 'Save')}</td></tr>`), 'No rooms.')}`);
    wire({
      rules: () => api.post('/admin/chat-controls/rules', { linkMinLevel: $('#cc-level').value, autoHide: $('#cc-hide').value, domains: $('#cc-dom').value.split(/[\n,]/) }),
      room: (id) => api.post(`/admin/chat-controls/rooms/${id}`, { slow: $(`[data-slow="${id}"]`).value, locked: $(`[data-lock="${id}"]`).checked }),
    }, chatControls);
  }

  async function events() {
    const { events: list } = await api.get('/admin/events');
    paint(table(['Event', 'Organizer', 'Starts', 'Sold', 'Takings', 'State', ''], list.map((e) => `<tr>
      <td><b>${esc(e.title)}</b><div class="muted">${esc(e.city || '')}</div></td><td>@${esc(e.organizer || '?')}</td><td class="muted">${esc(when(e.startsAt))}</td>
      <td>${e.sold}/${e.capacity}</td><td>${e.takings}</td>
      <td><span class="pill ${e.status === 'cancelled' ? 'bad' : 'ok'}">${esc(e.status)}</span>${e.hidden ? ' <span class="pill bad">hidden</span>' : ''}</td>
      <td class="flex">${btn(`hide:${e.id}:${e.hidden ? 0 : 1}`, e.hidden ? 'Show' : 'Hide')}${e.status === 'published' && has('users.credit') ? btn(`cancel:${e.id}`, 'Cancel + refund', 'danger') : ''}</td></tr>`), 'No events yet.'));
    wire({
      hide: (arg) => { const [id, v] = arg.split(':'); return api.post(`/admin/events/${id}/hide`, { hidden: v === '1' }); },
      cancel: (id) => (confirm('Cancel this event and refund every ticket?') ? api.post(`/admin/events/${id}/cancel`, {}) : false),
    }, events);
  }

  async function merchants() {
    const { merchants: list } = await api.get('/admin/merchants');
    paint(table(['Merchant', 'Level', 'Items', 'Sales', 'Earned', ''], list.map((m) => `<tr>
      <td>${who(m.id, m.username)} ${m.blocked ? '<span class="pill bad">suspended</span>' : ''}</td><td>${m.level}</td><td>${m.items}</td><td>${m.sales}</td><td>${m.earned}</td>
      <td>${m.blocked ? btn(`set:${m.id}:1`, 'Restore', 'ok') : btn(`set:${m.id}:0`, 'Suspend', 'danger')}</td></tr>`), 'No merchants yet.'));
    wire({ set: (arg) => { const [id, v] = arg.split(':'); return api.post(`/admin/merchants/${id}`, { active: v === '1' }); } }, merchants);
  }

  async function wallets() {
    const d = await api.get('/admin/fraud');
    const freeze = (u) => btn(`freeze:${u.userId}:${u.frozen ? 0 : 1}`, u.frozen ? 'Unfreeze' : 'Freeze wallet', u.frozen ? 'ok' : 'danger');
    paint(card('Frozen wallets', table(['User', ''], d.frozen.map((u) => `<tr><td>${who(u.userId, u.username)}</td><td>${freeze(u)}</td></tr>`), 'None.'))
      + card('Receiving from many people (last 24 hours)', table(['User', 'Senders', 'Total', ''], d.collectors.map((u) => `<tr><td>${who(u.userId, u.username)}</td><td>${u.senders}</td><td>${u.total}</td><td>${freeze(u)}</td></tr>`), 'Nothing unusual.'))
      + card(`Large transfers (${d.threshold}+, last 7 days)`, table(['From', 'To', 'Amount', 'Type', 'When', ''], d.large.map((r) => `<tr>
        <td>${who(r.from.userId, r.from.username)}</td><td>${who(r.to.userId, r.to.username)}</td><td><b>${r.amount}</b></td><td>${esc(r.type)}</td><td class="muted">${esc(when(r.at))}</td><td>${freeze(r.to)}</td></tr>`), 'None.'),
      'A frozen wallet can still receive, but cannot send or spend.'));
    wire({ freeze: (arg) => { const [id, v] = arg.split(':'); return api.post(`/admin/users/${id}/freeze`, { frozen: v === '1' }); } }, wallets);
  }

  async function evasion() {
    const d = await api.get('/admin/evasion');
    const accounts = (g) => g.accounts.map((a) => `${who(a.id, a.username)}${a.banned ? ' <span class="pill bad">banned</span>' : ''}`).join(' · ');
    paint(card('Shadow muted', `<div class="flex" style="margin-bottom:10px"><input id="ev-name" placeholder="@username"/>${btn('add', 'Shadow mute', 'orange')}</div>
        ${table(['User', ''], d.shadow.map((u) => `<tr><td>${who(u.id, u.username)}</td><td>${btn(`unshadow:${u.id}`, 'Lift')}</td></tr>`), 'Nobody.')}`,
      'They see their own messages; nobody else does.')
      + card('Accounts sharing a phone or browser', table(['Accounts'], d.devices.map((g) => `<tr><td>${accounts(g)}</td></tr>`), 'None found.'))
      + card('Three or more sign-ups from one network', table(['Address', 'Accounts'], d.addresses.map((g) => `<tr><td><code>${esc(g.value)}</code></td><td>${accounts(g)}</td></tr>`), 'None found.'),
        'A shared network is normal for families, schools and mobile carriers.')
      + card('Blocked from making new accounts', table(['Type', 'Value', 'Because of', 'By', ''], d.blocked.map((b) => `<tr>
        <td><span class="pill">${esc(b.kind)}</span></td><td><code>${esc(b.value.slice(0, 24))}</code></td><td>@${esc(b.username || '?')}</td><td>${esc(b.byName)}</td><td>${btn(`unblock:${b.id}`, 'Remove')}</td></tr>`), 'Nothing blocked.'),
        'Block a banned person’s devices from their user page.'));
    wire({
      add: () => api.post('/admin/shadow', { username: $('#ev-name').value }),
      unshadow: (id) => api.post(`/admin/users/${id}/shadow`, { on: false }),
      unblock: (id) => api.post(`/admin/blocked-ids/${id}/remove`, {}),
    }, evasion);
  }

  async function schedule() {
    const { items } = await api.get('/admin/schedule');
    const e = await api.get('/admin/nudges');
    paint(card('Automatic notifications', `
        ${check('en-live', 'Tell followers when someone goes live', e.live)}
        ${check('en-posts', 'Send “posts you may like” to people who are away', e.posts)}
        <div class="flex"><div class="field" style="flex:1"><label>At most per person per day (1–4)</label><input id="en-day" type="number" min="1" max="4" value="${e.perDay}"/></div>
        <div class="field" style="flex:1"><label>Only after this many hours away</label><input id="en-idle" type="number" min="1" max="72" value="${e.idleHours}"/></div></div>
        ${btn('engage', 'Save', 'primary')}`, `Last 7 days: ${e.sent} suggestions sent, ${e.opened} opened. Sent only between 9 am and 9 pm where the person is.`)
      + card('New scheduled announcement', `
        <div class="field"><label>Title</label><input id="sc-title" maxlength="80"/></div>
        <div class="field"><label>Message</label><textarea id="sc-body" rows="3" maxlength="300"></textarea></div>
        <div class="field"><label>Send at (your time)</label><input id="sc-at" type="datetime-local"/></div>
        <div class="flex"><div class="field" style="flex:1"><label>Only this country (optional)</label><input id="sc-country" placeholder="Nepal"/></div>
        <div class="field" style="flex:1"><label>Minimum level</label><input id="sc-level" type="number" min="0" value="0"/></div></div>
        ${btn('add', 'Schedule', 'primary')}`, 'Sent as an alert and push notification.')
      + table(['Send at', 'Message', 'Audience', 'State', ''], items.map((p) => `<tr><td class="muted">${esc(when(p.send_at))}</td><td><b>${esc(p.title)}</b><div class="muted">${esc(p.body)}</div></td>
        <td>${esc(p.country || 'Everyone')}${p.min_level ? ` · level ${p.min_level}+` : ''}</td><td><span class="pill">${esc(p.status)}${p.status === 'sent' ? ` to ${p.sent}` : ''}</span></td>
        <td>${p.status === 'waiting' ? btn(`cancel:${p.id}`, 'Cancel', 'danger') : ''}</td></tr>`), 'Nothing scheduled.'));
    wire({
      engage: () => api.post('/admin/nudges', { live: $('#en-live').checked, posts: $('#en-posts').checked, perDay: $('#en-day').value, idleHours: $('#en-idle').value }),
      add: () => api.post('/admin/schedule', { title: $('#sc-title').value, body: $('#sc-body').value, sendAt: new Date($('#sc-at').value).getTime(), country: $('#sc-country').value, minLevel: $('#sc-level').value }),
      cancel: (id) => api.post(`/admin/schedule/${id}/cancel`, {}),
    }, schedule);
  }

  async function growth() {
    const g = await api.get('/admin/growth');
    const bars = (key, label) => {
      const max = Math.max(1, ...g.days.map((d) => d[key]));
      return card(label, `<div class="sx-bars">${g.days.map((d) => `<i style="height:${Math.max(2, (d[key] / max) * 100)}%" title="${d.day}: ${d[key]}"></i>`).join('')}</div>
        <div class="row-between muted"><span>${g.days[0].day}</span><span>today: ${g.days.at(-1)[key]} · highest: ${max}</span></div>`);
    };
    const pct = (r) => (r.joined ? `${Math.round((r.returned / r.joined) * 100)}% (${r.returned} of ${r.joined})` : 'Not enough data yet');
    paint(`<div class="card flex" style="margin-bottom:14px">${has('audience.export') ? btn('csv', 'Download CSV', 'primary') : ''}<span class="muted">Last 30 days, bots not counted.</span></div>
      <div class="sx-attn card"><button><b>${pct(g.day1)}</b><span>came back the next day</span></button><button><b>${pct(g.day7)}</b><span>came back after a week</span></button></div>
      ${bars('active', 'Active people per day')}${bars('signups', 'New accounts per day')}${bars('messages', 'Messages per day')}`);
    wire({ csv: async () => { await download('/admin/growth.csv', 'mig33-growth.csv'); return false; } }, growth);
  }

  async function features() {
    const { groups } = await api.get('/admin/features');
    const row = (f) => `<label class="ft-row" data-find="${esc(`${f.label} ${f.hint}`.toLowerCase())}">
      <span><b>${esc(f.label)}</b><small>${esc(f.hint)}</small></span>
      <input type="checkbox" class="ft-switch" role="switch" data-key="${esc(f.key)}" ${f.on ? 'checked' : ''}/></label>`;
    paint(`<div class="card" style="margin-bottom:14px"><input id="ft-find" type="search" placeholder="Search features, e.g. games or transfer" autocomplete="off"/>
      <div class="muted" style="margin-top:8px">A switch takes effect at once for everyone, staff included. Nothing is deleted.</div></div>`
      + groups.map((g) => `<div class="card ft-group" style="margin-bottom:14px"><h3 style="margin:0 0 6px">${esc(g.name)}</h3>${g.items.map(row).join('')}</div>`).join(''));
    $$('.ft-switch', host()).forEach((box) => (box.onchange = async () => {
      const on = box.checked, label = box.closest('.ft-row').querySelector('b').textContent;
      if (!on && !confirm(`Turn off "${label}" for everyone?`)) { box.checked = true; return; }
      box.disabled = true;
      try { await api.post('/admin/features', { key: box.dataset.key, on }); toast(`${label} is now ${on ? 'on' : 'off'}`, 'ok'); }
      catch (e) { box.checked = !on; toast(e.message, 'err'); }
      box.disabled = false;
    }));
    $('#ft-find', host()).oninput = (e) => {
      const q = e.target.value.trim().toLowerCase();
      $$('.ft-group', host()).forEach((card) => {
        const rows = $$('.ft-row', card);
        rows.forEach((r) => { r.hidden = !!q && !r.dataset.find.includes(q); });
        card.hidden = rows.every((r) => r.hidden);
      });
    };
  }

  async function platform() {
    const d = await api.get('/admin/platform');
    const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
    paint(card('Maintenance and updates', `
        ${check('pf-maint', 'Maintenance mode (only staff can use the app)', d.maintenance.on)}
        <div class="field"><label>Message people see</label><input id="pf-msg" maxlength="200" value="${esc(d.maintenanceMessage)}" placeholder="${esc(d.maintenance.message)}"/></div>
        <div class="field"><label>Oldest Android build allowed (0 = any). Older apps must update.</label><input id="pf-build" type="number" min="0" value="${d.minBuild}"/></div>`)
      + card('Safety and alerts', `
        <div class="field"><label>Child safety contact email (shown on the public safety page)</label><input id="pf-safety" type="email" value="${esc(d.safetyEmail)}"/></div>
        <div class="field"><label>Alert the team when this many items wait for review</label><input id="pf-alert" type="number" min="1" value="${d.alertReports}"/></div>
        ${check('pf-mail', 'Send alerts by email too', d.alertEmail)}`)
      + card('Who can sign up', `
        <div class="field"><label>Extra email domains to refuse, one per line (well-known temporary ones are already refused)</label><textarea id="pf-domains" rows="3">${esc(d.emailDomains.join('\n'))}</textarea></div>
        <div class="field"><label>Usernames nobody may take, one per line</label><textarea id="pf-names" rows="3">${esc(d.reservedNames.join('\n'))}</textarea></div>`)
      + card(`Account deletion (${d.deletions.length} waiting)`, `
        ${check('pf-auto', 'Delete automatically after the waiting period', d.autoDelete)}
        <div class="field"><label>Waiting period in days</label><input id="pf-grace" type="number" min="7" max="90" value="${d.graceDays}"/></div>
        ${table(['User', 'Asked', 'Deletes on', ''], d.deletions.map((x) => `<tr><td>${who(x.userId, x.username)}<div class="muted">${esc(x.email)}</div></td><td class="muted">${esc(when(x.asked))}</td><td class="muted">${esc(when(x.due))}</td>
          <td>${has('users.manage') ? btn(`del:${x.userId}`, 'Delete now', 'danger') : ''}</td></tr>`), 'Nobody is waiting.')}`,
        'Deleting removes the account, posts and chat messages for good. Sold event tickets are refunded. Signing in during the waiting period cancels the request.')
      + card('Database backups', `
        ${check('pf-backup', 'Back up every day (the last 3 are kept on the server)', d.backupAuto)}
        ${d.backupError ? `<div class="pill bad">Last backup failed: ${esc(d.backupError)}</div>` : ''}
        <div style="margin:8px 0">${btn('backup', 'Back up now', 'orange')}</div>
        ${table(['File', 'Size', 'Made', ''], d.backups.map((b) => `<tr><td><code>${esc(b.name)}</code></td><td>${mb(b.size)}</td><td class="muted">${esc(when(b.at))}</td>
          <td>${d.canDownload ? btn(`get:${b.name}`, 'Download') : ''}</td></tr>`), 'No backups yet.')}`,
        'These sit on the same server. Download one now and then and keep it somewhere safe.')
      + `<div class="card sx-save">${btn('save', 'Save settings', 'primary')}</div>`);
    const values = () => ({
      maintenanceOn: $('#pf-maint').checked, maintenanceMessage: $('#pf-msg').value, minBuild: $('#pf-build').value,
      safetyEmail: $('#pf-safety').value, alertReports: $('#pf-alert').value, alertEmail: $('#pf-mail').checked,
      emailDomains: $('#pf-domains').value.split(/[\n,]/), reservedNames: $('#pf-names').value.split(/[\n,]/),
      autoDelete: $('#pf-auto').checked, graceDays: $('#pf-grace').value, backupAuto: $('#pf-backup').checked,
    });
    wire({
      save: () => {
        const v = values();
        if (v.maintenanceOn && !d.maintenance.on && !confirm('Maintenance mode signs everyone but staff out of the app. Continue?')) return false;
        return api.post('/admin/platform', v);
      },
      backup: () => api.post('/admin/backups', {}),
      get: async (name) => {
        if (!confirm('A backup holds everyone’s private data. Keep it safe. Download?')) return false;
        await download(`/admin/backups/${name}`, name);
        return false;
      },
      del: (id) => (confirm('Delete this account for good? This cannot be undone.') ? api.post(`/admin/deletions/${id}`, {}) : false),
    }, platform);
  }

  async function security() {
    const { enabled } = await api.get('/admin/2fa');
    if (enabled) {
      paint(card('Two-step sign-in is on', `<div class="field"><label>To turn it off, enter a current code</label><input id="tf-code" inputmode="numeric" autocomplete="one-time-code"/></div>${btn('off', 'Turn off', 'danger')}`));
      wire({ off: () => api.post('/admin/2fa/disable', { code: $('#tf-code').value }) }, security);
      return;
    }
    paint(card('Protect your admin sign-in', `<div class="field"><label>Your password</label><input id="tf-pw" type="password" autocomplete="current-password"/></div>${btn('start', 'Set up', 'primary')}<div id="tf-next"></div>`,
      'With this on, the admin panel also asks for a code from an authenticator app (Google Authenticator, Aegis, 1Password…).'));
    wire({
      start: async () => {
        const s = await api.post('/admin/2fa/enrol', { password: $('#tf-pw').value });
        $('#tf-next').innerHTML = `<p>1. In your authenticator app, add an account by key and type this:</p><p><code class="sx-key">${esc(s.secret.match(/.{1,4}/g).join(' '))}</code></p>
          <p><a class="sx-link" href="${esc(s.uri)}">Or open it in an authenticator on this device</a></p>
          <div class="field"><label>2. Type the 6-digit code it shows</label><input id="tf-code" inputmode="numeric" autocomplete="one-time-code"/></div><button class="btn-primary btn-sm" id="tf-ok">Turn on</button>`;
        $('#tf-ok').onclick = async () => {
          try {
            const r = await api.post('/admin/2fa/confirm', { code: $('#tf-code').value });
            sessionStorage.setItem('mig33_admin_pass', r.pass);
            paint(card('Two-step sign-in is on', `<p>Write these recovery codes down. Each works once if you lose your phone. <b>They are shown only now.</b></p><pre class="sx-key">${r.recovery.map(esc).join('\n')}</pre>`));
          } catch (e) { toast(e.message, 'err'); }
        };
        return false;
      },
    }, security);
  }

  return { appeals, support, media, chatControls, events, merchants, wallets, evasion, schedule, growth, features, platform, security };
}
