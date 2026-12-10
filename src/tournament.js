// Weekly room-vs-room tournament. Rooms collect points from games real players finish there.
import { db, getSetting, setSetting } from './db.js';
import { addCredit } from './leveling.js';
import { pushAlert } from './alerts.js';

const PLAY_POINTS = 1;
const WIN_POINTS = 2;             // on top of the play point
const DAILY_CAP = 60;             // per player per room, so no one can grind a room alone
export const PRIZES = [100000, 50000, 25000];
export const MIN_POINTS = 10;     // a player needs this many to share a room's prize

const day = (d = new Date()) => d.toISOString().slice(0, 10);

// Weeks run Monday to Sunday, UTC.
export function weekStart(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

export function addRoomPoints(roomId, userId, won) {
  if (!(Number(userId) > 0) || !roomId) return;
  const eligible = db.prepare(
    "SELECT 1 FROM users u, rooms r WHERE u.id = ? AND u.is_bot = 0 AND r.id = ? AND r.slug NOT LIKE 'dm-%' AND r.is_private = 0"
  ).get(userId, roomId);
  if (!eligible) return;
  db.prepare(
    `INSERT INTO room_points (day, room_id, user_id, points, wins, plays) VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT(day, room_id, user_id) DO UPDATE SET
       points = MIN(?, points + excluded.points), wins = wins + excluded.wins, plays = plays + 1`
  ).run(day(), roomId, userId, PLAY_POINTS + (won ? WIN_POINTS : 0), won ? 1 : 0, DAILY_CAP);
}

export function pointsToday(userId) {
  return db.prepare('SELECT COALESCE(SUM(points),0) c FROM room_points WHERE user_id = ? AND day = ?').get(userId, day()).c;
}

function standings(start, limit) {
  return db.prepare(
    `SELECT p.room_id AS roomId, r.name, r.icon, SUM(p.points) AS points, COUNT(DISTINCT p.user_id) AS players
     FROM room_points p JOIN rooms r ON r.id = p.room_id
     WHERE p.day >= ? AND p.day < ?
     GROUP BY p.room_id ORDER BY points DESC, players DESC, p.room_id LIMIT ?`
  ).all(day(start), day(addDays(start, 7)), limit);
}

function contributors(start, roomId, limit = -1) {
  return db.prepare(
    `SELECT u.id AS userId, u.username, SUM(p.points) AS points
     FROM room_points p JOIN users u ON u.id = p.user_id
     WHERE p.day >= ? AND p.day < ? AND p.room_id = ?
     GROUP BY u.id ORDER BY points DESC LIMIT ?`
  ).all(day(start), day(addDays(start, 7)), roomId, limit);
}

export function tournament(userId) {
  const start = weekStart();
  const rooms = standings(start, 20).map((r) => ({ ...r, top: contributors(start, r.roomId, 3) }));
  const mine = db.prepare(
    'SELECT room_id AS roomId, SUM(points) AS points FROM room_points WHERE user_id = ? AND day >= ? GROUP BY room_id ORDER BY points DESC'
  ).all(userId, day(start));
  return {
    weekStart: day(start),
    endsAt: addDays(start, 7).toISOString(),
    prizes: PRIZES,
    minPoints: MIN_POINTS,
    rooms,
    mine,
    lastWeek: standings(addDays(start, -7), 3),
  };
}

// Pay last week's top rooms once. The settings marker is written in the same transaction as the credits.
export function settleTournament() {
  const prev = addDays(weekStart(), -7);
  const key = day(prev);
  if (getSetting('tourney_paid_week', '') === key) return;
  const notices = [];
  db.transaction(() => {
    standings(prev, PRIZES.length).forEach((room, i) => {
      for (const c of contributors(prev, room.roomId)) {
        if (c.points < MIN_POINTS) continue;
        addCredit(c.userId, PRIZES[i], `tournament prize: ${room.name}`);
        notices.push([c.userId, { message: `🏆 ${room.name} finished #${i + 1} this week — you earned ${PRIZES[i].toLocaleString()} 💳`, roomId: room.roomId }]);
      }
    });
    setSetting('tourney_paid_week', key);
  })();
  for (const [uid, body] of notices) pushAlert(uid, 'tournament', body);
}
