# Boss Rush

Three-player async boss rush; a static web app (PWA) that syncs encrypted game
events over Nostr. See README.md for how it works.

## Focus

Game work happens in `src/`, `public/` and `test/`. `platforms/android/` is a thin
WebView shell that serves `public/` unchanged: leave it alone unless the task is
about Android itself. `whiteboard/` is a design board for mockups.

## Commands

```sh
npm ci
npm test        # must pass before committing
npm run build   # public/app.js, public/demo.js, public/sw.js (all git-ignored)
npm run dev     # http://localhost:8000; solo practice at /demo.html
```

## Rules that matter

- `src/game.js` `simulate()` must stay deterministic and pure: every client replays
  the same events and must reach the same state. Randomness only from the seeded RNG.
  Changing rules changes the outcome of games already in progress.
- Game state is never stored or sent, only events (`join`, `lock`, `char`, `act`, `retry`).
- Be polite to relays: everything goes through the rate-limited pool in `src/relay.js`;
  events carry expiration and alt tags (`src/session.js`).
- The solo demo (`src/demo.js`) reuses the real rules and battle UI, so game changes
  show up there automatically; check them with it.
- Bot behaviour (`src/bots.js`) drives the balance numbers printed by `test/sim.test.js`;
  rerun it after balance changes.
- Layout is portrait and must fit a phone screen without scrolling in battle (360×640 and up).
- Plain JS ES modules, no framework; esbuild bundles. Paths in `public/` must stay
  relative (the site is served from a GitHub Pages sub-path).
