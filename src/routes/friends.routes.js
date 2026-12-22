import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { publicUser } from '../auth.js';
import { listAlerts, archiveAlert } from '../alerts.js';
import { isOnline } from '../realtime.js';
import { writeLimiter, createRateLimiter } from '../security.js';
import { myPhone, addPhone, matchContacts, MAX_NUMBERS } from '../contacts.js';
import { followUser, unfollowUser, isFollowing, areFriends, isBlockedEitherWay } from '../social.js';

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

// Friends (people who follow each other) and the followers you have not followed back.
// `incoming`/`outgoing` stay empty for app versions that still read them.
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

  const followBack = db
    .prepare(
      `SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id
       WHERE f.followee_id = ? AND u.is_banned = 0
         AND NOT EXISTS (SELECT 1 FROM follows m WHERE m.follower_id = ? AND m.followee_id = u.id)
       ORDER BY f.created_at DESC LIMIT 50`
    )
    .all(me, me)
    .map(decorate);

  res.json({ friends, followBack, incoming: [], outgoing: [] });
});

// Search for people to follow (excludes self).
friendsRouter.get('/search', authRequired, (req, res) => {
  const q = `%${(req.query.q || '').replace(/[%_]/g, '')}%`;
  if ((req.query.q || '').length < 1) return res.json({ users: [] });
  const me = req.user.id;
  const rows = db
    .prepare(
      `SELECT * FROM users WHERE (username LIKE ? OR display_name LIKE ?) AND id != ? AND is_banned = 0 LIMIT 15`
    )
    .all(q, q, me);

  res.json({
    users: rows.map((u) => {
      const following = isFollowing(me, u.id);
      const followedBy = isFollowing(u.id, me);
      return {
        ...decorate(u),
        following,
        followedBy,
        relation: following && followedBy ? 'friend' : following ? 'following' : followedBy ? 'follower' : 'none',
      };
    }),
  });
});

// Find friends from the address book.
const contactLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, max: 30, keyFn: (req) => `contacts:${req.user.id}`,
  message: 'You have searched your contacts many times. Try again in an hour.',
});

friendsRouter.get('/phone', authRequired, (req, res) => res.json(myPhone(req.user.id)));

friendsRouter.post('/phone', authRequired, writeLimiter, (req, res) => {
  const r = addPhone(req.user.id, req.body?.phone);
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.json(myPhone(req.user.id));
});

friendsRouter.post('/contacts', authRequired, contactLimiter, (req, res) => {
  const numbers = req.body?.numbers;
  if (!Array.isArray(numbers) || !numbers.length) return res.status(400).json({ error: 'No phone numbers to look for.' });
  const me = req.user.id;
  res.json({
    checked: Math.min(numbers.length, MAX_NUMBERS),
    users: matchContacts(req.user, numbers).map(({ user, number }) => {
      const following = isFollowing(me, user.id);
      const followedBy = isFollowing(user.id, me);
      return {
        ...decorate(user),
        number,
        verifiedPhone: user.phone === user.phone_verified,
        following,
        followedBy,
        relation: following && followedBy ? 'friend' : following ? 'following' : followedBy ? 'follower' : 'none',
      };
    }),
  });
});

// Older app versions send "friend requests": they now simply follow.
friendsRouter.post('/request', authRequired, writeLimiter, (req, res) => {
  const target = Number(req.body.userId);
  if (!target || target === req.user.id) return res.status(400).json({ error: 'Invalid user' });
  if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND is_banned = 0').get(target)) {
    return res.status(404).json({ error: 'User not found' });
  }
  if (isBlockedEitherWay(req.user.id, target)) return res.status(403).json({ error: 'You can’t follow this person.' });
  followUser(req.user.id, target);
  res.json({ ok: true, accepted: areFriends(req.user.id, target) });
});

// "Remove friend" is unfollowing them.
friendsRouter.post('/remove', authRequired, (req, res) => {
  unfollowUser(req.user.id, Number(req.body.userId));
  res.json({ ok: true });
});

// Alerts (mikAlert) inbox — with live pending status + archive support.
friendsRouter.get('/alerts', authRequired, (req, res) => {
  const includeAll = req.query.includeArchived === '1';
  const archivedOnly = req.query.archived === '1';
  const alerts = listAlerts(req.user.id, { archived: archivedOnly, includeAll });
  // A follow alert offers "Follow back" until you follow them.
  const mine = new Set(db.prepare('SELECT followee_id FROM follows WHERE follower_id = ?').all(req.user.id).map((r) => r.followee_id));
  const decorated = alerts.map((a) => (['follow', 'friend_request', 'friend_accept'].includes(a.type)
    ? { ...a, body: { ...a.body, followingBack: mine.has(Number(a.body?.fromId || 0)) } }
    : a));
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
