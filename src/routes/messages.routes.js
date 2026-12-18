import { botLabel } from '../botlabel.js';
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { memberRole, canModerateRoom } from './rooms.routes.js';
import { can } from '../perms.js';
import { io } from '../realtime.js';

export const messagesRouter = Router();

// Single-message DTO hydration (used for live broadcasts).
export function hydrateMessage(id) {
  const m = db
    .prepare(
      `SELECT msg.*, u.username, u.display_name, u.avatar, u.level, u.role AS author_role, u.is_bot
       FROM messages msg LEFT JOIN users u ON u.id = msg.user_id WHERE msg.id = ?`
    )
    .get(id);
  if (!m) return null;
  const reactions = db
    .prepare('SELECT emoji, COUNT(*) AS count, GROUP_CONCAT(user_id) AS users FROM reactions WHERE message_id = ? GROUP BY emoji')
    .all(id)
    .map((r) => ({ emoji: r.emoji, count: r.count, users: r.users.split(',').map(Number) }));
  let avatar = {};
  try { avatar = JSON.parse(m.avatar || '{}'); } catch {}
  return {
    id: m.id,
    roomId: m.room_id,
    userId: m.user_id,
    username: (m.username || 'deleted').toLowerCase(),
    displayName: m.is_bot ? botLabel(m.room_id) : (m.display_name || (m.username || 'Deleted user').toLowerCase()),
    avatar,
    level: m.level || 1,
    authorRole: m.author_role || 'user',
    roomRole: m.user_id ? memberRole(m.room_id, m.user_id) : null,
    isBot: !!m.is_bot,
    isAction: !!m.is_action,
    content: m.is_deleted ? '' : m.content,
    imageUrl: m.is_deleted ? '' : m.image_url || '',
    isDeleted: !!m.is_deleted,
    isEdited: !!m.is_edited,
    replyTo: m.reply_to_user ? { id: m.reply_to_id || null, username: m.reply_to_user, text: m.reply_to_text || '' } : null,
    createdAt: m.created_at,
    reactions,
  };
}

// Who reacted to a message (tap a reaction in the chat). Real messages come from the database; bot messages
// carry their reactors in memory, so the client passes those ids in `userIds`.
messagesRouter.get('/:messageId/reactors', authRequired, (req, res) => {
  const mid = Number(req.params.messageId);
  const cols = 'u.id, u.username, u.role, u.avatar, u.active_frame AS activeFrame';
  const shape = (u) => { let avatar = {}; try { avatar = JSON.parse(u.avatar || '{}'); } catch {} return { ...u, avatar }; };
  if (mid > 0) {
    const msg = db.prepare('SELECT room_id FROM messages WHERE id = ?').get(mid);
    if (!msg) return res.status(404).json({ error: 'Message not found' });
    const room = db.prepare('SELECT is_private, slug FROM rooms WHERE id = ?').get(msg.room_id);
    const isDm = !!room?.slug?.startsWith('dm-');
    if ((room?.is_private || isDm) && !memberRole(msg.room_id, req.user.id) && !can(req.user, isDm ? 'dm.review' : 'chat.enter_any')) {
      return res.status(403).json({ error: 'Not authorized' });
    }
    const rows = db.prepare(`SELECT r.emoji, ${cols} FROM reactions r JOIN users u ON u.id = r.user_id WHERE r.message_id = ? ORDER BY r.id`).all(mid);
    const by = new Map();
    for (const r of rows) { if (!by.has(r.emoji)) by.set(r.emoji, []); by.get(r.emoji).push(shape(r)); }
    return res.json({ reactions: [...by.entries()].map(([emoji, users]) => ({ emoji, users })) });
  }
  const ids = String(req.query.userIds || '').split(',').map(Number).filter((n) => n > 0).slice(0, 60);
  const users = ids.length ? db.prepare(`SELECT ${cols} FROM users u WHERE u.id IN (${ids.map(() => '?').join(',')})`).all(...ids).map(shape) : [];
  res.json({ reactions: [{ emoji: String(req.query.emoji || ''), users }] });
});

