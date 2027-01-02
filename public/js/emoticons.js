// Classic mivoo + MigX Emoticon Packs, Text-Sticker Badges & Inline Renderer.
import { $, $$, el, esc } from './ui.js';
import { api } from './api.js';
import { renderStickers, stickerToken, stickerUrl } from './stickers.js';
import { stickerMaker } from './chat-extras.js';
import { renderEmojis, emojiUrl, EMOJI_MOODS, EMOJI_PACKS, loadEmojiManifest } from './emojis.js';
import { CLASSIC_PACKS } from './classic-emoji-index.js';
import { classicUrl } from './emojis.js';

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    const kb = window.innerHeight - window.visualViewport.height;
    if (kb > 150) window.__kbh = kb;
  });
}

loadEmojiManifest();

// Pack definitions: code -> { label, icon, items: [{ code, glyph, pill?, color?, label }] }
export const EMOTE_PACKS_DATA = {
  classic: {
    label: 'Faces',
    icon: '😎',
    items: [
      { code: '(happy)', glyph: '😊', label: 'Happy' },
      { code: '(veryhappy)', glyph: '😁', label: 'Very Happy' },
      { code: '(sad)', glyph: '😢', label: 'Sad' },
      { code: '(cry)', glyph: '😭', label: 'Cry' },
      { code: '(angry)', glyph: '😡', label: 'Angry' },
      { code: '(cool)', glyph: '😎', label: 'Cool' },
      { code: '(blush)', glyph: '☺️', label: 'Blush' },
      { code: '(inlove)', glyph: '😍', label: 'In Love' },
      { code: '(kiss)', glyph: '😘', label: 'Kiss' },
      { code: '(wink)', glyph: '😉', label: 'Wink' },
      { code: '(cheeky)', glyph: '😜', label: 'Cheeky' },
      { code: '(shock)', glyph: '😱', label: 'Shock' },
      { code: '(sleepy)', glyph: '😴', label: 'Sleepy' },
      { code: '(sick)', glyph: '🤒', label: 'Sick' },
      { code: '(angel)', glyph: '😇', label: 'Angel' },
      { code: '(nerd)', glyph: '🤓', label: 'Nerd' },
      { code: '(drooling)', glyph: '🤤', label: 'Drooling' },
      { code: '(dizzy)', glyph: '😵', label: 'Dizzy' },
      { code: '(shhh)', glyph: '🤫', label: 'Shhh' },
      { code: '(speechless)', glyph: '😶', label: 'Speechless' },
      { code: '(punch)', glyph: '👊', label: 'Punch' },
      { code: '(handshake)', glyph: '🤝', label: 'Handshake' },
      { code: '(ok)', glyph: '👌', label: 'OK' },
      { code: '(poo)', glyph: '💩', label: 'Poo' },
      { code: '(vomit)', glyph: '🤮', label: 'Vomit' },
      { code: '(yuck)', glyph: '🤢', label: 'Yuck' },
      { code: '(smoking)', glyph: '🚬', label: 'Smoking' },
      { code: '(cuddle)', glyph: '🤗', label: 'Cuddle' },
      { code: '(curious)', glyph: '🤔', label: 'Curious' },
      { code: '(delicious)', glyph: '😋', label: 'Delicious' },
      { code: '(disgust)', glyph: '😖', label: 'Disgust' },
      { code: '(hypnotized)', glyph: '😵‍💫', label: 'Hypnotized' },
      { code: '(insane)', glyph: '🤪', label: 'Insane' },
      { code: '(silent)', glyph: '🤐', label: 'Silent' },
      { code: '(uff)', glyph: '😮‍💨', label: 'Uff' },
      { code: '(yo)', glyph: '🤟', label: 'Yo!' },
      { code: '(chicken)', glyph: '🐔', label: 'Chicken' },
      { code: '(bum)', glyph: '🍑', label: 'Bum' },
      { code: '(vamp)', glyph: '🧛', label: 'Vampire' },
      { code: '(error)', glyph: '🚫', label: 'Error' },
    ],
  },
  alphabet: {
    label: 'ABC',
    icon: '🔤',
    items: [
      { code: '(gm)',  pill: 'GM',  color: '#f27416', label: 'Good Morning' },
      { code: '(gn)',  pill: 'GN',  color: '#0e6288', label: 'Good Night' },
      { code: '(brb)', pill: 'BRB', color: '#189bd0', label: 'Be Right Back' },
      { code: '(cya)', pill: 'CYA', color: '#2aa840', label: 'See Ya' },
      { code: '(cys)', pill: 'CYS', color: '#0d7fa8', label: 'See You Soon' },
      { code: '(g2g)', pill: 'G2G', color: '#dc3545', label: 'Got To Go' },
      { code: '(sry)', pill: 'SRY', color: '#8b5cf6', label: 'Sorry' },
      { code: '(tc)',  pill: 'TC',  color: '#10b981', label: 'Take Care' },
      { code: '(tq)',  pill: 'TQ',  color: '#ec4899', label: 'Thank You' },
      { code: '(tx)',  pill: 'TX',  color: '#f59e0b', label: 'Thanks' },
      { code: '(bcz)', pill: 'BCZ', color: '#6366f1', label: 'Because' },
      { code: '(gg)',  pill: 'GG',  color: '#f27416', label: 'Good Game' },
    ],
  },
  devil: {
    label: 'Devil',
    icon: '😈',
    items: [
      { code: '(devil_smile)',   glyph: '😈', label: 'Devil Smile' },
      { code: '(devil_mad)',     glyph: '👿', label: 'Devil Mad' },
      { code: '(devil_laugh)',   pill: '😈HA', color: '#b91c1c', label: 'Devil Laugh' },
      { code: '(devil_love)',    pill: '😈❤️', color: '#db2777', label: 'Devil Love' },
      { code: '(devil_sad)',     pill: '😈😢', color: '#7c3aed', label: 'Devil Sad' },
      { code: '(devil_cry)',     pill: '😈😭', color: '#6d28d9', label: 'Devil Cry' },
      { code: '(devil_happy)',   pill: '😈😁', color: '#dc2626', label: 'Devil Happy' },
      { code: '(devil_busy)',    pill: '😈🔥', color: '#ea580c', label: 'Devil Busy' },
      { code: '(devil_offline)', pill: '😈💤', color: '#475569', label: 'Devil Sleep' },
    ],
  },
  love: {
    label: 'Love',
    icon: '💘',
    items: [
      { code: '(love)',         glyph: '❤️', label: 'Love' },
      { code: '(broken_heart)', glyph: '💔', label: 'Broken Heart' },
      { code: '(cupid)',        glyph: '💘', label: 'Cupid' },
      { code: '(diamond_ring)', glyph: '💍', label: 'Ring' },
      { code: '(flowers)',      glyph: '💐', label: 'Flowers' },
      { code: '(kiss_u)',       glyph: '💋', label: 'Kiss U' },
      { code: '(miss_u)',       pill: 'MISS U', color: '#e11d48', label: 'Miss U' },
      { code: '(red_lips)',     glyph: '👄', label: 'Red Lips' },
      { code: '(rose)',         glyph: '🌹', label: 'Rose' },
      { code: '(love_sms)',     glyph: '💌', label: 'Love Letter' },
      { code: '(hearts)',       glyph: '💞', label: 'Hearts' },
      { code: '(hug)',          glyph: '🫂', label: 'Hug' },
      { code: '(i)',            pill: 'I ❤️', color: '#ec4899', label: 'I Love' },
      { code: '(u)',            pill: '❤️ U', color: '#ec4899', label: 'Love U' },
    ],
  },
  migbot: {
    label: 'Bot tags',
    icon: '🤖',
    items: [
      { code: '(mig_hi)',    pill: '🤖 HI!',   color: '#189bd0', label: 'mivoo Hi' },
      { code: '(mig_lol)',   pill: '🤖 LOL',   color: '#f27416', label: 'mivoo LOL' },
      { code: '(mig_cool)',  pill: '🤖 COOL',  color: '#0d6288', label: 'mivoo Cool' },
      { code: '(mig_love)',  pill: '🤖 ❤️',    color: '#e11d48', label: 'mivoo Love' },
      { code: '(mig_win)',   pill: '🤖 WIN!',  color: '#2aa840', label: 'mivoo Win' },
      { code: '(mig_gg)',    pill: '🤖 GG',    color: '#189bd0', label: 'mivoo GG' },
      { code: '(mig_cry)',   pill: '🤖 😭',    color: '#64748b', label: 'mivoo Cry' },
      { code: '(mig_mad)',   pill: '🤖 GRR!',  color: '#dc2626', label: 'mivoo Mad' },
      { code: '(mig_rich)',  pill: '🤖 💳',    color: '#d97706', label: 'mivoo Rich' },
      { code: '(mig_party)', pill: '🤖 🎉',    color: '#9333ea', label: 'mivoo Party' },
      { code: '(mig_sleep)', pill: '🤖 ZZZ',   color: '#334155', label: 'mivoo Sleep' },
      { code: '(mig_vip)',   pill: '🤖 ★',   color: '#f27416', label: 'mivoo Star' },
    ],
  },
  extra: {
    label: 'Extra',
    icon: '🎸',
    items: [
      { code: '(football)',   glyph: '⚽', label: 'Football' },
      { code: '(guitar)',     glyph: '🎸', label: 'Guitar' },
      { code: '(music)',      glyph: '🎵', label: 'Music' },
      { code: '(dragon)',     glyph: '🐉', label: 'Dragon' },
      { code: '(tiger)',      glyph: '🐯', label: 'Tiger' },
      { code: '(dog)',        glyph: '🐶', label: 'Dog' },
      { code: '(monkey)',     glyph: '🐵', label: 'Monkey' },
      { code: '(rabbit)',     glyph: '🐰', label: 'Rabbit' },
      { code: '(redcard)',    glyph: '🟥', label: 'Red Card' },
      { code: '(yellowcard)', glyph: '🟨', label: 'Yellow Card' },
      { code: '(drums)',      glyph: '🥁', label: 'Drums' },
      { code: '(mic)',        glyph: '🎤', label: 'Microphone' },
      { code: '(bells)',      glyph: '🔔', label: 'Bells' },
      { code: '(thumbsup)',   glyph: '👍', label: 'Thumbs Up' },
      { code: '(crown)',      glyph: '👑', label: 'Crown' },
      { code: '(trophy)',     glyph: '🏆', label: 'Trophy' },
      { code: '(fire)',       glyph: '🔥', label: 'Fire' },
      { code: '(star)',       glyph: '⭐', label: 'Star' },
      { code: '(dice)',       glyph: '🎲', label: 'Dice' },
      { code: '(cards)',      glyph: '🃏', label: 'Cards' },
    ],
  },
  festive: {
    label: 'Festive',
    icon: '🎉',
    store: 'festive',
    items: [
      { code: '(party)', glyph: '🥳', label: 'Party' }, { code: '(confetti)', glyph: '🎊', label: 'Confetti' },
      { code: '(fireworks)', glyph: '🎆', label: 'Fireworks' }, { code: '(sparkler)', glyph: '🎇', label: 'Sparkler' },
      { code: '(champagne)', glyph: '🍾', label: 'Champagne' }, { code: '(cake)', glyph: '🎂', label: 'Cake' },
      { code: '(giftbox)', glyph: '🎁', label: 'Gift' }, { code: '(balloon)', glyph: '🎈', label: 'Balloon' },
      { code: '(diya)', glyph: '🪔', label: 'Diya' }, { code: '(lantern)', glyph: '🏮', label: 'Lantern' },
      { code: '(tree)', glyph: '🎄', label: 'Tree' }, { code: '(santa)', glyph: '🎅', label: 'Santa' },
      { code: '(clink)', glyph: '🥂', label: 'Cheers' }, { code: '(tada)', glyph: '🎉', label: 'Tada' },
      { code: '(hny)', pill: 'HAPPY NEW YEAR', color: '#e11d48', label: 'New Year' },
      { code: '(hbd)', pill: 'HBD! 🎂', color: '#f27416', label: 'Birthday' },
    ],
  },
  halloween: {
    label: 'Spooky',
    icon: '🎃',
    store: 'halloween',
    items: [
      { code: '(pumpkin)', glyph: '🎃', label: 'Pumpkin' }, { code: '(ghost)', glyph: '👻', label: 'Ghost' },
      { code: '(skull)', glyph: '💀', label: 'Skull' }, { code: '(bat)', glyph: '🦇', label: 'Bat' },
      { code: '(spider)', glyph: '🕷️', label: 'Spider' }, { code: '(web)', glyph: '🕸️', label: 'Web' },
      { code: '(witch)', glyph: '🧙‍♀️', label: 'Witch' }, { code: '(zombie)', glyph: '🧟', label: 'Zombie' },
      { code: '(fullmoon)', glyph: '🌕', label: 'Full Moon' }, { code: '(candy)', glyph: '🍬', label: 'Candy' },
      { code: '(boo)', pill: 'BOOO! 👻', color: '#7c3aed', label: 'Boo!' },
      { code: '(spooky)', pill: 'SPOOKY', color: '#ea580c', label: 'Spooky' },
    ],
  },
};

