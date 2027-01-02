import { newUserProblem } from '../roles.js';
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { publicUser } from '../auth.js';
import { writeLimiter } from '../security.js';
import { isOnline } from '../realtime.js';
import { followUser, unfollowUser, isFollowing, areFriends, isBlockedEitherWay, isMuted, counts, officialId } from '../social.js';

export const socialRouter = Router();

function relation(me, otherId) {
  return {
    following: isFollowing(me, otherId),
    followedBy: isFollowing(otherId, me),
    friend: areFriends(me, otherId),
    blocked: isBlockedEitherWay(me, otherId),
    muted: isMuted(me, otherId),
    official: otherId === officialId,
  };
}

// Counts + how I relate to this person (profile header, follow button, Message).
socialRouter.get('/profile/:id', authRequired, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) return res.status(404).json({ error: 'User not found' });
  const posts = db.prepare("SELECT COUNT(*) c FROM buzz_feed WHERE actor_id = ? AND kind = 'post' AND (audience = 'public' OR audience IS NULL OR audience = '')").get(id).c;
  res.json({ ...counts(id), posts, relation: relation(req.user.id, id) });
});

socialRouter.post('/follow/:id', authRequired, writeLimiter, (req, res) => {
  const tooMany = newUserProblem(req.user, 'follow');
  if (tooMany) return res.status(429).json({ error: tooMany, code: 'NEW_USER' });
  const id = Number(req.params.id);
  if (!id || id === req.user.id) return res.status(400).json({ error: 'Invalid user' });
  if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND is_banned = 0').get(id)) return res.status(404).json({ error: 'User not found' });
  if (isBlockedEitherWay(req.user.id, id)) return res.status(403).json({ error: 'You can’t follow this person.' });
  followUser(req.user.id, id);
  res.json({ ok: true, ...counts(id), relation: relation(req.user.id, id) });
});

socialRouter.delete('/follow/:id', authRequired, writeLimiter, (req, res) => {
  const id = Number(req.params.id);
  if (id === officialId) return res.status(400).json({ error: 'Everyone follows the official mivoo account.' });
  unfollowUser(req.user.id, id);
  res.json({ ok: true, ...counts(id), relation: relation(req.user.id, id) });
});

function listPeople(req, res, sql) {
  const id = Number(req.params.id);
  const rows = db.prepare(sql).all(id);
  const mine = new Set(db.prepare('SELECT followee_id FROM follows WHERE follower_id = ?').all(req.user.id).map((r) => r.followee_id));
  res.json({
    users: rows.map((u) => ({ ...publicUser(u), online: isOnline(u.id), following: mine.has(u.id), isMe: u.id === req.user.id })),
  });
}
socialRouter.get('/followers/:id', authRequired, (req, res) => listPeople(req, res,
  `SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followee_id = ? AND u.is_banned = 0 ORDER BY f.created_at DESC LIMIT 300`));
socialRouter.get('/following/:id', authRequired, (req, res) => listPeople(req, res,
  `SELECT u.* FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? AND u.is_banned = 0 ORDER BY f.created_at DESC LIMIT 300`));

// Muting hides someone's posts from your feed without telling them (blocking is in /community/blocks).
socialRouter.get('/mutes', authRequired, (req, res) => {
  const rows = db.prepare('SELECT u.* FROM user_mutes m JOIN users u ON u.id = m.muted_user_id WHERE m.user_id = ? ORDER BY m.created_at DESC').all(req.user.id);
  res.json({ muted: rows.map((u) => publicUser(u)) });
});
socialRouter.post('/mute/:id', authRequired, writeLimiter, (req, res) => {
  const id = Number(req.params.id);
  if (!id || id === req.user.id || id === officialId) return res.status(400).json({ error: 'You can’t mute this account.' });
  db.prepare('INSERT OR IGNORE INTO user_mutes (user_id, muted_user_id) VALUES (?, ?)').run(req.user.id, id);
  res.json({ ok: true, relation: relation(req.user.id, id) });
});
socialRouter.delete('/mute/:id', authRequired, writeLimiter, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM user_mutes WHERE user_id = ? AND muted_user_id = ?').run(req.user.id, id);
  res.json({ ok: true, relation: relation(req.user.id, id) });
});