// Batch hydration (2 queries instead of 1 + 2N) + strict private/DM room authorization.
messagesRouter.get('/:roomId', authRequired, (req, res) => {
  const roomId = Number(req.params.roomId);
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const isDm = !!room.slug?.startsWith('dm-');
  if ((room.is_private || isDm) && !memberRole(roomId, req.user.id) && !can(req.user, isDm ? 'dm.review' : 'chat.enter_any')) {
    return res.status(403).json({ error: 'Not authorized to view this room' });
  }

  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const cleared = db.prepare('SELECT cleared_id FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, req.user.id)?.cleared_id || 0;
  const rows = db
    .prepare(
      `SELECT msg.*, u.username, u.display_name, u.avatar, u.level, u.role AS author_role, u.is_bot,
              rm.role AS room_role
       FROM messages msg
       LEFT JOIN users u ON u.id = msg.user_id
       LEFT JOIN room_members rm ON rm.room_id = msg.room_id AND rm.user_id = msg.user_id
       WHERE msg.room_id = ? AND msg.id < ? AND msg.id > ?
       ORDER BY msg.id DESC LIMIT 50`
    )
    .all(roomId, before, cleared)
    .reverse();

  if (!rows.length) return res.json({ messages: [] });

  const ids = rows.map((r) => r.id);
  const rxRows = db
    .prepare(
      `SELECT message_id, emoji, COUNT(*) AS count, GROUP_CONCAT(user_id) AS users
       FROM reactions WHERE message_id IN (${ids.map(() => '?').join(',')})
       GROUP BY message_id, emoji`
    )
    .all(...ids);
  const rxMap = new Map();
  for (const r of rxRows) {
    const arr = rxMap.get(r.message_id) || [];
    arr.push({ emoji: r.emoji, count: r.count, users: r.users.split(',').map(Number) });
    rxMap.set(r.message_id, arr);
  }

  const messages = rows.map((m) => {
    let avatar = {};
    try { avatar = JSON.parse(m.avatar || '{}'); } catch {}
    return {
      id: m.id,
      roomId: m.room_id,
      userId: m.user_id,
      username: m.username || 'deleted',
      displayName: m.is_bot ? botLabel(m.room_id) : (m.display_name || m.username || 'Deleted user'),
      avatar,
      level: m.level || 1,
      authorRole: m.author_role || 'user',
      roomRole: m.room_role || null,
      isBot: !!m.is_bot,
      isAction: !!m.is_action,
      content: m.is_deleted ? '' : m.content,
      imageUrl: m.is_deleted ? '' : m.image_url || '',
      isDeleted: !!m.is_deleted,
      isEdited: !!m.is_edited,
      replyTo: m.reply_to_user ? { id: m.reply_to_id || null, username: m.reply_to_user, text: m.reply_to_text || '' } : null,
      createdAt: m.created_at,
      reactions: rxMap.get(m.id) || [],
    };
  });
  res.json({ messages });
});

// Delete a message: author, room moderator, or global staff (supports both DB and ephemeral bot messages).
messagesRouter.delete('/:id', authRequired, (req, res) => {
  const numId = Number(req.params.id);
  if (numId < 0) {
    const rid = Number(req.query.roomId || req.body?.roomId || 0);
    const room = rid ? db.prepare('SELECT * FROM rooms WHERE id = ?').get(rid) : null;
    if (!room || !canModerateRoom(room, req.user)) {
      return res.status(403).json({ error: 'Not allowed' });
    }
    io?.to(`room:${room.id}`).emit('message:deleted', { id: numId, roomId: room.id });
    return res.json({ ok: true });
  }
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(numId);
  if (!msg) return res.status(404).json({ error: 'Message not found' });
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(msg.room_id);
  const allowed = msg.user_id === req.user.id || canModerateRoom(room, req.user);
  if (!allowed) return res.status(403).json({ error: 'Not allowed' });

  db.prepare('UPDATE messages SET is_deleted = 1 WHERE id = ?').run(msg.id);
  io?.to(`room:${msg.room_id}`).emit('message:deleted', { id: msg.id, roomId: msg.room_id });
  res.json({ ok: true });
});
