# Ability tags (decided 2026-12-22)

Every class **Active** ability carries three tag axes:

- **Force** — Physical or Energy (one).
- **Range** — Self, Party, Melee or Ranged (exactly one).
- **Effect** — one or two of Damage, Healing, Status.

## Definitions

- **Physical** — relies on direct force through a material weapon or projectile.
- **Energy** — non-tangible, indirect effects (heat, waves, currents, corrosion,
  signal disruption, etc.).
- **Melee** — takes place up close with the target.
- **Ranged** — performed at a distance from the target.
- **Self** — affects the caster.
- **Party** — targets the party (an ally or the whole party).
- **Damage** — focuses on inflicting harm, reducing HP.
- **Healing** — recovers harm caused to a target, restoring HP.
- **Status** — focuses on inflicting other kinds of effects and conditions.

## Trade-offs

- A Damage-only ability deals more damage than a Damage & Healing ability (and a
  Healing-only ability heals more than a Healing & Damage one).
- A pure Status ability inflicts a longer-term status than a Status & Damage or
  Status & Healing ability.
- In general: splitting the effect tag weakens each effect.

Later mechanics and systems interact with these tags, and each class will have
abilities that mainly use particular tags. Tags are orthogonal — an ability combines
one value from each axis.

## Current class abilities

| Class | Ability | Force | Range | Effect |
| --- | --- | --- | --- | --- |
| Wizard | Arcane Bolt | Energy | Ranged | Damage |
| Wizard | Nova | Energy | Ranged | Damage |
| Wizard | Curse | Energy | Ranged | Damage & Status |
| Wizard | Ward | Energy | Party | Status |
| Ranger | Shot | Physical | Ranged | Damage |
| Ranger | Quick Shot | Physical | Ranged | Damage |
| Ranger | Piercing Arrow | Physical | Ranged | Damage |
| Ranger | Volley | Physical | Ranged | Damage |
| Warrior | Strike | Physical | Melee | Damage |
| Warrior | Crushing Blow | Physical | Melee | Damage |
| Warrior | Taunt | Physical | Ranged | Status |
| Warrior | Shield Wall | Physical | Party | Status |

Edge cases settled by the designer (2026-12-22): Ward is Status (a shield is not HP
recovery); Curse is Damage & Status; Taunt is Ranged Status; Shield Wall is Party
Status. Ward and Shield Wall target allies, hence Party range.

Tags are live in `src/game.js` on every `CLASSES[*].abilities[*]` entry as
`force`, `range` and `effects`; `test/tags.test.js` checks the allowed values.
