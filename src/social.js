// Social graph: follows, the official mig33 account, mutes, and the friend <-> follow link.
//
//   follow  = one-way. A follower sees the person's "followers" posts in their feed.
//   friend  = two people who follow each other. There are no requests: "follow back" makes you friends.
//             Only friends can send each other Direct Messages. The `friendships` table is a copy of
//             the mutual follows, kept in step here, so the rest of the app can keep reading it.
import { awardXpOnce } from './leveling.js';
import { db, getSetting, setSetting } from './db.js';
import { io } from './realtime.js';
import { pushAlert } from './alerts.js';

function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}
function ensureColumn(table, column, ddl) {
  if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

db.exec(`
CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (follower_id, followee_id)
);
CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows(followee_id);

CREATE TABLE IF NOT EXISTS buzz_reactions (
  buzz_id    INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji      TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (buzz_id, user_id)
);

CREATE TABLE IF NOT EXISTS buzz_comment_likes (
  comment_id INTEGER NOT NULL REFERENCES buzz_comments(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS buzz_tips (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  buzz_id    INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  from_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  gift_code  TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_buzz_tips ON buzz_tips(buzz_id);

CREATE TABLE IF NOT EXISTS content_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  kind        TEXT NOT NULL,                 -- post | comment
  target_id   INTEGER NOT NULL,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL,
  note        TEXT DEFAULT '',
  status      TEXT DEFAULT 'open',           -- open | removed | dismissed
  resolved_by TEXT DEFAULT '',
  created_at  TEXT DEFAULT (datetime('now')),
  UNIQUE (kind, target_id, reporter_id)
);

CREATE TABLE IF NOT EXISTS user_mutes (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, muted_user_id)
);
`);
ensureColumn('buzz_feed', 'repost_of', 'repost_of INTEGER');
ensureColumn('buzz_feed', 'pinned', 'pinned INTEGER DEFAULT 0');
ensureColumn('buzz_feed', 'edited_at', 'edited_at TEXT');
ensureColumn('buzz_feed', 'images_json', "images_json TEXT DEFAULT ''");
ensureColumn('buzz_comments', 'parent_id', 'parent_id INTEGER');
db.exec('CREATE INDEX IF NOT EXISTS idx_buzz_repost ON buzz_feed(repost_of)');
db.exec('CREATE INDEX IF NOT EXISTS idx_buzz_actor ON buzz_feed(actor_id, id DESC)');

// Old likes become ❤️ reactions (once — an unliked post must not come back on the next boot).
if (!getSetting('buzz_reactions_migrated')) {
  db.exec(`INSERT OR IGNORE INTO buzz_reactions (buzz_id, user_id, emoji, created_at)
           SELECT buzz_id, user_id, '❤️', created_at FROM buzz_likes`);
  setSetting('buzz_reactions_migrated', '1');
}

export const OFFICIAL_USERNAME = 'mig33';
export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🔥'];

/** The official mig33 account: everyone follows it from sign-up, and platform announcements come from it. */
export function ensureOfficialAccount() {
  let row = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(OFFICIAL_USERNAME);
  if (!row) {
    const info = db.prepare(
      `INSERT INTO users (username, email, password_hash, display_name, role, level, is_bot, avatar, bio)
       VALUES (?, 'official@mig33app.local', '!', 'mig33', 'admin', 99, 1, ?, 'Official mig33 account — news, updates and community highlights.')`
    ).run(OFFICIAL_USERNAME, JSON.stringify({ type: 'emoji', value: '💬', bg: '#0ea5e9' }));
    row = { id: Number(info.lastInsertRowid) };
  }
  return row.id;
}
export const officialId = ensureOfficialAccount();

export function isFollowing(followerId, followeeId) {
  return !!db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?').get(followerId, followeeId);
}

export function areFriends(a, b) {
  return !!db.prepare(
    `SELECT 1 FROM friendships WHERE status = 'accepted'
     AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`
  ).get(a, b, b, a);
}

export function isBlockedEitherWay(a, b) {
  return !!db.prepare(
    'SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)'
  ).get(a, b, b, a);
}

function setFriends(a, b, on) {
  if (!on) {
    db.prepare('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)').run(a, b, b, a);
  } else if (!areFriends(a, b)) {
    setFriends(a, b, false); // drop an old pending row
    db.prepare("INSERT INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'accepted')").run(a, b);
  }
  io?.to(`user:${a}`).emit('friend:update');
  io?.to(`user:${b}`).emit('friend:update');
}

export function followUser(followerId, followeeId, { notify = true } = {}) {
  if (!followerId || !followeeId || followerId === followeeId) return false;
  const info = db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id) VALUES (?, ?)').run(followerId, followeeId);
  const back = isFollowing(followeeId, followerId) && followeeId !== officialId && followerId !== officialId;
  if (back) setFriends(followerId, followeeId, true);
  if (info.changes && notify && followeeId !== officialId) {
    awardXpOnce(followerId, 2, `followed #${followeeId}`);
    const me = db.prepare('SELECT username FROM users WHERE id = ?').get(followerId);
    if (me) {
      pushAlert(followeeId, 'follow', {
        fromId: followerId,
        fromName: me.username,
        message: back ? `🤝 @${me.username} followed you back — you can chat now` : `➕ @${me.username} started following you`,
      });
    }
    io?.to(`user:${followeeId}`).emit('follow:update');
  }
  return !!info.changes;
}

