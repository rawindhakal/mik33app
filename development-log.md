# mig33 (`mig33`) — Development Log & Handoff Guide

> **Rule for all AI agents / collaborators:** Append a new timestamped entry under **Chronological Development Log** at the bottom of this file on every user request, feature change, bug fix, or release so any agent resuming work has accurate, up-to-date context.

---

## 1. Current Stage & Production Info
- **Current Version:** `v1.0.0-beta.39` (build `#39`, channel `beta` — per `version.json`)
- **Production URL:** `https://mik33.s3vya.tech`
- **Production Server:** `root@147.93.19.1:/var/www/mig33` (PM2 process: `mig33`)
- **APK Download Endpoint:** `https://mik33.s3vya.tech/api/releases/download/latest` (`mig33-v1.0.0-beta.39.apk`)
- **Local Dev URL:** `http://localhost:3000` (Super Admin Panel at `/admin`)

### Tech Stack
- **Backend:** Node.js + Express + `better-sqlite3` (`data/mig33.db`) + Socket.IO (`server.js`, `src/`)
- **Web SPA & Admin Panel:** Vanilla ES Modules + CSS (`public/index.html`, `public/admin.html`, `public/js/`, `public/css/style.css`)
- **Mobile App:** Flutter Android app (`mobile_app/`, Gradle `assembleRelease`)

### Critical Deployment & Dependency Rules
- Always deploy full releases via `./scripts/release.sh "<release notes>"` (it lints JS, builds the Flutter APK, bumps `version.json` / `package.json` / `mobile_app/pubspec.yaml` / `mobile_app/lib/core/version.dart`, commits & tags Git, rsyncs safely to `root@147.93.19.1:/var/www/mig33`, restarts PM2, and registers the APK release).
- **Never** overwrite production `mig33.db*`, `.env*`, `public/uploads/`, or `public/downloads/`.
- **Do NOT** upgrade `flutter_local_notifications` above `^20.1.0` in `mobile_app/pubspec.yaml` (newer major versions fail against Android `compileSdk 36`).

---

## 2. Architecture Map
- **Backend (`src/`):**
  - `src/db.js`, `src/seed.js` — SQLite schema, migrations (`alerts.is_archived`, `busy`→`dnd`), seeded official rooms (`Game Arena`, `Big Game` cap 80, `Lowcard 1..5` cap 80, `Cricket 1..10` cap 80, etc.).
  - `src/realtime.js`, `src/socket.js` — Socket.IO rooms, join/leave broadcasts (`username [level] has entered.` / `has left.`), single-session enforcement, DM-only typing, 160-event ring buffer (`room:rejoin`, `room:sync`).
  - `src/game-rates.js` — Per-game win-rate fairness controls (`royalebattle`, `lowcard`, `dice`, `teenpatti`, `cricket`).
  - `src/games.js`, `src/games-suite.js`, `src/lowcard.js`, `src/dice.js`, `src/cricket.js` — Continuous 24/7 Game Arena & Big Game (20K min LowCard), Dice, Teen Patti, Cricket (6 balls + Super Over).
  - `src/routes/credits.routes.js` — Unlimited user-to-user transfers protected by mandatory 4–6 digit MPIN.
  - `src/routes/friends.routes.js`, `src/alerts.js` — Alerts list (`?includeArchived=1`), `POST /alerts/:id/archive`, `POST /alerts/:id/unarchive`.
  - `src/routes/community.routes.js`, `src/routes/admin.routes.js` — `GET /api/community/legal`, `PATCH /api/admin/legal`, `PATCH /api/admin/games/win-rates`, admin user dossier & ads/location export.
- **Web (`public/js/`):**
  - Shell & Drawer: `app.js`, `tabs.js`, `drawer.js`, `ui.js`, `theme.js`, `api.js`
  - Views (`public/js/views/`): `hub.js`, `home.js`, `rooms.js`, `chats.js`, `chat.js`, `notifications.js`, `market.js`, `profile.js`, `usermodal.js`, `settings.js`, `legal.js`, `transfer.js`, `about.js`, `peoples.js`, `leaderboard.js`, `announcements.js`, `help.js`, `avatar-screen.js`
  - Game UI: `room-game-ui.js` (Game Arena + `⋯` menu + LowCard + Dice + Teen Patti + Cricket)
- **Admin Panel:** `public/admin.html`, `public/js/admin-app.js`
- **Flutter Android (`mobile_app/lib/`):**
  - Core: `core/app_state.dart`, `core/models.dart`, `core/api_service.dart`, `core/notification_service.dart`, `core/theme.dart`, `core/version.dart`
  - Screens: `screens/main_shell.dart` (unified shell + horizontal pill bar + `MigDrawer`), `screens/hub_screen.dart`, `screens/friends_screen.dart`, `screens/rooms_screen.dart`, `screens/chats_screen.dart`, `screens/chat_screen.dart`, `screens/community_screens.dart` (`NotificationsV2Screen`, `SettingsV2Screen`, `AboutV2Screen`, `LegalDocScreen`, `TransferCreditsScreen`, etc.), `screens/store_screen.dart`, `screens/profile_screen.dart`, `screens/games_screen.dart`
  - Widgets: `widgets/room_game_panel.dart`, `widgets/user_profile_sheet.dart`, `widgets/mig_widgets.dart`

