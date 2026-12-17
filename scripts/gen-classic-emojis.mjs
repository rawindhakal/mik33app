// Builds the classic emoji packs (Extras, Animal, Fun, Scary, Olympics, Love, Football, Food, Music,
// Free, Feel Good, Chinese New Year, Valentine, Earth Day, Cricket, migBot) as 128px PNGs.
// Artwork: Twemoji by Twitter, CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
// Usage: TW=/path/to/dir-with-node_modules node scripts/gen-classic-emojis.mjs
// (needs @twemoji/svg and @resvg/resvg-js installed in $TW)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const TW = process.env.TW;
const req = createRequire(path.join(TW, 'x.js'));
const { Resvg } = req('@resvg/resvg-js');
const SVG = path.join(TW, 'node_modules/@twemoji/svg');
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const packs = JSON.parse(fs.readFileSync(path.join(root, 'scripts/classic-packs.json'), 'utf8'));
const outWeb = path.join(root, 'public/emojis/c');
const outApp = path.join(root, 'mobile_app/assets/emojis/c');
fs.mkdirSync(outWeb, { recursive: true });
fs.mkdirSync(outApp, { recursive: true });

const cp = (s) => [...s].map((c) => c.codePointAt(0).toString(16)).filter((h) => h !== 'fe0f');
const index = [];
for (const [id, [name, items]] of Object.entries(packs)) {
  const list = [];
  for (const [key, glyph] of items) {
    let file = path.join(SVG, `${cp(glyph).join('-')}.svg`);
    if (!fs.existsSync(file)) { console.warn('missing', id, key, glyph); continue; }
    const png = new Resvg(fs.readFileSync(file), { fitTo: { mode: 'width', value: 128 } }).render().asPng();
    fs.writeFileSync(path.join(outWeb, `${id}_${key}.png`), png);
    fs.writeFileSync(path.join(outApp, `${id}_${key}.png`), png);
    list.push(key);
  }
  index.push([id, name, list]);
}
fs.writeFileSync(path.join(root, 'public/js/classic-emoji-index.js'),
  `// Written by scripts/gen-classic-emojis.mjs. Art: Twemoji (CC-BY 4.0).\nexport const CLASSIC_PACKS = ${JSON.stringify(index)};\n`);
const dart = index.map(([id, name, keys]) => `  ('${id}', '${name}', [${keys.map((k) => `'${k}'`).join(', ')}]),`).join('\n');
fs.writeFileSync(path.join(root, 'mobile_app/lib/core/classic_emoji_index.dart'),
  `// Written by scripts/gen-classic-emojis.mjs. Art: Twemoji (CC-BY 4.0).\nconst classicPacks = <(String, String, List<String>)>[\n${dart}\n];\n`);
console.log('packs', index.length, 'icons', index.reduce((n, p) => n + p[2].length, 0));
