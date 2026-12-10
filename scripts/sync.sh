# Shared by release.sh and hotfix.sh: keep this machine, GitHub and the server in step.

# Refuse to deploy over work that exists on GitHub but not here.
require_synced() {
  git remote get-url origin >/dev/null 2>&1 || { echo "❌ No 'origin' remote configured." >&2; return 1; }
  git fetch --quiet origin || { echo "❌ Could not reach GitHub." >&2; return 1; }
  if git rev-parse --verify --quiet origin/main >/dev/null && ! git merge-base --is-ancestor origin/main HEAD; then
    echo "❌ GitHub has commits this copy doesn't. Run: git pull --rebase origin main" >&2
    return 1
  fi
}

# Record on the server which commit it is running (copied up with the code).
write_revision() {
  printf '%s %s\n' "$(git rev-parse HEAD)" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > REVISION
}

# publish_release <version> <apk path>: GitHub release page with notes and APK.
publish_release() {
  local tag="v$1" apk="$2" pre="--prerelease"
  [[ "$1" == *-beta.* ]] || pre=""
  if gh release view "$tag" >/dev/null 2>&1; then
    gh release upload "$tag" "$apk" --clobber
    # An interrupted create leaves a draft behind.
    gh release edit "$tag" --draft=false >/dev/null
  else
    gh release create "$tag" "$apk" --verify-tag $pre --title "mig33 $tag" --notes "$(node scripts/changelog.mjs notes "$1")"
  fi
}
