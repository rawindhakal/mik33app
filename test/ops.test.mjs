// Platform tools behind the admin panel, over real HTTP against a throwaway database.
//   node test/ops.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-ops-'));
process.env.DB_FILE = path.join(dir, 'test.db');
const { db } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
seed();
const { hashPassword } = await import('../src/auth.js');
const totp = await import('../src/totp.js');
const P = await import('../src/platform.js');
const S = await import('../src/safety.js');
const { transfer } = await import('../src/ledger.js');
const W = await import('../src/switches.js');

const PW = 'local-Test-123';
const mk = (n, role = 'user') => Number(db.prepare('INSERT INTO users (username,email,password_hash,role,email_verified,mik_credit) VALUES (?,?,?,?,1,0)')
  .run(n, `${n}@t.local`, hashPassword(PW), role).lastInsertRowid);
const boss = mk('opsboss', 'super_admin'), modr = mk('opsmod', 'moderator'), sam = mk('opssam'), eve = mk('opseve');
// Two-step sign-in is compulsory in the panel: give an account one, and send its pass with each call.
const withTwoStep = (id) => db.prepare("INSERT OR IGNORE INTO admin_totp (user_id, secret, enabled, recovery) VALUES (?, 'JBSWY3DPEHPK3PXP', 1, '[]')").run(id);
withTwoStep(boss); withTwoStep(modr);
db.prepare("UPDATE users SET created_at = '2020-01-01 00:00:00'").run(); // settled accounts, past the new-user limits
const PORT = 3600 + Math.floor(Math.random() * 300);
const server = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const base = `http://127.0.0.1:${PORT}/api`;
const passFor = (token) => { const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')); return totp.mintPass(p.id, p.sid); };
const call = async (method, url, { token, body, headers = {} } = {}) => {
  if (token && url.startsWith('/admin') && !headers['X-Admin-Pass'] && !headers['x-admin-pass']) headers = { ...headers, 'X-Admin-Pass': passFor(token) };
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
};
let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('  ok', name); };

