// Entry effects: bought in the Store as packs of entries (several at once), chosen in Settings.
import { api } from './api.js';
import { refreshMe } from './app.js';
import { $, $$, esc, toast } from './ui.js';

const n = (v) => Number(v || 0).toLocaleString('en-US');

/** Store tab: pick how many packs of each effect, then pay for all of them together. */
export async function paintEntryStore(host, onBought) {
  let d;
  try { d = await api.get('/extras/entry-fx'); } catch (e) { host.innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
  const cart = {};
  const total = () => d.fx.reduce((s, f) => s + f.price * (cart[f.code] || 0), 0);
  host.innerHTML = `
    <div class="muted" style="margin-bottom:12px">An entry effect plays when you walk into a chatroom. One pack = ${n(d.perPack)} entries. Choose which one to use in Settings.</div>
    <div class="grid">${d.fx.map((f) => `
      <div class="card" style="text-align:center">
        <div style="font-size:40px;margin-bottom:6px">${f.icon}</div>
        <h3>${esc(f.name)}</h3>
        <div class="muted" style="font-size:12px">💳 ${n(f.price)} / ${n(d.perPack)} entries</div>
        <div class="muted" style="font-size:12px;margin-bottom:8px">${f.left ? `${n(f.left)} entries left` : 'You have none'}</div>
        <div class="efx-qty"><button type="button" data-less="${f.code}" aria-label="Fewer">−</button><b data-qty="${f.code}">0</b><button type="button" data-more="${f.code}" aria-label="More">+</button></div>
      </div>`).join('')}</div>
    <div class="efx-pay"><button type="button" class="btn-primary" data-pay disabled>Choose packs to buy</button></div>`;
  const set = (code, q) => {
    cart[code] = Math.max(0, Math.min(50, q));
    $(`[data-qty="${code}"]`, host).textContent = cart[code];
    const sum = total();
    const pay = $('[data-pay]', host);
    pay.disabled = !sum;
    pay.textContent = sum ? `Buy · 💳 ${n(sum)}` : 'Choose packs to buy';
  };
  $$('[data-more]', host).forEach((b) => (b.onclick = () => set(b.dataset.more, (cart[b.dataset.more] || 0) + 1)));
  $$('[data-less]', host).forEach((b) => (b.onclick = () => set(b.dataset.less, (cart[b.dataset.less] || 0) - 1)));
  $('[data-pay]', host).onclick = async () => {
    const items = Object.entries(cart).filter(([, q]) => q).map(([code, qty]) => ({ code, qty }));
    if (!confirm(`Spend ${n(total())} coins on these entry effects?`)) return;
    $('[data-pay]', host).disabled = true;
    try {
      await api.post('/extras/entry-fx/buy', { items });
      toast('Purchased! ✨', 'ok');
      await refreshMe();
      await onBought?.();
      paintEntryStore(host, onBought);
    } catch (e) { toast(e.message, 'err'); $('[data-pay]', host).disabled = false; }
  };
}

/** Settings block: which of the owned effects plays. */
export async function paintEntryPicker(host, openStore) {
  let d;
  try { d = await api.get('/extras/entry-fx'); } catch (e) { host.innerHTML = `<div class="muted" style="padding:12px">${esc(e.message)}</div>`; return; }
  const row = (code, icon, name, sub) => `<button type="button" class="v2-set-row clickable" data-wear="${code}">
    <span class="v2-set-ic" style="background:#fef3c7">${icon}</span><span class="v2-set-txt"><b>${esc(name)}</b><small>${sub}</small></span>
    <span class="v2-chev">${(d.equipped || 'none') === code ? '✓' : ''}</span></button>`;
  host.innerHTML = row('none', '🚫', 'None', 'No entry effect')
    + d.fx.filter((f) => f.left).map((f) => row(f.code, f.icon, f.name, `${n(f.left)} entries left`)).join('')
    + '<button type="button" class="v2-set-row clickable" data-shop><span class="v2-set-ic" style="background:#dcfce7">🛒</span><span class="v2-set-txt"><b>Get entry effects</b><small>Buy packs with coins in the Store</small></span><span class="v2-chev">›</span></button>';
  $$('[data-wear]', host).forEach((b) => (b.onclick = async () => {
    try { await api.post(`/extras/entry-fx/${b.dataset.wear}`); paintEntryPicker(host, openStore); } catch (e) { toast(e.message, 'err'); }
  }));
  $('[data-shop]', host).onclick = openStore;
}
