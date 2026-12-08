import { api } from '../api.js';
import { State } from '../app.js';
import { $, $$, esc, avatarHtml, roleBadge, toast, modal } from '../ui.js';

const isAdmin = () => State.me.unlocks.isAdmin;
let tab = 'overview';

export async function renderAdmin(main) {
  if (!State.me.unlocks.isModerator) {
    main.innerHTML = `<div class="view-body"><div class="muted">Staff only.</div></div>`;
    return;
  }
  main.innerHTML = `
    <div class="view-head">
      <h2>🛡️ Admin Console</h2>
      <span class="spacer"></span>
      <div class="pill-row">
        <button class="btn-ghost btn-sm" data-t="overview">Overview</button>
        <button class="btn-ghost btn-sm" data-t="users">Users</button>
        ${isAdmin() ? '<button class="btn-ghost btn-sm" data-t="requests">Credit Requests</button>' : ''}
        ${isAdmin() ? '<button class="btn-ghost btn-sm" data-t="accounting">Accounting</button>' : ''}
        ${isAdmin() ? '<button class="btn-ghost btn-sm" data-t="settings">Settings</button>' : ''}
        <button class="btn-ghost btn-sm" data-t="activity">Activity</button>
      </div>
    </div>
    <div class="view-body" id="admin-body"></div>`;

  $$('[data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; route(); }));
  route();
}

function route() {
  $$('[data-t]').forEach((b) => b.classList.toggle('active', b.dataset.t === tab));
  ({ overview, users, requests, accounting, settings, activity }[tab] || overview)();
}

// --- Overview ---------------------------------------------------------------
async function overview() {
  const body = $('#admin-body');
  body.innerHTML = '<div class="muted">Loading…</div>';
  const s = await api.get('/admin/stats');
  const cell = (n, l) => `<div class="stat"><div class="n">${n.toLocaleString()}</div><div class="l">${l}</div></div>`;
  body.innerHTML = `<div class="stat-grid">
    ${cell(s.users, 'Total users')}
    ${cell(s.online, 'Online now')}
    ${cell(s.banned, 'Banned')}
    ${cell(s.moderators, 'Moderators')}
    ${cell(s.merchants, 'Merchants')}
    ${cell(s.rooms, 'Rooms')}
    ${cell(s.messages, 'Messages')}
    ${cell(s.items, 'Market items')}
    ${cell(s.volume, '💳 Credit volume')}
  </div>`;
}

// --- Users ------------------------------------------------------------------
async function users() {
  const body = $('#admin-body');
  body.innerHTML = `
    <div class="field"><input id="user-search" placeholder="Search users by name or email…"/></div>
    <div id="user-table"></div>`;
  const search = $('#user-search');
  let timer;
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => loadUsers(search.value), 250); };
  loadUsers('');
}

async function loadUsers(q) {
  const host = $('#user-table');
  const { users } = await api.get(`/admin/users?q=${encodeURIComponent(q)}`);
  host.innerHTML = `<table>
    <thead><tr><th>User</th><th>Lvl</th><th>migCredit</th><th>Role</th><th>Status</th><th></th></tr></thead>
    <tbody>${users.map(rowFor).join('')}</tbody></table>`;
  $$('[data-manage]', host).forEach((b) => (b.onclick = () => manageUser(JSON.parse(b.dataset.manage))));
}

function rowFor(u) {
  return `<tr>
    <td><div class="flex">${avatarHtml(u.avatar, u.username, 'sm')}
      <div><div><b class="clickable" data-viewuser="${u.id}">@${esc(u.username)}</b> <span class="dot ${u.online ? 'on' : ''}"></span></div>
      <div class="muted" style="font-size:11px">${esc(u.email)}</div></div></div></td>
    <td><span class="lvl-pill">${u.level}</span></td>
    <td>💳 ${u.mikCredit ?? 0}</td>
    <td>${roleBadge(u) || '<span class="muted">user</span>'}</td>
    <td>${u.isBanned ? '<span class="role-badge role-admin">banned</span>' : '<span class="muted">active</span>'}</td>
    <td><button class="btn-ghost btn-sm" data-manage='${esc(JSON.stringify({ id: u.id, username: u.username, role: u.role, isBanned: u.isBanned, isMerchant: u.isMerchant, level: u.level }))}'>Manage</button></td>
  </tr>`;
}

