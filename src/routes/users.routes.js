import { isNewUser, LINK_WAIT } from '../roles.js';
import { hasLink } from '../switches.js';
import { COUNTRIES } from '../../public/js/countries.js';
import { Router } from 'express';
import fs from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { publicUser, hashPassword, verifyPassword } from '../auth.js';
import { levelProgress, unlocksFor, MAX_LEVEL } from '../leveling.js';
import { isOnline, io, onlineUserIds, roomParticipants } from '../realtime.js';
import { serialize } from './auth.routes.js';
import { friendIdsOf } from './friends.routes.js';
import { pushAlert } from '../alerts.js';
import { isFollowing } from '../social.js';
import { sanitizeAvatar, writeLimiter } from '../security.js';
import { getBotPublicProfile } from '../chatbots.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const AVATAR_DIR = join(__dirname, '..', '..', 'public', 'uploads', 'avatars');
fs.mkdirSync(AVATAR_DIR, { recursive: true });

export const usersRouter = Router();

// The numbers shown on a profile, as seen by `viewerId`.
function profileStats(u, viewerId) {
  const one = (sql, ...args) => db.prepare(sql).get(...args)?.c || 0;
  const friends = friendIdsOf(u.id);
  const mine = u.id === viewerId ? new Set() : new Set(friendIdsOf(viewerId));
  const mutualIds = friends.filter((id) => mine.has(id));
  const mutual = mutualIds.slice(0, 8)
    .map((id) => publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)))
    .map(({ id, username, avatar, activeFrame }) => ({ id, username, avatar, activeFrame }));
  const games = db.prepare(
    `SELECT game, games, wins FROM (
       SELECT 'lowcard' AS game, games, wins FROM lowcard_stats WHERE user_id = @id
       UNION ALL SELECT 'dice', games, wins FROM dice_stats WHERE user_id = @id
       UNION ALL SELECT game, games, wins FROM game_stats WHERE user_id = @id AND game NOT IN ('lowcard', 'dice'))
     WHERE games > 0 ORDER BY games DESC`
  ).all({ id: u.id });
  const topFan = db.prepare(
    `SELECT s.username, COUNT(*) AS count FROM gifts g JOIN users s ON s.id = g.sender_id
     WHERE g.recipient_id = ? AND g.sender_id != ? GROUP BY g.sender_id ORDER BY count DESC, SUM(g.price) DESC LIMIT 1`
  ).get(u.id, u.id);
  return {
    friends: friends.length,
    mutualCount: mutualIds.length,
    mutual,
    giftsSent: one('SELECT COUNT(*) AS c FROM gifts WHERE sender_id = ?', u.id),
    messages: one('SELECT COUNT(*) AS c FROM messages WHERE user_id = ?', u.id),
    posts: one("SELECT COUNT(*) AS c FROM buzz_feed WHERE actor_id = ? AND kind = 'post'", u.id),
    rank: one('SELECT COUNT(*) + 1 AS c FROM users WHERE is_bot = 0 AND is_banned = 0 AND xp > ?', u.xp),
    games: {
      played: games.reduce((n, g) => n + g.games, 0),
      wins: games.reduce((n, g) => n + g.wins, 0),
      list: games.slice(0, 6),
    },
    topFan: topFan || null,
  };
}

usersRouter.get('/by-name/:username', authRequired, (req, res) => {
  const u = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(String(req.params.username).slice(0, 40));
  return u ? res.json({ id: u.id }) : res.status(404).json({ error: 'User not found' });
});

