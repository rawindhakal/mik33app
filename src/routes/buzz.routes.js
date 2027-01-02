import { restrictedFor, newUserProblem, isNewUser, LINK_WAIT } from '../roles.js';
import { hasLink } from '../switches.js';
import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import {
  listBuzz, createPost, toggleBuzzLike, reactToBuzz, listReactors, visibleBuzz, listComments, addComment,
  listUserPosts, deleteBuzzPost, getPost, editPost, togglePin, repost, undoRepost, tipPost, listTips,
  toggleCommentLike, deleteComment, reportContent, pinComment, toGridItem, toProfileGridItem,
} from '../buzz.js';
import { savePost, unsavePost, recordView, recordShare, setHidden } from '../discover.js';

export const buzzRouter = Router();
const fail = (res, r) => res.status(r.status || 400).json({ error: r.error });

buzzRouter.get('/', authRequired, (req, res) => {
  const items = listBuzz({
    filter: String(req.query.filter || 'all'),
    limit: Number(req.query.limit || 50),
    viewer: req.user,
    tag: String(req.query.tag || ''),
    before: Number(req.query.before || 0),
    offset: Number(req.query.offset || 0),
    placeId: Number(req.query.placeId || 0),
    eventId: Number(req.query.eventId || 0),
  });
  // layout=grid returns only what a card needs: cover, title, author and counts.
  res.json({ items: req.query.layout === 'grid' ? items.map(toGridItem) : items });
});

buzzRouter.get('/user/:id', authRequired, (req, res) => {
  const userId = Number(req.params.id);
  if (!userId) return res.status(400).json({ error: 'Invalid user' });
  const items = listUserPosts({ userId, viewer: req.user, limit: Number(req.query.limit || 30) });
  res.json({ items: req.query.layout === 'grid' ? items.map(toProfileGridItem).filter(Boolean) : items });
});

buzzRouter.post('/', authRequired, writeLimiter, (req, res) => {
  if (restrictedFor(req.user.id)) return res.status(403).json({ error: 'Your account cannot post right now.', code: 'RESTRICTED' });
  const tooMany = newUserProblem(req.user, 'post');
  if (tooMany) return res.status(429).json({ error: tooMany, code: 'NEW_USER' });
  const { title, detail, text, content: body } = req.body || {};
  if (isNewUser(req.user) && hasLink([title, detail, text, body].join(' '))) return res.status(403).json({ error: LINK_WAIT(), code: 'NEW_USER' });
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
buzzRouter.post('/comments/:cid/pin', authRequired, writeLimiter, (req, res) => {
  const r = pinComment(Number(req.params.cid), req.user);
  if (r.error) return fail(res, r);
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
  if (req.query.view === '1') recordView(item.id, req.user.id);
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
  res.json({ comments: listComments(row.id, req.user.id, req.query.sort === 'top' ? 'top' : 'new') });
});

buzzRouter.post('/:id/comments', authRequired, writeLimiter, (req, res) => {
  if (restrictedFor(req.user.id)) return res.status(403).json({ error: 'Your account cannot comment right now.', code: 'RESTRICTED' });
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Buzz item not found' });
  const content = String(req.body?.text || '').trim().slice(0, 220);
  if (!content) return res.status(400).json({ error: 'Write a comment first' });
  if (isNewUser(req.user) && hasLink(content)) return res.status(403).json({ error: LINK_WAIT(), code: 'NEW_USER' });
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

for (const [method, hidden] of [['post', true], ['delete', false]]) {
  buzzRouter[method]('/:id/not-interested', authRequired, writeLimiter, (req, res) => {
    const row = visibleBuzz(Number(req.params.id), req.user);
    if (!row) return res.status(404).json({ error: 'Buzz item not found' });
    res.json(setHidden(req.user.id, row.id, hidden));
  });
}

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

// Save to a collection: one tap goes into the default "Saved" collection.
buzzRouter.post('/:id/save', authRequired, writeLimiter, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Post not found' });
  const r = savePost(req.user.id, row.id, Number(req.body?.collectionId || 0));
  if (r.error) return fail(res, r);
  res.json(r);
});
buzzRouter.delete('/:id/save', authRequired, writeLimiter, (req, res) => {
  const r = unsavePost(req.user.id, Number(req.params.id), Number(req.query.collectionId || 0));
  if (r.error) return fail(res, r);
  res.json(r);
});
buzzRouter.post('/:id/share', authRequired, writeLimiter, (req, res) => {
  const row = visibleBuzz(Number(req.params.id), req.user);
  if (!row) return res.status(404).json({ error: 'Post not found' });
  recordShare(row.id, req.user.id);
  res.json({ ok: true });
});
