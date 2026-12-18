# Full Tech Stack, Design System, Feature Audit & Admin Architecture Reference

**Generated:** 2026-12-17  
**Audited External App:** `https://www.migxapp.com` (public client-side pages, assets, styles & headers only — admin/private server files were *not* probed)  
**Local Project Codebase:** `/Users/rawindhakal/Developments/mik33` (`mig33` **v1.0.0-beta.39**, build `#39`)

---

## 1. Full Tech Stack Breakdown (`MigX` Observed vs `mig33`)

### A. Observed Frontend, API & Infra Stack on `https://www.migxapp.com`

| Layer | Technology / Details Directly Observed |
| :--- | :--- |
| **Framework & Routing** | **Next.js (App Router + React)** — `/_next/static/chunks/*`, React Server Components (`?_rsc=...`, `text/x-component`), `x-powered-by: Next.js`, `x-nextjs-cache: HIT`, `x-nextjs-prerender: 1, 1`, `x-nextjs-postponed: 2`, `<meta name="next-size-adjust">` |
| **Bundler** | **Turbopack** (`turbopack-2mmqdah8ybs10.js`, `globalThis.TURBOPACK`) |
| **State & Data Layer** | **tRPC** (`https://api.migxapp.com/trpc/...?batch=1`, `TRPC_ERROR_CODES_BY_KEY`) + **TanStack React Query** (`QueryClientProvider`, `invalidateQueries`, `staleTime`, `refetchOnWindowFocus`) + **SuperJSON** (`{"json": ..., "meta": {"values": [...], "v": 1}}`) + **Zustand** (`persist` middleware, `useAuthStore`, `useAccessBlockStore`, `frameStore`) |
| **Styling & UI** | **Tailwind CSS v4** (`@layer properties/theme/base/components/utilities`, `--tw-*`), `clsx` + `tailwind-merge`, CSS Modules (`call-module`, `media-motion-module`, `fun-zone-artwork-module`), **Radix UI / shadcn** primitives, **Vaul** bottom/side drawers, **Sonner** toasts, **Lucide React** SVG icons, **Framer Motion** (`AnimatePresence`, `motion.div`), **`next-themes`** (`light` / `dark` / `system`), **Geist** & **Geist Mono** (`next/font` `.woff2`) |
| **Realtime, Voice & Streaming** | **Socket.IO + Engine.IO** (`path: "/engine.io", upgrade: true`, `SocketContext`, `openSuccessorSocket`) + **Native WebRTC** (`RTCPeerConnection`, `bundlePolicy: "max-bundle"`, `rtcpMuxPolicy: "require"`, forced-TURN relay option via `calls.config`) + **HLS (`hls.js` + native HLS)** & progressive **720p MP4** (`v720.mp4`, HTTP `206`) + `.webp` posters |
| **Auth & Security** | Custom token auth (`useAuthStore` storing `token` & `user`, verified via `auth.verifyToken`) — no Clerk, NextAuth, Supabase Auth, or Firebase markers observed client-side; `api.migxapp.com` serves CORS (`OPTIONS 204`) |
| **Media CDN & Hosting** | `https://cdn.migxapp.com` (`/avatars/*`, `/reels/*/v720.mp4`, `poster.webp`) · **Cloudflare** edge proxy/CDN (`server: cloudflare`, `cf-ray`, `zstd` HTML, `gzip` JS, no `x-vercel-id` header — self-hosted Node/container Next.js origin behind Cloudflare) |
| **PWA, Push & Analytics** | `/manifest.webmanifest` (`display: standalone`, `orientation: portrait`, `#FF5C7D` theme), `/sw.js` (`migx-static-v2` cache-first static / network-first navigations; bypasses `/socket.io`, `/trpc`, `/api`), **Cloudflare Web Analytics / RUM** (`beacon.min.js`, `/cdn-cgi/rum`). No Web Push VAPID / FCM / Sentry / GA observed |
| **Mobile Apps** | Linked on `/login`: **Google Play** (`com.migx.app`) & **Apple TestFlight** (`nxEv9Ym3`); no Capacitor/Flutter/React Native markers in web bundles (`assetlinks.json` / `apple-app-site-association` return `404`) |
| **Known Observed Limit** | Large `GET` tRPC batches (25+ batched procedures) triggered `HTTP 413` from the API/CDN followed by `HTTP 401` and client sign-out |