// Public profile + achievements for any user (records a Footprint when viewed by another user).
usersRouter.get('/:id', authRequired, (req, res) => {
  const numId = Number(req.params.id);
  if (numId < 0) {
    const botProfile = getBotPublicProfile(numId);
    if (!botProfile) return res.status(404).json({ error: 'User not found' });
    return res.json({ user: botProfile, achievements: [], gifts: [], relation: 'none' });
  }
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found' });

  if (u.id !== req.user.id && !u.is_bot) {
    const recent = db
      .prepare("SELECT 1 FROM profile_views WHERE profile_user_id = ? AND viewer_id = ? AND viewed_at > datetime('now', '-10 minutes')")
      .get(u.id, req.user.id);
    if (!recent) {
      db.prepare('INSERT INTO profile_views (profile_user_id, viewer_id) VALUES (?, ?)').run(u.id, req.user.id);
      db.prepare('UPDATE users SET footprints = footprints + 1 WHERE id = ?').run(u.id);
      u.footprints = (u.footprints || 0) + 1;
      pushAlert(u.id, 'footprint', {
        fromId: req.user.id,
        fromName: req.user.username,
        message: `👣 @${req.user.username} visited your profile`,
      });
    }
  }
  const achievements = db
    .prepare('SELECT code, name, icon, earned_at FROM achievements WHERE user_id = ? ORDER BY earned_at')
    .all(u.id);

  // How the viewer relates to them: two-way follows are friends.
  const following = isFollowing(req.user.id, u.id);
  const followedBy = isFollowing(u.id, req.user.id);
  const relation = u.id === req.user.id ? 'self' : friendIdsOf(req.user.id).includes(u.id) ? 'friend' : 'none';

  const gifts = db
    .prepare('SELECT icon, name, COUNT(*) c FROM gifts WHERE recipient_id = ? GROUP BY code ORDER BY c DESC LIMIT 12')
    .all(u.id);

  const isBlocked = !!db.prepare('SELECT 1 FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?').get(req.user.id, u.id);

  // Respect target's "Show joined chatrooms on profile" privacy switch
  let showJoined = true;
  try {
    const prow = db.prepare('SELECT privacy_json FROM user_preferences WHERE user_id = ?').get(u.id);
    if (prow?.privacy_json) {
      const pj = JSON.parse(prow.privacy_json);
      if (pj.show_joined_chatrooms === false) showJoined = false;
    }
  } catch {}
  let joinedRooms = [];
  if (showJoined) {
    const pubRooms = db.prepare("SELECT id, name, icon FROM rooms WHERE is_private = 0 AND slug NOT LIKE 'dm-%'").all();
    joinedRooms = pubRooms.filter((r) => roomParticipants(r.id).includes(u.id)).slice(0, 5);
  }

  res.json({
    user: {
      ...publicUser(u),
      progress: levelProgress(u.xp),
      online: isOnline(u.id),
    },
    achievements,
    gifts,
    joinedRooms,
    isBlocked,
    relation,
    following,
    followedBy,
    stats: profileStats(u, req.user.id),
  });
});

const GENDERS = ['male', 'female', 'other', 'prefer_not'];

// Update own profile (display name, bio, avatar, gender, dob, country).
usersRouter.patch('/me', authRequired, (req, res) => {
  const { displayName, bio, avatar, gender, dob, country } = req.body || {};
  const unlocks = unlocksFor(req.user);

  const updates = [];
  const params = [];
  if (typeof displayName === 'string') {
    updates.push('display_name = ?');
    params.push(displayName.slice(0, 40));
  }
  if (typeof gender === 'string' && GENDERS.includes(gender)) {
    updates.push('gender = ?');
    params.push(gender);
  }
  if (typeof dob === 'string') {
    // Accept YYYY-MM-DD; reject obviously invalid or future dates.
    if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || new Date(dob) > new Date())) {
      return res.status(400).json({ error: 'Invalid date of birth' });
    }
    updates.push('dob = ?');
    params.push(dob);
  }
  if (typeof country === 'string' && country.trim()) {
    // Country can be set once and never changed afterwards (anti-abuse, keeps leaderboards honest).
    const cc = country.trim().toUpperCase();
    if (req.user.country) {
      if (cc !== String(req.user.country).toUpperCase()) {
        return res.status(403).json({ error: 'Your country is locked and cannot be changed.' });
      }
    } else {
      if (!COUNTRIES.some(([c]) => c === cc)) return res.status(400).json({ error: 'Choose a valid country' });
      updates.push('country = ?');
      params.push(cc);
    }
  }
  if (typeof bio === 'string') {
    if (isNewUser(req.user) && hasLink(bio)) return res.status(403).json({ error: LINK_WAIT(), code: 'NEW_USER' });
    updates.push('bio = ?');
    params.push(bio.slice(0, 280));
  }
  if (avatar && typeof avatar === 'object') {
    const clean = sanitizeAvatar(avatar, unlocks.canUseCustomAvatar);
    if (clean.error) return res.status(clean.status || 400).json({ error: clean.error });
    updates.push('avatar = ?');
    params.push(JSON.stringify(clean.value));
  }
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });

  params.push(req.user.id);
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: serialize(fresh) });
});

