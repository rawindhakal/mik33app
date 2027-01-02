// A database from before the rebrand gets its platform text and official account renamed, once.
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { rebrandToMivoo, renameText } from '../src/rebrand.js';

assert.equal(renameText('Welcome to mig33! @mig33 sent migCredit'), 'Welcome to mivoo! @mivoo sent mivooCredit');
for (const kept of ['https://mig33app.com/?ref=1', 'mig33-v1.0.0.apk', 'official@mig33app.local', 'mig33.db']) {
  assert.equal(renameText(kept), kept);
}

const db = new Database(':memory:');
db.exec(`
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, display_name TEXT, bio TEXT);
  CREATE TABLE dm_inbox (sender_name TEXT, content TEXT);
  CREATE TABLE gifts (code TEXT, name TEXT);
  CREATE TABLE gift_catalog (code TEXT PRIMARY KEY, name TEXT);
  INSERT INTO gift_catalog VALUES ('mig33', 'Mig33');
  INSERT INTO settings VALUES ('platform_name', 'mig33');
  INSERT INTO users VALUES (1, 'mig33', 'Mig33', 'x'), (2, 'fan', 'fan', 'iam old mig33 user');
  INSERT INTO dm_inbox VALUES ('mig33', 'join me on mig33');
  INSERT INTO gifts VALUES ('mig33', 'Mig33');
`);
rebrandToMivoo(db);
const one = (sql) => db.prepare(sql).pluck().get();
assert.equal(one("SELECT value FROM settings WHERE key = 'platform_name'"), 'mivoo');
assert.equal(one('SELECT username FROM users WHERE id = 1'), 'mivoo');
assert.equal(one('SELECT bio FROM users WHERE id = 2'), 'iam old mig33 user');
assert.equal(one('SELECT sender_name FROM dm_inbox'), 'mivoo');
assert.equal(one('SELECT content FROM dm_inbox'), 'join me on mig33');
assert.deepEqual(db.prepare('SELECT code, name FROM gifts').get(), { code: 'mivoo', name: 'Mivoo' });
assert.deepEqual(db.prepare('SELECT code, name FROM gift_catalog').get(), { code: 'mivoo', name: 'Mivoo' });

db.prepare("UPDATE settings SET value = 'mig33 again' WHERE key = 'platform_name'").run();
rebrandToMivoo(db);
assert.equal(one("SELECT value FROM settings WHERE key = 'platform_name'"), 'mig33 again');
console.log('rebrand tests passed');
