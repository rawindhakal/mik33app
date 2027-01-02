import { followEachOther } from '../social.js';
import fs from 'fs';
import crypto from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Router } from 'express';
import { config } from '../config.js';
import { db, getAllSettings, setSetting, getSetting } from '../db.js';
import { publicSmtpSettings, saveAuthSettings, smtpReady, sendMail, otpEmail } from '../mailer.js';
import { authRequired, superAdminOnly } from '../middleware.js';
import {
  requirePerm, can, outranks, rankOf, ROLES, isSuperAdmin, permissionsOf, permissionMatrix, savePermissionMatrix, PERMISSIONS, MANAGED_ROLES,
} from '../perms.js';
import { publicUser, hashPassword, ageFromDob, checkPassword } from '../auth.js';
import { awardXp, addCredit, xpForLevel, MAX_LEVEL } from '../leveling.js';
import { verifyLedger, treasuryBalance, emissionStatus, TOTAL_SUPPLY } from '../ledger.js';
import { io, isOnline, onlineUserIds, roomCount, disconnectSessions } from '../realtime.js';
import { ageBracket, computeAdSegments } from '../telemetry.js';
import { pushAlert } from '../alerts.js';
import { officialUser } from '../social.js';
import { listReports, resolveReport, deleteBuzzPost } from '../buzz.js';
import { botSay } from '../bot.js';
import {
  sanction, queue, history, resolveTarget, userRecord, blockedWords, saveBlockedWords,
} from '../safety.js';
import { adminLives, adminEndLive } from '../live.js';
import { panelGate, secondStep, disable as resetTotp } from '../totp.js';
import { deskRouter } from './desk.routes.js';
import { dropLapsedFrames } from './store.routes.js';
import { needsSecond, requestApproval, listApprovals, decide as decideApproval, approvalThreshold, bulkCredit } from '../approvals.js';
import { adminOps } from './admin-ops.routes.js';
import { postBuzz } from '../buzz.js';
import { getActiveGamesSummary, forceStopGame, getRoyaleControl, setRoyaleControl } from '../games.js';
import { getAllWinRates, setAllWinRates } from '../game-rates.js';
import { listAdminGifts, createAdminGift, updateAdminGift, deleteAdminGift, getGiftTierColors, setGiftTierColors } from '../gifts.js';
import {
  getBotStatsSummary, getBotConfig, updateBotConfig,
  spawnRandomBots, reloadBotCache, rebalanceBotsAcrossRooms,
  triggerBotWave, emitBotMessage, emitBotMessageWithTyping, broadcastAllRoomCounts,
  totalBotsCount, totalActiveBotsCount,
  enterBotsToRoom, removeBotsFromRoom, floodRoomText, stopRoomFlood,
  makeBotsPlayGame, makeBotsSendGifts, startConversationInRoom,
  getRoomRules, setRoomRule, setOnlineBots, setRoomBotCount,
} from '../chatbots.js';

import { saveRoleStyle } from '../role-styles.js';
import { ROLE_CATALOG, ATTRIBUTES, COUNTRY_ROLES, attributesOf, roleCondition, heldRoles } from '../roles.js';

const __adminDir = dirname(fileURLToPath(import.meta.url));
const GIFT_IMG_DIR = join(__adminDir, '..', '..', 'public', 'uploads', 'gifts');
fs.mkdirSync(GIFT_IMG_DIR, { recursive: true });

export const adminRouter = Router();

// Only Platform Admin and Super Admin may use anything under /api/admin.
// With two-step sign-in on, the code is asked for as well.
adminRouter.use(authRequired, panelGate, secondStep);

// Any write aimed at a specific account requires outranking it (Super Admin excepted).
adminRouter.param('id', (req, res, next, id) => {
  if (!req.path.startsWith('/users/') || req.method === 'GET') return next();
  authRequired(req, res, () => {
    const target = db.prepare('SELECT id, role, is_founder FROM users WHERE id = ?').get(id);
    if (target && Number(id) !== req.user.id && !outranks(req.user, target)) {
      return res.status(403).json({ error: 'You can only manage accounts ranked below yours' });
    }
    next();
  });
});

adminRouter.get('/me-permissions', authRequired, requirePerm('content.moderate'), (req, res) => {
  res.json({ role: req.user.role, permissions: permissionsOf(req.user) });
});

adminRouter.get('/role-permissions', authRequired, superAdminOnly, (_req, res) => {
  res.json({
    roles: MANAGED_ROLES,
    permissions: PERMISSIONS.map(([key, group, label]) => ({ key, group, label })),
    matrix: permissionMatrix(),
  });
});

adminRouter.put('/role-permissions', authRequired, superAdminOnly, (req, res) => {
  const matrix = savePermissionMatrix(req.body?.matrix || {});
  logAudit(req.user, 'roles:permissions', 'matrix', Object.entries(matrix).map(([r, l]) => `${r}:${l.length}`).join(' '));
  res.json({ ok: true, matrix });
});

function logAudit(adminUser, action, target = '', detail = '') {
  try {
    db.prepare(
      'INSERT INTO admin_audit_logs (admin_id, admin_name, action, target, detail) VALUES (?, ?, ?, ?, ?)'
    ).run(adminUser?.id || null, adminUser?.username || 'system', String(action), String(target || ''), String(detail || '').slice(0, 300));
  } catch {}
}

// Platform-wide statistics + 7-day analytics + role breakdown for the Super Admin dashboard.
// Hash-chain integrity check of the mivooCredit ledger (reports the exact broken record id).
adminRouter.get('/ledger/verify', authRequired, requirePerm('settings.edit'), (req, res) => {
  res.json({ ...verifyLedger(), totalSupply: TOTAL_SUPPLY, treasury: treasuryBalance(), emission: emissionStatus() });
});

adminRouter.get('/stats', authRequired, requirePerm('panel.view'), (req, res) => {
  const count = (sql, ...params) => db.prepare(sql).get(...params)?.c || 0;
  const users = count('SELECT COUNT(*) c FROM users WHERE is_bot = 0');
  const online = onlineUserIds().length;
  const banned = count('SELECT COUNT(*) c FROM users WHERE is_banned = 1');
  const muted = count("SELECT COUNT(*) c FROM room_members WHERE is_muted = 1 AND (muted_until IS NULL OR muted_until > datetime('now'))");
  const moderators = count("SELECT COUNT(*) c FROM users WHERE role = 'moderator'");
  const staff = count("SELECT COUNT(*) c FROM users WHERE role = 'staff'");
  const admins = count("SELECT COUNT(*) c FROM users WHERE role IN ('admin','platform_admin','super_admin')");
  const rooms = count("SELECT COUNT(*) c FROM rooms WHERE slug NOT LIKE 'dm-%'");
  const messages = count('SELECT COUNT(*) c FROM messages WHERE is_deleted = 0');
  const messagesToday = count("SELECT COUNT(*) c FROM messages WHERE is_deleted = 0 AND date(created_at) = date('now')");
  const newUsersToday = count("SELECT COUNT(*) c FROM users WHERE is_bot = 0 AND date(created_at) = date('now')");
  const gifts = count('SELECT COUNT(*) c FROM gifts');
  const giftsToday = count("SELECT COUNT(*) c FROM gifts WHERE date(created_at) = date('now')");
  const buzzPosts = count('SELECT COUNT(*) c FROM buzz_feed');
  const buzzToday = count("SELECT COUNT(*) c FROM buzz_feed WHERE date(created_at) = date('now')");
  const rewardsToday = count("SELECT COALESCE(SUM(amount),0) c FROM daily_claims WHERE claim_date = date('now')");
  const rewardsClaimsToday = count("SELECT COUNT(*) c FROM daily_claims WHERE claim_date = date('now')");
  const storePurchases = count('SELECT COUNT(*) c FROM user_items');
  const gamesPlayed = count('SELECT COALESCE(SUM(games),0) c FROM game_stats') + count('SELECT COALESCE(SUM(games),0) c FROM lowcard_stats');
  const circulation = count('SELECT COALESCE(SUM(mik_credit),0) c FROM users WHERE is_bot = 0');
  const messagesMonth = count("SELECT COUNT(*) c FROM messages WHERE is_deleted = 0 AND created_at >= datetime('now','-30 days')");
  const signupsMonth = count("SELECT COUNT(*) c FROM users WHERE is_bot = 0 AND created_at >= datetime('now','-30 days')");

  // Build real 7-day engagement chart data
  const days = [];
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    days.push({
      date: iso,
      label: dayNames[d.getUTCDay()],
      messages: count('SELECT COUNT(*) c FROM messages WHERE is_deleted = 0 AND date(created_at) = ?', iso),
      signups: count('SELECT COUNT(*) c FROM users WHERE is_bot = 0 AND date(created_at) = ?', iso),
      gifts: count('SELECT COUNT(*) c FROM gifts WHERE date(created_at) = ?', iso),
      rewards: count('SELECT COUNT(*) c FROM daily_claims WHERE claim_date = ?', iso),
      buzz: count('SELECT COUNT(*) c FROM buzz_feed WHERE date(created_at) = ?', iso),
    });
  }

  res.json({
    users,
    online,
    banned,
    muted,
    moderators,
    staff,
    admins,
    rooms,
    messages,
    messagesToday,
    newUsersToday,
    gifts,
    giftsToday,
    buzzPosts,
    buzzToday,
    rewardsToday,
    rewardsClaimsToday,
    storePurchases,
    gamesPlayed,
    circulation,
    messagesMonth,
    signupsMonth,
    activeGames: getActiveGamesSummary().length,
    botsTotal: totalBotsCount(),
    botsActive: totalActiveBotsCount(),
    series7d: days,
    roleBreakdown: {
      regular: Math.max(0, users - moderators - staff - admins),
      moderators,
      staff,
      admins,
      banned,
    },
  });
});

// Global instant search across users, rooms, and buzz posts.
adminRouter.get('/search', authRequired, requirePerm('panel.view'), (req, res) => {
  const raw = String(req.query.q || '').trim();
  if (!raw) return res.json({ users: [], rooms: [], buzz: [] });
  const q = `%${raw.replace(/[%_]/g, '')}%`;
  const users = db.prepare('SELECT id, username, email, role, level, is_banned FROM users WHERE is_bot = 0 AND (username LIKE ? OR email LIKE ? OR display_name LIKE ?) ORDER BY id DESC LIMIT 6').all(q, q, q);
  const rooms = db.prepare("SELECT id, name, icon, slug, capacity FROM rooms WHERE slug NOT LIKE 'dm-%' AND (name LIKE ? OR description LIKE ?) ORDER BY id ASC LIMIT 6").all(q, q);
  const buzz = db.prepare('SELECT id, icon, headline, kind, created_at FROM buzz_feed WHERE headline LIKE ? OR detail LIKE ? ORDER BY id DESC LIMIT 5').all(q, q);
  res.json({ users, rooms, buzz });
});

// Searchable, filterable user list (with structured location, device & session summary).
adminRouter.get('/users', authRequired, requirePerm('panel.view'), (req, res) => {
  const q = `%${(req.query.q || '').replace(/[%_]/g, '')}%`;
  const role = req.query.role || '';
  const banned = req.query.banned || '';
  let sql = `SELECT * FROM users WHERE is_bot = ${role === 'bot' ? 1 : 0}
    AND (username LIKE ? OR email LIKE ? OR display_name LIKE ? OR COALESCE(geo_country,'') LIKE ? OR COALESCE(geo_city,'') LIKE ? OR COALESCE(last_ip,'') LIKE ?)`;
  const params = [q, q, q, q, q, q];
  if (role && role !== 'bot') { const [where, values] = roleCondition(role); sql += ` AND ${where}`; params.push(...values); }
  if (banned === '1') sql += ' AND is_banned = 1';
  if (req.query.verified === '1') sql += ' AND email_verified = 1';
  if (req.query.verified === '0') sql += ' AND COALESCE(email_verified,0) = 0';
  sql += ' ORDER BY id DESC LIMIT 200';
  const rows = db.prepare(sql).all(...params);
  res.json({
    users: rows.map((u) => {
      const pub = publicUser(u, { includePrivate: true });
      const age = ageFromDob(u.dob);
      return {
        ...pub,
        online: isOnline(u.id),
        ageBracket: ageBracket(age),
        telemetry: {
          hasActiveSession: Boolean(u.active_session_id && !String(u.active_session_id).startsWith('revoked:')),
          activeDeviceLabel: u.active_device_label || '',
          lastIp: u.last_ip || '',
          signupIp: u.signup_ip || '',
          geoCountry: u.geo_country || u.country || '',
          geoCountryCode: u.geo_country_code || '',
          geoRegion: u.geo_region || '',
          geoCity: u.geo_city || '',
          geoTimezone: u.geo_timezone || '',
          geoIsp: u.geo_isp || '',
          deviceType: u.device_type || '',
          deviceOs: u.device_os || '',
          browserName: u.browser_name || '',
          deviceModel: u.device_model || '',
          appVersion: u.app_version || '',
          screenRes: u.screen_res || '',
          language: u.language || '',
          utmSource: u.utm_source || '',
          utmMedium: u.utm_medium || '',
          utmCampaign: u.utm_campaign || '',
          referrer: u.referrer || '',
          loginCount: u.login_count || 0,
          lastLoginAt: u.last_login_at || '',
          lastSeen: u.last_seen || '',
        },
      };
    }),
  });
});

