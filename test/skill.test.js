// Skill (Skl) stat: governs the potency of Status and Healing effects (not
// duration, and never damage — Atk governs damage). Skl 10 is the ×1.0 baseline.
import assert from 'node:assert/strict';
import { CLASSES, simulate, skillMult, effectPotency, damageTakenMult, healAmount, SKL_BASE, attackPierce, partyDamageMult } from '../src/game.js';

// Every class carries a numeric Skl stat next to hp/atk/def/spd.
for (const [id, cls] of Object.entries(CLASSES)) {
  assert.equal(typeof cls.skl, 'number', `${id}: missing skl stat`);
  assert.ok(cls.skl > 0, `${id}: skl must be positive`);
}
assert.equal(SKL_BASE, 10);
assert.equal(skillMult(10), 1);
assert.equal(skillMult(15), 1.5);
assert.ok(Math.abs(effectPotency(15, 0.3) - 0.45) < 1e-9);
assert.ok(Math.abs(effectPotency(10, 0.3) - 0.3) < 1e-9);
// Higher Skl means a stronger damage reduction, capped at 90%.
assert.ok(damageTakenMult(15, 0.65) < damageTakenMult(10, 0.65));
assert.ok(Math.abs(damageTakenMult(1000, 0.5) - 0.1) < 1e-9);
// Healing potency scales with Skl and never exceeds the target's max HP.
assert.equal(healAmount(15, 0.2, 100), 30);
assert.equal(healAmount(10, 0.2, 100), 20);
assert.equal(healAmount(15, 1.0, 100), 100);

let clock = 1000, nid = 0;
const ev = (pubkey, p) => ({ id: (nid++).toString(16).padStart(8, '0'), pubkey, created_at: clock++, p });
const pks = ['A'.repeat(64), 'B'.repeat(64), 'C'.repeat(64)];
const party = [
  { name: 'Wiz', cls: 'wizard', type: 'metal' },
  { name: 'Ran', cls: 'ranger', type: 'metal' },
  { name: 'War', cls: 'warrior', type: 'metal' },
];
function startEvents() {
  clock = 1000; nid = 0;
  const session = { id: 'skill-test', host: pks[0] };
  const events = [
    ev(pks[0], { t: 'join', name: 'Ann' }), ev(pks[1], { t: 'join', name: 'Bo' }), ev(pks[2], { t: 'join', name: 'Cy' }),
    ev(pks[0], { t: 'lock', members: pks }),
    ...party.map((ch, i) => ev(pks[i], { t: 'char', char: ch })),
  ];
  return { session, events };
}
function act(events, round, who, ability, target) {
  events.push(ev(pks[who], { t: 'act', fight: 0, round, ability, target }));
  return events;
}

// Ward's shield scales with the wizard's Skl: 30% base × 1.5 at Skl 15.
{
  const { session, events } = startEvents();
  act(events, 1, 0, 'ward', pks[0]);
  act(events, 1, 1, 'shot', 0);
  act(events, 1, 2, 'strike', 0);
  const st = simulate(session, events);
  const wiz = CLASSES.wizard;
  assert.equal(st.party[pks[0]].shield, Math.round(wiz.hp * 0.3 * skillMult(wiz.skl)));
  assert.equal(st.party[pks[0]].shield, 34, 'Skl 15 ward on a 75 HP wizard shields for 34');
}

// Skl must NOT change damage: curse damage stays governed by Atk.
{
  const origSkl = CLASSES.wizard.skl;
  const dotWith = (skl) => {
    CLASSES.wizard.skl = skl;
    const { session, events } = startEvents();
    act(events, 1, 0, 'curse', 0);
    act(events, 1, 1, 'shot', 0);
    act(events, 1, 2, 'strike', 0);
    const st = simulate(session, events);
    const curseLine = st.log.find((l) => l.text.includes('casts Curse'));
    return curseLine && curseLine.text;
  };
  try {
    assert.equal(dotWith(15), dotWith(40), 'curse damage/potency line must not depend on Skl');
  } finally {
    CLASSES.wizard.skl = origSkl;
  }
}

