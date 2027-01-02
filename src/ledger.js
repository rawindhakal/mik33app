// mivooCredit ledger — append-only, SHA-256 hash-chained, fixed supply.
//
// mivooCredit is an in-app currency with NO monetary value. The ledger is the single source of
// truth; users.mik_credit is only a fast cache of each user's balance and is updated in the very
// same transaction as the ledger row.
//
//   * Supply is fixed: TOTAL_SUPPLY is minted once (genesis) into the treasury and never again.
//   * Rewards move treasury → user, spending/losses move user → treasury, gifts/P2P move user → user.
//   * Every row stores prev_hash and current_hash = SHA-256 over
//       seq|sender|receiver|amount|type|ref|ts|prev_hash
//   * UPDATE and DELETE on the table are blocked by triggers.
import { createHash } from 'node:crypto';
import { db, getSetting } from './db.js';

export const TOTAL_SUPPLY = 100_000_000_000;
export const GENESIS_HASH = 'GENESIS_0000000000';
export const TREASURY = 0; // account id of the platform treasury
export const MINT = -1; // pseudo-account that only ever appears as the sender of the genesis row

export class LedgerError extends Error {
  constructor(message, code = 'LEDGER') {
    super(message);
    this.code = code;
  }
}

db.exec(`
CREATE TABLE IF NOT EXISTS ledger (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  seq          INTEGER NOT NULL UNIQUE,
  sender_id    INTEGER NOT NULL,
  receiver_id  INTEGER NOT NULL,
  amount       INTEGER NOT NULL CHECK (amount > 0),
  type         TEXT NOT NULL,
  ref          TEXT NOT NULL DEFAULT '',
  ts           TEXT NOT NULL,
  prev_hash    TEXT NOT NULL,
  current_hash TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_ledger_sender ON ledger(sender_id);
CREATE INDEX IF NOT EXISTS idx_ledger_receiver ON ledger(receiver_id);

-- Mutable bookkeeping only (chain tip + treasury cache). verifyLedger() cross-checks it.
CREATE TABLE IF NOT EXISTS ledger_state (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  seq      INTEGER NOT NULL,
  hash     TEXT NOT NULL,
  treasury INTEGER NOT NULL
);

-- Balances may only come from the ledger: a new user always starts at 0 (signup/admin/seed bonuses
-- are granted afterwards through addCredit -> treasury transfer).
-- Daily emission governor bookkeeping (budget + what free rewards already used today).
CREATE TABLE IF NOT EXISTS emission_day (
  day    TEXT PRIMARY KEY,
  budget INTEGER NOT NULL,
  used   INTEGER NOT NULL DEFAULT 0
);

CREATE TRIGGER IF NOT EXISTS users_zero_balance_on_insert AFTER INSERT ON users WHEN NEW.mik_credit <> 0
BEGIN UPDATE users SET mik_credit = 0 WHERE id = NEW.id; END;

CREATE TRIGGER IF NOT EXISTS ledger_no_update BEFORE UPDATE ON ledger
BEGIN SELECT RAISE(ABORT, 'ledger is append-only: UPDATE is not allowed'); END;
CREATE TRIGGER IF NOT EXISTS ledger_no_delete BEFORE DELETE ON ledger
BEGIN SELECT RAISE(ABORT, 'ledger is append-only: DELETE is not allowed'); END;
`);

export function computeHash({ seq, sender_id, receiver_id, amount, type, ref, ts, prev_hash }) {
  const s = [seq, sender_id, receiver_id, amount, type, ref, ts, prev_hash].join('|');
  return createHash('sha256').update(s).digest('hex');
}

const getState = () => db.prepare('SELECT seq, hash, treasury FROM ledger_state WHERE id = 1').get();

