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
  `🤖 Hi! I'm *mig Guide*. Ask me about:\n` +
  `• "games" — LowCard, Dice, Teen Patti & Royale Battle\n` +
  `• "earn" or "credit" — how to earn migCredit\n` +
  `• "gift" — sending virtual gifts\n` +
  `• "rooms" — finding chatrooms`;

const TOPICS = [
  { k: ['lowcard', 'low card', 'card'], a:
    `🃏 *LowCard:* go to any chatroom and type */lowcard 10* to start (10 = bet in migCredit). Others type *!j* to join. Each round type *!d* to draw a card — Ace is high, the lowest card is eliminated each round until one winner takes the pot!` },
  { k: ['dice'], a:
    `🎲 *Dice:* in a chatroom type */dice 10* to start, others *!j* to join. Everyone auto-rolls 2 dice — highest total wins the pot. Quick and fun!` },
  { k: ['earn', 'credit', 'money', 'mikcredit', 'migcredit', 'coin'], a:
    `💳 *Earning migCredit:*\n• Win 🃏 LowCard / 🎲 Dice in chatrooms\n• Receive 🎁 gifts (and withdraw their value to cash)\n• Buy from a 🤝 Merchant (Store tab)\n• Daily login & activity give you XP (levels)` },
  { k: ['gift'], a:
    `🎁 *Gifts:* in a chatroom type */gift @username rose* (see */gift list* for all gifts). Gifts you receive add to your profile worth — you can *withdraw* that to real cash (70%) from your Profile.` },
  { k: ['merchant', 'sell'], a:
    `🏪 *Become a merchant:* open the *Store* tab and tap *Request to be a Merchant* (NPR 1000). Merchants transfer migCredit with no daily limit and can resell credit to users.` },
  { k: ['room', 'chat', 'join'], a:
    `💬 *Chatrooms:* open the *Rooms* tab to browse & search, or check *Recommended for you* on Home. Tap a room to join — each opens in its own tab.` },
  { k: ['withdraw', 'cash', 'real money'], a:
    `💸 *Withdraw:* your received-gift value can be cashed out from your *Profile* → "Withdraw gifts to cash". You get 70% in NPR (offline payout, admin-approved).` },
];

export function helpReply(text) {
  const t = String(text || '').toLowerCase();
  if (/^(hi|hello|hey|help|menu|start|namaste|\?)\b/.test(t) || t.length < 2) return MENU;
  for (const topic of TOPICS) if (topic.k.some((kw) => t.includes(kw))) return topic.a;
  return `I'm not sure about that 🤔 — try one of these:\n${MENU}`;
}
