// Places: businesses and landmarks from OpenStreetMap (free map data) so a post can be checked in to a real place.
//
// How the data gets here
//  - Lazily: asking for places near a spot fetches that ~5 km tile from Overpass once and keeps it forever.
//  - In bulk: `node scripts/import-places.mjs --bbox S,W,N,E` (or --file overpass.json) for a whole city or country.
//  - Text search: the local index first, OpenStreetMap Nominatim only when the local index finds almost nothing.
//
// Privacy: the user's position is only used to answer one request. It is never stored, logged or tied to an account.
// What goes to the map servers is a map tile box or a search phrase: no user name, id or e-mail.
import { db } from './db.js';

function ensureColumn(table, column, ddl) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
ensureColumn('buzz_feed', 'place_id', 'place_id INTEGER');

db.exec(`
CREATE TABLE IF NOT EXISTS places (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  osm_type    TEXT NOT NULL,
  osm_id      INTEGER NOT NULL,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'place',
  lat         REAL NOT NULL,
  lon         REAL NOT NULL,
  address     TEXT NOT NULL DEFAULT '',
  city        TEXT NOT NULL DEFAULT '',
  phone       TEXT NOT NULL DEFAULT '',
  website     TEXT NOT NULL DEFAULT '',
  hours       TEXT NOT NULL DEFAULT '',
  updated_at  TEXT DEFAULT (datetime('now')),
  UNIQUE (osm_type, osm_id)
);
CREATE INDEX IF NOT EXISTS idx_places_lat_lon ON places(lat, lon);
CREATE TABLE IF NOT EXISTS place_tiles (tile TEXT PRIMARY KEY, places INTEGER NOT NULL DEFAULT 0, fetched_at TEXT DEFAULT (datetime('now')));
CREATE VIRTUAL TABLE IF NOT EXISTS places_fts USING fts5(
  name, address, city, content='places', content_rowid='id', tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS places_fts_ai AFTER INSERT ON places BEGIN
  INSERT INTO places_fts(rowid, name, address, city) VALUES (new.id, new.name, new.address, new.city);
END;
CREATE TRIGGER IF NOT EXISTS places_fts_ad AFTER DELETE ON places BEGIN
  INSERT INTO places_fts(places_fts, rowid, name, address, city) VALUES ('delete', old.id, old.name, old.address, old.city);
END;
CREATE TRIGGER IF NOT EXISTS places_fts_au AFTER UPDATE OF name, address, city ON places BEGIN
  INSERT INTO places_fts(places_fts, rowid, name, address, city) VALUES ('delete', old.id, old.name, old.address, old.city);
  INSERT INTO places_fts(rowid, name, address, city) VALUES (new.id, new.name, new.address, new.city);
END;
`);

// Only a count per member per day is kept for the daily limit: the place itself is never tied to who added it.
db.exec('CREATE TABLE IF NOT EXISTS place_adds (user_id INTEGER NOT NULL, at TEXT NOT NULL DEFAULT (datetime(\'now\')))');
db.exec("DELETE FROM place_adds WHERE at < datetime('now', '-2 day')");

// ---- categories -----------------------------------------------------------------------------------------
const CATS = {
  restaurant: ['Restaurant', '🍽️'], cafe: ['Cafe', '☕'], fast_food: ['Fast food', '🍔'], bar: ['Bar', '🍸'], pub: ['Pub', '🍺'],
  bakery: ['Bakery', '🥐'], hotel: ['Hotel', '🏨'], guest_house: ['Guest house', '🏠'], hostel: ['Hostel', '🛏️'],
  attraction: ['Attraction', '🎡'], museum: ['Museum', '🏛️'], viewpoint: ['Viewpoint', '🏞️'], temple: ['Temple', '🛕'],
  shop: ['Shop', '🛍️'], supermarket: ['Supermarket', '🛒'], clothes: ['Clothes', '👕'], salon: ['Salon', '💇'],
  pharmacy: ['Pharmacy', '💊'], hospital: ['Hospital', '🏥'], clinic: ['Clinic', '🩺'], dentist: ['Dentist', '🦷'],
  bank: ['Bank', '🏦'], atm: ['ATM', '🏧'], school: ['School', '🏫'], college: ['College', '🎓'], university: ['University', '🎓'],
  gym: ['Gym', '🏋️'], park: ['Park', '🌳'], cinema: ['Cinema', '🎬'], fuel: ['Fuel station', '⛽'], office: ['Office', '🏢'],
  craft: ['Workshop', '🛠️'], place: ['Place', '📍'],
};
export const categoryInfo = (key) => { const c = CATS[key] || CATS.place; return { key: CATS[key] ? key : 'place', label: c[0], icon: c[1] }; };

