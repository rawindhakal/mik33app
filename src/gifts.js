// Virtual gift system (classic mivoo + MigX catalog). Users spend mivooCredit to send
// gifts to others; recipients accumulate a gift count + total worth on their profile.
// Commands: /gift <user> <gift> [-m msg], /g <user> <gift>, /g all <gift>, /gift list.
import { db, getSetting, setSetting } from './db.js';
import { io, roomParticipants } from './realtime.js';
import { hydrateMessage } from './routes/messages.routes.js';
import { getCredit, addCredit, awardXp } from './leveling.js';
import { botSay, botWhisper } from './bot.js';
import { pushAlert } from './alerts.js';
import { postBuzz } from './buzz.js';
import { COUNTRY_ROOMS, giftCode } from './country-gifts.js';

// Built-in default gifts seeded into SQLite `gift_catalog` on startup.
const DEFAULT_GIFTS = {
  // Price 5
  fly: { name: 'Fly', icon: '🪰', price: 5, category: 'Popular' },
  germs: { name: 'Germs', icon: '🦠', price: 5, category: 'Popular' },
  neko: { name: 'Neko', icon: '🐱', price: 5, category: 'Popular' },
  // Price 20
  happyweekend: { name: 'Happy Weekend', icon: '🥳', price: 20, category: 'Popular' },
  happyfriday: { name: 'Happy Friday', icon: '🎉', price: 20, category: 'Popular' },
  bro: { name: 'Bro', icon: '🤝', price: 20, category: 'Popular' },
  sis: { name: 'Sis', icon: '👭', price: 20, category: 'Popular' },
  hug: { name: 'Hug', icon: '🤗', price: 20, category: 'Popular' },
  cuddles: { name: 'Cuddles', icon: '🫂', price: 20, category: 'Popular' },
  poop: { name: 'Poop', icon: '💩', price: 20, category: 'Popular' },
  fuckyou: { name: 'Fuck You', icon: '🖕', price: 20, category: 'Popular' },
  laugh: { name: 'Laugh', icon: '😂', price: 20, category: 'Popular' },
  // Price 60
  bighug: { name: 'Big Hug', icon: '🧸', price: 60, category: 'Special' },
  bigkiss: { name: 'Big Kiss', icon: '💋', price: 60, category: 'Special' },
  love: { name: 'Love', icon: '❤️', price: 60, category: 'Special' },
  iloveyou: { name: 'I Love You', icon: '💕', price: 60, category: 'Special' },
  bewithme: { name: 'Be With Me', icon: '💞', price: 60, category: 'Special' },
  missyou: { name: 'Miss You', icon: '🥺', price: 60, category: 'Special' },
  bestmerchant: { name: 'Best Merchant', icon: '🛍️', price: 60, category: 'Special' },
  bestuser: { name: 'Best User', icon: '🌟', price: 60, category: 'Special' },
  rich: { name: 'Rich', icon: '💰', price: 60, category: 'Special' },
  // Price 200
  nepal: { name: 'Nepal', icon: '🇳🇵', price: 200, category: 'Event' },
  india: { name: 'India', icon: '🇮🇳', price: 200, category: 'Event' },
  maldives: { name: 'Maldives', icon: '🇲🇻', price: 200, category: 'Event' },
  indonesia: { name: 'Indonesia', icon: '🇮🇩', price: 200, category: 'Event' },
  bangladesh: { name: 'Bangladesh', icon: '🇧🇩', price: 200, category: 'Event' },
  mozambique: { name: 'Mozambique', icon: '🇲🇿', price: 200, category: 'Event' },
  // Price 500
  king: { name: 'King', icon: '🤴', price: 500, category: 'Premium' },
  boss: { name: 'Boss', icon: '😎', price: 500, category: 'Premium' },
  queen: { name: 'Queen', icon: '👸', price: 500, category: 'Premium' },
  bhai: { name: 'Bhai', icon: '🙌', price: 500, category: 'Premium' },
  bestadmin: { name: 'Best Admin', icon: '🛡️', price: 500, category: 'Premium' },
  bestmentor: { name: 'Best Mentor', icon: '🎓', price: 500, category: 'Premium' },
  // Price 10000
  superbike: { name: 'Super Bike', icon: '🏍️', price: 1000, category: 'Premium' },
  car: { name: 'Car', icon: '🚗', price: 1000, category: 'Premium' },
  superking: { name: 'Super King', icon: '👑', price: 1000, category: 'Premium' },
  // Price 100000
  mivoo: { name: 'Mivoo', icon: '🌐', price: 10000, category: 'Premium' },
  sagarmatha: { name: 'Sagarmatha', icon: '🏔️', price: 10000, category: 'Premium' },
};

