import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { listBuzz, postBuzz, toggleBuzzLike, visibleBuzz, listComments, addComment, listUserPosts, deleteBuzzPost } from '../buzz.js';
import { ownPhotoUrl } from '../uploads.js';

export const buzzRouter = Router();

buzzRouter.get('/', authRequired, (req, res) => {
  const filter = String(req.query.filter || 'all');
  const limit = Number(req.query.limit || 50);
  res.json({ items: listBuzz({ filter, limit, viewer: req.user }) });
});

buzzRouter.get('/user/:id', authRequired, (req, res) => {
  const userId = Number(req.params.id);
  if (!userId) return res.status(400).json({ error: 'Invalid user' });
  res.json({ items: listUserPosts({ userId, viewer: req.user, limit: Number(req.query.limit || 30) }) });
});

buzzRouter.delete('/:id', authRequired, writeLimiter, (req, res) => {
  const r = deleteBuzzPost(Number(req.params.id), req.user);
  if (r.error) return res.status(r.status || 400).json({ error: r.error });
  res.json(r);
});

buzzRouter.post('/', authRequired, writeLimiter, (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 220);
  const imageUrl = ownPhotoUrl(req.body?.imageUrl, req.user.id);
  if (!imageUrl && text.length < 2) return res.status(400).json({ error: 'Write at least 2 characters or add a photo.' });
  const item = postBuzz({
    kind: 'post',
    actor: req.user,
    icon: imageUrl ? '📸' : '📣',
    headline: imageUrl ? `@${req.user.username} shared a photo` : `@${req.user.username} buzzed`,
    detail: text,
    imageUrl,
    audience: req.body?.audience,
  });
  res.json({ ok: true, item });
});

buzzRouter.post('/:id/like', authRequired, writeLimiter, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  res.json(toggleBuzzLike(row.id, req.user.id));
});

buzzRouter.get('/:id/comments', authRequired, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  res.json({ comments: listComments(row.id) });
});

buzzRouter.post('/:id/comments', authRequired, writeLimiter, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  const content = String(req.body?.text || '').trim().slice(0, 220);
  if (!content) return res.status(400).json({ error: 'Write a comment first' });
  const count = addComment(row, req.user, content);
  res.json({ ok: true, count, comments: listComments(row.id) });
});
