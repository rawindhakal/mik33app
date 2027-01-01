#!/usr/bin/env bash
# Deploy server + web code only (no APK, no version bump). Never touches DB, .env, uploads or downloads.
# Usage: ./scripts/hotfix.sh     (uses your SSH key)
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE_HOST="${MIG33_REMOTE_HOST:-root@147.93.19.1}"
REMOTE_DIR="${MIG33_REMOTE_DIR:-/var/www/mig33}"
STAMP="$(date +%Y%m%d-%H%M%S)"

cd "$ROOT_DIR"
source scripts/sync.sh
if [[ -n "$(git status --porcelain)" ]]; then
  echo "❌ Commit your changes first, so the server only runs code that is in git." >&2
  exit 1
fi
require_synced
git push --quiet origin HEAD:main

echo "🔎 Syntax check..."
for f in "$ROOT_DIR"/server.js "$ROOT_DIR"/src/*.js "$ROOT_DIR"/src/routes/*.js "$ROOT_DIR"/public/js/*.js "$ROOT_DIR"/public/js/views/*.js; do
  node --check "$f"
done

echo "💾 Backing up current server code to /root/mig33-code-${STAMP}.tgz (code only)..."
ssh -o ControlMaster=auto -o ControlPath=/tmp/mig33-%r@%h -o ControlPersist=120 "$REMOTE_HOST" \
  "tar czf /root/mig33-code-${STAMP}.tgz -C ${REMOTE_DIR} --exclude=node_modules --exclude='mig33.db*' --exclude=backups --exclude=public/uploads --exclude=public/downloads --exclude='*.apk' ."

echo "☁️ Syncing code..."
write_revision
rsync -az --delete -e "ssh -o ControlPath=/tmp/mig33-%r@%h" \
  --exclude 'node_modules' --exclude '.git' --exclude 'mig33.db*' --exclude 'backups' --exclude '.env*' \
  --exclude 'mobile_app' --exclude '*.apk' --exclude 'public/uploads' --exclude 'public/downloads' \
  --exclude '.DS_Store' \
  "${ROOT_DIR}/" "${REMOTE_HOST}:${REMOTE_DIR}/"

echo "🔁 Reloading PM2 and checking health..."
ssh -o ControlPath=/tmp/mig33-%r@%h "$REMOTE_HOST" \
  "cd ${REMOTE_DIR} && npm install --omit=dev --no-audit --no-fund --silent && pm2 restart mig33 --update-env && sleep 4 && curl -fsS http://127.0.0.1:3210/api/health && echo && pm2 logs mig33 --err --lines 5 --nostream"

echo "✅ Hotfix deployed. Rollback if needed:"
echo "   ssh ${REMOTE_HOST} 'tar xzf /root/mig33-code-${STAMP}.tgz -C ${REMOTE_DIR} && pm2 restart mig33'"
