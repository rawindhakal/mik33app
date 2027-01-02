import { readFileSync } from 'node:fs';
// The role spec: scopes, punishments, new-user limits and who may appoint whom.
//   node test/roles.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-roles-')), 'test.db');
const { db } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
seed();
const R = await import('../src/roles.js');
const M = await import('../src/modtools.js');
const S = await import('../src/safety.js');
const { outranks } = await import('../src/perms.js');
const { canModerateRoom } = await import('../src/routes/rooms.routes.js');
const { handleRoomCommand } = await import('../src/roomcmd.js');

const mk = (n, extra = {}) => {
  const id = Number(db.prepare('INSERT INTO users (username,email,password_hash) VALUES (?,?,?)').run(n, `${n}@t.local`, 'x').lastInsertRowid);
  for (const [k, v] of Object.entries(extra)) db.prepare(`UPDATE users SET ${k} = ? WHERE id = ?`).run(v, id);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
};
const again = (u) => db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
const old = '2020-01-01 00:00:00';
const np = db.prepare("SELECT * FROM rooms WHERE slug = 'country-np'").get();
const india = db.prepare("SELECT * FROM rooms WHERE slug = 'country-in'").get();
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('  ok', name); };

const boss = mk('rboss', { role: 'super_admin' }), other = mk('rother', { role: 'super_admin' }), plat = mk('rplat', { role: 'platform_admin' });
const cadmin = mk('rcadmin', { role: 'country_admin', role_country: 'NP', geo_country_code: 'NP', created_at: old });
const local = mk('rlocal', { geo_country_code: 'NP', created_at: old }), fresh = mk('rfresh');

t('all 19 roles are defined once', () => {
  assert.equal(R.ROLE_CATALOG.length, 20); // the spec's 19 plus Staff
  assert.equal(new Set(R.ROLE_CATALOG.map((r) => r[1])).size, 20);
  const dart = readFileSync(new URL('../mobile_app/lib/core/theme.dart', import.meta.url), 'utf8');
  for (const [, key, name, color] of R.ROLE_CATALOG) {
    if (key !== 'user') assert.ok(dart.includes(`'${key}': (Color(0xFF${color.slice(1).toUpperCase()}), '${name}')`), `Android list is missing ${name}`);
  }
});
t('country staff act only in their own country', () => {
  assert.ok(np && india);
  assert.equal(canModerateRoom(np, cadmin), true);
  assert.equal(canModerateRoom(india, cadmin), false);
  assert.equal(M.actOnError(np, cadmin, local), null);
  assert.ok(M.actOnError(india, cadmin, local));
});
t('a country administrator appoints country moderators, suspends for at most 7 days', () => {
  handleRoomCommand({ roomId: np.id, user: cadmin, text: '/countrymod rlocal' });
  assert.equal(again(local).role, 'country_mod');
  handleRoomCommand({ roomId: np.id, user: cadmin, text: '/uncountrymod rlocal' });
  assert.equal(again(local).role, 'user');
  handleRoomCommand({ roomId: np.id, user: cadmin, text: '/suspend rlocal 30d spam' });
  assert.equal(again(local).is_banned, 0);
  handleRoomCommand({ roomId: np.id, user: cadmin, text: '/globalban rlocal spam' });
  assert.equal(again(local).is_banned, 0, 'no permanent bans');
  handleRoomCommand({ roomId: np.id, user: cadmin, text: '/suspend rlocal 3d spam' });
  assert.equal(again(local).is_banned, 1);
});
t('temporary room bans end by themselves', () => {
  const u = mk('rtemp', { created_at: old });
  handleRoomCommand({ roomId: np.id, user: boss, text: '/ban rtemp 2h noise' });
  assert.match(M.joinBlock(np, u), /banned/);
  db.prepare('UPDATE room_bans SET until = ? WHERE user_id = ?').run(new Date(Date.now() - 1000).toISOString(), u.id);
  assert.equal(M.joinBlock(np, u), null);
});
t('a restriction stops messaging for a while', () => {
  assert.ok(S.sanction(plat, fresh.id, { kind: 'restrict', hours: 2, reason: 'spam' }).ok);
  assert.ok(R.restrictedFor(fresh.id) > 0);
  assert.ok(S.sanction(plat, fresh.id, { kind: 'restrict', hours: 999 }).error);
  S.sanction(plat, fresh.id, { kind: 'unrestrict' });
  assert.equal(R.restrictedFor(fresh.id), 0);
});
t('new accounts wait before sending credit or going live', () => {
  assert.match(R.newUserProblem(fresh, 'transfer'), /24 hours/);
  assert.match(R.newUserProblem(fresh, 'live'), /24 hours/);
  assert.equal(R.newUserProblem(mk('rold', { created_at: old }), 'live'), '');
  assert.equal(R.newUserProblem(mk('rvip', { badges: 'vip' }), 'live'), '');
  assert.equal(R.specialMembers()[fresh.id], 'new_user');
});
t('membership runs out; the founder is out of everyone else’s reach', () => {
  const v = mk('rgone', { badges: 'vip,ambassador', vip_until: '2020-01-01T00:00:00.000Z', created_at: old });
  assert.deepEqual(R.attributesOf(v), ['ambassador']);
  db.prepare('UPDATE users SET is_founder = 1 WHERE id = ?').run(boss.id);
  assert.equal(outranks(other, again(boss)), false);
  assert.equal(R.specialMembers()[boss.id], 'founder');
});

const { publicProfilePage } = await import('../src/public-profile.js');
t('a public profile shows only public things, and can be switched off', () => {
  const u = mk('rpublic', { bio: '<script>x</script>', location_name: 'Secretville', mik_credit: 987654, email: 'hidden@t.local' });
  db.prepare("INSERT INTO buzz_feed (kind,actor_id,actor_name,headline,detail,audience) VALUES ('post',?,'rpublic','x','for everyone','public'), ('post',?,'rpublic','x','friends only words','friends')").run(u.id, u.id);
  const page = publicProfilePage('RPublic', 'https://example.test');
  assert.equal(page.status, 200);
  assert.match(page.html, /for everyone/);
  assert.doesNotMatch(page.html, /friends only words|Secretville|987654|hidden@t\.local|<script>x/);
  db.prepare("INSERT INTO user_preferences (user_id, privacy_json) VALUES (?, '{\"public_profile\":false}')").run(u.id);
  assert.equal(publicProfilePage('rpublic', '').status, 404);
  assert.equal(publicProfilePage(mk('rkid', { dob: '2015-01-01' }).username, '').status, 404);
  assert.equal(publicProfilePage('nobody-here', '').status, 404);
});

console.log(`${pass} passed`);
process.exit(0);