export function unfollowUser(followerId, followeeId) {
  if (followeeId === officialId) return false; // the official account stays followed
  const gone = db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(followerId, followeeId).changes > 0;
  if (gone) setFriends(followerId, followeeId, false);
  return gone;
}

/** Everyone follows the official account from the moment they sign up. */
export function autoFollowOfficial(userId) {
  followUser(userId, officialId, { notify: false });
}

/** Two people who become friends without tapping anything (the guide bot, an invite). */
export function followEachOther(a, b) {
  followUser(a, b, { notify: false });
  followUser(b, a, { notify: false });
}

export function counts(userId) {
  return {
    followers: db.prepare('SELECT COUNT(*) c FROM follows WHERE followee_id = ?').get(userId).c,
    following: db.prepare('SELECT COUNT(*) c FROM follows WHERE follower_id = ?').get(userId).c,
    friends: db.prepare(
      "SELECT COUNT(*) c FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)"
    ).get(userId, userId).c,
  };
}

export function isMuted(userId, otherId) {
  return !!db.prepare('SELECT 1 FROM user_mutes WHERE user_id = ? AND muted_user_id = ?').get(userId, otherId);
}

/** Direct Messages are for friends only (staff with `dm.anyone` and the platform bots are exempt — the caller checks). */
export function canDirectMessage(a, b) {
  return areFriends(a, b);
}

// One-time backfill when the follow system first goes live.
if (!getSetting('social_backfill_v1')) {
  const tx = db.transaction(() => {
    const friends = db.prepare(
      `SELECT f.requester_id a, f.addressee_id b FROM friendships f
       JOIN users ua ON ua.id = f.requester_id JOIN users ub ON ub.id = f.addressee_id
       WHERE f.status = 'accepted' AND ua.is_bot = 0 AND ub.is_bot = 0`
    ).all();
    for (const f of friends) followEachOther(f.a, f.b);
  });
  tx();
  setSetting('social_backfill_v1', '1');
}

// Requests are gone: old friends follow each other, and a request still waiting becomes a follow.
if (!getSetting('social_follow_only_v2')) {
  db.transaction(() => {
    db.exec(`INSERT OR IGNORE INTO follows (follower_id, followee_id)
             SELECT requester_id, addressee_id FROM friendships;
             INSERT OR IGNORE INTO follows (follower_id, followee_id)
             SELECT addressee_id, requester_id FROM friendships WHERE status = 'accepted';
             UPDATE friendships SET status = 'accepted' WHERE status = 'pending' AND EXISTS
               (SELECT 1 FROM follows f WHERE f.follower_id = friendships.addressee_id AND f.followee_id = friendships.requester_id);
             DELETE FROM friendships WHERE status = 'pending';`);
  })();
  setSetting('social_follow_only_v2', '1');
}

/** Safe to run on every boot: the official account can't be unfollowed, so everyone real always follows it. */
export function syncOfficialFollows() {
  db.prepare(
    `INSERT OR IGNORE INTO follows (follower_id, followee_id)
     SELECT id, ? FROM users WHERE is_bot = 0 AND id != ?`
  ).run(officialId, officialId);
}
syncOfficialFollows();

export const officialUser = () => db.prepare('SELECT * FROM users WHERE id = ?').get(officialId);