// The phone keyboard already has every plain emoji / face, so the picker only offers what it does not:
// the text badges (pills) of the free packs, plus everything inside the paid packs.
const packItems = (p) => (p.store ? p.items : p.items.filter((it) => it.pill));

// Build lookup map of (shortcode) -> item
const CODE_MAP = new Map();
for (const pack of Object.values(EMOTE_PACKS_DATA)) {
  for (const item of pack.items) CODE_MAP.set(item.code.toLowerCase(), item);
}

// Classic ASCII mivoo shortcodes (operating on HTML-escaped strings!)
const ASCII_RULES = [
  [/&lt;3/g, '❤️'],
  [/(^|\s)O:\)/gi, '$1😇'],
  [/(^|\s):'\(/g, '$1😢'],
  [/(^|\s)&gt;:\(/g, '$1😡'],
  [/(^|\s):-\)|(^|\s):\)/g, '$1$2😊'],
  [/(^|\s):-D|(^|\s):D/g, '$1$2😁'],
  [/(^|\s);-\)|(^|\s);\)/g, '$1$2😉'],
  [/(^|\s):-\(|(^|\s):\(/g, '$1$2😢'],
  [/(^|\s):-P|(^|\s):P|(^|\s):p/g, '$1$2$3😜'],
  [/(^|\s)B\)/g, '$1😎'],
  [/(^|\s):\*/g, '$1😘'],
];

