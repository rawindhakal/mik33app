import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { createRateLimiter } from '../security.js';
import { phoneStatus, startVerification, validSignature, handleMessage } from '../whatsapp.js';

export const whatsappRouter = Router();
const startLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, max: 6, keyFn: (req) => `wa:${req.user.id}`,
  message: 'Too many verification attempts. Try again in a few minutes.',
});

whatsappRouter.get('/status', authRequired, (req, res) => res.json(phoneStatus(req.user.id)));

whatsappRouter.post('/start', authRequired, startLimiter, (req, res) => {
  const r = startVerification(req.user, req.body?.phone);
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.json(r);
});

// Called by the gateway. server.js gives this path the raw body so the signature can be checked.
whatsappRouter.post('/webhook', async (req, res) => {
  if (!validSignature(req.body, req.get('x-webhook-hmac'))) return res.status(401).json({ error: 'Bad signature' });
  let event;
  try { event = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Bad JSON' }); }
  await handleMessage(event);
  res.json({ ok: true });
});
