#!/usr/bin/env bash
# Automated mig33 Beta Release, Git Tagging, APK Build & Production Upload Pipeline
# Usage:
#   ./scripts/release.sh "Release notes here"                  # auto-bump beta (e.g. 1.0.0-beta.1 -> 1.0.0-beta.2)
#   ./scripts/release.sh --current "First beta release notes"  # publish current version in version.json without bumping
#   ./scripts/release.sh --version 1.0.0-beta.5 "Custom notes" # set explicit version
#   ./scripts/release.sh --channel stable --version 1.0.0 "GA" # switch to stable channel
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"
source scripts/sync.sh
require_synced

REMOTE_HOST="${MIG33_REMOTE_HOST:-root@147.93.19.1}"
REMOTE_DIR="${MIG33_REMOTE_DIR:-/var/www/mig33}"
PUBLIC_URL="${MIG33_PUBLIC_URL:-https://mig33app.com}"

BUMP_MODE="beta"
EXPLICIT_VERSION=""
CHANNEL="beta"
NOTES=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --current) BUMP_MODE="current"; shift ;;
    --version) EXPLICIT_VERSION="$2"; BUMP_MODE="explicit"; shift 2 ;;
    --channel) CHANNEL="$2"; shift 2 ;;
    *) NOTES="${NOTES:+$NOTES }$1"; shift ;;
  esac
done

echo "🚀 [mig33 release] Reading version.json..."
META=$(node -e "
const fs = require('fs');
const vj = JSON.parse(fs.readFileSync('version.json', 'utf8'));
let ver = vj.version || '1.0.0-beta.1';
let build = Number(vj.buildNumber) || 1;
const mode = process.argv[1];
const exp = process.argv[2];
const chan = process.argv[3] || vj.channel || 'beta';

if (mode === 'explicit' && exp) {
  ver = exp;
  build += 1;
} else if (mode === 'beta') {
  const m = ver.match(/^(\d+\.\d+\.\d+)-beta\.(\d+)$/);
  if (m) ver = m[1] + '-beta.' + (Number(m[2]) + 1);
  else ver = ver + '-beta.1';
  build += 1;
}
console.log(JSON.stringify({ version: ver, buildNumber: build, channel: chan, prevNotes: vj.notes || '' }));
" "$BUMP_MODE" "$EXPLICIT_VERSION" "$CHANNEL")

NEW_VER=$(echo "$META" | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).version)")
NEW_BUILD=$(echo "$META" | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).buildNumber)")
NEW_CHAN=$(echo "$META" | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).channel)")
if [[ -z "$NOTES" ]]; then
  NOTES=$(echo "$META" | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).prevNotes || 'Beta release build')")
fi

APK_NAME="mig33-v${NEW_VER}.apk"
echo "📦 Target Release: v${NEW_VER} (build #${NEW_BUILD}, channel: ${NEW_CHAN})"

# 1. Sync version across package.json, pubspec.yaml, version.dart & sw.js
node -e "
const fs = require('fs');
const ver = process.argv[1];
const build = Number(process.argv[2]);
const chan = process.argv[3];
const notes = process.argv[4];
const apkName = process.argv[5];

// package.json
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
pkg.version = ver;
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');

// mobile_app/pubspec.yaml
let pub = fs.readFileSync('mobile_app/pubspec.yaml', 'utf8');
pub = pub.replace(/^version:\s*.*$/m, 'version: ' + ver + '+' + build);
fs.writeFileSync('mobile_app/pubspec.yaml', pub);

// mobile_app/lib/core/version.dart
const isBeta = chan !== 'stable';
fs.writeFileSync('mobile_app/lib/core/version.dart',
  '/// Single source of truth for the Flutter mobile app version (auto-synced by scripts/release.sh).\n' +
  'class AppVersion {\n' +
  \"  static const String version = '\" + ver + \"';\n\" +
  '  static const int buildNumber = ' + build + ';\n' +
  \"  static const String channel = '\" + chan + \"';\n\" +
  '  static const bool isBeta = ' + (isBeta ? 'true' : 'false') + ';\n' +
  \"  static String get badgeLabel => isBeta ? 'BETA v\$version' : 'v\$version';\n\" +
  '}\n'
);