function manageUser(u) {
  const root = $('#modal-root');
  const admin = isAdmin();
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `
    <div class="modal">
      <h3 id="m-title">Manage @${esc(u.username)}</h3>
      <div class="flex-col">
        ${admin ? `
        <div class="field"><label>Change Username (any length, lowercase)</label>
          <div class="flex"><input id="uname-amt" value="${esc(u.username)}" autocomplete="off"/><button class="btn-primary btn-sm" id="uname-go">Rename</button></div></div>` : ''}
        <div class="field"><label>Grant / deduct XP (hidden from users)</label>
          <div class="flex"><input id="xp-amt" type="number" value="100"/><button class="btn-ghost" id="xp-go">Give XP</button></div></div>
        ${admin ? `
        <div class="field"><label>Grant / deduct migCredit</label>
          <div class="flex"><input id="cred-amt" type="number" value="100"/><button class="btn-ghost" id="cred-go">Give migCredit</button></div></div>
        <div class="field"><label>Set level (1-1000)</label>
          <div class="flex"><input id="lvl-amt" type="number" min="1" max="1000" value="${u.level}"/><button class="btn-ghost" id="lvl-go">Set level</button></div></div>
        <div class="field"><label>Global role</label>
          <div class="flex">
            <select id="role-sel">
              <option value="user" ${u.role==='user'?'selected':''}>User</option>
              <option value="moderator" ${u.role==='moderator'?'selected':''}>Moderator</option>
              <option value="admin" ${u.role==='admin'?'selected':''}>Admin</option>
              <option value="super_admin" ${u.role==='super_admin'?'selected':''}>Super Admin</option>
            </select>
            <button class="btn-ghost" id="role-go">Apply</button>
          </div></div>
        <label class="flex"><input type="checkbox" id="merch-chk" style="width:auto" ${u.isMerchant?'checked':''}/> Merchant</label>
        ` : ''}
        <hr style="border-color:var(--line)"/>
        <button class="${u.isBanned ? 'btn-ok' : 'btn-danger'}" id="ban-go">${u.isBanned ? '✓ Unban user' : '🚫 Ban user'}</button>
        ${admin ? '<button class="btn-danger" id="del-go">🗑 Delete user</button>' : ''}
      </div>
      <div class="row"><button class="btn-ghost" id="close-m" style="flex:1">Close</button></div>
    </div>`;
  root.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  $('#close-m', bg).onclick = close;

  const wrap = (fn) => async () => { try { await fn(); toast('Done', 'ok'); } catch (e) { toast(e.message, 'err'); } };

  $('#xp-go', bg).onclick = wrap(() => api.post(`/admin/users/${u.id}/xp`, { amount: $('#xp-amt', bg).value }));
  if (admin) {
    const uInp = $('#uname-amt', bg);
    if (uInp) uInp.oninput = () => { uInp.value = uInp.value.toLowerCase(); };
    $('#uname-go', bg).onclick = async () => {
      const nextName = $('#uname-amt', bg).value.trim().replace(/^@/, '').toLowerCase();
      if (!nextName) return toast('Enter a username', 'err');
      try {
        const res = await api.patch(`/admin/users/${u.id}`, { username: nextName });
        const updated = res.user?.username || nextName;
        u.username = updated;
        $('#uname-amt', bg).value = updated;
        const h = $('#m-title', bg);
        if (h) h.textContent = `Manage @${updated}`;
        toast(`Username changed to @${updated}`, 'ok');
        loadUsers($('#user-search')?.value || '');
      } catch (e) { toast(e.message, 'err'); }
    };
    $('#cred-go', bg).onclick = wrap(() => api.post(`/admin/users/${u.id}/credit`, { amount: $('#cred-amt', bg).value }));
    $('#lvl-go', bg).onclick = wrap(() => api.post(`/admin/users/${u.id}/level`, { level: $('#lvl-amt', bg).value }));
    $('#role-go', bg).onclick = wrap(() => api.post(`/admin/users/${u.id}/role`, { role: $('#role-sel', bg).value }));
    $('#merch-chk', bg).onchange = wrap(() => api.post(`/admin/users/${u.id}/merchant`, { value: $('#merch-chk', bg).checked }));
    $('#del-go', bg).onclick = async () => {
      if (!confirm('Permanently delete this user?')) return;
      try { await api.del(`/admin/users/${u.id}`); toast('Deleted', 'ok'); close(); loadUsers($('#user-search')?.value || ''); }
      catch (e) { toast(e.message, 'err'); }
    };
  }
  $('#ban-go', bg).onclick = async () => {
    try {
      if (u.isBanned) await api.post(`/admin/users/${u.id}/ban`, { banned: false });
      else {
        const reason = prompt('Ban reason:', 'Violation of platform rules');
        if (reason === null) return;
        await api.post(`/admin/users/${u.id}/ban`, { banned: true, reason });
      }
      toast('Done', 'ok'); close(); loadUsers($('#user-search')?.value || '');
    } catch (e) { toast(e.message, 'err'); }
  };
}

