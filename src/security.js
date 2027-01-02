// Production security layer: headers (HSTS/CSP/COOP), strict CORS,
// sliding-window HTTP & Socket.IO rate limiters with automatic memory pruning,
// and strict avatar/input sanitizers.

// --- Strict CORS allowlist --------------------------------------------------
const DEFAULT_ORIGINS = [
  'https://mig33app.com',
  'https://www.mig33app.com',
  'https://mik33.s3vya.tech', // old domain, kept so installed apps keep working
  'http://localhost:3100',
  'http://127.0.0.1:3100',
  'http://localhost:3210',
];
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : DEFAULT_ORIGINS)
    .map((s) => s.trim())
    .filter(Boolean)
);

export function isAllowedOrigin(origin) {
  if (!origin) return true; // same-origin non-CORS requests / curl / native webviews
  return ALLOWED_ORIGINS.has(origin);
}

// --- Security headers middleware --------------------------------------------
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(self), camera=(self), payment=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' https: data:",
      "connect-src 'self' ws: wss: https://fcm.googleapis.com https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com https://www.googleapis.com",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'self'",
    ].join('; ')
  );
  next();
}

// --- Sliding-window HTTP Rate Limiter (bounded memory, auto-pruned) ---------
const limiterStores = [];

export function createRateLimiter({ windowMs, max, keyFn, message = 'Too many requests, please slow down.' }) {
  const hits = new Map(); // key -> { count, resetAt }
  limiterStores.push(hits);

  return (req, res, next) => {
    const now = Date.now();
    const key = keyFn ? keyFn(req) : (req.ip || req.socket?.remoteAddress || 'unknown');
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count++;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({ error: message, retryAfter: retrySec });
    }
    next();
  };
}

// Prune expired buckets every 60s so memory stays flat under attack/high load.
setInterval(() => {
  const now = Date.now();
  for (const store of limiterStores) {
    for (const [k, v] of store.entries()) {
      if (v.resetAt <= now) store.delete(k);
    }
  }
}, 60000).unref();

export const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_MAX) || 20,
  message: 'Too many authentication attempts. Try again in a few minutes.',
});

export const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 240,
});

export const writeLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 45,
  keyFn: (req) => `u:${req.user?.id || req.ip}`,
  message: 'Action rate limit reached — please wait a moment.',
});

// --- Socket.IO per-socket rate limiter --------------------------------------
const socketBuckets = new Map(); // `${socketId}:${bucket}` -> { count, resetAt }

export function allowSocketEvent(socketId, bucket, max, windowMs) {
  const now = Date.now();
  const key = `${socketId}:${bucket}`;
  let b = socketBuckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs };
    socketBuckets.set(key, b);
  }
  b.count++;
  return b.count <= max;
}

export function clearSocketBuckets(socketId) {
  const prefix = `${socketId}:`;
  for (const key of socketBuckets.keys()) {
    if (key.startsWith(prefix)) socketBuckets.delete(key);
  }
}

// --- Strict Avatar Schema & URL Sanitizer -----------------------------------
const ALLOWED_AVATAR_TYPES = new Set(['initials', 'emoji', 'mascot', 'chibi', 'persona', 'image']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_ID_RE = /^[a-z0-9_]{1,24}$/i;

export function sanitizeAvatar(raw, _canUseCustomImage = true) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Invalid avatar format' };
  const type = String(raw.type || '');
  if (!ALLOWED_AVATAR_TYPES.has(type)) return { error: 'Unsupported avatar type' };

  if (type === 'image') {
    const urlStr = String(raw.value || '').trim();
    // Only allow locally uploaded gallery/camera avatar paths served by mivoo.
    if (/^\/uploads\/avatars\/[a-zA-Z0-9._-]{4,80}$/.test(urlStr)) {
      return { value: { type: 'image', value: urlStr } };
    }
    return { error: 'Use Upload Photo (Gallery or Camera) to set a profile photo' };
  }

  const bg = HEX_COLOR_RE.test(String(raw.bg || '')) ? String(raw.bg) : '#189bd0';

  if (type === 'mascot') return { value: { type: 'mascot', value: 'mikbot', bg } };
  if (type === 'initials') return { value: { type: 'initials', value: String(raw.value || 'M3').slice(0, 2).toUpperCase(), bg } };
  if (type === 'emoji') return { value: { type: 'emoji', value: String(raw.value || '😀').slice(0, 8), bg } };

  if (type === 'persona') {
    const clean = { type: 'persona' };
    for (const f of ['skin', 'face', 'hair', 'hairColor', 'eyes', 'brows', 'mouth', 'beard', 'glasses', 'hat', 'top', 'topColor', 'pal', 'bg']) {
      const v = String(raw[f] || '');
      if (SAFE_ID_RE.test(v)) clean[f] = v;
    }
    return { value: clean };
  }

  // Chibi layered avatar (older app versions) — whitelist every field strictly.
  const fields = ['gender', 'skin', 'eyes', 'brows', 'nose', 'mouth', 'hair', 'top', 'bottom', 'shoes', 'outfit', 'acc', 'scene'];
  const clean = { type: 'chibi' };
  for (const f of fields) {
    const v = String(raw[f] || '');
    if (SAFE_ID_RE.test(v)) clean[f] = v;
  }
  return { value: clean };
}
