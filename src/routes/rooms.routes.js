import { coversCountry, attributesOf } from '../roles.js';
import { actOnError, modRateError, kickUser, silenceUser, unsilenceUser, joinBlock } from '../modtools.js';
import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { authRequired } from '../middleware.js';
import { unlocksFor, grantAchievement, capacityForLevel } from '../leveling.js';
import { io, roomCount, roomParticipants } from '../realtime.js';
import { roomBotCount, sampleRoomBotParticipants } from '../chatbots.js';
import { publicUser } from '../auth.js';
import { isAdmin, isStaff, can } from '../perms.js';
import { areFriends } from '../social.js';
import { beamLinked } from './beam.routes.js';

export const roomsRouter = Router();

function slugify(name) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'room'
  );
}

// Membership role for a user in a room (or null if not a member).
export function memberRole(roomId, userId) {
  const row = db
    .prepare('SELECT role FROM room_members WHERE room_id = ? AND user_id = ?')
    .get(roomId, userId);
  return row ? row.role : null;
}

// Can this user moderate this room? Room owner/admin/mod OR global staff.
export function canModerateRoom(room, user) {
  const isDm = !!room.slug?.startsWith('dm-');
  if (can(user, isDm ? 'dm.review' : 'chat.moderate')) return true;
  if (room.owner_id === user.id) return true;
  if (!isDm && coversCountry(user, room.country_code)) return true;
  const r = memberRole(room.id, user.id);
  return r === 'admin' || r === 'mod';
}

// List rooms the user can see (public ones + private ones they belong to; Admins & Super Admins see all non-DM rooms).
roomsRouter.get('/', authRequired, (req, res) => {
  const adminCanSeeAll = isAdmin(req.user);
  const rows = db
    .prepare(
      `SELECT r.*,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id) AS member_count,
              EXISTS(SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = ?) AS joined
       FROM rooms r
       WHERE (r.slug NOT LIKE 'dm-%' AND (? = 1 OR r.is_private = 0))
          OR EXISTS(SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = ?)
       ORDER BY r.is_system DESC, member_count DESC`
    )
    .all(req.user.id, adminCanSeeAll ? 1 : 0, req.user.id);
  // Decorate with live participant counts (real users + active room bots for public rooms),
  // and resolve exact peer username for any DM rooms.
  res.json({
    rooms: rows.map((r) => {
      const isDm = !!r.slug?.startsWith('dm-');
      const isPriv = !!(r.is_private || isDm);
      if (isDm) {
        const otherId = r.slug.split('-').map(Number).filter((n) => n && n !== req.user.id)[0];
        const peer = otherId ? db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(otherId) : null;
        return {
          ...r,
          name: peer?.username || r.name,
          peerId: peer?.id || null,
          peerRole: peer?.role || 'user',
          icon: '✉️',
          isDm: true,
          live: roomCount(r.id),
        };
      }
      return { ...r, live: roomCount(r.id) + (isPriv ? 0 : roomBotCount(r.id)) };
    }),
  });
});

