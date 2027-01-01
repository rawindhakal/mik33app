// Trust & safety tools for the admin panel: one queue for everything people report, warnings and
// timed suspensions with a history on each account, and the words the team adds to AutoMod.
import { db, getSetting, setSetting, ensureColumn } from './db.js';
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
// When a suspension ends (milliseconds since 1970). Empty for a permanent ban.
ensureColumn('users', 'banned_until', 'banned_until INTEGER');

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
  const target = db.prepare('SELECT id, username, role, is_bot FROM users WHERE id = ?').get(userId);
  if (!target) return { error: 'User not found', status: 404 };
  if (!['note', 'warn', 'suspend', 'ban', 'unban'].includes(kind)) return { error: 'Unknown action', status: 400 };
  const why = String(reason || '').trim().slice(0, 300);
  if (kind !== 'note') {
    if (target.role === 'admin' && actor.role !== 'super_admin' && kind !== 'warn') return { error: 'Only the super admin can suspend or ban an admin.', status: 403 };
    if (target.id === actor.id) return { error: "You can't do that to your own account.", status: 400 };
    if (target.role === 'super_admin') return { error: 'The super admin cannot be actioned.', status: 403 };
    if (!outranks(actor, target)) return { error: 'You can only act on accounts ranked below yours.', status: 403 };
  }
  if ((kind === 'note' || kind === 'warn') && !why) return { error: kind === 'note' ? 'Write the note first.' : 'Write what the warning is for.', status: 400 };
  const h = kind === 'suspend' ? Math.floor(Number(hours)) : 0;
  if (kind === 'suspend' && !(h >= 1 && h <= 24 * 365)) return { error: 'Choose how long to suspend for.', status: 400 };

  if (kind === 'warn') {
    pushAlert(target.id, 'system', { message: `⚠️ Warning from the mig33 team: ${why}` });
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
}

function authorOf(kind, targetId) {
  if (kind === 'user') return targetId;
  if (kind === 'post') return db.prepare('SELECT actor_id FROM buzz_feed WHERE id = ?').get(targetId)?.actor_id || 0;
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
      let preview = r.preview;
      if (r.kind === 'user') preview = r.note;
      g = {
        kind: r.kind, targetId: r.targetId, preview, latest: r.createdAt, reports: [],
        author: u ? { id: u.id, username: u.username, role: u.role, banned: !!u.is_banned, prior } : null,
      };
      groups.set(key, g);
    }
    g.reports.push({ by: r.reporterName, reason: r.reason, note: r.note, at: r.createdAt });
  }
  return [...groups.values()].sort((a, b) => b.reports.length - a.reports.length || String(b.latest).localeCompare(String(a.latest)));
}

export function history() {
  return listReports('removed').concat(listReports('dismissed')).sort((a, b) => b.id - a.id).slice(0, 100)
    .map((r) => ({ ...r, preview: r.kind === 'user' ? r.note : r.preview }));
}

// Close every open report on one thing, optionally acting on whoever is behind it.
export function resolveTarget(actor, { kind, targetId, action, reason, hours }, mayBan) {
  const rows = db.prepare("SELECT id FROM content_reports WHERE kind = ? AND target_id = ? AND status = 'open'").all(kind, targetId);
  if (!rows.length) return { error: 'Someone already handled this.', status: 409 };
  if (!['dismiss', 'remove', 'warn', 'suspend', 'ban'].includes(action)) return { error: 'Unknown action', status: 400 };
  const removes = kind !== 'user' && action !== 'dismiss';
  if (action === 'remove' && kind === 'user') return { error: 'There is no post to remove here.', status: 400 };
  if (['warn', 'suspend', 'ban'].includes(action)) {
    if (action !== 'warn' && !mayBan) return { error: 'You are not allowed to suspend or ban.', status: 403 };
    // Look up the author before the content goes.
    const r = sanction(actor, authorOf(kind, targetId), { kind: action, reason, hours });
    if (r.error) return r;
  }
  if (removes) resolveReport(rows[0].id, 'remove', actor);
  db.prepare("UPDATE content_reports SET status = ?, resolved_by = ? WHERE kind = ? AND target_id = ? AND status = 'open'")
    .run(action === 'dismiss' ? 'dismissed' : 'removed', actor.username, kind, targetId);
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
