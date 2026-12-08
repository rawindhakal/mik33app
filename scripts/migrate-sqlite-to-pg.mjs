#!/usr/bin/env node
/**
 * Migrate mig33 SQLite database (mik33.db) into PostgreSQL 16.
 *
 * Prerequisites:
 *   1. npm install pg
 *   2. psql "$DATABASE_URL" -f scripts/pg-schema.sql
 *   3. DATABASE_URL="postgres://user:pass@127.0.0.1:5432/mig33" node scripts/migrate-sqlite-to-pg.mjs
 */
import Database from 'better-sqlite3';

const DATABASE_URL = process.env.DATABASE_URL;
const DB_FILE = process.env.DB_FILE || 'mik33.db';

if (!DATABASE_URL) {
  console.error('Set DATABASE_URL (e.g. postgres://mig33:pass@127.0.0.1:5432/mig33)');
  process.exit(1);
}

let pg;
try {
  pg = await import('pg');
} catch {
  console.error('Install the "pg" driver first: npm install pg');
  process.exit(1);
}

const sqlite = new Database(DB_FILE, { readonly: true });
const client = new pg.default.Client({ connectionString: DATABASE_URL });
await client.connect();

const TABLES = [
  { name: 'users', jsonCols: new Set(['avatar']), hasId: true },
  { name: 'settings', jsonCols: new Set(), hasId: false },
  { name: 'rooms', jsonCols: new Set(), hasId: true },
  { name: 'room_members', jsonCols: new Set(), hasId: true },
  { name: 'messages', jsonCols: new Set(), hasId: true },
  { name: 'reactions', jsonCols: new Set(), hasId: true },
  { name: 'achievements', jsonCols: new Set(), hasId: true },
  { name: 'xp_log', jsonCols: new Set(), hasId: true },
  { name: 'friendships', jsonCols: new Set(), hasId: true },
  { name: 'alerts', jsonCols: new Set(['body']), hasId: true },
  { name: 'credit_log', jsonCols: new Set(), hasId: true },
  { name: 'gifts', jsonCols: new Set(), hasId: true },
  { name: 'dm_inbox', jsonCols: new Set(), hasId: true },
  { name: 'user_items', jsonCols: new Set(), hasId: true },
  { name: 'profile_views', jsonCols: new Set(), hasId: true },
  { name: 'lowcard_stats', jsonCols: new Set(), hasId: false },
  { name: 'dice_stats', jsonCols: new Set(), hasId: false },
  { name: 'game_stats', jsonCols: new Set(), hasId: false },
  { name: 'daily_claims', jsonCols: new Set(), hasId: true },
];

try {
  await client.query('BEGIN');

  for (const t of TABLES) {
    const exists = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(t.name);
    if (!exists) continue;
    const rows = sqlite.prepare(`SELECT * FROM ${t.name}`).all();
    if (!rows.length) {
      console.log(`  - ${t.name}: 0 rows`);
      continue;
    }

    const pgColsRes = await client.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
      [t.name]
    );
    const pgCols = new Set(pgColsRes.rows.map((r) => r.column_name));
    const cols = Object.keys(rows[0]).filter((c) => pgCols.has(c));
    const colList = cols.map((c) => `"${c}"`).join(', ');
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
    const sql = `INSERT INTO "${t.name}" (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

    for (const row of rows) {
      const vals = cols.map((c) => {
        let v = row[c];
        if (t.jsonCols.has(c)) {
          try { v = JSON.stringify(typeof v === 'string' ? JSON.parse(v || '{}') : (v || {})); }
          catch { v = '{}'; }
        }
        return v === '' && (c.endsWith('_at') || c === 'last_login' || c === 'muted_until') ? null : v;
      });
      await client.query(sql, vals);
    }

    if (t.hasId) {
      await client.query(
        `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM "${t.name}"), 1), true)`,
        [t.name]
      );
    }
    console.log(`  ✓ ${t.name}: migrated ${rows.length} rows`);
  }

  await client.query('COMMIT');
  console.log('\nMigration to PostgreSQL 16 completed cleanly.');
} catch (err) {
  await client.query('ROLLBACK');
  console.error('Migration failed and rolled back:', err);
  process.exit(1);
} finally {
  sqlite.close();
  await client.end();
}
