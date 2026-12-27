import { emojiText } from './emojis.js';

// Animated sticker packs sold in migStore. A sticker travels as a message holding only its token.
const TOKEN = /\[st:([a-z]+)_(\d{1,2})\]/g;

export const stickerToken = (id) => `[st:${id}]`;
export const stickerUrl = (id) => {
  const [pack, number] = id.split('_');
  return `/stickers/${pack}/${number}.webp`;
};

export function renderStickers(safeHtml) {
  safeHtml = safeHtml.replace(/\[post:(\d{1,9})\]/g, (_a, id) => `<span class="sp-card" data-post="${id}">📰 Loading post…</span>`);
  safeHtml = safeHtml.replace(/\[gift:(\d{1,12})(?:\|[^\]]*)?\]/g, (_a, id) => `<span class="sp-card" data-gift="${id}">🎁 Loading gift…</span>`);
  safeHtml = safeHtml.replace(/\[event:(\d{1,9})(?:\|[^\]]*)?\]/g, (_a, id) => `<span class="sp-card" data-event="${id}">🎟️ Loading event…</span>`);
  safeHtml = safeHtml.replace(/\[cs:(\d{1,9})\]/g, (_a, id) => `<img class="st-img" src="/api/extras/stickers/${id}/img" alt="Sticker" loading="lazy"/>`);
  return safeHtml.replace(TOKEN, (_all, pack, number) =>
    `<img class="st-img" src="/stickers/${pack}/${number}.webp" alt="Sticker" loading="lazy"/>`);
}

// For one-line previews: replies, banners and notifications.
export const stickerText = (text) => emojiText(String(text || '').replace(/\[post:\d+\]/g, '📰 Shared a post').replace(/\[gift:\d+(?:\|([^\]]*))?\]/g, (_a, name) => `🎁 ${name || 'Shared a gift'}`).replace(/\[event:\d+(?:\|([^\]]*))?\]/g, (_a, name) => `🎟️ ${name || 'Shared an event'}`).replace(/\[cs:\d+\]/g, '🎭 Sticker').replace(TOKEN, '🎭 Sticker'));
