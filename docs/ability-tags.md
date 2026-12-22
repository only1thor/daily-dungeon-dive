# Ability tags (decided 2026-12-22)

Every class ability carries one tag from each of three independent axes:

| Axis | Tags |
| --- | --- |
| Force | Physical · Energy |
| Range | Melee · Ranged |
| Effect | Damage · Healing · Status |

- **Physical** — relies on direct force through a material weapon or projectile.
- **Energy** — non-tangible, indirect effects (heat, waves, currents, corrosion,
  signal disruption, etc.).
- **Melee** — takes place up close with the target.
- **Ranged** — performed at a distance from the target.
- **Damage** — focuses on inflicting harm, reducing HP.
- **Healing** — recovers harm caused to a target, restoring HP.
- **Status** — focuses on inflicting other kinds of effects and conditions.

Later mechanics and systems will interact with these tags, and each class will have
abilities that mainly use particular tags. Tags are orthogonal — an ability combines
one from each axis (e.g. Physical + Melee + Damage, or Energy + Ranged + Status).

Not yet wired into `src/game.js` — the current `CLASSES` ability objects have no tag
fields; tags are design data for upcoming systems.
