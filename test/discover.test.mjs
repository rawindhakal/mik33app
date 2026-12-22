// Server tests for tags, search, visibility, trending, collections and ranking. Runs on a throwaway database:
//   node test/discover.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-disc-')), 'test.db');
const { db } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
seed();
const B = await import('../src/buzz.js');
const D = await import('../src/discover.js');
const S = await import('../src/social.js');

const mk = (n, extra = '') => {
  const id = Number(db.prepare("INSERT INTO users (username,email,password_hash) VALUES (?,?,'x')").run(n, `${n}@t.l`).lastInsertRowid);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
};
const ann = mk('annabel'), bob = mk('bobbyboy'), cat = mk('catherine'), dan = mk('danielle'), eve = mk('evelynnn');
const post = (u, text, extra = {}) => B.createPost(u, { text, ...extra }).item;
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('  ok', name); };

t('extractTags: unicode, lowercase, dedupe, limit, boundaries', () => {
  assert.deepEqual(D.extractTags('Hello #Skincare and #skincare #नेपाल #a #ok_1!').map((x) => x.name), ['skincare', 'नेपाल', 'ok_1']);
  assert.deepEqual(D.extractTags('no tags here, email a#b'), D.extractTags('a#b'));
  assert.equal(D.extractTags(Array.from({ length: 30 }, (_, i) => `#tag${i}x`).join(' ')).length, 10);
  assert.deepEqual(D.extractTags('#abcdefghijklmnopqrstuvwxyz0123456789').length, 0); // over 30 chars is not a tag
});

const p1 = post(ann, 'Morning routine #Skincare #glow');
const p2 = post(bob, 'my #skincare shelf');
const p3 = post(cat, 'more #skincare tips');
t('post creation indexes tags', () => {
  assert.deepEqual(p1.tags.sort(), ['Skincare', 'glow'].sort());
  assert.equal(D.tagInfo('skincare').posts, 3);
});
t('edit diffs tags', () => {
  const r = B.editPost(p1.id, ann, { text: 'Morning routine #glow #travel' });
  assert.ok(r.ok);
  assert.equal(D.tagInfo('skincare').posts, 2);
  assert.equal(D.tagInfo('travel').posts, 1);
});
t('delete removes tag rows', () => {
  const x = post(ann, 'temporary #gone');
  assert.equal(D.tagInfo('gone').posts, 1);
  B.deleteBuzzPost(x.id, ann);
  assert.equal(D.tagInfo('gone').posts, 0);
});
t('tag feed uses the index and matches only real tags', () => {
  post(dan, 'not a tag: #skincarelong');
  const ids = B.listBuzz({ tag: 'skincare', viewer: eve, limit: 20 }).map((i) => i.id);
  assert.deepEqual(ids.sort(), [p2.id, p3.id].sort());
});
t('a tag page ignores the ranked filter and stays complete', () => {
  const a = B.listBuzz({ tag: 'skincare', viewer: eve, filter: 'foryou' }).map((i) => i.id).sort();
  assert.deepEqual(a, B.listBuzz({ tag: 'skincare', viewer: eve }).map((i) => i.id).sort());
});
t('backfill is idempotent', () => {
  db.prepare("UPDATE settings SET value = '0' WHERE key = 'discover_backfilled'").run();
  const before = db.prepare('SELECT COUNT(*) c FROM post_tags').get().c;
  D.backfillDiscover(); D.backfillDiscover();
  assert.equal(db.prepare('SELECT COUNT(*) c FROM post_tags').get().c, before);
});

t('search finds posts, prefixes and title', () => {
  post(ann, 'hello world', { title: 'Sunset hike' });
  assert.ok(B.searchPosts('skincare', eve).length >= 2);
  assert.ok(B.searchPosts('shel', eve).some((i) => i.id === p2.id), 'prefix match');
  assert.equal(B.searchPosts('sunset', eve).length, 1, 'title is searched');
  assert.deepEqual(B.searchPosts('"; DROP TABLE users; --', eve), []);
  assert.deepEqual(B.searchPosts('', eve), []);
});
t('search falls back to substring for scripts FTS splits badly', () => {
  post(bob, 'नमस्ते साथीहरू');
  assert.equal(B.searchPosts('साथी', eve).length, 1);
});