try {
  for (let i = 0; i < 60; i++) { try { await fetch(`${base}/app/status`); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  const login = async (u, headers) => call('POST', '/auth/login', { body: { login: u, password: PW }, headers });
  const B = (await login('opsboss')).token, M = (await login('opsmod')).token;
  const U = (await login('opssam', { 'X-Device-Id': 'phone-sam-1' })).token;
  assert.ok(B && M && U, 'signed in');

  await t('a moderator reaches nothing until given report access, then only reports', async () => {
    assert.equal((await call('GET', '/admin/queue', { token: M })).status, 403);
    db.prepare("INSERT INTO settings (key,value) VALUES ('role_permissions', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(JSON.stringify({ moderator: ['content.moderate', 'panel.reports'] }));
    assert.equal((await call('GET', '/admin/queue', { token: M })).status, 200);
    assert.equal((await call('GET', '/admin/users', { token: M })).status, 403);
    assert.equal((await call('GET', '/admin/platform', { token: M })).status, 403);
  });

  await t('profile and child safety reports arrive, urgent first', async () => {
    assert.ok((await call('POST', '/report', { token: U, body: { kind: 'user', targetId: eve, reason: 'minor_safety' } })).ok);
    assert.equal((await call('POST', '/report', { token: U, body: { kind: 'user', targetId: sam, reason: 'spam' } })).status, 400);
    const q = (await call('GET', '/admin/queue', { token: B })).items;
    assert.ok(q[0].urgent && q[0].author.username === 'opseve');
  });

  await t('three reports hide a post; dismissing brings it back and thanks the reporters', async () => {
    const post = Number(db.prepare("INSERT INTO buzz_feed (kind,actor_id,actor_name,headline) VALUES ('post',?,'opseve','x')").run(eve).lastInsertRowid);
    for (const n of ['r1', 'r2', 'r3']) { const id = mk(`ops${n}`); db.prepare("INSERT INTO content_reports (kind,target_id,reporter_id,reason) VALUES ('post',?,?,'spam')").run(post, id); S.afterReport('post', post, 'spam'); }
    const hidden = () => db.prepare('SELECT hidden FROM buzz_feed WHERE id = ?').get(post).hidden;
    assert.equal(hidden(), 1);
    assert.ok((await call('POST', '/admin/queue/resolve', { token: B, body: { kind: 'post', targetId: post, action: 'dismiss' } })).ok);
    assert.equal(hidden(), 0);
    assert.ok(db.prepare("SELECT COUNT(*) c FROM alerts WHERE body LIKE '%found no rule broken%'").get().c >= 3);
  });

  await t('a banned person can appeal once, and an accepted appeal unbans', async () => {
    S.sanction({ id: boss, username: 'opsboss', role: 'super_admin' }, eve, { kind: 'ban', reason: 'x' });
    const body = { login: 'opseve', password: PW, text: 'This was a mistake, please look again.' };
    assert.equal((await login('opseve')).code, 'BANNED');
    assert.equal((await call('POST', '/appeal', { body: { ...body, password: 'wrong' } })).status, 401);
    assert.ok((await call('POST', '/appeal', { body })).ok);
    assert.equal((await call('POST', '/appeal', { body })).status, 409);
    const a = (await call('GET', '/admin/appeals', { token: B })).appeals[0];
    assert.ok((await call('POST', `/admin/appeals/${a.id}`, { token: B, body: { accept: true } })).ok);
    assert.ok((await login('opseve')).token);
  });

  await t('a blocked device cannot register again', async () => {
    assert.equal((await call('POST', `/admin/users/${sam}/block-devices`, { token: B, body: {} })).devices, 1);
    const r = await call('POST', '/auth/register', { headers: { 'X-Device-Id': 'phone-sam-1' }, body: { username: 'samagain', email: 'samagain@t.local', password: PW } });
    assert.equal(r.status, 403);
    assert.match(r.error, /not available/);
  });

  await t('slow mode, locks and link levels', async () => {
    const room = { id: 1, owner_id: 0, slow_seconds: 30, locked: 0 }, user = { id: sam, role: 'user', level: 1 };
    assert.equal(W.roomProblem(room, user, 'hi'), '');
    assert.match(W.roomProblem(room, user, 'hi again'), /Slow mode/);
    assert.match(W.roomProblem({ ...room, locked: 1 }, user, 'hi'), /locked/);
    db.prepare("INSERT INTO settings (key,value) VALUES ('link_min_level','5') ON CONFLICT(key) DO UPDATE SET value='5'").run();
    assert.match(W.roomProblem({ ...room, slow_seconds: 0 }, user, 'see www.example.com'), /level 5/);
    assert.equal(W.roomProblem({ ...room, slow_seconds: 0 }, { ...user, level: 6 }, 'see www.example.com'), '');
  });

  await t('a frozen wallet cannot spend', async () => {
    transfer({ from: 0, to: sam, amount: 500, type: 'reward', ref: 'test' });
    assert.ok((await call('POST', `/admin/users/${sam}/freeze`, { token: B, body: { frozen: true } })).ok);
    assert.throws(() => transfer({ from: sam, to: eve, amount: 10, type: 'transfer', ref: 'x' }), /frozen/);
    await call('POST', `/admin/users/${sam}/freeze`, { token: B, body: { frozen: false } });
    transfer({ from: sam, to: eve, amount: 10, type: 'transfer', ref: 'y' });
  });

  await t('support: ask, answer, close', async () => {
    const id = (await call('POST', '/support', { token: U, body: { subject: 'Help', body: 'My coins are missing' } })).id;
    assert.ok((await call('POST', `/admin/support/${id}`, { token: B, body: { body: 'Checking now' } })).ok);
    assert.equal((await call('GET', '/support', { token: U })).tickets[0].messages.length, 2);
    assert.ok((await call('POST', `/admin/support/${id}/close`, { token: B, body: {} })).ok);
  });

  await t('maintenance keeps users out and lets staff in; a switched-off feature refuses writes', async () => {
    await call('POST', '/admin/platform', { token: B, body: { maintenanceOn: true, features: { stories: false } } });
    assert.equal((await call('GET', '/support', { token: U })).code, 'MAINTENANCE');
    assert.equal((await call('GET', '/admin/platform', { token: B })).status, 200);
    await call('POST', '/admin/platform', { token: B, body: { maintenanceOn: false } });
    assert.equal((await call('POST', '/stories', { token: U, body: { text: 'hi' } })).code, 'FEATURE_OFF');
    await call('POST', '/admin/platform', { token: B, body: { features: { stories: true } } });
  });

  await t('every feature has its own switch, and money and games obey it', async () => {
    const groups = (await call('GET', '/admin/features', { token: B })).groups;
    assert.deepEqual(groups.flatMap((g) => g.items.map((i) => i.key)), Object.keys(W.FEATURES));
    assert.equal((await call('POST', '/admin/features', { token: M, body: { key: 'transfer', on: false } })).status, 403);
    assert.equal((await call('POST', '/admin/features', { token: B, body: { key: 'nonsense', on: false } })).status, 400);
    const set = async (key, on) => assert.ok((await call('POST', '/admin/features', { token: B, body: { key, on } })).ok, key);
    await set('transfer', false);
    assert.equal((await call('POST', '/credits/transfer', { token: U, body: {} })).code, 'FEATURE_OFF');
    assert.equal((await call('GET', '/app/status')).features.transfer, false);
    await set('transfer', true);
    assert.notEqual((await call('POST', '/credits/transfer', { token: U, body: {} })).code, 'FEATURE_OFF');
    await set('games', false);
    assert.equal((await call('GET', '/app/status')).features.dice, false, 'the master switch covers each game');
    assert.equal((await call('POST', '/funzone/coinflip', { token: U, body: {} })).code, 'FEATURE_OFF');
    await set('games', true);
    await set('leaderboards', false);
    assert.equal((await call('GET', '/community/leaderboards', { token: U })).code, 'FEATURE_OFF', 'reading is closed too');
    await set('leaderboards', true);
    await set('signup', false);
    assert.equal((await call('POST', '/auth/register', { body: { username: 'latecomer', email: 'late@t.local', password: PW } })).status, 403);
    await set('signup', true);
  });

  await t('two-step sign-in guards the panel', async () => {
    totp.disable(boss);
    assert.equal((await call('GET', '/admin/users', { token: B })).code, 'TOTP_SETUP', 'two-step is compulsory');
    const s = await call('POST', '/admin/2fa/enrol', { token: B, body: { password: PW } });
    assert.ok(s.secret, s.error);
    const step = Math.floor(Date.now() / 30000);
    const ok = await call('POST', '/admin/2fa/confirm', { token: B, body: { code: totp.codeAt(s.secret, step - 1) } });
    assert.equal(ok.recovery.length, 8);
    assert.equal((await call('GET', '/admin/users', { token: B, headers: { 'X-Admin-Pass': 'none' } })).code, 'TOTP_REQUIRED');
    assert.equal((await call('GET', '/admin/users', { token: B, headers: { 'X-Admin-Pass': ok.pass } })).status, 200);
    const again = await call('POST', '/admin/2fa/verify', { token: B, body: { code: totp.codeAt(s.secret, step - 1) } });
    assert.equal(again.status, 400, 'a code works once');
    assert.ok((await call('POST', '/admin/2fa/verify', { token: B, body: { code: ok.recovery[0] } })).pass);
    // Guessing is cut off on the switch-off and set-up routes too, not only on sign-in.
    assert.equal((await call('POST', '/admin/2fa/confirm', { token: B, body: { code: '000000' } })).status, 409, 'set-up cannot be redone');
    let last;
    for (let i = 0; i < 6; i++) last = await call('POST', '/admin/2fa/disable', { token: B, body: { code: 'nope' } });
    assert.equal(last.status, 429);
    assert.equal((await call('POST', '/admin/2fa/verify', { token: B, body: { code: ok.recovery[1] } })).status, 429);
    totp.disable(boss);
    withTwoStep(boss);
  });

  await t('an asked-for deletion waits out the grace days, then happens', async () => {
    const gone = mk('opsgone');
    db.prepare("INSERT INTO user_preferences (user_id, security_json) VALUES (?, ?)").run(gone, JSON.stringify({ delete_requested_at: '2000-01-01' }));
    assert.equal(P.processDeletions(), 0, 'an old date from the phone does not shorten the wait');
    assert.equal(P.deletionQueue().length, 1);
    db.prepare('UPDATE deletion_requests SET first_seen = ? WHERE user_id = ?').run(Date.now() - 31 * 86400000, gone);
    assert.equal(P.processDeletions(), 1);
    assert.equal(db.prepare('SELECT 1 FROM users WHERE id = ?').get(gone), undefined);
  });

  await t('signing in takes a deletion request back', async () => {
    const id = mk('opsback');
    const first = await login('opsback');
    await call('PATCH', '/community/settings', { token: first.token, body: { security: { delete_requested_at: new Date().toISOString() } } });
    P.syncDeletions();
    assert.ok(P.deletionQueue().some((d) => d.userId === id));
    await new Promise((r) => setTimeout(r, 1100));
    await login('opsback');
    assert.ok(!P.deletionQueue().some((d) => d.userId === id));
    assert.equal((await call('GET', '/app/status')).deletionDays, 7);
  });

  await t('devices: a new one is announced, and the others can be signed out', async () => {
    mk('opsdev');
    const a = (await login('opsdev', { 'X-Device-Id': 'dev-a' })).token;
    const b = (await login('opsdev', { 'X-Device-Id': 'dev-b' })).token;
    const id = db.prepare("SELECT id FROM users WHERE username = 'opsdev'").get().id;
    assert.ok(db.prepare("SELECT 1 FROM alerts WHERE user_id = ? AND body LIKE '%New sign-in%'").get(id));
    assert.equal((await call('GET', '/me/sessions', { token: b })).sessions.length, 2);
    assert.equal((await call('POST', '/me/sessions/sign-out-others', { token: b, body: {} })).signedOut, 1);
    assert.equal((await call('GET', '/me/sessions', { token: a })).code, 'SESSION_REPLACED');
    assert.equal((await call('GET', '/me/sessions', { token: b })).sessions.length, 1);
  });

  await t('your data holds your own things and no secrets', async () => {
    const d = await call('GET', '/me/export', { token: U });
    assert.equal(d.profile.username, 'opssam');
    assert.ok(d.reportsYouMade.length && d.support.length);
    assert.ok(!/password_hash|transfer_pin|\$2[aby]\$/.test(JSON.stringify(d)));
    const link = (await call('POST', '/me/export-link', { token: U, body: {} })).path.replace('/api', '');
    assert.equal((await call('GET', link)).profile.username, 'opssam');
    assert.equal((await call('GET', link)).status, 404, 'the link works once');
  });

  await t('throwaway emails and reserved names cannot sign up; a private notice arrives', async () => {
    await call('POST', '/admin/platform', { token: B, body: { reservedNames: ['kathmandu'], emailDomains: ['bad.example'] } });
    const reg = (username, email) => call('POST', '/auth/register', { headers: { 'X-Device-Id': 'fresh-1' }, body: { username, email, password: PW } });
    assert.match((await reg('newperson1', 'a@mailinator.com')).error, /temporary/);
    assert.match((await reg('newperson1', 'a@bad.example')).error, /temporary/);
    assert.match((await reg('kathmandu', 'a@t.local')).error, /reserved/);
    assert.ok((await call('POST', `/admin/users/${sam}/notice`, { token: B, body: { message: 'Please read the rules' } })).ok);
    assert.ok(db.prepare("SELECT 1 FROM alerts WHERE user_id = ? AND body LIKE '%read the rules%'").get(sam));
  });

  await t('backups, scheduled announcements, growth and wallet signals', async () => {
    assert.ok((await call('POST', '/admin/backups', { token: B, body: {} })).ok);
    assert.equal(P.listBackups().length, 1);
    await call('POST', '/admin/schedule', { token: B, body: { title: 'Hello', body: 'World', sendAt: Date.now() + 100 } });
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(P.runScheduled(), 1);
    const g = await call('GET', '/admin/growth', { token: B });
    assert.equal(g.days.length, 30);
    assert.ok(g.days.at(-1).signups >= 1);
    assert.equal((await call('GET', '/admin/fraud', { token: B })).status, 200);
    for (const u of ['media?kind=post', 'media?kind=chat', 'media?kind=story', 'media?kind=avatar', 'events', 'merchants', 'evasion', 'chat-controls', 'support', 'attention', 'nudges']) {
      assert.equal((await call('GET', `/admin/${u}`, { token: B })).status, 200, u);
    }
  });
  console.log(`${pass} passed`);
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  server.kill();
  process.exit();
}
