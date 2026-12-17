// mig33 Store — Avatar Maker, Permanent Avatar Frames, Wardrobe Items,
// Emoticon Packs, Virtual Gifts Catalog, and Daily Rewards (NO merchant/payout).
import { api } from '../api.js';
import { State, refreshMe } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, avatarHtml, giftIconHtml, toast, giftTierClass } from '../ui.js';
import { mountAvatarMaker } from '../avatar-maker.js';
import { stickerUrl } from '../stickers.js';
import { wheelHtml, spinTo } from '../spin-wheel.js';

let container = null;
let storeTab = 'rewards';
let giftCat = 'All';
let catalog = null;

export function focusStoreRewardsTab() {
  storeTab = 'rewards';
  if (container?.isConnected) paint();
}

export async function renderMarket(main) {
  container = main;
  main.innerHTML = `
    <div class="view-head">
      <button class="v2-inline-back" id="mk-back" aria-label="Back">←</button>
      <h2>🛒 mig33 Store</h2>
      <div class="sub">Balance: <b id="st-bal">💳 ${(State.me.mikCredit ?? 0).toLocaleString()} migCredit</b></div>
      <span class="spacer"></span>
      <div class="pill-row">
        <button class="btn-ghost btn-sm" data-st="maker">Avatar Maker</button>
        <button class="btn-ghost btn-sm" data-st="frames">Frames</button>
        <button class="btn-ghost btn-sm" data-st="avatar">Wardrobe</button>
        <button class="btn-ghost btn-sm" data-st="emotes">Emotes</button>
        <button class="btn-ghost btn-sm" data-st="gifts">Gifts</button>
        <button class="btn-ghost btn-sm" data-st="rewards">Daily Rewards</button>
      </div>
    </div>
    <div class="view-body" id="store-body"><div class="muted">Loading store…</div></div>`;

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
    if (bal) bal.textContent = `💳 ${(catalog.mikCredit ?? 0).toLocaleString()} migCredit`;
  } catch (e) {
    toast(e.message, 'err');
  }
}

function paint() {
  $$('[data-st]', container).forEach((b) => b.classList.toggle('active', b.dataset.st === storeTab));
  const body = $('#store-body', container);
  if (!body) return;
  if (storeTab === 'maker') { mountAvatarMaker(body); return; }
  if (storeTab === 'rewards') { paintRewards(body); return; }
  if (!catalog) { body.innerHTML = '<div class="muted">Loading…</div>'; return; }

  if (storeTab === 'frames') paintFrames(body);
  else if (storeTab === 'avatar') paintAvatarItems(body);
  else if (storeTab === 'emotes') paintEmotes(body);
  else if (storeTab === 'gifts') paintGifts(body);
}

function paintFrames(body) {
  const owned = new Set(catalog.owned.frames || []);
  const active = catalog.activeFrame || '';
  body.innerHTML = `
    <div class="row-between" style="margin-bottom:12px">
      <div class="muted">Permanent avatar frames shown around your avatar everywhere on mig33.</div>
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
            <div class="muted" style="margin-bottom:10px">${isOwned ? 'Owned' : `💳 ${f.price.toLocaleString()} migCredit`}</div>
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
  $('#go-maker', body).onclick = () => { storeTab = 'maker'; paint(); };
  wireBuyAndEquip(body);
}

function paintEmotes(body) {
  const owned = new Set(catalog.owned.emotePacks || []);
  body.innerHTML = `
    <div class="muted" style="margin-bottom:12px">Classic mig33 emoticon packs work automatically in every chatroom picker and via shortcodes like <code>:)</code>, <code>(cool)</code>, <code>(love)</code>!</div>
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
          <div class="gift-cost" style="margin-top:8px">💳 ${g.price.toLocaleString()} migCredit</div>
          ${g.reward ? `<div class="muted" style="font-size:11px;color:var(--ok)">+${g.reward} bonus credit to receiver</div>` : ''}
        </div>`).join('')}
    </div>`;
  $$('[data-gcat]', body).forEach((b) => (b.onclick = () => { giftCat = b.dataset.gcat; paintGifts(body); }));
}