// Structured full User Dossier (Identity, Demographics, Location, Device/Session, Engagement, Ad Segments, Login History)
adminRouter.get('/users/:id/dossier', authRequired, requirePerm('panel.view'), (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'User not found' });

  const messagesSent = db.prepare('SELECT COUNT(*) AS c FROM messages WHERE user_id = ? AND is_deleted = 0').get(u.id)?.c || 0;
  const giftsSentRow = db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(price),0) AS v FROM gifts WHERE sender_id = ?').get(u.id);
  const giftsRecRow = db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(price),0) AS v FROM gifts WHERE recipient_id = ?').get(u.id);
  const friendsCount = db.prepare("SELECT COUNT(*) AS c FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)").get(u.id, u.id)?.c || 0;
  const buzzCount = db.prepare('SELECT COUNT(*) AS c FROM buzz_feed WHERE actor_id = ?').get(u.id)?.c || 0;
  const gamesPlayed = db.prepare("SELECT COUNT(*) AS c FROM xp_log WHERE user_id = ? AND (reason LIKE '%game%' OR reason LIKE '%royale%' OR reason LIKE '%lowcard%' OR reason LIKE '%dice%' OR reason LIKE '%teenpatti%')").get(u.id)?.c || 0;
  const creditIn = db.prepare('SELECT COALESCE(SUM(amount),0) AS v FROM credit_log WHERE user_id = ? AND amount > 0').get(u.id)?.v || 0;
  const creditOut = db.prepare('SELECT COALESCE(SUM(ABS(amount)),0) AS v FROM credit_log WHERE user_id = ? AND amount < 0').get(u.id)?.v || 0;

  const rooms = db.prepare(`
    SELECT r.id, r.name, r.icon, r.category, rm.role
    FROM room_members rm JOIN rooms r ON r.id = rm.room_id
    WHERE rm.user_id = ? AND r.slug NOT LIKE 'dm-%'
    ORDER BY r.id ASC LIMIT 20
  `).all(u.id);

  const loginHistory = db.prepare(`
    SELECT id, session_id, ip, country, country_code, region, city, timezone, isp,
           device_type, device_os, browser, device_model, app_version, screen_res, language,
           utm_source, utm_medium, utm_campaign, referrer, is_active, ended_at, created_at
    FROM user_login_history
    WHERE user_id = ?
    ORDER BY id DESC LIMIT 30
  `).all(u.id);

  const age = ageFromDob(u.dob);
  const engagement = {
    messagesSent,
    giftsSent: giftsSentRow?.c || 0,
    giftsSentWorth: giftsSentRow?.v || 0,
    giftsReceived: giftsRecRow?.c || 0,
    giftsReceivedWorth: giftsRecRow?.v || 0,
    friendsCount,
    buzzCount,
    gamesPlayed,
    creditEarned: creditIn,
    creditSpent: creditOut,
    footprints: u.footprints || 0,
    loginStreak: u.login_streak || 0,
  };

  res.json({
    identity: {
      ...publicUser(u, { includePrivate: true }),
      online: isOnline(u.id),
      age,
      ageBracket: ageBracket(age),
      lastSeen: u.last_seen || '',
      lastLoginAt: u.last_login_at || '',
      loginCount: u.login_count || 0,
    },
    location: {
      profileCountry: u.country || '',
      profileLocationName: u.location_name || '',
      gpsLat: u.lat ?? null,
      gpsLon: u.lng ?? null,
      signupIp: u.signup_ip || '',
      lastIp: u.last_ip || '',
      geoCountry: u.geo_country || '',
      geoCountryCode: u.geo_country_code || '',
      geoRegion: u.geo_region || '',
      geoCity: u.geo_city || '',
      geoTimezone: u.geo_timezone || '',
      geoIsp: u.geo_isp || '',
      geoLat: u.geo_lat ?? null,
      geoLon: u.geo_lon ?? null,
      language: u.language || '',
    },
    deviceAndSession: {
      hasActiveSession: Boolean(u.active_session_id && !String(u.active_session_id).startsWith('revoked:')),
      activeSessionMask: (u.active_session_id && !String(u.active_session_id).startsWith('revoked:')) ? `${u.active_session_id.slice(0, 6)}…${u.active_session_id.slice(-4)}` : '',
      activeDeviceLabel: u.active_device_label || '',
      deviceType: u.device_type || '',
      deviceOs: u.device_os || '',
      browserName: u.browser_name || '',
      deviceModel: u.device_model || '',
      appVersion: u.app_version || '',
      screenRes: u.screen_res || '',
    },
    attribution: {
      referrer: u.referrer || '',
      utmSource: u.utm_source || '',
      utmMedium: u.utm_medium || '',
      utmCampaign: u.utm_campaign || '',
    },
    engagement,
    adSegments: computeAdSegments(u, engagement),
    rooms,
    loginHistory,
  });
});

// Force sign-out a user's active device immediately (Admin only)
adminRouter.post('/users/:id/kick-session', authRequired, requirePerm('users.manage'), (req, res) => {
  const u = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'User not found' });
  if (u.role === 'super_admin' && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can kick a Super Admin session' });
  }
  const revoked = `revoked:${crypto.randomBytes(6).toString('hex')}`;
  db.prepare("UPDATE users SET active_session_id = ?, active_device_label = '', sessions_revoked_at = ? WHERE id = ?").run(revoked, Math.floor(Date.now() / 1000) + 1, u.id);
  db.prepare('DELETE FROM remember_tokens WHERE user_id = ?').run(u.id);
  db.prepare("UPDATE user_login_history SET is_active = 0, ended_at = COALESCE(ended_at, datetime('now')) WHERE user_id = ? AND is_active = 1").run(u.id);
  const kicked = disconnectSessions(u.id, {
    reason: 'Your session was signed out by a mivoo administrator.',
  });
  logAudit(req.user, 'user:kick-session', `@${u.username}`, `kickedSockets=${kicked}`);
  res.json({ ok: true, kicked });
});

