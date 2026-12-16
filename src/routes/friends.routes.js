import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { publicUser } from '../auth.js';
import { pushAlert, listAlerts, archiveAlert } from '../alerts.js';
import { io, isOnline } from '../realtime.js';
import { writeLimiter } from '../security.js';
import { followEachOther } from '../social.js';

export const friendsRouter = Router();

// Accepted friends of a user (in either direction).
export function friendIdsOf(userId) {
  return db
    .prepare(
      `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS fid
       FROM friendships
       WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`
    )
    .all(userId, userId, userId)
    .map((r) => r.fid);
}

function decorate(u) {
  return {
    ...publicUser(u),
    online: isOnline(u.id),
    status: isOnline(u.id) ? u.status || 'online' : 'offline',
    statusMessage: u.status_message || '',
  };
}

// Friend list + incoming/outgoing pending requests (single JOIN — no N+1 queries!).
friendsRouter.get('/', authRequired, (req, res) => {
  const me = req.user.id;
  const friends = db
    .prepare(
      `SELECT u.* FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
       WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)`
    )
    .all(me, me, me)
    .map(decorate);

  const incoming = db
    .prepare(
      `SELECT f.id AS reqId, u.* FROM friendships f JOIN users u ON u.id = f.requester_id
       WHERE f.addressee_id = ? AND f.status = 'pending'`
    )
    .all(me)
    .map((u) => ({ reqId: u.reqId, ...decorate(u) }));

  const outgoing = db
    .prepare(
      `SELECT f.id AS reqId, u.* FROM friendships f JOIN users u ON u.id = f.addressee_id
       WHERE f.requester_id = ? AND f.status = 'pending'`
    )
    .all(me)
    .map((u) => ({ reqId: u.reqId, ...decorate(u) }));

  res.json({ friends, incoming, outgoing });
});

// Search for users to add (excludes self).
friendsRouter.get('/search', authRequired, (req, res) => {
  const q = `%${(req.query.q || '').replace(/[%_]/g, '')}%`;
  if ((req.query.q || '').length < 1) return res.json({ users: [] });
  const rows = db
    .prepare(
      `SELECT * FROM users WHERE (username LIKE ? OR display_name LIKE ?) AND id != ? AND is_banned = 0 LIMIT 15`
    )
    .all(q, q, req.user.id);

  const friends = new Set(friendIdsOf(req.user.id));
  const pending = new Set(
    db
      .prepare(
        `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS uid
         FROM friendships WHERE status = 'pending' AND (requester_id = ? OR addressee_id = ?)`
      )
      .all(req.user.id, req.user.id, req.user.id)
      .map((r) => r.uid)
  );

  res.json({
    users: rows.map((u) => ({
      ...decorate(u),
      relation: friends.has(u.id) ? 'friend' : pending.has(u.id) ? 'pending' : 'none',
    })),
  });
});

// Send a friend request.
friendsRouter.post('/request', authRequired, writeLimiter, (req, res) => {
  const target = Number(req.body.userId);
  if (!target || target === req.user.id) return res.status(400).json({ error: 'Invalid user' });
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(target)) {
    return res.status(404).json({ error: 'User not found' });
  }
  const blocked = db.prepare(
    'SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)'
  ).get(req.user.id, target, target, req.user.id);
  if (blocked) return res.status(403).json({ error: 'Cannot send friend request (user is blocked)' });
  // Already friends or pending in either direction?
  const existing = db
    .prepare(
      `SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?)
        OR (requester_id = ? AND addressee_id = ?)`
    )
    .get(req.user.id, target, target, req.user.id);
  if (existing) {
    // If they already requested us, accept it instead.
    if (existing.status === 'pending' && existing.addressee_id === req.user.id) {
      db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(existing.id);
      notifyAccept(req.user, existing.requester_id);
      return res.json({ ok: true, accepted: true });
    }
    return res.status(409).json({ error: 'Request already exists' });
  }

  const info = db.prepare(
    "INSERT INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'pending')"
  ).run(req.user.id, target);

  pushAlert(target, 'friend_request', {
    reqId: Number(info.lastInsertRowid),
    requestId: Number(info.lastInsertRowid),
    fromId: req.user.id,
    fromName: req.user.username,
    message: `@${req.user.username} sent you a friend request`,
  });
  io?.to(`user:${target}`).emit('friend:update');
  res.json({ ok: true, reqId: Number(info.lastInsertRowid) });
});

// Accept an incoming request.
friendsRouter.post('/accept', authRequired, (req, res) => {
  const reqId = Number(req.body.reqId);
  const fr = db
    .prepare("SELECT * FROM friendships WHERE id = ? AND addressee_id = ? AND status = 'pending'")
    .get(reqId, req.user.id);
  if (!fr) return res.status(404).json({ error: 'Request not found' });
  db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(reqId);
  notifyAccept(req.user, fr.requester_id);
  res.json({ ok: true });
});