// Gift colour follows the price tier: 5 black, 20 green, 60 pink, everything above red.
export const DEFAULT_TIER_COLORS = { t5: '#111827', t20: '#16a34a', t60: '#ec4899', t200: '#dc2626' };
const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** Tier colours editable from the admin panel (stored as JSON in settings). */
export function getGiftTierColors() {
  let saved = {};
  try { saved = JSON.parse(getSetting('gift_tier_colors', '{}')) || {}; } catch { saved = {}; }
  const out = { ...DEFAULT_TIER_COLORS };
  for (const k of Object.keys(out)) if (HEX6.test(saved[k] || '')) out[k] = saved[k].toLowerCase();
  return out;
}

export function setGiftTierColors(input = {}) {
  const cur = getGiftTierColors();
  for (const k of Object.keys(DEFAULT_TIER_COLORS)) {
    if (input[k] === '') cur[k] = DEFAULT_TIER_COLORS[k];
    else if (HEX6.test(input[k] || '')) cur[k] = input[k].toLowerCase();
  }
  setSetting('gift_tier_colors', JSON.stringify(cur));
  refreshGiftCache();
  return cur;
}

export function giftTierColor(price) {
  const c = getGiftTierColors();
  const p = Number(price) || 0;
  if (p <= 5) return c.t5;
  if (p <= 20) return c.t20;
  if (p <= 60) return c.t60;
  return c.t200;
}

/** Inline token the clients draw as a coloured gift-name pill: [gc:RRGGBB|Name] */
export function giftNameToken(gift) {
  const name = String(gift?.name || 'Gift').replace(/[\[\]|]/g, '').trim();
  return `[gc:${giftTierColor(gift?.price).slice(1)}|${name}]`;
}

const VALID_GIFT_CATS = new Set(['Popular', 'Special', 'Event', 'Premium', 'Country']);

// Seed built-in defaults once without overwriting admin edits. The v2 catalog (tiered prices and
// colours) replaces the old list one time: older gifts are switched off, not deleted, so history stays.
(() => {
  const ins = db.prepare(
    `INSERT INTO gift_catalog (code, name, icon, price, category, reward, is_active)
     VALUES (?, ?, ?, ?, ?, 0, 1)
     ON CONFLICT(code) DO UPDATE SET name = excluded.name, icon = excluded.icon, price = excluded.price,
       category = excluded.category, reward = 0, is_active = 1`
  );
  const done = db.prepare("SELECT value FROM settings WHERE key = 'gift_catalog_v2'").get();
  if (!done) {
    db.prepare('UPDATE gift_catalog SET is_active = 0').run();
    for (const [code, g] of Object.entries(DEFAULT_GIFTS)) ins.run(code, g.name, g.icon, g.price, g.category || 'Popular');
    db.prepare("INSERT INTO settings (key, value) VALUES ('gift_catalog_v2', '1') ON CONFLICT(key) DO NOTHING").run();
  }
})();

// Economy rescale (one time): premium gifts of 10,000+ became 10x cheaper to match the smaller daily rewards.
(() => {
  if (db.prepare("SELECT 1 FROM settings WHERE key = 'economy_rescale_v1'").get()) return;
  db.prepare('UPDATE gift_catalog SET price = MAX(1, price / 10) WHERE price >= 10000').run();
  db.prepare("INSERT INTO settings (key, value) VALUES ('economy_rescale_v1', '1') ON CONFLICT(key) DO NOTHING").run();
})();

// Country gifts are added once per code, so admin edits (price, name, off switch) survive restarts.
(() => {
  const ins = db.prepare(
    `INSERT OR IGNORE INTO gift_catalog (code, name, icon, price, category, country) VALUES (?, ?, ?, ?, 'Country', ?)`
  );
  for (const c of COUNTRY_ROOMS) {
    for (const [key, name, price] of c.gifts) {
      const code = giftCode(c.cc, key);
      ins.run(code, name, `/uploads/gifts/${code}.png`, price, c.cc);
    }
  }
})();

