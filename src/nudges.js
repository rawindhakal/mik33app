// Bringing people back: "someone you follow is live", and now and then a new post they are likely to
// enjoy while the app is closed. Both can be switched off by the person and by the admin, and the
// post suggestions back off when nobody answers them.
import { db, getSetting } from './db.js';
import { pushAlert } from './alerts.js';
import { isOnline } from './realtime.js';
import { pushConfigured } from './push.js';

db.exec(`
CREATE TABLE IF NOT EXISTS post_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL,
  alert_id INTEGER,
  sent_at INTEGER NOT NULL,
  UNIQUE(user_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_post_suggestions_user ON post_suggestions(user_id, sent_at);`);

const HOUR = 3600_000;
const number = (key, def) => { const n = Number(getSetting(key, '')); return getSetting(key, '') !== '' && Number.isFinite(n) ? n : def; };
export const nudgeSettings = () => ({
  live: getSetting('notify_live', '1') !== '0',
  posts: getSetting('suggest_posts', '1') !== '0',
  perDay: Math.max(1, Math.min(4, number('suggest_per_day', 2))),
  idleHours: Math.max(1, Math.min(72, number('suggest_idle_hours', 6))),
});
export const suggestionStats = () => db.prepare(`SELECT COUNT(*) AS sent, COALESCE(SUM(a.is_read = 1), 0) AS opened
  FROM post_suggestions s LEFT JOIN alerts a ON a.id = s.alert_id WHERE s.sent_at > ?`).get(Date.now() - 7 * 24 * HOUR);

const snippet = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80);

// --- Live ---------------------------------------------------------------------------------------
const announced = new Map(); // host -> when their followers were last told
/** Tell a host's followers and friends. At most once every 3 hours per host. */
export function announceLive(hostId, live) {
  if (!nudgeSettings().live) return 0;
  if (Date.now() - (announced.get(hostId) || 0) < 3 * HOUR) return 0;
  announced.set(hostId, Date.now());
  const host = db.prepare('SELECT username, shadow_muted FROM users WHERE id = ?').get(hostId);
  if (!host || host.shadow_muted) return 0;
  const fans = db.prepare(`
    SELECT u.id FROM users u WHERE u.is_bot = 0 AND u.is_banned = 0 AND u.id != @me
      AND (EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.followee_id = @me)
        OR EXISTS (SELECT 1 FROM friendships fr WHERE fr.status = 'accepted' AND ((fr.requester_id = u.id AND fr.addressee_id = @me) OR (fr.requester_id = @me AND fr.addressee_id = u.id))))
      AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = u.id AND b.blocked_user_id = @me) OR (b.user_id = @me AND b.blocked_user_id = u.id))
      AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.user_id = u.id AND m.muted_user_id = @me)
    LIMIT 2000`).all({ me: hostId });
  const message = `🔴 @${host.username} is live${live.title ? `: ${live.title}` : ' now'}`;
  // A few at a time, so a popular host does not stall the server.
  const next = (i) => {
    for (const f of fans.slice(i, i + 50)) pushAlert(f.id, 'live_started', { fromId: hostId, fromName: host.username, liveId: live.id, message });
    if (i + 50 < fans.length) setImmediate(next, i + 50);
  };
  next(0);
  return fans.length;
}

// --- Posts you may like ---------------------------------------------------------------------------
/** The hour where this person is; Nepal time when their zone is unknown. */
function localHour(zone, now) {
  for (const timeZone of [zone, 'Asia/Kathmandu']) {
    try { return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hour12: false }).format(now)) % 24; } catch { /* unknown zone */ }
  }
  return 12;
}

