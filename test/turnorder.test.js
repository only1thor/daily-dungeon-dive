// Turn order: turnQueue() is the single source for both the fight (resolveRound)
// and the battle screen's turn-order window.
import assert from 'node:assert/strict';
import { simulate, turnQueue, BOSSES } from '../src/game.js';

let clock = 5000, nid = 0;
const pks = ['A'.repeat(64), 'B'.repeat(64), 'C'.repeat(64)];
const session = { id: 'order', host: pks[0] };
const party = [
  { name: 'Rynn', cls: 'ranger', type: 'metal' },   // spd 14
  { name: 'Mira', cls: 'wizard', type: 'toxin' },    // spd 10
  { name: 'Brakk', cls: 'warrior', type: 'psychic' },// spd 7
];
const events = [];
const add = (pk, p) => events.push({ id: (nid++).toString(16).padStart(8, '0'), pubkey: pk, created_at: clock++, p });
party.forEach((c, i) => add(pks[i], { t: 'join', name: 'P' + i }));
add(pks[0], { t: 'lock', members: pks });
party.forEach((c, i) => add(pks[i], { t: 'char', char: c }));

const st0 = simulate(session, events);
const keys = (q) => q.map((x) => x.key);
const names = (st, q) => q.map((x) => (x.who === 'e' ? st.enemies[x.i].name : st.chars[x.m].name));
const clone = (st) => structuredClone(st);

// ---- 1. nobody has picked: plain speed order, heroes and foes together ---------
assert.equal(st0.phase, 'battle');
assert.equal(BOSSES[0].enemies[0].spd, 9);
assert.deepEqual(keys(turnQueue(st0, {})), ['p' + pks[0], 'p' + pks[1], 'e0', 'p' + pks[2]],
  'ranger 14, wizard 10, Rustjaw 9, warrior 7');
assert.deepEqual(names(st0, turnQueue(st0, {})), ['Rynn', 'Mira', 'Rustjaw', 'Brakk']);

// ---- 2. priority abilities jump to the front, ordered by their boosted speed ---
let q = turnQueue(st0, {
  [pks[0]]: { ability: 'quick', target: 0 },   // ranger priority, 14 + 100
  [pks[1]]: { ability: 'ward', target: pks[0] }, // wizard priority, 10 + 100
  [pks[2]]: { ability: 'taunt', target: null },  // warrior priority, 7 + 100
});
assert.deepEqual(keys(q), ['p' + pks[0], 'p' + pks[1], 'p' + pks[2], 'e0'], 'priority first, then by speed');
assert.deepEqual(q.map((x) => x.spd), [114, 110, 107, 9]);
assert.deepEqual(q.map((x) => !!(x.ab && x.ab.priority)), [true, true, true, false]);

// An ability still on cooldown falls back to the class's first ability (no priority).
q = turnQueue(st0, { [pks[2]]: { ability: 'taunt', target: null } });
const stCd = clone(st0);
stCd.party[pks[2]].cd.taunt = 5;
assert.deepEqual(keys(turnQueue(stCd, { [pks[2]]: { ability: 'taunt', target: null } })), ['p' + pks[0], 'p' + pks[1], 'e0', 'p' + pks[2]],
  'a cooling-down priority ability does not jump the queue');
assert.equal(q[0].key, 'p' + pks[2], 'ready taunt does jump it');

// ---- 3. the dead are out of the order (heroes and foes alike) ------------------
const stDead = clone(st0);
stDead.party[pks[0]].hp = 0;
stDead.enemies[0].hp = 0;
assert.deepEqual(keys(turnQueue(stDead, {})), ['p' + pks[1], 'p' + pks[2]], 'dead hero and dead foe are skipped');

// ---- 4. equal speed: ties break by key, the same rule everywhere ---------------
const stTie = clone(st0);
stTie.enemies[0].spd = 10; // ties with the wizard; 'e0' sorts before 'p' + pk
assert.deepEqual(keys(turnQueue(stTie, {})), ['p' + pks[0], 'e0', 'p' + pks[1], 'p' + pks[2]], 'tie: foe (e0) before wizard (p…)');

// ---- 5. the fight really uses this order ---------------------------------------
// Everyone picks a priority ability; the log's actors must come out in queue order.
const chosen = {
  [pks[0]]: { t: 'act', fight: 0, round: 1, ability: 'quick', target: 0 },
  [pks[1]]: { t: 'act', fight: 0, round: 1, ability: 'ward', target: pks[0] },
  [pks[2]]: { t: 'act', fight: 0, round: 1, ability: 'taunt', target: null },
};
const expectOrder = names(st0, turnQueue(st0, chosen));
for (const [pk, p] of Object.entries(chosen)) add(pk, p);
const st1 = simulate(session, events);
const actors = st1.log.slice(0, 4).map((l) => l.text.split(' ')[0]);
assert.deepEqual(actors, expectOrder, 'round log actors follow turnQueue: ' + actors.join(', '));
assert.equal(expectOrder.join(','), 'Rynn,Mira,Brakk,Rustjaw');

// The window must agree with the fight's own queue: check simulate's order matches
// what turnQueue reported for that round (st1.log was produced by resolveRound).
for (const [i, nm] of expectOrder.entries()) {
  assert.ok(st1.log[i].text.startsWith(nm + ' '), 'log line ' + i + ' is ' + nm + ': ' + st1.log[i].text);
}
// No choices yet next round → back to speed order, and it starts where we expect.
assert.equal(st1.waiting.length, 3, 'next round waits for everyone');
assert.deepEqual(names(st1, turnQueue(st1, {})).slice(0, 2), ['Rynn', 'Mira']);

console.log('turn order: ok — priority + speed order, dead excluded, ties broken, matches resolveRound');
