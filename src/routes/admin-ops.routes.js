// Admin side of the platform tools. Mounted inside adminRouter, so sign-in, panel access and the
// second step have already been checked.
import { Router } from 'express';
import { db, getSetting, setSetting } from '../db.js';
import { requirePerm, can, isSuperAdmin, outranks } from '../perms.js';
import { verifyPassword } from '../auth.js';
import { io } from '../realtime.js';
import * as totp from '../totp.js';
import * as P from '../platform.js';
import * as S from '../safety.js';
import { FEATURES, FEATURE_GROUPS, appStatus, featureOn, featureStates, settingKey } from '../switches.js';
import { applyGameSwitches } from '../games.js';
import { endAllLives } from '../live.js';
import { cancelEvent } from '../events.js';
import { pushAlert } from '../alerts.js';
import { deletionGraceDays } from '../account.js';
import { nudgeSettings, suggestionStats } from '../nudges.js';

export function adminOps(logAudit) {
  const r = Router();
  const moderate = requirePerm('content.moderate');
  const settings = requirePerm('settings.edit');
  // Run an action, answer its error, and write it to the audit trail.
  const act = (perm, path, fn, action) => r.post(path, perm, async (req, res) => {
    try {
      const out = await fn(req);
      if (out?.error) return res.status(out.status || 400).json({ error: out.error });
      logAudit(req.user, action, out?.username ? `@${out.username}` : String(req.params.id || ''), JSON.stringify(req.body || {}).replace(/"(code|password)":"[^"]*"/g, '"$1":"***"').slice(0, 150));
      res.json(out || { ok: true });
    } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  });
  const uid = (req) => Number(req.params.id);

  // --- Two-step sign-in (your own account) ---
  r.get('/2fa', (req, res) => res.json({ enabled: totp.enabled(req.user.id) }));
  act((_q, _s, n) => n(), '/2fa/enrol', (req) => (verifyPassword(String(req.body?.password || ''), req.user.password_hash) ? totp.enrol(req.user) : { error: 'Wrong password.', status: 403 }), '2fa:enrol');
  // A six-digit code can be guessed, so every route that accepts one shares the same few tries.
  const tries = new Map();
  const code = (path, fn) => r.post(path, (req, res) => {
    const t = (tries.get(req.user.id) || []).filter((x) => Date.now() - x < 600000);
    if (t.length >= 5) return res.status(429).json({ error: 'Too many tries. Wait a few minutes.' });
    const out = fn(req);
    if (out?.already) return res.status(409).json({ error: 'Two-step sign-in is already on.' });
    if (!out) { tries.set(req.user.id, [...t, Date.now()]); return res.status(400).json({ error: 'That code did not match. Check the time on your phone.' }); }
    tries.delete(req.user.id);
    res.json(out);
  });
  code('/2fa/confirm', (req) => {
    if (totp.enabled(req.user.id)) return { already: true };
    const recovery = totp.confirm(req.user.id, req.body?.code);
    if (!recovery) return null;
    logAudit(req.user, '2fa:on', `@${req.user.username}`, '');
    return { recovery, pass: totp.mintPass(req.user.id, req.sessionId) };
  });
  code('/2fa/verify', (req) => (totp.checkCode(req.user.id, req.body?.code) ? { pass: totp.mintPass(req.user.id, req.sessionId) } : null));
  code('/2fa/disable', (req) => {
    if (!totp.checkCode(req.user.id, req.body?.code)) return null;
    totp.disable(req.user.id);
    logAudit(req.user, '2fa:off', `@${req.user.username}`, '');
    return { ok: true };
  });

  // A private official message to one person.
  act(requirePerm('users.manage'), '/users/:id/notice', (req) => {
    const u = db.prepare('SELECT id, username FROM users WHERE id = ?').get(uid(req));
    const message = String(req.body?.message || '').trim().slice(0, 300);
    if (!u) return { error: 'User not found', status: 404 };
    if (!message) return { error: 'Write a message.' };
    pushAlert(u.id, 'system', { message: `📢 mivoo team: ${message}` });
    return { ok: true, username: u.username };
  }, 'user:notice');

  // --- Appeals and banned people coming back ---
  r.get('/appeals', requirePerm('users.ban'), (_q, res) => res.json({ appeals: S.appeals() }));
  act(requirePerm('users.ban'), '/appeals/:id', (req) => S.answerAppeal(req.user, uid(req), !!req.body?.accept, req.body?.reply), 'appeal:answer');
  r.get('/evasion', requirePerm('users.ban'), (_q, res) => res.json({ blocked: S.blockedIds(), shadow: S.shadowMuted(), ...S.duplicates() }));
  act(requirePerm('users.ban'), '/users/:id/block-devices', (req) => S.blockDevices(req.user, uid(req), req.body?.reason), 'user:block-devices');
  act(requirePerm('users.ban'), '/blocked-ids/:id/remove', (req) => { S.unblockId(uid(req)); return { ok: true }; }, 'evasion:unblock');
  act(requirePerm('users.ban'), '/users/:id/shadow', (req) => S.shadowMute(req.user, uid(req), !!req.body?.on), 'user:shadow-mute');
  act(requirePerm('users.ban'), '/shadow', (req) => {
    const u = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(String(req.body?.username || '').replace(/^@/, '').trim());
    return u ? S.shadowMute(req.user, u.id, true) : { error: 'User not found', status: 404 };
  }, 'user:shadow-mute');

  // --- Chat controls ---
  r.get('/chat-controls', moderate, (_q, res) => res.json({
    rooms: db.prepare("SELECT id, name, icon, slow_seconds AS slow, locked FROM rooms WHERE slug NOT LIKE 'dm-%' ORDER BY locked DESC, slow_seconds DESC, is_system DESC, id LIMIT 300").all(),
    linkMinLevel: Number(getSetting('link_min_level', '0')) || 0,
    domains: JSON.parse(getSetting('blocked_domains', '[]') || '[]'),
    autoHide: Number(getSetting('auto_hide_reports', '3')) || 0,
  }));
  act(moderate, '/chat-controls/rooms/:id', (req) => {
    const slow = Math.max(0, Math.min(600, Math.floor(Number(req.body?.slow) || 0)));
    const out = db.prepare("UPDATE rooms SET slow_seconds = ?, locked = ? WHERE id = ? AND slug NOT LIKE 'dm-%'").run(slow, req.body?.locked ? 1 : 0, uid(req));
    return out.changes ? { ok: true } : { error: 'Room not found', status: 404 };
  }, 'room:controls');
  act(settings, '/chat-controls/rules', (req) => {
    const b = req.body || {};
    setSetting('link_min_level', Math.max(0, Math.min(1000, Math.floor(Number(b.linkMinLevel) || 0))));
    setSetting('auto_hide_reports', Math.max(0, Math.min(100, Math.floor(Number(b.autoHide) || 0))));
    const domains = (Array.isArray(b.domains) ? b.domains : []).map((d) => String(d).toLowerCase().trim()).filter((d) => d.length > 2 && d.includes('.')).slice(0, 300);
    setSetting('blocked_domains', JSON.stringify(domains));
    return { ok: true };
  }, 'chat:rules');

  // --- Support ---
  r.get('/support', moderate, (req, res) => res.json({ tickets: P.allTickets(req.query.status) }));
  act(moderate, '/support/:id', (req) => P.replyTicket(uid(req), req.user, req.body?.body, true), 'support:reply');
  act(moderate, '/support/:id/close', (req) => { db.prepare("UPDATE support_tickets SET status = 'closed' WHERE id = ?").run(uid(req)); return { ok: true }; }, 'support:close');

  // --- Media review ---
  r.get('/media', moderate, (req, res) => res.json({ items: P.recentMedia(String(req.query.kind || 'post')) }));
  act(moderate, '/media/remove', (req) => P.removeMedia(String(req.body?.kind), Number(req.body?.id)), 'media:remove');

  // --- Events and merchants ---
  r.get('/events', moderate, (_q, res) => res.json({ events: P.adminEvents() }));
  act(moderate, '/events/:id/hide', (req) => { db.prepare('UPDATE events SET hidden = ? WHERE id = ?').run(req.body?.hidden ? 1 : 0, uid(req)); return { ok: true }; }, 'event:hide');
  act(requirePerm('users.credit'), '/events/:id/cancel', (req) => { cancelEvent(req.user, uid(req)); return { ok: true }; }, 'event:cancel-refund');
  r.get('/merchants', requirePerm('users.manage'), (_q, res) => res.json({ merchants: P.merchants() }));
  act(requirePerm('users.manage'), '/merchants/:id', (req) => P.setMerchant(uid(req), !!req.body?.active), 'merchant:status');

  // --- Wallets ---
  r.get('/fraud', requirePerm('users.credit'), (_q, res) => res.json(P.fraudSignals()));
  act(requirePerm('users.credit'), '/users/:id/freeze', (req) => {
    const t = db.prepare('SELECT id, role FROM users WHERE id = ?').get(uid(req));
    if (t && t.id !== req.user.id && !outranks(req.user, t)) return { error: 'You can only act on accounts ranked below yours.', status: 403 };
    return P.freezeWallet(uid(req), !!req.body?.frozen);
  }, 'wallet:freeze');

  // --- Scheduled announcements ---
  r.get('/schedule', requirePerm('broadcast'), (_q, res) => res.json({ items: db.prepare('SELECT * FROM scheduled_pushes ORDER BY status = \'waiting\' DESC, send_at DESC LIMIT 100').all() }));
  act(requirePerm('broadcast'), '/schedule', (req) => {
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 80), body = String(b.body || '').trim().slice(0, 300), at = Number(b.sendAt);
    if (!title || !body) return { error: 'Write a title and a message.' };
    if (!(at > Date.now() - 60000)) return { error: 'Choose a time in the future.' };
    db.prepare('INSERT INTO scheduled_pushes (title, body, send_at, country, min_level, by_name) VALUES (?, ?, ?, ?, ?, ?)')
      .run(title, body, at, String(b.country || '').trim().slice(0, 60), Math.max(0, Math.floor(Number(b.minLevel) || 0)), req.user.username);
    return { ok: true };
  }, 'push:schedule');
  act(requirePerm('broadcast'), '/schedule/:id/cancel', (req) => { db.prepare("UPDATE scheduled_pushes SET status = 'cancelled' WHERE id = ? AND status = 'waiting'").run(uid(req)); return { ok: true }; }, 'push:cancel');

  r.get('/nudges', requirePerm('broadcast'), (_q, res) => res.json({ ...nudgeSettings(), ...suggestionStats() }));
  act(requirePerm('broadcast'), '/nudges', (req) => {
    const b = req.body || {};
    setSetting('notify_live', b.live ? '1' : '0');
    setSetting('suggest_posts', b.posts ? '1' : '0');
    setSetting('suggest_per_day', Math.max(1, Math.min(4, Math.floor(Number(b.perDay) || 2))));
    setSetting('suggest_idle_hours', Math.max(1, Math.min(72, Math.floor(Number(b.idleHours) || 6))));
    return { ok: true };
  }, 'push:engagement');

  r.get('/growth', requirePerm('panel.view'), (_q, res) => res.json(P.growth()));
  r.get('/growth.csv', requirePerm('audience.export'), (req, res) => {
    const g = P.growth();
    logAudit(req.user, 'growth:export', 'csv', '');
    res.type('text/csv').attachment('mig33-growth.csv').send(['day,signups,active,messages', ...g.days.map((d) => `${d.day},${d.signups},${d.active},${d.messages}`)].join('\n'));
  });

  // --- Features: every part of the app can be switched off and on again ---
  r.get('/features', settings, (req, res) => res.json({
    groups: FEATURE_GROUPS.map(([name, list]) => ({
      name,
      items: list.map(([key, label, hint]) => ({ key, label, hint, on: getSetting(settingKey(key), key === 'user_rooms' ? '0' : '1') !== '0' })),
    })),
  }));
  act(settings, '/features', (req) => {
    const { key, on } = req.body || {};
    if (!Object.hasOwn(FEATURES, key)) return { error: 'Unknown feature', status: 400 };
    setSetting(settingKey(key), on ? '1' : '0');
    applyGameSwitches();
    if (!featureOn('live')) endAllLives(io);
    io?.emit('app:features', featureStates());
    return { ok: true, on: featureOn(key) };
  }, 'feature:switch');

  // --- Platform: maintenance, switches, deletions, backups, alerts ---
  r.get('/platform', settings, (req, res) => res.json({
    ...appStatus(), 
    maintenanceMessage: getSetting('maintenance_message', ''),
    graceDays: deletionGraceDays(),
    emailDomains: JSON.parse(getSetting('blocked_email_domains', '[]') || '[]'), reservedNames: JSON.parse(getSetting('reserved_usernames', '[]') || '[]'), autoDelete: getSetting('auto_delete', '1') !== '0',
    deletions: P.deletionQueue(),
    backups: P.listBackups(), backupAuto: getSetting('backup_auto', '1') !== '0', backupError: getSetting('backup_error', ''),
    canDownload: isSuperAdmin(req.user),
    alertReports: Number(getSetting('alert_reports', '10')), alertEmail: getSetting('alert_email', '0') === '1',
    safetyEmail: getSetting('safety_email', ''),
  }));
  act(settings, '/platform', (req) => {
    const b = req.body || {};
    const flag = (k, v) => v !== undefined && setSetting(k, v ? '1' : '0');
    const int = (k, v, min, max) => v !== undefined && setSetting(k, Math.max(min, Math.min(max, Math.floor(Number(v) || 0))));
    flag('maintenance_on', b.maintenanceOn);
    if (b.maintenanceMessage !== undefined) setSetting('maintenance_message', String(b.maintenanceMessage).slice(0, 200));
    int('min_build', b.minBuild, 0, 100000);
    for (const key of Object.keys(FEATURES)) flag(settingKey(key), b.features?.[key]);
    if (b.features) { applyGameSwitches(); if (!featureOn('live')) endAllLives(io); io?.emit('app:features', featureStates()); }
    flag('auto_delete', b.autoDelete); int('deletion_grace_days', b.graceDays, 7, 90);
    flag('backup_auto', b.backupAuto); flag('alert_email', b.alertEmail); int('alert_reports', b.alertReports, 1, 1000);
    const list = (v, ok) => JSON.stringify((Array.isArray(v) ? v : []).map((x) => String(x).toLowerCase().trim()).filter(ok).slice(0, 500));
    if (b.emailDomains !== undefined) setSetting('blocked_email_domains', list(b.emailDomains, (d) => d.includes('.') && !d.includes(' ')));
    if (b.reservedNames !== undefined) setSetting('reserved_usernames', list(b.reservedNames, (n) => /^[a-z0-9._-]{2,24}$/.test(n)));
    if (b.safetyEmail !== undefined) setSetting('safety_email', String(b.safetyEmail).trim().slice(0, 120));
    if (b.maintenanceOn) for (const s of io?.sockets.sockets.values() || []) if (!['super_admin', 'platform_admin', 'admin', 'staff', 'moderator'].includes(s.userRole)) { s.emit('maintenance', appStatus().maintenance); s.disconnect(true); }
    return { ok: true };
  }, 'platform:update');
  act(requirePerm('users.manage'), '/deletions/:id', (req) => {
    const queued = P.deletionQueue().some((d) => d.userId === uid(req));
    return queued ? P.deleteAccount(uid(req)) : { error: 'This account has not asked to be deleted.', status: 400 };
  }, 'user:delete-requested');
  act(settings, '/backups', () => P.runBackup(), 'backup:run');
  // A backup holds everything about everyone: super admin only, and recorded.
  r.get('/backups/:name', (req, res) => {
    if (!isSuperAdmin(req.user)) return res.status(403).json({ error: 'Only the super admin can download backups.' });
    const file = P.backupPath(req.params.name);
    if (!file) return res.status(404).json({ error: 'Backup not found' });
    logAudit(req.user, 'backup:download', req.params.name, '');
    res.download(file);
  });
  return r;
}
