// Classic mig33 / MigX 3-Step Layered Chibi Avatar Renderer & Maker UI.
// Renders crisp layered vector chibi avatars (gender, skin tone, eyes, brows,
// nose, mouth, hair/headgear, top, bottom, shoes, full outfit, accessory/pet, scene).
import { api } from './api.js';
import { State, renderRailUser } from './app.js';
import { $, $$, esc, toast } from './ui.js';

export const DEFAULT_CHIBI = {
  type: 'chibi',
  gender: 'male',
  skin: 'fair',
  eyes: 'black',
  brows: 'happy',
  nose: 'round',
  mouth: 'smile',
  hair: 'spiky',
  top: 'hoodie_cyan',
  bottom: 'denim',
  shoes: 'runners',
  outfit: 'none',
  acc: 'none',
  scene: 'cyan_sky',
};

export const SKINS = {
  pale:    { fill: '#fde7d9', shade: '#efc7b0', name: 'Pale' },
  fair:    { fill: '#f7cfa9', shade: '#e2ae80', name: 'Fair' },
  tan:     { fill: '#c68642', shade: '#9e6226', name: 'Tan / Dark' },
  darkest: { fill: '#7c4b27', shade: '#593216', name: 'Darkest' },
};

const EYE_COLORS = {
  black: '#1c2430', blue: '#1580c2', brown: '#6c3f1d', green: '#238c43', grey: '#5b6c7a', red: '#c82333',
};

const SCENES = {
  cyan_sky: { name: 'mig33 Sky',    bg: 'linear-gradient(180deg,#52d0f7,#1792c7)', svg: '<rect width="120" height="120" fill="#2cb6e4"/><circle cx="26" cy="24" r="14" fill="rgba(255,255,255,.35)"/><circle cx="96" cy="30" r="10" fill="rgba(255,255,255,.25)"/>' },
  orange:   { name: 'Sunset Orange',bg: 'linear-gradient(180deg,#ff9c38,#df5d06)', svg: '<rect width="120" height="120" fill="#f27a18"/><circle cx="92" cy="26" r="16" fill="#ffe082" opacity=".75"/>' },
  spring:   { name: 'Spring',       bg: 'linear-gradient(180deg,#9be7ff,#7ee081)', svg: '<rect width="120" height="120" fill="#8ce0ff"/><rect y="84" width="120" height="36" fill="#68c96c"/><circle cx="22" cy="94" r="4" fill="#ffeb3b"/><circle cx="98" cy="96" r="4" fill="#ff80ab"/>' },
  autumn:   { name: 'Autumn',       bg: 'linear-gradient(180deg,#ffd180,#e67e22)', svg: '<rect width="120" height="120" fill="#f7b267"/><rect y="86" width="120" height="34" fill="#c96b27"/><circle cx="24" cy="28" r="5" fill="#d94e1f"/><circle cx="96" cy="40" r="4" fill="#e67e22"/>' },
  summer:   { name: 'Summer Beach', bg: 'linear-gradient(180deg,#4fc3f7,#ffe082)', svg: '<rect width="120" height="120" fill="#4fc3f7"/><rect y="74" width="120" height="22" fill="#0288d1"/><rect y="94" width="120" height="26" fill="#ffe082"/><circle cx="96" cy="22" r="12" fill="#fff176"/>' },
  sakura:   { name: 'Sakura Blossom', store: 'bg:sakura', svg: '<rect width="120" height="120" fill="#ffd8e8"/><circle cx="22" cy="22" r="7" fill="#ff8fb8"/><circle cx="96" cy="32" r="6" fill="#ff8fb8"/><circle cx="34" cy="64" r="4" fill="#ffa8c9"/><circle cx="88" cy="72" r="5" fill="#ffa8c9"/>' },
  night:    { name: 'Starry Night',   store: 'bg:night',  svg: '<rect width="120" height="120" fill="#10223b"/><circle cx="94" cy="22" r="10" fill="#fff59d"/><circle cx="24" cy="20" r="2" fill="#fff"/><circle cx="48" cy="14" r="1.5" fill="#fff"/><circle cx="72" cy="34" r="2" fill="#fff"/><circle cx="18" cy="54" r="1.5" fill="#fff"/>' },
};

