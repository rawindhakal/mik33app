# ⚡ Mig33 — PWA Chat Platform

**Live:** https://mig33app.com

A full-stack, installable **Progressive Web App** chat platform with a gamified
leveling economy, multi-tier moderation, and a coin-based merchant marketplace.
Built with vanilla JS on the frontend and Node + Express + Socket.IO + SQLite on
the backend — no build step required.

The UI is **tab-based**: a Home tab (status + friends + alerts) and a Rooms tab
are pinned; joining a room or messaging a friend opens its own closable tab.
Rooms are **ephemeral** — no history is loaded, and leaving a room wipes your
messages from it.

## Quick start

```bash
npm install
npm start
# open http://localhost:3100
```

Sign up a fresh account (register with **username + email + password**, log in
with either username *or* email).

On first boot a platform admin user is seeded. **Set its password via the
`ADMIN_PASS` env var** before first run for production — the built-in fallback is
intended only for local development and should be changed immediately. Override
defaults with env vars: `PORT`, `JWT_SECRET`, `ADMIN_USER`, `ADMIN_EMAIL`,
`ADMIN_PASS`, `DB_FILE`.

## Features

### Home, status & friends
- Home tab shows your username, **status** (online / busy / away / DND) with an
  editable **status message**, your level/XP bar, and your **friend list** with
  each friend's live status.
- **Friends system**: search users, send/accept/decline requests, remove friends.
  Friend requests and accepts arrive as **mikAlert** notifications (live toast +
  a bell badge + a list on Home).
- **Direct messages**: "Message" a friend to open a private 1:1 chat in its own tab.

### Accounts & profiles
- Register with username + email; log in with username **or** email (JWT auth).
- Editable profile: display name, bio, and an **avatar system** — initials,
  emoji, or a custom image URL (image avatars unlock at level 5).
- Achievements/badges, daily-login streaks, and a personal coin wallet.

### Live video
- **Go live** from the feed (web and Android); live people show first in the
  story row. Up to **2 guests**, live chat, likes, animated gifts and sharing.
- **Peer to peer (WebRTC):** the server only introduces devices to each other.
  Nothing is recorded; only gift transactions are stored. Because the host
  uploads one copy per viewer, a live is capped at 20 viewers
  (`live_max_viewers`; also `live_enabled`, `live_min_level`).
- Some mobile networks block direct connections. Set `LIVE_TURN_URL`,
  `LIVE_TURN_USER` and `LIVE_TURN_PASS` to use a TURN server (`LIVE_STUN`
  overrides the STUN list). Without TURN, participants can see each other's IP.

### Ephemeral rooms with XP-based capacity
- Each room's **member capacity scales with its creator's level** (10 + level×5).
- Joining opens a new tab; you see **live participants** (not stale membership)
  and join/leave system notices.
- **Ephemeral by design:** no message history is loaded on join, and when you
  leave (close the tab) your messages are purged from the room.

Someone who sends nothing in a chatroom for 45 minutes (`ROOM_IDLE_MINUTES`)
is disconnected and offered **Rejoin**, which starts a fresh view. DMs are exempt.

### Leveling economy (1 → 1000)
- Earn **XP** from sending messages, daily logins (with streak bonuses),
  reactions received, and selling items. Smooth quadratic curve to level 1000.
- Levels unlock features:
  | Level | Unlock |
  |-------|--------|
  | 3  | Create chatrooms |
  | 5  | Custom image avatar |
  | 10 | Become a merchant |
  | 20 | Create private rooms |
- **Coins** are earned alongside XP and spent in the marketplace.

### Real-time chat
- Socket.IO rooms with live messages, **typing indicators**, **online presence**,
  emoji **reactions**, and message deletion.
- Public + private (invite-only) rooms, starter system rooms seeded on boot.

### Roles & moderation (multi-tier)
- **Platform admin** — full control: manage users, grant XP/coins/levels, set
  roles, ban/unban, toggle merchants, edit platform settings.
- **Moderators** — promoted by admins; can ban users and moderate any room.
- **Room owner / room admin / room mod** — manage their own chatroom: assign room
  roles, mute, and kick members.

### LowCard bot game (mig33-style)
- Type **`/lowcard`** (or `!start [bet]`) in any room to start an elimination
  card game run by the **LowCard** bot.
- Players **`!j`** to join (30s window, min 2). Each round everyone **`!d`** to
  draw (20s, auto-draw on timeout). **Ace high, 2 low, suits don't matter** — the
  lowest card each round is eliminated (ties redraw) until one player remains.
- Entries and the pot are paid in **mikCredit**. The winner takes the pot minus a
  **10% platform commission**.
- Commands: `!j` join · `!d` draw · `!bal` balance · `!stat` stats · `!top`
  leaders · `!gift <user> <amt>` · `!stop` cancel (starter/mod) · `!help`.

