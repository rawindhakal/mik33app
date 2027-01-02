// Compulsory two-step sign-in, dual approval, the staff desk, member perks and new-account limits, over HTTP.
//   node test/staff.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-staff-'));
process.env.DB_FILE = path.join(dir, 'test.db');
const { db } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
seed();
const { hashPassword } = await import('../src/auth.js');
const totp = await import('../src/totp.js');
const R = await import('../src/roles.js');
await import('../src/routes/store.routes.js');

const PW = 'local-Test-123';
const old = '2020-01-01 00:00:00';
const mk = (n, extra = {}) => {
  const id = Number(db.prepare('INSERT INTO users (username,email,password_hash,email_verified,mik_credit,created_at) VALUES (?,?,?,1,0,?)').run(n, `${n}@t.local`, hashPassword(PW), old).lastInsertRowid);
  for (const [k, v] of Object.entries(extra)) db.prepare(`UPDATE users SET ${k} = ? WHERE id = ?`).run(v, id);
  return id;
};
const withTwoStep = (id) => db.prepare("INSERT OR IGNORE INTO admin_totp (user_id, secret, enabled, recovery) VALUES (?, 'JBSWY3DPEHPK3PXP', 1, '[]')").run(id);
const boss = mk('stboss', { role: 'super_admin' }), plat = mk('stplat', { role: 'platform_admin' });
const help = mk('sthelp', { role: 'support' }), cmod = mk('stcmod', { role: 'country_mod', role_country: 'NP' });
const np = mk('stnepal', { geo_country_code: 'NP' }), ind = mk('stindia', { geo_country_code: 'IN' });
const banned = mk('stgone', { geo_country_code: 'NP', is_banned: 1 });
[boss, plat, help, cmod].forEach(withTwoStep);

