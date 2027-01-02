// Trust & safety tools for the admin panel: one queue for everything people report, warnings and
// timed suspensions with a history on each account, and the words the team adds to AutoMod.
import { db, getSetting, setSetting } from './db.js';
import { alertTeam } from './platform.js';
import { cancelEvent } from './events.js';
import { io, disconnectSessions } from './realtime.js';
import { pushAlert } from './alerts.js';
import { listReports, resolveReport } from './buzz.js';
import { outranks } from './perms.js';
import { endLivesBy } from './live.js';

db.exec(`CREATE TABLE IF NOT EXISTS user_sanctions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,              -- note | warn | suspend | ban | unban
  reason     TEXT DEFAULT '',
  hours      INTEGER DEFAULT 0,
  by_name    TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sanctions_user ON user_sanctions(user_id, id DESC);`);
export const SUSPEND_HOURS = [24, 72, 168, 720];

const record = (userId, kind, reason, hours, by) =>
  db.prepare('INSERT INTO user_sanctions (user_id, kind, reason, hours, by_name) VALUES (?, ?, ?, ?, ?)')
    .run(userId, kind, String(reason || '').slice(0, 300), hours || 0, by || '');

// Suspensions that have run out are lifted on their own.
export function liftExpired() {
  const due = db.prepare('SELECT id FROM users WHERE is_banned = 1 AND banned_until IS NOT NULL AND banned_until <= ?').all(Date.now());
  for (const u of due) {
    db.prepare("UPDATE users SET is_banned = 0, ban_reason = '', banned_until = NULL WHERE id = ?").run(u.id);
    record(u.id, 'unban', 'Suspension ended', 0, 'system');
  }
  return due.length;
}
setInterval(() => { try { liftExpired(); } catch (e) { console.error('[safety]', e.message); } }, 30000).unref?.();

// One place that warns, suspends, bans, unbans or leaves a note, whoever asks for it.
export function sanction(actor, userId, { kind, reason = '', hours = 0 } = {}) {
  const target = db.prepare('SELECT id, username, role, is_bot, is_founder, is_banned, banned_until, restricted_until FROM users WHERE id = ?').get(userId);
  if (!target) return { error: 'User not found', status: 404 };
  if (!['note', 'warn', 'restrict', 'unrestrict', 'suspend', 'ban', 'unban'].includes(kind)) return { error: 'Unknown action', status: 400 };
  const why = String(reason || '').trim().slice(0, 300);
  if (kind !== 'note') {
    if (target.role === 'admin' && actor.role !== 'super_admin' && kind !== 'warn') return { error: 'Only the super admin can suspend or ban an admin.', status: 403 };
    if (target.id === actor.id) return { error: "You can't do that to your own account.", status: 400 };
    if (target.role === 'super_admin') return { error: 'The super admin cannot be actioned.', status: 403 };
    if ((kind === 'ban') && actor.role !== 'super_admin') return { error: 'Only a Super Admin can ban permanently. Suspend the account and recommend a ban.', status: 403 };
    if (!outranks(actor, target)) return { error: 'You can only act on accounts ranked below yours.', status: 403 };
  }
  if ((kind === 'note' || kind === 'warn') && !why) return { error: kind === 'note' ? 'Write the note first.' : 'Write what the warning is for.', status: 400 };
  const h = kind === 'suspend' || kind === 'restrict' ? Math.floor(Number(hours)) : 0;
  if (kind === 'restrict' && !(h >= 1 && h <= 24 * 7)) return { error: 'A restriction lasts 1 hour to 7 days.', status: 400 };
  if (kind === 'suspend' && !(h >= 1 && h <= 24 * 365)) return { error: 'Choose how long to suspend for.', status: 400 };

  // Only the top roles may shorten what someone else already imposed.
  if (!['platform_admin', 'super_admin'].includes(actor.role)) {
    const until = Date.now() + h * 3600000;
    if (kind === 'suspend' && target.is_banned && !(target.banned_until && target.banned_until < until)) return { error: 'This account is already suspended.', status: 409 };
    if (kind === 'restrict' && Number(target.restricted_until || 0) > until) return { error: 'A longer restriction is already in place.', status: 409 };
  }

  if (kind === 'restrict') {
    db.prepare('UPDATE users SET restricted_until = ? WHERE id = ?').run(Date.now() + h * 3600000, target.id);
    pushAlert(target.id, 'system', { message: `🔇 You cannot message or post for ${h} hour${h === 1 ? '' : 's'}${why ? `: ${why}` : ''}. You can appeal from Help & support.` });
  } else if (kind === 'unrestrict') {
    db.prepare('UPDATE users SET restricted_until = 0 WHERE id = ?').run(target.id);
  } else if (kind === 'warn') {
    pushAlert(target.id, 'system', { message: `⚠️ Warning from the mivoo team: ${why}` });
  } else if (kind === 'suspend' || kind === 'ban') {
    const until = kind === 'suspend' ? Date.now() + h * 3600000 : null;
    const shown = until
      ? `${why || 'Violation of platform rules'} (suspended until ${new Date(until).toISOString().slice(0, 16).replace('T', ' ')} UTC)`
      : why || 'Violation of platform rules';
    db.prepare('UPDATE users SET is_banned = 1, ban_reason = ?, banned_until = ? WHERE id = ?').run(shown, until, target.id);
    io?.to(`user:${target.id}`).emit('banned', { reason: shown });
    endLivesBy(io, target.id);
    disconnectSessions(target.id, { reason: shown });
  } else if (kind === 'unban') {
    db.prepare("UPDATE users SET is_banned = 0, ban_reason = '', banned_until = NULL WHERE id = ?").run(target.id);
  }
  record(target.id, kind, why, h, actor.username);
  return { ok: true, username: target.username };
}

