// Idempotent bootstrap: ensures the default admin, system lobby, and a couple
// of starter rooms exist. Safe to call on every server start.
import { db } from './db.js';
import { config } from './config.js';
import { hashPassword } from './auth.js';

export function seed() {
  // Default platform administrator (Super Admin — the top role).
  let admin = db.prepare("SELECT * FROM users WHERE role IN ('admin','super_admin')").get();
  if (!admin) {
    const a = config.defaultAdmin;
    const info = db
      .prepare(
        `INSERT INTO users (username, email, password_hash, display_name, role, level, xp, coins, mik_credit, avatar)
         VALUES (?, ?, ?, ?, 'super_admin', 1000, 99999999, 0, 1000000, ?)`
      )
      .run(
        a.username,
        a.email,
        hashPassword(a.password),
        'Platform Admin',
        JSON.stringify({ type: 'initials', value: 'AD', bg: '#ef4444' })
      );
    admin = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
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
  const addFriend = db.prepare(
    "INSERT OR IGNORE INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'accepted')"
  );
  for (const u of real) addFriend.run(help.id, u.id);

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
    { name: 'Nepal', slug: 'nepal', icon: '🇳🇵', desc: 'Welcome to Nepal — Namaste sabailai!', system: 1, capacity: 100, category: 'country' },
    { name: 'India', slug: 'india', icon: '🇮🇳', desc: 'Welcome to India — Chat, play & make friends!', system: 1, capacity: 100, category: 'country' },
    { name: 'Indonesia', slug: 'indonesia', icon: '🇮🇩', desc: 'Welcome to Indonesia — Halo semuanya!', system: 1, capacity: 100, category: 'country' },
    { name: 'Maldives', slug: 'maldives', icon: '🇲🇻', desc: 'Welcome to Maldives — Island community room!', system: 1, capacity: 100, category: 'country' },
    { name: 'Bangladesh', slug: 'bangladesh', icon: '🇧🇩', desc: 'Welcome to Bangladesh — Hang out & play!', system: 1, capacity: 80, category: 'country' },
    { name: 'Off Topic', slug: 'off-topic', icon: '🎲', desc: 'Anything goes.', system: 0, capacity: 50, category: 'general' },
    { name: 'Marketplace Chat', slug: 'market-chat', icon: '🛒', desc: 'Talk shop with merchants.', system: 0, capacity: 50, category: 'general' },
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
