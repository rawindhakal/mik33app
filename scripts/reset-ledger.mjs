#!/usr/bin/env node
// PRODUCTION LAUNCH ONLY. Archives the beta ledger, sets every migCredit balance to 0 and starts
// a new hash chain with a fresh 10,000,000,000 treasury.  Usage: node scripts/reset-ledger.mjs --confirm
import { resetForProduction, verifyLedger } from '../src/ledger.js';
if (!process.argv.includes('--confirm')) {
  console.error('Refusing to run: this zeroes every user balance. Re-run with --confirm.');
  process.exit(2);
}
console.log(resetForProduction());
console.log(verifyLedger());
