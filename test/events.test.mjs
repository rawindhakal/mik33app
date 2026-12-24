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
// ── Ticket types, photos, map location ───────────────────────────────────────
const photo = `/uploads/photos/1-${'a'.repeat(32)}.jpg`;
const fest = make(other, { title: 'Rock Night', lat: 26.6455, lon: 87.9942, photos: [{ url: photo, caption: 'Seat map' }], tiers: [{ name: 'General', price: 50, capacity: 5 }, { name: 'VIP', price: 300, capacity: 1 }] });
const [general, vip] = E.eventView(fest, ana).tiers;
await t('each ticket type has its own price and seats', () => {
  const v = E.eventView(fest, ana);
  assert.equal(v.price, 50);
  assert.equal(v.capacity, 6);
  assert.deepEqual(v.photos, [{ url: photo, caption: 'Seat map' }]);
  assert.throws(() => E.buyTicket(ana, fest.id), /Choose a ticket type/);
  const before = getCredit(ana.id);
  E.buyTicket(ana, fest.id, vip.id);
  assert.equal(getCredit(ana.id), before - 300);
  assert.throws(() => E.buyTicket(ben, fest.id, vip.id), /VIP is sold out/);
  assert.throws(() => E.buyTicket(ana, fest.id, general.id), /already have a ticket/);
  E.buyTicket(ben, fest.id, general.id);
});
await t('the door and dashboard show the ticket type', async () => {
  const mine = (await E.myTickets(ana.id)).find((x) => x.eventId === fest.id);
  assert.equal(mine.tierName, 'VIP');
  assert.match(E.checkIn(other, fest.id, mine.code).message, /VIP/);
  const d = E.dashboard(other, fest.id);
  assert.deepEqual(d.tiers.map((r) => [r.name, r.sold, r.checkedIn, r.revenue]), [['General', 1, 0, 50], ['VIP', 1, 1, 300]]);
});
await t('a type with tickets taken can be renamed, not removed or shrunk', () => {
  assert.throws(() => E.updateEvent(other, fest.id, { tiers: [{ ...general }] }), /can't be removed/);
  assert.throws(() => E.updateEvent(other, fest.id, { tiers: [{ ...general }, { ...vip, capacity: 0 }] }), E.EventError);
  E.updateEvent(other, fest.id, { tiers: [{ ...general }, { ...vip, name: 'VVIP', capacity: 3 }, { name: 'Fan Pit', price: 120, capacity: 10 }] });
  assert.deepEqual(E.eventView(E.getEvent(fest.id), ana).tiers.map((r) => r.name), ['General', 'VVIP', 'Fan Pit']);
  assert.equal(E.eventView(E.getEvent(fest.id), ana).myTicket.tierName, 'VVIP');
  E.updateEvent(other, fest.id, { title: 'Rock Night 2', price: 1, capacity: 1 }); // an older app
  assert.equal(E.getEvent(fest.id).capacity, 18);
});
await t('nearby lists events by distance, and only close ones', () => {
  const at = (lat, lon, radius) => E.listEvents(ana, { scope: 'nearby', lat, lon, radius }).map((e) => [e.id, e.distanceKm]);
  assert.equal(at(26.65, 87.99)[0][0], fest.id);
  assert.ok(at(26.65, 87.99)[0][1] < 1);
  assert.equal(at(27.7172, 85.324, 50).length, 0);
  assert.equal(E.listEvents(ana, { scope: 'nearby' }).length, 0);
});
await t('bad types, photos and locations are refused', () => {
  for (const bad of [{ tiers: [] }, { tiers: [{ name: 'A', price: 1, capacity: 1 }] }, { tiers: [{ name: 'VIP', price: 1, capacity: 1 }, { name: 'vip', price: 2, capacity: 1 }] },
    { photos: [{ url: 'https://evil.example/x.png' }] }, { lat: 200, lon: 1 }, { lat: 26 }]) assert.throws(() => make(org, bad), E.EventError);
});

const B = await import('../src/buzz.js');
const fan = mk('fanfollower'), pro = mk('promoter'), seer = mk('adviewer');
db.prepare('INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)').run(fan.id, pro.id);
db.prepare('INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)').run(seer.id, fan.id);
const show = make(pro, { title: 'Promo Night', startsAt: soon(100), endsAt: soon(104) });
const alerts = (u) => db.prepare('SELECT COUNT(*) c FROM alerts WHERE user_id = ?').get(u.id).c;
await t('followers hear about a new event', () => { assert.equal(alerts(fan), 1); });
await t('interest is a toggle, and only followed people are named', () => {
  assert.equal(E.toggleInterest(fan, show.id).interestedCount, 1);
  assert.deepEqual(E.eventView(show, seer).interestedNames, ['fanfollower']);
  assert.deepEqual(E.eventView(show, ana).interestedNames, []);
  assert.equal(E.toggleInterest(fan, show.id).interested, false);
});
await t('a paid promotion is charged once, shown as sponsored, and counted', () => {
  assert.throws(() => E.promoteEvent(ana, show.id, 1), /Only the organizer/);
  assert.throws(() => E.promoteEvent(pro, show.id, 2), /1, 3 or 7/);
  assert.throws(() => E.promoteEvent(pro, show.id, 7), /Not enough/);
  assert.ok(!E.eventFeed(seer).sponsored.some((e) => e.id === show.id));
  E.promoteEvent(pro, show.id, 1);
  assert.equal(getCredit(pro.id), 500);
  const feed = E.eventFeed(seer);
  assert.deepEqual(feed.sponsored.map((e) => e.id), [show.id]);
  assert.ok(!feed.suggested.some((e) => e.id === show.id));
  E.eventFeed(seer); E.adTap(seer, show.id); E.eventFeed(pro);
  const promo = E.eventView(E.getEvent(show.id), pro).promo;
  assert.deepEqual([promo.reach, promo.taps], [1, 1]);
  assert.equal(E.eventView(show, seer).promo, null);
});
await t('a hidden event stays out of the feed', () => {
  E.hideEvent(seer, show.id);
  const feed = E.eventFeed(seer);
  assert.ok(![...feed.sponsored, ...feed.suggested].some((e) => e.id === show.id));
});
await t('posts can tag an event and are listed with it', () => {
  const r = B.createPost(fan, { eventId: show.id });
  assert.equal(r.item.event.title, 'Promo Night');
  assert.deepEqual(B.listBuzz({ viewer: ana, eventId: show.id }).map((p) => p.id), [r.item.id]);
  assert.equal(B.toGridItem(r.item).event.id, show.id);
  assert.ok(B.createPost(fan, { eventId: 999999, text: 'hi there' }).error);
});
await t('a promotion cut short by the event costs less, and longer never looks cheaper', () => {
  const short = make(pro, { title: 'Soon Night', startsAt: soon(30), endsAt: soon(40) });
  const plans = E.eventView(short, pro).promo.plans;
  assert.deepEqual(plans.map((p) => [p.plan, p.days, p.price]), [[1, 1, 500], [3, 2, 1000]]);
});
await t('cancelling refunds the unused promotion', () => {
  E.cancelEvent(pro, show.id);
  assert.ok(getCredit(pro.id) >= 999, String(getCredit(pro.id)));
  assert.equal(verifyLedger().ok, true);
});
await t('a shared event carries its name in chat messages and alerts', () => {
  const sent = E.nameEvents(`come [event:${ev.id}]`);
  assert.equal(sent, `come [event:${ev.id}|Momo Fest]`);
  assert.equal(E.nameEvents(`[event:${ev.id}|Fake name]`), `[event:${ev.id}|Momo Fest]`);
  assert.equal(E.plainEvents(sent), 'come 🎟️ Momo Fest');
  assert.equal(E.nameEvents('[event:999999]'), '[event:999999]');
});
await t('events, posts and comments give XP, once each', () => {
  const xp = (id) => db.prepare('SELECT xp FROM users WHERE id = ?').get(id).xp;
  const reasons = db.prepare("SELECT reason FROM xp_log WHERE reason LIKE 'event %'").all().map((r) => r.reason);
  assert.ok(reasons.some((r) => r.startsWith('event ticket #')));
  assert.ok(reasons.some((r) => r.startsWith('event published #')));
  const before = xp(fan.id);
  const post = B.createPost(fan, { text: 'xp for posting' }).item;
  assert.equal(xp(fan.id) - before, 5);
  B.addComment({ id: post.id, actor_id: fan.id }, fan, 'one');
  B.addComment({ id: post.id, actor_id: fan.id }, fan, 'two');
  assert.equal(xp(fan.id) - before, 7);
});

console.log(`${pass} events tests passed`);
process.exit(0);
