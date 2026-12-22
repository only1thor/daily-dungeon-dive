# Boss Rush — agent notes

Three-player async boss rush; static PWA syncing encrypted Nostr events.
See README.md for how it works and CLAUDE.md for the code rules.

## Commands

```sh
npm ci
npm test        # sim, tags, boss handover, QR, invite link, relay politeness, 3-player e2e — must pass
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

- Spec in `docs/ability-tags.md`. Each class has **Active Abilities** and one
  **Passive Ability**.
- Active ability tags: `force` (physical / energy), `range` (melee / ranged —
  Self and Party are NOT range tags), `effects` (one or two of damage / healing /
  status), `target` (self | ally-single | ally-all | foe-single | foe-all).
- Passive tags: `force`, `range`, `target` only — no `effects`; target may be
  self, ally-all, foe-single (always the Boss) or foe-all, **never ally-single**.
- Settled: Ward = Status, Ally · Single, Ranged; Curse = Damage & Status;
  Taunt = Ranged Status, Target Self; Shield Wall = Ranged Status, Ally · All;
  Nova / Volley = Foe · All.
- Passives: Wizard **Attunement** (energy/melee/self — curses last +1 round),
  Ranger **Keen Eye** (physical/ranged/foe-single — +20% armour pierce vs Boss
  only), Warrior **Bulwark** (physical/melee/ally-all — party takes 10% less
  damage while the warrior stands; does not stack). On passives, Range says how
  the effect is achieved (Bulwark = the warrior blocking attacks in close range).
- Wired into `src/game.js` as `force`, `range`, `effects`, `target` on each
  active ability and `passive: {id,name,force,range,target,desc}` per class;
  `test/tags.test.js` and `test/passives.test.js` enforce tags and mechanics.
  `attackPierce()` / `partyDamageMult()` are exported pure helpers.
- UI: class picker lists Active and Passive abilities; battle buttons are
  "ACTIVE ABILITIES" only. Passives are not shown in the battle panel yet.

## Boss-defeat handover (decided 2026-12-22)

- **Rules** (`src/game.js`): the round ends the instant the last foe falls. No
  further actions, and no curse/poison ticks, after that; the log stops at
  `… falls!` + `… is defeated!`. Safe for games in progress: `startFight()` heals
  and clears dots for the next boss anyway, so only the log of the killing round
  changes.
- Every log entry carries `fight`, `round` and `boss` tags so the screen knows
  which round and boss a line belongs to.
- **Screen staging** lives in `src/flow.js` (pure, no DOM; tested by
  `test/flow.test.js`). `reconcile(view, st, now)` returns the screen's `view`:
  `battle` → after the boss falls `aftermath` (the fallen boss stays on screen
  while its final round's hit numbers play out, `aftermathMs(lines)`) → `intro`
  (the next boss enters with a `.boss-in` name card and `.battle.intro` CSS
  animation, `INTRO_MS` 1.7 s, no input) → `battle`.
- `screenLines(view, st)` drops lines from any other boss: the new boss must NEVER
  take the previous boss's damage numbers. `ui.played` (round key) plays each
  round's numbers exactly once.
- `ui/game.js` arms one `ui.timer` for `view.until` and re-renders; `battleBusy(id)`
  lets the demo hold its bots during the transition. Input is ignored while
  `stage !== 'battle'`.
- Log steps are `LOG_START_MS` / `LOG_STEP_MS` in `src/flow.js` — `playLog` uses
  them, so `aftermathMs` stays in sync with the animation.

## Skill stat (decided 2026-12-22)

- Every class has a fifth stat, **Skill** (abbreviated **Skl**), next to
  hp/atk/def/spd: Wizard 15, Ranger 10, Warrior 12. Skl 10 is the ×1.0 baseline.
- Skl governs the **potency** of Status and Healing effects — never duration,
  and never damage (Atk governs damage, including Curse's damage-over-time).
  It scales potency directly like Atk scales damage: `skillMult(skl) = skl / 10`
  (`SKL_BASE = 10`).
- **Active abilities only**: Skl never affects Passive abilities (Attunement,
  Keen Eye, Bulwark are fixed, and `test/skill.test.js` guards that).
- Pure helpers in `src/game.js`: `skillMult`, `effectPotency` (fraction powers,
  e.g. Ward's shield), `damageTakenMult` (status damage reduction — Shield Wall,
  Taunt — capped at 90%), `healAmount` (healing abilities, capped at max HP).
- Applied: Ward's shield = base 30% × skillMult; Shield Wall's 35% reduction
  and Taunt's 50% reduction grow with Skl; healing abilities (any ability with
  `heal: <fraction>`) heal `healAmount`. No class currently has a Healing
  ability, but the resolver branch is wired and tested.
- `skl` is shown as `SKL` in the class picker stat line and the battle hero
  panel. `test/skill.test.js` covers the stat, scaling, non-effect on damage,
  and the healing path.

## Battle layout & log overlay (decided 2026-12-22)

- Battle screen order is **topbar → sky → field → turns → panel**: the round/character
  banner (`.turns`) sits directly above the skill/attack selector (`.panel`), not
  between sky and field.
- The battle log is **no longer inline in the panel**; `.msg` in the panel only carries
  outcome messages (victory/defeat/retry/"Your move!"), and is omitted when empty.
- A top-bar button (📜, `.logbtn`, `aria-label="Battle log"`) opens a battle log
  **overlay** (`.overlay` > `.logpanel` > `.loghead` + `.log`); the overlay shows the
  same `screenLines(view, st)` lines as before, plus an ✕ (`.logclose`) to dismiss.
  Open state is `battleUi[id].log`, preserved across re-renders. Empty log shows
  "Nothing has happened yet."
- `topbar(app, title, back, extra)` takes an optional array of extra nodes (used for
  the battle-log button).
- **Turn order window** (decided 2026-12-22): a top-bar button ⏱ (`.orderbtn`,
  `aria-label="Turn order"`) sits next to the battle log button and opens an overlay
  (`.overlay` > `.orderpanel`, same head/✕ pattern, `.order` rows `.orow.side-hero` /
  `.side-foe`, `.is-you` for your own hero)
  listing the current round's combatants first-to-last, top-to-bottom: number, type
  icon, name, `acts first` tag on a priority ability, SPD. Open flags are separate
  (`battleUi[id].log` / `.order`); opening one closes the other.
- The order comes from `turnQueue(st, chosen = st.chosen)` in `src/game.js` — the
  exact helper `resolveRound` uses: priority abilities first (speed + 100), then
  speed descending, ties by key (`e0` before `p<pk>`). Dead heroes and dead foes are
  excluded. A hero who has not picked yet is listed at plain speed; a chosen ability
  on cooldown falls back to the class's first ability (no priority).
  `test/turnorder.test.js` guards the ordering and that the round log matches it.
- **CSS class collision pitfall (came back from the phone 2026-12-22):** the battle
  sprite rules `.hero { position: absolute }` and `.foe { position: absolute }` are
  global, not scoped to `.field`. Naming the turn-order rows `hero`/`foe` ripped every
  row out of the panel and stacked them in the screen's bottom-left corner. Never reuse
  `hero`/`foe`/`dmg` outside the battle field; rows use `side-hero`/`side-foe`. The
  jsdom smoke harness checks that no element in `.orderpanel` wears a class that
  `public/style.css` pins to `position: absolute` (layout-blind tests miss this).

## Tests

`test/invite.test.js` covers link round-trip, re-open no-op, relay list, old link
timestamp and bad payloads. `test/flow.test.js` covers the boss-defeat handover
(nothing acts after the boss falls, tagging, aftermath → intro → battle staging).
`test/skill.test.js` covers the Skl stat and status/healing potency scaling.
`test/turnorder.test.js` covers `turnQueue()`: priority first, speed order, ties,
dead combatants skipped, and that a resolved round's log follows it.
`test/e2e.test.js` writes screenshot seeds to `test/out/`.
