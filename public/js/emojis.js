// mig33's own small emojis. A message holds `:pack_mood:` and it is drawn inline with the text.
import { EMOJI_MOODS, EMOJI_PACKS } from './emoji-index.js';

export { EMOJI_MOODS, EMOJI_PACKS };

const TOKEN = new RegExp(`:(${EMOJI_PACKS.map(([id]) => id).join('|')})_(${EMOJI_MOODS.join('|')}):`, 'g');

export const emojiUrl = (id) => `/emojis/${id}.png`;

export function renderEmojis(safeHtml) {
  return safeHtml.replace(TOKEN, (_all, pack, mood) =>
    `<img class="mx-emoji" src="${emojiUrl(`${pack}_${mood}`)}" alt=":${pack}_${mood}:" title="${pack} ${mood}"/>`);
}

// For one-line previews: replies, banners and notifications.
export const emojiText = (text) => String(text || '').replace(TOKEN, '🙂');