// Create / Add a new user directly from the Super Admin Panel (any username length, lowercase).
adminRouter.post('/users', authRequired, requirePerm('users.manage'), (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const displayName = String(req.body?.displayName || username).trim().slice(0, 40);
  const role = String(req.body?.role || 'user');
  const level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(Number(req.body?.level) || 1)));
  const mikCredit = Math.max(0, Math.floor(Number(req.body?.mikCredit ?? 100) || 0));

  if (!/^[a-z0-9._-]{1,24}$/.test(username)) {
    return res.status(400).json({ error: 'Username must be lowercase letters/numbers (1–24 chars, a–z, 0–9, ., _, -)' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }
  const pwProblem = checkPassword(password, { username, email });
  if (pwProblem) return res.status(400).json({ error: pwProblem });
  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  if (req.user.role !== 'super_admin' && rankOf(role) >= rankOf(req.user.role)) {
    return res.status(403).json({ error: 'Only a Super Admin can create Admin / Platform Admin / Super Admin accounts' });
  }
  const dup = db
    .prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE')
    .get(username, email);
  if (dup) return res.status(409).json({ error: 'Username or email already exists' });

  const palette = ['#0ea5e9', '#f97316', '#10b981', '#8b5cf6', '#ec4899', '#ef4444'];
  const avatar = JSON.stringify({
    type: 'initials',
    value: username.slice(0, 2).toUpperCase(),
    bg: palette[Math.floor(Math.random() * palette.length)],
  });
  const xp = xpForLevel(level);
  const info = db
    .prepare(
      `INSERT INTO users (username, email, password_hash, display_name, role, level, xp, mik_credit, avatar)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(username, email, hashPassword(password), displayName, role, level, xp, 0, avatar);

  const newId = Number(info.lastInsertRowid);
  let waiting = false;
  if (mikCredit > 0 && needsSecond(req.user, mikCredit)) {
    requestApproval(req.user, 'credit', { userId: newId, amount: mikCredit, by: req.user.username }, `opening balance ${mikCredit.toLocaleString()} for @${username}`, newId);
    waiting = true;
  } else if (mikCredit > 0) addCredit(newId, mikCredit, 'admin: opening balance');
  const guide = db.prepare("SELECT id FROM users WHERE username = 'mikguide'").get();
  if (guide) {
    followEachOther(guide.id, newId);
  }
  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(newId);
  logAudit(req.user, 'user:create', `@${username}`, `role=${role}, level=${level}, credit=${mikCredit}`);
  res.json({ ok: true, pending: waiting, user: publicUser(created, { includePrivate: true }) });
});

// Edit a user's username, profile fields, or clear Transfer PIN (admin only).
adminRouter.patch('/users/:id', authRequired, requirePerm('users.manage'), (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.role === 'super_admin' && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can edit a Super Admin' });
  }
  const { username, displayName, email, country, bio, clearTransferPin } = req.body || {};
  if (typeof username === 'string' && username.trim()) {
    const cleanUsername = username.trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9._-]{1,24}$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'Username must be lowercase letters/numbers (1–24 chars, a–z, 0–9, ., _, -)' });
    }
    if (cleanUsername !== target.username.toLowerCase()) {
      const dup = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE AND id != ?').get(cleanUsername, target.id);
      if (dup) return res.status(409).json({ error: `Username @${cleanUsername} is already taken` });
      db.prepare('UPDATE users SET username = ? WHERE id = ?').run(cleanUsername, target.id);
      if (typeof displayName !== 'string' && String(target.display_name || '').toLowerCase() === target.username.toLowerCase()) {
        db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(cleanUsername, target.id);
      }
      io?.to(`user:${target.id}`).emit('profile-updated', { username: cleanUsername });
      io?.emit('rooms-changed');
      pushAlert(target.id, 'system', { message: `Your username was changed to @${cleanUsername} by an admin.` });
    }
  }
  if (typeof displayName === 'string') {
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName.trim().slice(0, 40), target.id);
  }
  if (typeof email === 'string' && email.trim()) {
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return res.status(400).json({ error: 'Invalid email' });
    const dup = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?').get(cleanEmail, target.id);
    if (dup) return res.status(409).json({ error: 'Email already in use' });
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(cleanEmail, target.id);
  }
  if (typeof country === 'string') {
    db.prepare('UPDATE users SET country = ? WHERE id = ?').run(country.trim().slice(0, 60), target.id);
  }
  if (typeof bio === 'string') {
    db.prepare('UPDATE users SET bio = ? WHERE id = ?').run(bio.trim().slice(0, 280), target.id);
  }
  if (clearTransferPin) {
    db.prepare("UPDATE users SET transfer_pin = '' WHERE id = ?").run(target.id);
  }
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(target.id);
  logAudit(req.user, 'user:edit', `@${fresh.username}`, `old=@${target.username}${clearTransferPin ? ', cleared PIN' : ''}`);
  res.json({ ok: true, user: publicUser(fresh, { includePrivate: true }) });
});

// Ban / unban (staff).
// Mark an email verified (or not) by hand — e.g. for staff accounts or when mail delivery failed.
adminRouter.post('/users/:id/verify-email', authRequired, requirePerm('users.manage'), (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (!outranks(req.user, target) && target.id !== req.user.id) return res.status(403).json({ error: 'You can only manage people ranked below you' });
  const on = req.body?.verified === false ? 0 : 1;
  db.prepare('UPDATE users SET email_verified = ? WHERE id = ?').run(on, target.id);
  logAudit(req.user, on ? 'user:verify-email' : 'user:unverify-email', `@${target.username}`, target.email || '');
  res.json({ ok: true, emailVerified: !!on });
});

// Room moderation trail (kicks, bans, silences) for Trust & Safety review.
adminRouter.get('/mod-actions', authRequired, requirePerm('content.moderate'), (req, res) => {
  const rows = db.prepare(`SELECT a.id, a.action, a.reason, a.detail, a.created_at, a.snapshot,
      r.name AS room, au.username AS actor, tu.username AS target
    FROM mod_actions a LEFT JOIN rooms r ON r.id = a.room_id LEFT JOIN users au ON au.id = a.actor_id LEFT JOIN users tu ON tu.id = a.target_id
    ORDER BY a.id DESC LIMIT 200`).all();
  res.json({ actions: rows });
});

adminRouter.post('/users/:id/ban', authRequired, requirePerm('users.ban'), (req, res) => {
  const ban = !!req.body.banned;
  const r = sanction(req.user, Number(req.params.id), { kind: ban ? 'ban' : 'unban', reason: req.body.reason });
  if (r.error) return res.status(r.status || 400).json({ error: r.error });
  logAudit(req.user, ban ? 'user:ban' : 'user:unban', `@${r.username}`, ban ? (req.body.reason || '') : 'unbanned');
  res.json({ ok: true });
});

// Founder, commercial, membership, specialist and verification roles, and a country role's country.
adminRouter.get('/users/:id/badges', authRequired, requirePerm('users.manage'), (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found' });
  res.json({
    catalog: ROLE_CATALOG.filter((r) => ATTRIBUTES.includes(r[1])).map(([id, key, label]) => ({ id, key, label })),
    badges: attributesOf(u), vipUntil: u.vip_until || '', country: u.role_country || '', isFounder: !!u.is_founder,
    founderSet: !!db.prepare('SELECT 1 FROM users WHERE is_founder = 1').get(),
    held: heldRoles(u.id),
  });
});
adminRouter.post('/users/:id/badges', authRequired, requirePerm('users.manage'), (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id && !isSuperAdmin(req.user)) return res.status(403).json({ error: 'You cannot give yourself a role' });
  const badges = (Array.isArray(req.body?.badges) ? req.body.badges : []).filter((k) => ATTRIBUTES.includes(k));
  const country = String(req.body?.country || '').trim().toUpperCase().slice(0, 2);
  if (COUNTRY_ROLES.includes(target.role) && !/^[A-Z]{2}$/.test(country)) return res.status(400).json({ error: 'Give a two-letter country code, e.g. NP' });
  const days = Math.max(0, Math.min(3650, Math.floor(Number(req.body?.vipDays) || 0)));
  const vip = badges.includes('vip') || badges.includes('vip_plus');
  const until = !vip ? '' : days ? new Date(Date.now() + days * 86400000).toISOString() : target.vip_until || '';
  db.prepare('UPDATE users SET badges = ?, role_country = ?, vip_until = ? WHERE id = ?').run(badges.join(','), country, until, target.id);
  dropLapsedFrames();
  io?.emit('roles:changed');
  logAudit(req.user, 'user:badges', `@${target.username}`, `${badges.join(' ') || 'none'} ${country}`.trim());
  res.json({ ok: true });
});
// Owners: the first is claimed by a super admin; after that only an owner adds another or steps down.
const anyOwner = () => !!db.prepare('SELECT 1 FROM users WHERE is_founder = 1').get();
const isOwner = (id) => !!db.prepare('SELECT 1 FROM users WHERE id = ? AND is_founder = 1').get(id);
adminRouter.post('/users/:id/founder', authRequired, superAdminOnly, (req, res) => {
  const target = db.prepare('SELECT id, username, role, is_bot FROM users WHERE id = ?').get(req.params.id);
  if (!target || target.is_bot || target.role !== 'super_admin') return res.status(400).json({ error: 'An owner must be a Super Admin account' });
  if (anyOwner() && !isOwner(req.user.id)) return res.status(403).json({ error: 'Only an owner can change ownership' });
  const remove = !!req.body?.remove;
  if (remove) {
    if (target.id !== req.user.id) return res.status(403).json({ error: 'An owner can only give up their own ownership' });
    if (db.prepare('SELECT COUNT(*) c FROM users WHERE is_founder = 1').get().c < 2) return res.status(400).json({ error: 'Add another owner first' });
  }
  db.prepare('UPDATE users SET is_founder = ? WHERE id = ?').run(remove ? 0 : 1, target.id);
  io?.emit('roles:changed');
  logAudit(req.user, 'user:founder', `@${target.username}`, remove ? 'stepped down as owner' : 'made owner');
  res.json({ ok: true });
});

// Change global role (admin only).
adminRouter.post('/users/:id/role', authRequired, requirePerm('users.manage'), (req, res) => {
  const { role } = req.body || {};
  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  if (req.user.role !== 'super_admin' && rankOf(role) >= rankOf(req.user.role)) {
    return res.status(403).json({ error: 'You can only assign roles ranked below your own' });
  }
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (['platform_admin', 'super_admin'].includes(target.role) && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can change a Platform Admin or Super Admin' });
  }
  if (target.is_founder && target.id !== req.user.id) return res.status(403).json({ error: 'The founder cannot be changed' });
  // Once a founder exists, only the founder appoints or removes super admins.
  if ((role === 'super_admin') !== (target.role === 'super_admin')) {
    if (anyOwner() && !isOwner(req.user.id)) return res.status(403).json({ error: 'Only an owner appoints or removes Super Admins' });
  }
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, target.id);
  io?.emit('roles:changed');
  io?.to(`user:${target.id}`).emit('role-changed', { role });
  logAudit(req.user, 'user:role', `@${target.username}`, `${target.role} -> ${role}`);
  res.json({ ok: true });
});

// Reset a user's password (admin only).
adminRouter.post('/users/:id/password', authRequired, requirePerm('users.manage'), (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.role === 'super_admin' && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can reset a Super Admin password' });
  }
  const pw = String(req.body.password || '');
  const pwErr = checkPassword(pw, { username: target.username, email: target.email });
  if (pwErr) return res.status(400).json({ error: pwErr });
  db.prepare('DELETE FROM remember_tokens WHERE user_id = ?').run(Number(req.params.id));
  db.prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?').run(
    hashPassword(pw),
    Math.floor(Date.now() / 1000),
    target.id
  );
  res.json({ ok: true });
});

// Grant / deduct XP.
adminRouter.post('/users/:id/xp', authRequired, requirePerm('users.xp'), (req, res) => {
  const amount = Math.floor(Number(req.body.amount) || 0);
  const progress = awardXp(Number(req.params.id), amount, `admin grant by ${req.user.username}`);
  if (!progress) return res.status(404).json({ error: 'User not found' });
  res.json({ ok: true, progress });
});

// Directly set a level.
adminRouter.post('/users/:id/level', authRequired, requirePerm('users.credit'), (req, res) => {
  let level = Math.floor(Number(req.body.level) || 1);
  level = Math.min(MAX_LEVEL, Math.max(1, level));
  const xp = xpForLevel(level);
  db.prepare('UPDATE users SET level = ?, xp = ? WHERE id = ?').run(level, xp, req.params.id);
  io?.to(`user:${req.params.id}`).emit('levelup', { level, bonusCoins: 0 });
  res.json({ ok: true, level });
});

// Grant / deduct mivooCredit.
adminRouter.post('/users/:id/credit', authRequired, requirePerm('users.credit'), (req, res) => {
  const userId = Number(req.params.id);
  const amount = Math.floor(Number(req.body.amount) || 0);
  const target = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
  if (!target || !amount) return res.status(400).json({ error: 'Choose a user and an amount.' });
  const summary = `${amount > 0 ? '+' : ''}${amount.toLocaleString()} coins for @${target.username}`;
  if (needsSecond(req.user, amount, userId)) {
    logAudit(req.user, 'credit:requested', `@${target.username}`, summary);
    return res.json(requestApproval(req.user, 'credit', { userId, amount, by: req.user.username }, summary, userId));
  }
  const mikCredit = addCredit(userId, amount, `admin adjustment by ${req.user.username}`);
  logAudit(req.user, 'credit:adjust', `@${target.username}`, summary);
  return res.json({ ok: true, mikCredit });
});

adminRouter.delete('/users/:id', authRequired, requirePerm('users.manage'), (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'You cannot delete yourself' });
  if (target.role === 'super_admin') return res.status(403).json({ error: 'Cannot delete the super admin' });
  if (target.role === 'admin' && req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only the super admin can delete an admin' });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(target.id);
  logAudit(req.user, 'user:delete', `@${target.username}`, `id=${target.id}`);
  res.json({ ok: true });
});

// --- Rooms Management (Super Admin) ----------------------------------------
adminRouter.get('/rooms', authRequired, requirePerm('panel.view'), (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, u.username AS owner_name,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id) AS member_count
       FROM rooms r LEFT JOIN users u ON u.id = r.owner_id
       WHERE r.slug NOT LIKE 'dm-%'
       ORDER BY r.is_system DESC, r.id ASC`
    )
    .all();
  res.json({ rooms: rows.map((r) => ({ ...r, live: roomCount(r.id) })) });
});

