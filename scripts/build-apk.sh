#!/usr/bin/env bash
# Builds the web bundle and the APK. Run inside `nix develop`.
# If the local F-Droid repo exists (scripts/fdroid-serve.sh), the APK is also
# published into it, so phones get it as an update.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
app_id="dev.bossrush.app"
keep=3   # how many builds to keep in the F-Droid repo

cd "$root/web"
[ -d node_modules ] || npm ci
npm run build

# Always-increasing version code, so the newest build is always the update.
build_number=$(( $(date +%s) - 1735689600 ))

# Release variant: F-Droid skips debuggable APKs. It is signed with the same
# debug key as debug builds, so it installs over them.
cd "$root/android"
gradle --no-daemon -PbuildNumber="$build_number" assembleRelease
apk="$root/android/app/build/outputs/apk/release/app-release.apk"

echo
echo "APK (build $build_number): $apk"

if [ -f "$root/fdroid/config.yml" ]; then
  repo="$root/fdroid/repo"
  cp "$apk" "$repo/${app_id}_${build_number}.apk"
  # Keep only the newest builds (names sort by version code).
  ls -1 "$repo/${app_id}"_*.apk | sort -V | head -n -"$keep" | xargs -r rm --
  (cd "$root/fdroid" && fdroid update --create-metadata)
  echo "Published build $build_number to the local F-Droid repo. Pull to refresh in F-Droid on the phones."
else
  echo "No local F-Droid repo yet: start scripts/fdroid-serve.sh to have builds published there."
  echo "Or install directly: adb install -r $apk"
fi