// --- Credit Requests (admin only) ------------------------------------------
// Merchants request mikCredit top-ups paid offline (1 NPR = 1 mikCredit).
async function requests() {
  const body = $('#admin-body');
  if (!isAdmin()) { body.innerHTML = '<div class="muted">Admin only.</div>'; return; }
  body.innerHTML = '<div class="muted">Loading…</div>';
  const { requests: list } = await api.get('/credits/requests');
  if (!list.length) { body.innerHTML = '<div class="muted">No credit requests.</div>'; return; }
  body.innerHTML = `<table>
    <thead><tr><th>User</th><th>Type</th><th>migCredit</th><th>NPR</th><th>Note</th><th>Status</th><th></th></tr></thead>
    <tbody>${list.map((r) => `
      <tr>
        <td><div class="flex">${avatarHtml(r.merchant.avatar, r.merchant.username, 'sm')}
          <span><b class="clickable" data-viewuser="${r.merchant.id}">@${esc(r.merchant.username)}</b></span></div></td>
        <td>${r.type === 'merchant' ? '🏪 <b>merchant</b>' : r.type === 'withdraw' ? '💸 <b>withdraw</b>' : '⬆ top-up'}</td>
        <td>💳 ${r.amount}</td>
        <td>${r.type === 'withdraw' ? 'pay NPR ' + Math.floor(r.amount * 0.7) : 'NPR ' + r.amount}</td>
        <td class="muted">${esc(r.note || '')}</td>
        <td><span class="role-badge ${r.status === 'approved' ? 'role-merchant' : r.status === 'rejected' ? 'role-admin' : 'role-moderator'}">${r.status}</span></td>
        <td>${r.status === 'pending'
          ? `<button class="btn-ok btn-sm" data-approve="${r.id}">Approve</button>
             <button class="btn-danger btn-sm" data-reject="${r.id}">Reject</button>`
          : `<span class="muted" style="font-size:11px">${esc((r.resolvedAt || '').slice(0, 16))}</span>`}</td>
      </tr>`).join('')}</tbody></table>`;

  $$('[data-approve]', body).forEach((b) => (b.onclick = async () => {
    if (!confirm('Confirm the offline payment was received and approve this request?')) return;
    try { await api.post(`/credits/requests/${b.dataset.approve}/approve`); toast('Approved & credited', 'ok'); requests(); }
    catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-reject]', body).forEach((b) => (b.onclick = async () => {
    try { await api.post(`/credits/requests/${b.dataset.reject}/reject`); toast('Rejected', 'ok'); requests(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// --- Accounting: full credit ledger + totals (admin only) ------------------
async function accounting() {
  const body = $('#admin-body');
  if (!isAdmin()) { body.innerHTML = '<div class="muted">Admin only.</div>'; return; }
  body.innerHTML = '<div class="muted">Loading…</div>';
  await paintAccounting('');
}

async function paintAccounting(q) {
  const body = $('#admin-body');
  const { ledger, summary } = await api.get(`/admin/credit-history?q=${encodeURIComponent(q)}`);
  const cell = (n, l) => `<div class="stat"><div class="n">${Number(n).toLocaleString()}</div><div class="l">${l}</div></div>`;
  body.innerHTML = `
    <div class="stat-grid" style="margin-bottom:16px">
      ${cell(summary.circulation, '💳 In circulation')}
      ${cell(summary.minted, '⬆ Minted (approved)')}
      ${cell(summary.transferred, '💸 Transferred')}
      ${cell(summary.lowcardCommission, '🃏 LowCard commission')}
      ${cell(summary.merchants, '🏪 Merchants')}
      ${cell(summary.pendingRequests, '⏳ Pending requests')}
      ${cell(summary.totalLogEntries, '📒 Ledger entries')}
    </div>
    <div class="field"><input id="ledger-search" placeholder="🔍 Search by username or reason…" value="${esc(q)}"/></div>
    <table>
      <thead><tr><th>User</th><th>Amount</th><th>Reason</th><th>When</th></tr></thead>
      <tbody>${ledger.length ? ledger.map((l) => `
        <tr>
          <td>@${esc(l.username || 'system')}</td>
          <td style="color:${l.amount >= 0 ? 'var(--ok)' : 'var(--danger)'}">${l.amount >= 0 ? '+' : ''}${l.amount}</td>
          <td class="muted">${esc(l.reason || '')}</td>
          <td class="muted">${esc((l.created_at || '').slice(0, 16))}</td>
        </tr>`).join('') : '<tr><td class="muted" colspan="4">No ledger entries.</td></tr>'}</tbody>
    </table>`;
  let timer;
  $('#ledger-search', body).oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => paintAccounting(e.target.value), 300); };
  const inp = $('#ledger-search', body); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
}

// --- Settings (admin only) --------------------------------------------------
async function settings() {
  const body = $('#admin-body');
  if (!isAdmin()) { body.innerHTML = '<div class="muted">Admin only.</div>'; return; }
  const { settings: s } = await api.get('/admin/settings');
  const fields = [
    ['platform_name', 'Platform name', 'text'],
    ['welcome_message', 'Welcome message', 'text'],
    ['registration_open', 'Registration open (1/0)', 'text'],
    ['xp_per_message', 'XP per message', 'number'],
    ['daily_reward_xp', 'Daily reward XP', 'number'],
    ['lowcard_commission_pct', 'LowCard commission %', 'number'],
    ['automod_enabled', 'AutoMod spam/abuse (1/0)', 'text'],
    ['level_to_create_room', 'Level to create rooms', 'number'],
    ['level_to_apply_merchant', 'Level to become merchant', 'number'],
    ['level_to_private_room', 'Level for private rooms', 'number'],
  ];
  body.innerHTML = `<div class="card" style="max-width:520px">
    <h3>Platform settings</h3>
    ${fields.map(([k, l, t]) => `<div class="field"><label>${l}</label><input data-key="${k}" type="${t}" value="${esc(s[k] ?? '')}"/></div>`).join('')}
    <button class="btn-primary" id="save-settings" style="width:100%">Save settings</button>
  </div>`;
  $('#save-settings').onclick = async () => {
    const payload = {};
    $$('[data-key]', body).forEach((i) => (payload[i.dataset.key] = i.value));
    try { await api.patch('/admin/settings', payload); toast('Settings saved', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  };
}

// --- Activity ---------------------------------------------------------------
async function activity() {
  const body = $('#admin-body');
  body.innerHTML = '<div class="muted">Loading…</div>';
  const { xp, transactions } = await api.get('/admin/activity');
  body.innerHTML = `
    <div class="two-col">
      <div class="card"><h3>Recent XP grants</h3><table><tbody>
        ${xp.map((x) => `<tr><td>@${esc(x.username)}</td><td>${x.amount > 0 ? '+' : ''}${x.amount}</td><td class="muted">${esc(x.reason || '')}</td></tr>`).join('') || '<tr><td class="muted">None</td></tr>'}
      </tbody></table></div>
      <div class="card"><h3>Recent sales</h3><table><tbody>
        ${transactions.map((t) => `<tr><td>${esc(t.title || 'item')}</td><td>🪙 ${t.amount}</td><td class="muted">@${esc(t.buyer || '?')} → @${esc(t.seller || '?')}</td></tr>`).join('') || '<tr><td class="muted">None</td></tr>'}
      </tbody></table></div>
    </div>`;
}