adminRouter.post('/rooms', authRequired, requirePerm('rooms.manage'), (req, res) => {
  const { name, description, icon, capacity, isSystem, category } = req.body || {};
  if (!name || name.trim().length < 2) return res.status(400).json({ error: 'Room name required' });
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'room';
  if (db.prepare('SELECT 1 FROM rooms WHERE slug = ?').get(slug)) {
    slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  }
  const info = db
    .prepare(
      `INSERT INTO rooms (name, slug, description, icon, owner_id, is_system, capacity, category)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      name.trim().slice(0, 40),
      slug,
      String(description || '').slice(0, 200),
      icon || '💬',
      req.user.id,
      isSystem ? 1 : 0,
      Math.max(5, Math.min(500, Number(capacity) || 50)),
      String(category || 'general')
    );
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(info.lastInsertRowid);
  io?.emit('room:created', room);
  res.json({ room });
});

adminRouter.patch('/rooms/:id', authRequired, requirePerm('rooms.edit'), (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const { name, description, capacity, isLocked, announcement, category, ownerUsername } = req.body || {};
  if (typeof name === 'string' && name.trim().length >= 2) {
    db.prepare('UPDATE rooms SET name = ? WHERE id = ?').run(name.trim().slice(0, 40), room.id);
  }
  if (typeof description === 'string') db.prepare('UPDATE rooms SET description = ? WHERE id = ?').run(description.slice(0, 400), room.id);
  if (capacity != null) db.prepare('UPDATE rooms SET capacity = ? WHERE id = ?').run(Math.max(5, Math.min(500, Number(capacity) || 50)), room.id);
  if (typeof isLocked === 'boolean') db.prepare('UPDATE rooms SET is_locked = ? WHERE id = ?').run(isLocked ? 1 : 0, room.id);
  if (typeof announcement === 'string') {
    db.prepare('UPDATE rooms SET announcement = ? WHERE id = ?').run(announcement.slice(0, 300), room.id);
    if (announcement.trim()) botSay(room.id, `📢  (Announcement): ${announcement.trim()}`);
  }
  if (typeof category === 'string') db.prepare('UPDATE rooms SET category = ? WHERE id = ?').run(category.slice(0, 30), room.id);
  if (typeof ownerUsername === 'string' && ownerUsername.trim()) {
    const cleanOwner = ownerUsername.trim().replace(/^@/, '');
    const newOwner = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE AND is_bot = 0').get(cleanOwner);
    if (!newOwner) return res.status(404).json({ error: `User @${cleanOwner} not found` });
    db.prepare('UPDATE rooms SET owner_id = ? WHERE id = ?').run(newOwner.id, room.id);
    db.prepare("INSERT OR REPLACE INTO room_members (room_id, user_id, role) VALUES (?, ?, 'admin')").run(room.id, newOwner.id);
  }
  io?.emit('rooms-changed');
  res.json({ ok: true });
});

adminRouter.delete('/rooms/:id', authRequired, requirePerm('rooms.manage'), (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  if (room.slug === 'lobby') return res.status(400).json({ error: 'Cannot delete the main Lobby' });
  db.prepare('DELETE FROM rooms WHERE id = ?').run(room.id);
  io?.emit('room:deleted', { roomId: room.id });
  res.json({ ok: true });
});

// --- Gifts Catalog Management (Super Admin) ---------------------------------
adminRouter.get('/gifts', authRequired, requirePerm('panel.view'), (_req, res) => {
  res.json({ gifts: listAdminGifts() });
});

// Upload a custom gift image (PNG / JPEG / WebP / GIF, max 2 MB) to use in place of emoji icon.
adminRouter.post('/gifts/upload-image', authRequired, requirePerm('gifts.manage'), (req, res) => {
  const raw = String(req.body?.image || req.body?.dataUrl || '').trim();
  const match = raw.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    return res.status(400).json({ error: 'Please upload a valid PNG, JPG, WebP, or GIF image.' });
  }
  const b64 = match[2].replace(/\s+/g, '');
  let buf;
  try {
    buf = Buffer.from(b64, 'base64');
  } catch {
    return res.status(400).json({ error: 'Invalid image data' });
  }
  if (!buf.length || buf.length > 2 * 1024 * 1024) {
    return res.status(400).json({ error: 'Gift image must be under 2 MB' });
  }

  // Verify actual image magic bytes to prevent disguised non-image uploads.
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp = buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  const isGif = buf.length > 6 && (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a');
  if (!isPng && !isJpeg && !isWebp && !isGif) {
    return res.status(400).json({ error: 'Unsupported or corrupted image file' });
  }

  const ext = isPng ? 'png' : isWebp ? 'webp' : isGif ? 'gif' : 'jpg';
  const rand = crypto.randomBytes(4).toString('hex');
  const fileName = `g_${Date.now()}_${rand}.${ext}`;
  const destPath = join(GIFT_IMG_DIR, fileName);

  try {
    fs.mkdirSync(GIFT_IMG_DIR, { recursive: true });
    fs.writeFileSync(destPath, buf);
  } catch (e) {
    return res.status(500).json({ error: `Failed to save image: ${e.message}` });
  }

  const url = `/uploads/gifts/${fileName}`;
  logAudit(req.user, 'gift:upload-image', fileName, `${Math.round(buf.length / 1024)} KB`);
  res.json({ ok: true, url });
});

adminRouter.post('/gifts', authRequired, requirePerm('gifts.manage'), (req, res) => {
  const result = createAdminGift(req.body || {});
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  logAudit(req.user, 'gift:create', result.gift?.code || '', `${result.gift?.name} (${result.gift?.price} cr)`);
  res.json(result);
});

adminRouter.get('/gift-colors', authRequired, requirePerm('panel.view'), (_req, res) => {
  res.json({ colors: getGiftTierColors() });
});
adminRouter.put('/gift-colors', authRequired, requirePerm('gifts.manage'), (req, res) => {
  const colors = setGiftTierColors(req.body || {});
  logAudit(req.user, 'gift:colors', 'tiers', JSON.stringify(colors));
  res.json({ ok: true, colors });
});

adminRouter.patch('/gifts/:code', authRequired, requirePerm('gifts.manage'), (req, res) => {
  const result = updateAdminGift(req.params.code, req.body || {});
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  logAudit(req.user, 'gift:update', req.params.code, JSON.stringify(req.body || {}).slice(0, 120));
  res.json(result);
});

adminRouter.delete('/gifts/:code', authRequired, requirePerm('gifts.manage'), (req, res) => {
  const result = deleteAdminGift(req.params.code);
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  logAudit(req.user, 'gift:delete', req.params.code, '');
  res.json(result);
});

// --- Active Games Management & All-Game Win-Rate Controls -------------------
adminRouter.get('/games', authRequired, requirePerm('panel.view'), (req, res) => {
  const active = getActiveGamesSummary();
  const totals = db
    .prepare('SELECT game, SUM(games) AS plays, SUM(wins) AS wins, SUM(won) AS total_won FROM game_stats GROUP BY game ORDER BY plays DESC')
    .all();
  res.json({
    active,
    totals,
    royaleControl: getRoyaleControl(),
    winRates: getAllWinRates(),
    bigGameMinBet: Number(getSetting('big_game_min_bet', 20000)) || 20000,
  });
});

adminRouter.patch('/games/win-rates', authRequired, requirePerm('games.manage'), (req, res) => {
  const rateInput = req.body?.winRates && typeof req.body.winRates === 'object' ? req.body.winRates : (req.body || {});
  const rates = setAllWinRates(rateInput);
  let bigGameMinBet = Number(getSetting('big_game_min_bet', 20000)) || 20000;
  if (req.body?.bigGameMinBet != null) {
    const nextMin = Math.max(1000, Math.min(10000000, Math.floor(Number(req.body.bigGameMinBet) || 20000)));
    setSetting('big_game_min_bet', nextMin);
    bigGameMinBet = nextMin;
  }
  logAudit(req.user, 'games:win-rates', 'All Games', JSON.stringify({ ...rates, bigGameMinBet }));
  res.json({ ok: true, winRates: rates, bigGameMinBet });
});

// --- Terms of Use & Privacy Policy Management -------------------------------
adminRouter.get('/legal', authRequired, requirePerm('panel.view'), (_req, res) => {
  res.json({
    terms: getSetting('legal_terms', ''),
    privacy: getSetting('legal_privacy', ''),
    updatedAt: getSetting('legal_updated_at', ''),
  });
});

adminRouter.patch('/legal', authRequired, requirePerm('legal.edit'), (req, res) => {
  const { terms, privacy } = req.body || {};
  if (typeof terms === 'string') setSetting('legal_terms', terms.slice(0, 20000));
  if (typeof privacy === 'string') setSetting('legal_privacy', privacy.slice(0, 20000));
  const updatedAt = new Date().toISOString();
  setSetting('legal_updated_at', updatedAt);
  logAudit(req.user, 'legal:update', 'Terms & Privacy', updatedAt);
  res.json({
    ok: true,
    terms: getSetting('legal_terms', ''),
    privacy: getSetting('legal_privacy', ''),
    updatedAt,
  });
});

adminRouter.post('/games/royale-control', authRequired, requirePerm('games.manage'), (req, res) => {
  const { side = 'auto', hand = 'auto', mode = 'once' } = req.body || {};
  const updated = setRoyaleControl({
    side: String(side),
    hand: String(hand),
    mode: String(mode),
    updatedBy: req.user.username,
  });
  logAudit(req.user, 'royale:control', 'Game Arena', `side=${updated.side}, hand=${updated.hand}, mode=${updated.mode}`);
  res.json({ ok: true, royaleControl: updated });
});

adminRouter.post('/games/:roomId/stop', authRequired, requirePerm('rooms.edit'), (req, res) => {
  const stopped = forceStopGame(Number(req.params.roomId), req.user);
  res.json({ ok: true, stopped });
});

// --- Global Broadcast Announcement -----------------------------------------
adminRouter.post('/broadcast', authRequired, requirePerm('broadcast'), (req, res) => {
  const message = String(req.body?.message || '').trim().slice(0, 300);
  const toRooms = !!req.body?.toRooms;
  const toAlerts = req.body?.toAlerts !== false;
  const toBuzz = !!req.body?.toBuzz;
  if (!message) return res.status(400).json({ error: 'Message required' });

  let alertCount = 0;
  if (toAlerts) {
    const users = db.prepare('SELECT id FROM users WHERE is_bot = 0 AND is_banned = 0').all();
    for (const u of users) {
      pushAlert(u.id, 'system', { message: `📢 ${message}` });
      alertCount++;
    }
  }
  let roomBroadcasts = 0;
  if (toRooms) {
    const rooms = db.prepare("SELECT id FROM rooms WHERE slug NOT LIKE 'dm-%'").all();
    for (const r of rooms) {
      if (roomCount(r.id) > 0) {
        botSay(r.id, `📢 *Platform Announcement:* ${message}`);
        roomBroadcasts++;
      }
    }
  }
  if (toBuzz) {
    postBuzz({
      kind: 'post',
      actor: officialUser(),
      icon: '📢',
      headline: `[Official] ${message}`,
      detail: `Platform announcement by @${req.user.username}`,
    });
  }
  try {
    db.prepare('INSERT INTO announcements (title, body, icon, created_by) VALUES (?, ?, ?, ?)')
      .run('📢 OFFICIAL ANNOUNCEMENT', message, '📢', `@${req.user.username}`);
  } catch {}
  logAudit(req.user, 'broadcast', toBuzz ? 'Alerts/Rooms/Buzz' : 'Alerts/Rooms', message.slice(0, 120));
  res.json({ ok: true, alertCount, roomBroadcasts, toBuzz });
});

// --- Buzz & Social Feed Moderation ------------------------------------------
adminRouter.get('/buzz', authRequired, requirePerm('content.moderate'), (req, res) => {
  const kind = String(req.query.kind || '').trim();
  const q = `%${String(req.query.q || '').trim().replace(/[%_]/g, '')}%`;
  let sql = `SELECT b.*, u.username AS actor_name, u.role AS actor_role
             FROM buzz_feed b LEFT JOIN users u ON u.id = b.actor_id
             WHERE (b.headline LIKE ? OR b.detail LIKE ? OR COALESCE(u.username,'') LIKE ?)`;
  const params = [q, q, q];
  if (kind && kind !== 'all') { sql += ' AND b.kind = ?'; params.push(kind); }
  sql += ' ORDER BY b.id DESC LIMIT 100';
  res.json({ items: db.prepare(sql).all(...params) });
});

adminRouter.post('/buzz', authRequired, requirePerm('broadcast'), (req, res) => {
  const headline = String(req.body?.headline || '').trim().slice(0, 200);
  const detail = String(req.body?.detail || '').trim().slice(0, 2000);
  const icon = String(req.body?.icon || '📢').trim().slice(0, 8) || '📢';
  // Optional picture: only a file this server already hosts (no external URLs).
  const imageUrl = /^\/(img|uploads)\/[\w./-]{1,200}$/.test(String(req.body?.imageUrl || '')) && !String(req.body.imageUrl).includes('..') ? String(req.body.imageUrl) : '';
  if (!headline) return res.status(400).json({ error: 'Headline is required' });
  const item = postBuzz({ kind: 'post', actor: officialUser(), icon, headline, detail, imageUrl });
  logAudit(req.user, 'buzz:post', `#${item?.id || ''}`, headline.slice(0, 100));
  res.json({ ok: true, item });
});

adminRouter.delete('/buzz/:id', authRequired, requirePerm('content.moderate'), (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id, headline FROM buzz_feed WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Buzz post not found' });
  deleteBuzzPost(id, req.user);
  logAudit(req.user, 'buzz:delete', `#${id}`, row.headline?.slice(0, 100) || '');
  res.json({ ok: true });
});

// --- Reported posts & comments ------------------------------------------------
// ── Game Lounge overview + confession moderation
adminRouter.get('/lounge', authRequired, requirePerm('content.moderate'), (req, res) => {
  const n = (sql) => { try { return db.prepare(sql).get()?.c ?? 0; } catch { return 0; } };
  res.json({
    stats: {
      clans: n('SELECT COUNT(*) c FROM clans'), referrals: n('SELECT COUNT(*) c FROM referrals'),
      premiumPass: n("SELECT COUNT(*) c FROM pass_progress WHERE premium = 1"), luckyTickets: n('SELECT COUNT(*) c FROM lucky_tickets'),
      confessions: n("SELECT COUNT(*) c FROM confessions WHERE status = 'ok'"), confessionsRemoved: n("SELECT COUNT(*) c FROM confessions WHERE status = 'removed'"),
      collectiblesMinted: n('SELECT COUNT(*) c FROM collectibles'), collectiblesListed: n('SELECT COUNT(*) c FROM collectibles WHERE list_price > 0'),
      customStickers: n('SELECT COUNT(*) c FROM custom_stickers'), videoPosts: n("SELECT COUNT(*) c FROM buzz_feed WHERE video_url != ''"),
      duelGames: n("SELECT COALESCE(SUM(games),0) c FROM game_stats WHERE game LIKE 'duel_%'"), cityRooms: n("SELECT COUNT(*) c FROM rooms WHERE slug LIKE 'city-%'"),
    },
    confessions: db.prepare("SELECT c.id, c.text, c.hearts, c.status, c.created_at, u.username AS author, (SELECT COUNT(*) FROM confession_reports r WHERE r.confession_id = c.id) AS reports FROM confessions c LEFT JOIN users u ON u.id = c.author_id ORDER BY c.id DESC LIMIT 60").all(),
    market: db.prepare("SELECT c.id, c.series, c.serial, c.list_price, u.username AS owner FROM collectibles c JOIN users u ON u.id = c.owner_id WHERE c.list_price > 0 ORDER BY c.list_price DESC LIMIT 30").all(),
  });
});
adminRouter.post('/lounge/confessions/:id', authRequired, requirePerm('content.moderate'), (req, res) => {
  const st = req.body?.status === 'ok' ? 'ok' : 'removed';
  db.prepare('UPDATE confessions SET status = ? WHERE id = ?').run(st, Number(req.params.id));
  logAudit(req.user, `confession:${st}`, `#${req.params.id}`, '');
  res.json({ ok: true });
});

adminRouter.get('/reports', authRequired, requirePerm('content.moderate'), (req, res) => {
  const status = ['open', 'removed', 'dismissed'].includes(req.query.status) ? req.query.status : 'open';
  res.json({ reports: listReports(status) });
});
adminRouter.post('/reports/:id/resolve', authRequired, requirePerm('content.moderate'), (req, res) => {
  const action = req.body?.action === 'remove' ? 'remove' : 'dismiss';
  const r = resolveReport(Number(req.params.id), action, req.user);
  if (r.error) return res.status(r.status || 400).json({ error: r.error });
  logAudit(req.user, `report:${action}`, `#${req.params.id}`, '');
  res.json({ ok: true });
});

// --- Live Chat Messages Moderation ------------------------------------------
adminRouter.get('/messages', authRequired, requirePerm('content.moderate'), (req, res) => {
  const q = `%${String(req.query.q || '').trim().replace(/[%_]/g, '')}%`;
  const roomId = Number(req.query.roomId) || 0;
  let sql = `SELECT m.id, m.room_id, m.user_id, m.content, m.is_deleted, m.is_action, m.created_at,
                    u.username, u.role, u.is_bot, r.name AS room_name
             FROM messages m
             JOIN rooms r ON r.id = m.room_id
             LEFT JOIN users u ON u.id = m.user_id
             WHERE r.slug NOT LIKE 'dm-%' AND m.is_deleted = 0
               AND (m.content LIKE ? OR COALESCE(u.username,'') LIKE ? OR r.name LIKE ?)`;
  const params = [q, q, q];
  if (roomId > 0) { sql += ' AND m.room_id = ?'; params.push(roomId); }
  sql += ' ORDER BY m.id DESC LIMIT 120';
  const rooms = db.prepare("SELECT id, name, icon FROM rooms WHERE slug NOT LIKE 'dm-%' ORDER BY is_system DESC, id ASC").all();
  res.json({ messages: db.prepare(sql).all(...params), rooms });
});

adminRouter.delete('/messages/:id', authRequired, requirePerm('content.moderate'), (req, res) => {
  const id = Number(req.params.id);
  const m = db.prepare('SELECT m.id, m.room_id, m.content, u.username FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = ?').get(id);
  if (!m) return res.status(404).json({ error: 'Message not found' });
  db.prepare('UPDATE messages SET is_deleted = 1, content = "" WHERE id = ?').run(id);
  io?.to(`room:${m.room_id}`).emit('message:deleted', { id: m.id, roomId: m.room_id });
  logAudit(req.user, 'msg:delete', `#${id} (@${m.username || 'unknown'})`, String(m.content || '').slice(0, 80));
  res.json({ ok: true });
});

adminRouter.post('/messages/purge', authRequired, requirePerm('content.moderate'), (req, res) => {
  const username = String(req.body?.username || '').trim().replace(/^@/, '').toLowerCase();
  const roomId = Number(req.body?.roomId) || 0;
  const u = db.prepare('SELECT id, username FROM users WHERE username = ? COLLATE NOCASE').get(username);
  if (!u) return res.status(404).json({ error: `User @${username} not found` });
  let info;
  if (roomId > 0) {
    info = db.prepare('UPDATE messages SET is_deleted = 1, content = "" WHERE user_id = ? AND room_id = ? AND is_deleted = 0').run(u.id, roomId);
    io?.to(`room:${roomId}`).emit('room:purge', { roomId, userId: u.id });
  } else {
    const affectedRooms = db.prepare('SELECT DISTINCT room_id FROM messages WHERE user_id = ? AND is_deleted = 0').all(u.id);
    info = db.prepare('UPDATE messages SET is_deleted = 1, content = "" WHERE user_id = ? AND is_deleted = 0').run(u.id);
    for (const r of affectedRooms) io?.to(`room:${r.room_id}`).emit('room:purge', { roomId: r.room_id, userId: u.id });
  }
  logAudit(req.user, 'msg:purge', `@${u.username}`, `${info.changes} messages purged`);
  res.json({ ok: true, deleted: info.changes });
});

// --- Moderation Center (Bans, Mutes & AutoMod) ------------------------------
adminRouter.get('/moderation', authRequired, requirePerm('content.moderate'), (_req, res) => {
  const banned = db.prepare('SELECT id, username, email, role, level, ban_reason, created_at FROM users WHERE is_banned = 1 ORDER BY id DESC LIMIT 100').all();
  const muted = db.prepare(`
    SELECT rm.room_id, rm.user_id, rm.muted_until, u.username, u.role, r.name AS room_name
    FROM room_members rm
    JOIN users u ON u.id = rm.user_id
    JOIN rooms r ON r.id = rm.room_id
    WHERE rm.is_muted = 1 AND (rm.muted_until IS NULL OR rm.muted_until > datetime('now'))
    ORDER BY rm.muted_until DESC LIMIT 100
  `).all();
  res.json({
    banned,
    muted,
    automodEnabled: getSetting('automod_enabled', '1') === '1',
  });
});

adminRouter.post('/moderation/unmute', authRequired, requirePerm('content.moderate'), (req, res) => {
  const roomId = Number(req.body?.roomId);
  const userId = Number(req.body?.userId);
  if (!roomId || !userId) return res.status(400).json({ error: 'roomId and userId required' });
  db.prepare('UPDATE room_members SET is_muted = 0, muted_until = NULL WHERE room_id = ? AND user_id = ?').run(roomId, userId);
  const u = db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
  logAudit(req.user, 'user:unmute', `@${u?.username || userId}`, `room #${roomId}`);
  res.json({ ok: true });
});

// --- Trust & safety: one queue, warnings and suspensions, blocked words, live video ----------
const failed = (res, r) => res.status(r.status || 400).json({ error: r.error });

adminRouter.get('/queue', authRequired, requirePerm('content.moderate'), (req, res) => {
  if (req.query.view === 'history') return res.json({ history: history() });
  res.json({ items: queue() });
});

adminRouter.post('/queue/resolve', authRequired, requirePerm('content.moderate'), (req, res) => {
  const { kind, targetId, action, reason, hours } = req.body || {};
  const r = resolveTarget(req.user, { kind: String(kind), targetId: Number(targetId), action, reason, hours }, can(req.user, 'users.ban'));
  if (r.error) return failed(res, r);
  logAudit(req.user, `report:${action}`, `${kind} #${Number(targetId)}`, String(reason || '').slice(0, 80));
  res.json({ ok: true });
});

// What is waiting right now, for the sidebar badge and the dashboard.
adminRouter.get('/attention', authRequired, requirePerm('content.moderate'), (_req, res) => {
  const n = (sql) => { try { return db.prepare(sql).get().c; } catch { return 0; } };
  res.json({
    reports: n("SELECT COUNT(*) c FROM (SELECT 1 FROM content_reports WHERE status = 'open' GROUP BY kind, target_id)"),
    confessions: n("SELECT COUNT(DISTINCT c.id) c FROM confessions c JOIN confession_reports r ON r.confession_id = c.id WHERE c.status = 'ok'"),
    lives: adminLives().length,
    suspended: n('SELECT COUNT(*) c FROM users WHERE is_banned = 1 AND banned_until IS NOT NULL'),
    appeals: n("SELECT COUNT(*) c FROM appeals WHERE status = 'open'"),
    support: n("SELECT COUNT(*) c FROM support_tickets WHERE status = 'open'"),
    deletions: n('SELECT COUNT(*) c FROM deletion_requests'),
  });
});

adminRouter.get('/users/:id/record', authRequired, requirePerm('content.moderate'), (req, res) => {
  res.json(userRecord(Number(req.params.id)));
});

adminRouter.post('/users/:id/sanction', authRequired, requirePerm('content.moderate'), (req, res) => {
  const { kind, reason, hours } = req.body || {};
  if (['suspend', 'ban', 'unban'].includes(kind) && !can(req.user, 'users.ban')) return res.status(403).json({ error: 'You are not allowed to suspend or ban.' });
  const r = sanction(req.user, Number(req.params.id), { kind, reason, hours });
  if (r.error) return failed(res, r);
  logAudit(req.user, `user:${kind}`, `@${r.username}`, `${kind === 'suspend' ? `${hours}h ` : ''}${String(reason || '').slice(0, 80)}`);
  res.json({ ok: true });
});

adminRouter.get('/automod/words', authRequired, requirePerm('content.moderate'), (_req, res) => res.json({ words: blockedWords() }));

adminRouter.put('/automod/words', authRequired, requirePerm('content.moderate'), (req, res) => {
  const words = saveBlockedWords(req.body?.words);
  logAudit(req.user, 'automod:words', 'blocked list', `${words.length} words`);
  res.json({ words });
});

adminRouter.get('/lives', authRequired, requirePerm('content.moderate'), (_req, res) => res.json({ lives: adminLives() }));

adminRouter.post('/lives/:id/end', authRequired, requirePerm('content.moderate'), (req, res) => {
  const host = adminEndLive(io, req.params.id);
  if (!host) return res.status(404).json({ error: 'That live has already ended.' });
  logAudit(req.user, 'live:end', `@${host.username}`, '');
  res.json({ ok: true });
});

adminRouter.post('/messages/bulk-delete', authRequired, requirePerm('content.moderate'), (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter((x) => x > 0).slice(0, 200);
  let deleted = 0;
  for (const id of ids) {
    const m = db.prepare('SELECT id, room_id FROM messages WHERE id = ? AND is_deleted = 0').get(id);
    if (!m) continue;
    db.prepare("UPDATE messages SET is_deleted = 1, content = '' WHERE id = ?").run(id);
    io?.to(`room:${m.room_id}`).emit('message:deleted', { id: m.id, roomId: m.room_id });
    deleted++;
  }
  logAudit(req.user, 'msg:bulk-delete', `${deleted} messages`, '');
  res.json({ ok: true, deleted });
});

// --- Rewards Analytics & Bulk Coin Drop -------------------------------------
adminRouter.get('/rewards-stats', authRequired, requirePerm('panel.view'), (_req, res) => {
  const todaySum = db.prepare("SELECT COALESCE(SUM(amount),0) s, COUNT(*) c FROM daily_claims WHERE claim_date = date('now')").get();
  const allTimeSum = db.prepare('SELECT COALESCE(SUM(amount),0) s, COUNT(*) c FROM daily_claims').get();
  const spinsToday = db.prepare("SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM daily_claims WHERE claim_date = date('now') AND reward_type = 'lucky_spin'").get();
  const recent = db.prepare(`
    SELECT dc.id, dc.claim_date, dc.reward_type, dc.amount, dc.created_at, u.username
    FROM daily_claims dc LEFT JOIN users u ON u.id = dc.user_id
    ORDER BY dc.id DESC LIMIT 60
  `).all();
  res.json({
    todayCoins: todaySum.s || 0,
    todayClaims: todaySum.c || 0,
    allTimeCoins: allTimeSum.s || 0,
    allTimeClaims: allTimeSum.c || 0,
    spinsTodayCount: spinsToday.c || 0,
    spinsTodayCoins: spinsToday.s || 0,
    recent,
  });
});

adminRouter.post('/bulk-credit', authRequired, requirePerm('users.credit'), (req, res) => {
  const amount = Math.floor(Number(req.body?.amount) || 0);
  const scope = req.body?.scope === 'all' ? 'all' : 'online';
  const reason = String(req.body?.reason || 'Special Admin Coin Drop').trim().slice(0, 120);
  if (amount < 1 || amount > 5_000_000) {
    return res.status(400).json({ error: 'Amount must be between 1 and 5,000,000 coins' });
  }
  const people = scope === 'online' ? onlineUserIds().length : db.prepare('SELECT COUNT(*) c FROM users WHERE is_bot = 0 AND is_banned = 0').get().c;
  const total = people * amount;
  const summary = `coin drop ${amount.toLocaleString()} × ${people} (${scope}) — ${reason}`;
  if (needsSecond(req.user, total)) {
    logAudit(req.user, 'economy:bulk-requested', scope, summary);
    return res.json(requestApproval(req.user, 'bulk', { amount, scope, reason }, summary));
  }
  const count = bulkCredit({ amount, scope, reason });
  logAudit(req.user, 'economy:bulk-drop', `${scope} (${count} users)`, `+${amount.toLocaleString()} coins — ${reason}`);
  return res.json({ ok: true, count, amount, totalDistributed: count * amount });
});

// --- Dual approval ------------------------------------------------------------
adminRouter.get('/approvals', authRequired, requirePerm('users.credit'), (req, res) => res.json({ items: listApprovals(), over: approvalThreshold(), me: req.user.id }));
adminRouter.post('/approvals/threshold', authRequired, superAdminOnly, (req, res) => {
  const over = Math.max(0, Math.min(1e9, Math.floor(Number(req.body?.over) || 0)));
  setSetting('dual_approval_over', over);
  logAudit(req.user, 'approval:threshold', String(over), '');
  res.json({ ok: true, over });
});
adminRouter.post('/approvals/:id', authRequired, requirePerm('users.credit'), (req, res) => {
  const out = decideApproval(req.user, Number(req.params.id), !!req.body?.approve);
  if (out.error) return res.status(out.status).json({ error: out.error });
  logAudit(req.user, req.body?.approve ? 'approval:approved' : 'approval:rejected', String(req.params.id), out.summary);
  return res.json(out);
});

// A lost phone: the super admin clears someone else's two-step sign-in.
adminRouter.post('/users/:id/reset-2fa', authRequired, superAdminOnly, (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'Use your recovery codes for your own account.' });
  resetTotp(Number(req.params.id));
  logAudit(req.user, '2fa:reset', String(req.params.id), '');
  return res.json({ ok: true });
});