### mikCredit & merchants
- **mikCredit** is the games/gambling currency, shown on your profile and Home.
- Users **sign up as a merchant** (Market → "Become a merchant", level 10+) and
  can **sell mikCredit packages for coins** — buyers pay coins, receive mikCredit.

### Merchant marketplace
- Merchants also list items for coins.
- Buyers spend coins; sellers receive them (atomic transaction) and earn XP.

### Admin console
- Live stats dashboard, searchable user table with inline management, editable
  platform settings (XP/coin rates, level gates, registration toggle), and a
  recent-activity feed (XP grants + sales).

### PWA
- Installable with a web app manifest, theme color, and an offline app-shell
  service worker. Fully responsive with a mobile bottom-nav and slide-out sidebar.

### Moderation (admin panel)
- **Action Center:** every report on a post, comment, person or live in one queue, grouped, with dismiss, remove, warn, suspend (1, 3, 7 or 30 days) and ban. Suspensions lift themselves.
- **Moderation record:** warnings, suspensions, staff notes and room actions on each user's page.
- **Live Monitor:** who is on air, and End live. Viewers can report a live.
- **Blocked words:** extra words and phrases for AutoMod, applied to chatrooms and live chat.
- Chat logs: tick several messages and delete them together.
- **Reports** cover posts, comments, stories, private chats, events, profiles and lives. "A child is at risk" goes to the top. A post or story with enough reports is hidden until reviewed, and reporters are told the outcome.
- **Appeals:** a banned person can appeal from the sign-in screen.
- **Ban evasion:** block a banned person's devices and network, see accounts sharing a device, shadow mute.
- **Chat controls:** slow mode, locked rooms, links only from a chosen level, blocked web addresses.
- **Media Review:** newest photos and videos, removed with one click.
- **Moderators:** give a role the `panel.reports` permission (Role Access) and it sees only Action Center, Live Monitor and Media Review.

### Platform tools (admin panel)
- **Platform Control:** maintenance mode, oldest Android build allowed, feature switches, account deletion queue, database backups, alerts, child safety contact (shown on `/child-safety.html`).
- **Two-step sign-in:** authenticator app code for the panel, with recovery codes. Each admin turns it on for themselves.
- **Support Inbox, Scheduled Push, Growth** (with CSV), **Events** (hide, cancel and refund), **Merchants**, **Wallets & Fraud** (large transfers, freeze).
- Account deletion requests are carried out automatically after the waiting period (7 days by default, counted from when the server first sees the request). Signing in again with the password cancels the request.
- **Sign-up protection:** temporary email services are refused; add more domains and reserved usernames in Platform Control.
- **Send message:** a private official notice to one user, from their page.

### Bringing people back
- Followers and friends are told when someone goes live (once every 3 hours per host).
- People who are away get a post they are likely to like: from those they follow or react to, otherwise what is popular. At most 2 a day, 9 am to 9 pm local time, slowing to one every 3 days when ignored and stopping after 30 days away.
- Each person can switch both off in Notification Settings; admins control them under Scheduled Push.
- Needs Firebase push set up on the server.

### Your account (web and Android)
Settings has **Your devices** (sign out the others), **Your reports** and **Download your data**. A sign-in from a new device sends the owner an alert.
- Backups are written daily to `backups/` next to the database and the last 3 are kept. Copy one off the server now and then.

## Project layout

```
server.js              # Express + Socket.IO entry
src/
  config.js            # env-driven config
  db.js                # SQLite schema + settings helpers
  auth.js              # hashing, JWT, user serialization
  middleware.js        # auth + role guards
  leveling.js          # XP curve, level-ups, achievements, coins
  realtime.js          # io instance + presence registry
  socket.js            # real-time message/reaction/typing handlers
  seed.js              # default admin + starter rooms
  routes/              # auth, users, rooms, messages, merchant, admin
public/                # PWA: index.html, manifest, sw.js, css, js (+ js/views)
```

> SQLite stores everything in `mig33.db` (created on first run).

## Production deployment

Deployed to `mig33app.com` (browser visits to the old `mik33.s3vya.tech` redirect here; its API, sockets and uploads stay up for installed apps) on an Ubuntu 24.04 host, served by **pm2**
(app `mig33`, port **3210**) behind **nginx** with a Let's Encrypt certificate
and websocket upgrade headers for Socket.IO.

```bash
# from the project root — push code, then restart on the server
rsync -az --delete --exclude node_modules --exclude .git --exclude 'mig33.db*' \
  ./ root@<server>:/var/www/mig33/
ssh root@<server> 'cd /var/www/mig33 && npm install --omit=dev && pm2 restart mig33'
```

Notes:
- `better-sqlite3` has no prebuilt binary for Node 24, so the server needs
  `build-essential` (`apt install build-essential`) to compile it.
- Production env lives in `/var/www/mig33/.env.production` (PORT, JWT_SECRET, DB_FILE)
  and `ecosystem.config.cjs`.
- nginx vhost proxies `/` to `127.0.0.1:3210` with a `$connection_upgrade` map so
  websockets upgrade correctly.
