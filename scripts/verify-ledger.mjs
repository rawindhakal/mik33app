#!/usr/bin/env node
// Scans the migCredit ledger and reports the exact record that is tampered / broken.
// Usage: node scripts/verify-ledger.mjs   (exit code 1 if the chain is not intact)
import { verifyLedger } from '../src/ledger.js';
const r = verifyLedger();
console.log(JSON.stringify(r, null, 2));
if (r.ok) console.log(`\n✅ Ledger intact: ${r.checked} records, supply ${r.supply.toLocaleString()}`);
else {
  if (r.brokenAt) console.error(`\n❌ BROKEN at ledger id=${r.brokenAt.id} (seq ${r.brokenAt.seq}): ${r.brokenAt.reason}`);
  if (r.drift.length) console.error(`❌ ${r.drift.length} user balance cache(s) differ from the ledger`);
}
process.exit(r.ok ? 0 : 1);
