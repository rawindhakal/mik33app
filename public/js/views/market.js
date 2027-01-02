// mivoo Store — Avatar Maker, Permanent Avatar Frames, Wardrobe Items,
// Emoticon Packs and the Virtual Gifts Catalog: things you can buy. (Daily rewards live in views/rewards.js.)
import { api } from '../api.js';
import { State, refreshMe, openTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, giftIconHtml, toast, giftTierClass } from '../ui.js';
import { stickerUrl } from '../stickers.js';
import { paintEntryStore } from '../entry-fx.js';

let container = null;
let storeTab = 'frames';
let giftCat = 'All';

/** Opens the Store on a given tab. */
export function openStoreTab(tab) { storeTab = tab; openTab('market'); Tabs.refresh('market'); }
let catalog = null;

export async function renderMarket(main) {
  container = main;
  main.innerHTML = `
    <div class="view-head">
      <button class="v2-inline-back" id="mk-back" aria-label="Back">←</button>
      <h2>🛒 Store</h2><span class="spacer"></span>
      <div class="st2-bal" id="st-bal">💳 ${(State.me.mikCredit ?? 0).toLocaleString()}</div>
    </div>
    <div class="view-body">
      <div class="st2-tabs">
        <button data-st="frames"><span>🖼️</span>Frames</button>
        <button data-st="avatar"><span>👕</span>Wardrobe</button>
        <button data-st="emotes"><span>😎</span>Emotes</button>
        <button data-st="gifts"><span>🎁</span>Gifts</button>
        <button data-st="entry"><span>✨</span>Entry</button>
      </div>
      <div id="store-body"><div class="muted">Loading store…</div></div>
    </div>`;

  $('#mk-back', main).onclick = () => Tabs.goBack();
  $$('[data-st]', main).forEach((b) => (b.onclick = () => { storeTab = b.dataset.st; paint(); }));
  await loadCatalog();
  paint();
}

async function loadCatalog() {
  try {
    catalog = await api.get('/store/catalog');
    State.me.mikCredit = catalog.mikCredit;
    State.me.activeFrame = catalog.activeFrame;
    const bal = $('#st-bal', container);
    if (bal) bal.textContent = `💳 ${(catalog.mikCredit ?? 0).toLocaleString()}`;
  } catch (e) {
    toast(e.message, 'err');
  }
}

function paint() {
  $$('[data-st]', container).forEach((b) => b.classList.toggle('active', b.dataset.st === storeTab));
  const body = $('#store-body', container);
  if (!body) return;
  if (!catalog) { body.innerHTML = '<div class="muted">Loading…</div>'; return; }

  if (storeTab === 'frames') paintFrames(body);
  else if (storeTab === 'avatar') paintAvatarItems(body);
  else if (storeTab === 'emotes') paintEmotes(body);
  else if (storeTab === 'gifts') paintGifts(body);
  else if (storeTab === 'entry') {
    const host = document.createElement('div'); // its own box, so a late reply cannot paint over another tab
    body.replaceChildren(host);
    paintEntryStore(host, loadCatalog);
  }
}

function paintFrames(body) {
  const owned = new Set(catalog.owned.frames || []);
  const active = catalog.activeFrame || '';
  body.innerHTML = `
    <div class="row-between" style="margin-bottom:12px">
      <div class="muted">Permanent avatar frames shown around your avatar everywhere on mivoo.</div>
      ${active ? '<button class="btn-ghost btn-sm" id="unequip-frame">Remove current frame</button>' : ''}
    </div>
    <div class="grid">
      ${catalog.frames.map((f) => {
        const isOwned = owned.has(f.code);
        const isEq = active === f.code;
        return `
          <div class="card" style="text-align:center">
            <div style="display:flex;justify-content:center;margin-bottom:10px">
              ${avatarHtml(State.me.avatar, State.me.username, 'lg', f.code)}
            </div>
            <h3>${f.icon} ${esc(f.name)}</h3>
            <div class="muted" style="margin-bottom:10px">${isOwned ? 'Owned' : `💳 ${f.price.toLocaleString()} mivooCredit`}</div>
            ${isEq
              ? '<button class="btn-ok btn-sm" disabled style="width:100%">Equipped</button>'
              : isOwned
              ? `<button class="btn-cyan btn-sm" data-equip="${f.code}" style="width:100%">Equip Frame</button>`
              : `<button class="btn-primary btn-sm" data-buy-type="frame" data-buy-code="${f.code}" style="width:100%">Buy · ${f.price}</button>`}
          </div>`;
      }).join('')}
    </div>`;

  if ($('#unequip-frame', body)) {
    $('#unequip-frame', body).onclick = async () => {
      await api.post('/store/equip-frame', { frame: '' });
      toast('Frame removed', 'ok');
      await refreshMe();
      await loadCatalog();
      paint();
    };
  }
  wireBuyAndEquip(body);
}