// --- Audit Trail ------------------------------------------------------------
adminRouter.get('/audit', authRequired, requirePerm('panel.view'), (_req, res) => {
  const logs = db.prepare('SELECT * FROM admin_audit_logs ORDER BY id DESC LIMIT 150').all();
  res.json({ logs });
});

// --- System Health & Diagnostics --------------------------------------------
adminRouter.get('/system', authRequired, requirePerm('panel.view'), (_req, res) => {
  let dbBytes = 0;
  try { dbBytes = fs.statSync(config.dbPath).size; } catch {}
  const mem = process.memoryUsage();
  const counts = {
    users: db.prepare('SELECT COUNT(*) c FROM users WHERE is_bot = 0').get().c,
    rooms: db.prepare("SELECT COUNT(*) c FROM rooms WHERE slug NOT LIKE 'dm-%'").get().c,
    messages: db.prepare('SELECT COUNT(*) c FROM messages').get().c,
    buzz: db.prepare('SELECT COUNT(*) c FROM buzz_feed').get().c,
    gifts: db.prepare('SELECT COUNT(*) c FROM gifts').get().c,
    dailyClaims: db.prepare('SELECT COUNT(*) c FROM daily_claims').get().c,
    auditLogs: db.prepare('SELECT COUNT(*) c FROM admin_audit_logs').get().c,
    chatBots: db.prepare('SELECT COUNT(*) c FROM chat_bots').get().c,
  };
  res.json({
    nodeVersion: process.version,
    platform: process.platform,
    uptimeSec: Math.floor(process.uptime()),
    rssMb: Math.round(mem.rss / 1048576),
    heapUsedMb: Math.round(mem.heapUsed / 1048576),
    heapTotalMb: Math.round(mem.heapTotal / 1048576),
    dbSizeMb: Number((dbBytes / 1048576).toFixed(2)),
    onlineUsers: onlineUserIds().length,
    sockets: io?.engine?.clientsCount || 0,
    activeGames: getActiveGamesSummary().length,
    counts,
  });
});