export const GIFT_EFFECTS = ['float', 'burst', 'rain', 'royal'];
/** How a gift plays on a live. Left on automatic, dearer gifts make a bigger show. */
export const giftEffect = (effect, price) =>
  GIFT_EFFECTS.includes(effect) ? effect : price >= 1000 ? 'royal' : price >= 200 ? 'rain' : price >= 60 ? 'burst' : 'float';

// Live in-memory active gift catalog mutated in-place so all importers see updates immediately!
export const GIFTS = {};

export function refreshGiftCache() {
  for (const k of Object.keys(GIFTS)) delete GIFTS[k];
  const rows = db
    .prepare("SELECT code, name, icon, price, category, reward, country, effect FROM gift_catalog WHERE is_active = 1 ORDER BY (country != ''), price ASC, name ASC")
    .all();
  for (const r of rows) {
    GIFTS[r.code] = {
      name: r.name,
      icon: r.icon || '🎁',
      price: r.price,
      category: r.category || 'Popular',
      color: giftTierColor(r.price),
      effect: giftEffect(r.effect, r.price),
      ...(r.country ? { country: r.country } : {}),
      ...(r.reward ? { reward: r.reward } : {}),
    };
  }
  return GIFTS;
}
refreshGiftCache();

export function listAdminGifts() {
  const rows = db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM gifts g WHERE g.code = c.code) AS sent_count
       FROM gift_catalog c ORDER BY c.price ASC, c.name ASC`
    )
    .all();
  return rows.map((r) => ({
    code: r.code,
    name: r.name,
    icon: r.icon,
    price: r.price,
    category: r.category,
    reward: r.reward || 0,
    effect: r.effect || '',
    isActive: !!r.is_active,
    sentCount: r.sent_count || 0,
    createdAt: r.created_at,
  }));
}

const GIFT_IMG_RE = /^\/uploads\/gifts\/[a-zA-Z0-9._-]{4,120}$/;

export function isGiftImageUrl(icon) {
  return typeof icon === 'string' && GIFT_IMG_RE.test(icon.trim());
}

function sanitizeGiftIcon(icon, fallback = '🎁') {
  const raw = String(icon || '').trim();
  if (!raw) return fallback;
  if (isGiftImageUrl(raw)) return raw;
  return raw.slice(0, 8) || fallback;
}

export function giftIconToken(icon) {
  const raw = String(icon || '🎁').trim();
  if (isGiftImageUrl(raw)) return `[gimg:${raw}]`;
  return raw || '🎁';
}

function giftTextPrefix(icon) {
  return isGiftImageUrl(icon) ? '' : `${icon} `;
}

export function createAdminGift({ code, name, icon, price, category, reward = 0, effect = '' }) {
  const cleanName = String(name || '').trim().slice(0, 40);
  if (!cleanName) return { error: 'Gift name is required', status: 400 };
  const rawCode = String(code || cleanName).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '').slice(0, 24);
  if (rawCode.length < 2) return { error: 'Gift code must be at least 2 alphanumeric characters', status: 400 };
  if (db.prepare('SELECT 1 FROM gift_catalog WHERE code = ?').get(rawCode)) {
    return { error: `Gift code "${rawCode}" already exists`, status: 409 };
  }
  const cleanIcon = sanitizeGiftIcon(icon, '🎁');
  const cleanPrice = Math.max(1, Math.floor(Number(price) || 0));
  const cleanReward = Math.max(0, Math.floor(Number(reward) || 0));
  const cleanCat = VALID_GIFT_CATS.has(category) ? category : 'Popular';

  db.prepare(
    `INSERT INTO gift_catalog (code, name, icon, price, category, reward, effect, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(rawCode, cleanName, cleanIcon, cleanPrice, cleanCat, cleanReward, GIFT_EFFECTS.includes(effect) ? effect : '');
  refreshGiftCache();
  return { ok: true, gift: { code: rawCode, name: cleanName, icon: cleanIcon, price: cleanPrice, category: cleanCat, reward: cleanReward, isActive: true } };
}

