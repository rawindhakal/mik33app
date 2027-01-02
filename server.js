import { dropLapsedFrames } from './src/routes/store.routes.js';
import { specialMembers } from './src/roles.js';
import { extrasRouter, sweepExpired } from './src/routes/extras.routes.js';
import { migrateXpCurve, migrateXpPace } from './src/leveling.js';
import express from 'express';
import { roleStyles } from './src/role-styles.js';
import compression from 'compression';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

import { config } from './src/config.js';
import { db } from './src/db.js';
import { seed } from './src/seed.js';
import { setIo } from './src/realtime.js';
import { registerSocketHandlers } from './src/socket.js';
import { bootContinuousGames } from './src/games.js';
import { bootChatBots } from './src/chatbots.js';
import { securityHeaders, apiLimiter, writeLimiter, isAllowedOrigin } from './src/security.js';
import { authRequired } from './src/middleware.js';
import { featureGate } from './src/switches.js';
import { opsRouter } from './src/routes/ops.routes.js';
import { startOpsJobs, noteServerError } from './src/platform.js';
import { startNudgeJobs } from './src/nudges.js';
import { saveImage, removePhoto } from './src/uploads.js';
import { storiesRouter, pruneStories } from './src/routes/stories.routes.js';
import { eventJobs } from './src/events.js';
import { eventsRouter } from './src/routes/events.routes.js';

import { authRouter } from './src/routes/auth.routes.js';
import { beamRouter } from './src/routes/beam.routes.js';
import { usersRouter } from './src/routes/users.routes.js';
import { roomsRouter } from './src/routes/rooms.routes.js';
import { messagesRouter } from './src/routes/messages.routes.js';
import { adminRouter } from './src/routes/admin.routes.js';
import { friendsRouter } from './src/routes/friends.routes.js';
import { creditsRouter } from './src/routes/credits.routes.js';
import { storeRouter } from './src/routes/store.routes.js';
import { buzzRouter } from './src/routes/buzz.routes.js';
import { socialRouter } from './src/routes/social.routes.js';
import { discoverRouter } from './src/routes/discover.routes.js';
import { placesRouter } from './src/routes/places.routes.js';
import { whatsappRouter } from './src/routes/whatsapp.routes.js';
import { syncOfficialFollows } from './src/social.js';
import { engageRouter } from './src/routes/engage.routes.js';
import { brainRouter } from './src/routes/brain.routes.js';
import { funzoneRouter } from './src/routes/funzone.routes.js';
import { hourlyEngageJobs } from './src/engage.js';
import { communityRouter } from './src/routes/community.routes.js';
import { pushRouter } from './src/routes/push.routes.js';
import { releasesRouter, adminReleasesRouter, syncVersionJsonToDb, getCurrentReleasePayload } from './src/routes/releases.routes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

seed();
syncOfficialFollows();
syncVersionJsonToDb();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(securityHeaders);
app.use(compression({ threshold: 1024 }));
app.use('/api/users/me/avatar-upload', express.json({ limit: '2.5mb' }));
app.use('/api/admin/gifts/upload-image', express.json({ limit: '3mb' }));
app.use('/api/uploads', express.json({ limit: '3mb' }));
app.use('/api/extras/stickers', express.json({ limit: '3mb' }));
app.use('/api/extras/video', express.raw({ type: () => true, limit: '10mb' }));
app.use('/api/admin/role-styles', express.json({ limit: '1mb' }));
app.use('/api/whatsapp/webhook', express.raw({ type: () => true, limit: '256kb' }));
app.use(express.json({ limit: '256kb' }));

// --- REST API ---------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  const rel = getCurrentReleasePayload();
  res.json({
    ok: true,
    name: 'mivoo',
    version: rel.version,
    channel: rel.channel,
    buildNumber: rel.buildNumber,
    uptimeSec: Math.floor(process.uptime()),
  });
});

app.get('/api/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.json(getCurrentReleasePayload());
});

app.get('/api/role-styles', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.json({ styles: roleStyles(), members: specialMembers() });
});

// Direct APK downloads & admin APK uploads (before rate limiter / 256kb JSON body cap)
app.use('/api/releases', releasesRouter);
app.use('/api/admin/releases', adminReleasesRouter);

