// Events platform: one ticket each, capacity, money held until the event is over, one-time door check.
//   node test/events.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig33-events-')), 'test.db');
const { db } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
seed();
const { addCredit, getCredit } = await import('../src/leveling.js');
const { verifyLedger } = await import('../src/ledger.js');
const E = await import('../src/events.js');
const mk = (n) => {
  const id = Number(db.prepare("INSERT INTO users (username,email,password_hash) VALUES (?,?,'x')").run(n, `${n}@t.l`).lastInsertRowid);
  addCredit(id, 1000, 'seed: test');
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
};
const org = mk('organizer1'), ana = mk('anabuyer'), ben = mk('benbuyer'), cat = mk('catbuyer'), door = mk('doorstaff'), other = mk('otherorg');
let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('  ok', name); };
const soon = (h) => new Date(Date.now() + h * 3600000).toISOString();
const make = (who, extra = {}) => E.createEvent(who, { title: 'Momo Fest', venue: 'Birtamode Hall', startsAt: soon(48), endsAt: soon(52), price: 100, capacity: 2, ...extra });

const ev = make(org);
await t('an event gets its own public chatroom run by the organizer', () => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(ev.room_id);
  assert.equal(room.is_private, 0);
  assert.equal(db.prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?').get(room.id, org.id).role, 'admin');
});
await t('bad input is refused', () => {
  for (const bad of [{ title: 'a' }, { startsAt: soon(-1) }, { endsAt: soon(1) }, { price: -5 }, { price: 1.5 }, { capacity: 0 }, { coverUrl: 'https://evil.example/x.png' }]) {
    assert.throws(() => make(org, bad), E.EventError);
  }
});
await t('one ticket per person, paid from the wallet', () => {
  E.buyTicket(ana, ev.id);
  assert.equal(getCredit(ana.id), 900);
  assert.throws(() => E.buyTicket(ana, ev.id), /already have a ticket/);
  assert.equal(getCredit(ana.id), 900);
  assert.equal(getCredit(org.id), 1000, 'organizer is not paid yet');
  assert.throws(() => E.buyTicket(org, ev.id), /organizer/);
});
await t('seats run out', () => {
  E.buyTicket(ben, ev.id);
  assert.throws(() => E.buyTicket(cat, ev.id), /Sold out/);
});
await t('a returned ticket is refunded and can be bought again', async () => {
  assert.equal(E.cancelMyTicket(ben, ev.id), 100);
  assert.equal(getCredit(ben.id), 1000);
  E.buyTicket(cat, ev.id);
  assert.throws(() => E.buyTicket(ben, ev.id), /Sold out/);
});
const anaTicket = (await E.myTickets(ana.id))[0];
await t('the ticket carries a QR image and code', () => {
  assert.ok(anaTicket.qr.startsWith('data:image/png;base64,'));
  assert.match(anaTicket.code, /^[2-9A-HJ-NP-Z]{10}$/);
});
await t('only the organizer or door staff can check tickets', () => {
  assert.throws(() => E.checkIn(door, ev.id, anaTicket.code), /Only the organizer/);
  assert.throws(() => E.addStaff(ana, ev.id, 'doorstaff'), /Only the organizer/);
  E.addStaff(org, ev.id, '@DoorStaff');
});
await t('a ticket works once, scanned or typed', () => {
  const first = E.checkIn(door, ev.id, `mig33-ticket:${anaTicket.code}`);
  assert.equal(first.result, 'admitted');
  const again = E.checkIn(org, ev.id, ` ${anaTicket.code.toLowerCase()} `);
  assert.equal(again.result, 'already_used');
  assert.equal(again.attendee.checkedInBy, 'doorstaff');
  assert.equal(E.checkIn(org, ev.id, 'NOPE').result, 'invalid');
  const second = make(other, { title: 'Other event' });
  assert.equal(E.checkIn(other, second.id, anaTicket.code).result, 'wrong_event');
  assert.throws(() => E.cancelMyTicket(ana, ev.id), /already used/);
});
await t('door staff see counts only; the organizer sees everyone', () => {
  const staffView = E.dashboard(door, ev.id);
  assert.equal(staffView.full, false);
  assert.equal(staffView.attendees.length, 0);
  assert.equal(staffView.stats.revenue, undefined);
  const full = E.dashboard(org, ev.id);
  assert.deepEqual([full.stats.sold, full.stats.checkedIn, full.stats.returned, full.stats.revenue], [2, 1, 1, 200]);
  assert.equal(full.attendees.length, 3);
  assert.throws(() => E.dashboard(ana, ev.id), /Only the organizer/);
  assert.throws(() => E.attendeesCsv(door, ev.id), /Only the organizer/);
  assert.match(E.attendeesCsv(org, ev.id), /anabuyer@t\.l/);
});
await t('only attendees can rate, once the event has started', () => {
  assert.throws(() => E.rateEvent(ana, ev.id, 5), /once it starts/);
  db.prepare('UPDATE events SET starts_at = ? WHERE id = ?').run(soon(-1), ev.id);
  E.rateEvent(ana, ev.id, 5);
  assert.throws(() => E.rateEvent(cat, ev.id, 5), /attended/);
});
await t('the organizer is paid once, a day after the event', () => {
  E.eventJobs(Date.parse(ev.ends_at) + 3600000);
  assert.equal(getCredit(org.id), 1000);
  E.eventJobs(Date.parse(ev.ends_at) + 25 * 3600000);
  E.eventJobs(Date.parse(ev.ends_at) + 26 * 3600000);
  assert.equal(getCredit(org.id), 1200);
  assert.throws(() => E.cancelEvent(org, ev.id), /finished/);
});
await t('cancelling refunds everyone and closes the room', () => {
  const next = make(org, { title: 'Rained off', capacity: 5 });
  E.buyTicket(ben, next.id);
  assert.throws(() => E.cancelEvent(ben, next.id), /Only the organizer/);
  E.cancelEvent(org, next.id);
  assert.equal(getCredit(ben.id), 1000);
  assert.equal(db.prepare('SELECT is_private p FROM rooms WHERE id = ?').get(next.room_id).p, 1);
  assert.throws(() => E.buyTicket(cat, next.id), /cancelled/);
});
await t('the ledger still adds up', () => { assert.ok(verifyLedger().ok); });
console.log(`${pass} events tests passed`);
process.exit(0);
