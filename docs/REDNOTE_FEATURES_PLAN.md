# mig33 × RedNote: Full Feature and Implementation Plan

Goal: turn the Buzz feed from a "latest posts" list into a discovery product like RedNote (Xiaohongshu): search, topics, saves, rich notes and a two-column visual feed. mig33's chat, rooms and gifts are the differentiator.

Contents
1. How mig33 and RedNote can be connected
2. Feature ranking (what to copy)
3. What mig33 already has
4. Feed and post design (RedNote-style UI)
5. Phase 1: Tags, search, topics and trending
6. Phase 2: Collections (save to board)
7. Phase 3: Notes format and the grid feed
8. Phase 4: Comments upgrade and "For You" ranking
9. Phase 5: mig33 differentiators
10. Phase 6: Later
11. Cross-cutting requirements
12. Build order, sizing and open decisions

---

## 1. How mig33 and RedNote can be connected

| Option | What it does | Effort | Notes |
|---|---|---|---|
| Share-out | A "Share to RedNote" button on posts and rooms (system share sheet or copied caption plus image) | Low | No API approval needed |
| Link previews in chat | Pasting a RedNote link in a room or DM shows a card (cover, title, author) | Low | Read public Open Graph tags only. No scraping |
| Public landing pages | `mig33app.com/p/:id` pages for public posts and rooms with Open Graph tags and an "Open in app" banner | Low to medium | Makes mig33 content shareable anywhere. The PWA install prompt helps conversion |
| Official integration | Xiaohongshu open platform share SDK or login | High | Needs partner approval and mostly targets China. Do not plan around it |

Do not scrape RedNote or auto-post to it. That breaks their terms and gets accounts banned.

---

## 2. Feature ranking (what to copy)

### Tier 1: build first
| # | Feature | Why |
|---|---|---|
| 1 | Hashtags, topics and search | RedNote's core. People search it like Google. Drives discovery |
| 2 | Save to Collections | Saves are the strongest quality signal and a retention loop |
| 3 | Notes: carousel with title and cover, shown in a two-column grid | RedNote's content format and its look |
| 4 | Comments with likes, replies and a pinned creator reply | Comments act as a second search surface |
| 5 | Interest-based feed (For You, Following, Nearby) | Personalised discovery |

### Tier 2: mig33 differentiators
| # | Feature | Why |
|---|---|---|
| 6 | Tag-to-chatroom link ("Join the #skincare room") | RedNote's group chats are weak. Chat is mig33's strength |
| 7 | Creator tipping and gifts on notes | mig33 already has a credits and gift economy |
| 8 | Location tags and a Nearby feed | RedNote is heavily used for place discovery |
| 9 | Short video notes | Costly, so after the image format works |

### Tier 3: later
Creator dashboard (views, saves, shares), drafts and scheduled posts, live rooms, shopping and product tags, AI caption and tag suggestions.

RedNote grew mainly through search-led discovery and trust in real user reviews, not only the feed algorithm. So tags, search, saves and comments matter more than video or live.

---

## 3. What mig33 already has

| Area | Current state | Where |
|---|---|---|
| Posts | `buzz_feed` (kind `post`): `detail` text, `images_json` multi-photo, `audience`, `repost_of`, `pinned` | `src/db.js:245`, `src/social.js` |
| Comments | `buzz_comments` with `parent_id` threads, `buzz_comment_likes` | `src/db.js:479`, `src/social.js` |
| Reactions, tips, reports, mutes, follows | All exist | `src/social.js`, `src/buzz.js` |
| Hashtags | Tappable `#tag` text and a `?tag=` filter that does `detail LIKE '%#tag%'` plus a regex post-filter. No tag table, no index, no tag page, no trending | `src/buzz.js:296`, `public/js/social-ui.js:9`, `mobile_app/lib/widgets/buzz_social.dart:26` |
| Feed filters | `all`, `photos`, `following`, `friends` | `src/buzz.js:276` |
| Feed UI | A vertical list of post cards | `public/js/views/hub.js`, `public/js/buzz-card.js`, `mobile_app/lib/widgets/buzz_post_card.dart` |
| Carousel | Photo carousel with counter and dots exists | `buzz-card.js:43`, `buzz_post_card.dart:210` |
| Rooms | `rooms` table (name, slug, description, icon, capacity, is_private) | `src/db.js:39` |
| Location | `users.geo_city`, `geo_country_code`, `geo_lat`, `geo_lng` | `src/db.js:393+` |
| Clients | Web (`public/js`, vanilla modules) and Flutter (`mobile_app/lib`) | |
| Stack | Express, better-sqlite3 (SQLite 3.51, FTS5 available), socket.io. A Postgres migration exists (`scripts/pg-schema.sql`, `scripts/migrate-sqlite-to-pg.mjs`) | |

