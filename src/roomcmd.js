// Chatroom management slash-commands (mig33-style), mapped to our room
// moderation model. Room admin = creator; appoints room moderators; global
// admins moderate any room.
import { db } from './db.js';
import { io, roomParticipants } from './realtime.js';
import { botSay, botWhisper } from './bot.js';
import { isAdmin, can } from './perms.js';
import { coversCountry } from './roles.js';
import { memberRole, canModerateRoom } from './routes/rooms.routes.js';
import { getCredit, levelProgress } from './leveling.js';
import { pushAlert } from './alerts.js';
import { reportUser, sanction } from './safety.js';
import { actOnError, modRateError, kickUser, banUser, silenceUser, unsilenceUser, fmtRemaining, logMod } from './modtools.js';

function findUser(token) {
  const clean = String(token || '').replace(/^@/, '');
  return db.prepare('SELECT * FROM users WHERE username = ? OR display_name = ?').get(clean, clean);
}
const isOwner = (room, user) => room.owner_id === user.id || isAdmin(user);

const HELP =
  `📜 *mivoo Room Commands*\n` +
  `*Info:* /users · /mods · /rules · /roominfo · /rank · /balance · /top · /rich · /whois @user · /seen @user · /time\n` +
  `*Mod:* /kick @user [reason] (30 min cooldown) · /ban @user [reason] · /unban @user · /silence @user [min] [reason] · /unsilence @user · /mute · /unmute · /lock · /unlock · /silence [min] (whole room) · /unsilence · /minlevel <n> · /announcement <msg|off>\n` +
  `*Admin:* /promote @user · /demote @user · /topic <text>\n` +
  `*Help others:* /report @user <reason> — tells the admins · /block @user · /staff\n` +
  `*Also for mods:* /warn @user <reason> · /slowmode <seconds> · /pin <text> · /ban @user 2h|7d [reason]\n` +
  `*Games:* /lowcard · /dice · /teenpatti · /gamearena · /cricket · !stop (or use the 🎮 button!)\n` +
  `*Gifts:* /gift @user <gift> · /g all <gift> · /gift list\n` +
  `*Fun:* /rashifal <rashi> · /ask <kura> · /joke · /fact · /suggest · /tod · /poll Q | a | b · /vote n · /quiz · /wordchain\n` +
  `*Emotes:* /me /hug /wave /slap /flames /roll /8ball /sing /findmymatch /getmyluck …`;

