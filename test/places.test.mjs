// Places tests: no network (map servers are faked). Runs on a throwaway database:  node test/places.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-places-')), 'test.db');
const { db } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
seed();
const B = await import('../src/buzz.js');
const P = await import('../src/places.js');

const mk = (n) => {
  const id = Number(db.prepare("INSERT INTO users (username,email,password_hash) VALUES (?,?,'x')").run(n, `${n}@t.l`).lastInsertRowid);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
};
const ann = mk('annabel'), bob = mk('bobbyboy');
let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('  ok', name); };

const LAT = 27.7172, LON = 85.324; // Kathmandu
const els = [
  { type: 'node', id: 1, lat: LAT + 0.0005, lon: LON, tags: { name: 'Momo Hut', amenity: 'restaurant', 'addr:street': 'Thamel Marg', 'addr:housenumber': '12' } },
  { type: 'node', id: 2, lat: LAT + 0.003, lon: LON, tags: { name: 'Himalayan Java', amenity: 'cafe' } },
  { type: 'way', id: 3, center: { lat: LAT - 0.002, lon: LON + 0.001 }, tags: { name: 'City Pharmacy', amenity: 'pharmacy', website: 'javascript:alert(1)' } },
  { type: 'node', id: 4, lat: LAT, lon: LON, tags: { amenity: 'bench' } }, // no name: skipped
  { type: 'node', id: 5, lat: 95, lon: LON, tags: { name: 'Nowhere' } }, // impossible position: skipped
  { type: 'node', id: 6, lat: LAT + 0.2, lon: LON, tags: { name: 'Far Away Hotel', tourism: 'hotel' } },
];
const fakeOverpass = (calls) => async () => { calls.n++; return { ok: true, status: 200, text: async () => JSON.stringify({ elements: els }) }; };

await t('ingest keeps named places with valid positions, drops the rest, cleans the website', () => {
  assert.equal(P.ingest(els), 4);
  assert.equal(P.ingest(els), 4); // upsert: no duplicates
  assert.equal(db.prepare('SELECT COUNT(*) c FROM places').get().c, 4);
  assert.equal(db.prepare("SELECT website FROM places WHERE name = 'City Pharmacy'").get().website, '');
  assert.equal(db.prepare("SELECT address FROM places WHERE name = 'Momo Hut'").get().address, '12 Thamel Marg');
});

await t('nearby: nearest first, radius respected, categories mapped', async () => {
  const r = await P.nearby(LAT, LON, { radius: 500, waitMs: 2000, opts: { fetchImpl: fakeOverpass({ n: 0 }) } });
  assert.deepEqual(r.items.map((p) => p.name), ['Momo Hut', 'City Pharmacy', 'Himalayan Java']);
  assert.equal(r.items[0].category.label, 'Restaurant');
  assert.ok(r.items[0].distance < 80);
  const tight = await P.nearby(LAT, LON, { radius: 100, waitMs: 2000, opts: { fetchImpl: fakeOverpass({ n: 0 }) } });
  assert.deepEqual(tight.items.map((p) => p.name), ['Momo Hut']);
});

await t('a map tile is fetched once, then served from the database', async () => {
  const calls = { n: 0 };
  const a = await P.nearby(27.025, 84.025, { radius: 300, waitMs: 2000, opts: { fetchImpl: fakeOverpass(calls) } });
  const b = await P.nearby(27.0252, 84.0251, { radius: 300, waitMs: 2000, opts: { fetchImpl: fakeOverpass(calls) } });
  assert.equal(calls.n, 1);
  assert.equal(a.pending, false); assert.equal(b.pending, false);
});

await t('map server down: pending flag, no crash, no hammering', async () => {
  const calls = { n: 0 };
  const down = async () => { calls.n++; return { ok: false, status: 502, text: async () => 'busy' }; };
  const r = await P.nearby(10.025, 10.025, { radius: 300, waitMs: 20_000, opts: { fetchImpl: down, retries: 0 } });
  assert.equal(r.pending, true); assert.deepEqual(r.items, []);
  const before = calls.n;
  await P.nearby(10.025, 10.025, { radius: 300, waitMs: 2000, opts: { fetchImpl: down, retries: 0 } });
  assert.equal(calls.n, before, 'a failed tile is not retried for a few minutes');
});

await t('invalid coordinates are refused', async () => {
  assert.deepEqual((await P.nearby(NaN, 1)).items, []);
  assert.deepEqual((await P.nearby(120, 1)).items, []);
  assert.equal(P.validCoords(91, 0), false);
});

await t('search: prefix, street, nearest first, local hit needs no remote call', async () => {
  const r = await P.search('mom', { remote: false });
  assert.equal(r[0].name, 'Momo Hut');
  assert.equal((await P.search('thamel', { remote: false }))[0].name, 'Momo Hut');
  const near = await P.search('h', { lat: LAT, lon: LON, remote: false });
  assert.ok(Array.isArray(near));
  assert.deepEqual(await P.search('   ', { remote: false }), []);
});