// Appends one row and moves the chain tip. Must be called inside a transaction.
function appendRow(sender_id, receiver_id, amount, type, ref) {
  const st = getState() || { seq: 0, hash: GENESIS_HASH, treasury: 0 };
  const row = {
    seq: st.seq + 1,
    sender_id,
    receiver_id,
    amount,
    type: String(type).slice(0, 40),
    ref: String(ref || '').slice(0, 200),
    ts: new Date().toISOString(),
    prev_hash: st.hash,
  };
  row.current_hash = computeHash(row);
  const info = db
    .prepare(
      `INSERT INTO ledger (seq, sender_id, receiver_id, amount, type, ref, ts, prev_hash, current_hash)
       VALUES (@seq, @sender_id, @receiver_id, @amount, @type, @ref, @ts, @prev_hash, @current_hash)`
    )
    .run(row);
  let treasury = st.treasury;
  if (receiver_id === TREASURY) treasury += amount;
  if (sender_id === TREASURY) treasury -= amount;
  db.prepare(
    `INSERT INTO ledger_state (id, seq, hash, treasury) VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET seq = excluded.seq, hash = excluded.hash, treasury = excluded.treasury`
  ).run(row.seq, row.current_hash, treasury);
  return { ...row, id: Number(info.lastInsertRowid) };
}

const userBalance = (id) => db.prepare('SELECT mik_credit AS b FROM users WHERE id = ?').get(id)?.b;

export function treasuryBalance() {
  return getState()?.treasury ?? 0;
}

// Atomic, validated credit transfer. Runs in its own IMMEDIATE transaction (or a savepoint when
// the caller is already inside one), so the balance check, the hash-chain append and the cache
// update can never interleave with another transfer.
export const transfer = db.transaction(({ from, to, amount, type = 'transfer', ref = '' }) => {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new LedgerError('Amount must be a positive whole number', 'BAD_AMOUNT');
  if (from === to) throw new LedgerError("You can't send to yourself", 'SELF_TRANSFER');
  if (from === MINT) throw new LedgerError('Minting is only allowed at genesis', 'NO_MINT');

  if (from === TREASURY) {
    if (treasuryBalance() < amount) throw new LedgerError('Treasury has not enough mivooCredit', 'TREASURY_EMPTY');
  } else {
    const bal = userBalance(from);
    if (bal === undefined) throw new LedgerError('Sender not found', 'NO_SENDER');
    if (bal < amount) throw new LedgerError('Not enough mivooCredit', 'INSUFFICIENT');
  }
  // A frozen wallet can receive but not spend while the team looks into it.
  if (from !== TREASURY && db.prepare('SELECT wallet_frozen FROM users WHERE id = ?').get(from)?.wallet_frozen) {
    throw new LedgerError('Your wallet is frozen. Contact support from Help.', 'FROZEN');
  }
  if (to !== TREASURY && userBalance(to) === undefined) throw new LedgerError('Recipient not found', 'NO_RECEIVER');

  const row = appendRow(from, to, amount, type, ref);
  if (from !== TREASURY) db.prepare('UPDATE users SET mik_credit = mik_credit - ? WHERE id = ?').run(amount, from);
  if (to !== TREASURY) db.prepare('UPDATE users SET mik_credit = mik_credit + ? WHERE id = ?').run(amount, to);
  return row;
}).immediate;

// ── Emission governor ──────────────────────────────────────────────────────────────────────────
// Free rewards (daily missions, streaks, spins, bonuses…) are paid out of the treasury, but never
// faster than treasury / EMISSION_DIVISOR per day. Because every day's budget is a fixed fraction of
// what is *left*, the treasury can never reach zero: with the default 1/2500 per day, at least
// ~23% of it is still there after 10 years even if nothing flowed back (game losses, store and gift
// spending all flow back into the treasury and raise the budget again).
const FREE_RE = /^(daily |milestone:|level \d+ bonus|birthday|photo challenge|tournament prize|season pass|friend streak|gift bonus|wordle|trivia|reaction race|word chain|room quiz)/i;
const PRIORITY_RE = /^(welcome signup|referral|seed:|admin)/i; // always paid, but counted in today's usage
const emissionDivisor = () => Math.max(1, Math.floor(Number(getSetting('emission_divisor', '2500'))) || 2500);
const utcDay = () => new Date().toISOString().slice(0, 10);

