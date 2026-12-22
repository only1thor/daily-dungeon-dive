// Ability tag rules (docs/ability-tags.md).
// Active abilities: force, range (melee|ranged — Self and Party are no longer
// range tags), 1–2 effects, and a target (self | ally-single | ally-all |
// foe-single | foe-all). Passives: force, range and a restricted target (never
// ally-single; foe-single always means the Boss), no effect tag.
import assert from 'node:assert/strict';
import { CLASSES } from '../src/game.js';

const FORCE = ['physical', 'energy'];
const RANGE = ['melee', 'ranged'];
const EFFECTS = ['damage', 'healing', 'status'];
const ACTIVE_TARGETS = ['self', 'ally-single', 'ally-all', 'foe-single', 'foe-all'];
const PASSIVE_TARGETS = ['self', 'ally-all', 'foe-single', 'foe-all'];

let actives = 0, passives = 0;
for (const [clsId, cls] of Object.entries(CLASSES)) {
  const where = clsId;
  assert.ok(Array.isArray(cls.abilities) && cls.abilities.length, `${where}: no active abilities`);
  for (const ab of cls.abilities) {
    const w = `${where}.${ab.id}`;
    assert.ok(FORCE.includes(ab.force), `${w}: bad force ${JSON.stringify(ab.force)}`);
    assert.ok(RANGE.includes(ab.range), `${w}: bad range ${JSON.stringify(ab.range)}`);
    assert.ok(Array.isArray(ab.effects) && ab.effects.length >= 1 && ab.effects.length <= 2,
      `${w}: effects must have 1 or 2 entries`);
    assert.equal(new Set(ab.effects).size, ab.effects.length, `${w}: duplicate effects`);
    for (const e of ab.effects) assert.ok(EFFECTS.includes(e), `${w}: bad effect ${JSON.stringify(e)}`);
    assert.ok(ACTIVE_TARGETS.includes(ab.target), `${w}: bad target ${JSON.stringify(ab.target)}`);
    actives++;
  }

  const p = cls.passive;
  assert.ok(p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.desc === 'string' && p.desc,
    `${where}: missing passive ability`);
  assert.ok(FORCE.includes(p.force), `${where}.passive: bad force ${JSON.stringify(p.force)}`);
  assert.ok(RANGE.includes(p.range), `${where}.passive: bad range ${JSON.stringify(p.range)}`);
  assert.ok(PASSIVE_TARGETS.includes(p.target), `${where}.passive: bad target ${JSON.stringify(p.target)}`);
  assert.notEqual(p.target, 'ally-single', `${where}.passive: Single Ally is not allowed on passives`);
  assert.equal(p.effects, undefined, `${where}.passive: passives have no effect tag`);
  passives++;
}
assert.ok(actives > 0, 'no active abilities found');
assert.ok(passives === Object.keys(CLASSES).length, 'every class needs a passive');

// Self and Party are not Range tags anymore.
assert.ok(!RANGE.includes('self') && !RANGE.includes('party'));

// Edge cases settled by the designer (2026-12-22).
const ab = (cls, id) => CLASSES[cls].abilities.find((a) => a.id === id);
assert.deepEqual(ab('wizard', 'ward').effects, ['status']);
assert.equal(ab('wizard', 'ward').target, 'ally-single');
assert.equal(ab('wizard', 'ward').range, 'ranged');
assert.deepEqual(ab('wizard', 'curse').effects, ['damage', 'status']);
assert.equal(ab('wizard', 'nova').target, 'foe-all');
assert.equal(ab('ranger', 'volley').target, 'foe-all');
assert.equal(ab('warrior', 'taunt').range, 'ranged');
assert.equal(ab('warrior', 'taunt').target, 'self');
assert.deepEqual(ab('warrior', 'taunt').effects, ['status']);
assert.equal(ab('warrior', 'wall').target, 'ally-all');
assert.equal(ab('warrior', 'wall').range, 'ranged');
assert.deepEqual(ab('warrior', 'wall').effects, ['status']);
// Passive tags agreed with the designer on 2026-12-22.
assert.deepEqual(
  [CLASSES.wizard.passive.force, CLASSES.wizard.passive.range, CLASSES.wizard.passive.target],
  ['energy', 'melee', 'self']);
assert.deepEqual(
  [CLASSES.ranger.passive.force, CLASSES.ranger.passive.range, CLASSES.ranger.passive.target],
  ['physical', 'ranged', 'foe-single']);
assert.deepEqual(
  [CLASSES.warrior.passive.force, CLASSES.warrior.passive.range, CLASSES.warrior.passive.target],
  ['physical', 'ranged', 'ally-all']);

console.log(`ability tags: ok (${actives} active, ${passives} passive)`);