// --- Platform Settings ------------------------------------------------------
const SECRET_KEYS = new Set(['smtp_pass_enc']);
const safeSettings = () => Object.fromEntries(Object.entries(getAllSettings()).filter(([k]) => !SECRET_KEYS.has(k)));
adminRouter.get('/settings', authRequired, requirePerm('panel.view'), (req, res) => {
  res.json({ settings: safeSettings() });
});

// Email (SMTP) + sign-up security settings. The SMTP password is write-only.
adminRouter.get('/email-settings', authRequired, requirePerm('settings.edit'), (req, res) => {
  res.json({ settings: publicSmtpSettings(), ready: smtpReady() });
});
adminRouter.put('/email-settings', authRequired, requirePerm('settings.edit'), (req, res) => {
  const errors = saveAuthSettings(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors[0] });
  logAudit(req.user, 'settings:email', 'Email & sign-up security', Object.keys(req.body || {}).filter((k) => k !== 'smtp_pass').join(', '));
  res.json({ settings: publicSmtpSettings(), ready: smtpReady() });
});
adminRouter.post('/email-test', authRequired, requirePerm('settings.edit'), async (req, res) => {
  const to = String(req.body?.to || req.user.email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return res.status(400).json({ error: 'Enter a valid recipient email' });
  try {
    const mail = otpEmail({ code: '123456', purpose: 'register', minutes: 10, name: getSetting('platform_name', 'mivoo') });
    await sendMail({ to, ...mail, subject: 'Test email from your mivoo server' });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: `Send failed: ${e.message}` }); }
});

adminRouter.patch('/settings', authRequired, requirePerm('settings.edit'), (req, res) => {
  const allowed = [
    'platform_name', 'welcome_message', 'registration_open',
    'xp_per_message', 'daily_reward_xp', 'lowcard_commission_pct', 'lowcard_default_bet',
    'automod_enabled', 'level_to_create_room', 'level_to_private_room', 'p2p_daily_limit',
  ];
  for (const key of allowed) {
    if (key in (req.body || {})) setSetting(key, req.body[key]);
  }
  logAudit(req.user, 'settings:update', 'Platform Settings', Object.keys(req.body || {}).join(', '));
  res.json({ settings: safeSettings() });
});

// Role badges and name colours, pushed live to every open app.
adminRouter.put('/role-styles/:tier', authRequired, requirePerm('settings.edit'), (req, res) => {
  const out = saveRoleStyle(req.params.tier, req.body || {});
  if (out.error) return res.status(400).json(out);
  io?.emit('styles:update', out.styles);
  logAudit(req.user, 'badges:update', req.params.tier, Object.keys(req.body || {}).join(', '));
  res.json(out);
});

// --- Full Credit Accounting -------------------------------------------------
adminRouter.get('/credit-history', authRequired, requirePerm('users.credit'), (req, res) => {
  const q = `%${(req.query.q || '').replace(/[%_]/g, '')}%`;
  const ledger = db
    .prepare(
      `SELECT l.id, l.amount, l.reason, l.created_at, u.username
       FROM credit_log l LEFT JOIN users u ON u.id = l.user_id
       WHERE (? = '%%' OR u.username LIKE ? OR l.reason LIKE ?)
       ORDER BY l.id DESC LIMIT 200`
    )
    .all(q, q, q);

  const sum = (sql) => db.prepare(sql).get().s;
  const summary = {
    circulation: sum('SELECT COALESCE(SUM(mik_credit),0) s FROM users WHERE is_bot = 0'),
    transferred: sum("SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE title = 'mikCredit transfer'"),
    giftsVolume: sum('SELECT COALESCE(SUM(price),0) s FROM gifts'),
    gameCommission: Number(getSetting('lowcard_commission_total', 0)),
    totalLogEntries: db.prepare('SELECT COUNT(*) s FROM credit_log').get().s,
  };
  res.json({ ledger, summary });
});

// --- 24/7 Community Bot Army Manager (5,000 Bots) ---------------------------
adminRouter.get('/bots', authRequired, requirePerm('panel.view'), (req, res) => {
  const q = String(req.query.q || '').trim().replace(/[%_]/g, '');
  const roomId = req.query.roomId ? Number(req.query.roomId) : null;
  const status = String(req.query.status || 'all');
  const lang = String(req.query.lang || 'all');
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 40));
  const offset = (page - 1) * limit;

  const where = [];
  const params = [];
  if (q) {
    where.push('(b.username LIKE ? OR b.bio LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  if (roomId) {
    where.push('b.room_id = ?');
    params.push(roomId);
  }
  if (status === 'active') where.push('b.is_active = 1');
  else if (status === 'paused') where.push('b.is_active = 0');
  if (['ne', 'en', 'both'].includes(lang)) {
    where.push('b.lang = ?');
    params.push(lang);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalFiltered = db.prepare(`SELECT COUNT(*) AS c FROM chat_bots b ${clause}`).get(...params)?.c || 0;
  const bots = db
    .prepare(
      `SELECT b.*, r.name AS room_name, r.icon AS room_icon
       FROM chat_bots b
       LEFT JOIN rooms r ON r.id = b.room_id
       ${clause}
       ORDER BY b.messages_sent DESC, b.id ASC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const rooms = db.prepare(`
    SELECT r.id, r.name, r.icon, r.slug,
           (SELECT COUNT(*) FROM chat_bots b WHERE b.room_id = r.id AND b.is_active = 1) AS active_bots,
           (SELECT COUNT(*) FROM chat_bots b WHERE b.room_id = r.id) AS total_bots
    FROM rooms r
    WHERE r.is_private = 0 AND r.slug NOT LIKE 'dm-%'
    ORDER BY r.is_system DESC, r.id ASC
  `).all();

  const rules = getRoomRules();
  for (const r of rooms) r.rule = rules[r.id] || {};

  res.json({
    summary: getBotStatsSummary(),
    rooms,
    bots,
    giftsCatalog: listAdminGifts().filter((g) => g.isActive),
    pagination: { page, limit, total: totalFiltered, pages: Math.max(1, Math.ceil(totalFiltered / limit)) },
  });
});

adminRouter.patch('/bots/config', authRequired, requirePerm('bots.manage'), (req, res) => {
  const cfg = updateBotConfig(req.body || {});
  broadcastAllRoomCounts();
  logAudit(req.user, 'bots:config', 'Bot Engine', `enabled=${cfg.enabled}, lang=${cfg.languageMode}, interval=${cfg.intervalMs}ms, welcome=${cfg.welcomeEnabled}, games=${cfg.gamesEnabled}, gifts=${cfg.giftsEnabled}`);
  res.json({ ok: true, config: cfg, summary: getBotStatsSummary() });
});

adminRouter.post('/bots/online', authRequired, requirePerm('bots.manage'), (req, res) => {
  const count = Number(req.body?.count);
  if (!Number.isFinite(count) || count < 0) return res.status(400).json({ error: 'Enter how many bots should be online' });
  const online = setOnlineBots(count);
  logAudit(req.user, 'bots:online', `${online} bots`, 'Set online bot count');
  res.json({ ok: true, online, summary: getBotStatsSummary() });
});

adminRouter.post('/bots/room-set', authRequired, requirePerm('bots.manage'), (req, res) => {
  const body = req.body || {};
  const room = db.prepare("SELECT id, name FROM rooms WHERE id = ? AND is_private = 0 AND slug NOT LIKE 'dm-%'").get(Number(body.roomId));
  if (!room) return res.status(404).json({ error: 'Public room not found' });
  setRoomRule(room.id, body);
  let count;
  if (body.count !== undefined && body.count !== '') count = setRoomBotCount(room.id, body.count);
  logAudit(req.user, 'bots:room-set', room.name, JSON.stringify({ count, silent: body.silent, noGames: body.noGames, hold: body.hold }));
  res.json({ ok: true, roomName: room.name, count, rule: getRoomRules()[room.id] || {} });
});

// --- Admin Testing Lab & Fine-Grained Bot Room Controls ---------------------
adminRouter.post('/bots/room-enter', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { roomId, count = 10, announce = true } = req.body || {};
  const result = enterBotsToRoom(roomId, count, announce !== false);
  if (result.error) return res.status(400).json(result);
  logAudit(req.user, 'bots:room-enter', result.roomName, `+${result.entered} bots entered`);
  res.json({ ...result, summary: getBotStatsSummary() });
});

adminRouter.post('/bots/room-remove', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { roomId, count = 10, all = false, announce = true } = req.body || {};
  const result = removeBotsFromRoom(roomId, count, !!all, announce !== false);
  if (result.error) return res.status(400).json(result);
  logAudit(req.user, 'bots:room-remove', result.roomName, `-${result.removed} bots removed`);
  res.json({ ...result, summary: getBotStatsSummary() });
});

adminRouter.post('/bots/send-text', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { roomId, text, botId, withTyping = true } = req.body || {};
  const rid = Number(roomId);
  const clean = String(text || '').trim().slice(0, 500);
  if (!rid || !clean) return res.status(400).json({ error: 'Room and message text are required' });
  const bot = botId
    ? db.prepare('SELECT * FROM chat_bots WHERE id = ?').get(Number(botId))
    : db.prepare('SELECT * FROM chat_bots WHERE room_id = ? AND is_active = 1 ORDER BY RANDOM() LIMIT 1').get(rid)
      || db.prepare('SELECT * FROM chat_bots WHERE is_active = 1 ORDER BY RANDOM() LIMIT 1').get();
  if (!bot) return res.status(404).json({ error: 'No active bot found' });
  try { bot._avatarObj = JSON.parse(bot.avatar || '{}'); } catch { bot._avatarObj = {}; }
  if (withTyping) emitBotMessageWithTyping(bot, rid, clean);
  else emitBotMessage(bot, rid, clean);
  logAudit(req.user, 'bots:send-text', `@${bot.username}`, `room #${rid}: ${clean.slice(0, 60)}`);
  res.json({ ok: true, bot: bot.username });
});

adminRouter.post('/bots/flood', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { roomId, count = 20, text = '', intervalMs = 200, botId = null } = req.body || {};
  const result = floodRoomText({ roomId, count, text, intervalMs, botId });
  if (result.error) return res.status(400).json(result);
  logAudit(req.user, 'bots:flood', `room #${roomId}`, `${result.scheduled} msgs every ${result.intervalMs}ms`);
  res.json(result);
});