function categoryOf(t) {
  const a = t.amenity, s = t.shop, to = t.tourism, l = t.leisure;
  if (a) {
    if (['place_of_worship'].includes(a)) return 'temple';
    if (['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'pharmacy', 'hospital', 'clinic', 'dentist', 'bank', 'atm', 'school', 'college', 'university', 'cinema', 'fuel'].includes(a)) return a;
    if (['doctors'].includes(a)) return 'clinic';
    return 'place';
  }
  if (s) return s === 'supermarket' ? 'supermarket' : s === 'clothes' ? 'clothes' : s === 'bakery' ? 'bakery' : ['hairdresser', 'beauty'].includes(s) ? 'salon' : 'shop';
  if (to) return ['hotel', 'guest_house', 'hostel', 'museum', 'attraction', 'viewpoint'].includes(to) ? to : 'attraction';
  if (l) return l === 'fitness_centre' ? 'gym' : l === 'park' ? 'park' : 'place';
  if (t.office) return 'office';
  if (t.craft) return 'craft';
  if (t.historic) return 'attraction';
  return 'place';
}

// ---- storing ---------------------------------------------------------------------------------------------
const upsert = db.prepare(`
  INSERT INTO places (osm_type, osm_id, name, category, lat, lon, address, city, phone, website, hours, updated_at)
  VALUES (@osm_type, @osm_id, @name, @category, @lat, @lon, @address, @city, @phone, @website, @hours, datetime('now'))
  ON CONFLICT(osm_type, osm_id) DO UPDATE SET name = excluded.name, category = excluded.category, lat = excluded.lat, lon = excluded.lon,
    address = excluded.address, city = excluded.city, phone = excluded.phone, website = excluded.website, hours = excluded.hours, updated_at = datetime('now')`);

const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Turns one Overpass element ({type,id,lat,lon|center,tags}) into a row, or null when it has no name or position. */
export function rowFromElement(el) {
  const t = el?.tags || {};
  const name = clip(t.name || t['name:en'], 80);
  const lat = Number(el.lat ?? el.center?.lat), lon = Number(el.lon ?? el.center?.lon);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  if (!['node', 'way', 'relation'].includes(el.type)) return null;
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  const address = clip([street, t['addr:suburb']].filter(Boolean).join(', '), 120);
  return {
    osm_type: el.type, osm_id: Number(el.id), name, category: categoryOf(t), lat, lon, address,
    city: clip(t['addr:city'] || t['addr:town'] || t['addr:district'], 60),
    phone: clip(t.phone || t['contact:phone'], 40),
    website: /^https?:\/\//i.test(t.website || t['contact:website'] || '') ? clip(t.website || t['contact:website'], 200) : '',
    hours: clip(t.opening_hours, 120),
  };
}

/** Saves many elements in one transaction. Returns how many places were stored. */
export const ingest = db.transaction((elements) => {
  let n = 0;
  for (const el of elements || []) { const r = rowFromElement(el); if (r) { upsert.run(r); n++; } }
  return n;
});

// ---- map tiles ---------------------------------------------------------------------------------------------
export const TILE = 0.03; // degrees, about 3 km: small enough for the public map servers to answer quickly
const tileKey = (la, lo) => `${Math.floor(la / TILE)}_${Math.floor(lo / TILE)}`;
const tileBox = (key) => { const [a, b] = key.split('_').map(Number); return [a * TILE, b * TILE, (a + 1) * TILE, (b + 1) * TILE]; };

const MIRRORS = (process.env.OVERPASS_URLS || 'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter').split(',');
const UA = 'mig33-app/1.0 (places import)';
const FILTERS = ['amenity', 'shop', 'tourism', 'leisure', 'office', 'craft', 'historic'];

export function overpassQuery([s, w, n, e]) {
  const box = `(${s},${w},${n},${e})`;
  return `[out:json][timeout:40];(${FILTERS.map((k) => `nwr["${k}"]["name"]${box};`).join('')});out center tags;`;
}

/** Asks Overpass for a box, trying each mirror with a short back-off. Returns elements or throws. */
export async function fetchBox(box, { fetchImpl = fetch, retries = 4 } = {}) {
  let lastErr;
  for (let round = 0; round <= retries; round++) {
    for (const url of MIRRORS) {
      try {
        const res = await fetchImpl(url, {
          method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA },
          body: 'data=' + encodeURIComponent(overpassQuery(box)), signal: AbortSignal.timeout(45_000),
        });
        const text = await res.text();
        if (!res.ok || !text.startsWith('{')) { lastErr = new Error(`Overpass ${res.status}`); continue; }
        return JSON.parse(text).elements || [];
      } catch (e) { lastErr = e; }
    }
    await new Promise((r) => setTimeout(r, 3000 * (round + 1)));
  }
  throw lastErr || new Error('Overpass unavailable');
}

const inflight = new Map();
const failedAt = new Map(); // tile -> time, so a down server is not hammered
const hasTile = db.prepare('SELECT 1 FROM place_tiles WHERE tile = ?');
const markTile = db.prepare("INSERT OR REPLACE INTO place_tiles (tile, places, fetched_at) VALUES (?, ?, datetime('now'))");

/** Makes sure one tile is in the database. Resolves true when it is, false when the map server could not be reached. */
export function ensureTile(key, opts = {}) {
  if (hasTile.get(key)) return Promise.resolve(true);
  if (Date.now() - (failedAt.get(key) || 0) < 45_000) return Promise.resolve(false);
  if (inflight.has(key)) return inflight.get(key);
  const p = fetchBox(tileBox(key), opts)
    .then((els) => { markTile.run(key, ingest(els)); return true; })
    .catch(() => { failedAt.set(key, Date.now()); return false; })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// ---- distance and nearby -----------------------------------------------------------------------------------
export function distanceM(la1, lo1, la2, lo2) {
  const R = 6371000, r = Math.PI / 180;
  const dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

export const validCoords = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

const shape = (p, from) => ({
  id: p.id, name: p.name, category: categoryInfo(p.category), address: p.address, city: p.city,
  phone: p.phone, website: p.website, hours: p.hours, lat: p.lat, lon: p.lon,
  ...(from ? { distance: distanceM(from.lat, from.lon, p.lat, p.lon) } : {}),
});
/** The short form stored with a post. Position is public map data of the business, not of the user. */
export const brief = (p) => p && { id: p.id, name: p.name, category: categoryInfo(p.category), city: p.city };

/**
 * Places around a point, nearest first. Fetches missing map tiles first (up to `waitMs`).
 * `pending` is true when the map server did not answer, so the list may be incomplete.
 */
export async function nearby(lat, lon, { radius = 500, limit = 25, waitMs = 15_000, opts } = {}) {
  if (!validCoords(lat, lon)) return { items: [], pending: false };
  const rad = Math.min(3000, Math.max(50, Number(radius) || 500));
  const dLa = rad / 111_000, dLo = rad / (111_000 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const keys = new Set([tileKey(lat - dLa, lon - dLo), tileKey(lat - dLa, lon + dLo), tileKey(lat + dLa, lon - dLo), tileKey(lat + dLa, lon + dLo)]);
  const got = await Promise.race([Promise.all([...keys].map((k) => ensureTile(k, opts))), new Promise((r) => setTimeout(() => r([false]), waitMs))]);
  const pending = got.some((g) => g === false);
  const rows = db.prepare('SELECT * FROM places WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? LIMIT 800').all(lat - dLa, lat + dLa, lon - dLo, lon + dLo);
  const from = { lat, lon };
  const items = rows.map((p) => shape(p, from)).filter((p) => p.distance <= rad).sort((a, b) => a.distance - b.distance).slice(0, Math.min(50, limit));
  return { items, pending };
}

// ---- search --------------------------------------------------------------------------------------------------
function ftsQuery(q) {
  const words = String(q).toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  return words.slice(0, 6).map((w, i, a) => (i === a.length - 1 ? `"${w}"*` : `"${w}"`)).join(' ');
}

let lastNominatim = 0;
const askedRemote = new Map(); // phrase -> { at, found }, so the same search never goes out twice in a day
/** OpenStreetMap's public search, used rarely and politely (one request a second at most). */
export async function nominatimSearch(q, { fetchImpl = fetch } = {}) {
  const wait = lastNominatim + 1100 - Date.now();
  lastNominatim = Date.now() + Math.max(0, wait);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  try {
    const res = await fetchImpl(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&q=${encodeURIComponent(q)}`, {
      headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const els = (await res.json()).map((r) => {
      const a = r.address || {};
      return {
        type: r.osm_type, id: r.osm_id, lat: r.lat, lon: r.lon,
        tags: { name: r.name || r.display_name?.split(',')[0], [r.category]: r.type, 'addr:street': a.road, 'addr:city': a.city || a.town || a.village || a.county },
      };
    });
    ingest(els);
    return els.filter((e) => e.type && e.id).map((e) => db.prepare('SELECT * FROM places WHERE osm_type = ? AND osm_id = ?').get(e.type, Number(e.id))).filter(Boolean);
  } catch { return []; }
}

/** Search by name (and street or city). Nearest first when a position is given. */
export async function search(q, { lat = NaN, lon = NaN, limit = 20, remote = true, opts } = {}) {
  const fq = ftsQuery(q);
  if (!fq) return [];
  const from = validCoords(lat, lon) ? { lat, lon } : null;
  let rows = db.prepare('SELECT p.* FROM places_fts f JOIN places p ON p.id = f.rowid WHERE places_fts MATCH ? ORDER BY rank LIMIT 80').all(fq);
  const qkey = String(q).trim().toLowerCase();
  if (remote && rows.length < 3 && qkey.length >= 3) {
    let asked = askedRemote.get(qkey);
    if (!asked || Date.now() - asked.at > 24 * 3600_000) {
      if (askedRemote.size > 500) askedRemote.clear();
      asked = { at: Date.now(), found: nominatimSearch(String(q).trim().slice(0, 80), opts) };
      askedRemote.set(qkey, asked);
    }
    // Asking again gets the same answer: its names may not match these words in the local index.
    const more = await asked.found;
    const seen = new Set(rows.map((r) => r.id));
    rows = rows.concat(more.filter((m) => !seen.has(m.id)));
  }
  const items = rows.map((p) => shape(p, from));
  if (from) items.sort((a, b) => a.distance - b.distance);
  return items.slice(0, Math.min(40, limit));
}

export function getPlace(id) {
  const p = db.prepare('SELECT * FROM places WHERE id = ?').get(Number(id) || 0);
  return p ? shape(p) : null;
}
export function rawPlace(id) { return db.prepare('SELECT * FROM places WHERE id = ?').get(Number(id) || 0) || null; }

export function placesByIds(ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  return new Map(db.prepare(`SELECT * FROM places WHERE id IN (${list.map(() => '?').join(',')})`).all(...list).map((p) => [p.id, brief(p)]));
}

export function placeStats() {
  return { places: db.prepare('SELECT COUNT(*) c FROM places').get().c, tiles: db.prepare('SELECT COUNT(*) c FROM place_tiles').get().c };
}

/** Marks a box as fully imported (used by the bulk importer). */
export const markImported = (key, n) => markTile.run(key, n);
export { tileKey, tileBox };

// ---- adding a place that the map data does not have ------------------------------------------------------------
const norm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const PLACES_PER_DAY = 5;
export const placeCategories = () => Object.entries(CATS).map(([key, [label, icon]]) => ({ key, label, icon }));

/**
 * A member adds a business that is missing. It is saved where the member is standing (lat/lon), so it shows in
 * nearby lists and search for everyone. The same name within 150 m is treated as the same place. Max 5 a day per member.
 * Returns { place, existing } or { error }.
 */
export function addPlace(userId, body = {}) {
  const name = clip(body.name, 80);
  const lat = Number(body.lat), lon = Number(body.lon);
  if (name.length < 2) return { error: 'Give the place a name (at least 2 letters).' };
  if (!validCoords(lat, lon)) return { error: 'We need your location to save where this place is.' };
  const category = CATS[body.category] ? body.category : 'place';
  const n = norm(name);
  const dLa = 150 / 111_000, dLo = 150 / (111_000 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const close = db.prepare('SELECT * FROM places WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? LIMIT 400').all(lat - dLa, lat + dLa, lon - dLo, lon + dLo);
  const same = close.find((p) => norm(p.name) === n && distanceM(lat, lon, p.lat, p.lon) <= 150);
  if (same) return { place: shape(same), existing: true };
  const today = db.prepare("SELECT COUNT(*) c FROM place_adds WHERE user_id = ? AND at > datetime('now', '-1 day')").get(userId).c;
  if (today >= PLACES_PER_DAY) return { error: `You can add ${PLACES_PER_DAY} new places a day. Try again tomorrow.` };
  const nextId = (db.prepare("SELECT COALESCE(MAX(osm_id), 0) m FROM places WHERE osm_type = 'user'").get().m || 0) + 1;
  const phone = clip(body.phone, 40);
  const info = db.prepare(`INSERT INTO places (osm_type, osm_id, name, category, lat, lon, address, city, phone)
    VALUES ('user', ?, ?, ?, ?, ?, ?, ?, ?)`).run(nextId, name, category, lat, lon, clip(body.address, 120), clip(body.city, 60), /^[+\d][\d\s()-]{5,}$/.test(phone) ? phone : '');
  db.prepare('INSERT INTO place_adds (user_id) VALUES (?)').run(userId);
  return { place: getPlace(info.lastInsertRowid), existing: false };
}
