// The one list of roles. The app, the public profile, the chat bot and the admin panel all read it,
// so a role has the same name, colour and order everywhere. The Android copy is in
// mobile_app/lib/core/theme.dart, and test/roles.test.mjs checks that the two match.
// [spec id, key, name, colour, launch phase, how an account gets it]
export const ROLE_LIST = [
  ['R01', 'founder', 'Founder / Owner', '#d4af37', 1, 'Make Founder button (owners only)'],
  ['R02', 'super_admin', 'Super Admin', '#dc2626', 1, 'Global role'],
  ['R03', 'platform_admin', 'Administrator', '#ea580c', 1, 'Global role'],
  ['', 'staff', 'Staff', '#0f766e', 1, 'Global role'],
  ['R04', 'moderator', 'Global Moderator', '#9333ea', 1, 'Global role'],
  ['R05', 'country_admin', 'Country Administrator', '#db2777', 3, 'Global role + country code'],
  ['R06', 'country_mod', 'Country Moderator', '#0891b2', 3, 'Global role + country code'],
  ['R07', 'support', 'Customer Support', '#64748b', 2, 'Global role'],
  ['R08', 'merchant_manager', 'Merchant Manager', '#92400e', 2, 'Badge'],
  ['R09', 'merchant', 'Merchant', '#16a34a', 2, 'Merchants page'],
  ['R10', 'room_owner', 'Room Owner', '#2563eb', 1, 'Creating a chatroom'],
  ['R11', 'room_mod', 'Room Moderator', '#0d9488', 1, 'Set by a room owner'],
  ['R12', 'game_master', 'Game Master', '#6366f1', 3, 'Badge'],
  ['R13', 'ambassador', 'Ambassador', '#e11d48', 3, 'Badge'],
  ['R14', 'vip_plus', 'VIP Plus', '#ca8a04', 2, 'Badge'],
  ['R15', 'vip', 'VIP', '#7c3aed', 2, 'Badge'],
  ['R16', 'verified', 'Verified User', '#008bcb', 3, 'Badge'],
  ['R17', 'user', 'Regular User', '#1269b0', 1, 'Everyone else'],
  ['R18', 'new_user', 'New User', '#9ca3af', 1, 'Automatic for new accounts'],
  ['R19', 'bot', 'Bot / System', '#475569', 1, 'Bot accounts'],
];

// An old stored role that means the same as Administrator.
export const roleKey = (k) => (k === 'admin' ? 'platform_admin' : k);
export const roleName = (k) => ROLE_LIST.find((r) => r[1] === roleKey(k))?.[2] || 'Regular User';
export const roleColour = (k) => ROLE_LIST.find((r) => r[1] === roleKey(k))?.[3] || '';

// The roles stored on the account itself (users.role), highest first.
export const GLOBAL_ROLE_KEYS = ['super_admin', 'platform_admin', 'staff', 'moderator', 'country_admin', 'country_mod', 'support', 'user'];