---

## 3. Completed Release Summary (`beta.1` → `beta.9`)
- `v1.0.0-beta.1`–`beta.4`: Core chat/games launch, custom gift image uploads in Admin, spoiler-free reveal rounds, countdown ring timer sync.
- `v1.0.0-beta.5`–`beta.6`: Full v2 UI across Web & Android, slide-out drawer, 6-subtab chatrooms discovery, swipe room switching, exact peer `@username` in private DMs.
- `v1.0.0-beta.7`–`beta.8`: Announcements manager, Android local push notifications, removed Contests/Fun Zone/Become Merchant, strict single-device login enforcement, structured Admin user dossier + location/ad export.
- `v1.0.0-beta.9`: Toast removal, `username [level] has entered./left.` broadcasts, welcome card participants list, live discovery room counts, unified horizontal shell + global `☰` menu + Daily Rewards progress bar in drawer, **Game Arena** rename + cumulative bet table chat + `⋯` menu + `"No one wins"`, **Big Game** 24/7 LowCard (20K min), **Lowcard 1–5** & **Cricket 1–10** (cap 80) + **Cricket** game engine, swipe-to-archive notifications, `Busy`→`DND`, removed Verify profile & Buzz game wins, Admin-editable Terms & Privacy screens, DM-only typing, 5-game Admin win rates, continuous minimize/background chat sync, unlimited user transfers with mandatory MPIN.

---

## 4. Chronological Development Log

### 2026-12-17 20:58 (+05:45) — MigX Full Stack, Design System, Feature Audit & `mig33` Admin Documentation
- **Request:** Inspect `https://www.migxapp.com` for full tech stack, full CSS stylesheet/design language, 1-by-1 feature audit, possible new features, and complete technical/admin access pages & files.
- **Changes:**
  - Inspected `https://www.migxapp.com` (public client pages/bundles/headers/manifest/SW only) across all 20 user-facing routes (`/reels`, `/home`, `/friends`, `/rooms`, `/live`, `/mail`, `/groups`, `/peoples`, `/search`, `/notifications`, `/contests`, `/leaderboard`, `/rewards`, `/store`, `/fun-zone`, `/coins`, `/help`, `/settings`, profiles, and live chat/DM docks).
  - Documented `mig33` v1.0.0-beta.39 codebase, RBAC permissions (`src/perms.js`), 21 Super Admin tabs (`public/admin.html`, `public/js/admin-app.js`), and 60+ admin API routes (`src/routes/admin.routes.js`, `src/routes/releases.routes.js`).
  - Wrote full specification to `MIGX_DESIGN_AND_FEATURE_SPEC.md`.

### 2026-12-09 23:50 (+05:45) — Fix Sync Ring-Buffer Unwrapping (`clockTime` TypeError)
- **Request:** Fix `ui.js:197 Uncaught TypeError: Cannot read properties of undefined (reading 'includes')` at `clockTime` <- `messageNode` <- `applySyncEvent` <- `mountRoomView`.
- **Root Cause:** `src/realtime.js` stores ring-buffer entries wrapped as `{ kind: 'message', message, syncSeq }` and `{ kind: 'system', system, syncSeq }`, whereas Web `chat.js` (`applySyncEvent` / `applySyncPayload`) and Flutter `app_state.dart` (`_applySyncEvent` / `_rejoinOpenRoomsSilently`) passed the outer wrapper straight to message rendering (`createdAt === undefined`).
- **Changes:**
  - `public/js/ui.js`: Hardened `timeAgo(iso)` and `clockTime(iso)` against undefined/invalid timestamps.
  - `public/js/views/chat.js`: Updated `bumpSyncCursors`, `applySyncEvent`, and `applySyncPayload` to unwrap `ev.message` / `ev.system` cleanly (including `room:rejoin` `histories` for public rooms) and replay `room.recentEvents` with `isReplay = true`.
  - `mobile_app/lib/core/app_state.dart`: Updated `_bumpSync`, `_applySyncEvent`, and `_rejoinOpenRoomsSilently` to unwrap nested `ev['message']` / `ev['system']` ring-buffer entries cleanly.
- **Status:** Verified (`node --check`, `flutter analyze`, Web sync replay) & synced Web hotfix to production.

