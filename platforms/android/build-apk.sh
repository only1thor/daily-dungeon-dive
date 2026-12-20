#!/usr/bin/env bash
# Builds the web bundle and the APK. Run inside `nix develop .#android`.
# If the local F-Droid repo exists (./fdroid-serve.sh), the APK is also
# published into it, so phones get it as an update.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"   # platforms/android
root="$(cd "$here/../.." && pwd)"       # repo root (the web app)
app_id="dev.bossrush.app"
keep=3   # how many builds to keep in the F-Droid repo

cd "$root"
[ -d node_modules ] || npm ci
npm run build

# Always-increasing version code, so the newest build is always the update.
build_number=$(( $(date +%s) - 1735689600 ))

# Release variant: F-Droid skips debuggable APKs. It is signed with the same
# debug key as debug builds, so it installs over them.
cd "$here"
gradle --no-daemon -PbuildNumber="$build_number" assembleRelease
apk="$here/app/build/outputs/apk/release/app-release.apk"

echo
echo "APK (build $build_number): $apk"

if [ -f "$here/fdroid/config.yml" ]; then
  repo="$here/fdroid/repo"
  cp "$apk" "$repo/${app_id}_${build_number}.apk"
  # Keep only the newest builds (names sort by version code).
  ls -1 "$repo/${app_id}"_*.apk | sort -V | head -n -"$keep" | xargs -r rm --
  (cd "$here/fdroid" && fdroid update --create-metadata)
  echo "Published build $build_number to the local F-Droid repo. Pull to refresh in F-Droid on the phones."
else
  echo "No local F-Droid repo yet: start platforms/android/fdroid-serve.sh to have builds published there."
  echo "Or install directly: adb install -r $apk"
fi
