#!/usr/bin/env node
// Bulk-load businesses from OpenStreetMap into the places table.
//   node scripts/import-places.mjs --bbox 27.55,85.20,27.85,85.55      (S,W,N,E: Kathmandu valley)
//   node scripts/import-places.mjs --file extract.json                  (an Overpass JSON, or `osmium export` GeoJSON-seq converted to elements)
// A big area is cut into ~5 km tiles and fetched one at a time (pause between tiles) so the public Overpass servers are not hammered.
// For a whole country, use a Geofabrik extract with your own Overpass instance (set OVERPASS_URLS) instead of the public servers.
import { readFileSync } from 'node:fs';
import { TILE, tileKey, tileBox, ensureTile, ingest, markImported, placeStats } from '../src/places.js';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const file = arg('--file'), bbox = arg('--bbox');
const pauseMs = Number(arg('--pause') || 3000);

if (file) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  console.log(`stored ${ingest(data.elements || data)} places`);
} else if (bbox) {
  const [s, w, n, e] = bbox.split(',').map(Number);
  if ([s, w, n, e].some((x) => !Number.isFinite(x)) || s >= n || w >= e) { console.error('--bbox needs S,W,N,E'); process.exit(1); }
  const keys = new Set();
  for (let la = s; la < n + TILE; la += TILE) for (let lo = w; lo < e + TILE; lo += TILE) keys.add(tileKey(la, lo));
  console.log(`${keys.size} tiles`);
  let done = 0, failed = 0;
  for (const k of keys) {
    const ok = await ensureTile(k, { retries: 3 });
    ok ? done++ : failed++;
    process.stdout.write(`\r${done + failed}/${keys.size} tiles (${failed} failed)`);
    await new Promise((r) => setTimeout(r, pauseMs));
  }
  console.log('\n', placeStats());
} else {
  console.error('Usage: --bbox S,W,N,E  or  --file overpass.json');
  process.exit(1);
}
