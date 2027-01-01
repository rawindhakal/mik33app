// What the apps themselves call: status, reporting, appeals and support.
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { getUserByLogin, verifyPassword } from '../auth.js';
import { appStatus } from '../switches.js';
import { reportThing, openAppeal } from '../safety.js';
import { openTicket, replyTicket, ticketsOf, alertTeam } from '../platform.js';

export const opsRouter = Router();
const send = (res, r) => (r.error ? res.status(r.status || 400).json({ error: r.error }) : res.json(r));

opsRouter.get('/app/status', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.json(appStatus()); });
opsRouter.post('/report', authRequired, writeLimiter, (req, res) => send(res, reportThing(req.user, req.body || {})));

// A banned person cannot sign in, so they prove who they are with their password.
opsRouter.post('/appeal', writeLimiter, (req, res) => {
  const { login, password, text } = req.body || {};
  const user = getUserByLogin(String(login || '').trim());
  if (!user || user.locked_until > Date.now()) return res.status(401).json({ error: 'Invalid credentials' });
  if (!verifyPassword(String(password || ''), user.password_hash)) {
    // Wrong guesses here count against the account like wrong sign-ins.
    const fails = (user.failed_logins || 0) + 1;
    db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(fails >= 5 ? 0 : fails, fails >= 5 ? Date.now() + 15 * 60000 : 0, user.id);
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (!user.is_banned) return res.status(400).json({ error: 'This account is not banned.' });
  const r = openAppeal(user.id, text);
  if (r.ok) alertTeam('appeals', 'A new ban appeal is waiting.', { cooldownMin: 180 });
  send(res, r);
});

opsRouter.get('/support', authRequired, (req, res) => res.json({ tickets: ticketsOf(req.user.id) }));
opsRouter.post('/support', authRequired, writeLimiter, (req, res) => {
  const r = openTicket(req.user, req.body?.subject, req.body?.body);
  if (r.ok) alertTeam('support', 'A new support request is waiting.', { cooldownMin: 180 });
  send(res, r);
});
opsRouter.post('/support/:id', authRequired, writeLimiter, (req, res) => send(res, replyTicket(Number(req.params.id), req.user, req.body?.body, false)));
