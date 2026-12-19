#!/usr/bin/env bash
# Builds the web bundle and the debug APK. Run inside `nix develop`.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"

cd "$root/web"
[ -d node_modules ] || npm ci
npm run build

cd "$root/android"
gradle --no-daemon assembleDebug

echo
echo "APK: $root/android/app/build/outputs/apk/debug/app-debug.apk"
echo "Install on a connected phone with: adb install -r android/app/build/outputs/apk/debug/app-debug.apk"