function paintAvatarItems(body) {
  const owned = new Set(catalog.owned.avatarItems || []);
  body.innerHTML = `
    <div class="row-between" style="margin-bottom:12px">
      <div class="muted">Unlock premium outfits, headgear, pets, props &amp; scenes for the <b>Avatar Maker</b>!</div>
      <button class="btn-cyan btn-sm" id="go-maker">Open Avatar Maker</button>
    </div>
    <div class="grid">
      ${catalog.avatarItems.map((it) => {
        const isOwned = owned.has(it.code);
        return `
          <div class="card" style="text-align:center">
            <div style="font-size:40px;margin-bottom:6px">${it.icon}</div>
            <h3>${esc(it.name)}</h3>
            <div class="muted" style="font-size:12px;margin-bottom:10px">${esc(it.category)} · ${isOwned ? 'Unlocked' : `💳 ${it.price}`}</div>
            ${isOwned
              ? '<button class="btn-ok btn-sm" disabled style="width:100%">Owned</button>'
              : `<button class="btn-primary btn-sm" data-buy-type="avatar_item" data-buy-code="${it.code}" style="width:100%">Unlock · ${it.price}</button>`}
          </div>`;
      }).join('')}
    </div>`;
  $('#go-maker', body).onclick = () => openTab('avatar_maker');
  wireBuyAndEquip(body);
}

function paintEmotes(body) {
  const owned = new Set(catalog.owned.emotePacks || []);
  body.innerHTML = `
    <div class="muted" style="margin-bottom:12px">Classic mivoo emoticon packs work automatically in every chatroom picker and via shortcodes like <code>:)</code>, <code>(cool)</code>, <code>(love)</code>!</div>
    <div class="grid">
      ${catalog.emotePacks.map((p) => {
        const isOwned = p.free || owned.has(p.code);
        return `
          <div class="card" style="text-align:center">
            <div style="font-size:38px;margin-bottom:6px">${p.icon}</div>
            <h3>${esc(p.name)}</h3>
            <div class="muted" style="font-size:12px;margin-bottom:10px">${p.count} emoticons · ${p.free ? 'Free' : `💳 ${p.price}`}</div>
            ${isOwned
              ? '<button class="btn-ok btn-sm" disabled style="width:100%">Available in Chat</button>'
              : `<button class="btn-primary btn-sm" data-buy-type="emote_pack" data-buy-code="${p.code}" style="width:100%">Unlock Pack · ${p.price}</button>`}
          </div>`;
      }).join('')}
    </div>
    <h3 style="margin:18px 0 10px">Animated sticker packs</h3>
    <div class="grid">
      ${(catalog.stickerPacks || []).map((p) => `
        <div class="card" style="text-align:center">
          <div class="st-preview">${p.items.slice(0, 4).map((i) => `<img src="${stickerUrl(i.id)}" alt="${esc(i.label)}" loading="lazy"/>`).join('')}</div>
          <h3>${esc(p.name)}</h3>
          <div class="muted" style="font-size:12px;margin-bottom:10px">${p.items.length} stickers · 💳 ${p.price.toLocaleString('en-US')}</div>
          ${owned.has(p.code)
            ? '<button class="btn-ok btn-sm" disabled style="width:100%">Available in Chat</button>'
            : `<button class="btn-primary btn-sm" data-buy-type="emote_pack" data-buy-code="${p.code}" style="width:100%">Buy Pack · ${p.price.toLocaleString('en-US')}</button>`}
        </div>`).join('')}
    </div>`;
  wireBuyAndEquip(body);
}

function paintGifts(body) {
  const cats = ['All', 'Popular', 'Special', 'Event', 'Premium'];
  const list = catalog.gifts.filter((g) => giftCat === 'All' || g.category === giftCat);
  body.innerHTML = `
    <div class="row-between" style="margin-bottom:12px">
      <div class="pill-row">
        ${cats.map((c) => `<button class="btn-ghost btn-sm ${c === giftCat ? 'active' : ''}" data-gcat="${c}">${c}</button>`).join('')}
      </div>
      <span class="muted" style="font-size:12px">Use <code>/gift @user &lt;code&gt;</code> or the 🎁 button in any chatroom!</span>
    </div>
    <div class="grid">
      ${list.map((g) => `
        <div class="card gift-tile ${giftTierClass(g.price)}" style="text-align:center;--ga:${esc(g.color || '#dc2626')}">
          <div style="height:48px;display:flex;align-items:center;justify-content:center;margin-bottom:4px">${giftIconHtml(g.icon, 44)}</div>
          <h3>${esc(g.name)}</h3>
          <div class="muted" style="font-size:12px"><code>/gift @user ${esc(g.code)}</code></div>
          <div class="gift-cost" style="margin-top:8px">💳 ${g.price.toLocaleString()} mivooCredit</div>
          ${g.reward ? `<div class="muted" style="font-size:11px;color:var(--ok)">+${g.reward} bonus credit to receiver</div>` : ''}
        </div>`).join('')}
    </div>`;
  $$('[data-gcat]', body).forEach((b) => (b.onclick = () => { giftCat = b.dataset.gcat; paintGifts(body); }));
}

function wireBuyAndEquip(body) {
  $$('[data-buy-code]', body).forEach((b) => (b.onclick = async () => {
    try {
      await api.post('/store/buy', { itemType: b.dataset.buyType, itemCode: b.dataset.buyCode });
      toast('Purchased! ✨', 'ok');
      await refreshMe();
      await loadCatalog();
      paint();
    } catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-equip]', body).forEach((b) => (b.onclick = async () => {
    try {
      await api.post('/store/equip-frame', { frame: b.dataset.equip });
      toast('Frame equipped! 🖼️', 'ok');
      await refreshMe();
      await loadCatalog();
      paint();
    } catch (e) { toast(e.message, 'err'); }
  }));
}