// Upload profile photo from Gallery or Camera (base64 JPEG / PNG / WebP, max 1.5MB).
usersRouter.post('/me/avatar-upload', authRequired, writeLimiter, (req, res) => {
  const raw = String(req.body?.image || '').trim();
  const match = raw.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Please select a valid JPEG, PNG, or WebP photo.' });
  }
  const b64 = match[2].replace(/\s+/g, '');
  let buf;
  try {
    buf = Buffer.from(b64, 'base64');
  } catch {
    return res.status(400).json({ error: 'Invalid image data' });
  }
  if (!buf.length || buf.length > 1.5 * 1024 * 1024) {
    return res.status(400).json({ error: 'Photo must be under 1.5 MB' });
  }

  // Verify actual image magic bytes (prevent disguised non-image uploads).
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp = buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  if (!isJpeg && !isPng && !isWebp) {
    return res.status(400).json({ error: 'Unsupported or corrupted image file' });
  }

  const ext = isPng ? 'png' : isWebp ? 'webp' : 'jpg';
  const fileName = `u_${req.user.id}_${Date.now()}.${ext}`;
  const destPath = join(AVATAR_DIR, fileName);

  // Clean up any previous uploaded photo for this user.
  try {
    const prev = JSON.parse(req.user.avatar || '{}');
    if (prev?.type === 'image' && typeof prev.value === 'string' && prev.value.startsWith('/uploads/avatars/')) {
      const oldName = prev.value.split('/').pop();
      if (oldName && oldName.startsWith(`u_${req.user.id}_`)) {
        fs.unlinkSync(join(AVATAR_DIR, oldName));
      }
    }
  } catch {}

  fs.writeFileSync(destPath, buf);
  const avatarObj = { type: 'image', value: `/uploads/avatars/${fileName}` };
  db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(JSON.stringify(avatarObj), req.user.id);
  // Posts keep a copy of the avatar, and the old file is gone.
  db.prepare('UPDATE buzz_feed SET actor_avatar = ? WHERE actor_id = ?').run(JSON.stringify(avatarObj), req.user.id);
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ ok: true, avatar: avatarObj, user: serialize(fresh) });
});

// Change own password (requires the current password).
usersRouter.patch('/me/password', authRequired, writeLimiter, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!verifyPassword(currentPassword || '', req.user.password_hash)) {
    return res.status(403).json({ error: 'Current password is incorrect' });
  }
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ error: 'New password must be different' });
  }
  db.prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?').run(
    hashPassword(newPassword),
    Math.floor(Date.now() / 1000),
    req.user.id
  );
  res.json({ ok: true });
});

// Update presence status + status message (supports PATCH and POST).
const STATUSES = ['online', 'away', 'dnd', 'offline'];
function handleStatusUpdate(req, res) {
  let { status, statusMessage } = req.body || {};
  if (status === 'busy') status = 'dnd';
  const updates = [];
  const params = [];
  if (status && STATUSES.includes(status)) { updates.push('status = ?'); params.push(status); }
  if (typeof statusMessage === 'string') {
    updates.push('status_message = ?');
    params.push(statusMessage.slice(0, 100));
  }
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
  params.push(req.user.id);
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);

  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  // Let friends know about the change in real time.
  for (const fid of friendIdsOf(req.user.id)) {
    io?.to(`user:${fid}`).emit('friend:status', {
      userId: req.user.id,
      status: fresh.status,
      statusMessage: fresh.status_message,
    });
  }
  res.json({ user: serialize(fresh) });
}
usersRouter.patch('/me/status', authRequired, handleStatusUpdate);
usersRouter.post('/me/status', authRequired, handleStatusUpdate);

// Save the caller's coarse location (for the Nearby feature).
usersRouter.post('/me/location', authRequired, (req, res) => {
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'Invalid coordinates' });
  }
  db.prepare('UPDATE users SET lat = ?, lng = ?, location_name = ? WHERE id = ?')
    .run(lat, lng, String(req.body.name || '').slice(0, 80), req.user.id);
  res.json({ ok: true });
});

// Great-circle distance in km.
function haversineKm(aLat, aLng, bLat, bLng) {
  const R = 6371, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat), dLng = toRad(bLng - aLng);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Find a random nearby user — or a random online user if location is unavailable