// ---- visibility: the most important rule --------------------------------------------------------------
const priv = post(ann, 'secret #hidden diary', { audience: 'private' });
const fr = post(ann, 'friends only #hidden thing', { audience: 'friends' });
const fo = post(ann, 'followers only #hidden thing', { audience: 'followers' });
t('private/friends/followers posts never leak into search, tag pages, For You or Nearby', () => {
  for (const viewer of [eve, bob]) {
    const found = new Set([
      ...B.searchPosts('hidden', viewer).map((i) => i.id),
      ...B.listBuzz({ tag: 'hidden', viewer }).map((i) => i.id),
      ...B.listBuzz({ filter: 'foryou', viewer }).map((i) => i.id),
      ...B.listBuzz({ filter: 'nearby', viewer }).map((i) => i.id),
    ]);
    for (const x of [priv, fr, fo]) assert.ok(!found.has(x.id), `post ${x.id} leaked to ${viewer.username}`);
  }
  assert.ok(B.searchPosts('hidden', ann).length >= 3, 'the author still sees their own');
  assert.equal(D.tagInfo('hidden').posts, 0, 'tag counts only count public posts');
});
t('followers-only post appears for a follower in search', () => {
  S.follow?.(eve.id, ann.id);
  db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id) VALUES (?, ?)').run(eve.id, ann.id);
  assert.ok(B.searchPosts('hidden', eve).some((i) => i.id === fo.id));
  assert.ok(!B.searchPosts('hidden', eve).some((i) => i.id === fr.id));
});
t('blocked and muted authors are hidden', () => {
  db.prepare('INSERT INTO user_blocks (user_id, blocked_user_id) VALUES (?, ?)').run(eve.id, cat.id);
  assert.ok(!B.searchPosts('skincare', eve).some((i) => i.actorId === cat.id));
  assert.ok(!B.listBuzz({ tag: 'skincare', viewer: eve }).some((i) => i.actorId === cat.id));
  assert.ok(!D.suggest('cath', eve).people.length && !D.searchPeople('cath', eve).length);
  db.prepare('DELETE FROM user_blocks').run();
  db.prepare('INSERT INTO user_mutes (user_id, muted_user_id) VALUES (?, ?)').run(eve.id, bob.id);
  assert.ok(!B.searchPosts('skincare', eve).some((i) => i.actorId === bob.id));
  db.prepare('DELETE FROM user_mutes').run();
});
t('banned tag is hidden and not re-added', () => {
  D.banTag('glow');
  assert.equal(D.tagInfo('glow'), null);
  assert.ok(!D.searchTags('gl').some((x) => x.name === 'glow'));
  const x = post(dan, 'again #glow #fine');
  assert.deepEqual(x.tags, ['fine']);
  D.banTag('glow', false);
});

t('trending needs 3 authors and ignores non-public', () => {
  post(dan, 'third voice on #skincare');
  const rows = D.trendingTags();
  assert.ok(rows.some((r) => r.name === 'skincare'), 'skincare has 3 authors');
  assert.ok(!rows.some((r) => r.name === 'travel'), 'one author is not enough');
  assert.ok(!rows.some((r) => r.name === 'hidden'));
});
t('tag creation per day is limited', () => {
  const spam = mk('spammerr');
  for (let i = 0; i < 30; i++) post(spam, `x #spamtag${i}aa`);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM tags WHERE created_by = ?').get(spam.id).c, D.NEW_TAGS_PER_DAY);
});

// ---- collections ----------------------------------------------------------------------------------------
t('save, unsave, counts, default collection', () => {
  assert.ok(D.savePost(eve.id, p2.id).saved);
  assert.ok(D.savePost(eve.id, p2.id).saved, 'idempotent');
  let it = B.getPost(p2.id, eve);
  assert.equal(it.saves, 1); assert.equal(it.savedByMe, true);
  assert.equal(B.getPost(p2.id, ann).savedByMe, false);
  const c = D.createCollection(eve.id, 'Trips');
  assert.ok(c.id);
  assert.ok(D.createCollection(eve.id, 'Trips').error, 'duplicate name');
  D.savePost(eve.id, p3.id, c.id);
  assert.equal(D.listCollections(eve.id).find((x) => x.name === 'Trips').count, 1);
  assert.equal(D.unsavePost(eve.id, p2.id).saved, false);
  assert.equal(B.getPost(p2.id, eve).saves, 0);
  assert.ok(D.deleteCollection(eve.id, D.defaultCollection(eve.id).id).error, 'default cannot be deleted');
  assert.equal(D.savePost(ann.id, p2.id, c.id).status, 404, "cannot save into someone else's collection");
});
t('a saved post that turns private is hidden from the collection, not removed', () => {
  const c = D.defaultCollection(eve.id);
  const x = post(bob, 'to be hidden later #later');
  D.savePost(eve.id, x.id);
  assert.ok(B.listCollectionPosts(c.id, eve).items.some((i) => i.id === x.id));
  B.editPost(x.id, bob, { audience: 'private' });
  assert.ok(!B.listCollectionPosts(c.id, eve).items.some((i) => i.id === x.id));
  assert.equal(db.prepare('SELECT COUNT(*) c FROM collection_items WHERE buzz_id = ?').get(x.id).c, 1);
});
t('private collection is only the owner’s', () => {
  const c = D.defaultCollection(eve.id);
  assert.equal(B.listCollectionPosts(c.id, ann), null);
});