### 2026-12-09 23:38 (+05:45) — Web `fmtDate` / `modal()` Hotfix & `development-log.md` Created
- **Request:** Fix `Uncaught SyntaxError: The requested module '../ui.js' does not provide an export named 'fmtDate' (at transfer.js:5:25)` and create `development-log.md` to track development stage continuously.
- **Changes:**
  - `public/js/ui.js`: Exported `fmtDate(iso)` (used by `views/transfer.js` and `views/legal.js`) and updated `modal(title, bodyHtml, optsOrOnMount)` to support both `{ okText, onOk, okClass }` options and `(bg, close) => ...` callback + `data-close` custom-button modals.
  - `development-log.md`: Created project log & handoff guide.
- **Status:** Verified locally & synced hotfix to production.

### 2026-12-09 23:31 (+05:45) — Released `v1.0.0-beta.9`
- **Request:** Execute full Beta 9 20-feature overhaul across Backend, Super Admin Panel, Web SPA, and Flutter Android app, verify, and deploy to production.
- **Changes:** All 20 features implemented across `src/`, `public/`, and `mobile_app/`, verified via `node --check`, `flutter analyze` (0 issues), E2E suite (`ALL_E2E_BETA9_PASSED`), and released via `./scripts/release.sh` (`HTTP/2 200` on `/api/releases/download/latest`).

### 2026-12-10 13:45 (+05:45) — Cut all real-money conversion (social-game only)
- **Request:** Remove every NPR ↔ migCredit path so mig33 is a social game where no money is converted.
- **Changes:**
  - `src/helpbot.js`: Removed "withdraw gifts to cash (70%)", "buy from a Merchant", and "NPR 1000 merchant" answers; help bot now states migCredit/gifts have no cash value and buying/selling credit for money is a bannable ToS breach.
  - `src/routes/community.routes.js`: `POST /api/community/merchant-request` now returns `410 Gone` (merchant credit-resale program discontinued).
  - `src/routes/credits.routes.js`: P2P transfers now capped per day by admin setting `p2p_daily_limit` (default 5,000; `0` disables transfers) to stop off-platform credit-for-cash trading. `GET /api/credits/limit` returns `{ unlimited:false, dailyLimit, sentToday }`.
  - `src/routes/admin.routes.js`: `p2p_daily_limit` added to editable platform settings.
  - `public/js/views/transfer.js`, `mobile_app/lib/screens/community_screens.dart`: "Unlimited transfers" copy → "Daily limit · MPIN protected · no cash value".
  - Already unmounted/dead (left in repo, not served): `src/routes/merchant.routes.js`, `src/routes/funzone.routes.js`, `public/js/views/admin.js`, `public/js/views/merchant.js`, table `credit_requests`.
- **Status:** `node --check` all JS; local E2E on fresh DB verified cap (4,000 ok → 2,000 rejected), limit endpoint, 410 merchant endpoint, cap=0 disables. **Not yet deployed**; Flutter copy change needs next APK build.
- **Follow-up for owner:** update Terms of Use (Admin → Legal) to state migCredit has no monetary value and may not be sold.

### 2026-12-10 — Released `v1.0.0-beta.10` (social-game only)
- Seeded `p2p_daily_limit` = 5000 (blank value falls back to 5000, `0` disables); added the field to Admin → Platform Settings.
- Removed leftover "Unlimited transfers" / "merchants" copy (web profile, web + Android privacy settings).
- Verified `node --check`, `flutter analyze`, local E2E of the cap on a fresh DB; released with `./scripts/release.sh`.

### 2026-12-10 — Social + chat upgrade (web, admin, Android) — released as beta.11
- **Rooms:** entry/leave lines are `Room: user [level] has entered./has left.`; messages are no longer purged on leave; room history written from 2026-12-10 on is kept 30 days (older rows are untouched) and returned on join.
- **Photos:** camera/gallery in rooms and DMs; `POST /api/uploads/image` (2 MB, files in `public/uploads/photos/`). URLs are unguessable but not login-gated.
- **Buzz:** photo posts, Friends/Everyone audience, comments, Friends/Photos filters (Home and Buzz screens).
- **Peoples:** Most active (7 days) / Online / New / Team, with search.
- **DMs:** a new DM shows a top banner and never switches the current screen.
- **Roles:** permission matrix in Admin → Role Access (`src/perms.js`, super admin only). Reading others' DMs (`dm.review`) and unlimited transfers (`credits.unlimited`) are off for every other role by default.
- **New:** room hype reactions, `/poll` + `!vote`.
- **Checks:** 26 server E2E checks on a throwaway DB; web checked in a 375px browser; Android `flutter analyze` clean and layouts checked with a temporary widget test (no emulator or device run).
- **Before deploying:** confirm production nginx `client_max_body_size` is at least 3m; update Admin → Legal privacy text, which calls public messages ephemeral.

