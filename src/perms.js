// Role hierarchy helpers + Super-Admin-editable permission matrix.
// user < support < country_mod < country_admin < moderator < staff < admin < platform_admin < super_admin
// Support and country roles hold no platform-wide powers; see roles.js for their scope.
import { db, getSetting, setSetting } from './db.js';

export const ROLES = ['user', 'support', 'country_mod', 'country_admin', 'moderator', 'staff', 'admin', 'platform_admin', 'super_admin'];
export const isSuperAdmin = (u) => u?.role === 'super_admin';
export const isPlatformAdmin = (u) => ['platform_admin', 'super_admin'].includes(u?.role);
export const isAdmin = (u) => ['admin', 'platform_admin', 'super_admin'].includes(u?.role);
// The admin panel is for Platform Admin and Super Admin only. Admin, Staff and Moderators keep
// their in-app powers (moderating any room, etc.) but cannot open the panel or call its API.
export const PANEL_ROLES = ['platform_admin', 'super_admin'];
export const hasPanelAccess = (u) => PANEL_ROLES.includes(u?.role);
export const isStaff = (u) => ['moderator', 'staff', 'admin', 'platform_admin', 'super_admin'].includes(u?.role);
export const rankOf = (role) => Math.max(0, ROLES.indexOf(role));
// Super admin can act on anyone; everyone else only on strictly lower ranks.
// Nobody but the founder acts on the founder's account.
export const outranks = (actor, target) => !(target?.is_founder && target.id !== actor?.id)
  && (isSuperAdmin(actor) || rankOf(actor?.role) > rankOf(target?.role));

// Roles a Super Admin can configure (super_admin always has everything).
export const MANAGED_ROLES = ['moderator', 'staff', 'admin', 'platform_admin'];

const STAFF = MANAGED_ROLES;
const ADMINS = ['admin', 'platform_admin'];

// [key, group, label, default roles] — defaults mirror the behaviour before the matrix existed.
export const PERMISSIONS = [
  ['chat.enter_any', 'Chatrooms', 'Enter locked and invite-only rooms', STAFF],
  ['chat.bypass_capacity', 'Chatrooms', 'Enter full rooms', ADMINS],
  ['chat.stealth', 'Chatrooms', 'Enter and leave silently', ADMINS],
  ['chat.moderate', 'Chatrooms', 'Delete messages and moderate any room', STAFF],
  ['dm.anyone', 'Direct messages', 'Message anyone (ignores blocks and friends-only)', ADMINS],
  ['dm.review', 'Direct messages', 'Read other people’s private messages', []],
  ['credits.unlimited', 'Credits', 'Transfer without the daily limit', []],
  ['panel.view', 'Admin panel', 'Open the admin panel (Platform Admin and Super Admin only)', ['platform_admin']],
  ['panel.reports', 'Admin panel', 'Open only Action Center, Live Monitor and Media Review (for moderators)', []],
  ['users.manage', 'Admin panel', 'Create, edit, delete users, reset passwords, set roles', ADMINS],
  ['users.ban', 'Admin panel', 'Ban and unban users', STAFF],
  ['users.xp', 'Admin panel', 'Grant XP', STAFF],
  ['users.credit', 'Admin panel', 'Adjust levels and mivooCredit', ADMINS],
  ['rooms.manage', 'Admin panel', 'Create and delete rooms', ADMINS],
  ['rooms.edit', 'Admin panel', 'Edit rooms and stop games', STAFF],
  ['content.moderate', 'Admin panel', 'Message logs, Buzz and mutes', STAFF],
  ['gifts.manage', 'Admin panel', 'Gift catalog', ADMINS],
  ['games.manage', 'Admin panel', 'Win rates and game control', ADMINS],
  ['broadcast', 'Admin panel', 'Broadcasts, announcements and official Buzz', ADMINS],
  ['bots.manage', 'Admin panel', 'Bot army', ADMINS],
  ['legal.edit', 'Admin panel', 'Terms and privacy text', ADMINS],
  ['settings.edit', 'Admin panel', 'Platform settings', ADMINS],
  ['audience.export', 'Admin panel', 'Export audience data', ADMINS],
  ['releases.manage', 'Admin panel', 'App releases and APK uploads', ADMINS],
];

const defaultsFor = (role) => PERMISSIONS.filter((p) => p[3].includes(role)).map((p) => p[0]);

export function permissionMatrix() {
  let saved = {};
  try { saved = JSON.parse(getSetting('role_permissions', '{}') || '{}'); } catch {}
  const known = new Set(PERMISSIONS.map((p) => p[0]));
  const out = {};
  for (const role of MANAGED_ROLES) {
    out[role] = Array.isArray(saved[role]) ? saved[role].filter((k) => known.has(k)) : defaultsFor(role);
    if (!PANEL_ROLES.includes(role)) out[role] = out[role].filter((k) => k !== 'panel.view');
  }
  return out;
}

export function savePermissionMatrix(input = {}) {
  const known = new Set(PERMISSIONS.map((p) => p[0]));
  const out = {};
  for (const role of MANAGED_ROLES) {
    out[role] = Array.isArray(input[role]) ? [...new Set(input[role].filter((k) => known.has(k)))] : permissionMatrix()[role];
    if (!PANEL_ROLES.includes(role)) out[role] = out[role].filter((k) => k !== 'panel.view');
  }
  setSetting('role_permissions', JSON.stringify(out));
  return out;
}

export function can(user, perm) {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (perm === 'panel.view') return hasPanelAccess(user);
  return !!permissionMatrix()[user.role]?.includes(perm);
}

// Staff, moderators and admins choose whether their arrivals and exits are announced.
export function entersSilently(user) {
  if (!isStaff(user)) return false;
  if (user.silent_entry === 0 || user.silent_entry === 1) return user.silent_entry === 1;
  return user.role !== 'super_admin' && can(user, 'chat.stealth');
}

export function permissionsOf(user) {
  return PERMISSIONS.map((p) => p[0]).filter((k) => can(user, k));
}

export const requirePerm = (perm) => (req, res, next) =>
  can(req.user, perm) ? next() : res.status(403).json({ error: 'Insufficient permissions' });

// Guard for every /api/admin/* route: only Platform Admin and Super Admin.
export const panelOnly = (req, res, next) =>
  hasPanelAccess(req.user) ? next() : res.status(403).json({ error: 'The admin panel is only for Platform Admin and Super Admin accounts' });