Every phase must ship on both clients (web and Flutter) and keep `scripts/pg-schema.sql` in step with any new table.

---

## 4. Feed and post design (RedNote-style UI)

### 4.1 Feed screen layout

```
[ Following | Explore | Nearby ]        search icon     <- top tabs, Explore default
[ All  #skincare  #travel  #food ... ]                  <- scrolling topic chips (from trending tags)
[ Stories row (slim) ]                                   <- keep Add Story and BuzzBeam, but compact
+-----------+ +-----------+
|  cover    | |  cover    |   <- two columns, staggered heights
|  (3:4)    | |  (1:1)    |
| Title 2ln | | Title     |
| avatar name  like 12 | | avatar name  like 3 |
+-----------+ +-----------+
```

- Two-column staggered (masonry) grid replaces the long vertical list.
- Card anatomy: cover image, title (max 2 lines), small avatar, author name, like count. No reaction bar or comment preview on the card. Those move to the detail page.
- Cover aspect ratio comes from the first photo, clamped to 3:4, 1:1 or 4:3 so no card gets too tall or too wide.
- Text-only posts get a coloured card with the title or first lines as the cover, so they fit the grid.
- Pull to refresh and infinite scroll (the API already supports `before=` paging).
- Loading skeletons use fixed-ratio grey boxes so nothing jumps while images load.
- Keep a "list view" toggle for users who prefer the old feed.

### 4.2 Post detail page (opens on card tap)

- Full-width swipeable image carousel with a counter (`1/5`). Reuse the existing carousel code.
- Title, text with tappable `#tags` and `@mentions`, then date and place.
- Comments below the post (threaded, sortable, creator reply pinned).
- Fixed bottom bar: "Say something..." input, like, save, comment count, share.
- Double-tap the image to like.
- mig33 extras stay here: tip/gift button, long-press reactions, "Join #tag room".

### 4.3 Tabs