// Unified Accept / Decline endpoint for Web & Mobile Friend Requests & Notifications.
friendsRouter.post('/request/:reqId/respond', authRequired, (req, res) => {
  const reqId = Number(req.params.reqId);
  const accept = req.body?.accept !== false;
  const fr = db
    .prepare("SELECT * FROM friendships WHERE id = ? AND addressee_id = ? AND status = 'pending'")
    .get(reqId, req.user.id);
  if (!fr) return res.status(404).json({ error: 'Request not found' });
  if (accept) {
    db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(reqId);
    notifyAccept(req.user, fr.requester_id);
  } else {
    db.prepare('DELETE FROM friendships WHERE id = ?').run(reqId);
    io?.to(`user:${fr.requester_id}`).emit('friend:update');
  }
  res.json({ ok: true, accepted: accept });
});

// Decline a request or remove an existing friend.
friendsRouter.post('/remove', authRequired, (req, res) => {
  const other = Number(req.body.userId);
  db.prepare(
    `DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?)
      OR (requester_id = ? AND addressee_id = ?)`
  ).run(req.user.id, other, other, req.user.id);
  io?.to(`user:${other}`).emit('friend:update');
  res.json({ ok: true });
});

// Alerts (mikAlert) inbox — with live pending status + archive support.
friendsRouter.get('/alerts', authRequired, (req, res) => {
  const includeAll = req.query.includeArchived === '1';
  const archivedOnly = req.query.archived === '1';
  const alerts = listAlerts(req.user.id, { archived: archivedOnly, includeAll });
  const pendingRows = db
    .prepare("SELECT id, requester_id FROM friendships WHERE addressee_id = ? AND status = 'pending'")
    .all(req.user.id);
  const pendingByReqId = new Map(pendingRows.map((r) => [r.id, r.requester_id]));
  const pendingByFromId = new Map(pendingRows.map((r) => [r.requester_id, r.id]));

  const decorateAlert = (a) => {
    if (a.type === 'friend_request') {
      const fromId = Number(a.body?.fromId || 0);
      const reqId = Number(a.body?.reqId || a.body?.requestId || pendingByFromId.get(fromId) || 0);
      const pending = reqId > 0 && pendingByReqId.has(reqId);
      return { ...a, body: { ...a.body, reqId: reqId || undefined, requestId: reqId || undefined, pending } };
    }
    return a;
  };

  const decorated = alerts.map(decorateAlert);
  const active = includeAll ? decorated.filter((a) => !a.isArchived) : decorated;
  const archivedList = includeAll ? decorated.filter((a) => a.isArchived) : undefined;
  res.json({
    alerts: active,
    ...(archivedList ? { archived: archivedList } : {}),
  });
});

friendsRouter.post('/alerts/:id/archive', authRequired, (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid alert id' });
  archiveAlert(req.user.id, id, true);
  res.json({ ok: true, isArchived: true });
});

friendsRouter.post('/alerts/:id/unarchive', authRequired, (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid alert id' });
  archiveAlert(req.user.id, id, false);
  res.json({ ok: true, isArchived: false });
});

friendsRouter.post('/alerts/read', authRequired, (req, res) => {
  db.prepare('UPDATE alerts SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

friendsRouter.post('/alerts/:id/read', authRequired, (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid alert id' });
  db.prepare('UPDATE alerts SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user.id);
  res.json({ ok: true });
});

friendsRouter.delete('/alerts/:id', authRequired, (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid alert id' });
  db.prepare('DELETE FROM alerts WHERE id = ? AND user_id = ?').run(id, req.user.id);
  res.json({ ok: true });
});

friendsRouter.delete('/alerts', authRequired, (req, res) => {
  if (req.query.scope === 'active') {
    db.prepare('DELETE FROM alerts WHERE user_id = ? AND COALESCE(is_archived, 0) = 0').run(req.user.id);
  } else if (req.query.all === '1') {
    db.prepare('DELETE FROM alerts WHERE user_id = ?').run(req.user.id);
  } else {
    db.prepare('DELETE FROM alerts WHERE user_id = ? AND is_read = 1 AND COALESCE(is_archived, 0) = 0').run(req.user.id);
  }
  res.json({ ok: true });
});

function notifyAccept(me, requesterId) {
  followEachOther(me.id, requesterId); // friends follow each other
  pushAlert(requesterId, 'friend_accept', {
    fromId: me.id,
    fromName: me.username,
    message: `${me.username} accepted your friend request`,
  });
  io?.to(`user:${requesterId}`).emit('friend:update');
  io?.to(`user:${me.id}`).emit('friend:update');
}
