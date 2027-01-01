// What the apps themselves call: status, reporting, appeals and support.
import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { getUserByLogin, verifyPassword } from '../auth.js';
import { appStatus } from '../switches.js';
import { reportThing, openAppeal } from '../safety.js';
import { sessions, signOutOthers, myReports, exportData } from '../account.js';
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

opsRouter.get('/me/sessions', authRequired, (req, res) => res.json({ sessions: sessions(req.user.id, req.sessionId) }));
opsRouter.post('/me/sessions/sign-out-others', authRequired, writeLimiter, (req, res) => send(res, signOutOthers(req.user.id, req.sessionId)));
opsRouter.get('/me/reports', authRequired, (req, res) => res.json({ reports: myReports(req.user.id) }));
const sendData = (res, userId, username) => {
  res.setHeader('Cache-Control', 'no-store');
  res.attachment(`mig33-my-data-${username}.json`).send(JSON.stringify(exportData(userId), null, 2));
};
opsRouter.get('/me/export', authRequired, writeLimiter, (req, res) => sendData(res, req.user.id, req.user.username));

// The phone app hands the download to the browser, which is not signed in: a link that works once.
const links = new Map();
opsRouter.post('/me/export-link', authRequired, writeLimiter, (req, res) => {
  for (const [k, v] of links) if (v.until < Date.now()) links.delete(k);
  const key = crypto.randomBytes(24).toString('base64url');
  links.set(key, { userId: req.user.id, username: req.user.username, until: Date.now() + 2 * 60000 });
  res.json({ path: `/api/export/${key}` });
});
opsRouter.get('/export/:key', (req, res) => {
  const link = links.get(req.params.key);
  links.delete(req.params.key);
  if (!link || link.until < Date.now()) return res.status(404).json({ error: 'This link has expired. Ask for a new one in the app.' });
  sendData(res, link.userId, link.username);
});

opsRouter.get('/support', authRequired, (req, res) => res.json({ tickets: ticketsOf(req.user.id) }));
opsRouter.post('/support', authRequired, writeLimiter, (req, res) => {
  const r = openTicket(req.user, req.body?.subject, req.body?.body);
  if (r.ok) alertTeam('support', 'A new support request is waiting.', { cooldownMin: 180 });
  send(res, r);
});
opsRouter.post('/support/:id', authRequired, writeLimiter, (req, res) => send(res, replyTicket(Number(req.params.id), req.user, req.body?.body, false)));
