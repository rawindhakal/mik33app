// Dual approval for money created by hand: a large admin credit waits for a second admin.
import { db, getSetting } from './db.js';
import { can, hasPanelAccess, PANEL_ROLES } from './perms.js';
import { addCredit } from './leveling.js';
import { pushAlert } from './alerts.js';
import { onlineUserIds } from './realtime.js';

db.exec(`CREATE TABLE IF NOT EXISTS approval_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, payload TEXT NOT NULL, summary TEXT NOT NULL,
  target_id INTEGER, requested_by INTEGER NOT NULL, requester_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting', decided_by TEXT DEFAULT '', decided_at TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')))`);

export const approvalThreshold = () => Math.max(0, Math.floor(Number(getSetting('dual_approval_over', '10000')) || 0));

const approvers = (requesterId, targetId) => db.prepare(`SELECT * FROM users WHERE role IN (${PANEL_ROLES.map(() => '?').join(',')}) AND is_banned = 0`)
  .all(...PANEL_ROLES).filter((u) => hasPanelAccess(u) && can(u, 'users.credit') && u.id !== requesterId && u.id !== targetId);

/** Whether this needs a second person: a large amount or your own wallet, when someone else could approve it. */
export const needsSecond = (actor, amount, targetId = null) =>
  (Math.abs(amount) > approvalThreshold() || targetId === actor.id) && approvers(actor.id, targetId).length > 0;

export function requestApproval(actor, kind, payload, summary, targetId = null) {
  db.prepare('INSERT INTO approval_requests (kind, payload, summary, target_id, requested_by, requester_name) VALUES (?, ?, ?, ?, ?, ?)')
    .run(kind, JSON.stringify(payload), summary, targetId, actor.id, actor.username);
  for (const u of approvers(actor.id, targetId)) pushAlert(u.id, 'system', { message: `🧾 @${actor.username} needs a second approval: ${summary}` });
  return { ok: true, pending: true, message: 'Sent for a second admin to approve.' };
}

export function bulkCredit({ amount, scope, reason }) {
  const ids = scope === 'online' ? onlineUserIds() : db.prepare('SELECT id FROM users WHERE is_bot = 0 AND is_banned = 0').all().map((r) => r.id);
  for (const id of ids) {
    addCredit(id, amount, `admin drop: ${reason}`);
    pushAlert(id, 'credit', { message: `🎉 Admin Coin Drop! You received +${amount.toLocaleString()} bonus coins (${reason})!` });
  }
  return ids.length;
}

const RUN = {
  credit: ({ userId, amount, by }) => addCredit(userId, amount, `admin adjustment by ${by}`),
  bulk: bulkCredit,
};

// Requests left for three days lapse.
const lapse = () => db.prepare("UPDATE approval_requests SET status = 'expired' WHERE status = 'waiting' AND created_at < datetime('now', '-3 days')").run();

export function listApprovals() {
  lapse();
  return db.prepare(`SELECT id, summary, requested_by AS requestedBy, requester_name AS requester, target_id AS targetId, status, decided_by AS decidedBy, created_at AS at
    FROM approval_requests ORDER BY status = 'waiting' DESC, id DESC LIMIT 60`).all();
}

export function decide(actor, id, approve) {
  lapse();
  const r = db.prepare('SELECT * FROM approval_requests WHERE id = ?').get(id);
  if (!r || r.status !== 'waiting') return { error: 'This request is no longer waiting.', status: 409 };
  // The one who asked may withdraw it, never approve it; nobody approves money for themselves.
  if (approve && (r.requested_by === actor.id || r.target_id === actor.id)) return { error: 'Another admin has to approve this.', status: 403 };
  db.transaction(() => {
    db.prepare("UPDATE approval_requests SET status = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?")
      .run(approve ? 'approved' : 'rejected', actor.username, r.id);
    if (approve) RUN[r.kind](JSON.parse(r.payload));
  })();
  return { ok: true, summary: r.summary };
}