const PORT = 3900 + Math.floor(Math.random() * 90);
const server = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const base = `http://127.0.0.1:${PORT}/api`;
const passFor = (token) => { const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')); return totp.mintPass(p.id, p.sid); };
const call = async (method, url, { token, body } = {}) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}`, 'X-Admin-Pass': passFor(token) } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
};
const credit = (id) => db.prepare('SELECT mik_credit c FROM users WHERE id = ?').get(id).c;
let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('  ok', name); };

try {
  for (let i = 0; i < 60; i++) { try { await fetch(`${base}/app/status`); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  const login = async (u) => (await call('POST', '/auth/login', { body: { login: u, password: PW } })).token;
  const B = await login('stboss'), P = await login('stplat'), H = await login('sthelp'), C = await login('stcmod');
  assert.ok(B && P && H && C, 'signed in');

  await t('a large credit waits for a second admin', async () => {
    const r = await call('POST', `/admin/users/${np}/credit`, { token: P, body: { amount: 500000 } });
    assert.equal(r.pending, true);
    assert.equal(credit(np), 0);
    const id = (await call('GET', '/admin/approvals', { token: P })).items[0].id;
    assert.equal((await call('POST', `/admin/approvals/${id}`, { token: P, body: { approve: true } })).status, 403, 'not your own request');
    assert.ok((await call('POST', `/admin/approvals/${id}`, { token: B, body: { approve: true } })).ok);
    assert.equal(credit(np), 500000);
    assert.equal((await call('POST', `/admin/approvals/${id}`, { token: B, body: { approve: true } })).status, 409, 'only once');
    assert.ok((await call('POST', `/admin/users/${ind}/credit`, { token: P, body: { amount: 100 } })).ok);
    assert.equal(credit(ind), 100);
    assert.equal((await call('POST', '/admin/approvals/threshold', { token: P, body: { over: 999999 } })).status, 403);
  });

  await t('support reaches its desk only, with limited details', async () => {
    assert.equal((await call('GET', '/admin/users', { token: H })).status, 403);
    assert.equal((await call('GET', '/admin/queue', { token: H })).status, 403);
    assert.equal((await call('GET', '/admin/desk', { token: H })).tickets, true);
    const u = (await call('GET', '/admin/desk/users?q=stnepal', { token: H })).users[0];
    assert.equal(u.email, 'st***@t.local');
    assert.equal(u.mikCredit, undefined);
    assert.equal((await call('POST', `/admin/desk/users/${np}/action`, { token: H, body: { kind: 'warn', reason: 'x' } })).status, 403);
    assert.equal((await call('POST', `/admin/desk/users/${boss}/send-reset`, { token: H })).status, 403, 'never a staff account');
    assert.equal((await call('GET', '/admin/desk/tickets', { token: H })).status, 200);
  });

  await t('a country moderator works only inside the country and the role', async () => {
    const list = (await call('GET', '/admin/desk/users', { token: C })).users.map((u) => u.username);
    assert.ok(list.includes('stnepal') && !list.includes('stindia'));
    const act = (id, body) => call('POST', `/admin/desk/users/${id}/action`, { token: C, body });
    assert.equal((await act(ind, { kind: 'warn', reason: 'x' })).status, 403);
    assert.equal((await act(np, { kind: 'suspend', hours: 24, reason: 'x' })).status, 403);
    assert.equal((await act(np, { kind: 'restrict', hours: 100, reason: 'x' })).status, 403);
    assert.ok((await act(np, { kind: 'restrict', hours: 24, reason: 'spam' })).ok);
    assert.equal((await act(np, { kind: 'restrict', hours: 1, reason: 'x' })).status, 409, 'cannot shorten');
    assert.equal((await call('GET', '/admin/desk/tickets', { token: C })).status, 403);
    assert.ok(banned);
  });

  await t('the panel insists on two-step sign-in', async () => {
    db.prepare('DELETE FROM admin_totp WHERE user_id = ?').run(help);
    assert.equal((await call('GET', '/admin/desk', { token: H })).code, 'TOTP_SETUP');
  });

  await t('members get their perks, and lose them when membership ends', async () => {
    const vip = mk('stvip', { badges: 'vip', level: 1 });
    const V = await login('stvip');
    const cat = await call('GET', '/store/catalog', { token: V });
    assert.ok(cat.owned.frames.includes('gold') && !cat.owned.frames.includes('royal_crown'));
    assert.ok((await call('POST', '/store/equip-frame', { token: V, body: { frame: 'gold' } })).ok);
    assert.equal((await call('POST', '/store/equip-frame', { token: V, body: { frame: 'blaze' } })).status, 403);
    db.prepare("UPDATE users SET vip_until = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(vip);
    const S = await import('../src/routes/store.routes.js');
    S.dropLapsedFrames();
    assert.equal(db.prepare('SELECT active_frame f FROM users WHERE id = ?').get(vip).f, '');
  });

  await t('new accounts cannot post links, and strangers get only a few messages', async () => {
    const fresh = mk('stfresh', { created_at: new Date().toISOString().slice(0, 19).replace('T', ' ') });
    const F = await login('stfresh');
    assert.equal((await call('POST', '/buzz', { token: F, body: { detail: 'see www.example.com' } })).code, 'NEW_USER');
    assert.equal((await call('PATCH', '/users/me', { token: F, body: { bio: 'https://example.com' } })).status >= 400, true);
    const room = Number(db.prepare("INSERT INTO rooms (name, slug) VALUES ('DM', ?)").run(`dm-${np}-${fresh}`).lastInsertRowid);
    const nobody = () => false;
    assert.equal(R.strangerDmProblem(fresh, room, nobody), '');
    for (let i = 0; i < 5; i++) db.prepare("INSERT INTO messages (room_id, user_id, content) VALUES (?, ?, 'hi')").run(room, fresh);
    assert.match(R.strangerDmProblem(fresh, room, nobody), /5 messages/);
  });

  await t('there can be two owners; only an owner changes ownership', async () => {
    const own = (id, token, body) => call('POST', `/admin/users/${id}/founder`, { token, body });
    const second = mk('stowner2', { role: 'super_admin' }), third = mk('stsuper3', { role: 'super_admin' });
    withTwoStep(second); withTwoStep(third);
    const S2 = await login('stowner2'), S3 = await login('stsuper3');
    assert.ok((await own(boss, B)).ok);
    assert.equal((await own(third, S3)).status, 403);
    assert.ok((await own(second, B)).ok);
    assert.equal(db.prepare('SELECT COUNT(*) c FROM users WHERE is_founder = 1').get().c, 2);
    assert.equal((await call('POST', `/admin/users/${boss}/role`, { token: S2, body: { role: 'user' } })).status, 403, 'owners cannot change each other');
    assert.ok((await call('POST', `/admin/users/${third}/role`, { token: S2, body: { role: 'platform_admin' } })).ok, 'the second owner appoints too');
    assert.equal((await own(boss, S2, { remove: true })).status, 403);
    assert.ok((await own(second, S2, { remove: true })).ok);
    assert.equal((await own(boss, B, { remove: true })).status, 400, 'one owner always stays');
  });
} finally {
  server.kill();
}
console.log(`${pass} passed`);
process.exit(0);
