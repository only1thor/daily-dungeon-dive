// Passive ability mechanics (docs/ability-tags.md).
import assert from 'node:assert/strict';
import { simulate, attackPierce, partyDamageMult } from '../src/game.js';

let clock = 1000, nid = 0;
const ev = (pubkey, p) => ({ id: (nid++).toString(16).padStart(8, '0'), pubkey, created_at: clock++, p });
const pks = ['A'.repeat(64), 'B'.repeat(64), 'C'.repeat(64)];

// --- Attunement (wizard, Self): curses the wizard applies last 1 round longer.
// A party of three wizards curses the first boss on round 1, then wards itself
// so the boss survives long enough to count every curse tick. Curse is 3 rounds
// + 1 from Attunement, so ticks must land at the end of rounds 1–4 and not 5.
{
  const session = { id: 'attune', host: pks[0] };
  const events = [
    ev(pks[0], { t: 'join', name: 'W1' }), ev(pks[1], { t: 'join', name: 'W2' }), ev(pks[2], { t: 'join', name: 'W3' }),
    ev(pks[0], { t: 'lock', members: pks }),
  ];
  pks.forEach((pk, i) => events.push(ev(pk, { t: 'char', char: { name: 'W' + (i + 1), cls: 'wizard', type: 'metal' } })));
  let st = simulate(session, events);
  assert.equal(st.phase, 'battle');
  while (st.phase === 'battle' && st.resolved < 8) {
    for (const pk of st.waiting) {
      const P = st.party[pk];
      const wardReady = (P.cd.ward || 0) <= st.round;
      const act = st.round === 1 ? { ability: 'curse', target: 0 }
        : wardReady ? { ability: 'ward', target: pk }
        : { ability: 'ward', target: pk }; // falls back to the first ability if not ready
      events.push(ev(pk, { t: 'act', fight: st.fight, round: st.round, ...act }));
    }
    st = simulate(session, events);
  }
  const tickRounds = [...new Set(st.history.filter((l) => l.round && l.text.includes("s curse.")).map((l) => l.round))];
  assert.deepEqual(tickRounds, [1, 2, 3, 4], 'Attunement curse must tick for 4 rounds');
  const round5 = st.history.filter((l) => l.round === 5);
  assert.ok(round5.length > 0, 'expected the fight to reach round 5');
  assert.ok(!round5.some((l) => l.text.includes("s curse.")), 'no curse tick after round 4');
}

// --- Keen Eye (ranger, Single Foe = Boss): +20% armour ignored on the Boss only.
assert.equal(attackPierce('ranger', 0, 0), 0.2);
assert.ok(Math.abs(attackPierce('ranger', 0, 0.8) - 1) < 1e-9);
assert.equal(attackPierce('ranger', 1, 0), 0, 'minions are not the Boss');
assert.equal(attackPierce('wizard', 0, 0), 0, 'other classes get no pierce');
assert.equal(attackPierce('warrior', 0, 0.5), 0.5, 'base pierce passes through');

// --- Bulwark (warrior, All Allies): allies take 10% less damage while a living
// warrior with the passive is in the party.
const party = (hp, cls) => ({
  members: pks,
  party: { [pks[0]]: { hp: hp[0] }, [pks[1]]: { hp: hp[1] }, [pks[2]]: { hp: hp[2] } },
  chars: { [pks[0]]: { cls: cls[0] }, [pks[1]]: { cls: cls[1] }, [pks[2]]: { cls: cls[2] } },
});
assert.equal(partyDamageMult(party([100, 100, 100], ['warrior', 'wizard', 'ranger'])), 0.9);
assert.equal(partyDamageMult(party([100, 0, 100], ['wizard', 'warrior', 'ranger'])), 1, 'knocked-out warrior protects nobody');
assert.equal(partyDamageMult(party([100, 100, 100], ['wizard', 'wizard', 'ranger'])), 1, 'no warrior, no Bulwark');
assert.equal(partyDamageMult(party([100, 100, 100], ['warrior', 'warrior', 'warrior'])), 0.9, 'does not stack');

console.log('passives: ok');
