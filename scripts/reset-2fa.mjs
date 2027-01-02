// For a Super Admin who lost both their phone and recovery codes. Run on the server:
//   node scripts/reset-2fa.mjs <username>
const { db } = await import('../src/db.js');
const u = db.prepare('SELECT id, username FROM users WHERE username = ? COLLATE NOCASE').get(process.argv[2] || '');
if (!u) { console.error('User not found'); process.exit(1); }
db.exec('DELETE FROM admin_totp WHERE user_id = ' + Number(u.id));
console.log(`Two-step sign-in reset for @${u.username}. They set it up again at the next panel sign-in.`);
