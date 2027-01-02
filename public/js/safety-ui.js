// Reporting, ban appeals, contacting support and the maintenance screen.
import { api } from './api.js';
import { esc, toast } from './ui.js';

const REASONS = [['spam', 'Spam or fake'], ['abuse', 'Harassment or hate'], ['adult', 'Adult or violent content'], ['scam', 'Scam or fraud'], ['minor_safety', 'A child is at risk'], ['other', 'Something else']];

// A small dialog that sits above everything, the story viewer included.
function dialog(html) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg sf-bg';
  bg.innerHTML = `<div class="modal sf">${html}</div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.onclick = (e) => { if (e.target === bg || e.target.closest('[data-x]')) close(); };
  return { bg, close };
}

export function reportSheet(kind, targetId, title, onClose) {
  const { bg, close } = dialog(`<h3>${esc(title)}</h3>
    ${kind === 'dm' ? '<p class="muted">Their last few messages to you are sent with the report.</p>' : ''}
    ${REASONS.map(([k, l]) => `<button type="button" class="xs-row" data-r="${k}">${l}</button>`).join('')}
    <button type="button" class="xs-row" data-x>Cancel</button>`);
  if (onClose) bg.addEventListener('click', () => { if (!bg.isConnected) onClose(); });
  bg.querySelectorAll('[data-r]').forEach((b) => (b.onclick = async () => {
    close();
    onClose?.();
    try { await api.post('/report', { kind, targetId, reason: b.dataset.r }); toast('Reported. Our team will check it.', 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

export function appealDialog(login, password) {
  const { bg, close } = dialog(`<h3>Appeal this ban</h3><p class="muted">Tell the team why you think it was a mistake.</p>
    <textarea rows="5" maxlength="800" data-t style="width:100%"></textarea>
    <p class="sf-err" data-e></p>
    <div class="row"><button type="button" class="btn-ghost" data-x style="flex:1">Cancel</button><button type="button" class="btn-primary" data-ok style="flex:1">Send appeal</button></div>`);
  bg.querySelector('[data-ok]').onclick = async () => {
    try {
      await api.post('/appeal', { login, password, text: bg.querySelector('[data-t]').value });
      close();
      toast('Your appeal was sent.', 'ok');
    } catch (e) { bg.querySelector('[data-e]').textContent = e.message; }
  };
}

export async function supportDialog() {
  const { bg } = dialog(`<h3>Contact support</h3><div data-list class="sf-list"><p class="muted">Loading…</p></div>
    <input data-s maxlength="100" placeholder="Subject" style="width:100%"/>
    <textarea rows="4" maxlength="1500" data-b placeholder="What happened?" style="width:100%"></textarea>
    <div class="row"><button type="button" class="btn-ghost" data-x style="flex:1">Close</button><button type="button" class="btn-primary" data-ok style="flex:1">Send</button></div>`);
  const list = bg.querySelector('[data-list]');
  const load = async () => {
    const { tickets } = await api.get('/support');
    list.innerHTML = tickets.map((t) => `<details><summary><b>${esc(t.subject)}</b> <small class="muted">${esc(t.status)}</small></summary>
      ${t.messages.map((m) => `<p class="sf-msg ${m.staff ? 'staff' : ''}"><small>${m.staff ? 'mivoo team' : 'You'}</small>${esc(m.body)}</p>`).join('')}
      ${t.status === 'open' ? `<div class="sf-reply"><input maxlength="1500" placeholder="Reply…"/><button type="button" class="btn-ghost" data-re="${t.id}">Send</button></div>` : ''}</details>`).join('')
      || '<p class="muted">Write to us below. Replies appear here and in your notifications.</p>';
    list.querySelectorAll('[data-re]').forEach((b) => (b.onclick = async () => {
      try { await api.post(`/support/${b.dataset.re}`, { body: b.previousElementSibling.value }); await load(); }
      catch (e) { toast(e.message, 'err'); }
    }));
  };
  load().catch((e) => { list.innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
  bg.querySelector('[data-ok]').onclick = async () => {
    try {
      await api.post('/support', { subject: bg.querySelector('[data-s]').value, body: bg.querySelector('[data-b]').value });
      bg.querySelector('[data-s]').value = ''; bg.querySelector('[data-b]').value = '';
      toast('Sent to the team.', 'ok');
      await load();
    } catch (e) { toast(e.message, 'err'); }
  };
}

export function devicesDialog() {
  const { bg } = dialog(`<h3>Your devices</h3><p class="muted">Where you signed in during the last 30 days.</p><div data-list class="sf-list"><p class="muted">Loading…</p></div>
    <div class="row"><button type="button" class="btn-ghost" data-x style="flex:1">Close</button><button type="button" class="btn-primary" data-out style="flex:1">Sign out the others</button></div>`);
  const list = bg.querySelector('[data-list]');
  const load = async () => {
    const { sessions } = await api.get('/me/sessions');
    list.innerHTML = sessions.map((s) => `<p class="sf-msg ${s.current ? 'staff' : ''}"><small>${s.current ? 'This device' : esc(String(s.at).slice(0, 16))}</small>${esc(s.device)}<br><span class="muted">${esc(s.place)}</span></p>`).join('') || '<p class="muted">Nothing to show.</p>';
  };
  load().catch((e) => { list.innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
  bg.querySelector('[data-out]').onclick = async () => {
    if (!confirm('Sign out every other device?')) return;
    try { const r = await api.post('/me/sessions/sign-out-others'); toast(`Signed out ${r.signedOut} other sign-in(s)`, 'ok'); await load(); }
    catch (e) { toast(e.message, 'err'); }
  };
}

export async function reportsDialog() {
  const { bg } = dialog('<h3>Your reports</h3><div data-list class="sf-list"><p class="muted">Loading…</p></div><button type="button" class="btn-ghost" data-x>Close</button>');
  const list = bg.querySelector('[data-list]');
  const what = { post: 'Post', comment: 'Comment', story: 'Story', dm: 'Private chat', event: 'Event', user: 'Profile' };
  try {
    const { reports } = await api.get('/me/reports');
    list.innerHTML = reports.map((r) => `<p class="sf-msg"><small>${esc(String(r.at).slice(0, 10))} · ${what[r.kind] || 'Report'}</small>${esc(r.outcome)}</p>`).join('') || '<p class="muted">You have not reported anything.</p>';
  } catch (e) { list.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}

export async function downloadMyData() {
  try {
    const data = await api.get('/me/export');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'mig33-my-data.json';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Your data was saved to your downloads.', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

// Covers the app during maintenance; staff are never sent here.
let cover = null;
export function showMaintenance(message) {
  if (cover) return;
  cover = document.createElement('div');
  cover.className = 'sf-maint';
  cover.innerHTML = `<div><b>🛠️ Back soon</b><p>${esc(message || 'mivoo is being updated. Please try again in a little while.')}</p><button type="button" class="btn-primary">Try again</button></div>`;
  cover.querySelector('button').onclick = () => location.reload();
  document.body.appendChild(cover);
}
window.addEventListener('mik:maintenance', (e) => showMaintenance(e.detail?.message));
