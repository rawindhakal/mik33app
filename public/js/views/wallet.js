// Wallet: mivooCredit balance, shortcuts, and the full history loaded as you scroll.
import { icon } from '../icons.js';
import { api } from '../api.js';
import { State, openTab } from '../app.js';
import { $, $$, el, esc, fmtDate } from '../ui.js';

const FILTERS = [['all', 'All'], ['in', 'Received'], ['out', 'Spent']];
let filter = 'all';
let observer = null;

const titleCase = (s) => String(s || 'Activity').replace(/^./, (c) => c.toUpperCase());

function iconFor(reason) {
  const r = String(reason || '').toLowerCase();
  if (/sent to|received from|transfer/.test(r)) return 'send';
  if (/gift/.test(r)) return 'gift';
  if (/reward|streak|mission|daily|milestone|bonus|welcome|drop/.test(r)) return 'star';
  if (/dice|card|patti|cricket|royale|bet|pot|game|won|win/.test(r)) return 'game';
  if (/store|bought|purchase|unlock/.test(r)) return 'store';
  return 'coin';
}

export function renderWallet(root) {
  observer?.disconnect();
  root.innerHTML = `
    <div class="v2-page ui-page">
      <section class="ui-balance">
        <span>mivooCredit balance</span>
        <b data-balance>${(State.me.mikCredit ?? 0).toLocaleString()}</b>
        <div class="ui-balance-month"><span data-in></span><span data-out></span></div>
        <small class="ui-balance-note">mivooCredit is an in-app currency for games, gifts and the store. It has no monetary value and cannot be bought, sold or exchanged for money.</small>
        <div class="ui-balance-actions">
          <button type="button" data-go="transfer">${icon('send', 20)}<span>Send</span></button>
          <button type="button" data-go="rewards">${icon('star', 20)}<span>Earn</span></button>
          <button type="button" data-go="market">${icon('store', 20)}<span>Store</span></button>
        </div>
      </section>
      <div class="ui-seg" role="tablist">
        ${FILTERS.map(([k, l]) => `<button type="button" role="tab" data-f="${k}" class="${k === filter ? 'on' : ''}">${l}</button>`).join('')}
      </div>
      <ul class="ui-ledger"></ul>
      <div class="ui-more" data-more>Loading…</div>
    </div>`;

  const page = $('.ui-page', root);
  const list = $('.ui-ledger', root);
  const more = $('[data-more]', root);
  let before = null;
  let busy = false;
  let finished = false;
  let lastDay = '';
  let generation = 0;

  async function load() {
    if (busy || finished) return;
    busy = true;
    const mine = generation;
    more.textContent = 'Loading…';
    try {
      const res = await api.get(`/credits/history?type=${filter}&limit=30${before ? `&before=${before}` : ''}`);
      if (mine !== generation || !page.isConnected) return;
      $('[data-balance]', root).textContent = res.balance.toLocaleString();
      $('[data-in]', root).textContent = `+${res.month.received.toLocaleString()} in 30 days`;
      $('[data-out]', root).textContent = `−${res.month.spent.toLocaleString()} spent`;
      for (const h of res.history) {
        const at = fmtDate(h.created_at);
        const day = at.split(',')[0]; // local day, matching the time shown
        if (day !== lastDay) {
          lastDay = day;
          list.appendChild(el(`<li class="ui-day">${esc(day)}</li>`));
        }
        const up = h.amount >= 0;
        list.appendChild(el(`<li class="ui-tx ${up ? 'in' : 'out'}">
          <span class="ui-tx-ic">${icon(iconFor(h.reason), 20)}</span>
          <span class="ui-tx-main"><b>${esc(titleCase(h.reason))}</b><small>${esc(at)}</small></span>
          <span class="ui-tx-amt">${up ? '+' : '−'}${Math.abs(h.amount).toLocaleString()}</span></li>`));
      }
      before = res.nextBefore;
      finished = !res.nextBefore;
      more.textContent = finished ? (list.children.length ? 'That’s everything' : 'Nothing here yet') : '';
    } catch (e) {
      more.textContent = `${e.message} · tap to retry`;
    } finally {
      if (mine === generation) busy = false;
    }
    // A tall screen may still show the end of the list after one page.
    if (!finished && more.getBoundingClientRect().top < window.innerHeight + 200 && !more.textContent) load();
  }

  more.onclick = load;
  $$('[data-f]', root).forEach((b) => (b.onclick = () => {
    filter = b.dataset.f;
    $$('[data-f]', root).forEach((x) => x.classList.toggle('on', x === b));
    generation++;
    before = null; busy = false; finished = false; lastDay = '';
    list.innerHTML = '';
    load();
  }));
  $$('[data-go]', root).forEach((b) => (b.onclick = () => {
    if (b.dataset.go === 'rewards') return openTab('rewards');
    openTab(b.dataset.go);
  }));

  observer = new IntersectionObserver((entries) => { if (entries[0].isIntersecting && before) load(); }, { rootMargin: '200px' });
  observer.observe(more);
  load();
}