// A report about a person rather than a post: from /report in a room, or from a live.
// Reporting the same person again reopens and updates the earlier report.
export function reportUser(reporterId, targetId, reason, note) {
  db.prepare(`INSERT INTO content_reports (kind, target_id, reporter_id, reason, note) VALUES ('user', ?, ?, ?, ?)
    ON CONFLICT(kind, target_id, reporter_id) DO UPDATE SET
      reason = excluded.reason, note = excluded.note, status = 'open', resolved_by = '', created_at = datetime('now')`)
    .run(targetId, reporterId, String(reason).slice(0, 40), String(note || '').slice(0, 200));
  afterReport('user', targetId, reason);
}

function authorOf(kind, targetId) {
  if (kind === 'user' || kind === 'dm') return targetId;
  if (kind === 'post') return db.prepare('SELECT actor_id FROM buzz_feed WHERE id = ?').get(targetId)?.actor_id || 0;
  if (kind === 'story') return db.prepare('SELECT user_id FROM stories WHERE id = ?').get(targetId)?.user_id || 0;
  if (kind === 'event') return db.prepare('SELECT organizer_id FROM events WHERE id = ?').get(targetId)?.organizer_id || 0;
  return db.prepare('SELECT user_id FROM buzz_comments WHERE id = ?').get(targetId)?.user_id || 0;
}

// Open reports, one row per reported thing, the most reported first.
export function queue() {
  const groups = new Map();
  for (const r of listReports('open')) {
    const key = `${r.kind}:${r.targetId}`;
    let g = groups.get(key);
    if (!g) {
      const userId = authorOf(r.kind, r.targetId);
      const u = db.prepare('SELECT id, username, role, is_banned FROM users WHERE id = ?').get(userId);
      const prior = db.prepare("SELECT COUNT(*) c FROM user_sanctions WHERE user_id = ? AND kind IN ('warn','suspend','ban')").get(userId).c;
      g = {
        kind: r.kind, targetId: r.targetId, preview: r.preview, latest: r.createdAt, reports: [],
        author: u ? { id: u.id, username: u.username, role: u.role, banned: !!u.is_banned, prior } : null,
      };
      groups.set(key, g);
    }
    g.reports.push({ by: r.reporterName, reason: r.reason, note: r.note, at: r.createdAt });
  }
  const urgent = (g) => (g.reports.some((r) => r.reason === 'minor_safety') ? 1 : 0);
  return [...groups.values()].map((g) => ({ ...g, urgent: !!urgent(g) })).sort((a, b) => urgent(b) - urgent(a) || b.reports.length - a.reports.length || String(b.latest).localeCompare(String(a.latest)));
}