export const PARTS = {
  eyes: [
    { id: 'black', label: 'Black' }, { id: 'blue', label: 'Blue' }, { id: 'brown', label: 'Brown' },
    { id: 'green', label: 'Green' }, { id: 'grey', label: 'Grey' }, { id: 'red', label: 'Red' }, { id: 'wink', label: 'Wink' },
  ],
  brows: [
    { id: 'happy', label: 'Happy' }, { id: 'arched', label: 'Arched' }, { id: 'thick', label: 'Thick' },
    { id: 'thin', label: 'Thin' }, { id: 'angry', label: 'Angry' }, { id: 'none', label: 'None' },
  ],
  nose: [
    { id: 'round', label: 'Round' }, { id: 'short', label: 'Short' }, { id: 'long', label: 'Long' }, { id: 'none', label: 'None' },
  ],
  mouth: [
    { id: 'smile', label: 'Smiling' }, { id: 'teeth', label: 'Big Grin' }, { id: 'smirk', label: 'Smirk' },
    { id: 'kiss', label: 'Kiss' }, { id: 'surprised', label: 'Surprised' },
  ],
  hair: [
    { id: 'spiky', label: 'Short Spiky' }, { id: 'curls_black', label: 'Black Curls' }, { id: 'curls_blonde', label: 'Blonde Curls' },
    { id: 'bob_brown', label: 'Brown Bob' }, { id: 'ponytail', label: 'Ponytail' }, { id: 'cap', label: 'mig33 Cap' },
    { id: 'beanie', label: 'Orange Beanie' }, { id: 'headphones', label: 'DJ Headphones', store: 'hair:headphones' },
    { id: 'crown', label: 'Royal Crown', store: 'hair:crown' }, { id: 'none', label: 'Bald' },
  ],
  top: [
    { id: 'hoodie_cyan', label: 'mig33 Cyan Hoodie' }, { id: 'hoodie_orange', label: 'mig33 Orange' },
    { id: 'white_tee', label: 'White Tee' }, { id: 'black_tank', label: 'Black Tank' },
    { id: 'basketball', label: 'Basketball #33' }, { id: 'denim_jacket', label: 'Denim Jacket' },
    { id: 'concert', label: 'Black Concert' }, { id: 'button_up', label: 'White Button-Up' },
  ],
  bottom: [
    { id: 'denim', label: 'Denim Jeans' }, { id: 'black_pants', label: 'Black Pants' },
    { id: 'brown', label: 'Brown Chinos' }, { id: 'shorts', label: 'Sport Shorts' }, { id: 'skirt', label: 'Cyan Skirt' },
  ],
  shoes: [
    { id: 'runners', label: 'White Runners' }, { id: 'black', label: 'Black Boots' },
    { id: 'brown', label: 'Brown Shoes' }, { id: 'orange', label: 'Orange Kicks' },
  ],
  outfit: [
    { id: 'none', label: 'None (Mix Top/Bottom)' }, { id: 'grey_suit', label: 'Grey Suit' },
    { id: 'khaki_suit', label: 'Khaki Suit' }, { id: 'suit_black', label: 'Executive Suit', store: 'outfit:suit_black' },
    { id: 'trench', label: 'Trench Coat', store: 'outfit:trench' }, { id: 'superhero', label: 'Hero Cape', store: 'outfit:superhero' },
  ],
  acc: [
    { id: 'none', label: 'None' }, { id: 'nerd_glasses', label: 'Nerd Glasses' },
    { id: 'sunglasses', label: 'Gold Shades', store: 'acc:sunglasses' }, { id: 'guitar', label: 'Rock Guitar', store: 'acc:guitar' },
    { id: 'cat', label: 'Lucky Cat Pet', store: 'acc:cat' }, { id: 'dragon', label: 'Baby Dragon', store: 'acc:dragon' },
    { id: 'car', label: 'Sports Car', store: 'acc:car' },
  ],
  scene: Object.entries(SCENES).map(([id, s]) => ({ id, label: s.name, store: s.store })),
};