// Convert escaped message HTML to include classic inline emoticons & glossy pill badges.
export function renderEmoticonsHtml(escapedHtml) {
  let out = renderEmojis(renderStickers(escapedHtml)).replace(/\([a-z0-9_]+\)/gi, (match) => {
    const it = CODE_MAP.get(match.toLowerCase());
    if (!it) return match;
    if (it.pill) {
      return `<span class="em-pill" style="background:${it.color || '#189bd0'}" title="${esc(it.label)}">${esc(it.pill)}</span>`;
    }
    return `<span class="em-glyph" title="${esc(it.label)}">${it.glyph}</span>`;
  });
  for (const [re, rep] of ASCII_RULES) out = out.replace(re, rep);
  return out;
}

let lastTab = 'all';
let lastEmojiPack = EMOJI_PACKS[0][0];

// Popover emoticon & emoji picker anchored above the chat composer.
export function openEmotePicker(anchor, onPick, ownedPacks = [], onSticker = null, onBackspace = null) {
  if (document.querySelector('.emote-pop')) { document.querySelector('.emote-pop').remove(); anchor.closest?.('.room-view')?.classList.remove('emote-open'); return; }
  const ownedSet = new Set(ownedPacks);
  let activeTab = (lastTab === 'stickers' && !onSticker) || lastTab === 'unicode' || lastTab === 'classic' || lastTab === 'extra' ? 'all' : lastTab;
  let stickerPacks = null;
  let stickerPack = null;

  const pop = el(`<div class="emote-pop dock">
    <div class="emote-head"><div class="emote-tabs" data-etabs></div><button type="button" class="emote-bs" data-bs aria-label="Backspace" title="Backspace">⌫</button><button type="button" class="emote-x" data-ex aria-label="Close emoticons">✕</button></div>
    <div class="emote-grid" data-egrid></div>
  </div>`);
  // Sits right under the message box, at the height of the phone keyboard (the last one seen).
  const wrap = anchor.closest?.('.mx-composer-wrap');
  pop.style.setProperty('--kbh', `${Math.round(window.__kbh || Math.min(Math.max(window.innerHeight * 0.4, 260), 340))}px`);
  if (wrap) { wrap.after(pop); document.activeElement?.blur?.(); } else { document.body.appendChild(pop); pop.classList.add('float'); }

  const tabs = [
    { id: 'all', icon: '✨', label: 'All' },
    ...CLASSIC_PACKS.map(([id, name, keys]) => ({ id: `cp:${id}`, icon: `<img class="mx-emoji" src="${classicUrl(`${id}_${keys[Math.min(8, keys.length - 1)]}`)}" alt=""/>`, label: name })),
    { id: 'mini', icon: `<img class="mx-emoji" src="${emojiUrl('momo_happy')}" alt=""/>`, label: 'mivoo' },
    ...Object.entries(EMOTE_PACKS_DATA).filter(([, p]) => packItems(p).length).map(([id, p]) => ({
      id, icon: p.icon, label: p.label, locked: p.store && !ownedSet.has(p.store),
    })),
    ...(onSticker ? [{ id: 'stickers', icon: '🎭', label: 'Stickers' }] : []),
  ];

  const render = () => {
    const tHost = $('[data-etabs]', pop);
    const gHost = $('[data-egrid]', pop);
    tHost.innerHTML = tabs.map((t) =>
      `<button class="emote-tab ${t.id === activeTab ? 'active' : ''}" data-et="${t.id}" title="${esc(t.label)}">${t.icon} <span>${esc(t.label)}</span>${t.locked ? '🔒' : ''}</button>`
    ).join('');
    $$('[data-et]', tHost).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      activeTab = lastTab = b.dataset.et;
      render();
    }));

    gHost.classList.toggle('is-stickers', activeTab === 'stickers' || activeTab === 'mini' || activeTab === 'all' || activeTab.startsWith('cp:'));
    if (activeTab === 'all') {
      paintAll(gHost);
    } else if (activeTab === 'stickers') {
      paintStickers(gHost);
    } else if (activeTab.startsWith('cp:')) {
      paintClassic(gHost, activeTab.slice(3));
    } else if (activeTab === 'mini') {
      paintEmojis(gHost);
    } else {
      const pack = EMOTE_PACKS_DATA[activeTab];
      const locked = pack.store && !ownedSet.has(pack.store);
      if (locked) {
        gHost.innerHTML = `<div class="muted" style="grid-column:1/-1;text-align:center;padding:24px">🔒 Unlock the <b>${esc(pack.label)}</b> pack in the <b>Store → Emotes</b> tab!</div>`;
      } else {
        gHost.innerHTML = packItems(pack).map((it) => `
          <button class="emote-cell ${it.pill ? 'is-pill' : ''}" data-ins="${esc(it.code)}" title="${esc(it.label)} ${esc(it.code)}">
            ${it.pill ? `<span class="em-pill" style="background:${it.color}">${esc(it.pill)}</span>` : it.glyph}
          </button>`).join('');
      }
    }

    $$('[data-ins]', gHost).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
      const m = /^:([a-z]{2})_([a-z]+):$/.exec(b.dataset.ins);
      if (m) {
        const rk = `mig33_recent_${m[1]}`;
        const r = JSON.parse(localStorage.getItem(rk) || '[]').filter((x) => x !== m[2]);
        localStorage.setItem(rk, JSON.stringify([m[2], ...r].slice(0, 8)));
      }
      onPick(b.dataset.ins);
    }));
  };

  // Every picture emoji in one list that scrolls up and down: Classic first, then the other packs.
  function paintAll(host) {
    const cell = (tok, url, k) => `<button type="button" class="cl-cell all" data-ins="${tok}" title="${tok}"><img src="${url}" alt="${k}" loading="lazy"/></button>`;
    host.innerHTML = [
      ...CLASSIC_PACKS.map(([pid, name, keys]) => `<div class="all-h">${esc(name)}</div><div class="cl-grid">${keys.map((k) => cell(`:${pid}_${k}:`, classicUrl(`${pid}_${k}`), k)).join('')}</div>`),
      ...EMOJI_PACKS.map(([id, name]) => `<div class="all-h">mivoo · ${esc(name)}</div><div class="cl-grid">${EMOJI_MOODS.map((m) => cell(`:${id}_${m}:`, emojiUrl(`${id}_${m}`), m)).join('')}</div>`),
    ].join('');
  }

  function paintClassic(host, pid) {
    const pack = CLASSIC_PACKS.find(([id]) => id === pid) || CLASSIC_PACKS[0];
    const rk = `mig33_recent_${pid}`;
    const recent = JSON.parse(localStorage.getItem(rk) || '[]').slice(0, 8);
    const cell = (k) => `<button type="button" class="cl-cell" data-ins=":${pid}_${k}:" title=":${pid}_${k}:">
          <img src="${classicUrl(`${pid}_${k}`)}" alt="${k}" loading="lazy"/><small>${k}</small></button>`;
    host.innerHTML = `
      ${recent.length ? `<div class="cl-recent"><b>Recent</b>${recent.map((k) => `<button type="button" class="cl-mini" data-ins=":${pid}_${k}:"><img src="${classicUrl(`${pid}_${k}`)}" alt="${k}"/></button>`).join('')}</div>` : ''}
      <div class="cl-grid">${pack[2].map(cell).join('')}</div>`;
  }

  function paintEmojis(host) {
    const scrolled = host.querySelector('.st-packs')?.scrollLeft || 0;
    host.innerHTML = `
      <div class="st-packs">${EMOJI_PACKS.map(([id, name]) => `
        <button type="button" class="st-pack ${id === lastEmojiPack ? 'on' : ''}" data-epack="${id}" title="${esc(name)}">
          <img src="${emojiUrl(`${id}_happy`)}" alt="${esc(name)}" loading="lazy"/>
        </button>`).join('')}</div>
      <div class="st-note"><b>${esc(EMOJI_PACKS.find(([id]) => id === lastEmojiPack)[1])}</b></div>
      <div class="st-grid mini">${EMOJI_MOODS.map((mood) => `
        <button type="button" class="st-cell" data-ins=":${lastEmojiPack}_${mood}:" title="${mood}">
          <img src="${emojiUrl(`${lastEmojiPack}_${mood}`)}" alt="${mood}"/>
        </button>`).join('')}</div>`;
    host.querySelector('.st-packs').scrollLeft = scrolled;
    $$('[data-epack]', host).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      lastEmojiPack = b.dataset.epack;
      render();
    }));
  }

  async function paintMine(host, packs) {
    let mine = [];
    try { mine = (await api.get('/extras/stickers/mine')).stickers; } catch { /* empty */ }
    host.innerHTML = `
      <div class="st-packs"><button type="button" class="st-pack on" data-pack="__mine">⭐</button>${packs.map((p) => `<button type="button" class="st-pack" data-pack="${p.code}"><img src="${stickerUrl(p.items[0].id)}" alt="" loading="lazy"/></button>`).join('')}</div>
      <div class="st-note"><b>My stickers</b> · tap to send, long-press to delete</div>
      <div class="st-grid"><button type="button" class="st-cell" data-make title="Make a sticker" style="font-size:28px">➕</button>${mine.map((m) => `<button type="button" class="st-cell" data-cs="${m.id}"><img src="${m.url}" alt="Sticker" loading="lazy"/></button>`).join('')}</div>`;
    $$('[data-pack]', host).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); stickerPack = b.dataset.pack; render(); }));
    $('[data-make]', host).onclick = (e) => { e.stopPropagation(); stickerMaker(() => render()); };
    $$('[data-cs]', host).forEach((b) => {
      let t = null, fired = false;
      b.onpointerdown = () => { fired = false; t = setTimeout(async () => { fired = true; if (confirm('Delete this sticker?')) { await api.del(`/extras/stickers/${b.dataset.cs}`); render(); } }, 700); };
      b.onpointerup = b.onpointerleave = () => { if (t) clearTimeout(t); };
      b.onclick = (e) => { e.stopPropagation(); if (fired) return; close(); onSticker(`[cs:${b.dataset.cs}]`); };
    });
  }

  function paintStickers(host) {
    if (!stickerPacks) {
      host.innerHTML = '<div class="st-note">Loading stickers…</div>';
      api.get('/store/catalog').then((c) => {
        stickerPacks = c.stickerPacks || [];
        (c.owned?.emotePacks || []).forEach((code) => ownedSet.add(code));
        if (pop.isConnected && activeTab === 'stickers') render();
      }).catch(() => { host.innerHTML = '<div class="st-note">Could not load stickers.</div>'; });
      return;
    }
    // Owned packs come first so they are one tap away.
    const packs = [...stickerPacks].sort((a, b) => ownedSet.has(b.code) - ownedSet.has(a.code));
    if (stickerPack === '__mine') return paintMine(host, packs);
    const pack = packs.find((p) => p.code === stickerPack) || packs[0];
    const locked = !ownedSet.has(pack.code);
    host.innerHTML = `
      <div class="st-packs"><button type="button" class="st-pack" data-pack="__mine" title="My stickers">⭐</button>${packs.map((p) => `
        <button type="button" class="st-pack ${p === pack ? 'on' : ''}" data-pack="${p.code}" title="${esc(p.name)}">
          <img src="${stickerUrl(p.items[0].id)}" alt="${esc(p.name)}" loading="lazy"/>${ownedSet.has(p.code) ? '' : '<i>🔒</i>'}
        </button>`).join('')}</div>
      <div class="st-note"><b>${esc(pack.name)}</b>${locked ? ` · 💳 ${pack.price.toLocaleString('en-US')} in migStore → Emotes` : ''}</div>
      <div class="st-grid ${locked ? 'locked' : ''}">${pack.items.map((i) => `
        <button type="button" class="st-cell" data-sticker="${i.id}" title="${esc(i.label)}" ${locked ? 'disabled' : ''}>
          <img src="${stickerUrl(i.id)}" alt="${esc(i.label)}" loading="lazy"/>
        </button>`).join('')}</div>`;
    $$('[data-pack]', host).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      stickerPack = b.dataset.pack;
      render();
    }));
    $$('[data-sticker]', host).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      close();
      onSticker(stickerToken(b.dataset.sticker));
    }));
  }

  render();
  const close = () => { pop.remove(); document.removeEventListener('keydown', onEsc); anchor.closest?.('.room-view')?.classList.remove('emote-open'); };
  const onEsc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onEsc);
  $('[data-ex]', pop).onclick = (e) => { e.stopPropagation(); close(); };
  const bs = $('[data-bs]', pop);
  if (!onBackspace) bs.remove();
  else {
    let t = null;
    const stop = () => { clearTimeout(t); clearInterval(t); t = null; };
    bs.onpointerdown = (e) => { e.preventDefault(); onBackspace(); t = setTimeout(() => { t = setInterval(onBackspace, 70); }, 380); };
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) bs.addEventListener(ev, stop);
  }
  anchor.closest?.('.room-view')?.classList.add('emote-open');


}
