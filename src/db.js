import { rebrandToMivoo } from './rebrand.js';
import { opsSchema } from './ops-schema.js';
import Database from 'better-sqlite3';
import { config } from './config.js';

export const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');     // readers don't block the single writer
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');    // wait up to 5s on write contention vs. erroring
db.pragma('synchronous = NORMAL');   // safe with WAL, better write throughput
db.pragma('cache_size = -32000');    // ~32MB page cache
db.pragma('temp_store = MEMORY');
db.pragma('mmap_size = 268435456');  // 256MB memory-mapped reads

// --- Schema -----------------------------------------------------------------
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT UNIQUE NOT NULL,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name  TEXT,
  bio           TEXT DEFAULT '',
  avatar        TEXT DEFAULT '{}',          -- JSON: {type, value, bg}
  role          TEXT DEFAULT 'user',        -- user | moderator | admin
  level         INTEGER DEFAULT 1,
  xp            INTEGER DEFAULT 0,
  coins         INTEGER DEFAULT 100,
  is_merchant   INTEGER DEFAULT 0,
  is_banned     INTEGER DEFAULT 0,
  ban_reason    TEXT DEFAULT '',
  login_streak  INTEGER DEFAULT 0,
  last_login    TEXT,
  status        TEXT DEFAULT 'online',       -- online | busy | away | dnd
  status_message TEXT DEFAULT '',
  mik_credit    INTEGER DEFAULT 0,           -- mivooCredit balance cache; the source of truth is the ledger table
  is_bot        INTEGER DEFAULT 0,
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rooms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  slug        TEXT UNIQUE NOT NULL,
  description TEXT DEFAULT '',
  icon        TEXT DEFAULT '💬',
  owner_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_private  INTEGER DEFAULT 0,
  is_system   INTEGER DEFAULT 0,
  capacity    INTEGER DEFAULT 25,            -- max concurrent members, from creator XP
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS room_members (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id     INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT DEFAULT 'member',        -- member | admin | mod
  is_muted    INTEGER DEFAULT 0,
  muted_until TEXT,
  joined_at   TEXT DEFAULT (datetime('now')),
  UNIQUE(room_id, user_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id    INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  content    TEXT NOT NULL,
  is_deleted INTEGER DEFAULT 0,
  is_edited  INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reactions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji      TEXT NOT NULL,
  UNIQUE(message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS achievements (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code      TEXT NOT NULL,
  name      TEXT NOT NULL,
  icon      TEXT NOT NULL,
  earned_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, code)
);

CREATE TABLE IF NOT EXISTS xp_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL,
  reason     TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS merchant_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT DEFAULT '',
  price       INTEGER NOT NULL,
  icon        TEXT DEFAULT '📦',
  stock       INTEGER DEFAULT -1,           -- -1 = unlimited
  is_active   INTEGER DEFAULT 1,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  buyer_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  seller_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  item_id    INTEGER REFERENCES merchant_items(id) ON DELETE SET NULL,
  title      TEXT,
  amount     INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS friendships (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT DEFAULT 'pending',       -- pending | accepted
  created_at   TEXT DEFAULT (datetime('now')),
  UNIQUE(requester_id, addressee_id)
);

CREATE TABLE IF NOT EXISTS alerts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,                  -- friend_request | friend_accept | system | room_invite
  body       TEXT NOT NULL,                  -- JSON payload
  is_read    INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lowcard_stats (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  games   INTEGER DEFAULT 0,
  wins    INTEGER DEFAULT 0,
  won     INTEGER DEFAULT 0               -- total mikCredit won
);

CREATE TABLE IF NOT EXISTS credit_offers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount      INTEGER NOT NULL,            -- mikCredit sold
  price_coins INTEGER NOT NULL,            -- cost in coins
  is_active   INTEGER DEFAULT 1,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  amount     INTEGER NOT NULL,
  reason     TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Merchants request mikCredit top-ups from the platform admin, paid offline
-- (1 NPR = 1 mikCredit). Admin approves to credit the merchant's balance.
CREATE TABLE IF NOT EXISTS credit_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount      INTEGER NOT NULL,            -- mikCredit requested (== NPR to pay)
  status      TEXT DEFAULT 'pending',      -- pending | approved | rejected
  note        TEXT DEFAULT '',
  resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS gifts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  name         TEXT NOT NULL,
  icon         TEXT NOT NULL,
  price        INTEGER NOT NULL,
  message      TEXT DEFAULT '',
  created_at   TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dm_inbox (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  sender_name  TEXT,
  content      TEXT NOT NULL,
  delivered    INTEGER DEFAULT 0,
  created_at   TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dice_stats (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  games   INTEGER DEFAULT 0,
  wins    INTEGER DEFAULT 0,
  won     INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_type  TEXT NOT NULL,                  -- frame | emote_pack | avatar_item
  item_code  TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, item_type, item_code)
);

CREATE TABLE IF NOT EXISTS profile_views (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewer_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at       TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS game_stats (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game    TEXT NOT NULL,
  games   INTEGER DEFAULT 0,
  wins    INTEGER DEFAULT 0,
  won     INTEGER DEFAULT 0,
  PRIMARY KEY (user_id, game)
);

CREATE TABLE IF NOT EXISTS daily_claims (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  claim_date  TEXT NOT NULL,
  reward_type TEXT NOT NULL,                 -- checkin | messages | games | gifts
  amount      INTEGER NOT NULL,
  created_at  TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, claim_date, reward_type)
);

CREATE TABLE IF NOT EXISTS buzz_feed (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  kind         TEXT NOT NULL,                -- gift | game | level | post
  actor_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name   TEXT NOT NULL,
  actor_role   TEXT DEFAULT 'user',
  actor_avatar TEXT DEFAULT '{}',
  actor_frame  TEXT DEFAULT '',
  target_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_name  TEXT DEFAULT '',
  icon         TEXT DEFAULT '⚡',
  headline     TEXT NOT NULL,
  detail       TEXT DEFAULT '',
  amount       INTEGER DEFAULT 0,
  room_name    TEXT DEFAULT '',
  likes        INTEGER DEFAULT 0,
  created_at   TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS buzz_likes (
  buzz_id    INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (buzz_id, user_id)
);

CREATE TABLE IF NOT EXISTS gift_catalog (
  code       TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  icon       TEXT NOT NULL DEFAULT '🎁',
  price      INTEGER NOT NULL DEFAULT 10,
  category   TEXT NOT NULL DEFAULT 'Popular',
  reward     INTEGER NOT NULL DEFAULT 0,
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  admin_name  TEXT NOT NULL,
  action      TEXT NOT NULL,
  target      TEXT DEFAULT '',
  detail      TEXT DEFAULT '',
  created_at  TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(id DESC);

CREATE INDEX IF NOT EXISTS idx_buzz_kind_id ON buzz_feed(kind, id DESC);
CREATE INDEX IF NOT EXISTS idx_buzz_id_desc ON buzz_feed(id DESC);

CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room_id, id);
CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id);
CREATE INDEX IF NOT EXISTS idx_members_user ON room_members(user_id);
CREATE INDEX IF NOT EXISTS idx_friend_pair ON friendships(requester_id, addressee_id);
CREATE INDEX IF NOT EXISTS idx_friend_addressee ON friendships(addressee_id, status);
CREATE INDEX IF NOT EXISTS idx_alerts_user ON alerts(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_gifts_recipient ON gifts(recipient_id);
CREATE INDEX IF NOT EXISTS idx_dm_inbox ON dm_inbox(recipient_id, delivered);
CREATE INDEX IF NOT EXISTS idx_profile_views ON profile_views(profile_user_id, viewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_game_stats_game ON game_stats(game, wins DESC);
CREATE INDEX IF NOT EXISTS idx_credit_log_user ON credit_log(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_buyer ON transactions(buyer_id, created_at);
`);

// --- Lightweight migrations (for databases created before a column existed) --
export function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}
ensureColumn('users', 'status', "status TEXT DEFAULT 'online'");
ensureColumn('users', 'status_message', "status_message TEXT DEFAULT ''");
ensureColumn('users', 'mik_credit', 'mik_credit INTEGER DEFAULT 100');
ensureColumn('users', 'is_bot', 'is_bot INTEGER DEFAULT 0');
// NULL = not chosen yet: admins stay quiet by default, everyone else is announced.
ensureColumn('users', 'silent_entry', 'silent_entry INTEGER');
ensureColumn('rooms', 'capacity', 'capacity INTEGER DEFAULT 25');
ensureColumn('messages', 'is_action', 'is_action INTEGER DEFAULT 0');
ensureColumn('users', 'gender', "gender TEXT DEFAULT ''");
ensureColumn('users', 'dob', "dob TEXT DEFAULT ''");
ensureColumn('users', 'country', "country TEXT DEFAULT ''");
ensureColumn('users', 'phone', "phone TEXT DEFAULT ''");
ensureColumn('users', 'email_verified', 'email_verified INTEGER DEFAULT 0');
ensureColumn('users', 'failed_logins', 'failed_logins INTEGER DEFAULT 0');
ensureColumn('users', 'locked_until', 'locked_until INTEGER DEFAULT 0');
db.exec(`
CREATE TABLE IF NOT EXISTS email_otps (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  email      TEXT NOT NULL,
  purpose    TEXT NOT NULL,                -- register | reset
  code_hash  TEXT NOT NULL,
  payload    TEXT DEFAULT '',              -- pending sign-up data (JSON) for purpose=register
  attempts   INTEGER DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  used       INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_email_otps_email ON email_otps(email, purpose, id DESC);
CREATE TABLE IF NOT EXISTS remember_tokens (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  selector    TEXT UNIQUE NOT NULL,
  token_hash  TEXT NOT NULL,
  family      TEXT NOT NULL,
  sid         TEXT NOT NULL,
  device      TEXT DEFAULT '',
  expires_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  last_used   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_remember_user ON remember_tokens(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone != '';
`);
ensureColumn('users', 'lat', 'lat REAL');
ensureColumn('users', 'lng', 'lng REAL');
ensureColumn('users', 'location_name', "location_name TEXT DEFAULT ''");
ensureColumn('credit_requests', 'type', "type TEXT DEFAULT 'topup'"); // topup | merchant

// Enforce case-insensitive uniqueness for usernames/emails (guarded in case
// legacy data already has a case-collision — app-level checks still apply).
try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_nocase ON users(username COLLATE NOCASE)'); } catch (e) { console.warn('[db] username NOCASE index skipped:', e.message); }
try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_nocase ON users(email COLLATE NOCASE)'); } catch (e) { console.warn('[db] email NOCASE index skipped:', e.message); }
// Normalize all existing non-bot usernames to lowercase everywhere safely.
try {
  db.exec(`
    UPDATE users
    SET display_name = CASE WHEN LOWER(display_name) = LOWER(username) THEN LOWER(username) ELSE display_name END,
        username = LOWER(username)
    WHERE is_bot = 0
      AND username != LOWER(username)
      AND NOT EXISTS (
        SELECT 1 FROM users u2 WHERE LOWER(u2.username) = LOWER(users.username) AND u2.id != users.id
      )
  `);
} catch (e) { console.warn('[db] lowercase username normalization skipped:', e.message); }
ensureColumn('users', 'gifts_received', 'gifts_received INTEGER DEFAULT 0');
ensureColumn('users', 'gifts_worth', 'gifts_worth INTEGER DEFAULT 0');
ensureColumn('users', 'transfer_pin', "transfer_pin TEXT DEFAULT ''");
ensureColumn('users', 'active_frame', "active_frame TEXT DEFAULT ''");
ensureColumn('users', 'footprints', 'footprints INTEGER DEFAULT 0');
ensureColumn('users', 'password_changed_at', 'password_changed_at INTEGER DEFAULT 0');
// Single-device active session & structured ad/location telemetry columns
ensureColumn('users', 'active_session_id', "active_session_id TEXT DEFAULT ''");
ensureColumn('users', 'sessions_revoked_at', 'sessions_revoked_at INTEGER DEFAULT 0');
ensureColumn('users', 'active_device_label', "active_device_label TEXT DEFAULT ''");
ensureColumn('users', 'last_ip', "last_ip TEXT DEFAULT ''");
ensureColumn('users', 'signup_ip', "signup_ip TEXT DEFAULT ''");
ensureColumn('users', 'geo_country', "geo_country TEXT DEFAULT ''");
ensureColumn('users', 'geo_country_code', "geo_country_code TEXT DEFAULT ''");
ensureColumn('users', 'geo_region', "geo_region TEXT DEFAULT ''");
ensureColumn('users', 'geo_city', "geo_city TEXT DEFAULT ''");
ensureColumn('users', 'geo_timezone', "geo_timezone TEXT DEFAULT ''");
ensureColumn('users', 'geo_isp', "geo_isp TEXT DEFAULT ''");
ensureColumn('users', 'geo_lat', 'geo_lat REAL');
ensureColumn('users', 'geo_lon', 'geo_lon REAL');
ensureColumn('users', 'device_type', "device_type TEXT DEFAULT ''");
ensureColumn('users', 'device_os', "device_os TEXT DEFAULT ''");
ensureColumn('users', 'browser_name', "browser_name TEXT DEFAULT ''");
ensureColumn('users', 'device_model', "device_model TEXT DEFAULT ''");
ensureColumn('users', 'app_version', "app_version TEXT DEFAULT ''");
ensureColumn('users', 'screen_res', "screen_res TEXT DEFAULT ''");
ensureColumn('users', 'language', "language TEXT DEFAULT ''");
ensureColumn('users', 'referrer', "referrer TEXT DEFAULT ''");
ensureColumn('users', 'utm_source', "utm_source TEXT DEFAULT ''");
ensureColumn('users', 'utm_medium', "utm_medium TEXT DEFAULT ''");
ensureColumn('users', 'utm_campaign', "utm_campaign TEXT DEFAULT ''");
ensureColumn('users', 'login_count', 'login_count INTEGER DEFAULT 0');
ensureColumn('users', 'last_login_at', "last_login_at TEXT DEFAULT ''");
ensureColumn('users', 'last_seen', "last_seen TEXT DEFAULT ''");
ensureColumn('rooms', 'is_locked', 'is_locked INTEGER DEFAULT 0');
ensureColumn('rooms', 'announcement', "announcement TEXT DEFAULT ''");
ensureColumn('rooms', 'category', "category TEXT DEFAULT 'general'");
ensureColumn('rooms', 'country_code', "country_code TEXT DEFAULT ''");
ensureColumn('gift_catalog', 'country', "country TEXT DEFAULT ''");
ensureColumn('gift_catalog', 'effect', "effect TEXT DEFAULT ''");
ensureColumn('rooms', 'silenced_until', "silenced_until TEXT DEFAULT ''");
ensureColumn('rooms', 'min_level', 'min_level INTEGER DEFAULT 0');
db.exec(`
CREATE TABLE IF NOT EXISTS room_bans (
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  by_id INTEGER, created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (room_id, user_id)
);
CREATE TABLE IF NOT EXISTS room_favs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, room_id)
);`);
ensureColumn('messages', 'reply_to_id', 'reply_to_id INTEGER');
ensureColumn('messages', 'reply_to_user', "reply_to_user TEXT DEFAULT ''");
ensureColumn('messages', 'reply_to_text', "reply_to_text TEXT DEFAULT ''");
ensureColumn('messages', 'image_url', "image_url TEXT DEFAULT ''");
ensureColumn('buzz_feed', 'image_url', "image_url TEXT DEFAULT ''");
ensureColumn('buzz_feed', 'audience', "audience TEXT DEFAULT 'public'");
db.exec(`
CREATE TABLE IF NOT EXISTS stories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_url  TEXT NOT NULL DEFAULT '',
  text       TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS story_views (
  story_id INTEGER NOT NULL,
  user_id  INTEGER NOT NULL,
  PRIMARY KEY (story_id, user_id)
);
CREATE TABLE IF NOT EXISTS events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  organizer_id INTEGER NOT NULL,            -- no foreign key: tickets must survive for refunds
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  category     TEXT NOT NULL DEFAULT 'other',
  venue        TEXT NOT NULL,
  city         TEXT NOT NULL DEFAULT '',
  cover_url    TEXT NOT NULL DEFAULT '',
  starts_at    TEXT NOT NULL,               -- ISO 8601, UTC
  ends_at      TEXT NOT NULL,
  price        INTEGER NOT NULL DEFAULT 0,  -- mivooCredit; 0 = free
  capacity     INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'published', -- published | cancelled
  room_id      INTEGER,
  reminded_at  TEXT,
  paid_out_at  TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_time ON events(status, starts_at);
CREATE TABLE IF NOT EXISTS tickets (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id      INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code          TEXT NOT NULL UNIQUE,
  status        TEXT NOT NULL DEFAULT 'valid',  -- valid | used | cancelled
  price_paid    INTEGER NOT NULL DEFAULT 0,
  checked_in_at TEXT,
  checked_in_by INTEGER,
  emailed_at    TEXT,
  email_error   TEXT NOT NULL DEFAULT '',
  cancelled_at  TEXT,
  created_at    TEXT NOT NULL
);
-- One live ticket per person per event; a returned ticket frees the slot.
CREATE UNIQUE INDEX IF NOT EXISTS idx_ticket_one_per_user ON tickets(event_id, user_id) WHERE status != 'cancelled';
CREATE TABLE IF NOT EXISTS event_staff (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, user_id)
);
CREATE TABLE IF NOT EXISTS event_updates (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  message    TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS event_ratings (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stars    INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
-- Ticket types (General, Fan Pit, VIP …), each with its own price and seats.
CREATE TABLE IF NOT EXISTS event_tiers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price       INTEGER NOT NULL DEFAULT 0,
  capacity    INTEGER NOT NULL,
  position    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_event_tiers ON event_tiers(event_id);
`);

ensureColumn('events', 'lat', 'lat REAL');
ensureColumn('events', 'lon', 'lon REAL');
ensureColumn('events', 'photos', "photos TEXT NOT NULL DEFAULT '[]'");
// Social side of events: who is interested, paid promotion (feed ads) and its reach, "not interested".
db.exec(`
CREATE TABLE IF NOT EXISTS event_interest (
  event_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
CREATE TABLE IF NOT EXISTS event_hidden (
  event_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
CREATE TABLE IF NOT EXISTS event_promos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL, buyer_id INTEGER NOT NULL,
  price INTEGER NOT NULL, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_event_promos_event ON event_promos(event_id, ends_at);
CREATE TABLE IF NOT EXISTS event_promo_views (
  event_id INTEGER NOT NULL, user_id INTEGER NOT NULL, tapped INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, user_id)
);
`);
ensureColumn('tickets', 'tier_id', 'tier_id INTEGER');
ensureColumn('tickets', 'tier_name', "tier_name TEXT NOT NULL DEFAULT 'General'");
// Events made before ticket types existed get one "General" type.
db.exec(`
INSERT INTO event_tiers (event_id, name, price, capacity) SELECT id, 'General', price, capacity FROM events WHERE id NOT IN (SELECT event_id FROM event_tiers);
UPDATE tickets SET tier_id = (SELECT MIN(id) FROM event_tiers WHERE event_tiers.event_id = tickets.event_id) WHERE tier_id IS NULL;
`);

// Closing a chat hides what came before for that person only; nothing is deleted for others.
ensureColumn('room_members', 'cleared_id', 'cleared_id INTEGER DEFAULT 0');
ensureColumn('room_members', 'cleared_seq', 'cleared_seq INTEGER DEFAULT 0');
// Live-event numbers restart with the server, so old marks no longer mean anything.
db.exec('UPDATE room_members SET cleared_seq = 0 WHERE cleared_seq > 0');

// Optional, deliberately coarse (about 1 km) and only ever set by the author.
ensureColumn('stories', 'lat', 'lat REAL');
ensureColumn('stories', 'lng', 'lng REAL');
ensureColumn('stories', 'place', "place TEXT DEFAULT ''");
ensureColumn('stories', 'video_url', "video_url TEXT DEFAULT ''");
ensureColumn('stories', 'stickers', "stickers TEXT DEFAULT ''");
ensureColumn('buzz_feed', 'video_url', "video_url TEXT DEFAULT ''");
ensureColumn('buzz_feed', 'event_id', 'event_id INTEGER'); // a post can tag one event
ensureColumn('buzz_feed', 'gift_id', 'gift_id INTEGER'); // a post can show off one gift
db.exec(`CREATE TABLE IF NOT EXISTS held_rooms (
  user_id INTEGER NOT NULL, session_id TEXT NOT NULL, room_id INTEGER NOT NULL, seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, session_id, room_id))`);

// Posts made before a photo change still pointed at the deleted file.
db.exec(`UPDATE buzz_feed SET actor_avatar = (SELECT avatar FROM users WHERE users.id = buzz_feed.actor_id)
  WHERE actor_avatar LIKE '%/uploads/avatars/%'
    AND EXISTS (SELECT 1 FROM users u WHERE u.id = buzz_feed.actor_id AND u.avatar IS NOT buzz_feed.actor_avatar)`);

db.exec(`CREATE TABLE IF NOT EXISTS buzz_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  buzz_id    INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_buzz_comments ON buzz_comments(buzz_id, id);`);
ensureColumn('alerts', 'is_archived', 'is_archived INTEGER DEFAULT 0');
try { db.prepare("UPDATE users SET status = 'dnd' WHERE status = 'busy'").run(); } catch {}

db.exec(`
CREATE TABLE IF NOT EXISTS chat_bots (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT UNIQUE NOT NULL,
  display_name  TEXT NOT NULL,
  avatar        TEXT DEFAULT '{}',
  level         INTEGER DEFAULT 1,
  bio           TEXT DEFAULT '',
  country       TEXT DEFAULT 'NP',
  lang          TEXT DEFAULT 'both',
  personality   TEXT DEFAULT 'friendly',
  room_id       INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  is_active     INTEGER DEFAULT 1,
  messages_sent INTEGER DEFAULT 0,
  last_spoke_at TEXT,
  created_at    TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_bots_room_active ON chat_bots(room_id, is_active);
CREATE INDEX IF NOT EXISTS idx_chat_bots_active ON chat_bots(is_active);

CREATE TABLE IF NOT EXISTS app_releases (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  version       TEXT UNIQUE NOT NULL,
  build_number  INTEGER NOT NULL DEFAULT 1,
  channel       TEXT DEFAULT 'beta',
  notes         TEXT DEFAULT '',
  apk_filename  TEXT DEFAULT '',
  apk_size      INTEGER DEFAULT 0,
  apk_sha256    TEXT DEFAULT '',
  downloads     INTEGER DEFAULT 0,
  is_current    INTEGER DEFAULT 1,
  published_by  TEXT DEFAULT 'system',
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS starred_rooms (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id    INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, room_id)
);

CREATE TABLE IF NOT EXISTS user_blocks (
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, blocked_user_id)
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  notif_json    TEXT DEFAULT '{}',
  privacy_json  TEXT DEFAULT '{}',
  security_json TEXT DEFAULT '{}',
  updated_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contests (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT NOT NULL,
  subtitle        TEXT DEFAULT '',
  category        TEXT DEFAULT 'Game Playing',
  room_id         INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  room_name       TEXT DEFAULT '',
  prize_pool      INTEGER DEFAULT 100000,
  prizes_json     TEXT DEFAULT '[]',
  qualifying_rule TEXT DEFAULT '',
  banner_style    TEXT DEFAULT 'cyan',
  status          TEXT DEFAULT 'live',
  starts_at       TEXT DEFAULT (datetime('now')),
  ends_at         TEXT DEFAULT (datetime('now', '+12 hours')),
  created_at      TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS announcements (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  icon        TEXT DEFAULT '📢',
  created_by  TEXT DEFAULT 'mivoo TEAM',
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS verify_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT DEFAULT '',
  status      TEXT DEFAULT 'pending',
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS merchant_requests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_name TEXT DEFAULT '',
  contact       TEXT DEFAULT '',
  note          TEXT DEFAULT '',
  status        TEXT DEFAULT 'pending',
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_login_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id    TEXT DEFAULT '',
  ip            TEXT DEFAULT '',
  country       TEXT DEFAULT '',
  country_code  TEXT DEFAULT '',
  region        TEXT DEFAULT '',
  city          TEXT DEFAULT '',
  timezone      TEXT DEFAULT '',
  isp           TEXT DEFAULT '',
  device_type   TEXT DEFAULT '',
  device_os     TEXT DEFAULT '',
  browser       TEXT DEFAULT '',
  device_model  TEXT DEFAULT '',
  app_version   TEXT DEFAULT '',
  screen_res    TEXT DEFAULT '',
  language      TEXT DEFAULT '',
  utm_source    TEXT DEFAULT '',
  utm_medium    TEXT DEFAULT '',
  utm_campaign  TEXT DEFAULT '',
  referrer      TEXT DEFAULT '',
  user_agent    TEXT DEFAULT '',
  is_active     INTEGER DEFAULT 1,
  ended_at      TEXT,
  created_at    TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_hist_user ON user_login_history(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_login_hist_sid ON user_login_history(session_id);

CREATE TABLE IF NOT EXISTS ip_geo_cache (
  ip            TEXT PRIMARY KEY,
  country       TEXT DEFAULT '',
  country_code  TEXT DEFAULT '',
  region        TEXT DEFAULT '',
  city          TEXT DEFAULT '',
  timezone      TEXT DEFAULT '',
  isp           TEXT DEFAULT '',
  lat           REAL,
  lon           REAL,
  updated_at    TEXT DEFAULT (datetime('now'))
);
`);
ensureColumn('chat_bots', 'is_silent', 'is_silent INTEGER DEFAULT 0');

// Seed default official mivoo announcements & sample contests (only if empty)
if ((db.prepare('SELECT COUNT(*) AS c FROM announcements').get()?.c || 0) === 0) {
  const insAnn = db.prepare('INSERT INTO announcements (title, body, icon, created_by, created_at) VALUES (?, ?, ?, ?, ?)');
  insAnn.run(
    '📢 mivoo BETA UPDATE NOTICE 📢',
    'Download the latest mivoo Beta release directly from the Web Home page or About screen to enjoy custom gift images, smooth Royale Battle rounds, long-press chat actions, and @username tagging.\n\n📱 Android users: Direct Beta APK available now!\n🌐 Web & PWA users: Always up-to-date automatically.\n\nThank you for your support! 🙏\n\n— mivoo TEAM',
    '📢',
    'mivoo TEAM',
    new Date(Date.now() - 2 * 86400000).toISOString().replace('T', ' ').slice(0, 19)
  );
  insAnn.run(
    '🎉💙 WELCOME TO mivoo! 💙🎉',
    'Welcome to mivoo — Connect, Chat, Play & Enjoy! 🚀\n\n🌍 Meet people from around the world\n💬 Chat & make new friends in lively rooms\n🎮 Play Royale Battle, LowCard, Dice & Teen Patti\n🎁 Send & receive virtual gifts\n🏆 Join contests and climb Daily, Weekly & Monthly leaderboards\n✨ Level up and unlock avatar frames & rooms\n\nWe’re happy to have you with us. Respect each other, follow community rules, and most importantly — have fun! 💙\n\n🔥 Welcome to the mivoo Family! 🔥\n\n— mivoo TEAM',
    '🎉',
    'mivoo TEAM',
    new Date(Date.now() - 14 * 86400000).toISOString().replace('T', ' ').slice(0, 19)
  );
  insAnn.run(
    '📢 mivoo SHORT DIGIT ID — LIMITED TIME EVENT',
    'Short username & VIP badge applications open every Thursday! Reach Level 10+ and apply via Settings → Verify Profile to claim your verified community badge.\n\n— mivoo TEAM',
    '✨',
    'mivoo TEAM',
    new Date(Date.now() - 30 * 86400000).toISOString().replace('T', ' ').slice(0, 19)
  );
}

if ((db.prepare('SELECT COUNT(*) AS c FROM contests').get()?.c || 0) === 0) {
  const insC = db.prepare(
    `INSERT INTO contests (title, subtitle, category, room_id, room_name, prize_pool, prizes_json, qualifying_rule, banner_style, status, starts_at, ends_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const royaleRoom = db.prepare("SELECT id, name FROM rooms WHERE slug = 'royale-battle' LIMIT 1").get();
  const lobbyRoom = db.prepare("SELECT id, name FROM rooms WHERE slug = 'lobby' LIMIT 1").get();
  const now = Date.now();
  const fmt = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
  insC.run(
    'Royale Battle Arena',
    'Top players competing in live rounds',
    'Game Playing',
    royaleRoom?.id || null,
    royaleRoom?.name || 'Royale Battle',
    300000,
    JSON.stringify([150000, 100000, 50000]),
    'Qualifying wager: 500 – 1,500 coins',
    'cyan',
    'live',
    fmt(now - 3600000),
    fmt(now + 12 * 3600000)
  );
  insC.run(
    'SEND GIFTS • WIN REWARDS • SHINE TOGETHER 🎁',
    'Total gift coins spent across mivoo rooms',
    'Total gift coins spent',
    lobbyRoom?.id || null,
    lobbyRoom?.name || 'Lobby',
    900000,
    JSON.stringify([200000, 150000, 120000, 80000, 70000, 60000, 60000, 55000, 55000, 50000]),
    'All public rooms · Top 10 gifters rewarded',
    'gold',
    'ended',
    fmt(now - 5 * 86400000),
    fmt(now - 11 * 3600000)
  );
  insC.run(
    'Weekend LowCard Masters 🃏',
    'Highest total LowCard wins this weekend',
    'Game Playing',
    lobbyRoom?.id || null,
    lobbyRoom?.name || 'Lobby',
    500000,
    JSON.stringify([250000, 150000, 100000]),
    'Minimum 10 games played · All levels welcome',
    'purple',
    'upcoming',
    fmt(now + 24 * 3600000),
    fmt(now + 72 * 3600000)
  );
}

// LowCard platform commission settings.
const seedSetting = db.prepare(
  'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING'
);
seedSetting.run('lowcard_default_bet', '10');
seedSetting.run('lowcard_commission_pct', '10');
seedSetting.run('lowcard_commission_total', '0');
seedSetting.run('automod_enabled', '1');
seedSetting.run('p2p_daily_limit', '5000');

// --- Default platform settings ---------------------------------------------
const defaultSettings = {
  platform_name: 'mivoo',
  welcome_message: 'Welcome to mivoo — level up, chat, trade!',
  registration_open: '1',
  xp_per_message: '3',
  coins_per_message: '1',
  daily_reward_xp: '25',
  daily_reward_coins: '50',
  level_to_create_room: '3',
  level_to_apply_merchant: '10',
  level_to_private_room: '20',
  bots_enabled: '1',
  bots_chatter_interval_ms: '7000',
  bots_welcome_enabled: '1',
  bots_reply_enabled: '1',
  bots_games_enabled: '1',
  bots_gifts_enabled: '1',
  bots_language_mode: 'mixed',
  bots_custom_greetings: '[]',
  bots_custom_messages: '[]',
  big_game_min_bet: '20000',
  game_win_rates: JSON.stringify({ royalebattle: 50, lowcard: 50, dice: 50, teenpatti: 50, cricket: 50 }),
  legal_terms: 'mivoo Terms of Use (EULA)\n\nWelcome to mivoo! By accessing or using mivoo, you agree to treat every member with respect and abide by our community rules.\n\n1. Zero Tolerance for Abuse\nHarassment, hate speech, impersonation, scams, spam, or objectionable content is strictly prohibited. Violations may result in instant room mutes or permanent account bans.\n\n2. Virtual Credits & Games\nAll mivooCredit, virtual gifts, frames, and game winnings are virtual platform items with no cash value outside mivoo.\n\n3. One Account Per Active Device\nYou may stay signed in on more than one device. Protect your Transfer MPIN and password, and sign out on devices you do not trust.\n\n4. Moderation & Safety\nRoom owners, moderators, staff, and admins may enforce community rules at any time to keep chatrooms welcoming and safe.',
  legal_privacy: 'mivoo Privacy Policy\n\nYour privacy matters to us. This policy explains what information mivoo collects and how it is used.\n\n1. Account & Profile Data\nWe store your username, email, display name, profile preferences, gender/DOB (when provided), friends list, and virtual inventory. If you add a phone number, it is used to verify your account and, only if you turn on "Let people find me by my number", to show your profile to people who have that number in their contacts. When you use "Find from contacts", the numbers you choose are compared and then discarded; we do not store your address book.\n\n2. Messages & Rooms\nPublic chatroom messages are live ephemeral broadcasts. Private direct messages and notification inbox alerts are stored securely so you receive them across sessions.\n\n3. Location, Device & Session Diagnostics\nWhen you sign in, mivoo records your IP-derived country/city, device platform, and session ID for security and service reliability. Extra analytics details (screen size, language, time zone, referrer, approximate city) are recorded only if you allow them.\n\n4. Account Control\nYou can block users, manage privacy switches in Settings, set an MPIN for transfers, or request account deletion at any time.',
  legal_updated_at: new Date().toISOString(),
};
const upsertSetting = db.prepare(
  'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING'
);
for (const [k, v] of Object.entries(defaultSettings)) upsertSetting.run(k, v);

// --- Settings helpers -------------------------------------------------------
export function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}
export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}
export function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

opsSchema(db, ensureColumn);
rebrandToMivoo(db);
