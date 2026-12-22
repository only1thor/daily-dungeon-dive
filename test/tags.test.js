// Ability tag rules (docs/ability-tags.md): every class ability has one force,
// one range and one or two effects, all from the allowed sets.
import assert from 'node:assert/strict';
import { CLASSES } from '../src/game.js';

const FORCE = ['physical', 'energy'];
const RANGE = ['self', 'party', 'melee', 'ranged'];
const EFFECTS = ['damage', 'healing', 'status'];

let count = 0;
for (const [clsId, cls] of Object.entries(CLASSES)) {
  for (const ab of cls.abilities) {
    const where = `${clsId}.${ab.id}`;
    assert.ok(FORCE.includes(ab.force), `${where}: bad force ${JSON.stringify(ab.force)}`);
    assert.ok(RANGE.includes(ab.range), `${where}: bad range ${JSON.stringify(ab.range)}`);
    assert.ok(Array.isArray(ab.effects) && ab.effects.length >= 1 && ab.effects.length <= 2,
      `${where}: effects must have 1 or 2 entries`);
    assert.equal(new Set(ab.effects).size, ab.effects.length, `${where}: duplicate effects`);
    for (const e of ab.effects) assert.ok(EFFECTS.includes(e), `${where}: bad effect ${JSON.stringify(e)}`);
    count++;
  }
}
assert.ok(count > 0, 'no abilities found');

// Edge cases settled by the designer on 2026-12-22.
const ab = (cls, id) => CLASSES[cls].abilities.find((a) => a.id === id);
assert.deepEqual(ab('wizard', 'ward').effects, ['status']);
assert.deepEqual(ab('wizard', 'curse').effects, ['damage', 'status']);
assert.equal(ab('warrior', 'taunt').range, 'ranged');
assert.deepEqual(ab('warrior', 'taunt').effects, ['status']);
assert.equal(ab('warrior', 'wall').range, 'party');
assert.deepEqual(ab('warrior', 'wall').effects, ['status']);

console.log(`ability tags: ok (${count} abilities)`);
