#!/usr/bin/env node
// Loads the named businesses of an OpenStreetMap .pbf extract (e.g. Geofabrik's nepal-latest.osm.pbf) into the places table.
//   node scripts/pbf-to-places.mjs path/to/nepal-latest.osm.pbf
// No extra tools: a small reader for the PBF format. Two passes: (1) named shops/amenities/etc. (nodes, and ways that need a position),
// (2) the coordinates of the nodes those ways use. Every map tile the data covers is marked as imported, so the app
// stops asking the public Overpass servers for that area.
import { createReadStream } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { ingest, markImported, tileKey, placeStats } from '../src/places.js';

const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/pbf-to-places.mjs file.osm.pbf'); process.exit(1); }

// ---- minimal protobuf reader -------------------------------------------------------------------------------
class R {
  constructor(b) { this.b = b; this.p = 0; }
  get more() { return this.p < this.b.length; }
  varint() { // up to 53 bits is plenty for OSM ids and coordinates; the loop keeps the high bits as a float
    let r = 0, m = 1, c;
    do { c = this.b[this.p++]; r += (c & 0x7f) * m; m *= 128; } while (c & 0x80);
    return r;
  }
  sint() { const n = this.varint(); return n % 2 === 0 ? n / 2 : -(n + 1) / 2; }
  bytes() { const n = this.varint(); const s = this.b.subarray(this.p, this.p + n); this.p += n; return s; }
  skip(w) { if (w === 0) this.varint(); else if (w === 1) this.p += 8; else if (w === 2) this.bytes(); else if (w === 5) this.p += 4; else throw new Error('bad wire ' + w); }
  packed(fn) { const r = new R(this.bytes()); const out = []; while (r.more) out.push(fn(r)); return out; }
}
const dec = new TextDecoder();

async function* blobs(path) {
  let buf = Buffer.alloc(0);
  for await (const chunk of createReadStream(path, { highWaterMark: 1 << 22 })) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    for (;;) {
      if (buf.length < 4) break;
      const hl = buf.readUInt32BE(0);
      if (buf.length < 4 + hl) break;
      const h = new R(buf.subarray(4, 4 + hl)); let type = '', size = 0;
      while (h.more) { const k = h.varint(), f = k >> 3, w = k & 7; if (f === 1) type = dec.decode(h.bytes()); else if (f === 3) size = h.varint(); else h.skip(w); }
      if (buf.length < 4 + hl + size) break;
      yield { type, data: buf.subarray(4 + hl, 4 + hl + size) };
      buf = buf.subarray(4 + hl + size);
    }
  }
}

function openBlob(data) {
  const r = new R(data); let raw = null, z = null;
  while (r.more) { const k = r.varint(), f = k >> 3, w = k & 7; if (f === 1) raw = r.bytes(); else if (f === 3) z = r.bytes(); else r.skip(w); }
  return raw || inflateSync(z);
}

