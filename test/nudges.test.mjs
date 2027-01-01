// "Posts you may like" and live notifications, against a throwaway database.
//   node test/nudges.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-engage-')), 'test.db');
const { db, setSetting } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
seed();
await import('../src/discover.js');
await import('../src/social.js');
await import('../src/safety.js');
const E = await import('../src/nudges.js');

const mk = (n) => Number(db.prepare("INSERT INTO users (username,email,password_hash,email_verified,mik_credit,geo_timezone) VALUES (?,?,'x',1,0,'Asia/Kathmandu')").run(n, `${n}@t.local`).lastInsertRowid);
const away = (id, hours) => db.prepare(`UPDATE users SET last_seen = datetime('now', '-${hours} hours') WHERE id = ?`).run(id);
const post = (id, text, extra = {}) => Number(db.prepare("INSERT INTO buzz_feed (kind,actor_id,actor_name,headline,audience,hidden) VALUES ('post',?,'x',?,?,?)").run(id, text, extra.audience || 'public', extra.hidden || 0).lastInsertRowid);
const liked = mk('engliked'), stranger = mk('engstranger'), reader = mk('engreader');
db.prepare('INSERT INTO push_tokens (user_id, token) VALUES (?, ?)').run(reader, 'tok-reader');
db.prepare('INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)').run(reader, liked);
away(reader, 20);
const noonNepal = (() => { const d = new Date(); d.setUTCHours(6, 15, 0, 0); return d.getTime(); })();
// The test's "now" is noon in Nepal, which may be behind or ahead of the real clock.
const run = (offsetHours = 0) => E.suggestPosts({ now: Math.max(noonNepal, Date.now() - 12 * 3600_000) + offsetHours * 3600_000, ready: true });
const sentTo = () => db.prepare('SELECT post_id FROM post_suggestions WHERE user_id = ? ORDER BY id').all(reader).map((r) => r.post_id);
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('  ok', name); };

t('a followed author wins over a stranger; hidden and private posts are never picked', () => {
  post(stranger, 'from a stranger');
  const best = post(liked, 'from someone you follow');
  post(liked, 'hidden', { hidden: 1 });
  post(stranger, 'followers only', { audience: 'followers' });
  assert.equal(run(), 1);
  assert.deepEqual(sentTo(), [best]);
  assert.match(db.prepare("SELECT body FROM alerts WHERE user_id = ? AND type = 'post_suggestion'").get(reader).body, /@engliked posted: from someone you follow/);
});
t('no second one straight away, and never more than the daily cap', () => {
  post(liked, 'two'); post(liked, 'three');
  assert.equal(run(1), 0);
  assert.equal(run(6), 1);
  assert.equal(run(12), 0, 'cap of two a day (or night time)');
});
t('the person and the admin can both switch it off', () => {
  db.prepare('DELETE FROM post_suggestions').run();
  db.prepare('INSERT INTO user_preferences (user_id, notif_json) VALUES (?, ?)').run(reader, JSON.stringify({ post_suggestions: false }));
  assert.equal(run(), 0);
  db.prepare('DELETE FROM user_preferences WHERE user_id = ?').run(reader);
  setSetting('suggest_posts', '0');
  assert.equal(run(), 0);
  setSetting('suggest_posts', '1');
});
t('nothing for someone who was just here', () => {
  away(reader, 1);
  assert.equal(run(), 0);
});
t('going live tells followers once', () => {
  assert.equal(E.announceLive(liked, { id: 'l1', title: 'Hello' }), 1);
  assert.equal(E.announceLive(liked, { id: 'l2', title: '' }), 0);
  assert.match(db.prepare("SELECT body FROM alerts WHERE user_id = ? AND type = 'live_started'").get(reader).body, /is live: Hello/);
});
console.log(`${pass} passed`);
process.exit();
