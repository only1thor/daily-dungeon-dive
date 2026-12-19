# Boss Rush

A three-player, turn-based boss rush for Android, in portrait. Players meet in
person, pair by scanning a QR code, and then play asynchronously: each player
picks a move whenever they have time. All game traffic goes through public
Nostr relays, encrypted so that only the three players can read it.

## Build

Everything needed is in the nix dev shell (Android SDK, JDK 17, Gradle 8, Node 22):

```sh
nix develop
scripts/build-apk.sh          # web bundle + android/app/build/outputs/apk/release/app-release.apk
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

The first build downloads the Android Gradle plugin and npm packages, so it needs network.
Every build gets a higher version code, so it always installs as an update.

### Installing test builds over Wi-Fi (local F-Droid repo)

In a terminal you keep open:

```sh
nix develop -c scripts/fdroid-serve.sh      # port 8888, or FDROID_PORT=…
```

On each phone, once: F-Droid → Settings → Repositories → + → scan the QR code it prints.
After that, every `scripts/build-apk.sh` publishes the new APK into the repo (keeping the
3 newest). Pull down to refresh in F-Droid and the update appears. The repo and its signing
key live in `fdroid/` (git-ignored); only `fdroid/repo` is served.

The NixOS firewall must allow the port: `networking.firewall.allowedTCPPorts = [ 8888 ];`,
or for the current boot only `sudo iptables -I nixos-fw -p tcp --dport 8888 -j nixos-fw-accept`.

## Develop and test without a phone

The game is a plain web app (`web/`) shown inside a thin Android WebView (`android/`).
It runs the same in a desktop browser:

```sh
cd web
npm install
npm run dev        # http://localhost:8000 — rebuilds on save, reload the page
npm test           # rules/balance, QR round-trip, full 3-player sync over a fake relay
```

To play all three players in one browser, open
`http://localhost:8000/?p=1`, `?p=2` and `?p=3`: each `p` value is a separate
profile with its own key. Joining works by pasting the invite text (under
"Invite as text") instead of scanning.

**Solo practice** (`web/public/demo.html`, code in `web/src/demo.js`) plays a full
run offline with the real rules and battle screen: you pick a hero, bots play
the other two (`web/src/bots.js`), and nothing touches Nostr. Open it at
`http://localhost:8000/demo.html`, from "Solo practice" on the app's home
screen, or straight from disk after `npm run build` (it is also embedded in the
whiteboard). Tap a teammate to "Play as" them, untick the bots option to give
every hero's orders yourself, or start at a later boss to test it directly.

## How it works

**Identity.** On first launch the player creates a Nostr key or imports one (nsec or
hex). The key is stored in the app's WebView storage, which is excluded from Android backups.

**Pairing.** The host creates a game, which gets a random id and a random 32-byte
secret. The lobby shows both as a QR code (`bossrush:{json}`). The other two players
scan it, so the secret is only ever shared in person. When three players have joined,
the host's app sends a `lock` event that fixes the party; later scans are ignored.

**Encryption.** Every event is a regular Nostr event of kind `4762` with one tag,
`["s", <game id>]`. Its content is NIP-44 v2 ciphertext, using the game secret as
the conversation key. Relays and outsiders can see which pubkeys post to which game id,
and when, but cannot read anything. Events are signed and checked against the
party list, so nobody can act for another player.

**State.** There is no server and no "current state" event. Each app keeps every event
of its games, and the game state is recomputed from those events by a deterministic
simulation (`web/src/game.js`). Randomness is seeded from the game id, fight and round,
so all three phones get identical results. Clients are trusted not to cheat.

**Sync.** Apps subscribe to their unfinished games on all relays (their own list plus
the game's) and cache events locally. Players who come back later catch up from the relays.

**Being polite to relays** (`web/src/relay.js`, `web/src/session.js`):

- **Rate limit:** at most 2 events per second per relay, with bursts of up to 6.
- **Relay replies:** `rate-limited:` pauses sending to that relay for 90 s. `blocked:`,
  `restricted:`, `auth-required:` and `pow:` stop sending to it for the rest of the run.
  Profile & relays shows each relay's status.
- **Reconnects:** back off exponentially (3 s up to 5 min, with jitter). After the first
  full sync, reconnects only ask for recent events (`since`).
- **Repair:** once per run, after a relay has sent what it has, it gets only the events
  it is missing, and only for unfinished games.
- **Expiration:** every event has a NIP-40 `expiration` 90 days out, plus a NIP-31 `alt`
  tag describing it.
- **Cleanup:** on start, each app sends NIP-09 deletion requests for its own events in
  games won more than 14 days ago, or idle for 90 days (once per game). This also covers
  events from older versions, which had no expiration. Removing a game offers to send
  deletion requests right away. Phones keep their own copies, so the game stays viewable.

## Gameplay (MVP)

- **Rounds:** every living player picks an action, in any order and at any time. When
  all have picked, the round resolves: "acts first" abilities, then everyone by speed,
  with the enemies acting on their own speed.
- **Classes:**
  - **Wizard:** Nova hits all foes, Curse does damage over time, Ward shields an ally.
  - **Ranger:** fast, with Quick Shot, Piercing Arrow (ignores armour) and Volley; short cooldowns.
  - **Warrior:** sturdy, with Taunt, Shield Wall and Crushing Blow (long cooldown).
- **Types:** Toxin → Metal → Psychic → Toxin (×1.5 damage with the advantage, ×0.67 against it).
  Your type affects both the damage you deal and the damage you take.
- **Bosses:** 5 hard-coded fights: Rustjaw, Mire Witch (+2 wisps), Whispering Eye,
  Iron Colossus and Abyssal Oracle (+2 thralls). Knocked-out heroes return for the next
  boss. If the whole party falls, any player can retry that boss.
- **Heroes:** made fresh in the lobby, or saved under **My heroes** and picked from there.
- **Games:** one player can be in any number of games, each with different people.

## Layout

```
flake.nix                 dev shell (Android SDK 36, build-tools 35, JDK 17, Gradle 8, Node 22)
scripts/build-apk.sh      web build + APK (+ publish to the local F-Droid repo)
scripts/fdroid-serve.sh   local F-Droid repo for installing test builds over Wi-Fi
android/                  WebView shell (Java), serves web/public as app assets
web/src/game.js           rules, classes, bosses, deterministic simulation
web/src/demo.js           solo practice: offline run with bot teammates
web/src/bots.js           hero AI for the demo and balance tests
web/src/session.js        games, invites, encryption, event cache, relay sync
web/src/relay.js          minimal Nostr relay pool
web/src/ui/               screens (setup, home, join/scan, lobby, battle, heroes, profile)
web/test/                 sim, QR and end-to-end tests; screens.sh renders screenshots
whiteboard/               brainstorming board used to design the game
```

## Known limits

- The secret key is in WebView localStorage, not the Android Keystore.
- No notifications yet: you see "Your move" when you open the app.
- A device that is offline for more than 90 days, or for 14 days after a win, may find
  the events gone from relays. It still has its own copy, but a brand-new install could not rebuild that game.
  You can change the relay list under Profile & relays.
- `assembleRelease` is signed with the debug key; set up a real keystore before distributing.