export function updateAdminGift(code, { name, icon, price, category, reward, isActive, effect } = {}) {
  const cleanCode = String(code || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM gift_catalog WHERE code = ?').get(cleanCode);
  if (!row) return { error: 'Gift not found', status: 404 };

  const nextName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 40) : row.name;
  const nextIcon = typeof icon === 'string' && icon.trim() ? sanitizeGiftIcon(icon, row.icon) : row.icon;
  const nextPrice = price != null ? Math.max(1, Math.floor(Number(price) || row.price)) : row.price;
  const nextReward = reward != null ? Math.max(0, Math.floor(Number(reward) || 0)) : row.reward;
  const nextCat = VALID_GIFT_CATS.has(category) ? category : row.category;
  const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : row.is_active;

  db.prepare(
    `UPDATE gift_catalog SET name = ?, icon = ?, price = ?, category = ?, reward = ?, is_active = ?, effect = ? WHERE code = ?`
  ).run(nextName, nextIcon, nextPrice, nextCat, nextReward, nextActive,
    typeof effect === 'string' ? (GIFT_EFFECTS.includes(effect) ? effect : '') : row.effect || '', cleanCode);
  refreshGiftCache();
  return { ok: true };
}

export function deleteAdminGift(code) {
  const cleanCode = String(code || '').trim().toLowerCase();
  const res = db.prepare('DELETE FROM gift_catalog WHERE code = ?').run(cleanCode);
  if (!res.changes) return { error: 'Gift not found', status: 404 };
  refreshGiftCache();
  return { ok: true };
}

// --- Sharing a gift ------------------------------------------------------------
// What a shared gift shows. The note sent with it stays between the two people.
const CARD_SQL = `SELECT g.id, g.code, g.name, g.icon, g.price, g.created_at, g.sender_id, g.recipient_id,
  s.username AS from_name, r.username AS to_name FROM gifts g
  JOIN users s ON s.id = g.sender_id JOIN users r ON r.id = g.recipient_id`;
const toCard = (g) => ({
  id: g.id, code: g.code, name: g.name, icon: g.icon, price: g.price, color: giftTierColor(g.price),
  fromId: g.sender_id, from: g.from_name, toId: g.recipient_id, to: g.to_name, createdAt: g.created_at,
});
export const giftCard = (id) => {
  const row = db.prepare(`${CARD_SQL} WHERE g.id = ?`).get(Number(id));
  return row ? toCard(row) : null;
};
export function giftCards(ids) {
  const want = [...new Set(ids.filter(Boolean))];
  if (!want.length) return new Map();
  const rows = db.prepare(`${CARD_SQL} WHERE g.id IN (${want.map(() => '?').join(',')})`).all(...want);
  return new Map(rows.map((r) => [r.id, toCard(r)]));
}
export const myGifts = (userId, limit = 40) =>
  db.prepare(`${CARD_SQL} WHERE g.recipient_id = ? OR g.sender_id = ? ORDER BY g.id DESC LIMIT ?`)
    .all(userId, userId, limit).map(toCard);

/** A [gift:12] token in a message also carries the gift's name, for older screens and alerts. */
export const nameGifts = (text) => text.replace(/\[gift:(\d{1,12})(?:\|[^\]]*)?\]/g, (token, id) => {
  const name = giftCard(id)?.name.replace(/[[\]|\s]+/g, ' ').trim();
  return name ? `[gift:${id}|${name}]` : `[gift:${id}]`;
});
export const plainGifts = (text) => text.replace(/\[gift:\d{1,12}(?:\|([^\]]*))?\]/g, (_t, name) => `🎁 ${name || 'Shared a gift'}`);

function announce(roomId, senderId, text) {
  const info = db
    .prepare('INSERT INTO messages (room_id, user_id, content, is_action) VALUES (?, ?, ?, 1)')
    .run(roomId, senderId, text.slice(0, 500));
  io?.to(`room:${roomId}`).emit('message:new', hydrateMessage(info.lastInsertRowid));
}

function findUser(token) {
  const clean = String(token || '').replace(/^@/, '');
  return db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE OR display_name = ? COLLATE NOCASE').get(clean, clean);
}

