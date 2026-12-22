# Ability tags (decided 2026-12-22, revised 2026-12-22)

Every class has **Active Abilities** and one **Passive Ability**.

Active abilities carry four tag axes:

- **Force** — Physical or Energy (one).
- **Range** — Melee or Ranged (one). Self and Party are no longer range tags.
- **Effect** — one or two of Damage, Healing, Status.
- **Target** — Self, Ally · Single, Ally · All, Foe · Single or Foe · All.

Passive abilities carry Force, Range and Target, but no Effect tag.

## Definitions

- **Physical** — relies on direct force through a material weapon or projectile.
- **Energy** — non-tangible, indirect effects (heat, waves, currents, corrosion,
  signal disruption, etc.).
- **Melee** — takes place up close with the target.
- **Ranged** — performed at a distance from the target.
- **Damage** — focuses on inflicting harm, reducing HP.
- **Healing** — recovers harm caused to a target, restoring HP.
- **Status** — focuses on inflicting other kinds of effects and conditions.

### Target

The Target tag has two axes, **Ally / Foe** and **Single / All**, plus **Self**.

- **Ally** — the player side (the party).
- **Foe** — the Boss and any minions on its side.
- **Single** — one target; **All** — everyone on that side. Ally · All replaces
  the old Party range.
- **Self** — the ability affects the user only (unless another later mechanic or
  ability says otherwise).

So the five active targets are: Self, Ally · Single, Ally · All, Foe · Single,
Foe · All.

### Passive targets

Passives use the same force and range tags, and a restricted Target set:

- **Self** — affects only the hero who owns the passive.
- **All Allies** — the whole party.
- **All Foes** — the Boss and its minions.
- **Single Foe** — always the Boss (no target picking, to avoid the same
  confusion as Single Ally).
- **Single Ally is never allowed on a passive** — it would need a target choice.

On passives, **Range** also says how the effect is achieved: a warrior moving and
blocking attacks in close range has a Melee passive, an archer picking the Boss's
armour apart from afar has a Ranged one.

Passives in `src/game.js` are `CLASSES[*].passive` with `id`, `name`, `force`,
`range`, `target`, `desc`; `test/tags.test.js` enforces the rules above.

### Skill (Skl) and effects

Each class also has a **Skill (Skl)** stat. Skl governs the potency of **Status**
and **Healing** effects only — never their duration, and never damage (Atk
governs damage). It scales potency directly, the same way Atk scales damage,
with Skl 10 as the ×1.0 baseline: a Status or Healing ability's power grows
linearly with the caster's Skl. Skl applies to **Active abilities only**; it
never raises or changes Passive abilities.

## Trade-offs

- A Damage-only ability deals more damage than a Damage & Healing ability (and a
  Healing-only ability heals more than a Healing & Damage one).
- A pure Status ability inflicts a longer-term status than a Status & Damage or
  Status & Healing ability.
- In general: splitting the effect tag weakens each effect.

Later mechanics and systems interact with these tags, and each class will have
abilities that mainly use particular tags. Tags are orthogonal — an ability combines
one value from each axis.

## Active Abilities

| Class | Ability | Force | Range | Effect | Target |
| --- | --- | --- | --- | --- | --- |
| Wizard | Arcane Bolt | Energy | Ranged | Damage | Foe · Single |
| Wizard | Nova | Energy | Ranged | Damage | Foe · All |
| Wizard | Curse | Energy | Ranged | Damage & Status | Foe · Single |
| Wizard | Ward | Energy | Ranged | Status | Ally · Single |
| Ranger | Shot | Physical | Ranged | Damage | Foe · Single |
| Ranger | Quick Shot | Physical | Ranged | Damage | Foe · Single |
| Ranger | Piercing Arrow | Physical | Ranged | Damage | Foe · Single |
| Ranger | Volley | Physical | Ranged | Damage | Foe · All |
| Warrior | Strike | Physical | Melee | Damage | Foe · Single |
| Warrior | Crushing Blow | Physical | Melee | Damage | Foe · Single |
| Warrior | Taunt | Physical | Ranged | Status | Self |
| Warrior | Shield Wall | Physical | Ranged | Status | Ally · All |

Edge cases settled by the designer (2026-12-22): Ward is Status (a shield is not HP
recovery) and targets a single ally; Curse is Damage & Status; Taunt is Ranged
Status with Target Self; Shield Wall is Status targeting All Allies; Nova and
Volley hit All Foes. Ward and Shield Wall are Ranged now that Party is gone.

## Passive Abilities

| Class | Passive | Force | Range | Target | Effect |
| --- | --- | --- | --- | --- | --- |
| Wizard | Attunement | Energy | Melee | Self | Curses you lay last 1 round longer (Curse ticks 4 rounds). |
| Ranger | Keen Eye | Physical | Ranged | Foe · Single (Boss) | Your attacks ignore 20% of the Boss's armour. |
| Warrior | Bulwark | Physical | Melee | Ally · All | All allies take 10% less damage while you stand. |

Passive mechanics live in `src/game.js` as pure helpers (`attackPierce`,
`partyDamageMult`; the Attunement bonus is applied where curses are laid) so
`test/passives.test.js` can check them directly. Boosts apply only while the
passive's owner is alive; Bulwark does not stack.

Active ability tags are live in `src/game.js` on every
`CLASSES[*].abilities[*]` entry as `force`, `range`, `effects` and `target`;
`test/tags.test.js` checks the allowed values.