export function history() {
  return listReports('removed').concat(listReports('dismissed')).sort((a, b) => b.id - a.id).slice(0, 100)

}

// Close every open report on one thing, optionally acting on whoever is behind it.
export function resolveTarget(actor, { kind, targetId, action, reason, hours }, mayBan) {
  const rows = db.prepare("SELECT id, reporter_id FROM content_reports WHERE kind = ? AND target_id = ? AND status = 'open'").all(kind, targetId);
  if (!rows.length) return { error: 'Someone already handled this.', status: 409 };
  if (!['dismiss', 'remove', 'warn', 'suspend', 'ban'].includes(action)) return { error: 'Unknown action', status: 400 };
  const removable = ['post', 'comment', 'story', 'event'].includes(kind);
  if (action === 'remove' && !removable) return { error: 'There is nothing here to remove.', status: 400 };
  if (['warn', 'suspend', 'ban'].includes(action)) {
    if (action !== 'warn' && !mayBan) return { error: 'You are not allowed to suspend or ban.', status: 403 };
    // Look up the author before the content goes.
    const r = sanction(actor, authorOf(kind, targetId), { kind: action, reason, hours });
    if (r.error) return r;
  }
  if (action !== 'dismiss' && removable) {
    if (kind === 'story') db.prepare('DELETE FROM stories WHERE id = ?').run(targetId);
    else if (kind === 'event') { try { cancelEvent(actor, targetId); } catch { /* already over */ } db.prepare('UPDATE events SET hidden = 1 WHERE id = ?').run(targetId); }
    else resolveReport(rows[0].id, 'remove', actor);
  } else if (action === 'dismiss') {
    const table = { post: 'buzz_feed', story: 'stories' }[kind];
    if (table) db.prepare(`UPDATE ${table} SET hidden = 0 WHERE id = ?`).run(targetId);
  }
  db.prepare("UPDATE content_reports SET status = ?, resolved_by = ? WHERE kind = ? AND target_id = ? AND status = 'open'")
    .run(action === 'dismiss' ? 'dismissed' : 'removed', actor.username, kind, targetId);
  // The people who reported hear what came of it, without being told about anyone else.
  const word = action === 'dismiss' ? 'We checked your report and found no rule broken. Thank you for looking out.' : 'Thank you for your report. We took action.';
  for (const id of new Set(rows.map((r) => r.reporter_id))) pushAlert(id, 'system', { message: `🛡️ ${word}` });
  return { ok: true };
}

