{
  description = "Boss Rush: a three-player boss rush that syncs over Nostr (Android WebView app)";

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
    in
    {
      devShells.${system}.default = pkgs.mkShell {
        packages = [
          sdk
          pkgs.jdk17
          pkgs.gradle_8
          pkgs.nodejs_22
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
          echo "Boss Rush dev shell"
          echo "  scripts/fdroid-serve.sh       serve a local F-Droid repo (keep it running)"
          echo "  scripts/build-apk.sh          build web bundle + debug APK (+ publish to the F-Droid repo)"
          echo "  (cd web && npm run dev)       play in a browser at http://localhost:8000"
          echo "  (cd web && npm test)          rules, QR and 3-player sync tests"
          echo "  adb install -r android/app/build/outputs/apk/release/app-release.apk"
        '';
      };
    };
}
