// Community & App Shell endpoints powering the full mig33 experience:
// - Room Discovery (For You / Games / Official / Countries / Popular / Mine + Starred)
// - Peoples Directory (Staff / Admins / Moderators)
// - Leaderboards (Daily / Weekly / Monthly + Top Chatrooms, Gifts, Games)
// - Contests & Official Announcements
// - Notification, Privacy, Security Settings, Blocked Users, Verify & Merchant Requests
import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { authRequired } from '../middleware.js';
import { isAdmin, isStaff, entersSilently } from '../perms.js';
import { publicUser } from '../auth.js';
import { io, isOnline, onlineUserIds, roomCount, roomParticipants } from '../realtime.js';
import { roomBotCount, totalActiveBotsCount } from '../chatbots.js';
import { getActiveGamesSummary } from '../games.js';
import { friendIdsOf } from './friends.routes.js';
import { tournament } from '../tournament.js';

export const communityRouter = Router();

const DEFAULT_NOTIF_PREFS = {
  push_enabled: true,
  gifts_received: true,
  new_followers: true,
  friend_requests: true,
  friend_requests_accepted: true,
  profile_visits: true,
  post_comments: true,
  post_reposts: true,
  mentions: true,
  reel_repost: true,
  comment_like: true,
  story_mention: true,
  story_repost: true,
  achievements: true,
  mission_reminder: true,
  live_started: true,
};

const DEFAULT_PRIVACY_PREFS = {
  messages_from_non_friends: true,
  tagging_from_coin_transfers: true,
  mentions_in_posts: true,
  show_joined_chatrooms: true,
  find_by_phone: false, // off until the person turns it on
};

const DEFAULT_SECURITY_PREFS = {
  two_factor_enabled: false,
  security_question: '',
  security_answer_set: false,
  delete_requested_at: null,
};

