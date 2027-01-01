import { deviceIdOf } from './switches.js';
import { db } from './db.js';
import { ageFromDob } from './auth.js';

const memGeoCache = new Map();

export function extractClientIp(req) {
  const cf = req.headers?.['cf-connecting-ip'];
  const xff = req.headers?.['x-forwarded-for'];
  const xri = req.headers?.['x-real-ip'];
  let raw =
    (typeof cf === 'string' && cf.trim()) ||
    (typeof xff === 'string' && xff.split(',')[0].trim()) ||
    (typeof xri === 'string' && xri.trim()) ||
    req.ip ||
    req.socket?.remoteAddress ||
    '';
  raw = String(raw).trim();
  if (raw.startsWith('::ffff:')) raw = raw.slice(7);
  if (raw === '::1') raw = '127.0.0.1';
  return raw.slice(0, 64);
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (/^(10\.|192\.168\.|127\.|169\.254\.|fc|fd|fe80)/i.test(ip)) return true;
  const m = ip.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  return false;
}

// People who decline analytics send `analytics: false`: only what sign-in security needs is kept.
const OPTIONAL_META = ['deviceModel', 'model', 'screenRes', 'language', 'timezone', 'referrer', 'utmSource', 'utm_source', 'utmMedium', 'utm_medium', 'utmCampaign', 'utm_campaign', 'lat', 'lon', 'locationName'];
export function consentedMeta(meta) {
  const m = meta && typeof meta === 'object' ? { ...meta } : {};
  if (m.analytics === false) for (const k of OPTIONAL_META) delete m[k];
  return m;
}

