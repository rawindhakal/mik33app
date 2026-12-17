// mig33's own small emojis. A message holds `:pack_mood:` and it is drawn inline with the text.
import { EMOJI_MOODS, EMOJI_PACKS } from './emoji-index.js';

import { CLASSIC_PACKS } from './classic-emoji-index.js';

export { EMOJI_MOODS, EMOJI_PACKS };

const CLASSIC = new Set(CLASSIC_PACKS.flatMap(([id, , keys]) => keys.map((k) => `${id}_${k}`)));

// New packs can be added on the server alone: the list is read from /emojis/manifest.json.
export async function loadEmojiManifest() {
  try {
    const m = await fetch('/emojis/manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null));
    if (!m?.packs?.length) return false;
    CLASSIC_PACKS.length = 0;
    CLASSIC.clear();
    for (const p of m.packs) {
      CLASSIC_PACKS.push([p.id, p.name, p.keys]);
      for (const k of p.keys) CLASSIC.add(`${p.id}_${k}`);
    }
    return true;
  } catch { return false; }
}
const CLASSIC_TOKEN = /:([a-z]{2}_[a-z]+):/g;
export const classicUrl = (id) => `/emojis/c/${id}.png`;

const TOKEN = new RegExp(`:(${EMOJI_PACKS.map(([id]) => id).join('|')})_(${EMOJI_MOODS.join('|')}):`, 'g');

export const emojiUrl = (id) => `/emojis/${id}.png`;

export function renderEmojis(safeHtml) {
  return safeHtml
    .replace(TOKEN, (_all, pack, mood) =>
      `<img class="mx-emoji" src="${emojiUrl(`${pack}_${mood}`)}" alt=":${pack}_${mood}:" title="${pack} ${mood}"/>`)
    .replace(CLASSIC_TOKEN, (all, id) => (CLASSIC.has(id) ? `<img class="mx-emoji${id.startsWith('cl_') ? ' cl' : ''}" src="${classicUrl(id)}" alt="${all}" title="${id}"/>` : all));
}

// For one-line previews: replies, banners and notifications.
export const emojiText = (text) => String(text || '').replace(TOKEN, '🙂').replace(CLASSIC_TOKEN, (all, id) => (CLASSIC.has(id) ? '🙂' : all));
