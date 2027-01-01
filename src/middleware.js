import { blockedByMaintenance } from './switches.js';
import { verifyToken, getUserById, isTokenRevoked, isSessionEnded } from './auth.js';
import { authSettings, smtpReady } from './mailer.js';

// True when the platform makes email verification compulsory and this account hasn't done it yet.
export function mustVerifyEmail(user) {
  if (!user || user.is_bot || user.email_verified) return false;
  return authSettings().require_email_verification === '1' && smtpReady();
}

// Pull the bearer token from the Authorization header (or ?token= for sockets).
function extractToken(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7);
  return req.query?.token || null;
}

export function authRequired(req, res, next) {
  const token = extractToken(req);
  const payload = token && verifyToken(token);
  if (!payload) return res.status(401).json({ error: 'Authentication required' });

  const user = getUserById(payload.id);
  if (!user) return res.status(401).json({ error: 'User no longer exists' });
  if (isTokenRevoked(payload, user)) return res.status(401).json({ error: 'Session expired — please log in again' });
  if (isSessionEnded(payload.sid, user.id)) {
    return res.status(401).json({
      error: 'You were signed out. Please log in again.',
      code: 'SESSION_REPLACED',
    });
  }
  if (user.is_banned) {
    return res.status(403).json({ error: 'You are banned', reason: user.ban_reason });
  }
  if (mustVerifyEmail(user) && !String(req.originalUrl || '').startsWith('/api/auth/')) {
    return res.status(403).json({ error: 'Please verify your email to continue', code: 'EMAIL_UNVERIFIED' });
  }
  const closed = blockedByMaintenance(user);
  if (closed && !/^\/api\/(auth|admin|app)\b/.test(String(req.originalUrl || ''))) {
    return res.status(503).json({ error: closed, code: 'MAINTENANCE' });
  }
  req.user = user;
  req.sessionId = payload.sid || '';
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

export const superAdminOnly = requireRole('super_admin');
export const adminOnly = requireRole('admin', 'platform_admin', 'super_admin');
export const staffOnly = requireRole('moderator', 'staff', 'admin', 'platform_admin', 'super_admin');