export function userRecord(userId) {
  return {
    sanctions: db.prepare('SELECT kind, reason, hours, by_name AS byName, created_at AS at FROM user_sanctions WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(userId),
    reportsAgainst: db.prepare(`SELECT COUNT(*) c FROM content_reports WHERE
      (kind = 'user' AND target_id = @id)
      OR (kind = 'post' AND target_id IN (SELECT id FROM buzz_feed WHERE actor_id = @id))
      OR (kind = 'comment' AND target_id IN (SELECT id FROM buzz_comments WHERE user_id = @id))`).get({ id: userId }).c,
    roomActions: db.prepare(`SELECT a.action, a.reason, a.created_at AS at, r.name AS room, au.username AS actor
      FROM mod_actions a LEFT JOIN rooms r ON r.id = a.room_id LEFT JOIN users au ON au.id = a.actor_id
      WHERE a.target_id = ? ORDER BY a.id DESC LIMIT 20`).all(userId),
  };
}

export const blockedWords = () => {
  try { return JSON.parse(getSetting('automod_words', '[]') || '[]'); } catch { return []; }
};

export function saveBlockedWords(list) {
  const clean = [...new Set((Array.isArray(list) ? list : [])
    .map((w) => String(w).toLowerCase().replace(/\s+/g, ' ').trim())
    .filter((w) => w.length >= 2 && w.length <= 40))].slice(0, 500);
  setSetting('automod_words', JSON.stringify(clean));
  return clean;
}

// --- Reporting stories, private chats, events and profiles ------------------------------------
export const REPORT_KINDS = ['story', 'dm', 'event', 'user'];
export const REASONS = ['spam', 'abuse', 'adult', 'scam', 'minor_safety', 'other'];

export function reportThing(user, { kind, targetId, reason, note = '' } = {}) {
  const id = Number(targetId);
  if (!REPORT_KINDS.includes(kind)) return { error: 'You cannot report that.', status: 400 };
  if (!REASONS.includes(reason)) return { error: 'Choose a reason for the report.', status: 400 };
  let about = String(note || '').slice(0, 200), owner = id;
  if (kind === 'story') {
    const s = db.prepare('SELECT user_id, text, image_url, video_url FROM stories WHERE id = ?').get(id);
    if (!s) return { error: 'That story is gone.', status: 404 };
    owner = s.user_id;
    about = [about, s.text, s.image_url || s.video_url].filter(Boolean).join(' · ');
  } else if (kind === 'event') {
    const e = db.prepare('SELECT organizer_id, title FROM events WHERE id = ?').get(id);
    if (!e) return { error: 'Event not found', status: 404 };
    owner = e.organizer_id;
    about = [about, e.title].filter(Boolean).join(' · ');
  } else {
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) return { error: 'User not found', status: 404 };
    if (kind === 'dm') {
      // The reporter chooses to share what the other person sent them; nothing else is read.
      const slug = `dm-${Math.min(user.id, id)}-${Math.max(user.id, id)}`;
      const lines = db.prepare(`SELECT m.content FROM messages m JOIN rooms r ON r.id = m.room_id
        WHERE r.slug = ? AND m.user_id = ? AND m.is_deleted = 0 ORDER BY m.id DESC LIMIT 5`).all(slug, id).reverse().map((m) => m.content.slice(0, 150));
      about = [about, ...lines].filter(Boolean).join('\n');
    }
  }
  if (owner === user.id) return { error: "You can't report yourself.", status: 400 };
  db.prepare(`INSERT INTO content_reports (kind, target_id, reporter_id, reason, note) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(kind, target_id, reporter_id) DO UPDATE SET reason = excluded.reason, note = excluded.note, status = 'open', resolved_by = '', created_at = datetime('now')`)
    .run(kind, id, user.id, reason, about.slice(0, 900));
  afterReport(kind, id, reason);
  return { ok: true };
}

// Enough different people reporting one post or story hides it until someone looks.
export function afterReport(kind, targetId, reason) {
  if (reason === 'minor_safety') alertTeam(`minor_${kind}_${targetId}`, 'A child safety report is waiting in the Action Center.');
  const table = { post: 'buzz_feed', story: 'stories' }[kind];
  const need = Number(getSetting('auto_hide_reports', '3')) || 0;
  if (!table || !need) return;
  const n = db.prepare("SELECT COUNT(*) c FROM content_reports WHERE kind = ? AND target_id = ? AND status = 'open'").get(kind, targetId).c;
  if (n >= need) db.prepare(`UPDATE ${table} SET hidden = 1 WHERE id = ?`).run(targetId);
}

// --- Banned people coming back ----------------------------------------------------------------
export function blockDevices(actor, userId, reason = '') {
  const u = db.prepare('SELECT id, username, role, last_ip FROM users WHERE id = ?').get(userId);
  if (!u) return { error: 'User not found', status: 404 };
  if (!outranks(actor, u)) return { error: 'You can only act on accounts ranked below yours.', status: 403 };
  const add = db.prepare('INSERT OR IGNORE INTO blocked_ids (kind, value, user_id, reason, by_name) VALUES (?, ?, ?, ?, ?)');
  const devices = db.prepare("SELECT DISTINCT device_id FROM user_login_history WHERE user_id = ? AND device_id != ''").all(u.id);
  for (const d of devices) add.run('device', d.device_id, u.id, reason, actor.username);
  const ip = u.last_ip && !/^(127\.|::1|10\.|192\.168\.)/.test(u.last_ip) ? u.last_ip : '';
  if (ip) add.run('ip', ip, u.id, reason, actor.username);
  record(u.id, 'note', `Blocked ${devices.length} device(s)${ip ? ' and their network address' : ''} from new accounts`, 0, actor.username);
  return { ok: true, username: u.username, devices: devices.length, ip: !!ip };
}
export const blockedIds = () => db.prepare('SELECT b.id, b.kind, b.value, b.reason, b.by_name AS byName, b.created_at AS at, u.username FROM blocked_ids b LEFT JOIN users u ON u.id = b.user_id ORDER BY b.id DESC LIMIT 200').all();
export const unblockId = (id) => db.prepare('DELETE FROM blocked_ids WHERE id = ?').run(id);

