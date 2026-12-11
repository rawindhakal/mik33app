#!/usr/bin/env bash
# Runs the local server and the debug Android app on the light emulator "mig33_light".
# Usage: scripts/android-emulator.sh            (start emulator, build, install, launch)
#        scripts/android-emulator.sh --no-build (reuse the last debug build)
set -euo pipefail
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
ADB="$SDK/platform-tools/adb"
PKG="tech.s3vya.mig33"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if ! "$ADB" devices | grep -q "emulator-.*device$"; then
  echo "▶ starting mig33_light…"
  nohup "$SDK/emulator/emulator" -avd mig33_light -no-snapshot-save -no-boot-anim >/tmp/mig33-emulator.log 2>&1 &
  "$ADB" wait-for-device
  until [ "$("$ADB" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do sleep 2; done
fi

if [ "${1:-}" != "--no-build" ]; then
  echo "▶ building debug app…"
  (cd "$ROOT/mobile_app" && flutter build apk --debug >/dev/null)
fi
"$ADB" install -r "$ROOT/mobile_app/build/app/outputs/flutter-apk/app-debug.apk"
"$ADB" shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
echo "✅ app launched. The emulator reaches your Mac at http://10.0.2.2:<port> (the app's server address can be set to that)."
