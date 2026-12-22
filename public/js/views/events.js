// Events: browse, get one QR ticket, show it at the door; organizers publish, scan and track.
// One tab with its own little page stack (list → event → dashboard → scanner …).
import { api, auth } from '../api.js';
import { openRoomTab, openTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { pickPhoto } from '../photo.js';
import { $, $$, esc, toast, modal } from '../ui.js';

const CATS = { music: '🎵 Music', sports: '⚽ Sports', tech: '💻 Tech', education: '🎓 Education', business: '💼 Business', gaming: '🎮 Gaming', food: '🍜 Food', culture: '🪔 Culture', meetup: '🤝 Meetup', other: '✨ Other' };
let root = null;
let stack = [{ page: 'list' }];
let filter = { scope: 'upcoming', category: '', q: '' };
let scanStop = null;

export function renderEvents(el) { root = el; paint(); }
/** Opens one event from anywhere (notifications, a shared link). */
export function openEvent(id) {
  stack = [{ page: 'list' }, { page: 'event', id: Number(id) }];
  openTab('events');
  if (root?.isConnected) paint();
}

const go = (next) => { stack.push(next); paint(); };
const replace = (next) => { stack[stack.length - 1] = next; paint(); };
const back = () => { if (stack.length > 1) { stack.pop(); paint(); } else Tabs.goBack(); };

const fmt = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const money = (n) => (n ? `${Number(n).toLocaleString()} 💳` : 'Free');
const place = (e) => [e.venue, e.city].filter(Boolean).join(', ');

function shell(title, body, action = '') {
  stopScan();
  root.innerHTML = `<div class="v2-sub-shell ev">
    <div class="v2-sub-header"><div class="v2-sh-row"><button type="button" class="v2-back-btn" data-back aria-label="Back">←</button><h2>${esc(title)}</h2>${action}</div></div>
    <div class="v2-page v2-sub-body">${body}</div></div>`;
  $('[data-back]', root).onclick = back;
}
const loading = (title) => shell(title, '<div class="v2-empty">Loading…</div>');
const failed = (title, e) => shell(title, `<div class="v2-card v2-empty">${esc(e.message)}</div>`);

// Buttons stay disabled while their request runs, so a double tap can't buy or post twice.
function act(selector, fn) {
  $$(selector, root).forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { await fn(b); } catch (e) { toast(e.message, 'err'); } finally { b.disabled = false; }
  }));
}

function paint() {
  const s = stack[stack.length - 1];
  ({ list: paintList, event: paintEvent, tickets: paintTickets, form: paintForm, manage: paintManage, scan: paintScan })[s.page](s);
}
const stale = (s) => stack[stack.length - 1] !== s || !root?.isConnected;

// ── Browse ───────────────────────────────────────────────────────────────────
const card = (e) => `<button type="button" class="v2-card ev-card" data-ev="${e.id}">
  ${e.coverUrl ? `<img src="${esc(e.coverUrl)}" alt="" loading="lazy">` : `<span class="ev-ph">${(CATS[e.category] || CATS.other).split(' ')[0]}</span>`}
  <span class="ev-info"><small class="ev-when">${esc(fmt(e.startsAt))}</small><b>${esc(e.title)}</b><small>📍 ${esc(place(e))}</small>
    <span class="ev-tags"><em>${esc(money(e.price))}</em>
      ${e.status === 'cancelled' ? '<em class="bad">Cancelled</em>' : e.myTicket ? '<em class="ok">✓ Going</em>' : e.isOrganizer ? '<em class="ok">Your event</em>' : e.seatsLeft === 0 ? '<em class="bad">Sold out</em>' : `<em>${e.seatsLeft} seats left</em>`}
      ${e.rating ? `<em>★ ${e.rating.average}</em>` : ''}</span></span></button>`;

