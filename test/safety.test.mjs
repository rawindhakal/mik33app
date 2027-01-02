// Moderation queue, warnings and timed suspensions, blocked words.
//   node test/safety.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-safety-')), 'test.db');
const { db } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
seed();
const S = await import('../src/safety.js');
const { listReports, resolveReport } = await import('../src/buzz.js');
const { detectAbuse } = await import('../src/moderation.js');
const mk = (n, role = 'user') => {
  const id = Number(db.prepare("INSERT INTO users (username,email,password_hash,role) VALUES (?,?,'x',?)").run(n, `${n}@t.l`, role).lastInsertRowid);
  return { id, username: n, role };
};
const boss = mk('bossperson', 'super_admin'), mod = mk('modperson', 'moderator'), adm = mk('admperson', 'admin'), plat = mk('platperson', 'platform_admin');
const bad = mk('badperson'), a = mk('reporterone'), b = mk('reportertwo');
const user = (id) => db.prepare('SELECT is_banned, banned_until, ban_reason FROM users WHERE id = ?').get(id);
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('  ok', name); };

t('reports on one person make one queue row', () => {
  S.reportUser(a.id, bad.id, 'chat', 'In Nepal: spam');
  S.reportUser(b.id, bad.id, 'live', 'Live: rude');
  S.reportUser(a.id, bad.id, 'chat', 'In Nepal: again');
  const q = S.queue();
  assert.equal(q.length, 1);
  assert.equal(q[0].reports.length, 2);
  assert.equal(q[0].author.username, 'badperson');
});
t('the old resolve cannot delete a comment by way of a person report', () => {
  assert.ok(resolveReport(listReports('open')[0].id, 'remove', boss).error);
});
t('someone without ban rights cannot suspend from the queue', () => {
  assert.equal(S.resolveTarget(mod, { kind: 'user', targetId: bad.id, action: 'ban' }, false).status, 403);
  assert.equal(S.queue().length, 1);
});
t('suspending from the queue closes the reports and sets an end time', () => {
  assert.ok(S.resolveTarget(plat, { kind: 'user', targetId: bad.id, action: 'suspend', hours: 24, reason: 'spam' }, true).ok);
  assert.equal(S.queue().length, 0);
  assert.ok(user(bad.id).is_banned && user(bad.id).banned_until > Date.now());
  assert.equal(S.resolveTarget(plat, { kind: 'user', targetId: bad.id, action: 'dismiss' }, true).status, 409);
});
t('a new report after closing reopens it', () => {
  S.reportUser(a.id, bad.id, 'chat', 'once more');
  assert.equal(S.queue()[0].author.prior, 1);
});
t('a finished suspension lifts itself; a permanent ban stays', () => {
  db.prepare('UPDATE users SET banned_until = ? WHERE id = ?').run(Date.now() - 1000, bad.id);
  assert.equal(S.liftExpired(), 1);
  assert.equal(user(bad.id).is_banned, 0);
  assert.equal(S.sanction(plat, bad.id, { kind: 'ban', reason: 'x' }).status, 403, 'only a super admin bans for good');
  S.sanction(boss, bad.id, { kind: 'ban', reason: 'x' });
  assert.equal(S.liftExpired(), 0);
  assert.equal(user(bad.id).is_banned, 1);
});
t('rank is respected', () => {
  assert.equal(S.sanction(plat, adm.id, { kind: 'ban' }).status, 403);
  assert.equal(S.sanction(plat, boss.id, { kind: 'warn', reason: 'x' }).status, 403);
  assert.equal(S.sanction(mod, adm.id, { kind: 'warn', reason: 'x' }).status, 403);
  assert.ok(S.sanction(boss, adm.id, { kind: 'suspend', hours: 24 }).ok);
});
t('warnings and notes need words, and show on the record', () => {
  assert.ok(S.sanction(plat, a.id, { kind: 'warn' }).error);
  S.sanction(plat, a.id, { kind: 'note', reason: 'watch' });
  S.sanction(plat, a.id, { kind: 'warn', reason: 'be kind' });
  assert.deepEqual(S.userRecord(a.id).sanctions.map((x) => x.kind), ['warn', 'note']);
});
t('words added by the team are blocked, whole words only', () => {
  assert.equal(detectAbuse('buy followers now'), null);
  S.saveBlockedWords(['Buy Followers', 'ठग', 'buy followers', 'x']);
  assert.deepEqual(S.blockedWords(), ['buy followers', 'ठग']);
  assert.equal(detectAbuse('BUY  followers!! now'), 'buy followers');
  assert.equal(detectAbuse('तिमी ठग हौ'), 'ठग');
  assert.equal(detectAbuse('buyer follows'), null);
});
console.log(`${pass} passed`);
process.exit(0);
