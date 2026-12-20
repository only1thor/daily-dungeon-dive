#!/usr/bin/env bash
# Renders the app headlessly in Firefox for each seed written by e2e.test.js.
# Usage: node test/e2e.test.js && test/screens.sh   (screenshots land in test/out/)
set -euo pipefail
cd "$(dirname "$0")/out"
export HOME="${TMPDIR:-/tmp}/bossrush-ff-home"
PROFILE="${TMPDIR:-/tmp}/bossrush-ff-profile"
mkdir -p "$HOME" "$PROFILE"
for seed in seed-*.js; do
  label="${seed#seed-}"; label="${label%.js}"
  cat > "view-$label.html" <<HTML
<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="../../public/style.css"></head><body><div id="app"></div>
<script src="$seed"></script><script src="../../public/app.js"></script></body></html>
HTML
  MOZ_DISABLE_CONTENT_SANDBOX=1 timeout 60 firefox --headless --no-remote --profile "$PROFILE" \
    --window-size=400,820 --screenshot "$PWD/$label.png" "file://$PWD/view-$label.html" >/dev/null 2>&1 || true
  echo "$label.png"
done
