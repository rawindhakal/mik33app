// Draws a saved avatar. Kept free of app code so public pages can use it without starting the app.
import { AVATAR } from './avatar-parts.js';

export const { parts: PARTS, colors: COLORS, categories: CATEGORIES, defaults: DEFAULTS, body: BODY } = AVATAR;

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

export const find = (key, id) => PARTS[key].find((o) => o.id === id) || PARTS[key].find((o) => o.id === DEFAULTS[key]) || PARTS[key][0];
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