// Bump sw.js cache name
let sw = fs.readFileSync('public/sw.js', 'utf8');
const swMatch = sw.match(/const CACHE = 'mig33-v(\d+)';/);
if (swMatch) {
  const nextSw = Number(swMatch[1]) + 1;
  sw = sw.replace(/const CACHE = 'mig33-v\d+';/, \"const CACHE = 'mig33-v\" + nextSw + \"';\");
  fs.writeFileSync('public/sw.js', sw);
}

// Preliminary version.json (size & sha256 filled after APK build)
fs.writeFileSync('version.json', JSON.stringify({
  version: ver,
  buildNumber: build,
  channel: chan,
  isBeta,
  label: isBeta ? 'Beta Release' : 'Stable Release',
  releasedAt: new Date().toISOString(),
  notes,
  apkFilename: apkName,
  apkSize: 0,
  apkSha256: ''
}, null, 2) + '\n');
" "$NEW_VER" "$NEW_BUILD" "$NEW_CHAN" "$NOTES" "$APK_NAME"

# 2. Verify backend & frontend JS syntax
echo "🔍 Checking JS syntax..."
node --check server.js src/db.js src/events.js src/buzz.js public/js/mapview.js public/js/event-card.js public/js/story-art.js public/js/story-studio.js public/js/stories.js public/js/camera.js public/js/comments.js src/held.js src/socket.js public/js/shared-post.js public/js/composer.js src/routes/events.routes.js public/js/views/events.js src/routes/releases.routes.js public/js/app.js public/js/views/hub.js public/js/admin-app.js public/sw.js

# 3. Analyze & Build Release Android APK
echo "📱 Building Flutter Android Release APK (v${NEW_VER}+${NEW_BUILD})..."
(cd mobile_app && flutter analyze --no-pub && flutter build apk --release --target-platform android-arm,android-arm64)

mkdir -p public/downloads
cp mobile_app/build/app/outputs/flutter-apk/app-release.apk "public/downloads/${APK_NAME}"
cp mobile_app/build/app/outputs/flutter-apk/app-release.apk "public/downloads/mig33-latest-beta.apk"
cp mobile_app/build/app/outputs/flutter-apk/app-release.apk "${ROOT_DIR}/mig33-release.apk"

APK_SIZE=$(stat -f%z "public/downloads/${APK_NAME}" 2>/dev/null || stat -c%s "public/downloads/${APK_NAME}")
APK_SHA=$(shasum -a 256 "public/downloads/${APK_NAME}" | awk '{print $1}')

# Update version.json with exact APK size & SHA-256
node -e "
const fs = require('fs');
const vj = JSON.parse(fs.readFileSync('version.json', 'utf8'));
vj.apkSize = Number(process.argv[1]);
vj.apkSha256 = process.argv[2];
fs.writeFileSync('version.json', JSON.stringify(vj, null, 2) + '\n');
" "$APK_SIZE" "$APK_SHA"

APK_MB=$(node -e "console.log((Number(process.argv[1])/1048576).toFixed(1))" "$APK_SIZE")
echo "✅ APK built: ${APK_NAME} (${APK_MB} MB, SHA256=${APK_SHA:0:16}...)"

# 4. Changelog, then git commit & tag release
node scripts/changelog.mjs add
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "🏷️ Committing and tagging Git release v${NEW_VER}..."
  git add -A
  if ! git diff --cached --quiet; then
    git commit -m "release: v${NEW_VER} (build #${NEW_BUILD}) — ${NOTES}"
  fi
  git tag -f "v${NEW_VER}" -m "mig33 v${NEW_VER} (${NEW_CHAN}) — ${NOTES}"
fi

# 5. Upload the APK first and verify it, then deploy code. A failed upload leaves production untouched.
echo "☁️ Deploying APK, web and backend to ${REMOTE_HOST}:${REMOTE_DIR}..."
# >>> apk-upload
SSH_OPTS="-o BatchMode=yes -o ConnectTimeout=30 -o ServerAliveInterval=15 -o ServerAliveCountMax=6"
REMOTE_APK="${REMOTE_DIR}/public/downloads/${APK_NAME}"
ssh $SSH_OPTS "$REMOTE_HOST" "mkdir -p ${REMOTE_DIR}/public/downloads"
UPLOADED=0
for attempt in 1 2 3 4 5; do
  if rsync -a --partial --inplace --progress -e "ssh $SSH_OPTS" \
    "public/downloads/${APK_NAME}" "${REMOTE_HOST}:${REMOTE_APK}.part"; then
    UPLOADED=1
    break
  fi
  echo "⚠️ APK upload interrupted (attempt ${attempt}/5) — resuming..."
  sleep "${MIG33_RETRY_WAIT:-10}"
done
if [[ "$UPLOADED" != 1 ]]; then
  echo "❌ APK upload failed. Nothing on production was changed; rerun with: ./scripts/release.sh --current" >&2
  exit 1
fi
# Only a byte-for-byte match gets the real filename.
ssh $SSH_OPTS "$REMOTE_HOST" "set -e
  echo '${APK_SHA}  ${REMOTE_APK}.part' | sha256sum -c - >/dev/null
  chmod 644 '${REMOTE_APK}.part'
  mv -f '${REMOTE_APK}.part' '${REMOTE_APK}'"
# <<< apk-upload

write_revision
rsync -az --delete \
  --exclude 'node_modules' \
  --exclude '.git' \
  --exclude 'mig33.db*' --exclude 'backups' \
  --exclude '.env*' \
  --exclude 'mobile_app' \
  --exclude 'marketing' \
  --exclude '*.apk' \
  --exclude 'public/uploads' \
  --exclude 'public/downloads' \
  "${ROOT_DIR}/" "${REMOTE_HOST}:${REMOTE_DIR}/"

ssh $SSH_OPTS "$REMOTE_HOST" \
  "cp -f ${REMOTE_APK} ${REMOTE_DIR}/public/downloads/mig33-latest-beta.apk && (cd ${REMOTE_DIR} && npm install --omit=dev --no-audit --no-fund) && pm2 restart mig33 --update-env && sleep 2 && pm2 logs mig33 --err --lines 5 --nostream"

# 6. Verify live version & download endpoint
echo "🔎 Verifying live release at ${PUBLIC_URL}..."
curl -sS "${PUBLIC_URL}/api/version"
echo ""
DL_CODE=$(curl -s -o /dev/null -w "%{http_code}" -I "${PUBLIC_URL}/api/releases/download/latest")
echo "⬇️ Download endpoint HTTP status: ${DL_CODE} (${PUBLIC_URL}/api/releases/download/latest)"
echo "🎉 Release v${NEW_VER} is LIVE!"

# 7. Record the release on GitHub
echo "🐙 Pushing to GitHub..."
git push origin HEAD:main && git push -f origin "refs/tags/v${NEW_VER}" && publish_release "$NEW_VER" "public/downloads/${APK_NAME}" \
  || { echo "⚠️ Live, but GitHub is NOT updated. Retry: git push origin main v${NEW_VER}" >&2; exit 1; }