// or nobody is close. Excludes self, bots and banned users.
usersRouter.get('/discover/nearby', authRequired, (req, res) => {
  const me = db.prepare('SELECT lat, lng FROM users WHERE id = ?').get(req.user.id);

  if (me?.lat != null && me?.lng != null) {
    const others = db
      .prepare('SELECT * FROM users WHERE id != ? AND is_bot = 0 AND is_banned = 0 AND lat IS NOT NULL AND lng IS NOT NULL')
      .all(req.user.id)
      .map((u) => ({ u, km: haversineKm(me.lat, me.lng, u.lat, u.lng) }))
      .sort((a, b) => a.km - b.km);
    if (others.length) {
      // Pick randomly among the 10 closest so it feels fresh each tap.
      const pool = others.slice(0, 10);
      const hit = pool[Math.floor(Math.random() * pool.length)];
      return res.json({
        user: { ...publicUser(hit.u), online: isOnline(hit.u.id) },
        distanceKm: Math.round(hit.km * 10) / 10,
        source: 'nearby',
      });
    }
  }

  // Fallback: a random online user (then any random user).
  const onlineIds = onlineIdsExcluding(req.user.id);
  let pickId = onlineIds.length ? onlineIds[Math.floor(Math.random() * onlineIds.length)] : null;
  if (!pickId) {
    const row = db
      .prepare('SELECT id FROM users WHERE id != ? AND is_bot = 0 AND is_banned = 0 ORDER BY RANDOM() LIMIT 1')
      .get(req.user.id);
    pickId = row?.id;
  }
  if (!pickId) return res.json({ user: null });
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(pickId);
  res.json({ user: { ...publicUser(u), online: isOnline(u.id) }, source: 'random' });
});

function onlineIdsExcluding(selfId) {
  return onlineUserIds().filter((id) => id !== selfId);
}

// Leaderboard — top users by level then xp.
// Behaviour-based recommendations: rooms, games and people to discover.
usersRouter.get('/me/recommendations', authRequired, (req, res) => {
  const uid = req.user.id;

  // Rooms: collaborative ("people in your rooms also joined…") then popular.
  const collab = db
    .prepare(
      `SELECT r.id, r.name, r.icon, r.description, r.capacity, r.is_private,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id) AS member_count,
              COUNT(*) AS score
       FROM room_members mine
       JOIN room_members peers ON peers.room_id = mine.room_id AND peers.user_id != ?
       JOIN room_members theirs ON theirs.user_id = peers.user_id AND theirs.room_id != mine.room_id
       JOIN rooms r ON r.id = theirs.room_id
       WHERE mine.user_id = ? AND r.is_private = 0 AND r.slug NOT LIKE 'dm-%'
         AND r.id NOT IN (SELECT room_id FROM room_members WHERE user_id = ?)
       GROUP BY r.id ORDER BY score DESC, member_count DESC LIMIT 5`
    )
    .all(uid, uid, uid);
  let rooms = collab;
  if (rooms.length < 5) {
    const have = new Set(rooms.map((r) => r.id));
    const popular = db
      .prepare(
        `SELECT r.id, r.name, r.icon, r.description, r.capacity, r.is_private,
                (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id) AS member_count
         FROM rooms r WHERE r.is_private = 0 AND r.slug NOT LIKE 'dm-%'
           AND r.id NOT IN (SELECT room_id FROM room_members WHERE user_id = ?)
         ORDER BY member_count DESC LIMIT 8`
      )
      .all(uid);
    for (const r of popular) { if (rooms.length >= 5) break; if (!have.has(r.id)) rooms.push(r); }
  }

  // People: most-shared-rooms users who aren't already friends.
  const friends = new Set(friendIdsOf(uid));
  const people = db
    .prepare(
      `SELECT u.*, COUNT(*) AS shared FROM room_members mine
       JOIN room_members peers ON peers.room_id = mine.room_id AND peers.user_id != ?
       JOIN users u ON u.id = peers.user_id
       WHERE mine.user_id = ? AND u.is_bot = 0 AND u.is_banned = 0
       GROUP BY u.id ORDER BY shared DESC LIMIT 12`
    )
    .all(uid, uid)
    .filter((u) => !friends.has(u.id))
    .slice(0, 5)
    .map((u) => ({ ...publicUser(u), online: isOnline(u.id), shared: u.shared }));

  // Games: the 4 active mivoo chatroom games.
  const games = [
    { icon: '🃏', name: 'LowCard', tip: 'Draw a card each round; lowest card is eliminated!' },
    { icon: '🎲', name: 'Dice', tip: '2d6 roll-off — highest roll wins the pot!' },
    { icon: '👑', name: 'Teen Patti', tip: 'Classic 3-card poker with visual hand & buttons!' },
    { icon: '⚔️', name: 'Royale Battle', tip: 'Red vs Blue 3-card showdown + Jutt/Color/Run/Double Run/Tirel!' },
  ];

  res.json({ rooms, people, games });
});

// Profile Visitors / Footprints list.
usersRouter.get('/me/visitors', authRequired, (req, res) => {
  const rows = db
    .prepare(
      `SELECT v.viewed_at, u.*
       FROM profile_views v JOIN users u ON u.id = v.viewer_id
       WHERE v.profile_user_id = ? AND u.is_bot = 0
       ORDER BY v.id DESC LIMIT 40`
    )
    .all(req.user.id);
  res.json({
    footprints: req.user.footprints || 0,
    visitors: rows.map((r) => ({ ...publicUser(r), online: isOnline(r.id), viewedAt: r.viewed_at })),
  });
});