function safeJson(raw, fallback) {
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' ? { ...fallback, ...parsed } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}

function getPrefs(userId) {
  const row = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(userId);
  return {
    notifications: safeJson(row?.notif_json, DEFAULT_NOTIF_PREFS),
    privacy: safeJson(row?.privacy_json, DEFAULT_PRIVACY_PREFS),
    security: safeJson(row?.security_json, DEFAULT_SECURITY_PREFS),
  };
}

// Country/flag metadata lookup for matching country rooms cleanly
const COUNTRY_HINTS = [
  ['nepal', 'NP', '🇳🇵'],
  ['india', 'IN', '🇮🇳'],
  ['indonesia', 'ID', '🇮🇩'],
  ['maldives', 'MV', '🇲🇻'],
  ['bangladesh', 'BD', '🇧🇩'],
  ['mozambique', 'MZ', '🇲🇿'],
  ['philippines', 'PH', '🇵🇭'],
  ['malaysia', 'MY', '🇲🇾'],
  ['pakistan', 'PK', '🇵🇰'],
  ['usa', 'US', '🇺🇸'],
  ['uk', 'GB', '🇬🇧'],
  ['singapore', 'SG', '🇸🇬'],
];

function detectCountry(room) {
  const hay = `${room.name || ''} ${room.slug || ''} ${room.category || ''}`.toLowerCase();
  for (const [kw, code, flag] of COUNTRY_HINTS) {
    if (hay.includes(kw)) return { code, flag };
  }
  return null;
}

function detectGameTag(room, activeGame) {
  if (activeGame?.game) {
    const g = String(activeGame.game).toLowerCase();
    if (g.includes('baccarat')) return { code: 'baccarat', label: 'Baccarat', icon: '🎴' };
    if (g.includes('royale') || g.includes('arena')) return { code: 'royale', label: 'Game Arena', icon: '⚔️' };
    if (g.includes('lowcard') || g.includes('big game')) return { code: 'lowcard', label: 'LowCard', icon: '🃏' };
    if (g.includes('cricket')) return { code: 'cricket', label: 'Cricket', icon: '🏏' };
    if (g.includes('teen')) return { code: 'teenpatti', label: 'Teen Patti', icon: '👑' };
    if (g.includes('dice')) return { code: 'dice', label: 'Dice', icon: '🎲' };
  }
  const hay = `${room.name || ''} ${room.slug || ''} ${room.category || ''} ${room.description || ''}`.toLowerCase();
  if (hay.includes('baccarat')) return { code: 'baccarat', label: 'Baccarat', icon: '🎴' };
  if (hay.includes('royale') || hay.includes('game arena')) return { code: 'royale', label: 'Game Arena', icon: '⚔️' };
  if (hay.includes('lowcard') || hay.includes('big game')) return { code: 'lowcard', label: 'LowCard', icon: '🃏' };
  if (hay.includes('cricket')) return { code: 'cricket', label: 'Cricket', icon: '🏏' };
  if (hay.includes('teen patti') || hay.includes('teenpatti')) return { code: 'teenpatti', label: 'Teen Patti', icon: '👑' };
  if (hay.includes('dice')) return { code: 'dice', label: 'Dice', icon: '🎲' };
  return null;
}

// --- 1. Room Discovery (For you / Games / Official / Countries / Popular / Mine) ---
communityRouter.get('/rooms/discover', authRequired, (req, res) => {
  const me = req.user;
  const adminCanSeeAll = isAdmin(me);

  const rows = db
    .prepare(
      `SELECT r.*,
              u.username AS owner_username,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id) AS member_count,
              EXISTS(SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = ?) AS joined
       FROM rooms r
       LEFT JOIN users u ON u.id = r.owner_id
       WHERE r.slug NOT LIKE 'dm-%'
         AND (? = 1 OR r.is_private = 0 OR EXISTS(SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = ?))
       ORDER BY r.is_system DESC, member_count DESC`
    )
    .all(me.id, adminCanSeeAll ? 1 : 0, me.id);

  const starredRows = db.prepare('SELECT room_id FROM starred_rooms WHERE user_id = ?').all(me.id);
  const starredSet = new Set(starredRows.map((x) => Number(x.room_id)));

  const activeGames = getActiveGamesSummary();
  const activeGameByRoom = new Map(activeGames.map((g) => [Number(g.roomId), g]));

  const friendIds = new Set(friendIdsOf(me.id));
  const friendsHere = [];

  const rooms = rows.map((r) => {
    const isPriv = !!r.is_private;
    const realIds = roomParticipants(r.id);
    const liveHumans = realIds.length;
    const liveBots = isPriv ? 0 : roomBotCount(r.id);
    const live = liveHumans + liveBots;
    const activeGame = activeGameByRoom.get(Number(r.id)) || null;
    const gameTag = detectGameTag(r, activeGame);
    const isOfficial = !!r.is_system;

    // Check if any online friend is inside this room
    for (const fid of realIds) {
      if (friendIds.has(fid)) {
        const fu = db.prepare('SELECT id, username, display_name, avatar, active_frame, role FROM users WHERE id = ?').get(fid);
        if (fu) {
          friendsHere.push({
            roomId: r.id,
            roomName: r.name,
            roomIcon: r.icon || '💬',
            friend: publicUser(fu),
          });
        }
      }
    }

    return {
      ...r,
      live,
      liveHumans,
      ownerName: r.owner_username || 'mig33',
      isStarred: starredSet.has(Number(r.id)),
      isOfficial,
      countryCode: r.country_code || '',
      countryFlag: r.country_code ? r.icon : '',
      gameTag,
      activeGame: activeGame
        ? {
            game: activeGame.game,
            state: activeGame.state || 'live',
            players: activeGame.players || 0,
            bet: activeGame.bet || 0,
          }
        : null,
    };
  });

  const liveGames = rooms
    .filter((r) => r.activeGame || r.gameTag)
    .sort((a, b) => (b.activeGame ? 1 : 0) - (a.activeGame ? 1 : 0) || b.live - a.live);

  const totalOnline = onlineUserIds().length + totalActiveBotsCount();
  const activeRoomsCount = rooms.filter((r) => r.live > 0).length;

  res.json({
    totalOnline,
    activeRoomsCount,
    myCountry: me.country || 'Nepal',
    friendsHere: friendsHere.slice(0, 40),
    liveGames,
    starredIds: [...starredSet],
    rooms,
  });
});

communityRouter.post('/rooms/:id/star', authRequired, (req, res) => {
  const roomId = Number(req.params.id);
  if (!roomId) return res.status(400).json({ error: 'Invalid room' });
  const existing = db.prepare('SELECT 1 FROM starred_rooms WHERE user_id = ? AND room_id = ?').get(req.user.id, roomId);
  if (existing) {
    db.prepare('DELETE FROM starred_rooms WHERE user_id = ? AND room_id = ?').run(req.user.id, roomId);
    return res.json({ ok: true, starred: false });
  }
  db.prepare('INSERT OR IGNORE INTO starred_rooms (user_id, room_id) VALUES (?, ?)').run(req.user.id, roomId);
  res.json({ ok: true, starred: true });
});

// --- 2. Extended Friends (with current live room name for each friend) ---
communityRouter.get('/friends-presence', authRequired, (req, res) => {
  const fids = friendIdsOf(req.user.id);
  const rooms = db.prepare("SELECT id, name FROM rooms WHERE is_private = 0 AND slug NOT LIKE 'dm-%'").all();
  const roomMap = {};
  for (const r of rooms) {
    const pids = roomParticipants(r.id);
    for (const pid of pids) {
      if (fids.includes(pid) && !roomMap[pid]) {
        roomMap[pid] = { roomId: r.id, roomName: r.name };
      }
    }
  }
  res.json({ roomMap });
});

// --- 3. Peoples Directory (Staff / Super Admins / Admins / Moderators) ---
communityRouter.get('/peoples', authRequired, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT * FROM users
       WHERE is_bot = 0 AND is_banned = 0
         AND role IN ('super_admin', 'platform_admin', 'admin', 'staff', 'moderator')
       ORDER BY
         CASE role
           WHEN 'super_admin' THEN 1
           WHEN 'staff' THEN 2
           WHEN 'platform_admin' THEN 3
           WHEN 'admin' THEN 4
           WHEN 'moderator' THEN 5
           ELSE 9
         END, level DESC, username ASC`
    )
    .all();

  const mapUser = (u) => ({
    ...publicUser(u),
    online: isOnline(u.id),
    statusMessage: u.status_message || u.bio || '',
    verified: ['super_admin', 'platform_admin', 'admin'].includes(u.role),
  });

  // Last 7 days: a message = 1 point, a Buzz post or comment = 3, a gift sent = 5.
  const active = db.prepare(
    `SELECT u.*, SUM(a.pts) AS score FROM (
       SELECT user_id AS uid, 1 AS pts FROM messages WHERE created_at >= datetime('now','-7 days') AND is_deleted = 0
       UNION ALL SELECT actor_id, 3 FROM buzz_feed WHERE kind = 'post' AND created_at >= datetime('now','-7 days')
       UNION ALL SELECT user_id, 3 FROM buzz_comments WHERE created_at >= datetime('now','-7 days')
       UNION ALL SELECT sender_id, 5 FROM gifts WHERE created_at >= datetime('now','-7 days')
     ) a JOIN users u ON u.id = a.uid
     WHERE u.is_bot = 0 AND u.is_banned = 0 GROUP BY u.id ORDER BY score DESC LIMIT 20`
  ).all();
  const newest = db.prepare('SELECT * FROM users WHERE is_bot = 0 AND is_banned = 0 ORDER BY id DESC LIMIT 12').all();
  const onlineIds = onlineUserIds().slice(0, 60);
  const online = onlineIds.length
    ? db.prepare(`SELECT * FROM users WHERE is_bot = 0 AND is_banned = 0 AND id IN (${onlineIds.map(() => '?').join(',')}) ORDER BY level DESC`).all(...onlineIds)
    : [];

  res.json({
    mostActive: active.map((u) => ({ ...mapUser(u), score: u.score })),
    onlineNow: online.map(mapUser),
    newMembers: newest.map(mapUser),
    staff: rows.filter((u) => ['super_admin', 'staff'].includes(u.role)).map(mapUser),
    admins: rows.filter((u) => ['admin', 'platform_admin'].includes(u.role)).map(mapUser),
    moderators: rows.filter((u) => u.role === 'moderator').map(mapUser),
  });
});

// --- 4. Contests & Announcements ---
communityRouter.get('/contests', authRequired, (_req, res) => {
  const rows = db.prepare('SELECT * FROM contests ORDER BY CASE status WHEN \'live\' THEN 1 WHEN \'upcoming\' THEN 2 ELSE 3 END, id DESC').all();
  const now = Date.now();
  const items = rows.map((c) => {
    let prizes = [];
    try { prizes = JSON.parse(c.prizes_json || '[]'); } catch {}
    const endsMs = c.ends_at ? new Date(c.ends_at.replace(' ', 'T') + 'Z').getTime() : now;
    const status = c.status === 'live' && endsMs < now ? 'ended' : c.status;
    return {
      id: c.id,
      title: c.title,
      subtitle: c.subtitle || '',
      category: c.category || 'Game Playing',
      roomId: c.room_id,
      roomName: c.room_name || 'Lobby',
      prizePool: c.prize_pool || 0,
      prizes,
      qualifyingRule: c.qualifying_rule || '',
      bannerStyle: c.banner_style || 'cyan',
      status,
      startsAt: c.starts_at,
      endsAt: c.ends_at,
    };
  });
  res.json({
    liveCount: items.filter((i) => i.status === 'live').length,
    upcomingCount: items.filter((i) => i.status === 'upcoming').length,
    endedCount: items.filter((i) => i.status === 'ended').length,
    contests: items,
  });
});

communityRouter.get('/announcements', authRequired, (_req, res) => {
  const rows = db.prepare('SELECT * FROM announcements ORDER BY id DESC LIMIT 40').all();
  res.json({ announcements: rows });
});

// --- 5. Unified Leaderboards (Daily / Weekly / Monthly + Categories) ---
communityRouter.get('/tournament', authRequired, (req, res) => res.json(tournament(req.user.id)));

communityRouter.get('/leaderboards', authRequired, (req, res) => {
  const period = ['daily', 'weekly', 'monthly'].includes(req.query.period) ? req.query.period : 'daily';
  const since =
    period === 'daily'
      ? "datetime('now', '-1 day')"
      : period === 'weekly'
        ? "datetime('now', '-7 days')"
        : "datetime('now', '-30 days')";

  const sanitize = (u) => {
    const pub = publicUser(u);
    delete pub.mikCredit;
    return { ...pub, online: isOnline(u.id) };
  };

  // Top Gift Senders (fallback to all-time if period is empty so podium always looks rich)
  let giftSenders = db
    .prepare(
      `SELECT u.*, COUNT(*) AS score, COALESCE(SUM(g.price),0) AS worth
       FROM gifts g JOIN users u ON u.id = g.sender_id
       WHERE u.is_bot = 0 AND u.is_banned = 0 AND g.created_at >= ${since}
       GROUP BY g.sender_id ORDER BY score DESC, worth DESC LIMIT 30`
    )
    .all();
  if (!giftSenders.length) {
    giftSenders = db
      .prepare(
        `SELECT u.*, COUNT(*) AS score, COALESCE(SUM(g.price),0) AS worth
         FROM gifts g JOIN users u ON u.id = g.sender_id
         WHERE u.is_bot = 0 AND u.is_banned = 0
         GROUP BY g.sender_id ORDER BY score DESC, worth DESC LIMIT 30`
      )
      .all();
  }

  let giftReceivers = db
    .prepare(
      `SELECT u.*, COUNT(*) AS score, COALESCE(SUM(g.price),0) AS worth
       FROM gifts g JOIN users u ON u.id = g.recipient_id
       WHERE u.is_bot = 0 AND u.is_banned = 0 AND g.created_at >= ${since}
       GROUP BY g.recipient_id ORDER BY score DESC, worth DESC LIMIT 30`
    )
    .all();
  if (!giftReceivers.length) {
    giftReceivers = db
      .prepare(
        `SELECT u.*, COUNT(*) AS score, COALESCE(SUM(g.price),0) AS worth
         FROM gifts g JOIN users u ON u.id = g.recipient_id
         WHERE u.is_bot = 0 AND u.is_banned = 0
         GROUP BY g.recipient_id ORDER BY score DESC, worth DESC LIMIT 30`
      )
      .all();
  }

  // Top Chatrooms by activity (messages + live bots + member count weighted)
  const topRooms = db
    .prepare(
      `SELECT r.id, r.name, r.icon, r.slug, r.capacity, u.username AS owner_name,
              (SELECT COUNT(*) FROM messages m WHERE m.room_id = r.id AND m.is_deleted = 0 AND m.created_at >= ${since}) AS recent_msgs,
              (SELECT COUNT(*) FROM messages m WHERE m.room_id = r.id AND m.is_deleted = 0) AS total_msgs,
              (SELECT COUNT(*) FROM room_members rm WHERE rm.room_id = r.id) AS members
       FROM rooms r LEFT JOIN users u ON u.id = r.owner_id
       WHERE r.is_private = 0 AND r.slug NOT LIKE 'dm-%'
       ORDER BY recent_msgs DESC, total_msgs DESC, members DESC LIMIT 30`
    )
    .all()
    .map((r, i) => {
      const live = roomCount(r.id) + roomBotCount(r.id);
      const score = (r.recent_msgs || 0) * 100 + (r.total_msgs || 0) * 10 + live * 25 + (r.members || 0) * 15;
      return {
        rank: i + 1,
        id: r.id,
        name: r.name,
        icon: r.icon || '💬',
        ownerName: r.owner_name || 'mig33',
        live,
        capacity: r.capacity,
        score,
        scoreLabel: `${score.toLocaleString()} pts`,
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((r, i) => ({ ...r, rank: i + 1 }));

  // Top Game Players & Winners
  const gameRows = db
    .prepare(
      `SELECT u.*,
              COALESCE(lc.wins,0) + COALESCE(dc.wins,0) + COALESCE(gs.wins,0) AS gwins,
              COALESCE(lc.games,0) + COALESCE(dc.games,0) + COALESCE(gs.games,0) AS ggames
       FROM users u
       LEFT JOIN lowcard_stats lc ON lc.user_id = u.id
       LEFT JOIN dice_stats dc ON dc.user_id = u.id
       LEFT JOIN (SELECT user_id, SUM(wins) AS wins, SUM(games) AS games FROM game_stats GROUP BY user_id) gs ON gs.user_id = u.id
       WHERE u.is_bot = 0 AND u.is_banned = 0
         AND (COALESCE(lc.games,0) + COALESCE(dc.games,0) + COALESCE(gs.games,0)) > 0
       ORDER BY ggames DESC, gwins DESC LIMIT 30`
    )
    .all();

  const topGamePlayers = gameRows.map((u, i) => ({
    rank: i + 1,
    ...sanitize(u),
    score: u.ggames,
    scoreLabel: `${u.ggames.toLocaleString()} played`,
  }));

  const topGameWinners = [...gameRows]
    .sort((a, b) => b.gwins - a.gwins || b.ggames - a.ggames)
    .map((u, i) => ({
      rank: i + 1,
      ...sanitize(u),
      score: u.gwins,
      scoreLabel: `${u.gwins.toLocaleString()} wins`,
    }));

  // Per-game boards
  const gameBoard = (gameKey) => {
    if (gameKey === 'lowcard') {
      return db
        .prepare(`SELECT u.*, s.games AS score, s.wins FROM lowcard_stats s JOIN users u ON u.id = s.user_id WHERE u.is_bot = 0 AND u.is_banned = 0 AND s.games > 0 ORDER BY s.games DESC LIMIT 25`)
        .all()
        .map((u, i) => ({ rank: i + 1, ...sanitize(u), score: u.score, scoreLabel: `${u.score} played` }));
    }
    if (gameKey === 'dice') {
      return db
        .prepare(`SELECT u.*, s.games AS score, s.wins FROM dice_stats s JOIN users u ON u.id = s.user_id WHERE u.is_bot = 0 AND u.is_banned = 0 AND s.games > 0 ORDER BY s.games DESC LIMIT 25`)
        .all()
        .map((u, i) => ({ rank: i + 1, ...sanitize(u), score: u.score, scoreLabel: `${u.score} played` }));
    }
    return db
      .prepare(`SELECT u.*, s.games AS score, s.wins FROM game_stats s JOIN users u ON u.id = s.user_id WHERE s.game = ? AND u.is_bot = 0 AND u.is_banned = 0 AND s.games > 0 ORDER BY s.games DESC LIMIT 25`)
      .all(gameKey)
      .map((u, i) => ({ rank: i + 1, ...sanitize(u), score: u.score, scoreLabel: `${u.score} played` }));
  };

  // Top Levels
  const topLevels = db
    .prepare('SELECT * FROM users WHERE is_bot = 0 AND is_banned = 0 ORDER BY level DESC, xp DESC LIMIT 30')
    .all()
    .map((u, i) => ({ rank: i + 1, ...sanitize(u), score: u.xp || 0, scoreLabel: `Lv ${u.level} · ${(u.xp || 0).toLocaleString()} XP` }));

  res.json({
    period,
    boards: {
      top_chatrooms: { id: 'top_chatrooms', group: 'gifts_rooms', title: 'Top Chatrooms', unit: 'pts', isRoom: true, items: topRooms },
      top_gift_senders: {
        id: 'top_gift_senders',
        group: 'gifts_rooms',
        title: 'Top Gift Senders',
        unit: 'sent',
        items: giftSenders.map((u, i) => ({ rank: i + 1, ...sanitize(u), score: u.score, scoreLabel: `${u.score.toLocaleString()} sent` })),
      },
      top_gift_receivers: {
        id: 'top_gift_receivers',
        group: 'gifts_rooms',
        title: 'Top Gift Receivers',
        unit: 'received',
        items: giftReceivers.map((u, i) => ({ rank: i + 1, ...sanitize(u), score: u.score, scoreLabel: `${u.score.toLocaleString()} received` })),
      },
      top_game_players: { id: 'top_game_players', group: 'games', title: 'Top Game Players', unit: 'played', items: topGamePlayers },
      top_game_winners: { id: 'top_game_winners', group: 'games', title: 'Top Game Winners', unit: 'wins', items: topGameWinners },
      top_royale: { id: 'top_royale', group: 'games', title: 'Top Royale Battle Players', unit: 'played', items: gameBoard('royale') },
      top_lowcard: { id: 'top_lowcard', group: 'games', title: 'Top LowCard Players', unit: 'played', items: gameBoard('lowcard') },
      top_dice: { id: 'top_dice', group: 'games', title: 'Top Dice Players', unit: 'played', items: gameBoard('dice') },
      top_teenpatti: { id: 'top_teenpatti', group: 'games', title: 'Top Teen Patti Players', unit: 'played', items: gameBoard('teenpatti') },
      top_levels: { id: 'top_levels', group: 'funzone', title: 'Top Levels & XP', unit: 'XP', items: topLevels },
    },
  });
});

// --- 6. User Preferences (Notification, Privacy & Security Settings) ---
communityRouter.get('/settings', authRequired, (req, res) => {
  const prefs = getPrefs(req.user.id);
  const verifyReq = db.prepare('SELECT status, created_at FROM verify_requests WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(req.user.id);
  const merchantReq = db.prepare('SELECT status, business_name, created_at FROM merchant_requests WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(req.user.id);
  const blockedCount = db.prepare('SELECT COUNT(*) AS c FROM user_blocks WHERE user_id = ?').get(req.user.id)?.c || 0;
  res.json({
    ...prefs,
    silentEntry: { allowed: isStaff(req.user), enabled: entersSilently(req.user) },
    hasTransferPin: !!req.user.transfer_pin,
    blockedCount,
    verifyStatus: verifyReq?.status || null,
    merchantStatus: merchantReq?.status || null,
  });
});

communityRouter.patch('/settings', authRequired, (req, res) => {
  if (typeof req.body?.silentEntry === 'boolean') {
    if (!isStaff(req.user)) return res.status(403).json({ error: 'Silent entry is for staff, moderators and admins' });
    db.prepare('UPDATE users SET silent_entry = ? WHERE id = ?').run(req.body.silentEntry ? 1 : 0, req.user.id);
  }
  const cur = getPrefs(req.user.id);
  const nextNotif = req.body?.notifications ? { ...cur.notifications, ...req.body.notifications } : cur.notifications;
  const nextPriv = req.body?.privacy ? { ...cur.privacy, ...req.body.privacy } : cur.privacy;
  const nextSec = req.body?.security ? { ...cur.security, ...req.body.security } : cur.security;

  db.prepare(
    `INSERT INTO user_preferences (user_id, notif_json, privacy_json, security_json, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       notif_json = excluded.notif_json,
       privacy_json = excluded.privacy_json,
       security_json = excluded.security_json,
       updated_at = datetime('now')`
  ).run(req.user.id, JSON.stringify(nextNotif), JSON.stringify(nextPriv), JSON.stringify(nextSec));

  res.json({ ok: true, notifications: nextNotif, privacy: nextPriv, security: nextSec });
});

// --- 7. Blocked Users ---
communityRouter.get('/blocks', authRequired, (req, res) => {
  const rows = db
    .prepare(
      `SELECT u.*, b.created_at AS blocked_at
       FROM user_blocks b JOIN users u ON u.id = b.blocked_user_id
       WHERE b.user_id = ? ORDER BY b.created_at DESC`
    )
    .all(req.user.id);
  res.json({ blocked: rows.map((u) => ({ ...publicUser(u), blockedAt: u.blocked_at })) });
});

communityRouter.post('/blocks', authRequired, (req, res) => {
  const targetId = Number(req.body?.userId);
  if (!targetId || targetId === req.user.id) return res.status(400).json({ error: 'Invalid user' });
  db.prepare('INSERT OR IGNORE INTO user_blocks (user_id, blocked_user_id) VALUES (?, ?)').run(req.user.id, targetId);
  // A block also ends the friendship and drops any waiting request, either way round.
  db.prepare('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)')
    .run(req.user.id, targetId, targetId, req.user.id);
  db.prepare('DELETE FROM follows WHERE (follower_id = ? AND followee_id = ?) OR (follower_id = ? AND followee_id = ?)')
    .run(req.user.id, targetId, targetId, req.user.id);
  db.prepare('DELETE FROM user_mutes WHERE user_id = ? AND muted_user_id = ?').run(req.user.id, targetId);
  io?.to(`user:${targetId}`).emit('friend:update');
  io?.to(`user:${req.user.id}`).emit('friend:update');
  res.json({ ok: true });
});

communityRouter.delete('/blocks/:userId', authRequired, (req, res) => {
  db.prepare('DELETE FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?').run(req.user.id, Number(req.params.userId));
  res.json({ ok: true });
});

// --- 8. Verify Profile & Become a Merchant Requests ---
communityRouter.post('/verify-request', authRequired, (req, res) => {
  const reason = String(req.body?.reason || '').trim().slice(0, 300);
  if (!reason) return res.status(400).json({ error: 'Please tell us why you are applying for verification' });
  db.prepare("INSERT INTO verify_requests (user_id, reason, status) VALUES (?, ?, 'pending')").run(req.user.id, reason);
  res.json({ ok: true, status: 'pending' });
});

communityRouter.post('/merchant-request', authRequired, (_req, res) => {
  // Merchants (credit resale for NPR) were retired: migCredit is play-only and never converts to/from money.
  res.status(410).json({ error: 'Merchant program has been discontinued. migCredit cannot be bought or sold.' });
});

// --- 9. Live Terms of Use & Privacy Policy (Admin-editable) ---
communityRouter.get('/legal', (_req, res) => {
  res.json({
    terms: getSetting('legal_terms', ''),
    privacy: getSetting('legal_privacy', ''),
    updatedAt: getSetting('legal_updated_at', ''),
  });
});
