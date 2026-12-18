import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { webPushConfig, androidPushConfig, saveToken, dropToken } from '../push.js';
import { writeLimiter } from '../security.js';

export const pushRouter = Router();

// Public web config (these Firebase web keys are not secrets); tells the PWA whether push is available.
pushRouter.get('/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.json({ enabled: !!webPushConfig(), ...(webPushConfig() || {}), android: androidPushConfig() });
});

pushRouter.post('/register', authRequired, writeLimiter, (req, res) => {
  const token = String(req.body?.token || '');
  if (token.length < 20 || token.length > 4096) return res.status(400).json({ error: 'Invalid push token' });
  saveToken(req.user.id, token, req.body?.platform);
  res.json({ ok: true });
});

pushRouter.post('/unregister', authRequired, (req, res) => {
  const token = String(req.body?.token || '');
  if (token) dropToken(token, req.user.id);
  res.json({ ok: true });
});