### 2026-12-10 — Stories, streak/missions surfacing, room tournament (web + Android) — released as beta.12
- **Stories:** `/api/stories`, photo or text, friends only, 24 h, view counts, owner or `content.moderate` can delete.
- **Streaks/missions:** already existed in Store → Daily Rewards. Added a Home card and two missions (`story_1`, `tourney_3`, 50k each; daily max now 1.1M).
- **Tournament:** `src/tournament.js`; weeks Monday–Sunday UTC; 1 point a round + 2 a win, 60/day per player per room; bots and private rooms excluded; top 3 rooms pay 100k/50k/25k to each player with 10+ points.
- **Checks:** stories, mission claim and a dice-game score on a throwaway DB; weekly payout and daily cap by script; web viewed at 375px; Android analyze, layout smoke test and release build (not run on a device).

### 2026-12-10 — Release script: failed APK upload now stops the release
- During beta.12 the APK upload failed three times and the script carried on, serving a truncated APK until re-uploaded by hand.
- `scripts/release.sh` now uploads the APK first to `*.part`, checks its SHA-256, then renames it and deploys code. On failure it exits before touching production; rerun with `--current`.

### 2026-12-10 — GitHub sync and version tracking
- `origin` is https://github.com/rawindhakal/mik33app.git. The old server password was scrubbed from all history before the first push (commit hashes changed; backup bundle kept outside the repo).
- `scripts/release.sh` refuses to run if GitHub is ahead, adds a `CHANGELOG.md` entry, then pushes `main`, the tag and a GitHub release with the APK.
- `scripts/hotfix.sh` requires a clean, synced tree and pushes before deploying. The server's `REVISION` file names the commit it runs.

### 2026-12-10 — Camera, story radar, icon set, admin refresh
- Gift button moved from the message box to the room header; the emoticon picker stays open while picking.
- `scripts/gen-icons.py` draws mig33's own icons for web (`public/js/icons.js`) and Android (`widgets/mig_icons.dart`); emoji removed from UI labels.
- In-app camera with eight colour filters on web (WebGL) and Android (`camera` plugin). `camera=(self)` allowed in Permissions-Policy.
- Stories take an optional location, rounded to about 1 km and visible to friends only; "Story radar" plots them relative to the viewer, whose position is never sent.
- Admin panel: icon sidebar, new depth, type and motion styling.

### 2026-12-10 18:03 — New navigation, Wallet, profile; closed chats start empty
- Closing a chat now hides its earlier messages for that person only (`room_members.cleared_id`/`cleared_seq`); nothing is deleted. This replaces beta.11's "history shows after reopening".
- Wallet section: balance, 30-day totals, full `migCredit` history with All/Received/Spent filters and infinite scroll (`/api/credits/history?before=&type=`).
- Bottom bar Home, Rooms, Chats (with Friends), Wallet, Me on web and Android. The side drawer is gone; Me, Edit profile and Visitors replace the old profile tabs.
- Duplicate entry points removed (home shortcut chips, APK banner, Mail/Groups pills, second transfer history). Unused Buzz, contests and old Android screens deleted.
- New flat visual style, light and dark (`public/css/ui.css`, `core/theme.dart`).
- Checks: web flows at 375px; Android analyze, `test/shell_test.dart` and release APK build (not run on a device). Two older game-panel tests in `widget_test.dart` fail, as they did before this change.
- Not deployed.

### 2026-12-10 19:14 — Idle room removal, sounds, real cards, new avatar maker, exit prompt
- A person with no action in a chatroom for 30 minutes (`ROOM_IDLE_MINUTES`) is removed from it and told "You are no longer in the room". DMs are exempt.
- Quick-reaction row and polls removed on web, Android and server.
- Game cards use public-domain art (`public/cards/LICENSE.txt`). The four-colour deck option is gone.
- Sounds and vibration (`scripts/gen-sounds.py`), with three switches in Settings.
- New portrait avatar maker (`scripts/gen-avatar.py`). Old chibi avatars are redrawn in the new style; owned store items carry over.
- Back button asks before exiting.
- Checks: web flows at 375px; Android analyze and tests. Sounds, vibration and the Android screens have not been run on a device.
- Not deployed.

### 2026-12-10 20:30 — 20 animated sticker packs in migStore
- 200 original animated stickers (`scripts/gen-stickers.py` → `public/stickers/`, `src/stickers.json`), captions in Roman Nepali, 5–9 lakh migCredit a pack (owner asked for prices starting from 5 lakh).
- Sold under Store → Emotes (web) and Packs & Props (Android); sent from the Stickers tab in chat. The server rejects stickers from packs the sender has not bought.
- Older app versions show a sticker as its text code.
- Not deployed.

### 2026-12-10 — Released v1.0.0-beta.16
- Sticker packs live at 5–9 lakh migCredit. Pre-release server backup: `/root/mig33-pre-beta16-20261210-151110.db` and `.tgz`.
- Checked live: pages and sticker files return 200, APK checksum matches, 200 stickers on the server.