function boardUser(u) {
  const pub = publicUser(u);
  delete pub.mikCredit;
  return pub;
}

// Gift leaderboards — top senders and top receivers by gift count (no credit amounts shown).
usersRouter.get('/board/gifts', authRequired, (req, res) => {
  const senders = db
    .prepare(
      `SELECT u.*, COUNT(*) AS cnt
       FROM gifts g JOIN users u ON u.id = g.sender_id
       WHERE u.is_bot = 0 AND u.is_banned = 0
       GROUP BY g.sender_id ORDER BY cnt DESC, u.xp DESC LIMIT 25`
    )
    .all();
  const receivers = db
    .prepare(
      `SELECT u.*, COUNT(*) AS cnt
       FROM gifts g JOIN users u ON u.id = g.recipient_id
       WHERE u.is_bot = 0 AND u.is_banned = 0
       GROUP BY g.recipient_id ORDER BY cnt DESC, u.xp DESC LIMIT 25`
    )
    .all();
  const map = (rows) => rows.map((u, i) => ({ rank: i + 1, ...boardUser(u), cnt: u.cnt, online: isOnline(u.id) }));
  res.json({ senders: map(senders), receivers: map(receivers) });
});

// Game winners — ranked by wins & win rate across ALL chatroom games (no credit amounts shown).
usersRouter.get('/board/games', authRequired, (req, res) => {
  const rows = db
    .prepare(
      `SELECT u.*,
              COALESCE(lc.wins,0) + COALESCE(dc.wins,0) + COALESCE(gs.wins,0)   AS gwins,
              COALESCE(lc.games,0)+ COALESCE(dc.games,0)+ COALESCE(gs.games,0)  AS ggames
       FROM users u
       LEFT JOIN lowcard_stats lc ON lc.user_id = u.id
       LEFT JOIN dice_stats dc ON dc.user_id = u.id
       LEFT JOIN (
         SELECT user_id, SUM(wins) AS wins, SUM(games) AS games
         FROM game_stats GROUP BY user_id
       ) gs ON gs.user_id = u.id
       WHERE u.is_bot = 0 AND u.is_banned = 0
         AND (COALESCE(lc.games,0) + COALESCE(dc.games,0) + COALESCE(gs.games,0)) > 0
       ORDER BY gwins DESC, ggames DESC LIMIT 50`
    )
    .all();
  res.json({
    leaders: rows.map((u, i) => ({
      rank: i + 1,
      ...boardUser(u),
      online: isOnline(u.id),
      wins: u.gwins,
      games: u.ggames,
      winRate: u.ggames > 0 ? Math.round((u.gwins / u.ggames) * 100) : 0,
    })),
  });
});

// Most Active Chatters — ranked by messages sent & daily login streak.
usersRouter.get('/board/active', authRequired, (req, res) => {
  const rows = db
    .prepare(
      `SELECT u.*, COUNT(m.id) AS msg_count
       FROM users u
       LEFT JOIN messages m ON m.user_id = u.id AND m.is_deleted = 0
       WHERE u.is_banned = 0 AND u.is_bot = 0
       GROUP BY u.id
       ORDER BY msg_count DESC, u.login_streak DESC, u.xp DESC
       LIMIT 50`
    )
    .all();
  res.json({
    leaders: rows.map((u, i) => ({
      rank: i + 1,
      ...boardUser(u),
      messages: u.msg_count || 0,
      streak: u.login_streak || 0,
      online: isOnline(u.id),
    })),
  });
});

// Top Levels & XP — ranked by Level, XP, and Streak (never exposes mivooCredit).
usersRouter.get('/board/leaderboard', authRequired, (req, res) => {
  const rows = db
    .prepare(
      `SELECT u.*,
              (SELECT COUNT(*) FROM messages m WHERE m.user_id = u.id AND m.is_deleted = 0) AS msg_count
       FROM users u
       WHERE u.is_banned = 0 AND u.is_bot = 0
       ORDER BY u.level DESC, u.xp DESC, u.login_streak DESC
       LIMIT 50`
    )
    .all();
  res.json({
    maxLevel: MAX_LEVEL,
    leaders: rows.map((u, i) => ({
      rank: i + 1,
      ...boardUser(u),
      messages: u.msg_count || 0,
      streak: u.login_streak || 0,
      online: isOnline(u.id),
    })),
  });
});
