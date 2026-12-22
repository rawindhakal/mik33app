// Discover: search, typeahead, trending tags, tag pages, collections and creator insights.
import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { writeLimiter, createRateLimiter } from '../security.js';
import { can } from '../perms.js';
import { db } from '../db.js';
import { listBuzz, searchPosts, listCollectionPosts, listHistory, toGridItem } from '../buzz.js';
import {
  suggest, searchPeople, searchRooms, searchTags, trendingTags, tagInfo, toggleTagFollow, banTag, logSearch, creatorInsights,
  listCollections, createCollection, renameCollection, deleteCollection, cleanTagName,
} from '../discover.js';

export const discoverRouter = Router();
const fail = (res, r) => res.status(r.status || 400).json({ error: r.error });
const searchLimiter = createRateLimiter({ windowMs: 60_000, max: 90, message: 'Searching too fast, please slow down.' });

discoverRouter.get('/search', authRequired, searchLimiter, (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  const type = ['posts', 'tags', 'people', 'rooms'].includes(req.query.type) ? req.query.type : 'posts';
  if (!q) return res.json({ type, items: [] });
  let items;
  if (type === 'posts') items = searchPosts(q, req.user, { before: Number(req.query.before || 0), limit: Number(req.query.limit || 20) });
  else if (type === 'tags') items = searchTags(q);
  else if (type === 'people') items = searchPeople(q, req.user);
  else items = searchRooms(q);
  if (!req.query.before) logSearch(req.user.id, q, items.length);
  res.json({ type, items: req.query.layout === 'grid' && type === 'posts' ? items.map(toGridItem) : items });
});

discoverRouter.get('/suggest', authRequired, searchLimiter, (req, res) => {
  res.json(suggest(String(req.query.q || '').slice(0, 40), req.user));
});

discoverRouter.get('/trending', authRequired, (req, res) => {
  res.json({ tags: trendingTags({ hours: Number(req.query.hours || 24), limit: Math.min(30, Number(req.query.limit || 20)) }), rooms: searchRooms('', 6) });
});

discoverRouter.get('/tag/:name', authRequired, (req, res) => {
  const info = tagInfo(req.params.name, req.user.id);
  if (!info) return res.status(404).json({ error: 'No posts with this tag yet' });
  res.json(info);
});
discoverRouter.post('/tag/:name/follow', authRequired, writeLimiter, (req, res) => {
  const r = toggleTagFollow(req.user.id, req.params.name);
  if (!r) return res.status(404).json({ error: 'Tag not found' });
  res.json(r);
});
// Moderation: ban or unban a tag (also removes it from search and trending).
discoverRouter.post('/tag/:name/ban', authRequired, writeLimiter, (req, res) => {
  if (!can(req.user, 'content.moderate')) return res.status(403).json({ error: 'Not allowed' });
  const banned = req.body?.banned !== false;
  const name = cleanTagName(req.params.name);
  if (!name) return res.status(400).json({ error: 'Invalid tag' });
  banTag(name, banned);
  db.prepare('INSERT INTO admin_audit_logs (admin_id, admin_name, action, target, detail) VALUES (?, ?, ?, ?, ?)')
    .run(req.user.id, req.user.username, banned ? 'tag.ban' : 'tag.unban', `#${name}`, '');
  res.json({ ok: true, banned });
});

discoverRouter.get('/history', authRequired, (req, res) => {
  const items = listHistory(req.user);
  res.json({ items: req.query.layout === 'grid' ? items.map(toGridItem) : items });
});

discoverRouter.get('/insights', authRequired, (req, res) => res.json(creatorInsights(req.user.id)));

// ---- collections -------------------------------------------------------------------------------------------
discoverRouter.get('/collections', authRequired, (req, res) => res.json({ collections: listCollections(req.user.id) }));
discoverRouter.post('/collections', authRequired, writeLimiter, (req, res) => {
  const r = createCollection(req.user.id, req.body?.name, req.body?.isPrivate !== false);
  if (r.error) return fail(res, r);
  res.json(r);
});
discoverRouter.patch('/collections/:id', authRequired, writeLimiter, (req, res) => {
  const r = renameCollection(req.user.id, Number(req.params.id), req.body || {});
  if (r.error) return fail(res, r);
  res.json(r);
});
discoverRouter.delete('/collections/:id', authRequired, writeLimiter, (req, res) => {
  const r = deleteCollection(req.user.id, Number(req.params.id));
  if (r.error) return fail(res, r);
  res.json(r);
});
discoverRouter.get('/collections/:id/items', authRequired, (req, res) => {
  const r = listCollectionPosts(Number(req.params.id), req.user, { before: Number(req.query.before || 0) });
  if (!r) return res.status(404).json({ error: 'Collection not found' });
  res.json({ collection: r.collection, items: req.query.layout === 'grid' ? r.items.map(toGridItem) : r.items });
});
