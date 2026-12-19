// Plays whole games with three bot players against the real simulation.
// Checks determinism (event order must not matter) and prints a balance summary.
import assert from 'node:assert/strict';
import { simulate, CLASSES, TYPES, BOSSES, BEATS, abilityReady } from '../src/game.js';

let clock = 1000, nid = 0;
const ev = (pubkey, p) => ({ id: (nid++).toString(16).padStart(8, '0'), pubkey, created_at: clock++, p });

function bot(st, pk, smart) {
  const c = st.chars[pk], cls = CLASSES[c.cls];
  const alive = st.enemies.filter((e) => e.hp > 0);
  // prefer an enemy our type beats, else the weakest
  const target = (smart && alive.find((e) => BEATS[c.type] === e.type)) || alive.sort((a, b) => a.hp - b.hp)[0];
  const ready = cls.abilities.filter((a) => abilityReady(st, pk, a));
  let ab = ready[0];
  if (smart) {
    const pref = { wizard: ['curse', 'nova', 'bolt'], ranger: ['pierce', 'volley', 'shot'], warrior: ['wall', 'crush', 'taunt', 'strike'] }[c.cls];
    if (c.cls === 'wizard') {
      const low = st.members.find((m) => st.party[m].hp > 0 && st.party[m].hp < st.party[m].max * 0.4);
      if (low && ready.find((a) => a.id === 'ward')) return { ability: 'ward', target: low };
    }
    for (const id of pref) { const a = ready.find((x) => x.id === id); if (a) { ab = a; break; } }
    if (ab.id === 'volley' && alive.length < 2) ab = ready.find((a) => a.id === 'shot');
    if (ab.id === 'nova' && alive.length < 2) ab = ready.find((a) => a.id === 'bolt');
  }
  return { ability: ab.id, target: ab.target === 'ally' ? pk : target.idx };
}

function play(party, smart, seed) {
  const session = { id: 'test-' + seed, host: 'A'.repeat(64) };
  const pks = ['A'.repeat(64), 'B'.repeat(64), 'C'.repeat(64)];
  const events = [ev(pks[0], { t: 'join', name: 'Ann' }), ev(pks[1], { t: 'join', name: 'Bo' }), ev(pks[2], { t: 'join', name: 'Cy' }), ev(pks[0], { t: 'lock', members: pks })];
  party.forEach((ch, i) => events.push(ev(pks[i], { t: 'char', char: ch })));
  let st = simulate(session, events), retries = 0;
  assert.equal(st.phase, 'battle');
  while (st.phase === 'battle' || (st.phase === 'defeat' && retries < 10)) {
    if (st.phase === 'defeat') { events.push(ev(pks[0], { t: 'retry', fight: st.fight })); retries++; }
    else for (const pk of st.waiting) events.push(ev(pk, { t: 'act', fight: st.fight, round: st.round, ...bot(st, pk, smart) }));
    st = simulate(session, events);
    if (st.resolved > 2000) throw new Error('runaway');
  }
  // determinism: shuffled event order gives the same state
  const shuffled = [...events].sort(() => Math.random() - 0.5);
  const st2 = simulate(session, shuffled);
  assert.deepEqual(st2, st);
  return { phase: st.phase, boss: st.boss, rounds: st.resolved, retries };
}

const parties = {
  'mixed types': [{ name: 'Wiz', cls: 'wizard', type: 'toxin' }, { name: 'Ran', cls: 'ranger', type: 'metal' }, { name: 'War', cls: 'warrior', type: 'psychic' }],
  'all metal':   [{ name: 'Wiz', cls: 'wizard', type: 'metal' }, { name: 'Ran', cls: 'ranger', type: 'metal' }, { name: 'War', cls: 'warrior', type: 'metal' }],
  '3 rangers':   [{ name: 'R1', cls: 'ranger', type: 'toxin' }, { name: 'R2', cls: 'ranger', type: 'psychic' }, { name: 'R3', cls: 'ranger', type: 'metal' }],
};

for (const [label, party] of Object.entries(parties)) {
  for (const smart of [false, true]) {
    const runs = Array.from({ length: 20 }, (_, i) => play(party, smart, label + smart + i));
    const wins = runs.filter((r) => r.phase === 'victory').length;
    const avgRounds = Math.round(runs.reduce((s, r) => s + r.rounds, 0) / runs.length);
    const avgRetries = (runs.reduce((s, r) => s + r.retries, 0) / runs.length).toFixed(1);
    const reach = runs.map((r) => r.phase === "victory" ? "W" : r.boss + 1).join("");
    console.log(`${label.padEnd(12)} ${smart ? "smart" : "naive"}: ${wins}/20 cleared, avg ${avgRounds} rounds, avg ${avgRetries} retries, boss reached: ${reach}`);
  }
}

// Lobby rules: a 4th joiner is ignored, battle starts only when all 3 picked.
{
  const session = { id: 'lobby', host: 'H'.repeat(64) };
  const e = [ev('H'.repeat(64), { t: 'join', name: 'H' }), ev('X'.repeat(64), { t: 'char', char: { name: 'early', cls: 'wizard', type: 'metal' } }),
    ev('X'.repeat(64), { t: 'join', name: 'X' }), ev('Y'.repeat(64), { t: 'join', name: 'Y' }), ev('Z'.repeat(64), { t: 'join', name: 'Z' })];
  let st = simulate(session, e);
  assert.deepEqual(st.members, ['H'.repeat(64), 'X'.repeat(64), 'Y'.repeat(64)]);
  assert.equal(st.phase, 'lobby');
  assert.ok(st.chars['X'.repeat(64)], 'char sent before join (clock skew) still counts');
  e.push(ev('H'.repeat(64), { t: 'char', char: { name: 'h', cls: 'warrior', type: 'toxin' } }));
  e.push(ev('Z'.repeat(64), { t: 'char', char: { name: 'z', cls: 'warrior', type: 'toxin' } }));
  assert.equal(simulate(session, e).phase, 'lobby');
  e.push(ev('Y'.repeat(64), { t: 'char', char: { name: 'y', cls: 'ranger', type: 'psychic' } }));
  assert.equal(simulate(session, e).phase, 'lobby', 'no battle before the host locks the party');
  // a lock from anyone but the host is ignored
  e.push(ev('X'.repeat(64), { t: 'lock', members: ['H'.repeat(64), 'X'.repeat(64), 'Z'.repeat(64)] }));
  assert.equal(simulate(session, e).phase, 'lobby');
  e.push(ev('H'.repeat(64), { t: 'lock', members: ['H'.repeat(64), 'X'.repeat(64), 'Y'.repeat(64)] }));
  // a joiner with an earlier clock after the lock cannot take a seat
  e.push({ ...ev('W'.repeat(64), { t: 'join', name: 'W' }), created_at: 1 });
  st = simulate(session, e);
  assert.equal(st.phase, 'battle');
  assert.ok(!st.members.includes('W'.repeat(64)));
  assert.equal(st.enemies[0].name, BOSSES[0].enemies[0].name);
  assert.deepEqual(st.waiting.length, 3);
  console.log('lobby rules: ok');
}
console.log('types:', Object.keys(TYPES).join(', '), '— all tests passed');
