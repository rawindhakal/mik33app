import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import {
  listBuzz, createPost, toggleBuzzLike, reactToBuzz, listReactors, visibleBuzz, listComments, addComment,
  listUserPosts, deleteBuzzPost, getPost, editPost, togglePin, repost, undoRepost, tipPost, listTips,
  toggleCommentLike, deleteComment, reportContent,
} from '../buzz.js';

export const buzzRouter = Router();
const fail = (res, r) => res.status(r.status || 400).json({ error: r.error });

buzzRouter.get('/', authRequired, (req, res) => {
  res.json({
    items: listBuzz({
      filter: String(req.query.filter || 'all'),
      limit: Number(req.query.limit || 50),
      viewer: req.user,
      tag: String(req.query.tag || ''),
      before: Number(req.query.before || 0),
    }),
  });
});

buzzRouter.get('/user/:id', authRequired, (req, res) => {
  const userId = Number(req.params.id);
  if (!userId) return res.status(400).json({ error: 'Invalid user' });
  res.json({ items: listUserPosts({ userId, viewer: req.user, limit: Number(req.query.limit || 30) }) });
});

buzzRouter.post('/', authRequired, writeLimiter, (req, res) => {
  const r = createPost(req.user, req.body || {});
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ ok: true, item: r.item });
});

// Comment actions come before '/:id' routes so "comments" is never read as a post id.
buzzRouter.post('/comments/:cid/like', authRequired, writeLimiter, (req, res) => {
  const r = toggleCommentLike(Number(req.params.cid), req.user.id);
  if (!r) return res.status(404).json({ error: 'Comment not found' });
  res.json(r);
});
buzzRouter.post('/comments/:cid/report', authRequired, writeLimiter, (req, res) => {
  const r = reportContent('comment', Number(req.params.cid), req.user, req.body || {});
  if (r.error) return fail(res, r);
  res.json(r);
});
buzzRouter.delete('/comments/:cid', authRequired, writeLimiter, (req, res) => {
  const r = deleteComment(Number(req.params.cid), req.user);
  if (r.error) return fail(res, r);
  res.json(r);
});

buzzRouter.get('/:id', authRequired, (req, res) => {
  const item = getPost(Number(req.params.id), req.user);
  if (!item) return res.status(404).json({ error: 'Post not found' });
  res.json({ item });
});

buzzRouter.delete('/:id', authRequired, writeLimiter, (req, res) => {
  const r = deleteBuzzPost(Number(req.params.id), req.user);
  if (r.error) return fail(res, r);
  res.json(r);
});

buzzRouter.patch('/:id', authRequired, writeLimiter, (req, res) => {
  const r = editPost(Number(req.params.id), req.user, req.body || {});
  if (r.error) return fail(res, r);
  res.json(r);
});

buzzRouter.post('/:id/pin', authRequired, writeLimiter, (req, res) => {
  const r = togglePin(Number(req.params.id), req.user);
  if (r.error) return fail(res, r);
  res.json(r);
});

buzzRouter.post('/:id/like', authRequired, writeLimiter, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  res.json(toggleBuzzLike(row.id, req.user.id));
});

buzzRouter.post('/:id/react', authRequired, writeLimiter, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  const r = reactToBuzz(row.id, req.user.id, String(req.body?.emoji || '❤️'));
  if (r?.error) return res.status(400).json(r);
  res.json(r);
});

buzzRouter.get('/:id/reactions', authRequired, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  res.json({ reactions: listReactors(row.id) });
});

buzzRouter.get('/:id/comments', authRequired, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  res.json({ comments: listComments(row.id, req.user.id) });
});

buzzRouter.post('/:id/comments', authRequired, writeLimiter, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  const content = String(req.body?.text || '').trim().slice(0, 220);
  if (!content) return res.status(400).json({ error: 'Write a comment first' });
  const r = addComment(row, req.user, content, req.body?.parentId);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ ok: true, count: r.count, id: r.id, comments: listComments(row.id, req.user.id) });
});

buzzRouter.post('/:id/repost', authRequired, writeLimiter, (req, res) => {
  const r = repost(Number(req.params.id), req.user, req.body || {});
  if (r.error) return fail(res, r);
  res.json(r);
});
buzzRouter.delete('/:id/repost', authRequired, writeLimiter, (req, res) => {
  const r = undoRepost(Number(req.params.id), req.user);
  if (r.error) return fail(res, r);
  res.json(r);
});

buzzRouter.get('/:id/tips', authRequired, (req, res) => {
  const r = listTips(Number(req.params.id), req.user);
  if (r.error) return fail(res, r);
  res.json(r);
});

buzzRouter.post('/:id/tip', authRequired, writeLimiter, (req, res) => {
  const r = tipPost(Number(req.params.id), req.user, req.body?.code);
  if (r.error) return fail(res, r);
  res.json(r);
});

buzzRouter.post('/:id/report', authRequired, writeLimiter, (req, res) => {
  const r = reportContent('post', Number(req.params.id), req.user, req.body || {});
  if (r.error) return fail(res, r);
  res.json(r);
});
