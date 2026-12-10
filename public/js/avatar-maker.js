// mig33 portrait avatars: renderer and maker. The art lives in avatar-parts.js.
import { api } from './api.js';
import { AVATAR } from './avatar-parts.js';
import { State, renderRailUser } from './app.js';
import { $, $$, esc, toast } from './ui.js';

const { parts: PARTS, colors: COLORS, categories: CATEGORIES, defaults: DEFAULTS, body: BODY } = AVATAR;

// Avatars saved by the previous maker are redrawn as portraits with the closest choices.
function fromChibi(old) {
  const pick = (map, key, fallback) => map[key] || fallback;
  const suit = /suit/.test(old.outfit || '') ? 'suit' : { trench: 'trench', superhero: 'hero' }[old.outfit];
  return {
    ...DEFAULTS,
    skin: pick({ pale: 's1', fair: 's2', peach: 's2', tan: 's4', darkest: 's6' }, old.skin, 's2'),
    hair: pick({ spiky: 'quiff', curls_black: 'curls', curls_blonde: 'curls', bob_brown: 'bob', ponytail: 'pony', none: 'none' }, old.hair, 'crop'),
    hairColor: pick({ curls_black: 'black', curls_blonde: 'blonde', spiky: 'black', ponytail: 'black' }, old.hair, 'brown'),
    hat: pick({ cap: 'cap', beanie: 'beanie', headphones: 'headphones', crown: 'crown' }, old.hair, 'none'),
    mouth: pick({ teeth: 'grin', smirk: 'smirk', surprised: 'oh' }, old.mouth, 'smile'),
    eyes: old.eyes === 'wink' ? 'wink' : 'round',
    top: suit || (/hoodie/.test(old.top || '') ? 'hoodie' : 'tee'),
    topColor: /orange/.test(old.top || '') ? 'orange' : 'azure',
    glasses: pick({ sunglasses: 'shades', nerd_glasses: 'round' }, old.acc, 'none'),
    pal: pick({ guitar: 'guitar', cat: 'cat', dragon: 'dragon', car: 'car' }, old.acc, 'none'),
    bg: pick({ orange: 'sunset', spring: 'mint', autumn: 'sunset', summer: 'lemon', sakura: 'sakura', night: 'night' }, old.scene, 'sky'),
  };
}

export function toPersona(avatar) {
  if (avatar?.type === 'persona') return { ...DEFAULTS, ...avatar };
  return avatar?.type === 'chibi' ? fromChibi(avatar) : { ...DEFAULTS };
}

const find = (key, id) => PARTS[key].find((o) => o.id === id) || PARTS[key].find((o) => o.id === DEFAULTS[key]) || PARTS[key][0];
const color = (key, id) => COLORS[key].find((c) => c[0] === id) || COLORS[key].find((c) => c[0] === DEFAULTS[key]);

function darken(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = (shift) => Math.round(((n >> shift) & 255) * 0.72).toString(16).padStart(2, '0');
  return `#${c(16)}${c(8)}${c(0)}`;
}

export function renderAvatarSvg(avatar) {
  const a = toPersona(avatar);
  const [, skin, shade] = color('skin', a.skin);
  const top = color('topColor', a.topColor)[1];
  const tokens = { skin, shade, hair: color('hairColor', a.hairColor)[1], top, topDark: darken(top) };
  const part = Object.fromEntries(Object.keys(PARTS).map((k) => [k, find(k, a[k])]));
  const layers = [
    ...part.bg.layers, ...(part.hair.back || []), ...(part.top.back || []), ...BODY.neck, ...part.top.layers,
    ...BODY.ears, ...part.face.layers, ...BODY.blush, ...part.beard.layers, ...part.eyes.layers, ...part.brows.layers,
    ...BODY.nose, ...part.mouth.layers, ...part.hair.layers, ...part.glasses.layers, ...part.hat.layers, ...part.pal.layers,
  ];
  const paths = layers.map(([d, fill, stroke, width, opacity]) => (
    `<path d="${d}" fill="${tokens[fill] || fill || 'none'}"`
    + (stroke ? ` stroke="${tokens[stroke] || stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"` : '')
    + (opacity < 1 ? ` opacity="${opacity}"` : '') + '/>'
  )).join('');
  return `<svg viewBox="0 0 100 100" class="persona-svg" aria-hidden="true">${paths}</svg>`;
}

export async function mountAvatarMaker(host, { onSaved } = {}) {
  let owned = new Set();
  try {
    const cat = await api.get('/store/catalog');
    owned = new Set(cat.owned?.avatarItems || []);
  } catch {}

  const draft = toPersona(State.me?.avatar);
  draft.type = 'persona';
  let cat = 'skin';
  const locked = (o) => o.store && !owned.has(o.store);

  const paint = () => {
    const swatches = COLORS[cat];
    const choices = swatches
      ? swatches.map(([id, hex]) => `
          <button type="button" class="pa-swatch ${draft[cat] === id ? 'on' : ''}" data-pick="${id}" style="background:${hex}" aria-label="${id}"></button>`).join('')
      : PARTS[cat].map((o) => `
          <button type="button" class="pa-tile ${draft[cat] === o.id ? 'on' : ''}" data-pick="${o.id}">
            ${renderAvatarSvg({ ...draft, [cat]: o.id })}
            <span>${esc(o.label)}</span>
            ${locked(o) ? '<i class="pa-lock">🔒</i>' : ''}
          </button>`).join('');
    const scrollX = $('.pa-tabs', host)?.scrollLeft || 0;
    host.innerHTML = `
      <div class="pa-maker">
        <div class="pa-stage">
          <div class="pa-preview">${renderAvatarSvg(draft)}</div>
          <div class="pa-actions">
            <button type="button" class="btn-ghost" data-shuffle>Shuffle</button>
            <button type="button" class="btn-primary" data-save>Save avatar</button>
          </div>
        </div>
        <div class="pa-tabs" role="tablist">
          ${CATEGORIES.map(([key, label]) => `<button type="button" role="tab" class="pa-tab ${key === cat ? 'on' : ''}" data-cat="${key}">${label}</button>`).join('')}
        </div>
        <div class="${swatches ? 'pa-swatches' : 'pa-grid'}">${choices}</div>
      </div>`;
    $('.pa-tabs', host).scrollLeft = scrollX;

    $$('[data-cat]', host).forEach((b) => (b.onclick = () => { cat = b.dataset.cat; paint(); }));
    $$('[data-pick]', host).forEach((b) => (b.onclick = () => {
      const option = !COLORS[cat] && find(cat, b.dataset.pick);
      if (option && locked(option)) return toast('Unlock this in the Store → Wardrobe', 'err');
      draft[cat] = b.dataset.pick;
      paint();
    }));
    $('[data-shuffle]', host).onclick = () => {
      const any = (list) => list[Math.floor(Math.random() * list.length)];
      for (const key of Object.keys(COLORS)) draft[key] = any(COLORS[key])[0];
      for (const key of Object.keys(PARTS)) draft[key] = any(PARTS[key].filter((o) => !locked(o))).id;
      paint();
    };
    $('[data-save]', host).onclick = async () => {
      try {
        const { user } = await api.patch('/users/me', { avatar: draft });
        State.me = user;
        renderRailUser();
        document.dispatchEvent(new CustomEvent('mik:me-updated'));
        toast('Avatar saved', 'ok');
        onSaved?.(user);
      } catch (e) { toast(e.message, 'err'); }
    };
  };

  paint();
}