// Shield Wall's damage reduction scales with the warrior's Skl.
{
  const origSkl = CLASSES.warrior.skl;
  const hpAfterRound = (skl) => {
    CLASSES.warrior.skl = skl;
    const { session, events } = startEvents();
    act(events, 1, 0, 'bolt', 0);
    act(events, 1, 1, 'shot', 0);
    act(events, 1, 2, 'wall', null);
    const st = simulate(session, events);
    return pks.reduce((s, pk) => s + st.party[pk].hp, 0);
  };
  try {
    assert.ok(hpAfterRound(30) > hpAfterRound(5), 'higher Skl Shield Wall should reduce more damage');
  } finally {
    CLASSES.warrior.skl = origSkl;
  }
}

// Healing abilities are more effective the higher the caster's Skl.
{
  const wiz = CLASSES.wizard;
  const origAbilities = wiz.abilities;
  const origSkl = wiz.skl;
  wiz.abilities = [...origAbilities,
    { id: 'mend', name: 'Mend', force: 'energy', range: 'ranged', effects: ['healing'], target: 'ally-single', cd: 0, heal: 0.2, desc: 'Test heal.' }];
  const runHeal = (skl) => {
    wiz.skl = skl;
    let { session, events } = startEvents();
    act(events, 1, 0, 'bolt', 0);
    act(events, 1, 1, 'shot', 0);
    act(events, 1, 2, 'strike', 0);
    let st = simulate(session, events);
    // Find the most wounded living ally and heal them in round 2.
    const hurt = [...pks].filter((pk) => st.party[pk].hp > 0)
      .sort((a, b) => st.party[a].hp / st.party[a].max - st.party[b].hp / st.party[b].max)[0];
    const before = st.party[hurt].hp, max = st.party[hurt].max;
    events = act([...events], 2, 0, 'mend', hurt);
    events = act(events, 2, 1, 'shot', 0);
    events = act(events, 2, 2, 'strike', 0);
    st = simulate(session, events);
    const healLine = st.log.find((l) => l.text.includes('Mend') || l.text.includes('heals'));
    return { before, max, healLine };
  };
  try {
    const low = runHeal(5), high = runHeal(20);
    assert.ok(low.healLine && high.healLine, 'healing ability should resolve in the log');
    const amount = (r) => Number((r.healLine.text.match(/\+(\d+) HP/) || [])[1]);
    assert.ok(amount(high) > amount(low), `higher Skl should heal more (${amount(low)} → ${amount(high)})`);
    assert.ok(amount(high) <= healAmount(20, 0.2, high.max), 'heal respects max HP');
  } finally {
    wiz.abilities = origAbilities;
    wiz.skl = origSkl;
  }
}

// Skl applies to Active abilities only — Passives are never raised by it.
{
  const orig = { wizard: CLASSES.wizard.skl, ranger: CLASSES.ranger.skl, warrior: CLASSES.warrior.skl };
  try {
    CLASSES.ranger.skl = 50;
    assert.equal(attackPierce('ranger', 0, 0.1), 0.30000000000000004, 'Keen Eye pierce must not scale with Skl');
    CLASSES.warrior.skl = 50;
    const st = { members: ['W'.repeat(64)], party: { ['W'.repeat(64)]: { hp: 100 } }, chars: { ['W'.repeat(64)]: { cls: 'warrior' } } };
    assert.equal(partyDamageMult(st), 0.9, 'Bulwark reduction must not scale with Skl');
    CLASSES.wizard.skl = 50;
    // Attunement's extra curse round is a duration effect, not potency.
    const a = CLASSES.wizard.abilities.find((x) => x.id === 'curse');
    assert.equal(a.dot.turns, 3, 'Attunement duration stays 3+1 regardless of Skl');
  } finally {
    CLASSES.wizard.skl = orig.wizard; CLASSES.ranger.skl = orig.ranger; CLASSES.warrior.skl = orig.warrior;
  }
}

console.log('skill stat: ok');