adminRouter.post('/bots/flood-stop', authRequired, requirePerm('bots.manage'), (req, res) => {
  const stopped = stopRoomFlood(req.body?.roomId || null);
  logAudit(req.user, 'bots:flood-stop', req.body?.roomId ? `room #${req.body.roomId}` : 'All rooms', `stopped ${stopped}`);
  res.json({ ok: true, stopped });
});

adminRouter.post('/bots/play-game', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { roomId, game = 'lowcard', count = 4, bet = 50 } = req.body || {};
  const result = makeBotsPlayGame({ roomId, game, count, bet });
  if (result.error) return res.status(400).json(result);
  logAudit(req.user, 'bots:play-game', `${game} in room #${roomId}`, `${result.players} bots, bet ${bet}`);
  res.json(result);
});

adminRouter.post('/bots/send-gift', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { roomId, count = 3, giftCode = '', targetUsername = '', message = '' } = req.body || {};
  const result = makeBotsSendGifts({ roomId, count, giftCode, targetUsername, message });
  if (result.error) return res.status(400).json(result);
  logAudit(req.user, 'bots:send-gift', `room #${roomId}`, `${result.scheduled} gifts${targetUsername ? ` to @${targetUsername}` : ''}`);
  res.json(result);
});

adminRouter.post('/bots/convo', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { roomId, lang = null } = req.body || {};
  const ok = startConversationInRoom(roomId, lang, true);
  if (!ok) return res.status(400).json({ error: 'Need at least 2 active bots in an unlocked room (or wait for current thread to finish)' });
  logAudit(req.user, 'bots:convo', `room #${roomId}`, lang || 'mixed');
  res.json({ ok: true });
});

adminRouter.post('/bots/bulk', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { action, count, roomId } = req.body || {};
  if (action === 'activate_all') {
    const info = db.prepare('UPDATE chat_bots SET is_active = 1').run();
    reloadBotCache();
    broadcastAllRoomCounts();
    logAudit(req.user, 'bots:activate-all', `${info.changes} bots`, 'Activated all community bots');
    return res.json({ ok: true, affected: info.changes, summary: getBotStatsSummary() });
  }
  if (action === 'pause_all') {
    const info = db.prepare('UPDATE chat_bots SET is_active = 0').run();
    reloadBotCache();
    broadcastAllRoomCounts();
    logAudit(req.user, 'bots:pause-all', `${info.changes} bots`, 'Paused all community bots');
    return res.json({ ok: true, affected: info.changes, summary: getBotStatsSummary() });
  }
  if (action === 'spawn') {
    const n = Math.max(1, Math.min(5000, Number(count) || 100));
    const created = spawnRandomBots(n, roomId || null);
    broadcastAllRoomCounts();
    logAudit(req.user, 'bots:spawn', `+${created} bots`, roomId ? `room #${roomId}` : 'distributed across rooms');
    return res.json({ ok: true, created, summary: getBotStatsSummary() });
  }
  if (action === 'rebalance') {
    const moved = rebalanceBotsAcrossRooms();
    logAudit(req.user, 'bots:rebalance', `${moved} bots`, 'Redistributed across public rooms');
    return res.json({ ok: true, moved, summary: getBotStatsSummary() });
  }
  if (action === 'move_room') {
    const rid = Number(roomId);
    const n = Math.max(1, Math.min(5000, Number(count) || 100));
    const room = db.prepare("SELECT id, name FROM rooms WHERE id = ? AND is_private = 0 AND slug NOT LIKE 'dm-%'").get(rid);
    if (!room) return res.status(404).json({ error: 'Public room not found' });
    const ids = db.prepare('SELECT id FROM chat_bots WHERE room_id IS NULL OR room_id != ? ORDER BY RANDOM() LIMIT ?').all(rid, n).map((r) => r.id);
    if (ids.length) {
      const upd = db.prepare('UPDATE chat_bots SET room_id = ?, is_active = 1 WHERE id = ?');
      const tx = db.transaction(() => { for (const id of ids) upd.run(rid, id); });
      tx();
      reloadBotCache();
      broadcastAllRoomCounts();
    }
    logAudit(req.user, 'bots:move-room', room.name, `Moved ${ids.length} bots`);
    return res.json({ ok: true, moved: ids.length, summary: getBotStatsSummary() });
  }
  if (action === 'trigger_wave') {
    const sent = triggerBotWave(roomId || null, Math.min(10, Number(count) || 4));
    logAudit(req.user, 'bots:wave', roomId ? `room #${roomId}` : 'All rooms', `${sent} live messages triggered`);
    return res.json({ ok: true, sent });
  }
  if (action === 'delete_paused') {
    const info = db.prepare('DELETE FROM chat_bots WHERE is_active = 0').run();
    reloadBotCache();
    broadcastAllRoomCounts();
    logAudit(req.user, 'bots:delete-paused', `${info.changes} bots`, 'Removed paused bots');
    return res.json({ ok: true, deleted: info.changes, summary: getBotStatsSummary() });
  }
  return res.status(400).json({ error: 'Unknown bulk action' });
});

adminRouter.post('/bots', authRequired, requirePerm('bots.manage'), (req, res) => {
  const { username, displayName, roomId, lang = 'both', personality = 'friendly', level = 5, bio = '' } = req.body || {};
  const clean = String(username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!/^[a-z0-9_]{4,20}$/.test(clean)) {
    return res.status(400).json({ error: 'Username must be 4-20 lowercase letters, numbers, or _' });
  }
  if (db.prepare('SELECT 1 FROM chat_bots WHERE username = ?').get(clean) || db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE').get(clean)) {
    return res.status(409).json({ error: 'Username already taken' });
  }
  const rid = Number(roomId) || db.prepare("SELECT id FROM rooms WHERE is_private = 0 AND slug NOT LIKE 'dm-%' ORDER BY id LIMIT 1").get()?.id || null;
  const avatar = JSON.stringify({ type: 'initials', value: clean.slice(0, 2).toUpperCase(), bg: '#00a6e8' });
  const info = db.prepare(`
    INSERT INTO chat_bots (username, display_name, avatar, level, bio, country, lang, personality, room_id, is_active)
    VALUES (?, ?, ?, ?, ?, 'NP', ?, ?, ?, 1)
  `).run(clean, String(displayName || clean).trim().slice(0, 24), avatar, Math.max(1, Math.min(99, Number(level) || 5)), String(bio || '').slice(0, 140), ['ne', 'en', 'both'].includes(lang) ? lang : 'both', String(personality || 'friendly').slice(0, 20), rid);
  reloadBotCache();
  broadcastAllRoomCounts();
  logAudit(req.user, 'bots:create', `@${clean}`, `room #${rid}`);
  const bot = db.prepare('SELECT * FROM chat_bots WHERE id = ?').get(info.lastInsertRowid);
  res.json({ ok: true, bot });
});