// quiet: a gift shower is announced in the room, so each receiver gets no notification of their own.
function recordGift(sender, recipient, gift, code, message, roomId = null, quiet = false) {
  const giftId = Number(db.prepare(
    'INSERT INTO gifts (sender_id, recipient_id, code, name, icon, price, message) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(sender.id, recipient.id, code, gift.name, gift.icon, gift.price, message || '').lastInsertRowid);
  db.prepare('UPDATE users SET gifts_received = gifts_received + 1, gifts_worth = gifts_worth + ? WHERE id = ?')
    .run(gift.price, recipient.id);
  // Receiver bonus: the gift's own reward if the admin set one, otherwise a % of its price (setting gift_receiver_percent, default 10, 0 = off).
  const pct = Math.max(0, Math.min(100, Number(getSetting('gift_receiver_percent', '10')) || 0));
  const bonus = gift.reward || (pct ? Math.max(1, Math.floor((gift.price * pct) / 100)) : 0);
  if (bonus > 0) addCredit(recipient.id, bonus, `gift bonus: ${gift.name} from @${sender.username}`);
  awardXp(sender.id, Math.max(2, Math.min(50, Math.floor(gift.price / 5))), `sent gift ${gift.name}`);
  awardXp(recipient.id, Math.max(2, Math.min(30, Math.floor(gift.price / 10))), `received gift ${gift.name}`);
  const roomName = roomId ? (db.prepare('SELECT name FROM rooms WHERE id = ?').get(roomId)?.name || '') : '';
  if (!quiet) pushAlert(recipient.id, 'gift', {
    fromId: sender.id,
    fromName: sender.username,
    giftCode: code,
    giftId,
    giftName: gift.name,
    giftIcon: gift.icon,
    roomId: roomId || undefined,
    roomName,
    message: `🎁 @${sender.username} sent you ${giftTextPrefix(gift.icon)}${gift.name}${message ? `: "${message}"` : ''}${bonus > 0 ? ` · +${bonus.toLocaleString('en-US')} mivooCredit bonus` : ''}`,
  });
  io?.to(`user:${recipient.id}`).emit('gift:received', {
    from: sender.username, icon: gift.icon, name: gift.name, price: gift.price, message, giftId,
  });
  return giftId;
}

// Direct programmatic gift send (used by in-room Gift Picker API).
const giftCombos = new Map();
// live: sent inside a live video, where everyone watching sees it — no notification or feed post.
export function sendGiftDirect({ roomId, sender, recipientId, toAll, code, message = '', live = false }) {
  const gift = GIFTS[String(code || '').toLowerCase()];
  if (!gift) return { error: 'Unknown gift' };
  const cleanMsg = String(message || '').slice(0, 120);

  if (toAll) {
    const recipients = roomParticipants(roomId).filter((id) => id !== sender.id);
    if (!recipients.length) return { error: 'No one else is in the room to gift.' };
    const recipientUsers = recipients
      .map((rid) => db.prepare('SELECT * FROM users WHERE id = ? AND is_bot = 0').get(rid))
      .filter(Boolean);
    if (!recipientUsers.length) return { error: 'No one else is in the room to gift.' };
    const total = gift.price * recipientUsers.length;
    if (getCredit(sender.id) < total) return { error: `You need ${total} mivooCredit (${recipientUsers.length}× ${gift.price}).` };
    addCredit(sender.id, -total, `gift shower ${gift.name}`);
    for (const r of recipientUsers) {
      recordGift(sender, r, gift, code, cleanMsg, roomId, true);
    }
    const names = recipientUsers.map((r) => r.username);
    let targetText;
    if (names.length === 1) targetText = names[0];
    else if (names.length <= 4) targetText = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    else targetText = `${names.slice(0, 4).join(', ')} and ${names.length - 4} others`;
    const showerLine = `🎉 *GIFT SHOWER* 🎉  ${sender.username} [${sender.level}] showered a ${giftIconToken(gift.icon)} ${giftNameToken(gift)} on ${targetText}! Hurray! 🎊${cleanMsg ? ` "${cleanMsg}"` : ''}`;
    if (roomId) {
      announce(roomId, sender.id, showerLine);
      // Only the sender sees this receipt.
      const left = getCredit(sender.id);
      const n = recipientUsers.length;
      botWhisper(
        roomId,
        sender.id,
        `🎁 Gift Shower sent! Your ${gift.name} reached ${n} ${n === 1 ? 'member' : 'members'} in the room (${n} × ${gift.price.toLocaleString('en-US')} = ${total.toLocaleString('en-US')} mivooCredit). Your remaining balance is ${left.toLocaleString('en-US')} mivooCredit. Thank you for spreading the joy!`,
        'gift'
      );
    }
    postBuzz({
      kind: 'gift',
      actor: sender,
      icon: gift.icon,
      headline: `@${sender.username} showered the room with ${giftTextPrefix(gift.icon)}${gift.name}s!`,
      detail: cleanMsg || `${recipientUsers.length} lucky members received a ${gift.name}`,
      amount: total,
      roomId,
    });
    return { ok: true, mikCredit: getCredit(sender.id) };
  }

  const recipient = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(recipientId));
  if (!recipient) return { error: 'Recipient not found' };
  if (recipient.id === sender.id) return { error: "You can't gift yourself" };
  if (recipient.is_bot) return { error: "You can't gift a bot" };
  if (getCredit(sender.id) < gift.price) return { error: `You need ${gift.price} mivooCredit for ${gift.name}.` };

  addCredit(sender.id, -gift.price, `gift ${gift.name} to ${recipient.username}`);
  const giftId = recordGift(sender, recipient, gift, code, cleanMsg, roomId, live);
  // Combo: the same gift to the same person again within 12 seconds keeps a counter going.
  const comboKey = `${sender.id}:${recipient.id}:${gift.name}`;
  const prevCombo = giftCombos.get(comboKey);
  const combo = prevCombo && Date.now() - prevCombo.t < 12_000 ? prevCombo.n + 1 : 1;
  giftCombos.set(comboKey, { n: combo, t: Date.now() });
  if (giftCombos.size > 2000) for (const [k, v] of giftCombos) if (Date.now() - v.t > 12_000) giftCombos.delete(k);
  if (roomId && combo >= 3) {
    announce(roomId, sender.id, `🔥 COMBO x${combo}! ${sender.username} keeps the ${giftIconToken(gift.icon)} ${giftNameToken(gift)} coming for ${recipient.username}!`);
  }
  if (roomId) {
    announce(roomId, sender.id, `🎁 ${sender.username} sent a ${giftIconToken(gift.icon)} ${giftNameToken(gift)} to ${recipient.username}!${cleanMsg ? ` 💬 "${cleanMsg}"` : ''}`);
    // Only the sender sees this receipt.
    botWhisper(
      roomId,
      sender.id,
      `🎁 Gift sent! ${gift.name} to ${recipient.username} cost ${gift.price.toLocaleString('en-US')} mivooCredit. Your remaining balance is ${getCredit(sender.id).toLocaleString('en-US')} mivooCredit.`,
      'gift'
    );
  }
  if (!live) postBuzz({
      kind: 'gift',
      actor: sender,
      target: recipient,
      icon: gift.icon,
      headline: `@${sender.username} gifted @${recipient.username} a ${giftTextPrefix(gift.icon)}${gift.name}!`,
      detail: cleanMsg,
      amount: gift.price,
      roomId,
    });
  return { ok: true, giftId, mikCredit: getCredit(sender.id) };
}

// Entry point from the chat command router. `parts` excludes the leading "/gift" or "/g".
export function handleGift({ roomId, user, parts }) {
  const sub = (parts[0] || '').toLowerCase();

  if (!sub || sub === 'list' || sub === 'help') {
    const list = Object.entries(GIFTS).slice(0, 20).map(([c, g]) => `${giftIconToken(g.icon)} ${c} (${g.price})`).join('  ');
    botWhisper(roomId, user.id, `🎁 *Gifts* — /gift <username> <gift> [-m msg] or /g all <gift>\n${list}\nOpen the 🎁 button or Store for all ${Object.keys(GIFTS).length} gifts!`);
    return true;
  }

  if (sub === 'gifts') {
    const target = parts[1] ? findUser(parts[1]) : user;
    if (!target) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
    const top = db.prepare('SELECT icon, COUNT(*) c FROM gifts WHERE recipient_id = ? GROUP BY code ORDER BY c DESC LIMIT 8').all(target.id);
    const icons = top.map((t) => `${giftIconToken(t.icon)}×${t.c}`).join(' ') || 'none yet';
    botWhisper(roomId, user.id, `🎁 ${target.username} has received ${target.gifts_received} gifts (worth ${target.gifts_worth} 💳): ${icons}`);
    return true;
  }

  if (sub === 'all') {
    const code = (parts[1] || '').toLowerCase();
    let message = '';
    const mIdx = parts.findIndex((p) => p === '-m' || p === '–m');
    if (mIdx >= 0) message = parts.slice(mIdx + 1).join(' ').slice(0, 120);
    const res = sendGiftDirect({ roomId, sender: user, toAll: true, code, message });
    if (res.error) botWhisper(roomId, user.id, `❌ ${res.error}`);
    return true;
  }

  const recipient = findUser(parts[0]);
  const code = (parts[1] || '').toLowerCase();
  if (!recipient || !GIFTS[code]) {
    botWhisper(roomId, user.id, `Usage: /gift <username> <gift> [-m message] — e.g. /gift ${recipient ? recipient.username : 'alice'} rose. See /gift list`);
    return true;
  }
  let message = '';
  const mIdx = parts.findIndex((p) => p === '-m' || p === '–m');
  if (mIdx >= 0) message = parts.slice(mIdx + 1).join(' ').slice(0, 120);
  const res = sendGiftDirect({ roomId, sender: user, recipientId: recipient.id, code, message });
  if (res.error) botWhisper(roomId, user.id, `❌ ${res.error}`);
  return true;
}

// Programmatic gift sending for community bots (supports gifting real users OR other bots,
// emitting authentic mivoo gift action lines & alerts without FK violations).
export function sendBotGift({ roomId, botUser, recipient, code = null, message = '' }) {
  const codes = Object.keys(GIFTS);
  if (!codes.length || !botUser || !recipient) return { error: 'No gifts available' };
  const chosenCode = code && GIFTS[String(code).toLowerCase()]
    ? String(code).toLowerCase()
    : codes[Math.floor(Math.random() * Math.min(18, codes.length))];
  const gift = GIFTS[chosenCode];
  if (!gift) return { error: 'Unknown gift' };
  const cleanMsg = String(message || '').trim().slice(0, 120);

  // If recipient is a real user (id > 0), record real gift, XP & migAlert!
  if (Number(recipient.id) > 0) {
    db.prepare(
      'INSERT INTO gifts (sender_id, recipient_id, code, name, icon, price, message) VALUES (NULL, ?, ?, ?, ?, ?, ?)'
    ).run(recipient.id, chosenCode, gift.name, gift.icon, gift.price, cleanMsg);
    db.prepare('UPDATE users SET gifts_received = gifts_received + 1, gifts_worth = gifts_worth + ? WHERE id = ?')
      .run(gift.price, recipient.id);
    awardXp(recipient.id, Math.max(2, Math.min(20, Math.floor(gift.price / 10))), `received gift ${gift.name}`);
    const roomName = roomId ? (db.prepare('SELECT name FROM rooms WHERE id = ?').get(roomId)?.name || '') : '';
    pushAlert(recipient.id, 'gift', {
      fromId: botUser.id,
      fromName: botUser.username,
      giftCode: chosenCode,
      giftName: gift.name,
      giftIcon: gift.icon,
      roomId: roomId || undefined,
      roomName,
      message: `🎁 @${botUser.username} sent you ${giftTextPrefix(gift.icon)}${gift.name}${cleanMsg ? `: "${cleanMsg}"` : ''}`,
    });
    io?.to(`user:${recipient.id}`).emit('gift:received', {
      from: botUser.username, icon: gift.icon, name: gift.name, price: gift.price, message: cleanMsg,
    });
  }

  const line = `🎁 ${botUser.username} sent a ${giftIconToken(gift.icon)} ${giftNameToken(gift)} to ${recipient.username}!${cleanMsg ? ` 💬 "${cleanMsg}"` : ''}`;
  if (roomId && io) {
    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);
    io.to(`room:${roomId}`).emit('message:new', {
      id: -Math.floor(Date.now() % 1000000000) - Math.floor(Math.random() * 9999),
      roomId: Number(roomId),
      userId: botUser.id,
      username: botUser.username,
      displayName: botUser.displayName || botUser.username,
      avatar: botUser.avatar || {},
      level: botUser.level || 1,
      authorRole: 'user',
      roomRole: 'member',
      isBot: false,
      isAction: true,
      content: line,
      isDeleted: false,
      isEdited: false,
      createdAt: nowIso,
      reactions: [],
    });
  }
  return { ok: true, gift: { code: chosenCode, ...gift }, line };
}