> **Client-side blind spots on `migxapp.com`:** Server language/runtime behind `api.migxapp.com`, database engine (Postgres/MySQL/Redis), object storage provider behind `cdn.migxapp.com`, Zod schemas, and private admin internals are server-side and cannot be observed from browser bundles.

### B. `mig33` (`mig33` v1.0.0-beta.39) Stack Comparison

| Layer | `mig33` (`mig33`) Current Stack |
| :--- | :--- |
| **Backend & DB** | Node.js + Express (`server.js`) + **SQLite** via `better-sqlite3` (`data/mig33.db`, `src/db.js`) + REST APIs (`/api/*`) + `jsonwebtoken` + `bcrypt` + `nodemailer` |
| **Realtime Engine** | **Socket.IO** (`src/socket.js`, `src/realtime.js`) with 160-event ring buffer (`syncSeq`, `room:rejoin`, `room:sync`), single-session device lock, DM-only typing, 5,000-bot 24/7 engine (`src/bot.js`, `src/chatbots.js`) |
| **Web Client & Admin** | Zero-build Vanilla ES Modules SPA (`public/index.html`, `public/js/*`, `public/css/style.css` — 5,079 lines) + dedicated Super Admin Console (`public/admin.html`, `public/js/admin-app.js`, `public/css/admin.css`) + Service Worker (`public/sw.js`) |
| **Mobile App** | Native **Flutter Android APK** (`mobile_app/`, auto-versioned build `#39`, `flutter_local_notifications ^20.1.0`, local push notifications, `socket_io_client`, distributed at `/api/releases/download/latest`) |

---

## 2. Full CSS Design Language & Stylesheet

### A. Measured Shell & Layout Geometry (`migxapp.com`)
- **Desktop (`1280×800`) 3-Column Layout:**
  - Top bar: `1280×56px` (`--topbar-h: 3.5rem`)
  - Left navigation aside: `224×720px` (`x: 12, y: 68`)
  - Center `<main>` column: `712px` wide (`x: 248, y: 68`)
  - Right `Friends and chats` aside: `296px` wide (`x: 972, y: 68`), `12px` gutters
  - Floating bottom-right chatroom/DM dock frames (`16px` radius) + `Group chats` launcher pill
- **Compact / Reels Viewport (`817×776`):**
  - Top overlay header: `817×112px` with floating pill tab strip (`781×40px` at `y: 52`)
  - Full-bleed vertical reel `<article>`: `817×723px`
  - Fixed bottom navigation bar: `817×53px` (`y: 723`)

### B. Complete Copy-Paste CSS Design System Sheet (Tokens + Core Surfaces + Presets)
*(Adapt `[data-accent="blue"]` as the default `mig33` accent if keeping `mig33` Blue primary while adopting MigX tokens & components.)*

