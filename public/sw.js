// mivoo service worker — app-shell caching for offline launch.
const CACHE = 'mig33-v228';
const SHELL = [
  '/',
  '/index.html',
  '/js/safety-ui.js',
  '/css/style.css',
  '/css/modern.css',
  '/css/live.css',
  '/js/live.js',
  '/js/icons.js',
  '/js/onboarding.js', '/js/find-contacts.js',
  '/js/camera.js',
  '/js/fx.js',
  '/js/stickers.js',
  '/js/spin-wheel.js',
  '/js/emojis.js',
  '/js/celebrate.js',
  '/badges/admin.svg', '/badges/ambassador.svg', '/badges/bot.svg', '/badges/country_admin.svg', '/badges/country_mod.svg', '/badges/founder.svg', '/badges/game_master.svg', '/badges/merchant.svg', '/badges/merchant_manager.svg', '/badges/moderator.svg', '/badges/new_user.svg', '/badges/platform_admin.svg', '/badges/room_mod.svg', '/badges/room_owner.svg', '/badges/staff.svg', '/badges/super_admin.svg', '/badges/support.svg', '/badges/user.svg', '/badges/verified.svg', '/badges/vip.svg', '/badges/vip_plus.svg',
  '/js/emoji-index.js',
  '/js/classic-emoji-index.js',
  '/js/level-mascot.js',
  '/js/profile-sections.js',
  '/js/back.js',
  '/js/avatar-parts.js',
  '/sounds/mig_card.wav',
  '/sounds/mig_win.wav',
  '/sounds/mig_start.wav',
  '/sounds/mig_turn.wav',
  '/sounds/mig_tick.wav',
  '/sounds/mig_lose.wav',
  '/sounds/mig_dice.wav',
  '/sounds/mig_bat.wav',
  '/sounds/mig_six.wav',
  '/sounds/mig_out.wav',
  '/sounds/mig_jackpot.wav',
  '/sounds/mig_message.wav',
  '/sounds/mig_notify.wav',
  '/css/ui.css',
  '/css/aurora.css', '/css/migx.css', '/css/zokko.css', '/fonts/SpaceGrotesk.ttf', '/fonts/PlusJakartaSans.ttf', '/fonts/JetBrainsMono.ttf',
  '/js/views/wallet.js',
  '/js/photo.js',
  '/js/banner.js',
  '/js/stories.js',
  '/js/views/events.js',
  '/js/mapview.js',
  '/js/event-card.js', '/js/story-studio.js', '/js/story-art.js',
  '/js/comments.js',
  '/js/views/peoples.js',
  '/js/app.js',
  '/js/api.js',
  '/js/ui.js', '/js/roles-list.js',
  '/js/theme.js',
  '/js/tabs.js',
  '/js/countries.js',
  '/js/avatar-maker.js',
  '/js/avatar-svg.js',
  '/js/emoticons.js',
  '/js/room-game-ui.js',
  '/js/views/hub.js',
  '/js/views/home.js',
  '/js/views/rooms.js',
  '/js/views/chat.js',
  '/js/views/funzone.js',
  '/js/views/lounge.js',
  '/js/lounge-games.js',
  '/js/chat-extras.js',
  '/js/video.js',
  '/js/profile-extras.js',
  '/js/views/market.js',
  '/js/views/leaderboard.js',
  '/js/views/profile.js',
  '/js/views/notifications.js',
  '/js/views/nearby.js',
  '/js/views/usermodal.js',
  '/manifest.json',
  '/favicon.ico',
  '/icons/logo.png',
  '/js/features.js',
  '/js/public-profile.js',
  '/css/public-profile.css',
  '/icons/logo-dark.png',
  '/icons/badge-96.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Never cache API or socket traffic — always go to the network.
  // Other sites (map tiles) load directly: fetching them from here would be blocked by the page's security policy.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/socket.io')) return;
  if (e.request.method !== 'GET') return;

  // Network-first for HTML/CSS/JS so UI updates appear immediately, falling back to cache offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});


// ── Push (Firebase Cloud Messaging data messages): show a notification even when the app is closed.
self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch { p = {}; }
  const d = p.data || p.notification || {};
  const title = d.title || p.notification?.title || 'mivoo';
  const body = d.body || p.notification?.body || 'You have a new notification';
  e.waitUntil(self.registration.showNotification(title, {
    body, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', tag: d.tag || undefined, renotify: !!d.tag,
    data: { roomId: d.roomId || '', dm: d.dm || '', type: d.type || '', buzzId: d.buzzId || '', liveId: d.liveId || '' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const target = d.liveId ? `live:${d.liveId}` : d.buzzId ? `post:${d.buzzId}` : '';
  const url = target ? `/?open=${encodeURIComponent(target)}` : '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    // An open app is told where to go without being reloaded.
    for (const c of list) { if ('focus' in c && !c.url.includes('/admin')) { if (target) c.postMessage({ open: target }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