// The best unseen public (or followed) post of the last two days for one person.
function pickPost(userId) {
  return db.prepare(`
    SELECT b.id, b.actor_id AS authorId, u.username AS author, b.title, b.headline, b.detail,
      (CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = @me AND f.followee_id = b.actor_id) THEN 40 ELSE 0 END)
      + (CASE WHEN EXISTS (SELECT 1 FROM friendships fr WHERE fr.status = 'accepted' AND ((fr.requester_id = @me AND fr.addressee_id = b.actor_id) OR (fr.requester_id = b.actor_id AND fr.addressee_id = @me))) THEN 20 ELSE 0 END)
      + MIN(40, 8 * (SELECT COUNT(*) FROM buzz_likes l JOIN buzz_feed p ON p.id = l.buzz_id WHERE l.user_id = @me AND p.actor_id = b.actor_id))
      + MIN(20, 10 * (SELECT COUNT(*) FROM buzz_comments c JOIN buzz_feed p ON p.id = c.buzz_id WHERE c.user_id = @me AND p.actor_id = b.actor_id))
      + MIN(40, 2 * b.likes + 3 * (SELECT COUNT(*) FROM buzz_comments c WHERE c.buzz_id = b.id))
      + (CASE WHEN b.image_url != '' OR b.video_url != '' THEN 5 ELSE 0 END)
      - (julianday('now') - julianday(b.created_at)) * 12 AS score
    FROM buzz_feed b JOIN users u ON u.id = b.actor_id
    WHERE b.kind = 'post' AND b.hidden = 0 AND u.is_banned = 0 AND u.shadow_muted = 0 AND b.actor_id != @me
      AND b.created_at > datetime('now', '-48 hours')
      AND (COALESCE(b.audience, '') IN ('', 'public')
        OR (b.audience = 'followers' AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = @me AND f.followee_id = b.actor_id)))
      AND NOT EXISTS (SELECT 1 FROM content_reports r WHERE r.kind = 'post' AND r.target_id = b.id AND r.status = 'open')
      AND NOT EXISTS (SELECT 1 FROM post_suggestions s WHERE s.user_id = @me AND s.post_id = b.id)
      AND NOT EXISTS (SELECT 1 FROM buzz_views v WHERE v.buzz_id = b.id AND v.user_id = @me)
      AND NOT EXISTS (SELECT 1 FROM buzz_likes l WHERE l.buzz_id = b.id AND l.user_id = @me)
      AND NOT EXISTS (SELECT 1 FROM buzz_hidden h WHERE h.buzz_id = b.id AND h.user_id = @me)
      AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.user_id = @me AND m.muted_user_id = b.actor_id)
      AND NOT EXISTS (SELECT 1 FROM user_blocks x WHERE (x.user_id = @me AND x.blocked_user_id = b.actor_id) OR (x.user_id = b.actor_id AND x.blocked_user_id = @me))
    ORDER BY score DESC, b.id DESC LIMIT 1`).get({ me: userId });
}

/** One pass over everyone who is away. `ready` is only passed by tests. */
export function suggestPosts({ now = Date.now(), ready = pushConfigured() } = {}) {
  const cfg = nudgeSettings();
  if (!cfg.posts || !ready) return 0;
  const people = db.prepare(`
    SELECT u.id, u.geo_timezone AS zone, CAST(strftime('%s', COALESCE(NULLIF(u.last_seen, ''), u.created_at)) AS INTEGER) * 1000 AS seen, p.notif_json AS prefs
    FROM users u LEFT JOIN user_preferences p ON p.user_id = u.id
    WHERE u.is_bot = 0 AND u.is_banned = 0 AND EXISTS (SELECT 1 FROM push_tokens t WHERE t.user_id = u.id)
      AND COALESCE(NULLIF(u.last_seen, ''), u.created_at) < datetime(@cut / 1000, 'unixepoch')
      AND COALESCE(NULLIF(u.last_seen, ''), u.created_at) > datetime(@gone / 1000, 'unixepoch')`)
    .all({ cut: now - cfg.idleHours * HOUR, gone: now - 30 * 24 * HOUR });
  let sent = 0;
  for (const person of people) {
    if (sent >= 300) break; // the rest get their turn on the next pass
    if (isOnline(person.id)) continue;
    let prefs = {};
    try { prefs = JSON.parse(person.prefs || '{}'); } catch { /* defaults */ }
    if (prefs.push_enabled === false || prefs.post_suggestions === false) continue;
    const hour = localHour(person.zone, now);
    if (hour < 9 || hour >= 21) continue;
    const past = db.prepare('SELECT sent_at FROM post_suggestions WHERE user_id = ? AND sent_at > ? ORDER BY sent_at DESC').all(person.id, now - 30 * 24 * HOUR).map((r) => r.sent_at);
    // Six in a row without coming back: slow down to one every three days.
    const ignored = past.filter((at) => at > person.seen).length >= 6;
    if (past[0] && now - past[0] < (ignored ? 72 : 5) * HOUR) continue;
    if (past.filter((at) => now - at < 24 * HOUR).length >= cfg.perDay) continue;
    const post = pickPost(person.id);
    if (!post) continue;
    const words = snippet(post.title || post.headline || post.detail);
    const alert = pushAlert(person.id, 'post_suggestion', { buzzId: post.id, fromId: post.authorId, fromName: post.author, message: `@${post.author} posted${words ? `: ${words}` : ' something new'}` });
    db.prepare('INSERT OR IGNORE INTO post_suggestions (user_id, post_id, alert_id, sent_at) VALUES (?, ?, ?, ?)').run(person.id, post.id, alert?.id || null, now);
    sent++;
  }
  return sent;
}

export function startNudgeJobs() {
  setInterval(() => { try { suggestPosts(); } catch (e) { console.error('[engage]', e.message); } }, 15 * 60_000).unref();
}