const ROLE_LABEL = { super_admin: 'Super Admin', platform_admin: 'Administrator', admin: 'Administrator', staff: 'Staff', moderator: 'Global Moderator', country_admin: 'Country Administrator', country_mod: 'Country Moderator', support: 'Customer Support', user: 'Member' };
const fmt = (n) => Number(n || 0).toLocaleString();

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

    case '/warn': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't moderate this room.`); return true; }
      const t = findUser(parts[1]);
      const reason = parts.slice(2).join(' ').trim();
      const err = actOnError(room, user, t) || (reason ? '' : 'Say what the warning is for: /warn @name reason');
      if (err) { botWhisper(roomId, user.id, `⚠️ ${err}`); return true; }
      logMod(room, user, t, 'warn', reason);
      pushAlert(t.id, 'system', { message: `⚠️ Warning from @${user.username} in ${room.name}: ${reason}` });
      botSay(roomId, `⚠️ @${t.username} was warned by @${user.username} — ${reason}.`);
      return true;
    }

    case '/slowmode': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't change this room.`); return true; }
      const seconds = Math.max(0, Math.min(600, Math.floor(Number(parts[1]) || 0)));
      db.prepare('UPDATE rooms SET slow_seconds = ? WHERE id = ?').run(seconds, roomId);
      botSay(roomId, seconds ? `🐢 Slow mode: one message every ${seconds}s.` : '🐇 Slow mode is off.');
      return true;
    }

    // Account-level actions: platform staff, and country administrators inside their own country.
    case '/suspend':
    case '/unsuspend':
    case '/restrict':
    case '/unrestrict':
    case '/globalban': {
      const t = findUser(parts[1]);
      const local = t && user.role === 'country_admin' && coversCountry(user, room.country_code) && coversCountry(user, t.geo_country_code);
      if (!can(user, 'users.ban') && !local) { botWhisper(roomId, user.id, `⚠️ You can't use ${cmd}.`); return true; }
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      if (t.is_bot) { botWhisper(roomId, user.id, `⚠️ Bots can't be actioned.`); return true; }
      const time = /^(\d+)([hd])$/i.exec(parts[2] || '');
      const hours = time ? Number(time[1]) * (time[2].toLowerCase() === 'd' ? 24 : 1) : 0;
      const reason = parts.slice(time ? 3 : 2).join(' ').trim();
      const kind = { '/suspend': 'suspend', '/unsuspend': 'unban', '/restrict': 'restrict', '/unrestrict': 'unrestrict', '/globalban': 'ban' }[cmd];
      const needs = kind === 'suspend' || kind === 'restrict' || kind === 'ban';
      if (needs && !reason) { botWhisper(roomId, user.id, `⚠️ Give a reason: ${cmd} @name ${kind === 'ban' ? '' : '2d '}reason`); return true; }
      if (kind === 'suspend' && !(hours >= 24 && hours <= (local && !can(user, 'users.ban') ? 7 : 30) * 24)) {
        botWhisper(roomId, user.id, `⚠️ Suspend for 1–${can(user, 'users.ban') ? 30 : 7} days, e.g. /suspend @name 3d reason`);
        return true;
      }
      const done = sanction(user, t.id, { kind, reason, hours });
      botWhisper(roomId, user.id, done.error ? `⚠️ ${done.error}` : `✅ ${cmd.slice(1)}: @${t.username}`);
      if (!done.error) logMod(room, user, t, kind, reason, hours ? `${hours}h` : '');
      return true;
    }

    // A country administrator appoints country moderators for their own country.
    case '/countrymod':
    case '/uncountrymod': {
      const t = findUser(parts[1]);
      const mine = String(user.role_country || '').toUpperCase();
      if (user.role !== 'country_admin' || !mine) { botWhisper(roomId, user.id, `⚠️ Only a Country Administrator can use ${cmd}.`); return true; }
      const appoint = cmd === '/countrymod';
      if (!t || t.is_bot || (appoint ? t.role !== 'user' || String(t.geo_country_code || '').toUpperCase() !== mine : !(t.role === 'country_mod' && coversCountry(t, mine)))) {
        botWhisper(roomId, user.id, `⚠️ ${appoint ? 'Pick a regular member from your country.' : 'That is not a moderator of your country.'}`);
        return true;
      }
      db.prepare('UPDATE users SET role = ?, role_country = ? WHERE id = ?').run(appoint ? 'country_mod' : 'user', appoint ? mine : '', t.id);
      io?.emit('roles:changed');
      io?.to(`user:${t.id}`).emit('role-changed', { role: appoint ? 'country_mod' : 'user' });
      logMod(room, user, t, appoint ? 'appoint-country-mod' : 'remove-country-mod', mine);
      botWhisper(roomId, user.id, `✅ @${t.username} ${appoint ? 'is now a Country Moderator' : 'is no longer a Country Moderator'}.`);
      return true;
    }

    case '/pin': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't pin in this room.`); return true; }
      const msg = parts.slice(1).join(' ').trim().slice(0, 240);
      db.prepare('UPDATE rooms SET announcement = ? WHERE id = ?').run(msg, roomId);
      botSay(roomId, msg ? `📌 *Pinned:* ${msg}` : '📌 Pin removed.');
      return true;
    }

    case '/block': {
      const t = findUser(parts[1]);
      if (!t || t.id === user.id || t.is_bot) { botWhisper(roomId, user.id, `⚠️ Can't block that.`); return true; }
      db.prepare('INSERT OR IGNORE INTO user_blocks (user_id, blocked_user_id) VALUES (?, ?)').run(user.id, t.id);
      botWhisper(roomId, user.id, `🚫 @${t.username} is blocked.`);
      return true;
    }

    case '/staff': {
      const staff = db.prepare(`SELECT username, role, is_founder FROM users WHERE is_bot = 0 AND is_banned = 0
        AND role IN ('super_admin','platform_admin','admin','moderator','country_admin','country_mod','support') ORDER BY is_founder DESC, username LIMIT 40`).all();
      botWhisper(roomId, user.id, `🛡 *mivoo staff:* ${staff.map((s) => `@${s.username} (${s.is_founder ? 'Founder' : ROLE_LABEL[s.role]})`).join(', ') || 'none listed'}`);
      return true;
    }

    case '/roominfo': {
      const owner = db.prepare('SELECT username FROM users WHERE id = ?').get(room.owner_id);
      botWhisper(roomId, user.id, `🏠 *${room.name}* — admin: @${owner?.username || '—'} · ${roomParticipants(roomId).length}/${room.capacity} here · ${room.is_private ? 'private' : 'public'}\n${room.description || 'No topic set.'}`);
      return true;
    }

    case '/balance':
    case '/b': {
      botWhisper(roomId, user.id, `💳 @${user.username} — Balance: *${getCredit(user.id).toLocaleString()} mivooCredit* · Level ${user.level}`);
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

    case '/silence':
    case '/unsilence': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't silence in this room.`); return true; }
      const first = parts[1] || '';
      const targetMode = first && !/^\d+$/.test(first); // /silence @user [min] [reason]
      if (targetMode) {
        const t = findUser(first);
        const err = actOnError(room, user, t);
        if (err) { botWhisper(roomId, user.id, `⚠️ ${err}`); return true; }
        if (cmd === '/unsilence') {
          unsilenceUser(room, user, t);
          botSay(roomId, `🔊 @${t.username} can chat again.`);
          return true;
        }
        const minutes = Math.max(1, Math.min(1440, Number(parts[2]) || 10));
        const reason = parts.slice(Number(parts[2]) ? 3 : 2).join(' ').trim();
        silenceUser(room, user, t, minutes, reason);
        botWhisper(roomId, user.id, `🔇 Silenced @${t.username} for ${minutes} min.`);
        botSay(roomId, `🔇 @${t.username} was silenced for ${minutes} min by @${user.username}.`);
        return true;
      }
      if (cmd === '/unsilence') {
        db.prepare("UPDATE rooms SET silenced_until = '' WHERE id = ?").run(roomId);
        logMod(room, user, null, 'room-unsilence');
        botSay(roomId, `🔔 Room unsilenced by @${user.username}.`);
        return true;
      }
      const minutes = Math.max(1, Math.min(240, Number(first) || 5));
      db.prepare('UPDATE rooms SET silenced_until = ? WHERE id = ?').run(new Date(Date.now() + minutes * 60000).toISOString(), roomId);
      logMod(room, user, null, 'room-silence', '', `${minutes} min`);
      botSay(roomId, `🔕 Room silenced for ${minutes} min by @${user.username}. Only moderators can chat — time remaining ${fmtRemaining(minutes * 60000)}.`);
      return true;
    }

    case '/ban':
    case '/unban': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't moderate this room.`); return true; }
      const t = findUser(parts[1]);
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      if (cmd === '/unban') {
        db.prepare('DELETE FROM room_bans WHERE room_id = ? AND user_id = ?').run(roomId, t.id);
        botSay(roomId, `✅ @${t.username} was unbanned by @${user.username}.`);
        return true;
      }
      { const err = actOnError(room, user, t) || modRateError(room, user); if (err) { botWhisper(roomId, user.id, `⚠️ ${err}`); return true; } }
      // "/ban @name 2h reason" or "7d" is temporary (1 hour to 30 days); without a time it is permanent.
      const time = /^(\d+)([hd])$/i.exec(parts[2] || '');
      const minutes = time ? Math.max(60, Math.min(30 * 1440, Number(time[1]) * (time[2].toLowerCase() === 'd' ? 1440 : 60))) : 0;
      const reason = parts.slice(time ? 3 : 2).join(' ').trim();
      banUser(room, user, t, reason, minutes);
      botSay(roomId, `🚫 @${t.username} was banned from this room${minutes ? ` for ${fmtRemaining(minutes * 60000)}` : ''} by @${user.username}${reason ? ` — ${reason}` : ''}.`);
      return true;
    }

    case '/minlevel': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't change this room.`); return true; }
      const lvl = Math.max(0, Math.min(100, Math.floor(Number(parts[1]) || 0)));
      db.prepare('UPDATE rooms SET min_level = ? WHERE id = ?').run(lvl, roomId);
      botSay(roomId, lvl ? `🎖️ Minimum level to join is now ${lvl}.` : `🎖️ Anyone can join now.`);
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
        '🎶 Twinkle twinkle mivoo star, chatting with friends near and far~',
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
      botWhisper(roomId, user.id, `🔎 @${t.username} — mivoo Level ${t.level} · ${t.role} · room role: ${rr}`);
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
      { const err = actOnError(room, user, t) || modRateError(room, user); if (err) { botWhisper(roomId, user.id, `⚠️ ${err}`); return true; } }
      const reason = parts.slice(2).join(' ').trim();
      kickUser(room, user, t, reason);
      botSay(roomId, `👢 @${t.username} was kicked by @${user.username}${reason ? ` — ${reason}` : ''}. They can rejoin in 30 min.`);
      return true;
    }

    case '/mute': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't moderate this room.`); return true; }
      const t = findUser(parts[1]);
      const err = actOnError(room, user, t);
      if (err) { botWhisper(roomId, user.id, `⚠️ ${err}`); return true; }
      const minutes = Math.max(1, Math.min(1440, Number(parts[2]) || 10));
      silenceUser(room, user, t, minutes, parts.slice(Number(parts[2]) ? 3 : 2).join(' ').trim());
      botWhisper(roomId, user.id, `🔇 Silenced @${t.username} for ${minutes} min.`);
      return true;
    }

    case '/unmute': {
      if (!canModerateRoom(room, user)) { botWhisper(roomId, user.id, `⚠️ You can't moderate this room.`); return true; }
      const t = findUser(parts[1]);
      const err = actOnError(room, user, t);
      if (err) { botWhisper(roomId, user.id, `⚠️ ${err}`); return true; }
      unsilenceUser(room, user, t);
      botWhisper(roomId, user.id, `🔊 Unsilenced @${t.username}.`);
      return true;
    }

    case '/promote':
    case '/demote': {
      if (!isOwner(room, user)) { botWhisper(roomId, user.id, `⚠️ Only the room admin can manage moderators.`); return true; }
      const t = findUser(parts[1]);
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      if (t.id === room.owner_id) { botWhisper(roomId, user.id, `⚠️ The creator is the permanent room admin.`); return true; }
      const role = cmd === '/promote' ? 'mod' : 'member';
      if (t.is_bot) { botWhisper(roomId, user.id, `⚠️ Bots can't be moderators.`); return true; }
      let r = db.prepare('UPDATE room_members SET role = ? WHERE room_id = ? AND user_id = ?').run(role, roomId, t.id);
      if (!r.changes) {
        if (role !== 'mod') { botWhisper(roomId, user.id, `⚠️ @${t.username} isn't a moderator here.`); return true; }
        // Appointing someone who isn't in the room right now: they become a member-moderator and are notified.
        if (db.prepare('SELECT 1 FROM room_bans WHERE room_id = ? AND user_id = ?').get(roomId, t.id)) { botWhisper(roomId, user.id, `⚠️ @${t.username} is banned from this room — unban them first.`); return true; }
        db.prepare("INSERT OR IGNORE INTO room_members (room_id, user_id, role) VALUES (?, ?, 'mod')").run(roomId, t.id);
        db.prepare("UPDATE room_members SET role = 'mod' WHERE room_id = ? AND user_id = ?").run(roomId, t.id);
        try { pushAlert(t.id, 'system', { message: `🛡 @${user.username} made you a moderator of ${room.name}.` }); } catch { /* alert is best effort */ }
      }
      io?.to(`room:${roomId}`).emit('room:member-updated', { roomId, userId: t.id, role });
      botSay(roomId, role === 'mod' ? `🛡 @${t.username} is now a room moderator.` : `↩ @${t.username} is no longer a moderator.`);
      return true;
    }

    case '/users':
    case '/who':
    case '/online': {
      const ids = roomParticipants(roomId);
      if (!ids.length) { botWhisper(roomId, user.id, `👥 Nobody is in this room right now.`); return true; }
      const rows = db.prepare(`SELECT username FROM users WHERE id IN (${ids.slice(0, 60).map(() => '?').join(',')}) ORDER BY username COLLATE NOCASE`).all(...ids.slice(0, 60));
      botWhisper(roomId, user.id, `👥 *${ids.length} here:* ${rows.map((r) => '@' + r.username).join(', ')}${ids.length > 60 ? ` …and ${ids.length - 60} more` : ''}`);
      return true;
    }

    case '/mods': {
      const owner = db.prepare('SELECT username FROM users WHERE id = ?').get(room.owner_id);
      const mods = db.prepare(`SELECT u.username FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ? AND m.role = 'mod' ORDER BY u.username COLLATE NOCASE`).all(roomId);
      botWhisper(roomId, user.id, `🛡 *Room team* — admin: @${owner?.username || '—'}${mods.length ? ` · mods: ${mods.map((m) => '@' + m.username).join(', ')}` : ' · no moderators yet'}`);
      return true;
    }

    case '/rules': {
      botWhisper(roomId, user.id,
        `📋 *Rules of ${room.name}*\n` +
        `1. Be respectful — no abuse, hate or harassment.\n` +
        `2. No spam, flooding or advertising.\n` +
        `3. No sharing private info, scams or links to other sites.\n` +
        `4. Play games fairly — no multi-accounts.\n` +
        `5. Follow the room admin and moderators. Use /report @user if someone breaks the rules.` +
        (room.description ? `\n📌 ${room.description}` : ''));
      return true;
    }

    case '/rank':
    case '/level':
    case '/stats':
    case '/profile': {
      const t = parts[1] ? findUser(parts[1]) : user;
      if (!t) { botWhisper(roomId, user.id, `⚠️ Can't find that user.`); return true; }
      const prog = levelProgress(t.xp || 0);
      const pos = db.prepare('SELECT COUNT(*) c FROM users WHERE is_bot = 0 AND (level > ? OR (level = ? AND xp > ?))').get(t.level, t.level, t.xp || 0).c + 1;
      botWhisper(roomId, user.id,
        `🏅 *@${t.username}* — Level ${t.level} (#${fmt(pos)} overall) · ${ROLE_LABEL[t.role] || 'Member'}\n` +
        `✨ XP ${fmt(t.xp)}${prog.percent < 100 ? ` · ${fmt(Math.max(0, prog.neededForNext - prog.intoLevel))} XP to next level` : ' · max level'}\n` +
        `${t.id === user.id ? `💳 ${fmt(t.mik_credit)} mivooCredit · ` : ''}🎁 ${fmt(t.gifts_received)} gifts received · 🔥 ${t.login_streak || 0}-day streak`);
      return true;
    }

    case '/top':
    case '/leaders': {
      const rows = db.prepare('SELECT username, level, xp FROM users WHERE is_bot = 0 AND is_banned = 0 ORDER BY level DESC, xp DESC LIMIT 5').all();
      botWhisper(roomId, user.id, `🏆 *Top levels*\n` + rows.map((r, i) => `${i + 1}. @${r.username} — Level ${r.level}`).join('\n'));
      return true;
    }

    case '/rich':
    case '/richest': {
      botWhisper(roomId, user.id, `🔒 mivooCredit balances are private — nobody can see anyone else's. Try /top for the highest levels.`);
      return true;
    }

    case '/seen': {
      const t = findUser(parts[1]);
      if (!t) { botWhisper(roomId, user.id, `⚠️ Usage: /seen @username`); return true; }
      const online = io?.sockets?.adapter?.rooms?.has(`user:${t.id}`);
      const last = t.last_seen || t.last_login || '';
      botWhisper(roomId, user.id, online ? `🟢 @${t.username} is online right now.` : last ? `🕐 @${t.username} was last seen ${last.replace('T', ' ').slice(0, 16)} (UTC).` : `🕐 @${t.username} hasn't been seen recently.`);
      return true;
    }

    case '/time': {
      const now = new Date();
      const npt = new Date(now.getTime() + (5 * 60 + 45) * 60000).toISOString().replace('T', ' ').slice(0, 16);
      botWhisper(roomId, user.id, `🕐 Nepal ${npt} · UTC ${now.toISOString().replace('T', ' ').slice(0, 16)}`);
      return true;
    }

    case '/report': {
      const t = findUser(parts[1]);
      const reason = parts.slice(2).join(' ').trim().slice(0, 200);
      if (!t || !reason) { botWhisper(roomId, user.id, `⚠️ Usage: /report @username <reason> — e.g. /report @alex spamming`); return true; }
      if (t.id === user.id) { botWhisper(roomId, user.id, `⚠️ You can't report yourself.`); return true; }
      reportUser(user.id, t.id, 'chat', `In ${room.name}: ${reason}`);
      // Tell the room admin/moderators and the site admins.
      const staff = new Set(db.prepare(`SELECT user_id FROM room_members WHERE room_id = ? AND role IN ('admin','mod')`).all(roomId).map((r) => r.user_id));
      if (room.owner_id) staff.add(room.owner_id);
      for (const a of db.prepare(`SELECT id FROM users WHERE role IN ('super_admin','platform_admin','admin','moderator') AND is_bot = 0 LIMIT 20`).all()) staff.add(a.id);
      staff.delete(user.id);
      for (const id of staff) {
        pushAlert(id, 'system', { fromId: user.id, fromName: user.username, roomId, roomName: room.name, targetName: t.username, message: `🚩 @${user.username} reported @${t.username} in ${room.name}: "${reason}"` });
      }
      botWhisper(roomId, user.id, `🚩 Thanks — your report about @${t.username} was sent to the room admins and moderators.`);
      return true;
    }

    default:
      return false;
  }
}