// ---- notes: title, cover, meta ---------------------------------------------------------------------------
t('title, cover and image sizes are stored and clamped', () => {
  const x = post(ann, '', { title: '  A   very   long title that goes well past forty characters for sure  ' });
  assert.ok(x.title.length <= 40 && !/\s\s/.test(x.title));
  const g = B.toGridItem(x);
  assert.equal(g.cover, ''); assert.equal(g.ratio, 0);
  const row = db.prepare('UPDATE buzz_feed SET images_json = ?, image_url = ?, images_meta = ?, cover_index = 1 WHERE id = ?')
    .run(JSON.stringify(['/a.jpg', '/b.jpg']), '/a.jpg', JSON.stringify([{ w: 100, h: 100 }, { w: 1000, h: 3000 }]), x.id);
  const y = B.getPost(x.id, ann);
  const gi = B.toGridItem(y);
  assert.equal(gi.cover, '/b.jpg'); assert.equal(gi.ratio, 0.75, 'ratio clamps to 3:4');
});
t('old posts without a title fall back to the first line', () => {
  const x = post(bob, 'First line here\nsecond line');
  assert.equal(B.toGridItem(x).title, 'First line here');
});

// ---- comments ---------------------------------------------------------------------------------------------
t('pinned creator comment leads; only the author can pin; one at a time', () => {
  const c1 = B.addComment(db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(p2.id), ann, 'first');
  const c2 = B.addComment(db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(p2.id), eve, 'second');
  const c3 = B.addComment(db.prepare('SELECT * FROM buzz_feed WHERE id = ?').get(p2.id), cat, 'third');
  B.toggleCommentLike(c3.id, ann.id); B.toggleCommentLike(c3.id, dan.id);
  assert.ok(B.pinComment(c2.id, eve).error, 'a commenter cannot pin');
  assert.ok(B.pinComment(c2.id, bob).pinned);
  assert.ok(B.pinComment(c1.id, bob).pinned);
  let list = B.listComments(p2.id, bob.id);
  assert.equal(list[0].id, c1.id); assert.equal(list.filter((c) => c.pinned).length, 1);
  assert.equal(list.find((c) => c.id === c1.id).isAuthor, false);
  B.pinComment(c1.id, bob);
  list = B.listComments(p2.id, bob.id, 'top');
  assert.equal(list[0].id, c3.id, 'top sort puts the most liked first');
});

// ---- ranking ---------------------------------------------------------------------------------------------------
t('For You ranks engagement and affinity, excludes own posts', () => {
  const hot = post(cat, 'hot post #cooking');
  const cold = post(dan, 'cold post #cooking');
  for (const u of [ann, bob, eve]) B.reactToBuzz(hot.id, u.id, '❤️');
  D.savePost(ann.id, hot.id);
  const feed = B.listBuzz({ filter: 'foryou', viewer: dan, limit: 30 });
  assert.ok(!feed.some((i) => i.actorId === dan.id), 'own posts excluded');
  const ids = feed.map((i) => i.id);
  assert.ok(ids.indexOf(hot.id) >= 0);
  const eveFeed = B.listBuzz({ filter: 'foryou', viewer: eve, limit: 30 }).map((i) => i.id);
  assert.ok(eveFeed.indexOf(hot.id) < eveFeed.indexOf(cold.id), 'engaged post ranks above the cold one');
});
t('For You pages with offset', () => {
  const a = B.listBuzz({ filter: 'foryou', viewer: eve, limit: 5 });
  const b = B.listBuzz({ filter: 'foryou', viewer: eve, limit: 5, offset: 5 });
  assert.ok(a.length === 5 && !b.some((i) => a.some((x) => x.id === i.id)));
});
t('Nearby uses city, never coordinates', () => {
  db.prepare("UPDATE users SET geo_city = 'Pokhara' WHERE id IN (?, ?)").run(eve.id, cat.id);
  const ids = B.listBuzz({ filter: 'nearby', viewer: eve }).map((i) => i.actorId);
  assert.ok(ids.length && ids.every((id) => id === cat.id));
  assert.deepEqual(B.listBuzz({ filter: 'nearby', viewer: bob }), [], 'no location, no nearby');
});

