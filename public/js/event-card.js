// Events outside the Events tab: cards mixed into the feed (paid ones are marked Sponsored),
// the chip on a post that tags an event, sharing, and the picker the composer uses.
import { api } from './api.js';
import { $$, esc, toast, modal } from './ui.js';
import { openEvent } from './views/events.js';
import { openShareEvent } from './shared-post.js';

export const eventWhen = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const eventMoney = (n) => (n ? `${Number(n).toLocaleString()} 💳` : 'Free');
const place = (e) => [e.venue, e.city].filter(Boolean).join(', ');

export const interestLabel = (e) => `${e.interested ? '★ Interested' : '☆ Interested'}${e.interestedCount ? ` · ${e.interestedCount}` : ''}`;
export const interestNames = (e) => (e.interestedNames?.length ? `${e.interestedNames.map((n) => `@${n}`).join(', ')} ${e.interestedNames.length > 1 ? 'are' : 'is'} interested` : '');

/** A Google Calendar "new event" link: works on any phone or computer without a file. */
export function calendarUrl(e) {
  const d = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${d(e.startsAt)}/${d(e.endsAt)}`, location: place(e) })}`;
}

/** The small event line under a post that tags one. */
export function eventChipHtml(ev) {
  if (!ev) return '';
  const state = ev.status === 'cancelled' ? 'Cancelled' : ev.ended ? 'Finished' : eventMoney(ev.price);
  return `<button type="button" class="ev-chip" data-evopen="${ev.id}">
    ${ev.coverUrl ? `<img src="${esc(ev.coverUrl)}" alt="" loading="lazy">` : '<i>🎟️</i>'}
    <span><b>${esc(ev.title)}</b><small>${esc(eventWhen(ev.startsAt))} · ${esc(place(ev))}</small></span><em>${esc(state)}</em></button>`;
}

/** A card mixed into the feed. `item` is { id, eventCard, sponsored }. */
export function eventFeedCardHtml(item, { grid = false } = {}) {
  const e = item.eventCard;
  const label = item.sponsored ? 'Sponsored' : e.distanceKm != null && e.distanceKm <= 100 ? 'Event near you' : 'Discover events';
  return `<article class="${grid ? 'dc-card' : 'v2-card bz-card'} ev-feed ${item.sponsored ? 'is-ad' : ''}" data-evcard="${e.id}">
    <div class="ev-feed-top"><span>${label}</span><button type="button" data-evhide="${e.id}" aria-label="Not interested in this event" title="Not interested">✕</button></div>
    <button type="button" class="ev-feed-main" data-evopen="${e.id}" ${item.sponsored ? 'data-ad' : ''}>
      ${e.coverUrl ? `<img src="${esc(e.coverUrl)}" alt="" loading="lazy">` : '<span class="ev-feed-ph">🎟️</span>'}
      <small class="ev-when">${esc(eventWhen(e.startsAt))}</small><b>${esc(e.title)}</b><small>📍 ${esc(place(e))}</small>
      <small>${esc(eventMoney(e.price))}${e.seatsLeft === 0 ? ' · Sold out' : ''}</small>
      ${interestNames(e) ? `<small>${esc(interestNames(e))}</small>` : ''}</button>
    <div class="ev-feed-acts"><button type="button" data-evint="${e.id}" class="${e.interested ? 'on' : ''}">${interestLabel(e)}</button>
      <button type="button" data-evshare="${e.id}">↗ Share</button></div>
  </article>`;
}

/** Puts the event cards between posts at the places chosen when the feed loaded. */
export function mixEvents(posts, plan) {
  const out = [...posts];
  for (const { at, item } of [...plan].sort((a, b) => b.at - a.at)) if (at <= posts.length) out.splice(at, 0, item);
  return out;
}

/** Fetches cards and picks random gaps for them: an ad near the top, then one every few posts. */
export async function loadEventPlan(position) {
  const q = position ? `?lat=${position.lat.toFixed(3)}&lon=${position.lon.toFixed(3)}` : '';
  const { sponsored = [], suggested = [] } = await api.get(`/events/feed${q}`);
  const ads = sponsored.map((e) => ({ id: `ev${e.id}`, eventCard: e, sponsored: true }));
  const finds = suggested.map((e) => ({ id: `ev${e.id}`, eventCard: e, sponsored: false }));
  const cards = [];
  while (ads.length || finds.length) { if (ads.length) cards.push(ads.shift()); if (finds.length) cards.push(finds.shift()); }
  let at = 1 + Math.floor(Math.random() * 3);
  return cards.map((item) => { const slot = { at, item }; at += 5 + Math.floor(Math.random() * 4); return slot; });
}

/** Lets the composer pick an upcoming event to tag. Resolves to the event, or null. */
export async function pickEvent() {
  let events = [];
  try { ({ events } = await api.get('/events')); } catch (e) { toast(e.message, 'err'); return null; }
  // Your own events and the ones you hold a ticket for come first.
  events.sort((a, b) => (b.isOrganizer || !!b.myTicket) - (a.isOrganizer || !!a.myTicket));
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => { if (!done) { done = true; resolve(value); } };
    modal('Tag an event', `<input class="ev-in" data-find type="search" placeholder="Search events"><div class="ev-picklist">${events.map((e) => `<button type="button" class="ev-hit" data-pick="${e.id}" data-text="${esc(`${e.title} ${place(e)}`.toLowerCase())}"><b>${esc(e.title)}</b><small>${esc(eventWhen(e.startsAt))} · ${esc(place(e))}</small></button>`).join('') || '<p class="ev-note">There are no upcoming events.</p>'}</div>
      <button type="button" class="btn-ghost ev-wide" data-close>Cancel</button>`, (bg, close) => {
      const find = bg.querySelector('[data-find]');
      find.oninput = () => $$('[data-pick]', bg).forEach((b) => b.classList.toggle('hidden', !b.dataset.text.includes(find.value.trim().toLowerCase())));
      $$('[data-pick]', bg).forEach((b) => (b.onclick = () => { finish(events.find((e) => e.id === Number(b.dataset.pick))); close(); }));
    }).then?.(() => finish(null));
  });
}

// One listener for every event card and chip, wherever it is drawn.
document.addEventListener('click', async (ev) => {
  const open = ev.target.closest?.('[data-evopen]');
  const interest = ev.target.closest?.('[data-evint]');
  const share = ev.target.closest?.('[data-evshare]');
  const hide = ev.target.closest?.('[data-evhide]');
  if (!open && !interest && !share && !hide) return;
  ev.preventDefault();
  ev.stopPropagation();
  try {
    if (open) {
      const id = Number(open.dataset.evopen);
      if (open.hasAttribute('data-ad')) api.post(`/events/${id}/tap`, {}).catch(() => {});
      document.querySelectorAll('.dc-overlay, #modal-root .modal-bg').forEach((n) => n.remove());
      document.body.classList.remove('dc-lock');
      openEvent(id);
    } else if (interest) {
      const r = await api.post(`/events/${interest.dataset.evint}/interest`, {});
      document.querySelectorAll(`[data-evint="${interest.dataset.evint}"]`).forEach((b) => { b.textContent = interestLabel(r); b.classList.toggle('on', r.interested); });
      if (r.interested) toast('We will remind you before it starts', 'ok');
    } else if (share) {
      openShareEvent((await api.get(`/events/${share.dataset.evshare}`)).event);
    } else {
      await api.post(`/events/${hide.dataset.evhide}/hide`, {});
      document.querySelectorAll(`[data-evcard="${hide.dataset.evhide}"]`).forEach((n) => n.remove());
    }
  } catch (e) { toast(e.message, 'err'); }
}, true);