function todayEmission() {
  const day = utcDay();
  let row = db.prepare('SELECT * FROM emission_day WHERE day = ?').get(day);
  if (!row) {
    const budget = Math.floor(treasuryBalance() / emissionDivisor());
    db.prepare('INSERT INTO emission_day (day, budget, used) VALUES (?, ?, 0)').run(day, budget);
    row = { day, budget, used: 0 };
  }
  return row;
}
export function emissionStatus() {
  const r = todayEmission();
  return { day: r.day, budget: r.budget, used: r.used, left: Math.max(0, r.budget - r.used), divisor: emissionDivisor() };
}

// Legacy-shaped helper used by addCredit(): positive = reward from treasury, negative = spend to
// treasury. Amounts are clamped to what is available (same as the old MAX(0, …) behaviour).
// Returns the amount actually moved (signed), or 0.
export function applyDelta(userId, delta, reason = '') {
  const want = Math.trunc(Number(delta) || 0);
  if (!want) return 0;
  const ref = reason;
  if (want > 0) {
    let amt = Math.min(want, treasuryBalance());
    let type = 'reward'; // game payouts / refunds / sales: returns of credit that players put in
    if (PRIORITY_RE.test(reason)) type = 'grant';
    else if (FREE_RE.test(reason)) type = 'emission';
    if (type !== 'reward') {
      const e = todayEmission();
      if (type === 'emission') amt = Math.min(amt, Math.max(0, e.budget - e.used));
      if (amt > 0) db.prepare('UPDATE emission_day SET used = used + ? WHERE day = ?').run(amt, e.day);
    }
    if (amt <= 0) return 0;
    transfer({ from: TREASURY, to: userId, amount: amt, type, ref });
    return amt;
  }
  const amt = Math.min(-want, userBalance(userId) ?? 0);
  if (amt <= 0) return 0;
  transfer({ from: userId, to: TREASURY, amount: amt, type: 'spend', ref });
  return -amt;
}

// First start: mint the whole supply into the treasury, then record every existing balance as a
// 'beta_migration' transfer so the ledger matches the cache from day one. Idempotent.
export function initLedger() {
  db.transaction(() => {
    if (db.prepare('SELECT 1 FROM ledger LIMIT 1').get()) {
      // Supply raised before the production launch: record the extra mint openly (never edit history).
      const minted = db.prepare("SELECT COALESCE(SUM(amount),0) a FROM ledger WHERE sender_id = ? AND type IN ('genesis_mint','supply_expansion')").get(MINT).a;
      if (minted < TOTAL_SUPPLY) appendRow(MINT, TREASURY, TOTAL_SUPPLY - minted, 'supply_expansion', 'supply raised to 100B');
      return;
    }
    const holders = db.prepare('SELECT id, mik_credit FROM users WHERE mik_credit > 0 ORDER BY id').all();
    const held = holders.reduce((s, u) => s + u.mik_credit, 0);
    appendRow(MINT, TREASURY, TOTAL_SUPPLY, 'genesis_mint', 'fixed supply');
    if (held <= TOTAL_SUPPLY) {
      for (const u of holders) appendRow(TREASURY, u.id, u.mik_credit, 'beta_migration', 'opening balance');
    } else {
      // Beta balances created before the fixed supply existed add up to more than the supply.
      // They are recorded openly as legacy mint rows (the treasury keeps its full 10B) and are all
      // wiped by resetForProduction(). verifyLedger() expects TOTAL_SUPPLY + these legacy rows.
      for (const u of holders) appendRow(MINT, u.id, u.mik_credit, 'beta_legacy_mint', 'pre-ledger beta balance');
    }
  })();
}

