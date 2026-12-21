// Places: find businesses near you or by name, and open a place page. Used to check a post in somewhere.
import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { createRateLimiter } from '../security.js';
import { nearby, search, getPlace, validCoords, placeStats, addPlace, placeCategories } from '../places.js';
import { listBuzz, toGridItem } from '../buzz.js';

export const placesRouter = Router();
const limiter = createRateLimiter({ windowMs: 60_000, max: 40, message: 'Too many place lookups, please slow down.' });
const num = (v) => (v === undefined || v === '' ? NaN : Number(v));

// Your position is used for this one answer only: it is not stored or logged.
placesRouter.get('/nearby', authRequired, limiter, async (req, res) => {
  const lat = num(req.query.lat), lon = num(req.query.lon);
  if (!validCoords(lat, lon)) return res.status(400).json({ error: 'Location is missing or invalid' });
  res.setHeader('Cache-Control', 'no-store');
  res.json(await nearby(lat, lon, { radius: Number(req.query.radius || 500), limit: Number(req.query.limit || 25) }));
});

placesRouter.get('/search', authRequired, limiter, async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (q.length < 2) return res.json({ items: [] });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ items: await search(q, { lat: num(req.query.lat), lon: num(req.query.lon), limit: Number(req.query.limit || 20) }) });
});

const addLimiter = createRateLimiter({ windowMs: 3_600_000, max: 20, message: 'Too many new places, please try again later.' });
placesRouter.get('/categories', authRequired, (req, res) => res.json({ items: placeCategories() }));
// A member adds a missing business at the spot they are standing. The place is public map data; your account is not shown on it.
placesRouter.post('/', authRequired, addLimiter, (req, res) => {
  const r = addPlace(req.user.id, req.body || {});
  if (r.error) return res.status(r.error.includes('a day') ? 429 : 400).json({ error: r.error });
  res.status(r.existing ? 200 : 201).json(r);
});

placesRouter.get('/stats', authRequired, (req, res) => res.json(placeStats()));

placesRouter.get('/:id', authRequired, (req, res) => {
  const place = getPlace(req.params.id);
  if (!place) return res.status(404).json({ error: 'Place not found' });
  const posts = listBuzz({ placeId: place.id, viewer: req.user, limit: Number(req.query.limit || 30), before: Number(req.query.before || 0) });
  res.json({ place, posts: req.query.layout === 'grid' ? posts.map(toGridItem) : posts });
});