### 2026-12-10 — Cards, game sounds, profiles, friend requests (after beta.16)
- Pictured cards only for J, Q, K; A and 2–10 drawn as before. 40 unused card pictures per app removed.
- Games make sound only on card reveal and win (new synthesized sounds); other game events are a soft vibration.
- New profile screens (web and Android) with stats, game record, badges, gifts, mutual friends.
- Friend requests: fixed web popup crash after sending, no Accept on a profile, block leaving the friendship, no live refresh; Android pop-up messages were all being dropped.

### 2026-12-10 — Released v1.0.0-beta.17
- Pre-release server backup: `/root/mig33-pre-beta17-20261210-153340.db` and `.tgz`.
- Checked live: pages, new profile script and sounds load, APK checksum matches, 12 card pictures (J, Q, K) on the server, pm2 online.

### 2026-12-10 — Chat reading position, inline emojis, keyboard (after beta.17)
- Chatrooms no longer move while someone reads older messages; a "Latest" / "N new" button jumps down.
- Keyboard: the game table folds away while typing, and the chat stays on the newest message (web and Android).
- 20 free packs of small inline emojis (`scripts/gen-emojis.py`, 200 pictures), sent as `:pack_mood:` and drawn between text. Includes a cheeky bum pack.
- Fixed the offline cache list still naming the five sounds removed in beta.17.
- Not released yet. Not tried on a physical phone.

### 2026-12-10 — Released v1.0.0-beta.18
- Pre-release server backup: `/root/mig33-pre-beta18-20261210-154651.db` and `.tgz`.
- Checked live: pages, emoji scripts and pictures load, 200 emojis on the server, APK checksum matches, pm2 online.
- GitHub release creation hit a 503; created afterwards with `publish_release` from `scripts/sync.sh`.

### 2026-12-10 — Game Arena minimum bet 500 (after beta.18)
- Server refuses Game Arena bets under 500; web and Android drop the 100 chip and start on 500. Not released yet.

### 2026-12-10 — Super Admin entrance, big-hand celebrations, cards, cricket, game sounds (after beta.18)
- Super Admin name colour is #2ff924 (dark edge on light theme). Their entrance now posts a line and a celebration; other admins still enter quietly.
- Double Run and Tirel in Game Arena celebrate after the cards turn over.
- Real card pictures are back for every rank (restored from git).
- Cricket: the bat button never showed because the apps waited for state `playing`; the server sends `batting`. Unreadable batter cards fixed.
- Official (system) rooms: only staff can stop a game.
- New synthesized sounds for round start, turn, tick, loss, dice, bat, six, out, jackpot and Super Admin entrance (`scripts/gen-sounds.py`); bidding stays vibration only.
- Not released yet. Sounds not listened to; not tried on a physical phone.

### 2026-12-10 — Released v1.0.0-beta.19
- Pre-release server backup: `/root/mig33-pre-beta19-20261210-163528.db` and `.tgz`.
- Checked live: pages, celebration script, new sounds and card pictures load, APK and GitHub asset checksums match, pm2 online.

### 2026-12-10 — Role badges and colours (after beta.19)
- Admin panel → Badges & Colours: name colour and badge picture (PNG/JPG/WebP/GIF, 300 KB) for each role and room position; pushed live to open apps.
- Chatrooms (web and Android) show the badge instead of the profile picture; DMs keep pictures.
- Pictures are saved under `public/uploads/badges/`. Not released yet; Android not tried on a phone.

### 2026-12-10 — Plain entrances, silent entry, room list (after beta.19)
- Removed the Super Admin entrance celebration and its sound; they get the normal "has entered" line.
- Settings (web and Android) → Silent entry for moderators, staff and admins. Admins stay quiet by default; others are announced. Stored in `users.silent_entry`.
- "Currently in room" names no longer have "@". Not released yet.

### 2026-12-10 — Released v1.0.0-beta.20
- Pre-release server backup: `/root/mig33-pre-beta20-20261210-165622.db` and `.tgz`.
- Checked live: pages and role-styles load, Badges & Colours is in the admin panel, APK and GitHub asset checksums match, pm2 online.

### 2026-12-11 — Clean role names
- Removed the dark edge/shadow behind role name colours (web and Android) so every name looks flat like members. Not released yet.

### 2026-12-11 — Released v1.0.0-beta.21
- Pre-release server backup: `/root/mig33-pre-beta21-20261211-045354.db` and `.tgz`.
- Checked live: pages load, shadow rule gone from the stylesheet, APK and GitHub asset checksums match, pm2 online.

### 2026-12-11 — Profile opens from the name only (Android)
- Android: tapping message text no longer opens the profile; only the username does. Web already worked this way. Not released yet.

### 2026-12-11 — Minimized users no longer vanish from rooms
- A dropped connection (app minimized, tab frozen) used to post "has left" after 3 minutes while the person still saw the room open. Now they stay in the room for the idle time (30 min), then leave and see the idle notice on return.
- If someone was dropped anyway, coming back posts "has entered" again so the room matches. Not released yet.

