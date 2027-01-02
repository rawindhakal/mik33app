// Beta Version Control, Release History & Android APK Distribution Router
import { secondStep } from '../totp.js';
import fs from 'fs';
import crypto from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { requirePerm, panelOnly } from '../perms.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(__dirname, '..', '..');
export const DOWNLOADS_DIR = join(ROOT_DIR, 'public', 'downloads');
const VERSION_FILE = join(ROOT_DIR, 'version.json');

fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

export const releasesRouter = Router();
export const adminReleasesRouter = Router();
adminReleasesRouter.use(authRequired, panelOnly, secondStep);

function safeVersionSlug(v) {
  return String(v || '').trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40);
}

function readVersionJson() {
  try {
    return JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8'));
  } catch {
    return {
      version: '1.0.0-beta.1',
      buildNumber: 1,
      channel: 'beta',
      isBeta: true,
      label: 'Beta Release',
      notes: 'Public Beta Release',
      apkFilename: 'mig33-v1.0.0-beta.1.apk',
      apkSize: 0,
      apkSha256: '',
      releasedAt: new Date().toISOString(),
    };
  }
}

function writeVersionJson(data) {
  try {
    fs.writeFileSync(VERSION_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
  } catch (e) {
    console.warn('[releases] Could not write version.json:', e.message);
  }
}

function computeFileStats(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const stat = fs.statSync(filePath);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  return { size: stat.size, sha256: hash };
}

function resolveApkPath(filename) {
  if (!filename) return null;
  const clean = filename.replace(/[/\\]/g, '');
  const p = join(DOWNLOADS_DIR, clean);
  if (fs.existsSync(p)) return p;
  const fallback = join(DOWNLOADS_DIR, 'mig33-latest-beta.apk');
  if (fs.existsSync(fallback)) return fallback;
  return null;
}

// Sync version.json + downloads directory into `app_releases` on boot
export function syncVersionJsonToDb() {
  const vj = readVersionJson();
  const version = safeVersionSlug(vj.version || '1.0.0-beta.1');
  const buildNumber = Number(vj.buildNumber) || 1;
  const channel = String(vj.channel || 'beta').toLowerCase();
  const notes = String(vj.notes || '');
  const apkFilename = vj.apkFilename || `mig33-v${version}.apk`;

  let apkSize = Number(vj.apkSize) || 0;
  let apkSha256 = String(vj.apkSha256 || '');
  const p = resolveApkPath(apkFilename);
  if (p) {
    const st = fs.statSync(p);
    apkSize = st.size;
    if (!apkSha256) {
      const stats = computeFileStats(p);
      if (stats) apkSha256 = stats.sha256;
    }
  }

  const existing = db.prepare('SELECT id FROM app_releases WHERE version = ?').get(version);
  if (!existing) {
    db.prepare('UPDATE app_releases SET is_current = 0').run();
    db.prepare(`
      INSERT INTO app_releases (version, build_number, channel, notes, apk_filename, apk_size, apk_sha256, is_current, published_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'release-bot')
    `).run(version, buildNumber, channel, notes, apkFilename, apkSize, apkSha256);
  } else {
    db.prepare('UPDATE app_releases SET is_current = 0 WHERE id != ?').run(existing.id);
    db.prepare(`
      UPDATE app_releases
      SET build_number = ?, channel = ?, notes = ?, apk_filename = ?,
          apk_size = CASE WHEN ? > 0 THEN ? ELSE apk_size END,
          apk_sha256 = CASE WHEN ? != '' THEN ? ELSE apk_sha256 END,
          is_current = 1
      WHERE id = ?
    `).run(buildNumber, channel, notes, apkFilename, apkSize, apkSize, apkSha256, apkSha256, existing.id);
  }
}

export function getCurrentReleasePayload() {
  const cur = db.prepare('SELECT * FROM app_releases WHERE is_current = 1 ORDER BY id DESC LIMIT 1').get()
    || db.prepare('SELECT * FROM app_releases ORDER BY id DESC LIMIT 1').get();
  const vj = readVersionJson();

  const version = cur?.version || vj.version || '1.0.0-beta.1';
  const buildNumber = cur?.build_number || vj.buildNumber || 1;
  const channel = cur?.channel || vj.channel || 'beta';
  const notes = cur?.notes || vj.notes || '';
  const apkFilename = cur?.apk_filename || vj.apkFilename || `mig33-v${version}.apk`;
  const apkPath = resolveApkPath(apkFilename);
  const apkAvailable = !!apkPath;
  const apkSize = apkAvailable ? fs.statSync(apkPath).size : (cur?.apk_size || 0);

  const history = db
    .prepare('SELECT id, version, build_number, channel, notes, apk_filename, apk_size, apk_sha256, downloads, is_current, published_by, created_at FROM app_releases ORDER BY id DESC LIMIT 15')
    .all()
    .map((r) => {
      const hasFile = !!resolveApkPath(r.apk_filename);
      return {
        id: r.id,
        version: r.version,
        buildNumber: r.build_number,
        channel: r.channel,
        isBeta: r.channel !== 'stable',
        notes: r.notes || '',
        apkFilename: r.apk_filename || '',
        apkSize: r.apk_size || 0,
        apkSizeMb: r.apk_size ? Number((r.apk_size / 1048576).toFixed(1)) : 0,
        apkSha256: r.apk_sha256 || '',
        downloads: r.downloads || 0,
        isCurrent: !!r.is_current,
        apkAvailable: hasFile,
        downloadUrl: `/api/releases/download/${encodeURIComponent(r.version)}`,
        publishedBy: r.published_by || 'system',
        releasedAt: r.created_at,
      };
    });

  return {
    version,
    buildNumber,
    channel,
    isBeta: channel !== 'stable',
    label: channel === 'stable' ? 'Stable Release' : 'Beta Release',
    notes,
    releasedAt: cur?.created_at || vj.releasedAt || new Date().toISOString(),
    apkAvailable,
    apkFilename,
    apkSize,
    apkSizeMb: apkSize ? Number((apkSize / 1048576).toFixed(1)) : 0,
    apkSha256: cur?.apk_sha256 || vj.apkSha256 || '',
    downloads: cur?.downloads || 0,
    downloadUrl: '/api/releases/download/latest',
    history,
  };
}

// --- Public Version & APK Download Endpoints --------------------------------
releasesRouter.get('/latest', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.json(getCurrentReleasePayload());
});

