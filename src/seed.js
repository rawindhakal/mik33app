// Idempotent bootstrap: ensures the default admin, system lobby, and a couple
// of starter rooms exist. Safe to call on every server start.
import { followEachOther } from './social.js';
import { db } from './db.js';
import { addCredit } from './leveling.js';
import { config } from './config.js';
import { hashPassword } from './auth.js';
import { COUNTRY_ROOMS, COUNTRY_ROOM_CAPACITY, roomSlug } from './country-gifts.js';

export function seed() {
  // Default platform administrator (Super Admin — the top role).
  let admin = db.prepare("SELECT * FROM users WHERE role IN ('admin','super_admin')").get();
  if (!admin) {
    const a = config.defaultAdmin;
    const info = db
      .prepare(
        `INSERT INTO users (username, email, password_hash, display_name, role, level, xp, coins, mik_credit, avatar)
         VALUES (?, ?, ?, ?, 'super_admin', 1000, 99999999, 0, 0, ?)`
      )
      .run(
        a.username,
        a.email,
        hashPassword(a.password),
        'Platform Admin',
        JSON.stringify({ type: 'initials', value: 'AD', bg: '#ef4444' })
      );
    admin = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    addCredit(admin.id, 1000000, 'seed: admin opening balance');
    console.log(`[seed] created admin user "${a.username}" (set ADMIN_PASS env to change the default)`);
  }

  // One-time upgrade: promote the original platform admin to super_admin.
  db.prepare("UPDATE users SET role = 'super_admin' WHERE username = ? AND role = 'admin'")
    .run(config.defaultAdmin.username);

  // Platform game BOT (posts game / command messages into rooms).
  let bot = db.prepare("SELECT * FROM users WHERE username IN ('mikbot','lowcard')").get();
  if (!bot) {
    db.prepare(
      `INSERT INTO users (username, email, password_hash, display_name, role, level, is_bot, avatar)
       VALUES ('mikbot', 'bot@mig33.local', '!', 'BOT', 'user', 1, 1, ?)`
    ).run(JSON.stringify({ type: 'emoji', value: '🤖', bg: '#111827' }));
    console.log('[seed] created BOT');
  }
  db.prepare("UPDATE users SET display_name = 'BOT' WHERE username IN ('mikbot','lowcard')").run();

  // Help bot — "Mik Guide" — auto-added to everyone's friend list.
  let help = db.prepare("SELECT * FROM users WHERE username = 'mikguide'").get();
  if (!help) {
    const info = db.prepare(
      `INSERT INTO users (username, email, password_hash, display_name, role, level, is_bot, avatar)
       VALUES ('mikguide', 'guide@mig33.local', '!', 'Mik Guide', 'user', 1, 1, ?)`
    ).run(JSON.stringify({ type: 'emoji', value: '🧭', bg: '#0ea5e9' }));
    help = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    console.log('[seed] created Help Bot (Mik Guide)');
  }
  // Backfill: make Mik Guide a friend of every real user.
  const real = db.prepare('SELECT id FROM users WHERE is_bot = 0').all();
  const blocked = db.prepare(
    'SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)'
  );
  for (const u of real) if (!blocked.get(help.id, u.id, u.id, help.id)) followEachOther(help.id, u.id);

  // Rename legacy Royale Battle room to Game Arena (keep slug 'royale-battle' for continuity)
  db.prepare(
    "UPDATE rooms SET name = 'Game Arena', description = 'Official 24/7 Game Arena — Red vs Blue & Hand Category rounds!' WHERE slug = 'royale-battle'"
  ).run();

  // System lobby + official country & game rooms.
  const starters = [
    { name: 'Lobby', slug: 'lobby', icon: '🏠', desc: 'The main hall — say hello!', system: 1, capacity: 100, category: 'general' },
    { name: 'Game Arena', slug: 'royale-battle', icon: '⚔️', desc: 'Official 24/7 Game Arena — continuous non-stop rounds!', system: 1, capacity: 200, category: 'games' },
    { name: 'Baccarat', slug: 'baccarat', icon: '🎴', desc: 'Official Speed Baccarat — instant solo deals, play at your own pace!', system: 1, capacity: 200, category: 'games' },
    { name: 'Big Game', slug: 'big-game', icon: '🃏', desc: 'Always-on high-stakes LowCard (min bid 20,000 coins)!', system: 1, capacity: 80, category: 'games' },
    { name: 'LowCard Arena', slug: 'lowcard-arena', icon: '🃏', desc: 'Fast-paced LowCard rounds — type /lowcard to play!', system: 1, capacity: 150, category: 'games' },
    ...Array.from({ length: 5 }, (_, i) => ({
      name: `Lowcard ${i + 1}`,
      slug: `lowcard-${i + 1}`,
      icon: '🃏',
      desc: `Official LowCard room #${i + 1} (80 capacity) — type /lowcard to play!`,
      system: 1,
      capacity: 80,
      category: 'games',
    })),
    ...Array.from({ length: 10 }, (_, i) => ({
      name: `Cricket ${i + 1}`,
      slug: `cricket-${i + 1}`,
      icon: '🏏',
      desc: `Official Cricket Game room #${i + 1} — type /cricket to bat!`,
      system: 1,
      capacity: 80,
      category: 'games',
    })),
    { name: 'Teen Patti Lounge', slug: 'teenpatti-lounge', icon: '👑', desc: '3-Card Teen Patti showdown with live pots!', system: 1, capacity: 120, category: 'games' },
    { name: 'Off Topic', slug: 'off-topic', icon: '🎲', desc: 'Anything goes.', system: 1, capacity: 50, category: 'general' },
    { name: 'Marketplace Chat', slug: 'market-chat', icon: '🛒', desc: 'Talk shop with merchants.', system: 1, capacity: 50, category: 'general' },
  ];
  for (const r of starters) {
    const exists = db.prepare('SELECT id FROM rooms WHERE slug = ?').get(r.slug);
    if (!exists) {
      db.prepare(
        `INSERT INTO rooms (name, slug, description, icon, owner_id, is_system, capacity, category)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(r.name, r.slug, r.desc, r.icon, admin.id, r.system, r.capacity || 25, r.category || 'general');
    }
  }

  // Official rooms only: every official room is run by mig33, and country / city / user-made rooms are gone.
  db.prepare("UPDATE rooms SET is_system = 1 WHERE slug IN ('off-topic', 'market-chat')").run();
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'official_only_v1'").get()) {
    const doomed = db.prepare(
      `SELECT id FROM rooms WHERE slug NOT LIKE 'dm-%'
         AND (is_system = 0 OR slug LIKE 'city-%' OR category = 'country'
              OR slug IN ('nepal', 'india', 'indonesia', 'maldives', 'bangladesh', 'mozambique') OR slug LIKE 'nepal-%')`
    ).all();
    for (const r of doomed) db.prepare('DELETE FROM rooms WHERE id = ?').run(r.id);
    db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('official_only_v1', '1')").run();
    console.log(`[seed] official-rooms cleanup removed ${doomed.length} rooms`);
  }
  // One official room per country (added after the one-time cleanup above, which removed the old user-era ones).
  for (const c of COUNTRY_ROOMS) {
    if (db.prepare('SELECT 1 FROM rooms WHERE slug = ?').get(roomSlug(c.cc))) continue;
    db.prepare(
      `INSERT INTO rooms (name, slug, description, icon, owner_id, is_system, capacity, category, country_code)
       VALUES (?, ?, ?, ?, ?, 1, ?, 'country', ?)`
    ).run(`${c.name} Official`, roomSlug(c.cc), c.hello, c.flag, admin.id, COUNTRY_ROOM_CAPACITY, c.cc);
  }
  const mig = db.prepare("SELECT id FROM users WHERE username = 'mig33'").get() || admin;
  db.prepare('UPDATE rooms SET owner_id = ? WHERE is_system = 1').run(mig.id);
  db.prepare("INSERT OR IGNORE INTO room_members (room_id, user_id, role) SELECT id, ?, 'admin' FROM rooms WHERE is_system = 1").run(mig.id);
  db.prepare("UPDATE room_members SET role = 'admin' WHERE user_id = ? AND room_id IN (SELECT id FROM rooms WHERE is_system = 1)").run(mig.id);
  db.prepare("UPDATE room_members SET role = 'member' WHERE role = 'admin' AND user_id != ? AND room_id IN (SELECT id FROM rooms WHERE is_system = 1)").run(mig.id);

  // Make sure the admin is a member of every room.
  const rooms = db.prepare('SELECT id FROM rooms').all();
  for (const room of rooms) {
    db.prepare(
      "INSERT OR IGNORE INTO room_members (room_id, user_id, role) VALUES (?, ?, 'admin')"
    ).run(room.id, admin.id);
  }
}

// Allow running directly: `npm run seed`
if (import.meta.url === `file://${process.argv[1]}`) {
  seed();
  console.log('[seed] done');
}
