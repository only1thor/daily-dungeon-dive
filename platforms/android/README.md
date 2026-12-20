# Android shell

A thin Java WebView app that serves the repo's `public/` folder as app assets
(through `WebViewAssetLoader`, so the page is a secure origin and the camera works).
All game code lives in the web app at the repo root; this folder rarely needs changes.

What the shell adds on top of the web app:
- camera permission bridge for QR scanning
- edge-to-edge insets (Android 15+): the WebView is padded clear of the system bars and keyboard
- back button → browser history
- WebView storage excluded from Android backups

## Build

Everything needed is in the Android dev shell (SDK 36, build-tools 35, JDK 17, Gradle 8, Node 22).
From the repo root:

```sh
nix develop .#android
platforms/android/build-apk.sh     # web build + app/build/outputs/apk/release/app-release.apk
adb install -r platforms/android/app/build/outputs/apk/release/app-release.apk
```

The first build downloads the Android Gradle plugin and npm packages, so it needs network.
Every build gets a higher version code (seconds since 2025-01-01), so it always installs
as an update. `assembleRelease` is signed with the debug key: set up a real keystore
before distributing.

## Installing test builds over Wi-Fi (local F-Droid repo)

In a terminal you keep open:

```sh
nix develop .#android -c platforms/android/fdroid-serve.sh   # port 8888, or FDROID_PORT=…
```

On each phone, once: F-Droid → Settings → Repositories → + → scan the QR code it prints.
After that, every `build-apk.sh` publishes the new APK into the repo (keeping the 3 newest).
Pull down to refresh in F-Droid and the update appears. The repo and its signing key live
in `platforms/android/fdroid/` (git-ignored); only its `repo/` folder is served.

The firewall must allow the port. NixOS: `networking.firewall.allowedTCPPorts = [ 8888 ];`,
or for now with nftables: `sudo nft add rule inet nixos-fw input-allow tcp dport 8888 accept`.

## Files

```
app/build.gradle                         version code, signing, assets from ../../../public
app/src/main/java/.../MainActivity.java  WebView setup, camera, insets, back button
app/src/main/AndroidManifest.xml         INTERNET + CAMERA, portrait
build-apk.sh                             web build + APK + publish to the F-Droid repo
fdroid-serve.sh                          local F-Droid repo server
```