roomsRouter.post('/', authRequired, (req, res) => {
  // For now every chatroom is an official room run by mivoo.
  if (getSetting('user_rooms_open', '0') !== '1') return res.status(403).json({ error: 'Chatrooms are managed by mivoo for now — no new rooms can be created.' });
  const unlocks = unlocksFor(req.user);
  if (!unlocks.canCreateRoom) {
    return res.status(403).json({ error: 'Level up to unlock room creation' });
  }
  const { name, description, icon, isPrivate } = req.body || {};
  if (!name || name.trim().length < 3) {
    return res.status(400).json({ error: 'Room name must be at least 3 characters' });
  }
  if (isPrivate && !unlocks.canCreatePrivateRoom) {
    return res.status(403).json({ error: 'Reach a higher level to create private rooms' });
  }

  let slug = slugify(name);
  if (db.prepare('SELECT 1 FROM rooms WHERE slug = ?').get(slug)) {
    slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const perks = attributesOf(req.user);
  const capacity = Math.min(1000, Math.round(capacityForLevel(req.user.level) * (perks.includes('vip_plus') ? 2 : perks.includes('vip') ? 1.5 : 1)));
  const info = db
    .prepare(
      `INSERT INTO rooms (name, slug, description, icon, owner_id, is_private, capacity)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(name.trim().slice(0, 40), slug, (description || '').slice(0, 200), icon || '💬', req.user.id, isPrivate ? 1 : 0, capacity);

  // Creator becomes the room admin.
  db.prepare(
    "INSERT INTO room_members (room_id, user_id, role) VALUES (?, ?, 'admin')"
  ).run(info.lastInsertRowid, req.user.id);

  grantAchievement(req.user.id, 'first_room');
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(info.lastInsertRowid);
  io?.emit('room:created', room);
  res.json({ room });
});

// Open (or create) a 1:1 direct-message room with another user.
roomsRouter.post('/dm', authRequired, (req, res) => {
  const other = Number(req.body.userId);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(other);
  if (!target || other === req.user.id) return res.status(400).json({ error: 'Invalid user' });

  // Enforce user blocks & "Messages from non-friends" privacy setting (global admins bypass).
  if (!can(req.user, 'dm.anyone')) {
    const blocked = db.prepare(
      'SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)'
    ).get(req.user.id, other, other, req.user.id);
    if (blocked) return res.status(403).json({ error: 'Cannot message this user (blocked)' });

    // Direct Messages are for friends only. An existing conversation can still be opened and read.
    if (!target.is_bot && !areFriends(req.user.id, other) && !beamLinked(req.user.id, other)) {
      const a0 = Math.min(req.user.id, other);
      const b0 = Math.max(req.user.id, other);
      const existingDm = db.prepare('SELECT id FROM rooms WHERE slug = ?').get(`dm-${a0}-${b0}`);
      if (!existingDm) return res.status(403).json({ error: `Follow @${target.username} — you can chat once you both follow each other.`, code: 'not_friends' });
    }
  }

  const a = Math.min(req.user.id, other);
  const b = Math.max(req.user.id, other);
  const slug = `dm-${a}-${b}`;
  let room = db.prepare('SELECT * FROM rooms WHERE slug = ?').get(slug);
  if (!room) {
    const info = db
      .prepare(
        `INSERT INTO rooms (name, slug, description, icon, owner_id, is_private, capacity)
         VALUES (?, ?, '', '✉️', ?, 1, 2)`
      )
      .run(`DM`, slug, req.user.id);
    db.prepare('INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)').run(info.lastInsertRowid, a);
    db.prepare('INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)').run(info.lastInsertRowid, b);
    room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(info.lastInsertRowid);
  }
  // Label the DM room strictly with the other participant's username & role.
  res.json({
    room: {
      ...room,
      name: target.username,
      peerRole: target.role || 'user',
      peerId: target.id,
      icon: '✉️',
      isDm: true,
    },
  });
});

// Fresh state of one room for the room menu (lock / silence / minimum level / favourite).
roomsRouter.get('/:id/info', authRequired, (req, res) => {
  const r = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!r) return res.status(404).json({ error: 'Room not found' });
  const owner = r.owner_id ? db.prepare('SELECT username FROM users WHERE id = ?').get(r.owner_id) : null;
  res.json({
    id: r.id, name: r.name, description: r.description || '', icon: r.icon, capacity: r.capacity,
    isLocked: !!r.is_locked, minLevel: r.min_level || 0, announcement: r.announcement || '',
    silencedUntil: r.silenced_until && r.silenced_until > new Date().toISOString() ? r.silenced_until : '',
    owner: owner?.username || '', createdAt: r.created_at,
    fav: !!db.prepare('SELECT 1 FROM starred_rooms WHERE user_id = ? AND room_id = ?').get(req.user.id, r.id),
    canModerate: canModerateRoom(r, req.user),
    isOwner: r.owner_id === req.user.id,
    mods: db.prepare("SELECT u.id, u.username FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ? AND m.role = 'mod' ORDER BY u.username COLLATE NOCASE").all(r.id),
    banned: canModerateRoom(r, req.user)
      ? db.prepare('SELECT u.id, u.username FROM room_bans b JOIN users u ON u.id = b.user_id WHERE b.room_id = ?').all(r.id)
      : [],
  });
});

roomsRouter.get('/favs', authRequired, (req, res) => {
  res.json({ ids: db.prepare('SELECT room_id FROM starred_rooms WHERE user_id = ?').all(req.user.id).map((r) => r.room_id) });
});

roomsRouter.post('/:id/fav', authRequired, (req, res) => {
  const room = db.prepare('SELECT id FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const on = req.body?.on !== false;
  if (on) db.prepare('INSERT OR IGNORE INTO starred_rooms (user_id, room_id) VALUES (?, ?)').run(req.user.id, room.id);
  else db.prepare('DELETE FROM starred_rooms WHERE user_id = ? AND room_id = ?').run(req.user.id, room.id);
  res.json({ ok: true, fav: on });
});

roomsRouter.post('/:id/join', authRequired, (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const blocked = joinBlock(room, req.user);
  if (blocked) return res.status(403).json({ error: blocked });
  db.prepare(
    'INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)'
  ).run(room.id, req.user.id);
  res.json({ ok: true });
});

roomsRouter.post('/:id/leave', authRequired, (req, res) => {
  db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(
    req.params.id,
    req.user.id
  );
  res.json({ ok: true });
});

// Members list with their room roles (private/DM rooms require membership or staff).
roomsRouter.get('/:id/members', authRequired, (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  if ((room.is_private || room.slug?.startsWith('dm-')) && !memberRole(room.id, req.user.id) && !can(req.user, room.slug?.startsWith('dm-') ? 'dm.review' : 'chat.enter_any')) {
    return res.status(403).json({ error: 'Not authorized' });
  }
  const members = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar, u.active_frame, u.level, u.role AS global_role,
              m.role AS room_role, m.is_muted, m.muted_until
       FROM room_members m JOIN users u ON u.id = m.user_id
       WHERE m.room_id = ? ORDER BY m.role DESC, u.level DESC`
    )
    .all(room.id);
  res.json({ members });
});

// Live participants currently in the room (ephemeral presence, private/DM guarded).
roomsRouter.get('/:id/participants', authRequired, (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  if ((room.is_private || room.slug?.startsWith('dm-')) && !memberRole(room.id, req.user.id) && !can(req.user, room.slug?.startsWith('dm-') ? 'dm.review' : 'chat.enter_any')) {
    return res.status(403).json({ error: 'Not authorized' });
  }
  const ids = roomParticipants(Number(req.params.id));
  const users = ids.length
    ? db
        .prepare(
          `SELECT u.id, u.username, u.display_name, u.avatar, u.active_frame, u.level, u.role, u.status,
                  rm.role AS room_role
           FROM users u
           LEFT JOIN room_members rm ON rm.room_id = ? AND rm.user_id = u.id
           WHERE u.id IN (${ids.map(() => '?').join(',')})`
        )
        .all(room.id, ...ids)
        .map((u) => ({ ...publicUser(u), roomRole: u.room_role || (room.owner_id === u.id ? 'admin' : 'member') }))
    : [];
  const isPriv = !!(room.is_private || room.slug?.startsWith('dm-'));
  const bots = isPriv ? [] : sampleRoomBotParticipants(room.id, 35);
  const botCnt = isPriv ? 0 : roomBotCount(room.id);
  res.json({ participants: [...users, ...bots], capacity: room.capacity, count: ids.length + botCnt });
});

// --- Room moderation -------------------------------------------------------

// Appoint or remove a room MODERATOR. The room admin is permanently the
// creator (owner) — there can only be one, and it can't be reassigned here.
// Allowed callers: the room owner (room admin) or a global admin.
roomsRouter.post('/:id/role', authRequired, (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const allowed = room.owner_id === req.user.id || isAdmin(req.user);
  if (!allowed) return res.status(403).json({ error: 'Only the room admin can appoint moderators' });

  const { userId, role } = req.body || {};
  // Only room moderators can be assigned/revoked. 'admin' is reserved for the creator.
  if (!['member', 'mod'].includes(role)) {
    return res.status(400).json({ error: "You can only set a room moderator. The room admin is the room's creator." });
  }
  if (Number(userId) === room.owner_id) {
    return res.status(400).json({ error: 'The room creator is the permanent room admin' });
  }
  const r = db
    .prepare('UPDATE room_members SET role = ? WHERE room_id = ? AND user_id = ?')
    .run(role, room.id, userId);
  if (!r.changes) return res.status(404).json({ error: 'User is not in this room' });
  io?.to(`room:${room.id}`).emit('room:member-updated', { roomId: room.id, userId, role });
  res.json({ ok: true });
});

function modTarget(req, res) {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) { res.status(404).json({ error: 'Room not found' }); return null; }
  if (!canModerateRoom(room, req.user)) { res.status(403).json({ error: 'You cannot moderate this room' }); return null; }
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.body?.userId));
  const err = actOnError(room, req.user, target) || modRateError(room, req.user);
  if (err) { res.status(403).json({ error: err }); return null; }
  return { room, target };
}