export function parseDeviceInfo(req, meta = {}) {
  const ua = String(req.headers?.['user-agent'] || '').slice(0, 320);
  const m = consentedMeta(meta);
  const declined = m.analytics === false;
  const clientPlatform = String(m.platform || m.deviceType || '').trim().toLowerCase();

  let deviceType = 'Desktop Web';
  let deviceOs = String(m.os || '').trim().slice(0, 60);
  let browser = String(m.browser || '').trim().slice(0, 50);
  let deviceModel = String(m.deviceModel || m.model || '').trim().slice(0, 80);
  const appVersion = String(m.appVersion || '').trim().slice(0, 40);
  const screenRes = String(m.screenRes || '').trim().slice(0, 32);
  const language = String(
    m.language ||
      (!declined && typeof req.headers?.['accept-language'] === 'string'
        ? req.headers['accept-language'].split(',')[0].trim()
        : '')
  ).slice(0, 32);
  const timezone = String(m.timezone || '').trim().slice(0, 64);
  const referrer = String(m.referrer || (!declined && req.headers?.referer) || '').trim().slice(0, 240);
  const utmSource = String(m.utmSource || m.utm_source || '').trim().slice(0, 80);
  const utmMedium = String(m.utmMedium || m.utm_medium || '').trim().slice(0, 80);
  const utmCampaign = String(m.utmCampaign || m.utm_campaign || '').trim().slice(0, 120);

  if (clientPlatform === 'android' || /dart\/|mig33_android/i.test(ua)) {
    deviceType = 'Android App';
    if (!browser) browser = 'mig33 Android App';
    if (!deviceOs) deviceOs = 'Android';
  } else if (clientPlatform === 'ios') {
    deviceType = 'iOS App';
    if (!browser) browser = 'mig33 iOS App';
    if (!deviceOs) deviceOs = 'iOS';
  } else if (/ipad|tablet/i.test(ua)) {
    deviceType = 'Tablet Web';
  } else if (/mobi|android|iphone|ipod/i.test(ua)) {
    deviceType = 'Mobile Web';
  }

  if (!deviceOs) {
    if (/android\s*([0-9._]+)?/i.test(ua)) {
      const ver = ua.match(/android\s*([0-9._]+)/i)?.[1] || '';
      deviceOs = ver ? `Android ${ver}` : 'Android';
    } else if (/iphone os\s*([0-9_]+)|cpu os\s*([0-9_]+)/i.test(ua)) {
      const ver = (ua.match(/(?:iphone|cpu) os\s*([0-9_]+)/i)?.[1] || '').replace(/_/g, '.');
      deviceOs = ver ? `iOS ${ver}` : 'iOS';
    } else if (/mac os x\s*([0-9_]+)?/i.test(ua)) {
      deviceOs = 'macOS';
    } else if (/windows nt/i.test(ua)) {
      deviceOs = 'Windows';
    } else if (/linux/i.test(ua)) {
      deviceOs = 'Linux';
    } else {
      deviceOs = 'Unknown OS';
    }
  }

  if (!browser) {
    if (/edg\//i.test(ua)) browser = 'Edge';
    else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
    else if (/firefox\//i.test(ua)) browser = 'Firefox';
    else if (/chrome\//i.test(ua)) browser = 'Chrome';
    else if (/safari\//i.test(ua)) browser = 'Safari';
    else browser = 'Web Browser';
  }

  if (!deviceModel && /android/i.test(ua)) {
    const mm = ua.match(/Android [^;]+;\s*([^;)]+?)(?:\s+Build\/|[;)])/i);
    if (mm?.[1]) deviceModel = mm[1].trim().slice(0, 80);
  } else if (!deviceModel && /iphone/i.test(ua)) {
    deviceModel = 'iPhone';
  } else if (!deviceModel && /ipad/i.test(ua)) {
    deviceModel = 'iPad';
  }

  const deviceLabel = [deviceType, deviceModel || browser, deviceOs]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 120);

  return {
    ua,
    deviceType,
    deviceOs,
    browser,
    deviceModel,
    appVersion,
    screenRes,
    language,
    timezone,
    referrer,
    utmSource,
    utmMedium,
    utmCampaign,
    deviceLabel,
  };
}

export async function fetchIpGeo(ip) {
  if (!ip || isPrivateIp(ip)) {
    return {
      country: 'Local / Private',
      countryCode: '',
      region: '',
      city: 'Localhost',
      timezone: '',
      isp: 'Private Network',
      lat: null,
      lon: null,
    };
  }

  if (memGeoCache.has(ip)) return memGeoCache.get(ip);

  const cached = db.prepare('SELECT * FROM ip_geo_cache WHERE ip = ?').get(ip);
  if (cached && cached.country) {
    const g = {
      country: cached.country,
      countryCode: cached.country_code || '',
      region: cached.region || '',
      city: cached.city || '',
      timezone: cached.timezone || '',
      isp: cached.isp || '',
      lat: cached.lat ?? null,
      lon: cached.lon ?? null,
    };
    memGeoCache.set(ip, g);
    return g;
  }

  let geo = null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city,timezone,isp,lat,lon`,
      { signal: ctrl.signal }
    );
    clearTimeout(t);
    if (r.ok) {
      const d = await r.json();
      if (d?.status === 'success') {
        geo = {
          country: String(d.country || '').slice(0, 80),
          countryCode: String(d.countryCode || '').slice(0, 8),
          region: String(d.regionName || '').slice(0, 80),
          city: String(d.city || '').slice(0, 80),
          timezone: String(d.timezone || '').slice(0, 64),
          isp: String(d.isp || '').slice(0, 120),
          lat: typeof d.lat === 'number' ? d.lat : null,
          lon: typeof d.lon === 'number' ? d.lon : null,
        };
      }
    }
  } catch {}

  if (!geo) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      const r = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, { signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) {
        const d = await r.json();
        if (d?.success !== false && d?.country) {
          geo = {
            country: String(d.country || '').slice(0, 80),
            countryCode: String(d.country_code || '').slice(0, 8),
            region: String(d.region || '').slice(0, 80),
            city: String(d.city || '').slice(0, 80),
            timezone: String(d.timezone?.id || '').slice(0, 64),
            isp: String(d.connection?.isp || '').slice(0, 120),
            lat: typeof d.latitude === 'number' ? d.latitude : null,
            lon: typeof d.longitude === 'number' ? d.longitude : null,
          };
        }
      }
    } catch {}
  }

  if (geo && geo.country) {
    memGeoCache.set(ip, geo);
    if (memGeoCache.size > 5000) memGeoCache.clear();
    try {
      db.prepare(
        `INSERT INTO ip_geo_cache (ip, country, country_code, region, city, timezone, isp, lat, lon, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(ip) DO UPDATE SET
           country = excluded.country,
           country_code = excluded.country_code,
           region = excluded.region,
           city = excluded.city,
           timezone = excluded.timezone,
           isp = excluded.isp,
           lat = excluded.lat,
           lon = excluded.lon,
           updated_at = datetime('now')`
      ).run(ip, geo.country, geo.countryCode, geo.region, geo.city, geo.timezone, geo.isp, geo.lat, geo.lon);
    } catch {}
  }

  return geo;
}

export function recordLoginTelemetry({ userId, sessionId, req, clientMeta = {}, isSignup = false }) {
  const ip = extractClientIp(req);
  const d = parseDeviceInfo(req, clientMeta);

  const histInfo = db
    .prepare(
      `INSERT INTO user_login_history
       (user_id, session_id, ip, timezone, device_type, device_os, browser, device_model, app_version, screen_res, language, utm_source, utm_medium, utm_campaign, referrer, user_agent, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      userId,
      sessionId,
      ip,
      d.timezone,
      d.deviceType,
      d.deviceOs,
      d.browser,
      d.deviceModel,
      d.appVersion,
      d.screenRes,
      d.language,
      d.utmSource,
      d.utmMedium,
      d.utmCampaign,
      d.referrer,
      d.ua
    );
  const histId = Number(histInfo.lastInsertRowid);
  const device = deviceIdOf(req);
  if (device) db.prepare('UPDATE user_login_history SET device_id = ? WHERE id = ?').run(device, histId);

  // Update user's active session + structured telemetry immediately
  db.prepare(
    `UPDATE users SET
       active_session_id = ?,
       active_device_label = ?,
       last_ip = ?,
       signup_ip = CASE WHEN ? = 1 OR COALESCE(signup_ip, '') = '' THEN ? ELSE signup_ip END,
       device_type = ?,
       device_os = ?,
       browser_name = ?,
       device_model = CASE WHEN ? != '' THEN ? ELSE device_model END,
       app_version = CASE WHEN ? != '' THEN ? ELSE app_version END,
       screen_res = CASE WHEN ? != '' THEN ? ELSE screen_res END,
       language = CASE WHEN ? != '' THEN ? ELSE language END,
       geo_timezone = CASE WHEN ? != '' THEN ? ELSE geo_timezone END,
       referrer = CASE WHEN ? != '' AND COALESCE(referrer, '') = '' THEN ? ELSE referrer END,
       utm_source = CASE WHEN ? != '' AND COALESCE(utm_source, '') = '' THEN ? ELSE utm_source END,
       utm_medium = CASE WHEN ? != '' AND COALESCE(utm_medium, '') = '' THEN ? ELSE utm_medium END,
       utm_campaign = CASE WHEN ? != '' AND COALESCE(utm_campaign, '') = '' THEN ? ELSE utm_campaign END,
       login_count = COALESCE(login_count, 0) + 1,
       last_login_at = datetime('now'),
       last_seen = datetime('now')
     WHERE id = ?`
  ).run(
    sessionId,
    d.deviceLabel,
    ip,
    isSignup ? 1 : 0,
    ip,
    d.deviceType,
    d.deviceOs,
    d.browser,
    d.deviceModel,
    d.deviceModel,
    d.appVersion,
    d.appVersion,
    d.screenRes,
    d.screenRes,
    d.language,
    d.language,
    d.timezone,
    d.timezone,
    d.referrer,
    d.referrer,
    d.utmSource,
    d.utmSource,
    d.utmMedium,
    d.utmMedium,
    d.utmCampaign,
    d.utmCampaign,
    userId
  );

  // Resolve IP geolocation asynchronously so login stays instant
  (clientMeta?.analytics === false ? Promise.resolve(null) : fetchIpGeo(ip))
    .then((geo) => {
      if (!geo) return;
      try {
        db.prepare(
          `UPDATE user_login_history
           SET country = ?, country_code = ?, region = ?, city = ?, timezone = CASE WHEN COALESCE(timezone, '') = '' THEN ? ELSE timezone END, isp = ?
           WHERE id = ?`
        ).run(geo.country, geo.countryCode, geo.region, geo.city, geo.timezone, geo.isp, histId);

        db.prepare(
          `UPDATE users SET
             geo_country = CASE WHEN ? != '' THEN ? ELSE geo_country END,
             geo_country_code = CASE WHEN ? != '' THEN ? ELSE geo_country_code END,
             geo_region = CASE WHEN ? != '' THEN ? ELSE geo_region END,
             geo_city = CASE WHEN ? != '' THEN ? ELSE geo_city END,
             geo_timezone = CASE WHEN COALESCE(geo_timezone, '') = '' AND ? != '' THEN ? ELSE geo_timezone END,
             geo_isp = CASE WHEN ? != '' THEN ? ELSE geo_isp END,
             geo_lat = COALESCE(?, geo_lat),
             geo_lon = COALESCE(?, geo_lon),
             country = CASE WHEN COALESCE(country, '') = '' AND ? != '' AND ? != 'Local / Private' THEN ? ELSE country END
           WHERE id = ?`
        ).run(
          geo.country, geo.country,
          geo.countryCode, geo.countryCode,
          geo.region, geo.region,
          geo.city, geo.city,
          geo.timezone, geo.timezone,
          geo.isp, geo.isp,
          geo.lat, geo.lon,
          geo.country, geo.country, geo.country,
          userId
        );
      } catch {}
    })
    .catch(() => {});

  return { ip, ...d };
}

export function updateClientTelemetry(userId, req, raw = {}) {
  const meta = consentedMeta(raw);
  const ip = extractClientIp(req);
  const d = parseDeviceInfo(req, meta);
  const lat = typeof meta.lat === 'number' && Number.isFinite(meta.lat) ? meta.lat : null;
  const lon = typeof meta.lon === 'number' && Number.isFinite(meta.lon) ? meta.lon : null;
  const locName = String(meta.locationName || '').trim().slice(0, 100);

  db.prepare(
    `UPDATE users SET
       last_ip = CASE WHEN ? != '' THEN ? ELSE last_ip END,
       device_type = CASE WHEN ? != '' THEN ? ELSE device_type END,
       device_os = CASE WHEN ? != '' THEN ? ELSE device_os END,
       browser_name = CASE WHEN ? != '' THEN ? ELSE browser_name END,
       device_model = CASE WHEN ? != '' THEN ? ELSE device_model END,
       app_version = CASE WHEN ? != '' THEN ? ELSE app_version END,
       screen_res = CASE WHEN ? != '' THEN ? ELSE screen_res END,
       language = CASE WHEN ? != '' THEN ? ELSE language END,
       geo_timezone = CASE WHEN ? != '' THEN ? ELSE geo_timezone END,
       lat = COALESCE(?, lat),
       lng = COALESCE(?, lng),
       location_name = CASE WHEN ? != '' THEN ? ELSE location_name END,
       last_seen = datetime('now')
     WHERE id = ?`
  ).run(
    ip, ip,
    d.deviceType, d.deviceType,
    d.deviceOs, d.deviceOs,
    d.browser, d.browser,
    d.deviceModel, d.deviceModel,
    d.appVersion, d.appVersion,
    d.screenRes, d.screenRes,
    d.language, d.language,
    d.timezone, d.timezone,
    lat, lon,
    locName, locName,
    userId
  );

  // Opportunistically enrich IP geo if still missing
  const cur = db.prepare('SELECT geo_country FROM users WHERE id = ?').get(userId);
  if (meta.analytics !== false && !cur?.geo_country && ip && !isPrivateIp(ip)) {
    fetchIpGeo(ip)
      .then((geo) => {
        if (!geo || !geo.country) return;
        try {
          db.prepare(
            `UPDATE users SET geo_country = ?, geo_country_code = ?, geo_region = ?, geo_city = ?, geo_isp = ?, geo_lat = COALESCE(?, geo_lat), geo_lon = COALESCE(?, geo_lon) WHERE id = ?`
          ).run(geo.country, geo.countryCode, geo.region, geo.city, geo.isp, geo.lat, geo.lon, userId);
        } catch {}
      })
      .catch(() => {});
  }
}

export function ageBracket(age) {
  if (age == null || !Number.isFinite(age)) return 'Unknown';
  if (age < 18) return '<18';
  if (age <= 24) return '18-24';
  if (age <= 34) return '25-34';
  if (age <= 44) return '35-44';
  if (age <= 54) return '45-54';
  return '55+';
}

export function computeAdSegments(u, stats = {}) {
  const segs = [];
  const age = ageFromDob(u.dob);
  const bracket = ageBracket(age);
  if (bracket !== 'Unknown') segs.push(`Age ${bracket}`);
  if (u.gender) segs.push(u.gender.charAt(0).toUpperCase() + u.gender.slice(1));
  const country = u.geo_country && u.geo_country !== 'Local / Private' ? u.geo_country : u.country;
  if (country) segs.push(`Geo: ${country}`);
  if (u.geo_city && u.geo_city !== 'Localhost') segs.push(`City: ${u.geo_city}`);
  if (u.device_type) segs.push(u.device_type);
  if ((stats.gamesPlayed || 0) >= 5) segs.push('Active Gamer');
  if ((stats.giftsSent || 0) >= 3 || (u.gifts_worth || 0) >= 500) segs.push('Gift Engager');
  if ((u.mik_credit || 0) >= 1_500_000) segs.push('High Wallet');
  if ((stats.messagesSent || 0) >= 30) segs.push('Power Chatter');
  if ((stats.friendsCount || 0) >= 5) segs.push('Social Connector');
  if ((u.level || 1) >= 10) segs.push('VIP Level 10+');
  if (u.utm_source) segs.push(`Acq: ${u.utm_source}`);
  return segs;
}
