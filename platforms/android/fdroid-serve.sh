#!/usr/bin/env bash
# Serves a local F-Droid repo with Boss Rush test builds on your network.
# Keep it running in a terminal (Ctrl-C stops it). build-apk.sh publishes
# each new build into the repo; the phones see it after refreshing F-Droid.
# Run inside `nix develop .#android`. Port: FDROID_PORT (default 8888).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"   # platforms/android
dir="$here/fdroid"            # holds the repo signing key: never commit or serve this folder itself
port="${FDROID_PORT:-8888}"

for tool in fdroid python3 keytool; do
  command -v "$tool" >/dev/null || { echo "'$tool' not found: run this inside 'nix develop .#android'." >&2; exit 1; }
done

ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit }}')"
[ -n "$ip" ] || ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
[ -n "$ip" ] || { echo "Could not find this laptop's network address." >&2; exit 1; }
url="http://$ip:$port/repo"

mkdir -p "$dir"
cd "$dir"
if [ ! -f config.yml ]; then
  echo "First run: creating the F-Droid repo and its signing key in $dir"
  fdroid init
fi

# The address changes with the network, so rewrite our settings every start.
sed -i '/^repo_url:/d; /^repo_name:/d; /^repo_description:/d; /^archive_older:/d' config.yml
cat >> config.yml <<YAML
repo_url: $url
repo_name: Boss Rush test builds
repo_description: Local test builds of Boss Rush, served from $(hostname).
archive_older: 0
YAML

mkdir -p repo
fdroid update --create-metadata

# Only the repo/ folder is served (through a symlink), never config.yml or the keystore.
mkdir -p public
ln -sfn ../repo public/repo

# Repo key fingerprint, so phones can verify they added the right repo.
pass="$(sed -n 's/^keystorepass: *//p' config.yml | tr -d "'\"")"
alias="$(sed -n 's/^repo_keyalias: *//p' config.yml | tr -d "'\"")"
keystore="$(sed -n 's/^keystore: *//p' config.yml | tr -d "'\"")"
fp="$(keytool -list -v -keystore "${keystore:-keystore.p12}" -storepass "$pass" -alias "$alias" 2>/dev/null \
  | sed -n 's/^.*SHA256: *//p' | tr -d ':' | tr 'A-F' 'a-f' | head -1)"
add_url="$url"
[ -n "$fp" ] && add_url="$url?fingerprint=$fp"

echo
echo "F-Droid repo: $add_url"
command -v qrencode >/dev/null && qrencode -t ANSIUTF8 "$add_url"
echo "On each phone: F-Droid → Settings → Repositories → + → scan the QR (or type the URL)."
echo "Builds from platforms/android/build-apk.sh appear here; pull down to refresh in F-Droid."
echo "Firewall: port $port/tcp must be open. Serving now, Ctrl-C to stop."
echo
exec python3 -m http.server "$port" --bind 0.0.0.0 --directory "$dir/public"