// Integrity check. Scans in chronological order, recomputes each hash, checks the prev_hash link
// and reports the exact record that is broken. Also checks supply and the balance caches.
export function verifyLedger() {
  const result = { ok: true, checked: 0, brokenAt: null, supply: 0, drift: [] };
  const fail = (row, reason) => {
    result.ok = false;
    result.brokenAt = { id: row.id, seq: row.seq, reason };
  };
  const bal = new Map();
  let prev = null;
  let fixedMint = 0; // genesis + supply expansions, must equal TOTAL_SUPPLY
  let legacy = 0; // beta-only balances that pre-date the fixed supply (0 after the production reset)
  for (const row of db.prepare('SELECT * FROM ledger ORDER BY seq ASC').iterate()) {
    if (prev === null) {
      if (row.seq !== 1 || row.prev_hash !== GENESIS_HASH) return (fail(row, 'first record is not a valid genesis'), result);
    } else {
      if (row.seq !== prev.seq + 1) return (fail(row, `sequence gap after seq ${prev.seq}`), result);
      if (row.prev_hash !== prev.current_hash) return (fail(row, 'prev_hash does not match the previous record'), result);
    }
    if (computeHash(row) !== row.current_hash) return (fail(row, 'current_hash does not match the record contents'), result);
    if (row.sender_id === MINT) {
      const okMint = (row.seq === 1 && row.type === 'genesis_mint') || row.type === 'beta_legacy_mint' || row.type === 'supply_expansion';
      if (!okMint) return (fail(row, 'unauthorised mint'), result);
      if (row.type === 'beta_legacy_mint') legacy += row.amount;
      else fixedMint += row.amount;
    }
    if (row.sender_id !== MINT) bal.set(row.sender_id, (bal.get(row.sender_id) || 0) - row.amount);
    bal.set(row.receiver_id, (bal.get(row.receiver_id) || 0) + row.amount);
    if (row.sender_id !== MINT && bal.get(row.sender_id) < 0) return (fail(row, 'sender balance went negative'), result);
    prev = row;
    result.checked++;
  }
  for (const [id, b] of bal) result.supply += b;
  if (prev) {
    result.legacyMint = legacy;
    if (fixedMint !== TOTAL_SUPPLY) {
      result.ok = false;
      result.brokenAt = { id: prev.id, seq: prev.seq, reason: `fixed mint is ${fixedMint}, expected ${TOTAL_SUPPLY}` };
    }
    if (result.supply !== TOTAL_SUPPLY + legacy) {
      result.ok = false;
      result.brokenAt = { id: prev.id, seq: prev.seq, reason: `supply is ${result.supply}, expected ${TOTAL_SUPPLY + legacy}` };
    }
    const st = getState();
    if (!st || st.seq !== prev.seq || st.hash !== prev.current_hash || st.treasury !== (bal.get(TREASURY) || 0)) {
      result.ok = false;
      result.brokenAt ||= { id: prev.id, seq: prev.seq, reason: 'ledger_state does not match the chain tip' };
    }
  }
  for (const u of db.prepare('SELECT id, mik_credit FROM users').all()) {
    const l = bal.get(u.id) || 0;
    if (l !== u.mik_credit) result.drift.push({ userId: u.id, cache: u.mik_credit, ledger: l });
  }
  if (result.drift.length) result.ok = false;
  return result;
}

// PRODUCTION RESET (run once at the production launch, never in beta): archives the beta ledger,
// zeroes every balance and starts a brand-new chain with a fresh 10B treasury.
export function resetForProduction() {
  const tag = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  db.transaction(() => {
    db.exec('DROP TRIGGER IF EXISTS ledger_no_update; DROP TRIGGER IF EXISTS ledger_no_delete;');
    db.exec(`ALTER TABLE ledger RENAME TO ledger_archive_${tag}`);
    db.exec('DELETE FROM ledger_state');
    db.exec('UPDATE users SET mik_credit = 0');
  })();
  // Recreate table + triggers, then mint a new genesis (all balances are 0 so no backfill).
  db.exec(`
CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, seq INTEGER NOT NULL UNIQUE, sender_id INTEGER NOT NULL,
  receiver_id INTEGER NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), type TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '', ts TEXT NOT NULL, prev_hash TEXT NOT NULL, current_hash TEXT NOT NULL UNIQUE);
CREATE INDEX idx_ledger_sender_${tag} ON ledger(sender_id);
CREATE INDEX idx_ledger_receiver_${tag} ON ledger(receiver_id);
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only: UPDATE is not allowed'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only: DELETE is not allowed'); END;`);
  initLedger();
  return { archivedAs: `ledger_archive_${tag}` };
}

initLedger();