// Accounts that have signed in from the same device, or opened from the same address.
export function duplicates() {
  const group = (sql) => db.prepare(sql).all().map((r) => ({
    value: r.v,
    accounts: db.prepare(`SELECT id, username, is_banned AS banned, created_at AS at FROM users WHERE id IN (${r.ids.split(',').map(Number).join(',')}) ORDER BY id`).all(),
  }));
  return {
    devices: group("SELECT device_id v, GROUP_CONCAT(DISTINCT user_id) ids, COUNT(DISTINCT user_id) n FROM user_login_history WHERE device_id != '' GROUP BY device_id HAVING n > 1 ORDER BY n DESC LIMIT 30"),
    addresses: group("SELECT signup_ip v, GROUP_CONCAT(id) ids, COUNT(*) n FROM users WHERE is_bot = 0 AND COALESCE(signup_ip,'') NOT IN ('', '127.0.0.1', '::1') GROUP BY signup_ip HAVING n > 2 ORDER BY n DESC LIMIT 30"),
  };
}

export function shadowMute(actor, userId, on) {
  const u = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(userId);
  if (!u) return { error: 'User not found', status: 404 };
  if (!outranks(actor, u)) return { error: 'You can only act on accounts ranked below yours.', status: 403 };
  db.prepare('UPDATE users SET shadow_muted = ? WHERE id = ?').run(on ? 1 : 0, u.id);
  record(u.id, 'note', on ? 'Shadow muted' : 'Shadow mute lifted', 0, actor.username);
  return { ok: true, username: u.username };
}
export const shadowMuted = () => db.prepare('SELECT id, username FROM users WHERE shadow_muted = 1 ORDER BY username').all();

// --- Appeals ----------------------------------------------------------------------------------
export function openAppeal(userId, text) {
  const body = String(text || '').trim().slice(0, 800);
  if (body.length < 10) return { error: 'Tell us why in a few words.', status: 400 };
  if (db.prepare("SELECT 1 FROM appeals WHERE user_id = ? AND status = 'open'").get(userId)) return { error: 'Your appeal is already with the team.', status: 409 };
  if (db.prepare("SELECT 1 FROM appeals WHERE user_id = ? AND status = 'rejected' AND created_at > datetime('now','-7 days')").get(userId)) {
    return { error: 'Your last appeal was declined. You can try again after 7 days.', status: 429 };
  }
  db.prepare('INSERT INTO appeals (user_id, body) VALUES (?, ?)').run(userId, body);
  return { ok: true };
}
export const appeals = () => db.prepare(`SELECT a.id, a.body, a.status, a.reply, a.by_name AS byName, a.created_at AS at, u.id AS userId, u.username, u.ban_reason AS banReason
  FROM appeals a JOIN users u ON u.id = a.user_id ORDER BY a.status = 'open' DESC, a.id DESC LIMIT 100`).all();
export function answerAppeal(actor, id, accept, reply = '') {
  const a = db.prepare("SELECT * FROM appeals WHERE id = ? AND status = 'open'").get(id);
  if (!a) return { error: 'Someone already answered this.', status: 409 };
  if (accept) {
    const r = sanction(actor, a.user_id, { kind: 'unban', reason: 'Appeal accepted' });
    if (r.error) return r;
  }
  db.prepare('UPDATE appeals SET status = ?, reply = ?, by_name = ? WHERE id = ?').run(accept ? 'accepted' : 'rejected', String(reply).slice(0, 300), actor.username, id);
  return { ok: true, userId: a.user_id };
}