releasesRouter.get('/download/latest', (_req, res) => {
  const cur = db.prepare('SELECT * FROM app_releases WHERE is_current = 1 ORDER BY id DESC LIMIT 1').get();
  const apkFilename = cur?.apk_filename || 'mig33-latest-beta.apk';
  const filePath = resolveApkPath(apkFilename);
  if (!filePath) {
    return res.status(404).json({ error: 'No Android APK build is uploaded yet.' });
  }
  if (cur?.id) {
    db.prepare('UPDATE app_releases SET downloads = downloads + 1 WHERE id = ?').run(cur.id);
  }
  const downloadName = cur?.version ? `mivoo-v${cur.version}.apk` : 'mivoo-beta.apk';
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(filePath);
});

releasesRouter.get('/download/:version', (req, res) => {
  const v = safeVersionSlug(req.params.version);
  const row = db.prepare('SELECT * FROM app_releases WHERE version = ?').get(v);
  if (!row) return res.status(404).json({ error: 'Release version not found' });
  const filePath = resolveApkPath(row.apk_filename);
  if (!filePath) return res.status(404).json({ error: 'APK file not found for this release' });
  db.prepare('UPDATE app_releases SET downloads = downloads + 1 WHERE id = ?').run(row.id);
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="mivoo-v${row.version}.apk"`);
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(filePath);
});

// --- Admin Release Management & Direct APK Upload ---------------------------
adminReleasesRouter.get('/', authRequired, requirePerm('panel.view'), (_req, res) => {
  const payload = getCurrentReleasePayload();
  const totalDownloads = db.prepare('SELECT COALESCE(SUM(downloads),0) AS s FROM app_releases').get()?.s || 0;
  res.json({ ...payload, totalDownloads });
});

// Stream raw .apk upload (Content-Type: application/octet-stream) with release metadata headers
adminReleasesRouter.post('/upload', authRequired, requirePerm('releases.manage'), (req, res) => {
  const rawVer = safeVersionSlug(req.headers['x-release-version'] || req.query.version || '');
  if (!rawVer || rawVer.length < 3) {
    return res.status(400).json({ error: 'Missing valid x-release-version header (e.g. 1.0.0-beta.2)' });
  }
  const channel = String(req.headers['x-release-channel'] || req.query.channel || 'beta').toLowerCase();
  const lastBuild = db.prepare('SELECT COALESCE(MAX(build_number),0) AS m FROM app_releases').get()?.m || 0;
  const buildNumber = Number(req.headers['x-release-build'] || req.query.build) || (lastBuild + 1);
  let notes = '';
  try {
    notes = decodeURIComponent(String(req.headers['x-release-notes'] || req.query.notes || '')).slice(0, 1000);
  } catch {
    notes = String(req.headers['x-release-notes'] || '').slice(0, 1000);
  }

  const apkFilename = `mig33-v${rawVer}.apk`;
  const tempPath = join(DOWNLOADS_DIR, `.tmp-${Date.now()}-${apkFilename}`);
  const finalPath = join(DOWNLOADS_DIR, apkFilename);
  const latestPath = join(DOWNLOADS_DIR, 'mig33-latest-beta.apk');

  const maxBytes = 150 * 1024 * 1024; // 150 MB cap
  let received = 0;
  let aborted = false;
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(tempPath);

  req.on('data', (chunk) => {
    if (aborted) return;
    received += chunk.length;
    if (received > maxBytes) {
      aborted = true;
      out.destroy();
      try { fs.unlinkSync(tempPath); } catch {}
      res.status(413).json({ error: 'APK exceeds 150 MB limit' });
      return;
    }
    hash.update(chunk);
    out.write(chunk);
  });

  req.on('error', () => {
    aborted = true;
    out.destroy();
    try { fs.unlinkSync(tempPath); } catch {}
  });

  req.on('end', () => {
    if (aborted) return;
    out.end(() => {
      if (received < 100000) {
        try { fs.unlinkSync(tempPath); } catch {}
        return res.status(400).json({ error: 'Uploaded file is too small to be a valid APK' });
      }
      const sha256 = hash.digest('hex');
      fs.renameSync(tempPath, finalPath);
      fs.copyFileSync(finalPath, latestPath);

      db.prepare('UPDATE app_releases SET is_current = 0').run();
      const existing = db.prepare('SELECT id FROM app_releases WHERE version = ?').get(rawVer);
      if (existing) {
        db.prepare(`
          UPDATE app_releases
          SET build_number = ?, channel = ?, notes = ?, apk_filename = ?, apk_size = ?, apk_sha256 = ?, is_current = 1, published_by = ?, created_at = datetime('now')
          WHERE id = ?
        `).run(buildNumber, channel, notes, apkFilename, received, sha256, req.user.username, existing.id);
      } else {
        db.prepare(`
          INSERT INTO app_releases (version, build_number, channel, notes, apk_filename, apk_size, apk_sha256, is_current, published_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
        `).run(rawVer, buildNumber, channel, notes, apkFilename, received, sha256, req.user.username);
      }

      writeVersionJson({
        version: rawVer,
        buildNumber,
        channel,
        isBeta: channel !== 'stable',
        label: channel === 'stable' ? 'Stable Release' : 'Beta Release',
        releasedAt: new Date().toISOString(),
        notes,
        apkFilename,
        apkSize: received,
        apkSha256: sha256,
      });

      try {
        db.prepare('INSERT INTO admin_audit_logs (admin_id, admin_name, action, target, detail) VALUES (?, ?, ?, ?, ?)')
          .run(req.user.id, req.user.username, 'release:upload', `v${rawVer}`, `${(received / 1048576).toFixed(1)} MB (${channel})`);
      } catch {}

      res.json({ ok: true, release: getCurrentReleasePayload() });
    });
  });
});

adminReleasesRouter.patch('/:id/activate', authRequired, requirePerm('releases.manage'), (req, res) => {
  const row = db.prepare('SELECT * FROM app_releases WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Release not found' });
  const filePath = resolveApkPath(row.apk_filename);
  if (filePath && fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, join(DOWNLOADS_DIR, 'mig33-latest-beta.apk'));
  }
  db.prepare('UPDATE app_releases SET is_current = 0').run();
  db.prepare('UPDATE app_releases SET is_current = 1 WHERE id = ?').run(row.id);
  writeVersionJson({
    version: row.version,
    buildNumber: row.build_number,
    channel: row.channel,
    isBeta: row.channel !== 'stable',
    label: row.channel === 'stable' ? 'Stable Release' : 'Beta Release',
    releasedAt: row.created_at,
    notes: row.notes || '',
    apkFilename: row.apk_filename,
    apkSize: row.apk_size || 0,
    apkSha256: row.apk_sha256 || '',
  });
  res.json({ ok: true, release: getCurrentReleasePayload() });
});

adminReleasesRouter.delete('/:id', authRequired, requirePerm('releases.manage'), (req, res) => {
  const row = db.prepare('SELECT * FROM app_releases WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Release not found' });
  if (row.is_current) return res.status(400).json({ error: 'Cannot delete the active release — activate another release first' });
  db.prepare('DELETE FROM app_releases WHERE id = ?').run(row.id);
  if (row.apk_filename && row.apk_filename !== 'mig33-latest-beta.apk') {
    const p = join(DOWNLOADS_DIR, row.apk_filename.replace(/[/\\]/g, ''));
    try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch {}
  }
  res.json({ ok: true });
});
