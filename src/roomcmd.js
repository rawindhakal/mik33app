// Chatroom management slash-commands (mig33-style), mapped to our room
// moderation model. Room admin = creator; appoints room moderators; global
// admins moderate any room.
import { db } from './db.js';
import { io, roomParticipants } from './realtime.js';
import { botSay, botWhisper } from './bot.js';
import { isAdmin } from './perms.js';
import { memberRole, canModerateRoom } from './routes/rooms.routes.js';
import { getCredit } from './leveling.js';

function findUser(token) {
  const clean = String(token || '').replace(/^@/, '');
  return db.prepare('SELECT * FROM users WHERE username = ? OR display_name = ?').get(clean, clean);
}
const isOwner = (room, user) => room.owner_id === user.id || isAdmin(user);

const HELP =
  `📜 *mig33 Room Commands*\n` +
  `*Mod:* /kick @user · /mute @user [min] · /unmute @user · /lock · /unlock · /announcement <msg|off>\n` +
  `*Admin:* /promote @user · /demote @user · /topic <text> · /whois @user · /roominfo · /balance\n` +
  `*Games (4):* /lowcard · /dice · /teenpatti · /royalebattle · !stop (or use the 🎮 button!)\n` +
  `*Gifts:* /gift @user <gift> · /g all <gift> · /gift list\n` +
  `*Emotes:* /me /hug /wave /slap /flames /roll /8ball /sing /findmymatch /getmyluck …`;

// Returns true if the text was a room command (handled).
export function handleRoomCommand({ roomId, user, text }) {
  const parts = text.trim().split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!room) return false;

  switch (cmd) {
    case '/help':
    case '/commands':
      botWhisper(roomId, user.id, HELP);
      return true;

    case '/roominfo': {
      const owner = db.prepare('SELECT username FROM users WHERE id = ?').get(room.owner_id);
      botWhisper(roomId, user.id, `🏠 *${room.name}* — admin: @${owner?.username || '—'} · ${roomParticipants(roomId).length}/${room.capacity} here · ${room.is_private ? 'private' : 'public'}\n${room.description || 'No topic set.'}`);
      return true;
    }

    case '/balance':
    case '/b': {
      botWhisper(roomId, user.id, `💳 @${user.username} — Balance: *${getCredit(user.id).toLocaleString()} migCredit* · Level ${user.level}`);
      return true;
    }

    case '/lock':
    case '/unlock': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't lock/unlock this room.`); return true; }
      const locked = cmd === '/lock' ? 1 : 0;
      db.prepare('UPDATE rooms SET is_locked = ? WHERE id = ?').run(locked, roomId);
      botSay(roomId, locked ? `🔒 Room locked by @${user.username}.` : `🔓 Room unlocked by @${user.username}.`);
      return true;
    }

    case '/announcement': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ Only room mods/admins can set announcements.`); return true; }
      const msg = parts.slice(1).join(' ').trim();
      if (!msg || msg.toLowerCase() === 'off') {
        db.prepare("UPDATE rooms SET announcement = '' WHERE id = ?").run(roomId);
        botSay(roomId, `📢 Announcement cleared.`);
      } else {
        db.prepare('UPDATE rooms SET announcement = ? WHERE id = ?').run(msg.slice(0, 240), roomId);
        botSay(roomId, `📢 *Announcement:* ${msg.slice(0, 240)}`);
      }
      return true;
    }

    case '/sing': {
      const lyrics = [
        '🎵 Never gonna give you up, never gonna let you down~',
        '🎶 Twinkle twinkle mig33 star, chatting with friends near and far~',
        '🎤 La la laaa~ hits the high note! ✨',
        '🎸 We will, we will ROCK YOU! 🥁',
      ];
      botSay(roomId, `🎤 *${user.username}* sings: ${lyrics[Math.floor(Math.random() * lyrics.length)]}`);
      return true;
    }

    case '/whois': {
      const t = findUser(parts[1]);
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      const rr = memberRole(roomId, t.id) || (room.owner_id === t.id ? 'admin' : 'member');
      botWhisper(roomId, user.id, `🔎 @${t.username} — mig33 Level ${t.level} · ${t.role} · room role: ${rr}`);
      return true;
    }

    case '/topic': {
      if (!isOwner(room, user)) { botWhisper(roomId, user.id, `⚠️ Only the room admin can set the topic.`); return true; }
      const topic = parts.slice(1).join(' ').slice(0, 200);
      db.prepare('UPDATE rooms SET description = ? WHERE id = ?').run(topic, roomId);
      botSay(roomId, `📌 Topic set: ${topic || '(cleared)'}`);
      return true;
    }

    case '/kick': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't moderate this room.`); return true; }
      const t = findUser(parts[1]);
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      if (t.id === room.owner_id) { botWhisper(roomId, user.id, `⚠️ You can't kick the room admin.`); return true; }
      db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(roomId, t.id);
      io?.to(`user:${t.id}`).emit('room:kicked', { roomId });
      botSay(roomId, `👢 @${t.username} was kicked by @${user.username}.`);
      return true;
    }

    case '/mute': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't moderate this room.`); return true; }
      const t = findUser(parts[1]);
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      const minutes = Math.max(1, Math.min(1440, Number(parts[2]) || 10));
      const until = new Date(Date.now() + minutes * 60000).toISOString();
      db.prepare('UPDATE room_members SET is_muted = 1, muted_until = ? WHERE room_id = ? AND user_id = ?').run(until, roomId, t.id);
      io?.to(`user:${t.id}`).emit('room:muted', { roomId, until });
      botWhisper(roomId, t.id, `🔇 You were muted for ${minutes} min by @${user.username}.`);
      botWhisper(roomId, user.id, `🔇 Muted @${t.username} for ${minutes} min.`);
      return true;
    }

    case '/unmute': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't moderate this room.`); return true; }
      const t = findUser(parts[1]);
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      db.prepare('UPDATE room_members SET is_muted = 0, muted_until = NULL WHERE room_id = ? AND user_id = ?').run(roomId, t.id);
      botWhisper(roomId, t.id, `🔊 You were unmuted by @${user.username}.`);
      botWhisper(roomId, user.id, `🔊 Unmuted @${t.username}.`);
      return true;
    }

    case '/promote':
    case '/demote': {
      if (!isOwner(room, user)) { botWhisper(roomId, user.id, `⚠️ Only the room admin can manage moderators.`); return true; }
      const t = findUser(parts[1]);
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      if (t.id === room.owner_id) { botWhisper(roomId, user.id, `⚠️ The creator is the permanent room admin.`); return true; }
      const role = cmd === '/promote' ? 'mod' : 'member';
      const r = db.prepare('UPDATE room_members SET role = ? WHERE room_id = ? AND user_id = ?').run(role, roomId, t.id);
      if (!r.changes) { botWhisper(roomId, user.id, `⚠️ @${t.username} isn't in this room.`); return true; }
      io?.to(`room:${roomId}`).emit('room:member-updated', { roomId, userId: t.id, role });
      botSay(roomId, role === 'mod' ? `🛡 @${t.username} is now a room moderator.` : `↩ @${t.username} is no longer a moderator.`);
      return true;
    }

    default:
      return false;
  }
}
