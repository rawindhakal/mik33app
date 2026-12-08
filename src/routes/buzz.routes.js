import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { listBuzz, postBuzz, toggleBuzzLike } from '../buzz.js';

export const buzzRouter = Router();

buzzRouter.get('/', authRequired, (req, res) => {
  const filter = String(req.query.filter || 'all');
  const limit = Number(req.query.limit || 50);
  res.json({ items: listBuzz({ filter, limit, viewerId: req.user.id }) });
});

buzzRouter.post('/', authRequired, writeLimiter, (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 220);
  if (text.length < 2) return res.status(400).json({ error: 'Write at least 2 characters to post a Buzz.' });
  const item = postBuzz({
    kind: 'post',
    actor: req.user,
    icon: '📣',
    headline: `@${req.user.username} buzzed`,
    detail: text,
  });
  res.json({ ok: true, item });
});

buzzRouter.post('/:id/like', authRequired, writeLimiter, (req, res) => {
  const out = toggleBuzzLike(Number(req.params.id), req.user.id);
  if (!out) return res.status(404).json({ error: 'Buzz item not found' });
  res.json(out);
});