async function paintRewards(body) {
  body.innerHTML = '<div class="muted">Loading daily rewards…</div>';
  try {
    const data = await api.get('/store/rewards');
    const dailyPct = Math.min(100, Math.round(((data.dailyClaimed || 0) / Math.max(1, data.dailyMax || 1000000)) * 100));
    const claimableBundleCount =
      (data.missions || []).filter((m) => m.ready).length +
      (data.streak && !data.streak.claimed ? 1 : 0) +
      (data.milestones || []).filter((m) => m.ready).length;
    const fmtK = (n) => (n >= 1000000 ? `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

    body.innerHTML = `
      <div class="rw-hero">
        <div class="row-between" style="gap:10px;flex-wrap:wrap">
          <div>
            <div class="rw-hero-badge">DAILY ACTIVITY REWARDS · ${esc(data.today)}</div>
            <h3 style="margin:4px 0 2px;color:#fff;font-size:18px">Earn up to ${(data.dailyMax || 1000000).toLocaleString()} Coins Daily!</h3>
            <div style="font-size:12.5px;color:rgba(255,255,255,.9)">Claimed today: <b>${(data.dailyClaimed || 0).toLocaleString()} / ${(data.dailyMax || 1000000).toLocaleString()} 💳</b> · 🔥 ${data.streak?.days || 1}-day streak</div>
          </div>
          ${claimableBundleCount > 0
            ? `<button class="rw-claim-all" id="rw-claim-all">Claim All Ready (${claimableBundleCount})</button>`
            : '<span class="rw-hero-pill">Keep playing to unlock more!</span>'}
        </div>
        <div class="rw-track"><div class="rw-fill" style="width:${dailyPct}%"></div></div>
      </div>

      <!-- Free Daily Lucky Spin + 7-Day Streak -->
      <div class="rw-top-grid">
        <div class="card rw-spin-card">
          <div class="row-between" style="margin-bottom:6px">
            <h4 style="margin:0">Free Daily Lucky Spin</h4>
            <span class="rw-tag">${data.spin?.claimed ? 'Used Today' : '1 Free Spin'}</span>
          </div>
          <div class="muted" style="font-size:12px;margin-bottom:8px">Win <b>25,000 to 500,000</b> bonus coins every single day!</div>
          <div id="rw-wheel-host">${wheelHtml(data.spin?.prizes || [], data.spin?.claimed ? (data.spin?.prizes || []).findIndex((p) => p.amount === data.spin?.lastWin) : -1)}</div>
          <button class="${data.spin?.claimed ? 'btn-ghost' : 'btn-primary'}" id="rw-spin-btn" style="width:100%;margin-top:8px" ${data.spin?.claimed ? 'disabled' : ''}>
            ${data.spin?.claimed ? `Won ${(data.spin.lastWin || 0).toLocaleString()} coins today` : 'Spin Now (FREE!)'}
          </button>
        </div>

        <div class="card rw-streak-card">
          <div class="row-between" style="margin-bottom:6px">
            <h4 style="margin:0">🔥 7-Day Login Streak</h4>
            <span class="rw-tag">Day ${data.streak?.dayInCycle || 1} / 7</span>
          </div>
          <div class="muted" style="font-size:12px;margin-bottom:8px">Log in daily for escalating bonuses up to <b>500,000 coins</b>!</div>
          <div class="rw-streak-grid">
            ${(data.streak?.ladder || []).map((amt, i) => {
              const d = i + 1;
              const cur = data.streak?.dayInCycle || 1;
              const cls = d < cur ? 'done' : d === cur ? 'today' : '';
              return `<div class="rw-st-day ${cls}"><span>D${d}</span><b>${fmtK(amt)}</b></div>`;
            }).join('')}
          </div>
          <button class="${data.streak?.claimed ? 'btn-ghost' : 'btn-primary'}" data-claim="streak_bonus" style="width:100%;margin-top:8px" ${data.streak?.claimed ? 'disabled' : ''}>
            ${data.streak?.claimed ? 'Streak Bonus Claimed Today' : `Claim Day ${data.streak?.dayInCycle || 1} (+${(data.streak?.reward || 0).toLocaleString()} 💳)`}
          </button>
        </div>
      </div>

      <!-- Daily Activity Missions -->
      <h4 class="rw-sec-hd">Today's Activity Missions</h4>
      <div class="flex-col" style="margin-bottom:16px">
        ${(data.missions || []).map((m) => {
          const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
          return `
            <div class="card row-between rw-row ${m.ready ? 'ready' : ''}">
              <div class="flex" style="gap:11px;flex:1;min-width:0">
                <span style="font-size:26px">${m.icon}</span>
                <div style="flex:1;min-width:0">
                  <b>${esc(m.title)}</b> <span class="rw-amt-pill">+${Number(m.reward).toLocaleString()} 💳</span>
                  <div class="muted" style="font-size:12px">${esc(m.desc)} · +${m.xp} XP</div>
                  <div class="xp-bar" style="margin-top:5px;max-width:260px"><div class="xp-fill" style="width:${pct}%"></div></div>
                  <div class="muted" style="font-size:11px;margin-top:2px">${m.progress} / ${m.target}</div>
                </div>
              </div>
              ${m.claimed
                ? '<button class="btn-ghost btn-sm" disabled>Claimed</button>'
                : m.ready
                ? `<button class="btn-primary btn-sm" data-claim="${m.code}">Claim +${fmtK(m.reward)}</button>`
                : '<button class="btn-ghost btn-sm" disabled>In progress</button>'}
            </div>`;
        }).join('')}
      </div>

      <!-- One-Time Milestone Rewards -->
      <h4 class="rw-sec-hd">Bonus Milestone Rewards (Up to 1,200,000 Coins)</h4>
      <div class="flex-col">
        ${(data.milestones || []).map((m) => {
          const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
          return `
            <div class="card row-between rw-row ${m.ready ? 'ready' : ''}">
              <div class="flex" style="gap:11px;flex:1;min-width:0">
                <span style="font-size:26px">${m.icon}</span>
                <div style="flex:1;min-width:0">
                  <b>${esc(m.title)}</b> <span class="rw-amt-pill">+${Number(m.reward).toLocaleString()} 💳</span>
                  <div class="muted" style="font-size:12px">${esc(m.desc)} · +${m.xp} XP</div>
                  <div class="xp-bar" style="margin-top:5px;max-width:260px"><div class="xp-fill" style="width:${pct}%"></div></div>
                  <div class="muted" style="font-size:11px;margin-top:2px">${m.progress} / ${m.target}</div>
                </div>
              </div>
              ${m.claimed
                ? '<button class="btn-ghost btn-sm" disabled>Claimed</button>'
                : m.ready
                ? `<button class="btn-primary btn-sm" data-claim="${m.code}">Claim +${fmtK(m.reward)}</button>`
                : '<button class="btn-ghost btn-sm" disabled>Locked</button>'}
            </div>`;
        }).join('')}
      </div>`;

    const claimAll = $('#rw-claim-all', body);
    if (claimAll) {
      claimAll.onclick = async () => {
        claimAll.disabled = true;
        try {
          const res = await api.post('/store/rewards/claim', { code: 'claim_all' });
          State.me.mikCredit = res.mikCredit;
          await loadCatalog();
          paintRewards(body);
        } catch (e) { toast(e.message, 'err'); claimAll.disabled = false; }
      };
    }

    const spinBtn = $('#rw-spin-btn', body);
    if (spinBtn && !data.spin?.claimed) {
      spinBtn.onclick = async () => {
        spinBtn.disabled = true;
        spinBtn.textContent = 'Spinning…';
        const prizes = data.spin?.prizes || [];
        try {
          const res = await api.post('/store/rewards/spin', {});
          const idx = Math.max(0, prizes.findIndex((p) => p.amount === res.reward));
          const host = $('#rw-wheel-host', body);
          await spinTo(host, idx, prizes.length);
          const note = document.createElement('div');
          note.className = 'sw-win';
          note.textContent = `🎉 You won ${Number(res.reward).toLocaleString()} coins!`;
          host.appendChild(note);
          await new Promise((r) => setTimeout(r, 1500));
          State.me.mikCredit = res.mikCredit;
          await loadCatalog();
          paintRewards(body);
        } catch (e) {
          toast(e.message, 'err');
          spinBtn.disabled = false;
          spinBtn.textContent = 'Spin Now (FREE!)';
        }
      };
    }

    $$('[data-claim]', body).forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      try {
        const res = await api.post('/store/rewards/claim', { code: b.dataset.claim });
        State.me.mikCredit = res.mikCredit;
        await loadCatalog();
        paintRewards(body);
      } catch (e) { toast(e.message, 'err'); b.disabled = false; }
    }));
  } catch (e) { body.innerHTML = `<div class="muted">${esc(e.message)}</div>`; }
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
