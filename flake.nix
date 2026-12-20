{
  description = "Boss Rush: a three-player boss rush that syncs over Nostr (web app / PWA, with an Android WebView shell)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = import nixpkgs {
        inherit system;
        config = {
          allowUnfree = true;
          android_sdk.accept_license = true;
        };
      };

      buildToolsVersion = "35.0.0";
      android = pkgs.androidenv.composeAndroidPackages {
        platformVersions = [ "36" ];
        buildToolsVersions = [ buildToolsVersion ];
        includeEmulator = false;
        includeSystemImages = false;
        includeNDK = false;
      };
      sdk = android.androidsdk;
      sdkRoot = "${sdk}/libexec/android-sdk";

      web = pkgs.mkShell {
        packages = [ pkgs.nodejs_22 ];
        shellHook = ''
          echo "Boss Rush (web)"
          echo "  npm ci            install dependencies"
          echo "  npm run dev       play at http://localhost:8000 (solo practice: /demo.html)"
          echo "  npm test          rules/balance, QR, relay and 3-player sync tests"
          echo "  npm run build     static site in public/ (what GitHub Pages serves)"
          echo "  Android shell: nix develop .#android"
        '';
      };
    in
    {
      devShells.${system} = {
        # The game: Node only.
        default = web;

        # The Android WebView shell in platforms/android (rarely changes).
        android = pkgs.mkShell {
          inputsFrom = [ web ];
          packages = [
            sdk
            pkgs.jdk17
            pkgs.gradle_8
            # local F-Droid repo for installing test builds over Wi-Fi
            pkgs.fdroidserver
            pkgs.python3
            pkgs.qrencode
          ];

          ANDROID_HOME = sdkRoot;
          ANDROID_SDK_ROOT = sdkRoot;
          JAVA_HOME = pkgs.jdk17.home;
          # The aapt2 that Gradle downloads from Maven is a generic Linux binary
          # that cannot run on NixOS; use the one from the nix-built SDK instead.
          GRADLE_OPTS = "-Dorg.gradle.project.android.aapt2FromMavenOverride=${sdkRoot}/build-tools/${buildToolsVersion}/aapt2";

          shellHook = ''
            export PATH="${sdkRoot}/platform-tools:$PATH"
            echo "Boss Rush (Android shell)"
            echo "  platforms/android/fdroid-serve.sh   serve a local F-Droid repo (keep it running)"
            echo "  platforms/android/build-apk.sh      web build + APK (+ publish to the F-Droid repo)"
            echo "  adb install -r platforms/android/app/build/outputs/apk/release/app-release.apk"
          '';
        };
      };
    };
}