adminRouter.patch('/bots/:id', authRequired, requirePerm('bots.manage'), (req, res) => {
  const id = Number(req.params.id);
  const bot = db.prepare('SELECT * FROM chat_bots WHERE id = ?').get(id);
  if (!bot) return res.status(404).json({ error: 'Bot not found' });
  const { username, displayName, roomId, lang, personality, level, bio, isActive, isSilent } = req.body || {};
  let nextUsername = bot.username;
  if (username !== undefined) {
    const clean = String(username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!/^[a-z0-9_]{4,20}$/.test(clean)) return res.status(400).json({ error: 'Invalid username' });
    if (clean !== bot.username && (db.prepare('SELECT 1 FROM chat_bots WHERE username = ? AND id != ?').get(clean, id) || db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE').get(clean))) {
      return res.status(409).json({ error: 'Username already taken' });
    }
    nextUsername = clean;
  }
  db.prepare(`
    UPDATE chat_bots
    SET username = ?, display_name = ?, room_id = ?, lang = ?, personality = ?, level = ?, bio = ?, is_active = ?
    WHERE id = ?
  `).run(
    nextUsername,
    displayName !== undefined ? String(displayName).trim().slice(0, 24) : bot.display_name,
    roomId !== undefined ? (Number(roomId) || null) : bot.room_id,
    ['ne', 'en', 'both'].includes(lang) ? lang : bot.lang,
    personality !== undefined ? String(personality).slice(0, 20) : bot.personality,
    level !== undefined ? Math.max(1, Math.min(99, Number(level) || bot.level)) : bot.level,
    bio !== undefined ? String(bio).slice(0, 140) : bot.bio,
    isActive !== undefined ? (isActive ? 1 : 0) : bot.is_active,
    id
  );
  if (isSilent !== undefined) db.prepare('UPDATE chat_bots SET is_silent = ? WHERE id = ?').run(isSilent ? 1 : 0, id);
  reloadBotCache();
  broadcastAllRoomCounts();
  logAudit(req.user, 'bots:update', `@${nextUsername}`, `active=${isActive !== undefined ? !!isActive : !!bot.is_active}`);
  res.json({ ok: true, bot: db.prepare('SELECT * FROM chat_bots WHERE id = ?').get(id) });
});

adminRouter.post('/bots/:id/say', authRequired, requirePerm('bots.manage'), (req, res) => {
  const id = Number(req.params.id);
  const bot = db.prepare('SELECT * FROM chat_bots WHERE id = ?').get(id);
  if (!bot) return res.status(404).json({ error: 'Bot not found' });
  const text = String(req.body?.text || '').trim().slice(0, 500);
  const targetRoomId = Number(req.body?.roomId) || bot.room_id;
  if (!text || !targetRoomId) return res.status(400).json({ error: 'Message and room required' });
  let avatar = {};
  try { avatar = JSON.parse(bot.avatar || '{}'); } catch {}
  bot._avatarObj = avatar;
  emitBotMessage(bot, targetRoomId, text);
  logAudit(req.user, 'bots:say', `@${bot.username}`, `room #${targetRoomId}: ${text.slice(0, 60)}`);
  res.json({ ok: true });
});

adminRouter.delete('/bots/:id', authRequired, requirePerm('bots.manage'), (req, res) => {
  const id = Number(req.params.id);
  const bot = db.prepare('SELECT id, username FROM chat_bots WHERE id = ?').get(id);
  if (!bot) return res.status(404).json({ error: 'Bot not found' });
  db.prepare('DELETE FROM chat_bots WHERE id = ?').run(id);
  reloadBotCache();
  broadcastAllRoomCounts();
  logAudit(req.user, 'bots:delete', `@${bot.username}`, '');
  res.json({ ok: true });
});

// --- Announcements Management (Admin Panel) ---------------------------------
adminRouter.get('/announcements', authRequired, requirePerm('panel.view'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT a.*, u.username AS author_username
       FROM announcements a
       LEFT JOIN users u ON u.id = a.created_by
       ORDER BY a.id DESC
       LIMIT 100`
    )
    .all();
  res.json({ announcements: rows });
});

adminRouter.post('/announcements', authRequired, requirePerm('broadcast'), (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  const icon = String(req.body?.icon || '📢').trim().slice(0, 12) || '📢';
  const notifyUsers = req.body?.notifyUsers !== false;
  if (title.length < 2) return res.status(400).json({ error: 'Announcement title is required (min 2 chars)' });
  if (body.length < 3) return res.status(400).json({ error: 'Announcement message body is required' });

  const info = db
    .prepare('INSERT INTO announcements (title, body, icon, created_by) VALUES (?, ?, ?, ?)')
    .run(title, body, icon, req.user.id);
  const row = db
    .prepare(
      `SELECT a.*, u.username AS author_username
       FROM announcements a
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.id = ?`
    )
    .get(info.lastInsertRowid);

  let notified = 0;
  if (notifyUsers) {
    const users = db.prepare('SELECT id FROM users WHERE is_bot = 0 AND is_banned = 0').all();
    const snippet = body.length > 110 ? `${body.slice(0, 110)}…` : body;
    for (const u of users) {
      pushAlert(u.id, 'announcement', {
        announcementId: row.id,
        title: row.title,
        icon: row.icon,
        message: `${row.icon} ${row.title} — ${snippet}`,
      });
      notified++;
    }
  }
  io?.emit('announcement:new', row);
  logAudit(req.user, 'announcement:create', title, `notified=${notified}`);
  res.status(201).json({ ok: true, announcement: row, notified });
});

adminRouter.patch('/announcements/:id', authRequired, requirePerm('broadcast'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Announcement not found' });
  const title = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 140) : existing.title;
  const body = req.body?.body !== undefined ? String(req.body.body).trim().slice(0, 2000) : existing.body;
  const icon = req.body?.icon !== undefined ? (String(req.body.icon).trim().slice(0, 12) || '📢') : existing.icon;
  if (title.length < 2) return res.status(400).json({ error: 'Title must be at least 2 characters' });
  if (body.length < 3) return res.status(400).json({ error: 'Body must be at least 3 characters' });

  db.prepare('UPDATE announcements SET title = ?, body = ?, icon = ? WHERE id = ?').run(title, body, icon, id);
  const row = db
    .prepare(
      `SELECT a.*, u.username AS author_username
       FROM announcements a
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.id = ?`
    )
    .get(id);
  io?.emit('announcement:updated', row);
  logAudit(req.user, 'announcement:update', title, `id=#${id}`);
  res.json({ ok: true, announcement: row });
});

adminRouter.delete('/announcements/:id', authRequired, requirePerm('broadcast'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Announcement not found' });
  db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
  io?.emit('announcement:deleted', { id });
  logAudit(req.user, 'announcement:delete', existing.title, `id=#${id}`);
  res.json({ ok: true });
});

// --- Audience & Ad-Targeting Intelligence + CSV/JSON Export -----------------
function buildStructuredAudienceRows(query = {}) {
  const allUsers = db.prepare('SELECT * FROM users WHERE is_bot = 0 ORDER BY id DESC').all();
  const msgMap = new Map(
    db.prepare('SELECT user_id, COUNT(*) AS c FROM messages WHERE is_deleted = 0 AND user_id IS NOT NULL GROUP BY user_id').all().map((r) => [r.user_id, r.c])
  );
  const giftSentMap = new Map(
    db.prepare('SELECT sender_id, COUNT(*) AS c, COALESCE(SUM(price),0) AS v FROM gifts WHERE sender_id IS NOT NULL GROUP BY sender_id').all().map((r) => [r.sender_id, r])
  );
  const friendMap = new Map();
  for (const f of db.prepare("SELECT requester_id, addressee_id FROM friendships WHERE status = 'accepted'").all()) {
    friendMap.set(f.requester_id, (friendMap.get(f.requester_id) || 0) + 1);
    friendMap.set(f.addressee_id, (friendMap.get(f.addressee_id) || 0) + 1);
  }
  const gameMap = new Map(
    db.prepare("SELECT user_id, COUNT(*) AS c FROM xp_log WHERE reason LIKE '%game%' OR reason LIKE '%royale%' OR reason LIKE '%lowcard%' OR reason LIKE '%dice%' OR reason LIKE '%teenpatti%' GROUP BY user_id").all().map((r) => [r.user_id, r.c])
  );

  const countryFilter = String(query.country || '').trim().toLowerCase();
  const genderFilter = String(query.gender || '').trim().toLowerCase();
  const ageFilter = String(query.ageBracket || '').trim();
  const deviceFilter = String(query.deviceType || '').trim().toLowerCase();
  const minLevel = Number(query.minLevel || 0) || 0;
  const search = String(query.q || '').trim().toLowerCase();

  const enriched = allUsers.map((u) => {
    const age = ageFromDob(u.dob);
    const bracket = ageBracket(age);
    const country = (u.geo_country && u.geo_country !== 'Local / Private') ? u.geo_country : (u.country || 'Unknown');
    const city = (u.geo_city && u.geo_city !== 'Localhost') ? u.geo_city : (u.location_name || '');
    const stats = {
      messagesSent: msgMap.get(u.id) || 0,
      giftsSent: giftSentMap.get(u.id)?.c || 0,
      giftsSentWorth: giftSentMap.get(u.id)?.v || 0,
      friendsCount: friendMap.get(u.id) || 0,
      gamesPlayed: gameMap.get(u.id) || 0,
    };
    const adSegments = computeAdSegments(u, stats);
    return {
      id: u.id,
      username: u.username,
      displayName: u.display_name || u.username,
      email: u.email,
      role: u.role,
      gender: u.gender || 'unknown',
      dob: u.dob || '',
      age,
      ageBracket: bracket,
      country,
      countryCode: u.geo_country_code || '',
      region: u.geo_region || '',
      city,
      timezone: u.geo_timezone || '',
      isp: u.geo_isp || '',
      lat: u.lat ?? u.geo_lat ?? null,
      lon: u.lng ?? u.geo_lon ?? null,
      lastIp: u.last_ip || '',
      signupIp: u.signup_ip || '',
      deviceType: u.device_type || 'Unknown',
      deviceOs: u.device_os || '',
      browser: u.browser_name || '',
      deviceModel: u.device_model || '',
      appVersion: u.app_version || '',
      screenRes: u.screen_res || '',
      language: u.language || '',
      utmSource: u.utm_source || 'direct',
      utmMedium: u.utm_medium || '',
      utmCampaign: u.utm_campaign || '',
      referrer: u.referrer || '',
      level: u.level || 1,
      xp: u.xp || 0,
      mikCredit: u.mik_credit || 0,
      giftsReceived: u.gifts_received || 0,
      giftsWorth: u.gifts_worth || 0,
      loginCount: u.login_count || 0,
      loginStreak: u.login_streak || 0,
      hasActiveSession: Boolean(u.active_session_id && !String(u.active_session_id).startsWith('revoked:')),
      activeDeviceLabel: u.active_device_label || '',
      online: isOnline(u.id),
      isBanned: Boolean(u.is_banned),
      createdAt: u.created_at || '',
      lastSeen: u.last_seen || '',
      lastLoginAt: u.last_login_at || '',
      ...stats,
      adSegments,
    };
  });

  const filtered = enriched.filter((r) => {
    if (countryFilter && r.country.toLowerCase() !== countryFilter) return false;
    if (genderFilter && r.gender.toLowerCase() !== genderFilter) return false;
    if (ageFilter && r.ageBracket !== ageFilter) return false;
    if (deviceFilter && r.deviceType.toLowerCase() !== deviceFilter) return false;
    if (minLevel > 0 && r.level < minLevel) return false;
    if (search) {
      const hay = `${r.username} ${r.email} ${r.country} ${r.city} ${r.region} ${r.lastIp} ${r.deviceType} ${r.deviceModel} ${r.utmSource} ${r.adSegments.join(' ')}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return { all: enriched, filtered };
}

function tallyBy(rows, fn) {
  const m = new Map();
  for (const r of rows) {
    const k = fn(r) || 'Unknown';
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()]
    .map(([label, count]) => ({ label, count, pct: rows.length ? Math.round((count / rows.length) * 100) : 0 }))
    .sort((a, b) => b.count - a.count);
}

adminRouter.get('/audience', authRequired, requirePerm('panel.view'), (req, res) => {
  const { all, filtered } = buildStructuredAudienceRows(req.query);
  const now = Date.now();
  const isRecent = (ts, days) => {
    if (!ts) return false;
    const ms = new Date(String(ts).replace(' ', 'T') + (String(ts).includes('T') ? '' : 'Z')).getTime();
    return Number.isFinite(ms) && now - ms <= days * 86400000;
  };

  const segTally = new Map();
  for (const r of filtered) {
    for (const s of r.adSegments) segTally.set(s, (segTally.get(s) || 0) + 1);
  }
  const segments = [...segTally.entries()]
    .map(([label, count]) => ({ label, count, pct: filtered.length ? Math.round((count / filtered.length) * 100) : 0 }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 16);

  res.json({
    summary: {
      totalUsers: all.length,
      matchedUsers: filtered.length,
      onlineNow: filtered.filter((r) => r.online).length,
      active24h: filtered.filter((r) => isRecent(r.lastSeen || r.lastLoginAt, 1)).length,
      active7d: filtered.filter((r) => isRecent(r.lastSeen || r.lastLoginAt, 7)).length,
      active30d: filtered.filter((r) => isRecent(r.lastSeen || r.lastLoginAt, 30)).length,
      androidAppUsers: filtered.filter((r) => r.deviceType === 'Android App').length,
      webUsers: filtered.filter((r) => r.deviceType.includes('Web')).length,
      profileComplete: filtered.filter((r) => r.gender !== 'unknown' && r.dob).length,
      withGeoData: filtered.filter((r) => r.country && r.country !== 'Unknown').length,
      activeSessions: filtered.filter((r) => r.hasActiveSession).length,
    },
    filterOptions: {
      countries: tallyBy(all, (r) => r.country).map((x) => x.label),
      devices: tallyBy(all, (r) => r.deviceType).map((x) => x.label),
    },
    breakdowns: {
      countries: tallyBy(filtered, (r) => r.country).slice(0, 12),
      cities: tallyBy(filtered.filter((r) => r.city), (r) => `${r.city}${r.country && r.country !== 'Unknown' ? `, ${r.country}` : ''}`).slice(0, 12),
      genders: tallyBy(filtered, (r) => r.gender),
      ageBrackets: tallyBy(filtered, (r) => r.ageBracket),
      devices: tallyBy(filtered, (r) => r.deviceType),
      os: tallyBy(filtered, (r) => r.deviceOs || 'Unknown').slice(0, 10),
      languages: tallyBy(filtered, (r) => r.language || 'Unknown').slice(0, 10),
      sources: tallyBy(filtered, (r) => r.utmSource || 'direct').slice(0, 10),
      segments,
    },
    users: filtered.slice(0, 250),
  });
});

adminRouter.get('/audience/export', authRequired, requirePerm('audience.export'), (req, res) => {
  const { filtered } = buildStructuredAudienceRows(req.query);
  const format = String(req.query.format || 'csv').toLowerCase();
  logAudit(req.user, 'audience:export', `${filtered.length} users`, `format=${format}`);
  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mig33-audience-${new Date().toISOString().slice(0, 10)}.json"`);
    return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), count: filtered.length, users: filtered }, null, 2));
  }
  const cols = [
    'id', 'username', 'displayName', 'email', 'role', 'gender', 'dob', 'age', 'ageBracket',
    'country', 'countryCode', 'region', 'city', 'timezone', 'isp', 'lat', 'lon',
    'lastIp', 'signupIp', 'deviceType', 'deviceOs', 'browser', 'deviceModel', 'appVersion',
    'screenRes', 'language', 'utmSource', 'utmMedium', 'utmCampaign', 'referrer',
    'level', 'xp', 'mikCredit', 'messagesSent', 'giftsSent', 'giftsSentWorth', 'giftsReceived', 'giftsWorth',
    'friendsCount', 'gamesPlayed', 'loginCount', 'loginStreak', 'hasActiveSession', 'createdAt', 'lastLoginAt', 'lastSeen', 'adSegments',
  ];
  const csvCell = (v) => {
    const s = Array.isArray(v) ? v.join(' | ') : String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    cols.join(','),
    ...filtered.map((r) => cols.map((c) => csvCell(r[c])).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="mig33-audience-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(lines.join('\n'));
});

// --- Recent Activity --------------------------------------------------------
adminRouter.get('/activity', authRequired, requirePerm('panel.view'), (req, res) => {
  const xp = db
    .prepare(
      `SELECT x.amount, x.reason, x.created_at, u.username
       FROM xp_log x JOIN users u ON u.id = x.user_id ORDER BY x.id DESC LIMIT 30`
    )
    .all();
  const gifts = db
    .prepare(
      `SELECT g.icon, g.name, g.price, g.created_at, s.username AS sender, r.username AS recipient
       FROM gifts g
       LEFT JOIN users s ON s.id = g.sender_id
       LEFT JOIN users r ON r.id = g.recipient_id
       ORDER BY g.id DESC LIMIT 30`
    )
    .all();
  res.json({ xp, gifts });
});

// Platform tools (support, media, events, wallets, backups, two-step sign-in …).
adminRouter.use('/desk', deskRouter(logAudit));
adminRouter.use(adminOps(logAudit));
