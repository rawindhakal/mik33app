// Tables and columns for the admin tools. db.js runs this at startup, before anything reads them.
export function opsSchema(db, ensureColumn) {
  ensureColumn('users', 'shadow_muted', 'shadow_muted INTEGER DEFAULT 0');
  ensureColumn('users', 'wallet_frozen', 'wallet_frozen INTEGER DEFAULT 0');
  ensureColumn('users', 'merchant_blocked', 'merchant_blocked INTEGER DEFAULT 0');
  ensureColumn('users', 'banned_until', 'banned_until INTEGER');
  ensureColumn('rooms', 'slow_seconds', 'slow_seconds INTEGER DEFAULT 0');
  ensureColumn('rooms', 'locked', 'locked INTEGER DEFAULT 0');
  ensureColumn('buzz_feed', 'hidden', 'hidden INTEGER DEFAULT 0');
  ensureColumn('stories', 'hidden', 'hidden INTEGER DEFAULT 0');
  ensureColumn('events', 'hidden', 'hidden INTEGER DEFAULT 0');
  ensureColumn('user_login_history', 'device_id', "device_id TEXT DEFAULT ''");
  db.exec(`
  CREATE TABLE IF NOT EXISTS blocked_ids (
    id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, value TEXT NOT NULL,
    user_id INTEGER, reason TEXT DEFAULT '', by_name TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')), UNIQUE (kind, value));
  CREATE TABLE IF NOT EXISTS appeals (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL, status TEXT DEFAULT 'open', reply TEXT DEFAULT '', by_name TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS support_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT NOT NULL, status TEXT DEFAULT 'open', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS support_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    from_staff INTEGER DEFAULT 0, by_name TEXT DEFAULT '', body TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS deletion_requests (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, first_seen INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS admin_totp (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, secret TEXT NOT NULL,
    enabled INTEGER DEFAULT 0, recovery TEXT DEFAULT '[]', last_step INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS scheduled_pushes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL, send_at INTEGER NOT NULL,
    country TEXT DEFAULT '', min_level INTEGER DEFAULT 0, status TEXT DEFAULT 'waiting', sent INTEGER DEFAULT 0, by_name TEXT DEFAULT '');
  `);
}