### 2026-12-11 — Android emulator for testing
- Installed the emulator and an Android 14 (arm64) image; virtual phone `mig33_light` (2 GB RAM, 2 cores).
- `scripts/android-emulator.sh` starts it, builds the debug app, installs and launches it. Checked: app opens to onboarding on the emulator.

### 2026-12-11 — Emulator checks and web name spacing
- Debug builds now allow plain http so the emulator can reach a local test server (release builds unchanged).
- Emulator check of the Android profile fix: tapping message text does nothing, tapping the username opens the profile.
- Web: removed the negative margin that pulled the ":" into the username on message lines (visible on admin names). Not released yet.

### 2026-12-11 — Room switching flash and orange system lines
- Android: opening a room while other rooms/private chats were already open flashed the previously open chat for about a second before sliding to the right room. The chat pager now starts on the correct page. Checked on the emulator.
- Room welcome block (name, owner, "Currently in room", announcement), entered/left lines and other room notices are now orange (#F97316) and bold on web and Android. Private "only visible to you" warnings keep their own amber style. Not released yet.

### 2026-12-11 — Notifications while the app is minimized (Android)
- Android froze the app's live connection soon after it was minimized, so messages and alerts produced no notification until it was reopened. The app now runs a small foreground service (quiet "mig33 is connected" notice) while you are logged in, which keeps the connection alive.
- New switch in Settings → Sound & vibration: "Notifications while minimized" (on by default). Logging out stops the service.
- Checked on the emulator: minimized the app, another user sent a private message, and "Direct Message from @user" appeared in the notification shade. Some phone brands also need battery saving set to "No restrictions" for mig33. Not released yet.

## Profile side bar (unreleased, goes into beta.22)
- The Social / Style / App lists and Log out were moved out of the Me page into a slide-in side bar on web (`openSideMenu` in `public/js/views/profile.js`, `.sm-*` in `public/css/ui.css`) and Android (`_SideMenu` in `mobile_app/lib/screens/me_screen.dart`).
- Side bar: gradient header (avatar, name, level, credits; tap to edit profile), search box that filters items, icon tiles with staggered entrance, close via X, backdrop, Esc or swipe left, Log out in the footer. Admin panel and Get-the-app rows only show where they already did (web).
- Me page now has a "Menu" button over the cover. Verified on web (search, item click, close) and on the emulator (open, Settings item). `flutter analyze` clean, `flutter test` passes.

## Side bar from every page + clear notifications (unreleased, beta.22)
- Web: an edge tab on the left (and a swipe in from the left edge) opens the side bar from any page, chat included (`mountMenuHandle` in `public/js/app.js`, `.sm-handle` in `ui.css`). Side bar now lists Notifications with the unread count.
- Web notifications: "Read all" and "Clear" buttons in the header. Clear deletes all non-archived notifications (`DELETE /friends/alerts?scope=active`, archived ones are kept).
- Android: menu button in every header (including inside a chat room next to Back), swipe in from the left (starts ~15dp in, because the very edge is Android's own back gesture), Notifications entry in the side bar. `openSideMenu(context, app)` is now a shared function in `me_screen.dart`.

## Gift Shower receipt and look (unreleased, beta.22)
- After a Gift Shower only the sender gets a private "Gift sent" card: how many members got the gift, the total spent and the remaining balance, in plain English. `botWhisper(roomId, userId, text, kind)` now takes a `kind` ('gift'); clients draw `kind: 'gift'` as a green receipt card instead of the amber warning style.
- The shower line in the room is now a highlighted card: animated shimmer border and glow, pop-in, floating emoji burst on web when it is fresh, tap to open the sender's profile (web + Android). Text: "🎉 GIFT SHOWER 🎉 <sender> [lvl] showered a <gift> on <names>! Hurray! 🎊". Web fix: `flex: 0 0 auto` so the card is not squashed by the message list.
- Tested: two-user socket script (sender gets receipt, other member does not, balance matches), web in the browser pane, Android emulator (`/g all rose`). analyze clean, tests pass.

## Release 1.0.0-beta.22 (live)
- Released 2026-12-11. Server backup before release: `/root/mig33-pre-beta22-20261211-123728.db` and `.tgz` on the server.
- Verified: site and new JS/CSS served, APK sha256 21e8566f… identical on the server and on GitHub release v1.0.0-beta.22, pm2 `mig33` online with no errors.
- Contents: side bar everywhere, Notifications Read all / Clear (web), Gift Shower receipt and card, name-only profile tap, minimize/idle fix, orange room announcements, no chat flash on room open, Android background notifications.

## Buzz as a social feed, posts on profiles, timestamps, centred chat tabs (unreleased, after beta.22)
- **Buzz**: posts only — gift/game/level/credit events and every credit amount are gone from the feed. Social cards (author, time, audience, official tag, text with expand, photo with double-tap ❤️, like/comment/share, delete your own post). New API `GET /buzz/user/:id` (audience-aware) and `DELETE /buzz/:id` (author or moderator), live `buzz:delete` event. Web `public/js/buzz-card.js`, Android `buzz_post_card.dart`.
- **Profiles**: "My posts" on your own profile and "Posts" on anyone else's profile (web + Android); friends-only posts show only to the author, friends and moderators.
- **Timestamps**: visible time on every chat-room and private-chat message (web + Android).
- **Chat tabs**: the active open-chat tab scrolls to the centre of the strip (web + Android).

## Release v1.0.0-beta.23 (build #23) — LIVE
Released the Buzz social feed, posts on profiles, chat timestamps and centred chat tabs. Server backed up first (`/root/mig33-pre-beta23-20261211-132635.db` and `.tgz`). Verified: site 200, new JS served, APK sha256 90a8d4421ee6ae01e02b9572788d1fba8a1affef6421a4e90547a8f49a1aa589 identical on server and GitHub release, pm2 `mig33` online.

## Game Arena big card reveal (unreleased, after beta.23)
- While Red and Blue cards are revealed, the game area takes over the screen: chat is hidden (web) / shrunk (Android), history, categories and chips are hidden, and each hand shows three large flipping cards with its hand name and a gold winner highlight. Normal layout returns when betting reopens. Web `rb-revealing` CSS in ui.css; Android `_buildRoyaleReveal` in room_game_panel.dart.
- **Game Arena bids**: instead of one chat line per bid ("X has N coins on the table"), the bot now posts one combined "🎲 New bids: …" line every 5 seconds (up to 6 players, then "+N more"), flushed before the reveal. The live bids strip in the game panel still updates instantly. `flushBetTable` in `src/games-suite.js`.

## Release v1.0.0-beta.24 (build #24) — LIVE
Game Arena full-area card reveal and 5-second combined bid line. Server backed up first (`/root/mig33-pre-beta24-20261211-134528.db` and `.tgz`). Verified: site 200, new CSS served, APK sha256 291a64c88e52fde0ba0d8f0970edb77d4c4de0ad31772b83d4bf9e2a42fa835f identical on server and GitHub release, pm2 `mig33` online.

## New gift catalog with colours by price (unreleased, after beta.24)
- Catalog replaced one time (flag `gift_catalog_v2`; older gifts are switched off, not deleted, so history stays): 5 = Fly, Germs, Neko · 20 = Happy Weekend, Happy Friday, Bro, Sis, Hug, Cuddles, Poop, Fuck You, Laugh · 60 = Big Hug, Big Kiss, Love, I Love You, Be With Me, Miss You, Best Merchant, Best User, Rich · 200 = Nepal, India, Maldives, Indonesia, Bangladesh, Mozambique · 500 = King, Boss, Queen, Bhai, Best Admin, Best Mentor · 10,000 = Super Bike, Car, Super King · 100,000 = Mig33, Sagarmatha.
- Colour follows the price (5 black, 20 green, 60 pink, 200 and up red). Gift lines in chat (single gifts, Gift Shower, bot gifts) draw the gift name as a coloured pill via the `[gc:RRGGBB|Name]` token; pickers and the store show the coloured price. Web `.gift-pill` / `.gift-price`, Android `GiftPill`. `giftTierColor` / `giftNameToken` in `src/gifts.js`.

## Gift tiles restyle (unreleased)
- Colouring only the gift name looked rainbow-like, so the whole gift rectangle now takes the price-tier colour (5 slate/black · 20 green · 60 pink · 200+ red).
- Web: picker tiles and store cards get a tinted gradient, coloured top bar + border, coloured price, hover lift, press shrink and a solid filled selected state. Chat gift lines are a tinted rounded rectangle with a thick coloured left edge, neutral text and a bold name in the tier colour. Shower cards keep their orange look with a plain bold name.
- Android: new `GiftTile` widget (same design, press/selected animation) used in the gift picker; chat gift lines get the tinted rectangle + left accent; `GiftPill` removed.

## Smaller card reveal + official Buzz pinned on Home (unreleased)
- Game Arena card reveal window reduced ~40% (web: 43% of screen height, chat stays visible above, cards scaled to fit; Android: reveal stage 0.72 → 0.43 of screen height).
- Home (Buzz feed): official posts (`[Official]` headline) are pinned to the top of the feed and drawn in the official orange→pink colour (tinted card, orange border, "Pinned · Official" tag) on web and Android. Server `listBuzz` orders official first.

## Release v1.0.0-beta.25 (build #25) — LIVE
- Includes the tiered gift catalog (38 gifts), whole-tile price colours, 40% smaller card reveal window, pinned official Buzz posts on Home.
- Verified: site 200, APK sha256 f42674f1… identical on server and GitHub, pm2 mig33 online, 38 active gifts on live DB.
- Backup before release: /root/mig33-pre-beta25-20261211-143103.db/.tgz

## Gift shower matches single-gift style (unreleased)
- Gift shower cards now use the same tier-coloured rectangle (coloured left edge, tinted gradient, soft glow) as single gifts, with calmer type (normal weight text, small tier-coloured "GIFT SHOWER" chip, gift name in tier colour) instead of heavy orange bold. Tap still opens the sender. Web + Android.
- Android fix found while testing on the emulator: a non-uniform border combined with a border radius made the new gift/shower cards paint blank; now a uniform outline plus a clipped left accent bar. Verified on emulator: shower cards green/pink/red and single gift line green all render with text.

## Gift colours editable from admin panel + lighter gift cards (unreleased)
- Admin → Virtual Gifts Catalog: new "Gift colours by price" card (4 colour pickers: ≤5, 6–20, 21–60, above 60; Save / Reset). Stored in settings `gift_tier_colors`; API GET/PUT `/admin/gift-colors` (PUT needs gifts.manage, audited). Server colours drive catalog colour + chat tokens, so web and Android follow automatically for new gifts/messages.
- Web tiles/lines now take the colour straight from the server (`--ga`), not from a fixed tier class.
- Android: one shared `_giftCard` for single gifts and showers (same size, thin outline, rounded inset accent bar instead of the blocky left bar); lighter text (normal weight, name semi-bold).
- Web: gift line / shower text weight lowered to normal.

## Single-gift credit receipt (unreleased)
- Sending a single gift now also shows the sender-only receipt ("Gift sent! <Gift> to <user> cost N migCredit. Your remaining balance is …"), the same kind of message gift showers already had. Server-side, so web and Android both show it. Verified with a socket test: sender gets it, receiver doesn't.

## Gift shower line = single-gift line (unreleased)
- New showers are announced as "🎁 name showered a <gift> on … 🎊" (no GIFT SHOWER chip, level or Hurray), so web and Android render them with exactly the same compact tier-coloured card as a single gift. Old shower messages keep the old shower card.
- Correction: the shower text/chip stays ("GIFT SHOWER" label, level, Hurray); only the card design matches single gifts. Server shower line restored; Android now draws the label as a tier-coloured pill like web. Verified on emulator.

## Release v1.0.0-beta.26 (build #26) — LIVE
- Gift colours editable in Admin, shared gift/shower card design, single-gift credit receipt, Android gift card fixes.
- Verified: site 200, APK sha256 6ac6b510… identical on server and GitHub, pm2 mig33 online, download 200. Backup: /root/mig33-pre-beta26-20261211-151611.db/.tgz

## Registration & login overhaul — email OTP, remember-me, locked country (web + Android) — not yet released
- **Sign-up wizard** (web `auth-ui.js`, Android `auth_screen.dart`): animated 3-step flow — account (live username check, password strength meter), about you (date of birth, country auto-detected from IP/timezone/phone locale, phone with dial code, gender), email OTP (6 boxes, paste/autofill, resend timer) — then a welcome animation.
- **Email OTP**: dependency-free SMTP client (`src/mailer.js`, STARTTLS / SSL / plain). Codes are 6 digits, HMAC-hashed, expire (admin-set, default 10 min), 5 tries, 60 s resend cooldown, 5 sends/hour/email. Account is created only after the code is verified.
- **Admin → System → "Email (SMTP) & sign-up security"**: host/port/security/user/password (encrypted at rest, write-only), from name/email, enable switch, require-verification, require-phone, code lifetime, minimum age, "Send test email". Verification is enforced only while email sending is enabled, so an unconfigured server keeps working.
- **Forgot password**: email OTP → new password; revokes all remember-me sessions.
- **Remember me / auto-login**: rotating 30-day refresh token (hashed, selector+verifier, family revoke on tamper, 2-minute grace on rotation); bound to the active device session so a newer login elsewhere ends it; revoked on logout, password reset, admin reset. Without "Remember me" the session lives in sessionStorage (web) / ends at app restart (Android) and the access token lasts 1 day.
- **Country locked**: set at sign-up (or once in Edit profile if empty), `PATCH /users/me` refuses changes; shown as a chip on web/Android profiles. Phone (unique) and DOB stored; phone is not SMS-verified.
- **Security audit fixes**: per-account lockout (5 fails → 15 min), constant-time login (dummy bcrypt for unknown users), bcrypt cost 12 for new hashes, password policy (8–72 chars, letter+number, no common/username/email-name passwords; also for admin-created/reset passwords), reserved usernames, minimum age, duplicate phone/email blocked, SMTP secret never returned by `/admin/settings`, generic forgot-password answer (no account enumeration), separate limiter for refresh, `AUTH_RATE_MAX` env override for tests.
- Verified: 39-step API test (OTP, lockout, refresh rotation, SESSION_REPLACED, reset, country lock), web wizard in browser pane, Android emulator (sign-up with OTP, restart auto-login), `flutter analyze` clean, `flutter test` 8/8.
- Not done / follow-ups: no SMS verification for phone; no "change password" screen for logged-in users yet; production still needs SMTP details entered in Admin before OTP turns on.