await t('search falls back to the OSM search when the local index has nothing, and remembers the result', async () => {
  let n = 0;
  const fake = async () => { n++; return { ok: true, json: async () => [{ osm_type: 'node', osm_id: 99, lat: '27.71', lon: '85.32', name: 'Roadhouse Cafe', category: 'amenity', type: 'cafe', address: { road: 'Durbar Marg', city: 'Kathmandu' } }] }; };
  const r = await P.search('roadhouse', { opts: { fetchImpl: fake } });
  assert.equal(r[0].name, 'Roadhouse Cafe');
  assert.equal(r[0].category.key, 'cafe');
  const again = await P.search('roadhouse', { opts: { fetchImpl: fake } });
  assert.equal(again[0].name, 'Roadhouse Cafe'); assert.equal(n, 1, 'second time it is local');
});

await t('check-in: post stores the place, hydrates placeInfo, ignores unknown ids and reposts', () => {
  const momo = db.prepare("SELECT id FROM places WHERE name = 'Momo Hut'").get().id;
  const p = B.createPost(ann, { text: 'lunch #momo', placeId: momo }).item;
  assert.equal(p.placeId, momo); assert.equal(p.place, 'Momo Hut');
  assert.equal(p.placeInfo.name, 'Momo Hut'); assert.equal(p.placeInfo.category.icon, '🍽️');
  const bad = B.createPost(ann, { text: 'no such place', placeId: 999999 }).item;
  assert.equal(bad.placeId, null);
  const typed = B.createPost(ann, { text: 'free text place', place: 'My garden' }).item;
  assert.equal(typed.place, 'My garden'); assert.equal(typed.placeId, null);
});

await t('place page lists only posts the viewer may see', () => {
  const momo = db.prepare("SELECT id FROM places WHERE name = 'Momo Hut'").get().id;
  B.createPost(ann, { text: 'secret dinner', placeId: momo, audience: 'private' });
  const pub = B.listBuzz({ placeId: momo, viewer: bob }).map((i) => i.text);
  assert.ok(pub.includes('lunch #momo')); assert.ok(!pub.includes('secret dinner'));
  const own = B.listBuzz({ placeId: momo, viewer: ann }).map((i) => i.text);
  assert.ok(own.includes('secret dinner'));
  assert.equal(B.listBuzz({ placeId: momo, viewer: bob, filter: 'foryou' }).length, pub.length, 'ranked filters do not hide a place page');
});

await t('what is stored about the user position: nothing', () => {
  const cols = db.prepare('PRAGMA table_info(places)').all().map((c) => c.name);
  assert.ok(!cols.includes('user_id'));
  assert.equal(db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE name LIKE '%checkin%' OR name LIKE '%location_log%'").get().c, 0);
});

await t('a member can add a missing place; duplicates, bad input and the daily limit are handled', () => {
  const r = P.addPlace(bob.id, { name: 'Sherpa Trek Shop', category: 'shop', lat: 27.9, lon: 85.1, city: 'Dhunche' });
  assert.ok(r.place.id); assert.equal(r.existing, false); assert.equal(r.place.category.key, 'shop');
  const again = P.addPlace(ann.id, { name: ' sherpa  TREK shop ', lat: 27.9001, lon: 85.1001 });
  assert.equal(again.existing, true); assert.equal(again.place.id, r.place.id);
  assert.ok(P.addPlace(bob.id, { name: 'x', lat: 27.9, lon: 85.1 }).error);
  assert.ok(P.addPlace(bob.id, { name: 'No Position' }).error);
  assert.equal(P.addPlace(bob.id, { name: 'Odd', category: 'nonsense', lat: 10.5, lon: 10.5 }).place.category.key, 'place');
  for (let i = 0; i < 5; i++) P.addPlace(ann.id, { name: 'Shop number ' + i + ' abc', lat: 20 + i, lon: 20 });
  assert.match(P.addPlace(ann.id, { name: 'One too many', lat: 30, lon: 30 }).error, /a day/);
  const cols = db.prepare('PRAGMA table_info(places)').all().map((c) => c.name);
  assert.ok(!cols.includes('created_by'), 'a place is not tied to the member who added it');
});
await t('an added place shows up in search and nearby', async () => {
  assert.ok((await P.search('Sherpa Trek', { remote: false })).some((p) => p.name === 'Sherpa Trek Shop'));
  const n = await P.nearby(27.9, 85.1, { radius: 300, waitMs: 50, opts: { fetchImpl: async () => { throw new Error('down'); }, retries: 0 } });
  assert.ok(n.items.some((p) => p.name === 'Sherpa Trek Shop'));
});

console.log(`\n${pass} places tests passed`);
