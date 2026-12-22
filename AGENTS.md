# Boss Rush — agent notes

Three-player async boss rush; static PWA syncing encrypted Nostr events.
See README.md for how it works and CLAUDE.md for the code rules.

## Commands

```sh
npm ci
npm test        # sim, QR, invite link, relay politeness, 3-player e2e — must pass
npm run build   # public/app.js, public/demo.js, public/sw.js (git-ignored)
npm run dev     # http://localhost:8000
```

## Invite links (decided 2026-12-20)

- Pairing is by **invite link** (primary) or the in-app QR scanner. Do NOT bring back
  "only shared in person" wording in README/manifest/UI.
- Link format: `<site base>#/join/<base64url(JSON invite)>`. The payload is in the
  **fragment** so it never hits GitHub Pages logs or link-preview bots. It reuses the
  exact QR payload (`{v,i,k,h,n,c[,r]}`), so the Nostr event model is unchanged:
  the game key is still a symmetric NIP-44 conversation key; players sign with their
  own keys.
- `src/session.js`: `inviteData()` is the single source for text/link/QR payloads;
  `inviteLink(s, base)` and `fromInviteLink(payload)` convert; `parseInvite(raw)`
  accepts a link, a `#/join/<payload>` fragment, or legacy `bossrush:<json>` text
  (scanner + paste box use it). `c` (host creation time in seconds) rides along so
  old links can be spotted.
- The lobby QR encodes the **invite link** (not the old `bossrush:` text), so a
  phone's native camera scanner opens the app and joins, and the in-app scanner
  reads the same code. `src/ui/game.js` renders the QR from `link`.
- `src/main.js` handles `#/join/<payload>` in `render()` (also after first-run setup):
  it joins, then `history.replaceState` to `#/session/<id>`. Bad payloads show the
  join screen with the error.
- `joinInvite` does not publish a join event if you are already a member (old link
  opened twice is a no-op). Seats are first-come; host `lock` fixes the party at 3.
- Old links: events expire after 90 days / get deleted 14 days after a win, so an old
  link may find an empty lobby. Lobby shows a notice when `created` is 30+ days old.
- Tapping a link opens the site in the browser even when the PWA is installed (same
  origin storage, so same key); the Android APK has separate storage and no VIEW
  intent filter, so links do not open in it.
- The UI "Share invite link" button uses `navigator.share`, falling back to copy.
  Not verifiable in chat — needs a look on a phone.

## Ability tags (decided 2026-12-22)

- Spec in `docs/ability-tags.md`. Every class ability carries three tag axes:
  force (Physical / Energy), range (Self / Party / Melee / Ranged — exactly one),
  effects (one or two of Damage / Healing / Status).
- Trade-off: pure Damage/Healing is stronger; pure Status lasts longer; splitting
  effects weakens each.
- Settled: Ward = Status, Curse = Damage & Status, Taunt = Ranged Status,
  Shield Wall = Party Status.
- Wired into `src/game.js` as `force`, `range`, `effects` on each ability;
  `test/tags.test.js` enforces valid tags. Keep tags when adding abilities.

## Tests

`test/invite.test.js` covers link round-trip, re-open no-op, relay list, old link
timestamp and bad payloads. `test/e2e.test.js` writes screenshot seeds to `test/out/`.