export function renderChibiSvg(raw = {}) {
  const c = { ...DEFAULT_CHIBI, ...raw };
  const sk = SKINS[c.skin] || SKINS.fair;
  const sc = SCENES[c.scene] || SCENES.cyan_sky;
  const eyeCol = EYE_COLORS[c.eyes] || '#1c2430';

  // Back hair layer (for long styles)
  let backHair = '';
  if (c.hair === 'curls_black') backHair = '<ellipse cx="60" cy="48" rx="30" ry="30" fill="#1c2026"/>';
  else if (c.hair === 'curls_blonde') backHair = '<ellipse cx="60" cy="48" rx="30" ry="30" fill="#e5b84b"/>';
  else if (c.hair === 'bob_brown') backHair = '<rect x="31" y="24" width="58" height="44" rx="22" fill="#5e3719"/>';
  else if (c.hair === 'ponytail') backHair = '<circle cx="88" cy="44" r="11" fill="#2b211c"/><ellipse cx="60" cy="40" rx="26" ry="22" fill="#2b211c"/>';

  // Top / Full Outfit
  let torso = '';
  let legs = '';
  if (c.outfit && c.outfit !== 'none') {
    const suitCols = {
      suit_black: ['#1d242e', '#ffffff', '#e53935'],
      grey_suit:  ['#617280', '#ffffff', '#189bd0'],
      khaki_suit: ['#b99b6b', '#fff8e7', '#6c4f2b'],
      trench:     ['#a98457', '#3a2b1d', '#d9a441'],
      superhero:  ['#189bd0', '#f27416', '#ffeb3b'],
    }[c.outfit] || ['#1d242e', '#fff', '#f27416'];
    if (c.outfit === 'superhero') {
      torso += '<path d="M34 72 L24 114 L96 114 L86 72 Z" fill="#dc2626"/>';
    }
    torso += `<rect x="40" y="70" width="40" height="28" rx="10" fill="${suitCols[0]}"/><path d="M54 70 L60 85 L66 70 Z" fill="${suitCols[1]}"/><path d="M58 75 L60 87 L62 75 Z" fill="${suitCols[2]}"/>`;
    legs = `<rect x="44" y="94" width="13" height="17" rx="4" fill="${suitCols[0]}"/><rect x="63" y="94" width="13" height="17" rx="4" fill="${suitCols[0]}"/>`;
  } else {
    const topColors = {
      hoodie_cyan: '#189bd0', hoodie_orange: '#f27416', white_tee: '#ffffff', black_tank: '#202630',
      basketball: '#e65100', denim_jacket: '#2c669e', concert: '#1f1d2b', button_up: '#f4f8fb',
    };
    const tc = topColors[c.top] || '#189bd0';
    torso = `<rect x="40" y="70" width="40" height="26" rx="10" fill="${tc}" stroke="rgba(0,0,0,.15)" stroke-width="1"/>`;
    if (c.top === 'basketball') torso += '<text x="60" y="88" text-anchor="middle" font-size="11" font-weight="900" fill="#fff">33</text>';
    if (c.top === 'denim_jacket' || c.top === 'button_up') torso += '<line x1="60" y1="71" x2="60" y2="95" stroke="rgba(0,0,0,.22)" stroke-width="1.5"/>';
    if (c.top === 'hoodie_cyan' || c.top === 'hoodie_orange') torso += '<path d="M52 72 Q60 79 68 72" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="2"/>';

    const botCols = { denim: '#2b5f8f', black_pants: '#222831', brown: '#7d5a3b', shorts: '#324859', skirt: '#1795cb' };
    const bc = botCols[c.bottom] || '#2b5f8f';
    if (c.bottom === 'skirt') {
      legs = `<path d="M41 93 L79 93 L84 106 L36 106 Z" fill="${bc}"/><rect x="46" y="104" width="10" height="8" fill="${sk.fill}"/><rect x="64" y="104" width="10" height="8" fill="${sk.fill}"/>`;
    } else if (c.bottom === 'shorts') {
      legs = `<rect x="43" y="93" width="14" height="10" rx="3" fill="${bc}"/><rect x="63" y="93" width="14" height="10" rx="3" fill="${bc}"/><rect x="46" y="102" width="10" height="9" fill="${sk.fill}"/><rect x="64" y="102" width="10" height="9" fill="${sk.fill}"/>`;
    } else {
      legs = `<rect x="44" y="93" width="13" height="18" rx="4" fill="${bc}"/><rect x="63" y="93" width="13" height="18" rx="4" fill="${bc}"/>`;
    }
  }

  // Shoes
  const shCol = { runners: '#ffffff', black: '#1b2028', brown: '#6c4524', orange: '#f27416' }[c.shoes] || '#ffffff';
  const shoes = `<ellipse cx="50" cy="112" rx="8" ry="4" fill="${shCol}" stroke="#445566" stroke-width="1.2"/><ellipse cx="70" cy="112" rx="8" ry="4" fill="${shCol}" stroke="#445566" stroke-width="1.2"/>`;

  // Eyes
  const eyes = c.eyes === 'wink'
    ? `<circle cx="49" cy="46" r="4" fill="#1c2430"/><circle cx="50.5" cy="44.5" r="1.3" fill="#fff"/><path d="M67 46 Q71 42 75 46" fill="none" stroke="#1c2430" stroke-width="2.4" stroke-linecap="round"/>`
    : `<circle cx="49" cy="46" r="4.2" fill="${eyeCol}"/><circle cx="50.5" cy="44.5" r="1.4" fill="#fff"/><circle cx="71" cy="46" r="4.2" fill="${eyeCol}"/><circle cx="72.5" cy="44.5" r="1.4" fill="#fff"/>`;

  // Eyebrows
  const browsMap = {
    happy:  '<path d="M44 38 Q49 35 54 38 M66 38 Q71 35 76 38" fill="none" stroke="#3b281c" stroke-width="2" stroke-linecap="round"/>',
    arched: '<path d="M44 39 Q49 33 54 38 M66 38 Q71 33 76 39" fill="none" stroke="#3b281c" stroke-width="1.8" stroke-linecap="round"/>',
    thick:  '<path d="M43 38 L55 38 M65 38 L77 38" stroke="#2c1d13" stroke-width="3.2" stroke-linecap="round"/>',
    thin:   '<path d="M45 38 L53 38 M67 38 L75 38" stroke="#3b281c" stroke-width="1.2" stroke-linecap="round"/>',
    angry:  '<path d="M44 36 L54 40 M76 36 L66 40" stroke="#2c1d13" stroke-width="2.4" stroke-linecap="round"/>',
    none:   '',
  };
  const brows = browsMap[c.brows] ?? browsMap.happy;

  // Nose
  const noseMap = {
    round: `<circle cx="60" cy="52" r="2" fill="${sk.shade}"/>`,
    short: `<path d="M59 50 L61 52" stroke="${sk.shade}" stroke-width="2" stroke-linecap="round"/>`,
    long:  `<path d="M60 47 L60 54 L62 54" fill="none" stroke="${sk.shade}" stroke-width="1.8" stroke-linecap="round"/>`,
    none:  '',
  };
  const nose = noseMap[c.nose] ?? noseMap.round;

  // Mouth
  const mouthMap = {
    smile:     '<path d="M53 58 Q60 64 67 58" fill="none" stroke="#7a3228" stroke-width="2.2" stroke-linecap="round"/>',
    teeth:     '<path d="M52 57 Q60 66 68 57 Z" fill="#ffffff" stroke="#7a3228" stroke-width="1.6"/>',
    smirk:     '<path d="M54 59 Q62 61 68 56" fill="none" stroke="#7a3228" stroke-width="2.2" stroke-linecap="round"/>',
    kiss:      '<circle cx="60" cy="59" r="3" fill="#e55370"/>',
    surprised: '<ellipse cx="60" cy="59" rx="3.2" ry="4" fill="#7a3228"/>',
  };
  const mouth = mouthMap[c.mouth] || mouthMap.smile;

  // Front hair / Headgear
  let frontHair = '';
  if (c.hair === 'spiky') frontHair = '<path d="M35 38 C34 18 48 12 60 14 C72 12 86 18 85 38 L80 28 L72 32 L64 24 L54 31 L46 25 L40 32 Z" fill="#232730"/>';
  else if (c.hair === 'curls_black') frontHair = '<path d="M35 38 C36 18 50 14 60 15 C70 14 84 18 85 38 Q74 26 60 28 Q46 26 35 38 Z" fill="#1c2026"/>';
  else if (c.hair === 'curls_blonde') frontHair = '<path d="M35 38 C36 18 50 14 60 15 C70 14 84 18 85 38 Q74 26 60 28 Q46 26 35 38 Z" fill="#e5b84b"/>';
  else if (c.hair === 'bob_brown') frontHair = '<path d="M35 36 C37 17 50 14 60 14 C70 14 83 17 85 36 Q72 25 60 26 Q48 25 35 36 Z" fill="#5e3719"/>';
  else if (c.hair === 'ponytail') frontHair = '<path d="M36 37 C38 18 52 15 60 15 C68 15 82 18 84 37 Q70 26 60 27 Q50 26 36 37 Z" fill="#2b211c"/>';
  else if (c.hair === 'cap') frontHair = '<path d="M34 34 C36 15 84 15 86 34 Z" fill="#189bd0" stroke="#0d5f84" stroke-width="1.5"/><rect x="33" y="30" width="58" height="6" rx="3" fill="#f27416"/><circle cx="60" cy="24" r="5" fill="#fff"/>';
  else if (c.hair === 'beanie') frontHair = '<path d="M35 35 C36 14 84 14 85 35 Z" fill="#f27416" stroke="#b94b04" stroke-width="1.5"/><rect x="34" y="29" width="52" height="7" rx="3" fill="#ff9f3f"/><circle cx="60" cy="14" r="4.5" fill="#ff9f3f"/>';
  else if (c.hair === 'headphones') frontHair = '<path d="M33 44 C33 14 87 14 87 44" fill="none" stroke="#1e293b" stroke-width="4"/><rect x="29" y="38" width="8" height="16" rx="4" fill="#f27416"/><rect x="83" y="38" width="8" height="16" rx="4" fill="#f27416"/>';
  else if (c.hair === 'crown') frontHair = '<path d="M40 28 L44 12 L53 21 L60 10 L67 21 L76 12 L80 28 Z" fill="#fbbf24" stroke="#b45309" stroke-width="1.6"/>';

  // Accessory / Pet layer
  let acc = '';
  if (c.acc === 'sunglasses') acc = '<rect x="40" y="40" width="17" height="10" rx="3" fill="#111" stroke="#fbbf24" stroke-width="1.8"/><rect x="63" y="40" width="17" height="10" rx="3" fill="#111" stroke="#fbbf24" stroke-width="1.8"/><line x1="57" y1="44" x2="63" y2="44" stroke="#fbbf24" stroke-width="2"/>';
  else if (c.acc === 'nerd_glasses') acc = '<rect x="41" y="40" width="16" height="11" rx="3" fill="rgba(255,255,255,.35)" stroke="#1e293b" stroke-width="2"/><rect x="63" y="40" width="16" height="11" rx="3" fill="rgba(255,255,255,.35)" stroke="#1e293b" stroke-width="2"/><line x1="57" y1="45" x2="63" y2="45" stroke="#1e293b" stroke-width="2"/>';
  else if (c.acc === 'guitar') acc = '<text x="86" y="102" font-size="24">🎸</text>';
  else if (c.acc === 'cat') acc = '<text x="84" y="108" font-size="24">🐱</text>';
  else if (c.acc === 'dragon') acc = '<text x="82" y="106" font-size="26">🐉</text>';
  else if (c.acc === 'car') acc = '<text x="74" y="112" font-size="24">🏎️</text>';

  // Blush for female / cute look
  const blush = c.gender === 'female'
    ? '<ellipse cx="42" cy="53" rx="4" ry="2.2" fill="#ff8aa8" opacity=".45"/><ellipse cx="78" cy="53" rx="4" ry="2.2" fill="#ff8aa8" opacity=".45"/>'
    : '';

  return `<svg viewBox="0 0 120 120" class="chibi-svg" aria-hidden="true">
    ${sc.svg}
    ${backHair}
    ${shoes}
    ${legs}
    <!-- arms -->
    <rect x="31" y="72" width="10" height="22" rx="5" fill="${sk.fill}" stroke="rgba(0,0,0,.1)" stroke-width="1"/>
    <rect x="79" y="72" width="10" height="22" rx="5" fill="${sk.fill}" stroke="rgba(0,0,0,.1)" stroke-width="1"/>
    ${torso}
    <!-- neck & ears -->
    <rect x="55" y="64" width="10" height="9" rx="3" fill="${sk.shade}"/>
    <circle cx="35" cy="47" r="5" fill="${sk.fill}"/>
    <circle cx="85" cy="47" r="5" fill="${sk.fill}"/>
    <!-- head -->
    <rect x="36" y="22" width="48" height="46" rx="22" fill="${sk.fill}" stroke="rgba(0,0,0,.12)" stroke-width="1.2"/>
    ${blush}
    ${eyes}
    ${brows}
    ${nose}
    ${mouth}
    ${frontHair}
    ${acc}
  </svg>`;
}