- Following: posts from people you follow (today's `following` filter).
- Explore: ranked "For You" feed (Phase 4). Until then, newest public posts.
- Nearby: by the author's city (Phase 5).

### 4.4 Look and feel

- Clean white background (and a dark-mode equivalent), 6 to 8 px gaps, 8 to 12 px rounded corners.
- Use mig33's existing theme colours for the accent. Do not copy RedNote's red or logo, because that is their brand.
- Small, quiet text. The image is the hero.

### 4.5 Technical needs for the grid

| Area | Change |
|---|---|
| Backend | Store image width and height at upload so each card can be sized before the image loads (otherwise the grid jumps). Add `title` and `cover_index` to `buzz_feed`. Add a lightweight grid response (`GET /buzz?layout=grid`) with only cover, title, author and counts |
| Web | New `public/js/buzz-grid.js`: 2-column flex layout, each new card goes into the shorter column. No library needed. New detail view |
| Flutter | Add the `flutter_staggered_grid_view` package. New `feed_grid_screen.dart` and a detail screen based on `buzz_post_card.dart` |
| Compatibility | Old posts without a title or image size fall back to the first line of text and the image's natural ratio |

The image-size change is the first step. Without it the grid feels broken.

---

## 5. Phase 1: Tags, search, topics and trending (ship first)

### 5.1 Data model

Put it in a new `src/discover.js` that follows the `social.js` pattern (`CREATE TABLE IF NOT EXISTS` plus `ensureColumn`).

```sql
CREATE TABLE IF NOT EXISTS tags (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL UNIQUE,        -- lowercase, normalized, no '#'
  display    TEXT NOT NULL,               -- first-seen casing
  post_count INTEGER NOT NULL DEFAULT 0,
  is_banned  INTEGER NOT NULL DEFAULT 0,  -- moderation
  room_id    INTEGER REFERENCES rooms(id) ON DELETE SET NULL,  -- Phase 5 link
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS post_tags (
  buzz_id INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (buzz_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_post_tags_tag ON post_tags(tag_id, buzz_id DESC);

-- Full-text search over post text (external-content FTS5 keeps one copy of the text)
CREATE VIRTUAL TABLE IF NOT EXISTS buzz_fts USING fts5(
  detail, content='buzz_feed', content_rowid='id', tokenize='unicode61 remove_diacritics 2'
);
-- plus triggers that keep buzz_fts in step with buzz_feed insert, update (detail) and delete
```

Notes:
- `unicode61` works for Latin scripts. For CJK or Devanagari, add a `LIKE` fallback when FTS returns nothing. Decide after checking what languages users post in.
- Index only `kind='post'` rows. Gift, game and level rows are noise.
- Search results must pass the same `visibilitySql(viewer)` as the feed. This is the most important security rule in the phase.

### 5.2 Backend

New `src/discover.js` and `src/routes/discover.routes.js`, mounted at `/api/discover`.

| Endpoint | Purpose |
|---|---|
| `GET /discover/search?q=&type=posts|tags|people|rooms&before=` | Unified search. Posts use FTS5 plus `visibilitySql`. Tags use prefix match. People match username or display name (exclude banned and blocked). Rooms match public rooms only |
| `GET /discover/suggest?q=` | Typeahead: top 5 tags, 3 people, 3 rooms |
| `GET /discover/trending?window=24h` | Trending tags (see 5.3) |
| `GET /discover/tag/:name` | Tag header: display, post count, trending rank, linked room, follow state |
| `GET /buzz?tag=` | Keep the route, but replace the `LIKE` plus regex scan with a join on `post_tags` |

Changes in `src/buzz.js`:
- `extractTags(text)`: same Unicode rule the clients use (`#[\p{L}\p{N}_]{2,30}`), lowercase, dedupe, max 10 per post.
- `createPost`, `editPost`, `repost`: sync `post_tags` and `tags.post_count` in one transaction. On edit, diff old and new tags.
- `dropPost`: `ON DELETE CASCADE` removes `post_tags`; decrement `post_count` (or recompute nightly).
- Backfill: one-off and idempotent, guarded by a `getSetting('tags_backfilled')` flag like the existing `buzz_reactions_migrated` pattern. Scan existing posts, fill `post_tags`, then run `INSERT INTO buzz_fts(buzz_fts) VALUES('rebuild')`.
- Moderation: banned tags are skipped on insert and hidden from search and trending. Add "ban tag" to `admin.routes.js` with an `admin_audit_logs` entry.
- Rate-limit search with the limiter in `security.js`. Clients debounce typeahead by 250 ms.

### 5.3 Trending score

Compute in SQL and cache for 5 minutes in memory.

```
score = (posts in last 24h) * 3 + (distinct authors in last 24h) * 2 + (reactions + comments on those posts)
        / (1 + posts in the previous 24h * 0.5)     -- favour rising tags, not permanently large ones
```

Require at least 3 distinct authors so one person cannot spam a tag into the list. Exclude banned tags.

### 5.4 Web client (`public/js`)

- New `views/discover.js`: debounced search box, recent searches (localStorage), trending tags, suggested rooms, result tabs (Posts, Tags, People, Rooms).
- Search icon in the Buzz header (`views/hub.js`).
- Tag page: reuse the `feedTag` filter in `hub.js`, but add a header (name, count, later "Join room") and a shareable URL (`#/tag/name`).
- Composer: `#` autocomplete showing existing tags with counts.
- `social-ui.js` already linkifies `#tag`. Route `onTag` to the tag page.

### 5.5 Flutter client (`mobile_app/lib`)

- `api_service.dart`: `search`, `suggest`, `trending`, `tagInfo`.
- New `screens/discover_screen.dart` and `tag_screen.dart`.
- `buzz_social.dart` `LinkedText.onTag` is already wired. Point it at `TagScreen`.
- `#` suggestions in the post composer.

### 5.6 Tests

- Server: tag extraction (unicode, dedupe, limits), edit diffing, backfill idempotence, visibility (a `private` or `friends` post never appears in another user's search or tag page), banned tag hidden, blocked and muted authors hidden.
- Flutter: parsing tests for new models in `mobile_app/test`.
- Manual: Android emulator with `scripts/android-emulator.sh`.

### 5.7 Exit criteria

Search returns correct, permission-safe results in about 100 ms on production DB size. Tag pages open from any `#tag`. Trending shows at least 5 plausible tags. `GET /buzz` latency is unchanged (measure before and after).

---

## 6. Phase 2: Collections (save to board)

### Data
```sql
CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_private INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, name)
);
CREATE TABLE IF NOT EXISTS collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  buzz_id INTEGER NOT NULL REFERENCES buzz_feed(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (collection_id, buzz_id)
);
-- ensureColumn('buzz_feed', 'save_count', 'save_count INTEGER DEFAULT 0');
```

### API
`GET/POST /collections`, `PATCH/DELETE /collections/:id`, `POST/DELETE /collections/:id/items/:buzzId`, `POST /buzz/:id/save` (one tap into a default "Saved" collection), `GET /collections/:id/items`.

### Rules
- A saved post that later becomes invisible to the viewer (author goes private, blocks them, deletes it) is hidden at read time with the same `visibleBuzz` check. It is not removed from the collection.
- `save_count` is returned in `hydrateMany` next to the other counts.
- Saves feed Phase 4 ranking. The author gets an alert at milestones (10, 50, 100 saves) through `pushAlert`.

### Clients
Bookmark button on the post card and detail page (web `buzz-card.js`, Flutter `buzz_post_card.dart`), long-press to pick a collection, a "Saved" section on the profile (private to me), a collection detail page.

---

## 7. Phase 3: Notes format and the grid feed

- Columns via `ensureColumn` on `buzz_feed`: `title TEXT DEFAULT ''` (max 40 chars), `cover_index INTEGER DEFAULT 0`, and image dimensions stored with the images (for example `images_meta` JSON with width and height per image).
- `createPost`: accept `title`. Allow a title plus images without long text. Keep the existing 2-character rule for plain posts. Raise `MAX_PHOTOS` only if upload and storage limits allow.
- Build the grid feed and detail page from section 4.
- Image-first composer: reorder photos, pick the cover, title field, tag suggestions. Reuse the photo editor (`photo_editor.dart`, `public/js/photo.js`).
- Old posts without a title render in the grid with the first line of text as the title.
- Roll out in two steps: add the grid as an opt-in toggle first, then make it the Explore default once it is stable.

---

## 8. Phase 4: Comments upgrade and "For You" ranking

- Pinned creator reply and an "Author" badge: `buzz_comments.pinned`; only the post author can pin one comment.
- Comment sort: Top (likes) or Newest. `buzz_comment_likes` already exists.
- Ranking (`filter=foryou`): score = recency decay + reactions + comments x 2 + saves x 3 + shares x 3, minus muted and blocked authors, with a small boost for tags and authors the viewer has engaged with (tags of posts they reacted to or saved). Start rule-based and measurable. Do not add ML yet.
- Keep `all` (chronological) as an option so nothing existing changes.
- Tabs: Following, Explore (For You), Nearby.

---

## 9. Phase 5: mig33 differentiators

1. Tag-to-room link. `tags.room_id` is added in Phase 1. A tag page shows "Join #skincare room". A room can be created on demand when a tag passes a threshold (for example 20 posts and 5 authors), owned by the official account and moderated by the tag's top posters. Reuse the room creation code in `rooms.routes.js`.
2. Tips on notes. Already built (`buzz_tips`). Surface it better on the grid card and add "top supporters" on the post.
3. Nearby feed. Filter by the author's `geo_city` or `geo_country_code`, never exact coordinates. Posts get an optional place label (`buzz_feed.place`) that the author chooses. Do not auto-attach location.
4. Share and public pages. `/p/:id` landing pages with Open Graph tags and an "Open in app" banner. A Share button that uses the Web Share API or the Android share sheet.
5. Creator insights (author only): views, reactions, saves, shares, top tags, follower growth. Needs a cheap `buzz_views` counter, deduped per user per day.

---

## 10. Phase 6: Later

Short video notes (the `video_url` column exists, but video sharing is switched off in `createPost`, so enabling it needs transcoding and storage decisions first), live rooms, product tags, AI caption and tag suggestions, drafts and scheduled posts.

---

## 11. Cross-cutting requirements

- Privacy and safety: every new read path goes through `visibleBuzz` or `visibilitySql`. Add a regression test per path. Blocked and muted users are excluded from search, suggestions and trending shown to that viewer.
- Moderation: ban tag, remove from trending, report tag (reuse `content_reports` with `kind='tag'`), admin UI in `admin-app.js`. Rate-limit tag creation per user per day to stop tag spam.
- Performance: every hot query needs an index (listed above). Check with `EXPLAIN QUERY PLAN`. SQLite WAL is already on. If the Postgres migration goes live, port FTS to `tsvector` with a GIN index and mirror every table in `scripts/pg-schema.sql`.
- Migrations: additive only (`CREATE TABLE IF NOT EXISTS`, `ensureColumn`). Backfills are idempotent and guarded by `getSetting` flags. Back up `mig33.db` before the first deploy of each phase.
- Analytics: log searches with no results, tag page views, saves per post and share clicks (via `telemetry.js`) so Phase 4 ranking has data.
- Release: one release per phase via `npm run release`, with a `CHANGELOG.md` entry. Commit and push every step. The repo is public, so commit no secrets and never commit `mig33.db`.
- Brand: do not copy RedNote's logo, name or red colour. Copy the interaction patterns only.
- Both clients: web and Flutter ship together for each phase, or the feature is hidden on the client that lacks it.

---

## 12. Build order, sizing and open decisions

| Order | Phase | Scope | Size |
|---|---|---|---|
| 1 | Phase 1 | Tags table, FTS, search API, trending, Discover and tag pages (web and Flutter) | About 1.5 to 2 weeks |
| 2 | Phase 3 (part) | Image dimensions, title and cover, grid feed, detail page, composer | About 1 week |
| 3 | Phase 2 | Collections | About 3 to 4 days |
| 4 | Phase 4 | Comment pinning, For You ranking | About 3 to 4 days |
| 5 | Phase 5 | Tag rooms, Nearby, share pages, insights | 1 to 2 weeks, shippable piece by piece |

Phase 1 and the grid feed can also run in the other order if the visual redesign matters more to you than search. Collections need the new post card and detail page, so they follow the grid.

### Open decisions
1. Which languages do users post in (English only, or also Nepali, Hindi, CJK)? This decides the search tokenizer and the fallback.
2. Is production still SQLite, or has the Postgres move happened? This decides FTS5 versus `tsvector`.
3. Should Discover be a new bottom tab, or a search icon inside Buzz?
4. Should notes allow more photos than the current `MAX_PHOTOS`?
5. Which should ship first: the visual grid feed or tags and search?
