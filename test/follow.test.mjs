// Follow / follow-back: mutual follows are friends; there are no requests.
//   node test/follow.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-follow-')), 'test.db');
const { db } = await import('../src/db.js');
const mk = (n) => Number(db.prepare("INSERT INTO users (username,email,password_hash) VALUES (?,?,'x')").run(n, `${n}@t.l`).lastInsertRowid);
// Old data from before the change: one accepted friendship and one request still waiting.
const old1 = mk('oldfriend1'), old2 = mk('oldfriend2'), asker = mk('askerperson'), asked = mk('askedperson');
db.prepare("INSERT INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'accepted')").run(old1, old2);
db.prepare("INSERT INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'pending')").run(asker, asked);
const S = await import('../src/social.js');
const { seed } = await import('../src/seed.js');
seed();
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('  ok', name); };

t('old friends follow each other and stay friends', () => {
  assert.ok(S.isFollowing(old1, old2) && S.isFollowing(old2, old1) && S.areFriends(old1, old2));
});
t('a waiting request becomes a follow, not a friendship', () => {
  assert.ok(S.isFollowing(asker, asked) && !S.isFollowing(asked, asker) && !S.areFriends(asker, asked));
  assert.equal(db.prepare("SELECT COUNT(*) c FROM friendships WHERE status = 'pending'").get().c, 0);
});
t('follow back makes friends, once, and tells the other person', () => {
  S.followUser(asked, asker);
  S.followUser(asked, asker);
  assert.ok(S.areFriends(asker, asked));
  assert.equal(db.prepare('SELECT COUNT(*) c FROM friendships WHERE requester_id IN (?, ?) AND addressee_id IN (?, ?)').get(asker, asked, asker, asked).c, 1);
  const alerts = db.prepare("SELECT body FROM alerts WHERE user_id = ? AND type = 'follow'").all(asker);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].body, /followed you back/);
});
t('unfollow ends the friendship but keeps their follow', () => {
  S.unfollowUser(asked, asker);
  assert.ok(!S.areFriends(asker, asked) && S.isFollowing(asker, asked));
});
t('following the official account is not a friendship', () => {
  S.followUser(old1, S.officialId);
  assert.ok(!S.areFriends(old1, S.officialId));
});
console.log(`${pass} passed`);