// --- 3-Step Interactive Avatar Maker View -----------------------------------
const SECTIONS = [
  { id: 'face',   label: '😊 Face',   parts: ['eyes', 'brows', 'nose', 'mouth', 'hair'] },
  { id: 'top',    label: '👕 Top',    parts: ['top'] },
  { id: 'bottom', label: '👖 Bottom', parts: ['bottom', 'shoes'] },
  { id: 'full',   label: '🤵 Full',   parts: ['outfit', 'acc'] },
  { id: 'scene',  label: '🌄 Scene',  parts: ['scene'] },
];

export async function mountAvatarMaker(host, { onSaved } = {}) {
  const existing = State.me?.avatar?.type === 'chibi' ? State.me.avatar : DEFAULT_CHIBI;
  let draft = { ...DEFAULT_CHIBI, ...existing };
  let step = State.me?.avatar?.type === 'chibi' ? 3 : 1;
  let activeSection = 'face';
  let activePart = 'hair';
  let owned = new Set();

  try {
    const cat = await api.get('/store/catalog');
    owned = new Set(cat.owned?.avatarItems || []);
  } catch {}

  const paint = () => {
    const preview = `<div class="am-preview-box">
      <div class="avatar-frame frame-${esc(State.me?.activeFrame || 'none')}">
        <div class="am-preview-stage">${renderChibiSvg(draft)}</div>
      </div>
      <div class="am-steps-bar">
        <button class="btn-ghost btn-sm ${step === 1 ? 'active' : ''}" data-step="1">1. Gender</button>
        <button class="btn-ghost btn-sm ${step === 2 ? 'active' : ''}" data-step="2">2. Skin</button>
        <button class="btn-ghost btn-sm ${step === 3 ? 'active' : ''}" data-step="3">3. Customize</button>
      </div>
      <div class="flex" style="justify-content:center;margin-top:8px">
        <button class="btn-ghost btn-sm" id="am-rand">🎲 Randomize</button>
        <button class="btn-primary btn-sm" id="am-save">💾 Save Avatar</button>
      </div>
    </div>`;

    let controls = '';
    if (step === 1) {
      controls = `
        <div class="card">
          <h3>Step 1 — Choose Gender</h3>
          <div class="am-choice-grid">
            ${[['male', '♂ Male'], ['female', '♀ Female']].map(([g, label]) => `
              <button class="am-card-btn ${draft.gender === g ? 'active' : ''}" data-gender="${g}">
                <div style="width:74px;height:74px">${renderChibiSvg({ ...draft, gender: g, hair: g === 'female' ? 'bob_brown' : 'spiky' })}</div>
                <b>${label}</b>
              </button>`).join('')}
          </div>
          <button class="btn-cyan" id="am-next" style="margin-top:12px;width:100%">Next: Skin Tone →</button>
        </div>`;
    } else if (step === 2) {
      controls = `
        <div class="card">
          <h3>Step 2 — Choose Skin Tone</h3>
          <div class="am-choice-grid">
            ${Object.entries(SKINS).map(([k, s]) => `
              <button class="am-card-btn ${draft.skin === k ? 'active' : ''}" data-skin="${k}">
                <div style="width:68px;height:68px">${renderChibiSvg({ ...draft, skin: k })}</div>
                <b>${s.name}</b>
              </button>`).join('')}
          </div>
          <button class="btn-cyan" id="am-next" style="margin-top:12px;width:100%">Next: Customize Look →</button>
        </div>`;
    } else {
      const sec = SECTIONS.find((s) => s.id === activeSection) || SECTIONS[0];
      if (!sec.parts.includes(activePart)) activePart = sec.parts[0];
      const opts = PARTS[activePart] || [];

      controls = `
        <div class="card">
          <div class="pill-row" style="margin-bottom:10px">
            ${SECTIONS.map((s) => `<button class="btn-ghost btn-sm ${s.id === activeSection ? 'active' : ''}" data-sec="${s.id}">${s.label}</button>`).join('')}
          </div>
          ${sec.parts.length > 1 ? `
            <div class="pill-row" style="margin-bottom:10px">
              ${sec.parts.map((p) => `<button class="btn-ghost btn-sm ${p === activePart ? 'active' : ''}" data-part="${p}">${p.toUpperCase()}</button>`).join('')}
            </div>` : ''}
          <div class="am-parts-grid">
            ${opts.map((o) => {
              const locked = o.store && !owned.has(o.store);
              const sel = draft[activePart] === o.id;
              return `
                <button class="am-part-item ${sel ? 'active' : ''} ${locked ? 'locked' : ''}" data-val="${o.id}" data-locked="${locked ? o.store : ''}">
                  <div class="am-mini-prev">${renderChibiSvg({ ...draft, [activePart]: o.id })}</div>
                  <span>${esc(o.label)}</span>
                  ${locked ? '<small class="am-lock-tag">🛒 Store</small>' : ''}
                </button>`;
            }).join('')}
          </div>
        </div>`;
    }

    host.innerHTML = `<div class="am-layout">${preview}<div class="am-controls">${controls}</div></div>`;

    $$('[data-step]', host).forEach((b) => (b.onclick = () => { step = Number(b.dataset.step); paint(); }));
    if ($('#am-next', host)) $('#am-next', host).onclick = () => { step = Math.min(3, step + 1); paint(); };
    $$('[data-gender]', host).forEach((b) => (b.onclick = () => {
      draft.gender = b.dataset.gender;
      if (draft.gender === 'female' && draft.hair === 'spiky') draft.hair = 'bob_brown';
      if (draft.gender === 'male' && draft.hair === 'bob_brown') draft.hair = 'spiky';
      paint();
    }));
    $$('[data-skin]', host).forEach((b) => (b.onclick = () => { draft.skin = b.dataset.skin; paint(); }));
    $$('[data-sec]', host).forEach((b) => (b.onclick = () => { activeSection = b.dataset.sec; paint(); }));
    $$('[data-part]', host).forEach((b) => (b.onclick = () => { activePart = b.dataset.part; paint(); }));
    $$('[data-val]', host).forEach((b) => (b.onclick = () => {
      if (b.dataset.locked) return toast('Unlock this item in the Store → Avatar tab!', 'err');
      draft[activePart] = b.dataset.val;
      if (activePart === 'top' || activePart === 'bottom') draft.outfit = 'none';
      paint();
    }));

    $('#am-rand', host).onclick = () => {
      const pick = (arr) => {
        const free = arr.filter((x) => !x.store || owned.has(x.store));
        return free[Math.floor(Math.random() * free.length)].id;
      };
      draft.skin = Object.keys(SKINS)[Math.floor(Math.random() * 4)];
      draft.eyes = pick(PARTS.eyes);
      draft.brows = pick(PARTS.brows);
      draft.nose = pick(PARTS.nose);
      draft.mouth = pick(PARTS.mouth);
      draft.hair = pick(PARTS.hair);
      draft.top = pick(PARTS.top);
      draft.bottom = pick(PARTS.bottom);
      draft.shoes = pick(PARTS.shoes);
      draft.outfit = 'none';
      draft.acc = pick(PARTS.acc);
      draft.scene = pick(PARTS.scene);
      paint();
    };

    $('#am-save', host).onclick = async () => {
      try {
        const { user } = await api.patch('/users/me', { avatar: draft });
        State.me = user;
        renderRailUser();
        document.dispatchEvent(new CustomEvent('mik:me-updated'));
        toast('Avatar saved! ✨', 'ok');
        onSaved?.(user);
      } catch (e) { toast(e.message, 'err'); }
    };
  };

  paint();
}
