// The 19 roles of the product spec (R01–R19), plus Staff, and what sets them apart.
// The administrative role lives in users.role. Founder, commercial, membership, specialist and
// verification roles are separate attributes, so one account can hold several that fit together.
import { db, getSetting } from './db.js';
import { ROLE_LIST, roleKey } from '../public/js/roles-list.js';

const column = (name, def) => {
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${def}`);
};
column('is_founder', 'INTEGER DEFAULT 0');
column('badges', "TEXT DEFAULT ''");
column('vip_until', "TEXT DEFAULT ''");
column('role_country', "TEXT DEFAULT ''");
column('perk_frame', "TEXT DEFAULT ''");
column('restricted_until', 'INTEGER DEFAULT 0');

// [spec id, key, label, colour, launch phase]
export const ROLE_CATALOG = ROLE_LIST.map((r) => r.slice(0, 5));
export const ATTRIBUTES = ['merchant_manager', 'game_master', 'ambassador', 'vip', 'vip_plus', 'verified'];
export const COUNTRY_ROLES = ['country_admin', 'country_mod'];
export const DESK_ROLES = ['support', 'country_admin', 'country_mod']; // their own page in the admin panel

const row = (u) => (u?.badges === undefined || u?.created_at === undefined ? db.prepare('SELECT * FROM users WHERE id = ?').get(u?.id) : u) || {};
export function attributesOf(user) {
  const u = row(user);
  const list = String(u.badges || '').split(',').filter((k) => ATTRIBUTES.includes(k));
  const expired = u.vip_until && u.vip_until < new Date().toISOString();
  return list.filter((k) => !(expired && (k === 'vip' || k === 'vip_plus')));
}
export const has = (user, key) => attributesOf(user).includes(key);

export const isVip = (user) => attributesOf(user).some((k) => k === 'vip' || k === 'vip_plus');

/** Country staff act only inside their own country. */
export const coversCountry = (user, code) => COUNTRY_ROLES.includes(user?.role)
  && !!code && String(row(user).role_country || '').toUpperCase() === String(code).toUpperCase();

// --- New users (R18): a short trust period with tighter limits ------------------
const newHours = () => Math.max(0, Number(getSetting('new_user_hours', '24')) || 0);
export function isNewUser(user) {
  const u = row(user);
  if (u.role !== 'user' || u.is_bot || u.is_merchant || attributesOf(u).length || (u.phone && u.phone === u.phone_verified)) return false;
  const made = Date.parse(`${String(u.created_at || '').replace(' ', 'T')}Z`);
  return Number.isFinite(made) && Date.now() - made < newHours() * 3600000;
}
const DAY = "datetime('now', '-1 day')";
const LIMITS = {
  transfer: { text: 'send credits' },
  live: { text: 'go live' },
  post: { max: 5, text: 'posts', count: (id) => db.prepare(`SELECT COUNT(*) c FROM buzz_feed WHERE actor_id = ? AND kind = 'post' AND created_at > ${DAY}`).get(id).c },
  follow: { max: 20, text: 'follows', count: (id) => db.prepare(`SELECT COUNT(*) c FROM follows WHERE follower_id = ? AND created_at > ${DAY}`).get(id).c },
};
/** Why a new account may not do this yet, or ''. */
export function newUserProblem(user, action) {
  const rule = LIMITS[action];
  if (!rule || !isNewUser(user)) return '';
  if (!rule.max) return `New accounts can ${rule.text} after ${newHours()} hours, or once your phone number is verified.`;
  return rule.count(user.id) >= rule.max ? `New accounts are limited to ${rule.max} ${rule.text} a day.` : '';
}

/** Messaging and posting restriction (a punishment short of suspension). */
export function restrictedFor(userId) {
  const until = db.prepare('SELECT restricted_until FROM users WHERE id = ?').get(userId)?.restricted_until || 0;
  return Math.max(0, until - Date.now());
}

/** Accounts whose badge cannot be told from users.role alone, for the apps to colour names with. */
export function specialMembers() {
  return roleDirectory().members;
}

/** The same, also by username, for screens that only know a name. */
export function roleDirectory() {
  const out = {}, names = {};
  const since = new Date(Date.now() - newHours() * 3600000).toISOString().replace('T', ' ').slice(0, 19);
  for (const u of db.prepare(`SELECT * FROM users WHERE (is_bot = 1 OR is_founder = 1 OR role != 'user' OR badges != '' OR is_merchant = 1 OR (role = 'user' AND created_at > ?)) ORDER BY is_bot, id DESC LIMIT 3000`).all(since)) {
    const a = attributesOf(u);
    const tier = u.is_bot ? 'bot' : u.is_founder ? 'founder' : u.role !== 'user' ? roleKey(u.role) : ['merchant_manager', 'game_master', 'ambassador'].find((k) => a.includes(k))
      || (u.is_merchant ? 'merchant' : ['vip_plus', 'vip', 'verified'].find((k) => a.includes(k)) || (isNewUser(u) ? 'new_user' : ''));
    if (tier) { out[u.id] = tier; names[String(u.username).toLowerCase()] = tier; }
  }
  return { members: out, names };
}

// New accounts: no links, and only a few messages to people they are not friends with.
export const LINK_WAIT = () => `New accounts can send links after ${newHours()} hours.`;
export function strangerDmProblem(userId, roomId, isFriend) {
  const sent = db.prepare(`SELECT COUNT(*) c FROM messages WHERE user_id = ? AND room_id = ? AND created_at >= datetime('now', '-1 day')`).get(userId, roomId).c;
  if (sent >= 5) return 'New accounts can send 5 messages a day to someone who is not a friend yet.';
  if (sent) return '';
  const others = db.prepare(`SELECT DISTINCT r.slug FROM messages m JOIN rooms r ON r.id = m.room_id
    WHERE m.user_id = ? AND r.slug LIKE 'dm-%' AND r.id != ? AND m.created_at >= datetime('now', '-1 day')`).all(userId, roomId)
    .map((r) => r.slug.split('-').map(Number).find((n) => n && n !== userId)).filter((peer) => peer && !isFriend(userId, peer));
  return others.length >= 3 ? 'New accounts can message 3 new people a day.' : '';
}

// --- Looking people up by any role in the list ---------------------------------
const roomsWith = (role) => `SELECT m.user_id FROM room_members m JOIN rooms r ON r.id = m.room_id WHERE m.role = '${role}' AND r.slug NOT LIKE 'dm-%'`;

/** SQL condition on `users` for one role key, with its parameters. */
export function roleCondition(key) {
  if (key === 'founder') return ['is_founder = 1', []];
  if (key === 'merchant') return ['is_merchant = 1', []];
  if (key === 'bot') return ['is_bot = 1', []];
  if (ATTRIBUTES.includes(key)) return ["(',' || COALESCE(badges, '') || ',') LIKE ?", [`%,${key},%`]];
  if (key === 'room_owner') return [`(id IN (SELECT owner_id FROM rooms WHERE owner_id IS NOT NULL) OR id IN (${roomsWith('admin')}))`, []];
  if (key === 'room_mod') return [`id IN (${roomsWith('mod')})`, []];
  if (key === 'new_user') return ["role = 'user' AND created_at > datetime('now', ?)", [`-${newHours()} hours`]];
  if (key === 'platform_admin' || key === 'admin') return ["role IN ('platform_admin', 'admin')", []];
  return ['role = ?', [key]];
}

/** Every role in the list that this account holds. */
export function heldRoles(userId) {
  return ROLE_LIST.map((r) => r[1]).filter((key) => {
    if (key === 'new_user') return isNewUser({ id: userId }); // the account's real trust period, not only its age
    const [where, params] = roleCondition(key);
    return !!db.prepare(`SELECT 1 FROM users WHERE id = ? AND ${where}`).get(userId, ...params);
  });
}
