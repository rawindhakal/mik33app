// The staff desk: what Customer Support and country staff may do in the admin panel, and nothing more.
// Mounted inside adminRouter, so sign-in, the role gate and the second step are already checked.
import { Router } from 'express';
import { db } from '../db.js';
import { outranks, isSuperAdmin } from '../perms.js';
import { COUNTRY_ROLES, DESK_ROLES } from '../roles.js';
import * as S from '../safety.js';
import * as P from '../platform.js';
import { sendPasswordReset } from './auth.routes.js';

const LIMITS = { country_mod: { kinds: ['warn', 'note', 'restrict'], hours: 24 }, country_admin: { kinds: ['warn', 'note', 'restrict', 'suspend'], hours: 168 } };
const countryOf = (u) => String(u.geo_country_code || (String(u.country || '').length === 2 ? u.country : '')).toUpperCase();
const maskEmail = (e) => String(e || '').replace(/^(.{0,2})[^@]*/, '$1***');
const userById = (id) => db.prepare('SELECT * FROM users WHERE id = ? AND is_bot = 0').get(Number(id));

export function deskRouter(logAudit) {
  const r = Router();
  const me = (req) => req.user;
  const isSupport = (a) => a.role === 'support' || isSuperAdmin(a);
  const isCountry = (a) => COUNTRY_ROLES.includes(a.role);
  const inCountry = (a, u) => isCountry(a) && !!a.role_country && countryOf(u) === String(a.role_country).toUpperCase() && outranks(a, u);

  r.use((req, res, next) => (DESK_ROLES.includes(req.user.role) || isSuperAdmin(req.user) ? next() : res.status(403).json({ error: 'This desk is for support and country staff.' })));

  const answer = (res, out, req, action, target) => {
    if (out?.error) return res.status(out.status || 400).json({ error: out.error });
    logAudit(req.user, action, target, JSON.stringify(req.body || {}).slice(0, 150));
    return res.json(out || { ok: true });
  };

  r.get('/', (req, res) => {
    const a = me(req);
    res.json({
      role: a.role, country: a.role_country || '', tickets: isSupport(a), moderation: isCountry(a),
      limits: LIMITS[a.role] || null, appoint: a.role === 'country_admin',
    });
  });

  // Support looks one person up; country staff see their own country. Limited details only.
  r.get('/users', (req, res) => {
    const a = me(req), q = String(req.query.q || '').trim().replace(/^@/, '').toLowerCase();
    let rows = [];
    if (isSupport(a)) {
      if (q.length >= 3) rows = db.prepare('SELECT * FROM users WHERE is_bot = 0 AND (username LIKE ? OR lower(email) = ?) LIMIT 20').all(`${q.replace(/[%_]/g, '')}%`, q);
    } else if (a.role_country) {
      rows = db.prepare(`SELECT * FROM users WHERE is_bot = 0 AND username LIKE ? AND upper(COALESCE(NULLIF(geo_country_code, ''), country)) = ? ORDER BY id DESC LIMIT 50`)
        .all(`%${q.replace(/[%_]/g, '')}%`, String(a.role_country).toUpperCase());
    }
    res.json({
      users: rows.map((u) => ({
        id: u.id, username: u.username, displayName: u.display_name, role: u.role, level: u.level, country: countryOf(u), joined: u.created_at,
        banned: !!u.is_banned, restricted: Number(u.restricted_until || 0) > Date.now(), canAct: isSupport(a) ? u.role === 'user' : inCountry(a, u),
        ...(isSupport(a) ? { email: maskEmail(u.email), emailVerified: !!u.email_verified } : {}),
      })),
    });
  });

  // Account recovery: the code goes to the person's own email, never to the staff member.
  r.post('/users/:id/send-reset', async (req, res) => {
    const u = userById(req.params.id);
    if (!isSupport(me(req))) return res.status(403).json({ error: 'Only Customer Support does account recovery.' });
    if (!u || u.role !== 'user' || u.is_founder) return res.status(403).json({ error: 'Staff accounts are recovered by a Super Admin.' });
    return answer(res, await sendPasswordReset(u.email), req, 'desk:send-reset', `@${u.username}`);
  });

  r.post('/users/:id/action', (req, res) => {
    const a = me(req), u = userById(req.params.id), rule = LIMITS[a.role];
    if (!rule || !u || !inCountry(a, u)) return res.status(403).json({ error: 'This account is outside your area.' });
    const { kind, reason } = req.body || {};
    const hours = Math.floor(Number(req.body?.hours) || 0);
    if (!rule.kinds.includes(kind)) return res.status(403).json({ error: 'Your role cannot do that.' });
    if (hours > rule.hours) return res.status(403).json({ error: `Your role can do this for up to ${rule.hours} hours.` });
    if (!String(reason || '').trim()) return res.status(400).json({ error: 'Give a reason.' });
    return answer(res, S.sanction(a, u.id, { kind, reason, hours }), req, `desk:${kind}`, `@${u.username}`);
  });

  r.post('/users/:id/country-mod', (req, res) => {
    const a = me(req), u = userById(req.params.id);
    if (a.role !== 'country_admin' || !u || !inCountry(a, u) || !['user', 'country_mod'].includes(u.role)) return res.status(403).json({ error: 'You can appoint members of your own country.' });
    const on = !!req.body?.on;
    db.prepare('UPDATE users SET role = ?, role_country = ? WHERE id = ?').run(on ? 'country_mod' : 'user', on ? a.role_country : '', u.id);
    return answer(res, { ok: true }, req, 'desk:country-mod', `@${u.username}`);
  });

  r.get('/reports', (req, res) => {
    const a = me(req);
    if (!isCountry(a)) return res.json({ items: [] });
    const items = S.queue().filter((g) => { const u = g.author && userById(g.author.id); return u && inCountry(a, u); });
    return res.json({ items });
  });

  r.post('/reports/resolve', (req, res) => {
    const a = me(req), rule = LIMITS[a.role];
    const { kind, targetId, action, reason } = req.body || {};
    const item = S.queue().find((g) => g.kind === kind && g.targetId === Number(targetId));
    const u = item?.author && userById(item.author.id);
    if (!rule || !u || !inCountry(a, u)) return res.status(403).json({ error: 'This report is outside your area.' });
    if (!['dismiss', 'remove', ...rule.kinds.filter((k) => k === 'warn' || k === 'suspend')].includes(action)) return res.status(403).json({ error: 'Your role cannot do that.' });
    if (item.urgent && action === 'dismiss') return res.status(403).json({ error: 'A child-safety report goes to the global team.' });
    const hours = Math.min(rule.hours, Math.max(1, Math.floor(Number(req.body?.hours) || 24)));
    return answer(res, S.resolveTarget(a, { kind, targetId: Number(targetId), action, reason, hours }, a.role === 'country_admin'), req, `desk:report-${action}`, `@${u.username}`);
  });

  const support = (req, res, next) => (isSupport(me(req)) ? next() : res.status(403).json({ error: 'Only Customer Support handles requests.' }));
  r.get('/tickets', support, (req, res) => res.json({ tickets: P.allTickets(req.query.status) }));
  r.post('/tickets/:id/reply', support, (req, res) => answer(res, P.replyTicket(Number(req.params.id), req.user, req.body?.body, true), req, 'support:reply', req.params.id));
  r.post('/tickets/:id/close', support, (req, res) => {
    db.prepare("UPDATE support_tickets SET status = 'closed' WHERE id = ?").run(Number(req.params.id));
    return answer(res, { ok: true }, req, 'support:close', req.params.id);
  });
  return r;
}