async function paintList(s) {
  shell('Events', `
    <div class="ev-actions"><button type="button" class="btn-primary" data-new>＋ Create event</button><button type="button" class="btn-ghost" data-tickets>🎟️ My tickets</button></div>
    <div class="ev-seg">${[['upcoming', 'Upcoming'], ['past', 'Past'], ['organizing', 'Organizing']].map(([k, l]) => `<button type="button" data-scope="${k}" class="${filter.scope === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <input class="ev-in" data-q type="search" placeholder="Search events, places…" value="${esc(filter.q)}" autocomplete="off">
    <div class="ev-chips">${[['', 'All'], ...Object.entries(CATS)].map(([k, l]) => `<button type="button" data-cat="${k}" class="${filter.category === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div data-list><div class="v2-empty">Loading…</div></div>`);
  $('[data-new]', root).onclick = () => go({ page: 'form' });
  $('[data-tickets]', root).onclick = () => go({ page: 'tickets' });
  $$('[data-scope]', root).forEach((b) => (b.onclick = () => { filter.scope = b.dataset.scope; paintList(s); }));
  $$('[data-cat]', root).forEach((b) => (b.onclick = () => { filter.category = b.dataset.cat; paintList(s); }));
  let timer;
  const fill = async () => {
    const host = $('[data-list]', root);
    try {
      const { events } = await api.get(`/events?${new URLSearchParams(filter)}`);
      if (stale(s) || !host.isConnected) return;
      host.innerHTML = events.map(card).join('') || `<div class="v2-card v2-empty">${filter.scope === 'organizing' ? 'You are not organizing anything yet.' : 'No events found. Why not create one?'}</div>`;
      $$('[data-ev]', host).forEach((b) => (b.onclick = () => go({ page: 'event', id: Number(b.dataset.ev) })));
    } catch (e) { host.innerHTML = `<div class="v2-card v2-empty">${esc(e.message)}</div>`; }
  };
  $('[data-q]', root).oninput = (ev) => { filter.q = ev.target.value; clearTimeout(timer); timer = setTimeout(fill, 300); };
  fill();
}

// ── One event ────────────────────────────────────────────────────────────────
async function paintEvent(s) {
  loading('Event');
  let data;
  try { data = await api.get(`/events/${s.id}`); } catch (e) { return failed('Event', e); }
  if (stale(s)) return;
  const e = data.event;
  const live = e.status === 'published' && !e.ended;
  const stars = e.myTicket?.status === 'used' && e.started ? `<div class="v2-card ev-rate"><b>Rate this event</b><div>${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" aria-label="${n} stars">${n <= e.myRating ? '★' : '☆'}</button>`).join('')}</div></div>` : '';
  let buy = '';
  if (e.myTicket) buy = '<button type="button" class="btn-primary ev-wide" data-myticket>🎟️ Show my ticket</button>';
  else if (live && !e.isOrganizer) buy = e.seatsLeft ? `<button type="button" class="btn-primary ev-wide" data-buy>${e.price ? `Buy ticket · ${money(e.price)}` : 'Get free ticket'}</button><p class="ev-note">One ticket per person. The organizer will see your name, username and email.</p>` : '<button type="button" class="btn-primary ev-wide" disabled>Sold out</button>';
  shell(e.title, `
    ${e.coverUrl ? `<img class="ev-cover" src="${esc(e.coverUrl)}" alt="">` : ''}
    <div class="v2-card ev-head">
      ${e.status === 'cancelled' ? '<em class="ev-flag bad">This event was cancelled</em>' : e.ended ? '<em class="ev-flag">This event has finished</em>' : ''}
      <h3>${esc(e.title)}</h3>
      <div>🗓️ ${esc(fmt(e.startsAt))} – ${esc(fmt(e.endsAt))}</div>
      <div>📍 ${esc(place(e))}</div>
      <div>👤 Organized by <b>${esc(e.organizer.username)}</b></div>
      <div>🎟️ ${esc(money(e.price))} · ${e.sold}/${e.capacity} taken${e.rating ? ` · ★ ${e.rating.average} (${e.rating.count})` : ''}</div>
    </div>
    ${buy}
    <div class="ev-actions">
      <button type="button" class="btn-ghost" data-chat>💬 Event chatroom</button>
      ${e.isStaff || e.canManage ? '<button type="button" class="btn-ghost" data-scan>📷 Scan tickets</button><button type="button" class="btn-ghost" data-manage>📊 Dashboard</button>' : ''}
    </div>
    ${e.description ? `<div class="v2-card ev-desc">${esc(e.description)}</div>` : ''}
    ${data.updates.length ? `<div class="v2-card"><b>Updates from the organizer</b>${data.updates.map((u) => `<p class="ev-update">${esc(u.message)}<small>${esc(fmt(u.createdAt))}</small></p>`).join('')}</div>` : ''}
    ${stars}`);
  act('[data-buy]', async () => {
    const ok = await modal(e.price ? 'Buy ticket' : 'Get ticket', `<p>${esc(e.title)}<br>${esc(fmt(e.startsAt))}<br><b>${esc(money(e.price))}</b></p>`, { okText: e.price ? `Pay ${money(e.price)}` : 'Get ticket' });
    if (!ok) return;
    await api.post(`/events/${e.id}/tickets`);
    toast('You are in! Your ticket is on its way by email.', 'ok');
    replace({ page: 'event', id: e.id });
    go({ page: 'tickets', focus: e.id });
  });
  act('[data-myticket]', () => go({ page: 'tickets', focus: e.id }));
  act('[data-chat]', () => openRoomTab({ id: e.roomId, name: e.title, icon: '🎫' }));
  act('[data-scan]', () => go({ page: 'scan', id: e.id }));
  act('[data-manage]', () => go({ page: 'manage', id: e.id }));
  act('[data-star]', async (b) => { await api.post(`/events/${e.id}/rate`, { stars: Number(b.dataset.star) }); toast('Thanks for rating', 'ok'); paintEvent(s); });
}

// ── My tickets ───────────────────────────────────────────────────────────────
function calendarFile(t) {
  const d = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const txt = (v) => String(v).replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\r?\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//mig33//Events//EN', 'BEGIN:VEVENT', `UID:ticket-${t.id}@mig33app.com`, `DTSTAMP:${d(new Date())}`, `DTSTART:${d(t.startsAt)}`, `DTEND:${d(t.endsAt)}`,
    `SUMMARY:${txt(t.title)}`, `LOCATION:${txt(place(t))}`, `DESCRIPTION:${txt(`Ticket code ${t.code}`)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function paintTickets(s) {
  loading('My tickets');
  let tickets;
  try { ({ tickets } = await api.get('/events/tickets/mine')); } catch (e) { return failed('My tickets', e); }
  if (stale(s)) return;
  if (s.focus) tickets.sort((a, b) => (b.eventId === s.focus) - (a.eventId === s.focus));
  shell('My tickets', tickets.map((t) => `
    <div class="v2-card ev-ticket ${t.status === 'used' ? 'used' : ''}">
      <b>${esc(t.title)}</b><small>${esc(fmt(t.startsAt))} · ${esc(place(t))}</small>
      <img src="${t.qr}" alt="Ticket QR code">
      <code>${esc(t.code)}</code>
      <span class="ev-state">${t.status === 'used' ? `✓ Checked in ${esc(fmt(t.checkedInAt))}` : 'Show this at the entrance · admits one'}</span>
      ${t.emailError ? `<small class="ev-bad">${esc(t.emailError)}</small>` : ''}
      <div class="ev-actions">
        <button type="button" class="btn-ghost" data-mail="${t.eventId}">✉️ Email my ticket</button>
        <button type="button" class="btn-ghost" data-ics="${t.id}">🗓️ Add to calendar</button>
        <button type="button" class="btn-ghost" data-open="${t.eventId}">Event page</button>
        ${t.status === 'valid' && new Date(t.startsAt) > new Date() ? `<button type="button" class="btn-ghost ev-bad" data-return="${t.eventId}" data-paid="${t.pricePaid}">Return ticket</button>` : ''}
      </div>
    </div>`).join('') || '<div class="v2-card v2-empty">No tickets yet. Find an event and get one.</div>');
  act('[data-mail]', async (b) => { await api.post(`/events/${b.dataset.mail}/tickets/email`); toast('Ticket emailed to your address', 'ok'); });
  act('[data-ics]', (b) => { const t = tickets.find((x) => x.id === Number(b.dataset.ics)); download('event.ics', calendarFile(t), 'text/calendar'); });
  act('[data-open]', (b) => go({ page: 'event', id: Number(b.dataset.open) }));
  act('[data-return]', async (b) => {
    const paid = Number(b.dataset.paid);
    if (!(await modal('Return ticket?', `<p>Your place will be given up.${paid ? ` ${paid.toLocaleString()} migCredit comes back to your wallet.` : ''}</p>`, { okText: 'Return ticket', okClass: 'btn-danger' }))) return;
    await api.del(`/events/${b.dataset.return}/tickets`);
    toast('Ticket returned', 'ok');
    paintTickets(s);
  });
}

// ── Create / edit ────────────────────────────────────────────────────────────
const localInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

function paintForm(s) {
  const e = s.event || {};
  let cover = e.coverUrl || '';
  const field = (label, input) => `<label class="ev-field"><span>${label}</span>${input}</label>`;
  shell(s.event ? 'Edit event' : 'Create event', `<form class="ev-form v2-card" novalidate>
    ${field('Title', `<input class="ev-in" name="title" maxlength="80" value="${esc(e.title || '')}" placeholder="Name of your event">`)}
    ${field('Category', `<select class="ev-in" name="category">${Object.entries(CATS).map(([k, l]) => `<option value="${k}" ${e.category === k || (!e.category && k === 'meetup') ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
    ${field('Venue', `<input class="ev-in" name="venue" maxlength="120" value="${esc(e.venue || '')}" placeholder="Hall, café, ground or online link">`)}
    ${field('City', `<input class="ev-in" name="city" maxlength="60" value="${esc(e.city || '')}">`)}
    ${field('Starts', `<input class="ev-in" type="datetime-local" name="startsAt" value="${localInput(e.startsAt)}">`)}
    ${field('Ends', `<input class="ev-in" type="datetime-local" name="endsAt" value="${localInput(e.endsAt)}">`)}
    ${field('Ticket price (migCredit, 0 = free)', `<input class="ev-in" type="number" min="0" name="price" inputmode="numeric" value="${e.price ?? 0}">`)}
    ${field('Number of seats', `<input class="ev-in" type="number" min="1" name="capacity" inputmode="numeric" value="${e.capacity ?? 50}">`)}
    ${field('About', `<textarea class="ev-in" name="description" rows="5" maxlength="4000" placeholder="What will happen, who should come…">${esc(e.description || '')}</textarea>`)}
    <button type="button" class="btn-ghost" data-cover>${cover ? '🖼️ Change cover photo' : '🖼️ Add cover photo'}</button>
    <img class="ev-cover ${cover ? '' : 'hidden'}" data-preview src="${esc(cover)}" alt="">
    <button type="submit" class="btn-primary ev-wide">${s.event ? 'Save changes' : 'Publish event'}</button>
    ${s.event ? '' : '<p class="ev-note">A public chatroom is made for your event. Ticket money reaches your wallet a day after it ends.</p>'}
  </form>`);
  act('[data-cover]', async () => {
    const url = await pickPhoto();
    if (!url) return;
    cover = url;
    const img = $('[data-preview]', root);
    img.src = url; img.classList.remove('hidden');
  });
  const form = $('form', root);
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const body = { ...f, price: Number(f.price || 0), capacity: Number(f.capacity), coverUrl: cover, startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : '', endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : '' };
    const button = $('[type=submit]', form);
    button.disabled = true;
    try {
      const { event } = s.event ? await api.patch(`/events/${e.id}`, body) : await api.post('/events', body);
      toast(s.event ? 'Saved' : 'Your event is live', 'ok');
      stack.pop();
      if (s.event) paint(); else go({ page: 'event', id: event.id });
    } catch (err) { toast(err.message, 'err'); button.disabled = false; }
  };
}

// ── Organizer dashboard ──────────────────────────────────────────────────────
async function paintManage(s) {
  loading('Dashboard');
  let d; let e;
  try { [d, { event: e }] = await Promise.all([api.get(`/events/${s.id}/dashboard`), api.get(`/events/${s.id}`)]); } catch (err) { return failed('Dashboard', err); }
  if (stale(s)) return;
  const st = d.stats;
  const stat = (v, l) => `<div class="v2-card ev-stat"><b>${v}</b><small>${l}</small></div>`;
  const most = Math.max(1, ...d.salesByDay.map((x) => x.sold));
  const live = e.status === 'published' && !e.ended;
  shell('Dashboard', `
    <h3 class="ev-h">${esc(e.title)}</h3>
    <div class="ev-stats">
      ${stat(`${st.sold}/${st.capacity}`, 'Tickets taken')}${stat(st.checkedIn, 'Checked in')}${stat(st.sold - st.checkedIn, 'Not arrived')}
      ${d.full ? `${stat(Number(st.revenue).toLocaleString(), st.paidOutAt ? 'Revenue · paid' : 'Revenue 💳')}${stat(st.returned, 'Returned')}` : ''}
    </div>
    <div class="ev-actions"><button type="button" class="btn-primary" data-scan>📷 Scan tickets</button>
      ${d.full && live ? '<button type="button" class="btn-ghost" data-edit>✏️ Edit</button>' : ''}
      ${d.full ? '<button type="button" class="btn-ghost" data-csv>⬇️ Export CSV</button>' : ''}</div>
    ${d.full ? `
    ${d.salesByDay.length ? `<div class="v2-card"><b>Sales by day</b>${d.salesByDay.map((x) => `<div class="ev-bar"><span>${esc(x.day.slice(5))}</span><i style="width:${Math.round((x.sold / most) * 100)}%"></i><em>${x.sold}</em></div>`).join('')}</div>` : ''}
    ${live ? `<div class="v2-card"><b>Send an update to ticket holders</b><textarea class="ev-in" data-update maxlength="300" rows="2" placeholder="Gates open at 5 pm…"></textarea><button type="button" class="btn-ghost" data-send>📣 Send</button></div>` : ''}
    <div class="v2-card"><b>Door staff</b><p class="ev-note">They can scan tickets. They can't see revenue or emails.</p>
      ${d.staff.map((p) => `<div class="ev-row"><span>@${esc(p.username)}</span><button type="button" class="btn-ghost" data-unstaff="${p.id}">Remove</button></div>`).join('')}
      ${e.isOrganizer ? '<div class="ev-row"><input class="ev-in" data-staffname placeholder="Username" autocomplete="off"><button type="button" class="btn-ghost" data-addstaff>Add</button></div>' : ''}</div>
    <div class="v2-card"><b>Attendees (${d.attendees.length})</b>
      <input class="ev-in" data-find type="search" placeholder="Search name, username, email or code">
      ${d.attendees.map((a) => `<div class="ev-att" data-text="${esc(`${a.username} ${a.displayName || ''} ${a.email} ${a.code}`.toLowerCase())}">
        <span><b>${esc(a.displayName || a.username)}</b><small>@${esc(a.username)} · ${esc(a.email)}</small><small>${esc(a.code)} · ${esc(money(a.pricePaid))} · ${esc(fmt(a.boughtAt))}</small></span>
        ${a.status === 'used' ? `<span class="ev-side"><em class="ok">✓ In</em>${e.isOrganizer ? `<button type="button" class="btn-ghost" data-undo="${a.ticketId}">Undo</button>` : ''}</span>`
          : a.status === 'cancelled' ? '<em class="bad">Returned</em>' : `<button type="button" class="btn-ghost" data-checkin="${a.code}">Check in</button>`}
      </div>`).join('') || '<p class="ev-note">Nobody yet.</p>'}
    </div>
    ${live ? '<button type="button" class="btn-ghost ev-wide ev-bad" data-cancel>Cancel this event</button>' : ''}` : ''}`);
  const again = () => paintManage(s);
  act('[data-scan]', () => go({ page: 'scan', id: s.id }));
  act('[data-edit]', () => go({ page: 'form', event: e }));
  act('[data-csv]', async () => {
    const res = await fetch(`/api/events/${s.id}/attendees.csv`, { headers: { Authorization: `Bearer ${auth.token}` } });
    if (!res.ok) throw new Error('Could not export the list');
    download(`event-${s.id}-attendees.csv`, await res.text(), 'text/csv');
  });
  act('[data-send]', async () => { await api.post(`/events/${s.id}/updates`, { message: $('[data-update]', root).value }); toast('Update sent', 'ok'); again(); });
  act('[data-addstaff]', async () => { await api.post(`/events/${s.id}/staff`, { username: $('[data-staffname]', root).value }); toast('Door staff added', 'ok'); again(); });
  act('[data-unstaff]', async (b) => { await api.del(`/events/${s.id}/staff/${b.dataset.unstaff}`); again(); });
  act('[data-checkin]', async (b) => { const r = await api.post(`/events/${s.id}/checkin`, { code: b.dataset.checkin }); toast(r.message, r.ok ? 'ok' : 'err'); again(); });
  act('[data-undo]', async (b) => { await api.post(`/events/${s.id}/checkin/undo`, { ticketId: Number(b.dataset.undo) }); again(); });
  act('[data-cancel]', async () => {
    if (!(await modal('Cancel this event?', `<p>${st.sold} ticket holder(s) will be told and refunded. This can't be undone.</p>`, { okText: 'Cancel event', okClass: 'btn-danger' }))) return;
    await api.post(`/events/${s.id}/cancel`);
    toast('Event cancelled', 'ok');
    back();
  });
  const find = $('[data-find]', root);
  if (find) find.oninput = () => { const q = find.value.trim().toLowerCase(); $$('.ev-att', root).forEach((row) => row.classList.toggle('hidden', !row.dataset.text.includes(q))); };
}

// ── Door scanner ─────────────────────────────────────────────────────────────
function stopScan() { scanStop?.(); scanStop = null; }
const loadJsQr = () => window.jsQR ? Promise.resolve() : new Promise((resolve, reject) => {
  const tag = document.createElement('script');
  tag.src = '/js/vendor/jsqr.js';
  tag.onload = resolve;
  tag.onerror = () => reject(new Error('Could not load the scanner'));
  document.head.appendChild(tag);
});

async function paintScan(s) {
  shell('Scan tickets', `
    <div class="ev-scanner"><video data-video playsinline muted></video><span class="ev-frame"></span></div>
    <div class="ev-result" data-result aria-live="assertive">Point the camera at a ticket QR code.</div>
    <div class="ev-row"><input class="ev-in" data-code placeholder="Or type the ticket code" autocomplete="off" autocapitalize="characters" maxlength="24"><button type="button" class="btn-primary" data-verify>Verify</button></div>`);
  const out = $('[data-result]', root);
  let busy = false;
  let last = '';
  const verify = async (code) => {
    busy = true;
    try {
      const r = await api.post(`/events/${s.id}/checkin`, { code });
      out.className = `ev-result ${r.ok ? 'ok' : 'bad'}`;
      out.innerHTML = `<b>${r.ok ? '✅' : '⛔'} ${esc(r.message)}</b>${r.attendee ? `<small>@${esc(r.attendee.username)}${r.result === 'already_used' ? ` · ${esc(fmt(r.attendee.checkedInAt))}` : ''}</small>` : ''}`;
      navigator.vibrate?.(r.ok ? 80 : [60, 60, 60]);
    } catch (e) { out.className = 'ev-result bad'; out.textContent = e.message; last = ''; }
    busy = false;
  };
  const code = $('[data-code]', root);
  $('[data-verify]', root).onclick = () => { if (code.value.trim() && !busy) { verify(code.value); code.value = ''; } };
  code.onkeydown = (e) => { if (e.key === 'Enter') $('[data-verify]', root).click(); };

  const video = $('[data-video]', root);
  let stream = null; let frame = 0; let dead = false;
  scanStop = () => { dead = true; cancelAnimationFrame(frame); stream?.getTracks().forEach((t) => t.stop()); };
  try {
    await loadJsQr();
    const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (dead || stale(s)) return got.getTracks().forEach((t) => t.stop());
    stream = got;
    video.srcObject = stream;
    await video.play();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let at = 0; let clear = 0;
    const tick = (now) => {
      // Leaving the tab hides it without repainting: release the camera then too.
      if (dead || !video.isConnected || !video.offsetParent) return stopScan();
      frame = requestAnimationFrame(tick);
      if (busy || now - at < 160 || !video.videoWidth) return;
      at = now;
      const size = Math.min(640, video.videoWidth);
      canvas.width = size;
      canvas.height = Math.round((video.videoHeight / video.videoWidth) * size);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const hit = window.jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      // The same code is read once until it leaves the frame for a moment.
      if (hit?.data) { clear = now; if (hit.data !== last) { last = hit.data; verify(hit.data); } } else if (now - clear > 1500) last = '';
    };
    frame = requestAnimationFrame(tick);
  } catch {
    if (!dead) $('.ev-scanner', root).innerHTML = '<p class="ev-note">Camera is not available. Type the ticket code below instead.</p>';
  }
}
