# Boss Rush

A three-player, turn-based boss rush for phones, in portrait. One player hosts,
shares an invite link (or shows a QR code), and then the three play
asynchronously: each player picks a move whenever they have time. All game
traffic goes through public Nostr relays, encrypted so that only the three
players can read it.

It is a static web app (installable as a PWA), published to GitHub Pages. A thin
Android WebView shell in `platforms/android/` wraps the same files as an APK.

## Develop

```sh
nix develop        # or any Node 22
npm ci
npm run dev        # http://localhost:8000 — rebuilds on save, reload the page
npm test           # rules/balance, QR round-trip, relay politeness, 3-player sync
npm run build      # the static site in public/
```

**Solo practice** (`/demo.html`, code in `src/demo.js`) plays a full run offline
with the real rules and battle screen: you pick a hero, bots play the other two
(`src/bots.js`), and nothing touches Nostr. It is also on the app's home screen,
embedded in the whiteboard, and works straight from disk after `npm run build`.
Tap a teammate to "Play as" them, untick the bots option to give every hero's
orders yourself, or start at a later boss.

**Three players in one browser:** open `http://localhost:8000/?p=1`, `?p=2` and
`?p=3`. Each `p` value is a separate profile with its own key. Join by pasting the
invite link (under "Invite link and text") instead of scanning.

## Publish (GitHub Pages)

Every push to `main` runs `.github/workflows/pages.yml`: `npm ci`, `npm test`,
`npm run build`, then deploys `public/`. One-time setup on GitHub: Settings → Pages →
Build and deployment → Source: **GitHub Actions**.

The site works under any sub-path (`https://<user>.github.io/<repo>/`). On the hosted
https site the app registers a service worker (`src/sw.js`, filled in by
`scripts/build.mjs`) that caches all files, so the installed app opens offline. Each
deploy changes the cache version; an open app shows "New version available".
HTTPS is required for the camera (QR scanning) and for installing.

Icons are drawn from a game sprite by `npm run icons` (`scripts/make-icons.mjs`) and committed.

## Android

See [platforms/android/README.md](platforms/android/README.md): APK builds with nix and a
local F-Droid repo for installing test builds over Wi-Fi. The shell serves `public/`
as app assets, so it needs no changes for game work.

## How it works

**Identity.** On first launch the player creates a Nostr key or imports one (nsec or
hex). The key is stored in the browser's storage for the site (in the Android shell: WebView storage, excluded from backups).

**Pairing.** The host creates a game, which gets a random id and a random 32-byte
secret. The lobby offers it as a QR code, an invite link
(`https://…/#/join/<base64url of the invite json>`), and the older invite text
(`bossrush:{json}`). The QR code is that same link, so the phone's own camera scanner
opens the app and the in-app scanner reads it too; the invite text is kept for
pasting. The link payload lives in the URL fragment, so it never reaches the site
host or link-preview bots, but anyone who gets the link can join — share it only with
the party. When three players have joined, the host's app sends a `lock` event that
fixes the party; later scans and links are ignored.

**Encryption.** Every event is a regular Nostr event of kind `4762` with one tag,
`["s", <game id>]`. Its content is NIP-44 v2 ciphertext, using the game secret as
the conversation key. Relays and outsiders can see which pubkeys post to which game id,
and when, but cannot read anything. Events are signed and checked against the
party list, so nobody can act for another player.

**State.** There is no server and no "current state" event. Each app keeps every event
of its games, and the game state is recomputed from those events by a deterministic
simulation (`src/game.js`). Randomness is seeded from the game id, fight and round,
so all three phones get identical results. Clients are trusted not to cheat.

**Sync.** Apps subscribe to their unfinished games on all relays (their own list plus
the game's) and cache events locally. Players who come back later catch up from the relays.

**Being polite to relays** (`src/relay.js`, `src/session.js`):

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
src/game.js               rules, classes, bosses, deterministic simulation
src/session.js            games, invites, encryption, event cache, relay sync
src/relay.js              minimal, rate-limited Nostr relay pool
src/ui/                   screens (setup, home, join/scan, lobby, battle, heroes, profile)
src/sprites.js            pixel-art sprites
src/demo.js, src/bots.js  solo practice with bot teammates (bots also drive the balance tests)
src/pwa.js, src/sw.js     service worker registration and template
public/                   static site: html, css, manifest, icons (+ built app.js, demo.js, sw.js)
scripts/                  build.mjs (bundle + service worker), make-icons.mjs
test/                     sim, QR, relay and end-to-end tests; screens.sh renders screenshots
platforms/android/        Android WebView shell, APK build and F-Droid scripts
whiteboard/               brainstorming board used to design the game
.github/workflows/        GitHub Pages deploy
```

## Known limits

- The secret key is in browser storage. The app asks the browser to keep it, but
  players should back up their key (nsec) from Profile & relays.
- No notifications: you see "Your move" when you open the app.
- A device that is offline for more than 90 days, or for 14 days after a win, may find
  the events gone from relays. It still has its own copy, but a brand-new install could
  not rebuild that game. You can change the relay list under Profile & relays.
- An invite link (or forwarded QR) can be passed on: the three seats go to whoever
  joins first, and the host locks the party once three are in. Share it only with
  your party.
- The QR code is the invite link itself: a phone's camera scanner opens the site and
  joins (in the browser — the APK has separate storage and no VIEW intent filter), and
  the in-app scanner accepts the same QR. Pasting works with either the link or the
  older `bossrush:` text.
- Keys and games don't move between the website and the APK (separate storage).