// ---- insights & views -------------------------------------------------------------------------------------------
t('views dedupe per user per day; insights are per author', () => {
  D.recordView(p2.id, eve.id); D.recordView(p2.id, eve.id); D.recordView(p2.id, cat.id);
  D.recordShare(p2.id, eve.id);
  const ins = D.creatorInsights(bob.id);
  assert.equal(B.getPost(p2.id, bob).views, 2);
  assert.ok(ins.views >= 2 && ins.shares === 1 && ins.posts >= 3);
  assert.equal(D.creatorInsights(dan.id).shares, 0);
});

t('a busy tag gets a public room; the public page only exists for public posts', () => {
  const crowd = Array.from({ length: 5 }, (_, i) => mk(`crowd${i}xx`));
  for (let i = 0; i < 20; i++) post(crowd[i % 5], `chat about #gardening number ${i}`);
  const info = D.tagInfo('gardening');
  assert.ok(info.room && info.room.name === '#gardening', 'room created');
  assert.equal(D.tagInfo('gardening').room.id, info.room.id, 'and reused');
  const pub = D.publicPostPage(p2.id, 'https://x.test');
  assert.match(pub, /og:title/); assert.match(pub, /\/p\/\d+/);
  assert.equal(D.publicPostPage(priv.id, 'https://x.test'), null);
  const xss = post(ann, '<script>alert(1)</script> "quoted"', { title: '<b>t</b>' });
  assert.ok(!D.publicPostPage(xss.id, 'https://x.test').includes('<script>alert'), 'html is escaped');
});

// ---- performance -------------------------------------------------------------------------------------------------
t('search and tag queries use indexes and stay fast', () => {
  const ins = db.prepare("INSERT INTO buzz_feed (kind, actor_id, actor_name, headline, detail, audience) VALUES ('post', ?, 'x', 'h', ?, 'public')");
  db.transaction(() => { for (let i = 0; i < 20000; i++) ins.run(ann.id, `bulk post number ${i} about #bulk${i % 50} and cooking things`); })();
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) B.searchPosts('cooking', eve);
  const per = (performance.now() - t0) / 20;
  console.log(`    search on 20k posts: ${per.toFixed(1)} ms`);
  assert.ok(per < 100, `search took ${per} ms`);
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT buzz_id FROM post_tags WHERE tag_id = 1 ORDER BY buzz_id DESC').all().map((r) => r.detail).join(' ');
  assert.match(plan, /idx_post_tags_tag|PRIMARY KEY/);
});

t('card style is kept only on text posts and only when known', () => {
  assert.equal(post(ann, 'styled card', { cardStyle: 'mint' }).cardStyle, 'mint');
  assert.equal(post(ann, 'bad style', { cardStyle: 'x;drop' }).cardStyle, '');
});
t('not interested hides a post from that viewer only, and can be undone', () => {
  const x = post(cat, 'please hide me');
  const has = (u, filter) => B.listBuzz({ viewer: u, filter, limit: 80 }).some((i) => i.id === x.id);
  D.setHidden(eve.id, x.id);
  assert.equal(has(eve, 'all'), false);
  assert.equal(has(eve, 'foryou'), false);
  assert.equal(has(bob, 'all'), true);
  D.setHidden(eve.id, x.id, false);
  assert.equal(has(eve, 'all'), true);
});
t('history lists opened posts, latest first, and respects visibility', () => {
  const a = post(cat, 'history one'), b = post(cat, 'history two');
  D.recordView(a.id, dan.id); D.recordView(b.id, dan.id); D.recordView(a.id, dan.id);
  assert.deepEqual(B.listHistory(dan).slice(0, 2).map((i) => i.id), [a.id, b.id]);
  B.editPost(a.id, cat, { audience: 'private' });
  assert.equal(B.listHistory(dan).some((i) => i.id === a.id), false);
});
t('author liked is flagged on a comment', () => {
  const x = post(cat, 'comment on me');
  const c = B.addComment(B.visibleBuzz(x.id, bob), bob, 'nice one');
  assert.equal(B.listComments(x.id, bob.id)[0].authorLiked, false);
  B.toggleCommentLike(c.id, cat.id);
  assert.equal(B.listComments(x.id, bob.id)[0].authorLiked, true);
});

console.log(`\n${pass} discover tests passed`);