```css
/* ==========================================================================
   Design Language Stylesheet (Extracted from MigX + Adapted Tokens)
   ========================================================================== */
:root {
  /* Fonts */
  --font-sans: var(--font-geist-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-mono: var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace;

  /* Typography Scale & Rhythm */
  --text-xs: 0.75rem;      /* 12px */
  --text-sm: 0.875rem;     /* 14px */
  --text-base: 1rem;       /* 16px */
  --text-lg: 1.125rem;     /* 18px */
  --text-xl: 1.25rem;      /* 20px */
  --text-2xl: 1.5rem;      /* 24px */
  --text-3xl: 1.875rem;    /* 30px */
  --tracking-tight: -0.025em;
  --tracking-widest: 0.1em;
  --leading-tight: 1.25;
  --leading-snug: 1.375;
  --leading-normal: 1.5;
  --leading-relaxed: 1.625;

  /* Layout & Spacing */
  --topbar-h: 3.5rem;      /* 56px */
  --gutter: 12px;
  --spacing: 0.25rem;

  /* Light Surfaces & Neutrals */
  --page: #f2f4f8;
  --background: var(--page);
  --capsule: #ffffff;
  --card: var(--capsule);
  --popover: var(--capsule);
  --raised: #f1f3f7;
  --secondary: var(--raised);
  --sidebar-accent: var(--raised);
  --field: #eef1f5;
  --input: var(--field);
  --muted: var(--field);
  --field-strong: #e5e9f0;
  --hairline: #eceef2;
  --sidebar-border: var(--hairline);
  --border: #e3e7ee;
  --foreground: #111827;
  --secondary-foreground: #1f2937;
  --muted-foreground: #5b6475;
  --idle-icon: #6b7a90;
  --card-outline: rgba(15, 23, 42, 0.06);

  /* Semantic & Presence */
  --destructive: #e5484d;
  --destructive-foreground: #ffffff;
  --success: #16a34a;
  --warning: #d97706;
  --badge: #ef4444;
  --online: #22c55e;
  --away: #f59e0b;
  --busy: #ef4444;
  --offline: #a3adbd;

  /* Default Brand Accent (Rose/Pink) */
  --brand-1: #ff5c7d;
  --brand-2: #f92756;
  --brand-3: #d81f5a;
  --brand: #f92756;
  --brand-gradient: linear-gradient(165deg, var(--brand-1) 0%, var(--brand-2) 60%, var(--brand-3) 100%);
  --primary: var(--brand);
  --primary-foreground: #ffffff;
  --info: var(--brand);
  --accent: color-mix(in oklab, var(--brand) 10%, var(--capsule));

  /* Radii */
  --radius: 0.75rem;         /* 12px */
  --radius-md: calc(var(--radius) - 2px);
  --radius-field-px: 14px;
  --radius-pill-px: 14px;
  --radius-card-px: 18px;
  --radius-capsule-px: 22px;
  --radius-dock-px: 16px;
  --radius-4xl: 2rem;

  /* Shadows (Light) */
  --capsule-shadow: 0 8px 22px #1428502e, 0 1px 3px #1428501a;
  --card-shadow: 0 4px 14px #1428500f, 0 1px 2px #1428500d;
  --pop-shadow: 0 12px 32px #1428502e, 0 2px 6px #14285014;
  --dock-shadow: 0 14px 34px #08102052, 0 2px 8px #0810202e;

  /* Motion */
  --ease-out-strong: cubic-bezier(.23, 1, .32, 1);
  --ease-in-out-strong: cubic-bezier(.77, 0, .175, 1);
  --ease-drawer-curve: cubic-bezier(.32, .72, 0, 1);
  --dur-press: .14s;
  --dur-quick: .15s;
  --dur-standard: .2s;
  --dur-emphasized: .26s;
  --dur-exit: .13s;
  --press-scale: .97;
}

/* Dark Theme */
.dark {
  --page: #0f141e;
  --capsule: #1d2433;
  --raised: #252e3f;
  --field: #262f40;
  --field-strong: #2e384b;
  --hairline: #2a3446;
  --border: #ffffff14;
  --foreground: #e5e7eb;
  --muted: #252e3f;
  --muted-foreground: #9aa5b8;
  --idle-icon: #94a0b5;
  --offline: #5d687c;
  --card-outline: #ffffff0f;

  --primary: color-mix(in oklab, var(--brand) 86%, white);
  --accent: color-mix(in oklab, var(--brand) 22%, var(--capsule));
  --destructive: #f26b6b;
  --success: #34d399;
  --warning: #fbbf24;

  --capsule-shadow: 0 8px 22px #0000006b, 0 1px 3px #0000004d;
  --card-shadow: none;
  --pop-shadow: 0 14px 36px #00000080, 0 2px 6px #00000059;
}

/* 5 Accent Presets */
:root[data-accent="blue"]   { --brand-1: #2c9bf0; --brand-2: #1e7fe0; --brand-3: #3a5bd9; --brand: #1e7fe0; }
:root[data-accent="orange"] { --brand-1: #ff7a49; --brand-2: #f16230; --brand-3: #e69634; --brand: #f16230; }
:root[data-accent="green"]  { --brand-1: #59b75c; --brand-2: #419d45; --brand-3: #3b955a; --brand: #419d45; }
:root[data-accent="purple"] { --brand-1: #ab2bc1; --brand-2: #8a23a8; --brand-3: #ab21aa; --brand: #8a23a8; }

/* Core Component Classes */
.surface-card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-card-px);
  box-shadow: var(--card-shadow);
}
.capsule {
  background: var(--capsule);
  border: 1px solid var(--border);
  border-radius: var(--radius-capsule-px);
  box-shadow: var(--capsule-shadow);
}
.dock-frame {
  background: var(--capsule);
  border: 1px solid var(--border);
  border-radius: var(--radius-dock-px);
  box-shadow: var(--dock-shadow);
}
.glass-control {
  background: rgba(15, 20, 30, 0.45);
  backdrop-filter: blur(12px);
  color: #ffffff;
}
.pressable {
  transition: transform var(--dur-press) var(--ease-out-strong), opacity var(--dur-quick);
}
.pressable:active { transform: scale(var(--press-scale)); }

/* Special Visual Effects */
.vip-name, .vip-shine {
  background: linear-gradient(90deg, #ff5c7d, #f59e0b, #22c55e, #2c9bf0, #ab2bc1, #ff5c7d);
  background-size: 200% auto;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: vipShine 4.8s linear infinite;
}
@keyframes vipShine { to { background-position: 200% center; } }

.room-mention-flash {
  animation: mentionFlash 4s ease-out;
}
@keyframes mentionFlash {
  0%, 25% { background-color: rgba(245, 158, 11, 0.24); }
  100% { background-color: transparent; }
}
```

