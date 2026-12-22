-- mig33 PostgreSQL 16 Production Schema
-- Designed for multi-node horizontal scaling behind PgBouncer (transaction pooling).
-- Apply with: psql "$DATABASE_URL" -f scripts/pg-schema.sql

BEGIN;

CREATE TABLE IF NOT EXISTS users (
  id                  BIGSERIAL PRIMARY KEY,
  username            TEXT NOT NULL,
  email               TEXT NOT NULL,
  password_hash       TEXT NOT NULL,
  display_name        TEXT,
  bio                 TEXT NOT NULL DEFAULT '',
  avatar              JSONB NOT NULL DEFAULT '{}'::jsonb,
  role                TEXT NOT NULL DEFAULT 'user', -- user | moderator | staff | admin | platform_admin | super_admin
  level               INTEGER NOT NULL DEFAULT 1,
  xp                  INTEGER NOT NULL DEFAULT 0,
  coins               INTEGER NOT NULL DEFAULT 100,
  is_merchant         SMALLINT NOT NULL DEFAULT 0,
  is_banned           SMALLINT NOT NULL DEFAULT 0,
  ban_reason          TEXT NOT NULL DEFAULT '',
  login_streak        INTEGER NOT NULL DEFAULT 0,
  last_login          TIMESTAMPTZ,
  status              TEXT NOT NULL DEFAULT 'online',
  status_message      TEXT NOT NULL DEFAULT '',
  mik_credit          INTEGER NOT NULL DEFAULT 100,
  is_bot              SMALLINT NOT NULL DEFAULT 0,
  gender              TEXT NOT NULL DEFAULT '',
  dob                 TEXT NOT NULL DEFAULT '',
  country             TEXT NOT NULL DEFAULT '',
  lat                 DOUBLE PRECISION,
  lng                 DOUBLE PRECISION,
  location_name       TEXT NOT NULL DEFAULT '',
  gifts_received      INTEGER NOT NULL DEFAULT 0,
  gifts_worth         INTEGER NOT NULL DEFAULT 0,
  transfer_pin        TEXT NOT NULL DEFAULT '',
  active_frame        TEXT NOT NULL DEFAULT '',
  footprints          INTEGER NOT NULL DEFAULT 0,
  password_changed_at BIGINT NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_level_xp ON users (level DESC, xp DESC);

CREATE TABLE IF NOT EXISTS rooms (
  id           BIGSERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  slug         TEXT UNIQUE NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  icon         TEXT NOT NULL DEFAULT '💬',
  owner_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  is_private   SMALLINT NOT NULL DEFAULT 0,
  is_system    SMALLINT NOT NULL DEFAULT 0,
  is_locked    SMALLINT NOT NULL DEFAULT 0,
  announcement TEXT NOT NULL DEFAULT '',
  category     TEXT NOT NULL DEFAULT 'general',
  capacity     INTEGER NOT NULL DEFAULT 25,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rooms_public_category ON rooms (is_private, category, id);

CREATE TABLE IF NOT EXISTS room_members (
  id          BIGSERIAL PRIMARY KEY,
  room_id     BIGINT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL DEFAULT 'member', -- member | mod | admin
  is_muted    SMALLINT NOT NULL DEFAULT 0,
  muted_until TIMESTAMPTZ,
  joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_room_members_user ON room_members (user_id);

CREATE TABLE IF NOT EXISTS messages (
  id         BIGSERIAL PRIMARY KEY,
  room_id    BIGINT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  content    TEXT NOT NULL,
  is_deleted SMALLINT NOT NULL DEFAULT 0,
  is_edited  SMALLINT NOT NULL DEFAULT 0,
  is_action  SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_room_id ON messages (room_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages (user_id);

CREATE TABLE IF NOT EXISTS reactions (
  id         BIGSERIAL PRIMARY KEY,
  message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji      TEXT NOT NULL,
  UNIQUE(message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS achievements (
  id        BIGSERIAL PRIMARY KEY,
  user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code      TEXT NOT NULL,
  name      TEXT NOT NULL,
  icon      TEXT NOT NULL,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, code)
);

CREATE TABLE IF NOT EXISTS xp_log (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL,
  reason     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_xp_log_user ON xp_log (user_id, id DESC);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS friendships (
  id           BIGSERIAL PRIMARY KEY,
  requester_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(requester_id, addressee_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships (addressee_id, status);

CREATE TABLE IF NOT EXISTS alerts (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  body       JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read    SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_user_unread ON alerts (user_id, is_read, id DESC);

CREATE TABLE IF NOT EXISTS credit_log (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  amount     INTEGER NOT NULL,
  reason     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_log_user ON credit_log (user_id, id DESC);

CREATE TABLE IF NOT EXISTS gifts (
  id           BIGSERIAL PRIMARY KEY,
  sender_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  recipient_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  name         TEXT NOT NULL,
  icon         TEXT NOT NULL,
  price        INTEGER NOT NULL,
  message      TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gifts_recipient ON gifts (recipient_id, id DESC);

CREATE TABLE IF NOT EXISTS dm_inbox (
  id           BIGSERIAL PRIMARY KEY,
  recipient_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  sender_name  TEXT,
  content      TEXT NOT NULL,
  delivered    SMALLINT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dm_inbox_recipient ON dm_inbox (recipient_id, delivered);

CREATE TABLE IF NOT EXISTS user_items (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_type  TEXT NOT NULL,
  item_code  TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, item_type, item_code)
);

CREATE TABLE IF NOT EXISTS profile_views (
  id              BIGSERIAL PRIMARY KEY,
  profile_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewer_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_views_profile ON profile_views (profile_user_id, viewed_at DESC);

CREATE TABLE IF NOT EXISTS lowcard_stats (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  games   INTEGER NOT NULL DEFAULT 0,
  wins    INTEGER NOT NULL DEFAULT 0,
  won     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dice_stats (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  games   INTEGER NOT NULL DEFAULT 0,
  wins    INTEGER NOT NULL DEFAULT 0,
  won     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS game_stats (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game    TEXT NOT NULL,
  games   INTEGER NOT NULL DEFAULT 0,
  wins    INTEGER NOT NULL DEFAULT 0,
  won     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, game)
);

CREATE INDEX IF NOT EXISTS idx_game_stats_leaderboard ON game_stats (game, wins DESC);

CREATE TABLE IF NOT EXISTS daily_claims (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  claim_date  TEXT NOT NULL,
  reward_type TEXT NOT NULL,
  amount      INTEGER NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, claim_date, reward_type)
);

-- ---- Discovery: tags, saves, search (mirrors src/discover.js) ----------------------------------------
-- buzz_feed is not in this file yet; buzz_id columns below reference it once it is ported.
-- buzz_feed gets: title TEXT, cover_index INT, images_meta JSONB, place TEXT; buzz_comments gets: pinned BOOLEAN.
CREATE TABLE IF NOT EXISTS tags (
  id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, display TEXT NOT NULL,
  is_banned BOOLEAN NOT NULL DEFAULT FALSE, room_id BIGINT REFERENCES rooms(id) ON DELETE SET NULL,
  created_by BIGINT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS post_tags (
  buzz_id BIGINT NOT NULL, tag_id BIGINT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (buzz_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_post_tags_tag ON post_tags(tag_id, buzz_id DESC);
CREATE TABLE IF NOT EXISTS tag_follows (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, tag_id BIGINT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, tag_id)
);
CREATE TABLE IF NOT EXISTS collections (
  id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  is_private BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (user_id, name)
);
CREATE TABLE IF NOT EXISTS collection_items (
  collection_id BIGINT NOT NULL REFERENCES collections(id) ON DELETE CASCADE, buzz_id BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (collection_id, buzz_id)
);
CREATE INDEX IF NOT EXISTS idx_collection_items_buzz ON collection_items(buzz_id);
CREATE TABLE IF NOT EXISTS buzz_views (
  buzz_id BIGINT NOT NULL, user_id BIGINT NOT NULL, day DATE NOT NULL, PRIMARY KEY (buzz_id, user_id, day)
);
CREATE TABLE IF NOT EXISTS buzz_shares (
  id BIGSERIAL PRIMARY KEY, buzz_id BIGINT NOT NULL, user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS search_log (
  id BIGSERIAL PRIMARY KEY, user_id BIGINT, q TEXT NOT NULL, results INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Full-text search replaces SQLite FTS5: add a generated column + GIN index on buzz_feed once ported:
--   ALTER TABLE buzz_feed ADD COLUMN search tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(detail,''))) STORED;
--   CREATE INDEX idx_buzz_search ON buzz_feed USING GIN (search);

-- Places (OpenStreetMap business data) for check-ins
CREATE TABLE IF NOT EXISTS places (
  id BIGSERIAL PRIMARY KEY, osm_type TEXT NOT NULL, osm_id BIGINT NOT NULL,
  name TEXT NOT NULL, category TEXT, lat DOUBLE PRECISION NOT NULL, lon DOUBLE PRECISION NOT NULL,
  address TEXT, city TEXT, phone TEXT, website TEXT, hours TEXT, updated_at BIGINT,
  UNIQUE (osm_type, osm_id)
);
CREATE INDEX IF NOT EXISTS idx_places_lat_lon ON places(lat, lon);
CREATE TABLE IF NOT EXISTS place_tiles (tile TEXT PRIMARY KEY, fetched_at BIGINT NOT NULL);
ALTER TABLE IF EXISTS buzz_feed ADD COLUMN IF NOT EXISTS place_id BIGINT;

COMMIT;

-- Discovery: text-card style and "not interested".
ALTER TABLE buzz_feed ADD COLUMN IF NOT EXISTS card_style TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS buzz_hidden (
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  buzz_id    BIGINT NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, buzz_id)
);
