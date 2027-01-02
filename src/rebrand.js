// One-time rename of stored text from mig33 to mivoo, for databases made before the rebrand.
// Only text the platform itself wrote is touched; what people typed (posts, chats, comments,
// bios, clan names) is left as it is. Domain names and file names keep "mig33".

export function renameText(s) {
  return String(s)
    .replace(/(?<![\w./-])mig33(?![\w-]|app|\.(?:db|apk|png|com|local))/gi, 'mivoo')
    .replace(/\bmigCredit\b/g, 'mivooCredit')
    .replace(/\bmigWorld\b/g, 'mivooWorld')
    .replace(/\bmig Guide\b/g, 'mivoo Guide');
}

// table -> columns holding platform-written text
const COPY = {
  settings: ['value'],
  announcements: ['title', 'body', 'created_by'],
  contests: ['title', 'subtitle'],
  chat_bots: ['bio'],
  buzz_feed: ['headline'],
  alerts: ['body'],
  app_releases: ['notes'],
};

export function rebrandToMivoo(db) {
  if (db.prepare("SELECT 1 FROM settings WHERE key = 'rebrand_mivoo'").get()) return;
  const columns = (table) => db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name);

  db.transaction(() => {
    for (const [table, wanted] of Object.entries(COPY)) {
      const have = columns(table);
      for (const col of wanted.filter((c) => have.includes(c))) {
        const update = db.prepare(`UPDATE "${table}" SET "${col}" = ? WHERE rowid = ?`);
        const rows = db.prepare(`SELECT rowid AS id, "${col}" AS v FROM "${table}" WHERE "${col}" LIKE '%mig%'`).all();
        for (const row of rows) {
          const next = renameText(row.v);
          if (next !== row.v) update.run(next, row.id);
        }
      }
    }
    // The gift sent with "/gift @user mig33" is now "/gift @user mivoo"; past sends move with it.
    const newGift = columns('gift_catalog').length
      && !db.prepare("SELECT 1 FROM gift_catalog WHERE code = 'mivoo'").get();
    if (newGift) db.prepare("UPDATE gift_catalog SET code = 'mivoo', name = 'Mivoo' WHERE code = 'mig33'").run();
    if (columns('gifts').includes('name')) db.prepare("UPDATE gifts SET code = 'mivoo', name = 'Mivoo' WHERE code = 'mig33'").run();

    // The official account takes the new name, unless someone already holds it.
    const official = db.prepare("SELECT id FROM users WHERE username = 'mig33' COLLATE NOCASE").get();
    const taken = db.prepare("SELECT 1 FROM users WHERE username = 'mivoo' COLLATE NOCASE").get();
    if (official && !taken) {
      db.prepare("UPDATE users SET username = 'mivoo', display_name = 'mivoo' WHERE id = ?").run(official.id);
      db.prepare("UPDATE users SET bio = ? WHERE id = ?")
        .run('Official mivoo account — news, updates and community highlights.', official.id);
      // Copies of the name kept beside messages and notifications.
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
      for (const { name: table } of tables) {
        if (/ledger|fts/i.test(table)) continue;
        for (const col of columns(table).filter((c) => /^(username|(sender|actor|target|owner|from|to)_(username|name))$/.test(c))) {
          db.prepare(`UPDATE OR IGNORE "${table}" SET "${col}" = 'mivoo' WHERE "${col}" = 'mig33'`).run();
        }
      }
    }
    db.prepare("INSERT INTO settings (key, value) VALUES ('rebrand_mivoo', ?)").run(new Date().toISOString());
  })();
}