> **Note on existing `mig33` stylesheet ([public/css/style.css](file:///Users/rawindhakal/Developments/mik33/public/css/style.css)):** `mig33` currently maintains both classic glossy cyan/orange tokens (`--brand: #189bd0`, `--brand-2: #f37714`) and v2 shell tokens (`--accent: #00a6e8`, `--v2-bg: #f3f5f8`, `html[data-theme="dark"] --v2-bg: #0f1623`).

---

## 3. One-by-One Feature Audit (All 20 Screens & Controls: MigX vs `mig33` Beta 39)

| # | Area / Route | MigX Features Observed | `mig33` (v1.0.0-beta.39) Status |
|---|---|---|---|
| **1** | **Global Shell & Multi-Chat Docks** | Desktop 3-col layout (top bar, left nav, right `Friends & chats` + `Online now` + `Live games` + bottom-right floating docks + `Group chats` button); Mobile curved top bar + floating pill tablist + bottom nav | **Partial:** Mobile-first curved header + horizontally scrollable open-room strip ([tabs.js](file:///Users/rawindhakal/Developments/mik33/public/js/tabs.js), [main_shell.dart](file:///Users/rawindhakal/Developments/mik33/mobile_app/lib/screens/main_shell.dart)); lacks Desktop 3-col rail + floating docks |
| **2** | **Reels (`/reels`)** | Full-bleed vertical video player, `For You` / `Following` / `Explore` / `LIVE` + `+` Create, `Tap for sound`, seek bar, `Follow`, `Like`, `Comments`, `Add to Favorites`, `Share`, `original sound` | **Partial:** Has short videos API (`src/videos.js`, `public/js/video.js`, `src/routes/extras.routes.js`), not yet a full-screen swipeable `/reels` feed + sound attribution |
| **3** | **Home & Stories (`/home`)** | `Your story` tray, event countdown banner, composer (`What's on your mind…`, `Add a photo`), `Feed` / `My posts` tabs, country/time, Like, Comment, Share | **Have (+ more):** Buzz social feed ([hub.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/hub.js), [buzz-card.js](file:///Users/rawindhakal/Developments/mik33/public/js/buzz-card.js)), 24h stories + stickers (`src/routes/stories.routes.js`), reactions, comments, repost, pin, photo post |
| **4** | **Friends (`/friends`)** | `Mail` / `Groups` / `Find people` shortcuts, username search, `Friends` / `Followers` / `Following` tabs | **Have:** Friends, requests, followers/following, block/unblock ([home.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/home.js), [social.routes.js](file:///Users/rawindhakal/Developments/mik33/src/routes/social.routes.js), [friends.routes.js](file:///Users/rawindhakal/Developments/mik33/src/routes/friends.routes.js)) |
| **5** | **Chatrooms (`/rooms`)** | 7 tabs (`For you`, `Voice`, `Games`, `Official`, `Countries`, `Popular`, `Mine`), live totals, `Jump back in`, `Friends here`, `Live games`, `Popular now`, voice count (`1 in voice`), level gates (`Lv 100+`), favorites | **Have (except Voice stage):** 6 discovery tabs, live `room:count`, starred rooms, official/country/game rooms (`Game Arena`, `Big Game`, `Lowcard 1–5`, `Cricket 1–10`, city rooms) ([rooms.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/rooms.js)) |
| **6** | **Live Video (`/live`)** | `Go live` flow + active host stream cards with viewer badges (`hls.js` / native HLS) | **Missing:** Dedicated live video streaming (`/live` HLS broadcast/watch) is not yet implemented |
| **7** | **Mail (`/mail`)** | Official `MigX Mail` inbox for team announcements/system notices + `Mark all read` | **Partial:** Has global `Announcements` ([announcements.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/announcements.js)) and `Notifications` system filter, not a dedicated `Mail` inbox |
| **8** | **Group Chats (`/groups`)** | Multi-member persistent group conversations list + `New group` | **Partial:** Private/public chatrooms exist + `home.js` modal (`Create New Group`), though not a dedicated persistent Group DM screen |
| **9** | **Peoples (`/peoples`)** | Role-segmented directory (`Staff`, `Super Admins`, `Admins`, `Head Mentors`, `Mentors`, `Merchants`) + `Follow` | **Have:** Role-grouped Peoples directory ([peoples.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/peoples.js)) |
| **10** | **Search (`/search`)** | Unified search combobox (`people`, `videos`, `sounds`, `hashtags`, `LIVE`, `posts`) | **Partial:** Per-section search (users in Friends, rooms in Rooms, help in Help), no single global multi-type search page |
| **11** | **Notifications (`/notifications`)** | `Mark all read` + 7 tabs (`All`, `Follow`, `Gifts`, `Transactions`, `Footprints`, `Posts`, `Other`) | **Have (+ more):** Notifications + Notification Settings + swipe-to-archive + `Archived` tab ([notifications.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/notifications.js)) |
| **12** | **Contests (`/contests`)** | `Live now` / `Upcoming` contest cards, countdowns, metric rules, linked room, top-3 prize pools & `Board` | **Removed by request** (`public/js/views/contests.js` left legacy/unmounted); tournament logic exists in [src/tournament.js](file:///Users/rawindhakal/Developments/mik33/src/tournament.js) & [tournament.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/tournament.js) |
| **13** | **Leaderboards (`/leaderboard`)** | 38+ boards (`Daily` / `Weekly` / `Monthly`) across overall chatrooms/gifts & per-game Players + Winners | **Have (simpler set):** Daily/Weekly/Monthly podium + category boards ([leaderboard.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/leaderboard.js)) |
| **14** | **Rewards (`/rewards`)** | Daily/Weekly/Monthly activity point meters (`Gifts`, `Games`, `Messages`, `Time online`, `Posts`, `App opens`, `Missions`), `Activity boards`, scoring guide | **Have:** Daily Rewards missions, 7-day streak, 1M daily progress bar (in Store & Drawer), Lucky Spin ([market.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/market.js)) |
| **15** | **Store (`/store`)** | `Avatar` (14 categories), `Frames` (20), `Bubbles` (12 entry/exit effects), `Gifts`, `Emotes` (15 packs), VIP status | **Have (+ custom stickers/collectibles):** Avatar Maker, Frames, Wardrobe, Emotes, Gifts + Custom Gift Images, Collectibles Marketplace (`extras.routes.js`), Entry Effects; lacks standalone `Bubbles` tab & animated rainbow VIP name |
| **16** | **Fun Zone / Game Lounge (`/fun-zone`)** | Provably-fair pre-committed Solo (9 games: Crash, HoT, Lucky Range, Mines, Plinko, Limbo, Chicken, Blackjack, Keno) + Multiplayer (Ludo, Carrom, 8 Ball Pool with escrow) | **Have Game Lounge ([lounge.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/lounge.js), [lounge_screen.dart](file:///Users/rawindhakal/Developments/mik33/mobile_app/lib/screens/lounge_screen.dart)):** Crash, Mines, HoT, Lucky Range, Blackjack, Keno (`funzone.routes.js`), Duels incl. Ludo & **Bagh-Chal**, Flappy, Brain games (Wordle, Trivia, Reaction); missing Plinko, Limbo, Chicken, Carrom, 8 Ball Pool |
| **17** | **Coins, MPIN & Lucky Draw (`/coins`)** | Balance, mandatory MPIN notice, Transfer, Spending stats, `Daily lucky draw` wheel, categorized transaction ledger (`All`/`In`/`Out`, `Load more`) | **Have:** Unlimited user-to-user transfer with mandatory MPIN ([transfer.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/transfer.js)), Wallet ([wallet.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/wallet.js)), Daily Lucky Spin |
| **18** | **Help (`/help`)** | `Contact support`, searchable 22 animated Game Guides (`All`/`Cards`/`Dice`/`Betting`/`Party`), 9 Topic Guides, Command Reference (9 scope filters) | **Have:** Help & Support with 3 tabs (`Help`, `Game guides`, `Commands`) ([help.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/help.js)) |
| **19** | **Settings & Verify (`/settings`)** | Account, `Verify profile` 6-step wizard, Privacy, **Calls** (`Who can call me`, `Hide IP` TURN relay), **Chat translation** (`Auto-translate` + target language), Appearance (theme + accents), Security (2FA, MPIN, SecQ, Password), Granular Notifications, Delete account | **Have (minus Calls, Verify removed on purpose):** Privacy, Appearance, Security (2FA, MPIN, SecQ, Password), Blocked Users, Notifications, Admin-synced Terms & Privacy ([legal.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/legal.js)), Per-chat Translate (`extras.routes.js`); no WebRTC Calls section |
| **20** | **Profile & Open Chat/DM Controls** | Profile hero toggle (`avatar`/`photo`), 9 stats, `Posts`/`Reels`/`Visitors`/`Badges`/`Achievements`; In-room `Voice 0/20` stage + seats, per-message `Translate`, `Voice message` recorder, `Send photo`, **Game Arena** `⋯` menu + `Fair round verified, open proof` modal (`webapp.migxapp.com/...`) | **Have Chat/Game Controls:** Welcome participants, DM-only typing, 12s sync buffer, **Game Arena** `⋯` menu (Your rooms, Live score, Everyone's bets, Rules, Sounds/Chat/4-color toggles), LowCard/Dice/TeenPatti/Cricket GUIs, photo/sticker/gift/reply/react/disappearing msgs; missing 20-seat WebRTC Voice stage, 1:1 Calls, Voice note recorder, and public Provably-Fair proof UI page |

### Unique Features Already in `mig33` v1.0.0-beta.39 (Not Visible on `migxapp.com`)
- **Native Flutter Android APK** with system push notifications & in-app APK release updater
- **5,000-Bot 24/7 Autonomous Simulation Engine** ([src/chatbots.js](file:///Users/rawindhakal/Developments/mik33/src/chatbots.js)) + per-game Admin Win-Rate sliders ([src/game-rates.js](file:///Users/rawindhakal/Developments/mik33/src/game-rates.js))
- **Nepali Cultural & Social Games:** **Bagh-Chal** multiplayer duel, **Wordle / Trivia Blitz / Reaction Race** ([src/routes/brain.routes.js](file:///Users/rawindhakal/Developments/mik33/src/routes/brain.routes.js)), **Flappy Bird**, **Confessions**, **Photo Challenge**, **Clans**, **Season Pass**, **Collectibles Marketplace**, **City Rooms**, **Disappearing Messages**, **Custom Sticker Maker**, and **Structured Audience/Ad Export**

---

## 4. Possible New Features Roadmap for `mig33`

### P0 — High-Impact Core Gaps
1. **Chatroom Voice Stage (`0 / 20` seats) + 1:1 WebRTC Calls (`Hide IP` TURN relay toggle):** Native browser & Flutter WebRTC mesh/SFU + Socket.IO signaling (`calls:signal`, `voice:join`, `voice:seat`) matching MigX's voice header & Settings privacy controls.
2. **Voice Message Recorder in Chat & DMs:** Hold-to-record Opus/AAC audio blob upload (`> 256kb` route mount in `server.js`) with inline waveform playback inside chatrooms and DMs.
3. **Public Provably-Fair Proof Modal & Route:** Surface the existing cryptographic hash/seed commitments in `mig33` Game Arena / Crash / Mines as a clickable *"Fair round verified — open proof"* modal & verification URL.
4. **Full-Screen `/reels` Tab:** Upgrade `src/videos.js` + [public/js/video.js](file:///Users/rawindhakal/Developments/mik33/public/js/video.js) into a vertical swipeable Reels feed (`For You`, `Following`, `Explore`, `Sounds`, hashtags, seek bar, favorite/save).

### P1 — Engagement, Polish & Monetization
5. **HLS Live Video Streaming (`/live`):** RTMP/WebRTC-to-HLS ingest (`hls.js` on web, `video_player` on Flutter) with host room overlay & gift showers.
6. **Desktop 3-Column Responsive Layout + Floating Docks:** On viewports `>= 1100px`, keep the compact mobile curved pill shell on narrow screens while rendering MigX's Left Navigation Rail + Center Column + Right `Friends & Live Games` Rail + bottom-right resizable floating chat docks.
7. **Chat Entry/Exit Bubbles + VIP Rainbow Shine:** Add a Store `Bubbles` tab (Gradient Pill, Sakura, Fire, Neon, Galaxy) for `.room-joined` banners and `.vip-shine` rainbow gradient styling.
8. **Global Unified Search View (`/search`):** Single search bar + tabbed results across `People`, `Rooms`, `Buzz Posts`, `Videos/Reels`, and `Hashtags`.
9. **New Game Additions:** Add `Plinko`, `Limbo`, `Chicken`, `Carrom Arena`, and `8 Ball Pool` to `Game Lounge` (`funzone.routes.js` + [lounge_screen.dart](file:///Users/rawindhakal/Developments/mik33/mobile_app/lib/screens/lounge_screen.dart)).

### P2 — Structural / Backend Upgrades
10. **Granular 38-Board Leaderboards:** Expand [src/routes/community.routes.js](file:///Users/rawindhakal/Developments/mik33/src/routes/community.routes.js) leaderboards to expose per-game *Players* and *Winners* sub-boards (`Dice`, `LowCard`, `Teen Patti`, `Cricket`, `Crash`, `Mines`, `Ludo`, `Bagh-Chal`).
11. **Multi-User Group Chats + Official Mail Inbox:** Dedicated inbox screen for official admin announcements (`Mig33 Mail`) and persistent multi-user group DM threads.

---

## 5. Technical Parts & `mig33` Admin Access Pages, RBAC & Files

> **Important boundary:** Third-party `migxapp.com` admin pages or backend source files are private and were **not** inspected. Everything below documents **your own `mig33` application** in `/Users/rawindhakal/Developments/mik33`.

### A. Admin Access URLs & Files
| File / Route | Purpose |
| :--- | :--- |
| `GET /admin` & `GET /admin/*` | Mounted in [server.js](file:///Users/rawindhakal/Developments/mik33/server.js#L112); serves [public/admin.html](file:///Users/rawindhakal/Developments/mik33/public/admin.html) |
| [public/admin.html](file:///Users/rawindhakal/Developments/mik33/public/admin.html) | Full Super Admin dashboard HTML shell (21 sidebar navigation tabs, search bar, theme switcher, modal root) |
| [public/js/admin-app.js](file:///Users/rawindhakal/Developments/mik33/public/js/admin-app.js) | Complete Super Admin SPA logic (~168 KB) handling all 21 views, uploaders, live metrics, bot commands & permission matrix |
| [public/css/admin.css](file:///Users/rawindhakal/Developments/mik33/public/css/admin.css) | Dedicated light/dark Super Admin stylesheet (`~29.9 KB`) |
| [public/js/views/admin.js](file:///Users/rawindhakal/Developments/mik33/public/js/views/admin.js) | Legacy/embedded admin tab helper view inside main SPA (`~15.7 KB`) |
| [src/routes/admin.routes.js](file:///Users/rawindhakal/Developments/mik33/src/routes/admin.routes.js) | Main `/api/admin/*` router (60+ endpoints; guarded by `authRequired` + `panelOnly` + granular `requirePerm(...)`) |
| [src/routes/releases.routes.js](file:///Users/rawindhakal/Developments/mik33/src/routes/releases.routes.js) | Mounted at `/api/releases` & `/api/admin/releases` (APK release upload, activation, deletion, download) |
| [src/perms.js](file:///Users/rawindhakal/Developments/mik33/src/perms.js) | 6-tier role hierarchy (`user < moderator < staff < admin < platform_admin < super_admin`) + 23-permission RBAC matrix |

### B. Who Can Access `/admin` & RBAC Permissions ([src/perms.js](file:///Users/rawindhakal/Developments/mik33/src/perms.js))
- **`PANEL_ROLES` (`panelOnly` middleware):** Only `platform_admin` and `super_admin` can open `/admin` or call `/api/admin/*` (except `superAdminOnly` for `/role-permissions`). `moderator`, `staff`, and `admin` retain in-app moderation capabilities without full admin panel API access unless explicitly promoted.
- **`super_admin`:** Bypasses every permission check (`can()` always returns `true`).
- **23 Configurable Permissions:**
  - *Chatrooms:* `chat.enter_any`, `chat.bypass_capacity`, `chat.stealth`, `chat.moderate`
  - *Direct Messages:* `dm.anyone`, `dm.review`
  - *Credits:* `credits.unlimited`
  - *Admin Panel:* `panel.view`, `users.manage`, `users.ban`, `users.xp`, `users.credit`, `rooms.manage`, `rooms.edit`, `content.moderate`, `gifts.manage`, `games.manage`, `broadcast`, `bots.manage`, `legal.edit`, `settings.edit`, `audience.export`, `releases.manage`

### C. All 21 Super Admin Panel Pages ([public/admin.html](file:///Users/rawindhakal/Developments/mik33/public/admin.html#L60-L92))
1. **Dashboard:** `Analytics & Overview` (`overview`)
2. **Social & Community:** `Users & Roles` (`users`), `Audience & Ad Data` (`audience`), `Chatrooms` (`rooms`), `Bot Army (24/7)` (`bots`), `Buzz & Social Feed` (`buzz`), `Game Lounge` (`lounge`), `Reported Content` (`reports`), `Live Chat Logs` (`messages`)
3. **Economy & Games:** `Games & Game Arena` (`games`), `Virtual Gifts Catalog` (`gifts`), `Rewards & Coin Drops` (`rewards`), `Credit Ledger` (`accounting`)
4. **Moderation & Ops:** `Bans & Mutes` (`moderation`), `Announcements` (`announcements`), `Broadcast Center` (`broadcast`), `Role Access` (`roles`), `Badges & Colours` (`badges`), `Audit & Activity` (`audit`)
5. **System:** `Releases & APK Builds` (`releases`), `Platform Settings` (`settings`), `Terms & Privacy` (`legal`), `System Health` (`system`)

### D. Complete Admin API Endpoint Reference (`/api/admin/*`)
- **Permissions & Overview:** `GET /me-permissions`, `GET/PUT /role-permissions`, `GET /stats`, `GET /search`, `GET /activity`, `GET /audit`, `GET /system`
- **Users & Audience Intelligence:** `GET /users`, `GET /users/:id/dossier`, `POST /users`, `PATCH /users/:id`, `DELETE /users/:id`, `POST /users/:id/{kick-session,ban,role,password,xp,level,credit}`, `POST /bulk-credit`, `GET /credit-history`, `GET /audience`, `GET /audience/export`
- **Rooms, Messages & Moderation:** `GET/POST /rooms`, `PATCH/DELETE /rooms/:id`, `GET /messages`, `DELETE /messages/:id`, `POST /messages/purge`, `GET /moderation`, `POST /moderation/unmute`, `GET /reports`, `POST /reports/:id/resolve`
- **Social Feed, Lounge & Broadcasts:** `GET/POST /buzz`, `DELETE /buzz/:id`, `GET /lounge`, `POST /lounge/confessions/:id`, `GET/POST /announcements`, `PATCH/DELETE /announcements/:id`, `POST /broadcast`
- **Games, Gifts & Economy:** `GET /games`, `PATCH /games/win-rates`, `POST /games/royale-control`, `POST /games/:roomId/stop`, `GET/POST /gifts`, `POST /gifts/upload-image`, `GET/PUT /gift-colors`, `PATCH/DELETE /gifts/:code`, `GET /rewards-stats`
- **Bot Army (5,000 Bots):** `GET/POST /bots`, `PATCH/DELETE /bots/:id`, `PATCH /bots/config`, `POST /bots/:id/say`, `POST /bots/{room-enter,room-remove,send-text,flood,flood-stop,play-game,send-gift,convo,bulk}`
- **Settings, Legal & Releases:** `GET/PATCH /settings`, `GET/PUT /email-settings`, `POST /email-test`, `PUT /role-styles/:tier`, `GET/PATCH /legal`, `GET /releases/`, `POST /releases/upload`, `PATCH /releases/:id/activate`, `DELETE /releases/:id`

### E. Upload Size Overrides & Entry Mounts ([server.js](file:///Users/rawindhakal/Developments/mik33/server.js#L53-L109))
- **Elevated JSON/Binary Limits:** `/api/users/me/avatar-upload` (`2.5mb`), `/api/admin/gifts/upload-image` (`3mb`), `/api/uploads` (`3mb`), `/api/extras/stickers` (`3mb`), `/api/extras/video` (`10mb` raw), `/api/admin/role-styles` (`1mb`), default JSON (`256kb`).
- **All Public API Routers:** `/api/releases`, `/api/auth`, `/api/users`, `/api/rooms`, `/api/messages`, `/api/friends`, `/api/credits`, `/api/store`, `/api/buzz`, `/api/social`, `/api/community`, `/api/engage`, `/api/extras`, `/api/brain`, `/api/funzone`, `/api/stories`.
