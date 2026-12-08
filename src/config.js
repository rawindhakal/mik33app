// Central configuration. In production set these via environment variables.
const isProd = process.env.NODE_ENV === 'production';
const jwtSecret = process.env.JWT_SECRET || 'mig33-dev-secret-change-me';

if (isProd && (jwtSecret === 'mig33-dev-secret-change-me' || jwtSecret.length < 32)) {
  throw new Error('FATAL: Set a strong JWT_SECRET (>= 32 chars) in production!');
}

export const config = {
  isProd,
  port: Number(process.env.PORT) || 3100,
  jwtSecret,
  tokenTtl: '7d',
  dbFile: process.env.DB_FILE || 'mik33.db',
  redisUrl: process.env.REDIS_URL || '',

  // Default platform administrator, created on first boot if absent.
  defaultAdmin: {
    username: process.env.ADMIN_USER || 'admin',
    email: process.env.ADMIN_EMAIL || 'admin@mik33.local',
    password: process.env.ADMIN_PASS || 'admin1234',
  },
};
