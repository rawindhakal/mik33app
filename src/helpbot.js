// Mik Guide — a friendly help bot auto-added to every user's friend list.
// Answers DM questions about games and earning credits (keyword-based, no API).
import { db } from './db.js';

export const HELPBOT_USERNAME = 'mikguide';

let cachedId = null;
export function getHelpBotId() {
  if (cachedId) return cachedId;
  cachedId = db.prepare('SELECT id FROM users WHERE username = ?').get(HELPBOT_USERNAME)?.id || null;
  return cachedId;
}
export function isHelpBot(userId) {
  return userId && userId === getHelpBotId();
}

const MENU =
  `🤖 Hi! I'm *mivoo Guide*. Ask me about:\n` +
  `• "games" — LowCard, Dice, Teen Patti & Royale Battle\n` +
  `• "earn" or "credit" — how to earn mivooCredit\n` +
  `• "gift" — sending virtual gifts\n` +
  `• "rooms" — finding chatrooms`;

const TOPICS = [
  { k: ['lowcard', 'low card', 'card'], a:
    `🃏 *LowCard:* go to any chatroom and type */lowcard 10* to start (10 = bet in mivooCredit). Others type *!j* to join. Each round type *!d* to draw a card — Ace is high, the lowest card is eliminated each round until one winner takes the pot!` },
  { k: ['dice'], a:
    `🎲 *Dice:* in a chatroom type */dice 10* to start, others *!j* to join. Everyone auto-rolls 2 dice — highest total wins the pot. Quick and fun!` },
  { k: ['earn', 'credit', 'money', 'mikcredit', 'migcredit', 'coin'], a:
    `💳 *Earning mivooCredit:*\n• Win 🃏 LowCard / 🎲 Dice in chatrooms\n• Receive 🎁 gifts from friends\n• Daily rewards, missions & activity\n\nmigCredit is a play-only social currency: it cannot be bought with or exchanged for real money.` },
  { k: ['gift'], a:
    `🎁 *Gifts:* in a chatroom type */gift @username rose* (see */gift list* for all gifts). Gifts you receive add to your profile worth. Gifts have no cash value.` },
  { k: ['merchant', 'sell'], a:
    `🏪 Merchants are no longer part of mivoo. mivooCredit cannot be bought or sold.` },
  { k: ['room', 'chat', 'join'], a:
    `💬 *Chatrooms:* open the *Rooms* tab to browse & search, or check *Recommended for you* on Home. Tap a room to join — each opens in its own tab.` },
  { k: ['withdraw', 'cash', 'real money'], a:
    `💸 mivoo is a social game: mivooCredit and gifts have no real-money value and can't be withdrawn, cashed out or bought. Buying or selling mivooCredit for money breaks the Terms and leads to a ban.` },
];

export function helpReply(text) {
  const t = String(text || '').toLowerCase();
  if (/^(hi|hello|hey|help|menu|start|namaste|\?)\b/.test(t) || t.length < 2) return MENU;
  for (const topic of TOPICS) if (topic.k.some((kw) => t.includes(kw))) return topic.a;
  return `I'm not sure about that 🤔 — try one of these:\n${MENU}`;
}
