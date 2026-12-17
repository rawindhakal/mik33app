// mig33's own small emojis. A message holds `:pack_mood:` and it is drawn inline with the text.
import { EMOJI_MOODS, EMOJI_PACKS } from './emoji-index.js';

import { CLASSIC_PACKS } from './classic-emoji-index.js';

export { EMOJI_MOODS, EMOJI_PACKS };

const CLASSIC = new Set(CLASSIC_PACKS.flatMap(([id, , keys]) => keys.map((k) => `${id}_${k}`)));
const CLASSIC_TOKEN = /:([a-z]{2}_[a-z]+):/g;
export const classicUrl = (id) => `/emojis/c/${id}.png`;

const TOKEN = new RegExp(`:(${EMOJI_PACKS.map(([id]) => id).join('|')})_(${EMOJI_MOODS.join('|')}):`, 'g');

export const emojiUrl = (id) => `/emojis/${id}.png`;

export function renderEmojis(safeHtml) {
  return safeHtml
    .replace(TOKEN, (_all, pack, mood) =>
      `<img class="mx-emoji" src="${emojiUrl(`${pack}_${mood}`)}" alt=":${pack}_${mood}:" title="${pack} ${mood}"/>`)
    .replace(CLASSIC_TOKEN, (all, id) => (CLASSIC.has(id) ? `<img class="mx-emoji" src="${classicUrl(id)}" alt="${all}" title="${id}"/>` : all));
}

// For one-line previews: replies, banners and notifications.
export const emojiText = (text) => String(text || '').replace(TOKEN, '🙂').replace(CLASSIC_TOKEN, (all, id) => (CLASSIC.has(id) ? '🙂' : all));
