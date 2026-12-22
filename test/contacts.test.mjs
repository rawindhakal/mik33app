// Contact matching: only people who turned it on, only exact or same-country numbers.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-contacts-'));
process.env.DB_FILE = path.join(dir, 't.db');
const { db } = await import('../src/db.js');
await import('../src/social.js');
const { addPhone, matchContacts, myPhone } = await import('../src/contacts.js');

const user = (name, phone, country, findable) => {
  const id = Number(db.prepare("INSERT INTO users (username, email, password_hash, phone, country) VALUES (?, ?, 'x', ?, ?)").run(name, `${name}@t.test`, phone, country).lastInsertRowid);
  db.prepare('INSERT INTO user_preferences (user_id, privacy_json) VALUES (?, ?)').run(id, JSON.stringify({ find_by_phone: findable }));
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
};
const me = user('me', '+9779800000000', 'NP', true);
user('open', '+9779811111111', 'NP', true);
user('hidden', '+9779822222222', 'NP', false);
user('abroad', '+919833333333', 'IN', true);
const names = (list) => matchContacts(me, list).map((m) => m.user.username).sort();

assert.deepEqual(names(['+977 981-1111111']), ['open']);
assert.deepEqual(names(['9811111111', '09811111111', '009779811111111']), ['open']);
assert.deepEqual(names(['9822222222', '+9779822222222']), [], 'a person who did not turn it on is never shown');
assert.deepEqual(names(['9833333333']), [], 'no country code: only my own country');
assert.deepEqual(names(['+919833333333']), ['abroad']);
assert.deepEqual(names(['+9779800000000', '1111111', '']), [], 'not myself, not a short tail');

const late = user('late', '', 'NP', false);
assert.ok(addPhone(late.id, '9844444444').error, 'needs a country code');
assert.ok(addPhone(late.id, '+9779811111111').error, 'number taken');
assert.ok(addPhone(late.id, '+977 9844444444').ok);
assert.ok(addPhone(late.id, '+9779855555555').error, 'a number already set stays');
assert.equal(myPhone(late.id).phone, '+9779844444444');
console.log('contacts tests passed');
fs.rmSync(dir, { recursive: true, force: true });
process.exit(0);