roomsRouter.post('/:id/mute', authRequired, (req, res) => {
  const x = modTarget(req, res); if (!x) return;
  const mins = Math.max(1, Math.min(1440, Number(req.body?.minutes) || 10));
  silenceUser(x.room, req.user, x.target, mins, String(req.body?.reason || ''));
  res.json({ ok: true, until: new Date(Date.now() + mins * 60000).toISOString() });
});

roomsRouter.post('/:id/unmute', authRequired, (req, res) => {
  const x = modTarget(req, res); if (!x) return;
  unsilenceUser(x.room, req.user, x.target);
  res.json({ ok: true });
});

roomsRouter.post('/:id/kick', authRequired, (req, res) => {
  const x = modTarget(req, res); if (!x) return;
  kickUser(x.room, req.user, x.target, String(req.body?.reason || ''));
  res.json({ ok: true, rejoinInMinutes: 30 });
});

roomsRouter.delete('/:id', authRequired, (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  if (room.is_system) return res.status(400).json({ error: 'System rooms cannot be deleted' });
  if (room.owner_id !== req.user.id && !isAdmin(req.user)) {
    return res.status(403).json({ error: 'Only the owner or an admin can delete this room' });
  }
  db.prepare('DELETE FROM rooms WHERE id = ?').run(room.id);
  io?.emit('room:deleted', { roomId: room.id });
  res.json({ ok: true });
});