app.use('/api', apiLimiter);
app.use('/api', featureGate);
app.use('/api', opsRouter);
app.post('/api/uploads/image', authRequired, writeLimiter, (req, res) => {
  const out = saveImage(req.user.id, req.body?.data);
  if (out.error) return res.status(400).json(out);
  res.json(out);
});
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/rooms', roomsRouter);
app.use('/api/messages', messagesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/friends', friendsRouter);
app.use('/api/credits', creditsRouter);
app.use('/api/store', storeRouter);
app.use('/api/buzz', buzzRouter);
app.use('/api/social', socialRouter);
app.use('/api/discover', discoverRouter);
app.use('/api/places', placesRouter);
app.use('/api/whatsapp', whatsappRouter);
app.use('/api/community', communityRouter);
app.use('/api/engage', engageRouter);
app.use('/api/extras', extrasRouter);
app.use('/api/brain', brainRouter);
app.use('/api/funzone', funzoneRouter);
app.use('/api/stories', storiesRouter);
app.use('/api/beam', beamRouter);
app.use('/api/push', pushRouter);
app.use('/api/events', eventsRouter);

// Count failures so the team hears about a bad patch.
app.use((err, _req, _res, next) => { noteServerError(); next(err); });

// --- Separated Standalone Super Admin Panel (/admin) ------------------------
app.get(['/admin', '/admin/*'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(join(__dirname, 'public', 'admin.html'));
});

// --- Public post pages: /p/:id has Open Graph tags so a shared link previews well, then opens the app on that post.
import { publicPostPage } from './src/discover.js';
import { publicProfilePage } from './src/public-profile.js';
app.get('/p/:id', (req, res) => {
  const html = publicPostPage(Number(req.params.id), `${req.protocol}://${req.get('host')}`);
  res.status(html ? 200 : 404).setHeader('Cache-Control', 'public, max-age=300').type('html').send(html || '<!doctype html><meta charset="utf-8"><title>mivoo</title><p>This post is not available. <a href="/">Open mivoo</a></p>');
});

// Public profiles: anyone can look, and is asked to log in after a few seconds.
setInterval(dropLapsedFrames, 10 * 60000).unref();

app.get('/u/:username', (req, res) => {
  const { status, html } = publicProfilePage(req.params.username, `${req.protocol}://${req.get('host')}`);
  res.status(status).setHeader('Cache-Control', 'no-cache').type('html').send(html);
});

// A shared event link opens the app on that event.
app.get('/e/:id', (req, res) => res.redirect(`/?event=${Number(req.params.id) || 0}`));

// --- Static PWA with tuned caching ------------------------------------------
// Built-in gift art ships with the code but uses the gift-image URL the apps already accept.
app.use('/uploads/gifts', express.static(join(__dirname, 'public', 'img', 'gifts'), { maxAge: '7d' }));
app.use(
  express.static(join(__dirname, 'public'), {
    etag: true,
    lastModified: true,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html') || filePath.endsWith('.js') || filePath.endsWith('.css')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
    },
  })
);

// A missing upload is missing, not the app's home page.
app.use('/uploads', (req, res) => res.sendStatus(404));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(join(__dirname, 'public', 'index.html'));
});

// --- HTTP + Socket.IO -------------------------------------------------------
const server = createServer(app);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

const io = new Server(server, {
  cors: {
    origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
  pingInterval: 25000,
  pingTimeout: 60000,
  maxHttpBufferSize: 16384,
  perMessageDeflate: false, // saves substantial CPU & RAM per WebSocket at high concurrency
});

// Optional multi-node horizontal scale hook: set REDIS_URL + install @socket.io/redis-adapter + redis.
if (config.redisUrl) {
  try {
    const [{ createAdapter }, { createClient }] = await Promise.all([
      import('@socket.io/redis-adapter'),
      import('redis'),
    ]);
    const pubClient = createClient({ url: config.redisUrl });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    console.log('  🔌 Socket.IO Redis adapter connected for multi-node scaling');
  } catch (err) {
    console.warn('  ⚠️ REDIS_URL set, but Redis adapter could not start:', err.message);
  }
}

setIo(io);
registerSocketHandlers(io);
bootContinuousGames();
bootChatBots();
startOpsJobs();
startNudgeJobs();

function pruneRoomHistory() {
  // Only messages written since history was introduced expire; older rows are left alone.
  const old = "created_at >= '2026-12-10' AND created_at < datetime('now','-30 days') AND room_id IN (SELECT id FROM rooms WHERE slug NOT LIKE 'dm-%')";
  for (const m of db.prepare(`SELECT image_url FROM messages WHERE image_url != '' AND ${old} AND image_url NOT IN (SELECT image_url FROM buzz_feed UNION SELECT image_url FROM stories)`).all()) removePhoto(m.image_url);
  db.prepare(`DELETE FROM messages WHERE ${old}`).run();
}
pruneRoomHistory();
setInterval(pruneRoomHistory, 6 * 3600 * 1000).unref();

// Expired stories, event reminders and ticket-sale payouts.
function hourlyJobs() {
  try { pruneStories(); eventJobs(); hourlyEngageJobs(); } catch (e) { console.error('[jobs]', e.message); }
}
hourlyJobs();
setInterval(hourlyJobs, 3600 * 1000).unref();
// The Lucky Draw closes on the minute, not on the hour.
setInterval(() => { try { hourlyEngageJobs(); } catch {} }, 30 * 1000).unref();
try { migrateXpCurve(); migrateXpPace(); } catch (e) { console.error('xp curve migration failed', e.message); }
setInterval(() => { try { sweepExpired(); } catch {} }, 10 * 1000).unref();

server.listen(config.port, () => {
  console.log(`\n  ⚡ mivoo running at http://localhost:${config.port}`);
  console.log(`  🛡️ Super Admin Panel at http://localhost:${config.port}/admin\n`);
});

// --- Graceful Shutdown ------------------------------------------------------
function shutdown(signal) {
  console.log(`\n  ${signal} received — shutting down mivoo cleanly...`);
  io.close(() => {
    server.close(() => {
      try { db.close(); } catch {}
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
