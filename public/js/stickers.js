import { emojiText } from './emojis.js';

// Animated sticker packs sold in migStore. A sticker travels as a message holding only its token.
const TOKEN = /\[st:([a-z]+)_(\d{1,2})\]/g;

export const stickerToken = (id) => `[st:${id}]`;
export const stickerUrl = (id) => {
  const [pack, number] = id.split('_');
  return `/stickers/${pack}/${number}.webp`;
};

export function renderStickers(safeHtml) {
  return safeHtml.replace(TOKEN, (_all, pack, number) =>
    `<img class="st-img" src="/stickers/${pack}/${number}.webp" alt="Sticker" loading="lazy"/>`);
}

// For one-line previews: replies, banners and notifications.
export const stickerText = (text) => emojiText(String(text || '').replace(TOKEN, '🎭 Sticker'));