/** Calls onNode(id,lat,lon,tags|null), onWay(id,tags,refs) for each block's content. */
function readBlock(buf, onNode, onWay, wantNodeCoords) {
  const r = new R(buf); const strings = []; const groups = []; let gran = 100, latOff = 0, lonOff = 0;
  while (r.more) {
    const k = r.varint(), f = k >> 3, w = k & 7;
    if (f === 1) { const s = new R(r.bytes()); while (s.more) { const kk = s.varint(); if ((kk >> 3) === 1) strings.push(dec.decode(s.bytes())); else s.skip(kk & 7); } }
    else if (f === 2) groups.push(r.bytes());
    else if (f === 17) gran = r.varint(); else if (f === 19) latOff = r.sint(); else if (f === 20) lonOff = r.sint();
    else r.skip(w);
  }
  const lat = (v) => (latOff + gran * v) / 1e9, lon = (v) => (lonOff + gran * v) / 1e9;
  const tagsOf = (ks, vs) => { const t = {}; for (let i = 0; i < ks.length; i++) t[strings[ks[i]]] = strings[vs[i]]; return t; };
  for (const g of groups) {
    const gr = new R(g);
    while (gr.more) {
      const k = gr.varint(), f = k >> 3, w = k & 7;
      if (f === 2) { // dense nodes
        const d = new R(gr.bytes()); let ids = [], lats = [], lons = [], kv = [];
        while (d.more) { const kk = d.varint(), ff = kk >> 3; if (ff === 1) ids = d.packed((x) => x.sint()); else if (ff === 8) lats = d.packed((x) => x.sint()); else if (ff === 9) lons = d.packed((x) => x.sint()); else if (ff === 10) kv = d.packed((x) => x.varint()); else d.skip(kk & 7); }
        let id = 0, la = 0, lo = 0, p = 0;
        for (let i = 0; i < ids.length; i++) {
          id += ids[i]; la += lats[i]; lo += lons[i];
          let tags = null;
          if (kv.length) { while (kv[p] !== 0 && p < kv.length) { (tags ||= {})[strings[kv[p]]] = strings[kv[p + 1]]; p += 2; } p++; }
          onNode(id, lat(la), lon(lo), tags);
        }
      } else if (f === 3) { // way
        const wr = new R(gr.bytes()); let id = 0, ks = [], vs = [], refs = [];
        while (wr.more) { const kk = wr.varint(), ff = kk >> 3; if (ff === 1) id = wr.varint(); else if (ff === 2) ks = wr.packed((x) => x.varint()); else if (ff === 3) vs = wr.packed((x) => x.varint()); else if (ff === 8) { let a = 0; refs = wr.packed((x) => (a += x.sint())); } else wr.skip(kk & 7); }
        onWay(id, ks.length ? tagsOf(ks, vs) : null, refs);
      } else if (f === 1 && wantNodeCoords) { // plain (non-dense) nodes
        const n = new R(gr.bytes()); let id = 0, ks = [], vs = [], la = 0, lo = 0;
        while (n.more) { const kk = n.varint(), ff = kk >> 3; if (ff === 1) id = n.sint(); else if (ff === 2) ks = n.packed((x) => x.varint()); else if (ff === 3) vs = n.packed((x) => x.varint()); else if (ff === 8) la = n.sint(); else if (ff === 9) lo = n.sint(); else n.skip(kk & 7); }
        onNode(id, lat(la), lon(lo), ks.length ? tagsOf(ks, vs) : null);
      } else gr.skip(w);
    }
  }
}

const POI = ['amenity', 'shop', 'tourism', 'leisure', 'office', 'craft', 'historic'];
const isPoi = (t) => t && (t.name || t['name:en']) && POI.some((k) => t[k]);

// ---- pass 1: POI nodes and POI ways -------------------------------------------------------------------------
const elements = []; const wayPois = []; const need = new Set();
let blocks = 0;
for await (const b of blobs(file)) {
  if (b.type !== 'OSMData') continue;
  readBlock(openBlob(b.data), (id, la, lo, tags) => { if (isPoi(tags)) elements.push({ type: 'node', id, lat: la, lon: lo, tags }); }, (id, tags, refs) => {
    if (isPoi(tags) && refs.length) { wayPois.push({ id, tags, refs }); for (const x of refs) need.add(x); }
  }, true);
  if (++blocks % 200 === 0) process.stdout.write(`\rpass 1: ${blocks} blocks, ${elements.length} nodes, ${wayPois.length} ways`);
}
console.log(`\npass 1 done: ${elements.length} named nodes, ${wayPois.length} named ways (${need.size} corner nodes to look up)`);

// ---- pass 2: coordinates of the corner nodes ---------------------------------------------------------------
const pos = new Map(); blocks = 0;
for await (const b of blobs(file)) {
  if (b.type !== 'OSMData') continue;
  readBlock(openBlob(b.data), (id, la, lo) => { if (need.has(id)) pos.set(id, [la, lo]); }, () => {}, true);
  if (++blocks % 200 === 0) process.stdout.write(`\rpass 2: ${blocks} blocks, ${pos.size}/${need.size}`);
}
for (const w of wayPois) {
  let sa = 0, so = 0, n = 0;
  for (const x of w.refs) { const p = pos.get(x); if (p) { sa += p[0]; so += p[1]; n++; } }
  if (n) elements.push({ type: 'way', id: w.id, lat: sa / n, lon: so / n, tags: w.tags });
}
console.log(`\n${elements.length} places with a position; saving…`);

let stored = 0;
for (let i = 0; i < elements.length; i += 5000) stored += ingest(elements.slice(i, i + 5000));

const tiles = new Map();
for (const e of elements) { const k = tileKey(e.lat, e.lon); tiles.set(k, (tiles.get(k) || 0) + 1); }
// Mark the tiles that have data as covered, so the app stops asking the public Overpass servers about them.
// (Empty tiles stay unmarked: they may be real gaps or outside the extract, and a lazy fetch for them is harmless.)
for (const [k, n] of tiles) markImported(k, n);
console.log(`stored ${stored} places; ${tiles.size} tiles marked as covered`);
console.log(placeStats());
