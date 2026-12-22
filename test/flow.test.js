// Boss-defeat handover: the rules stop the round when the last foe falls, and the
// battle screen holds the fallen boss while its last round plays out before the
// next boss walks in. Both halves are headless here (src/flow.js has no DOM).
import assert from 'node:assert/strict';
import { simulate, BOSSES } from '../src/game.js';
import { botAction } from '../src/bots.js';
import {
  reconcile, FIRST_VIEW, aftermathMs, defeatedRound, screenLines, roundKey,
  INTRO_MS, AFTERMATH_TAIL_MS, LOG_STEP_MS,
} from '../src/flow.js';

let clock = 1000, nid = 0;
const ev = (pubkey, p) => ({ id: (nid++).toString(16).padStart(8, '0'), pubkey, created_at: clock++, p });
const pks = ['A'.repeat(64), 'B'.repeat(64), 'C'.repeat(64)];

// ---- 1. rules: nothing happens after the boss is defeated ----------------------
let kills = 0, poisonSkips = 0, tagChecked = 0;
function checkKill(before, after, label) {
  const log = after.log;
  assert.ok(log.length > 0, label + ': killing round has a log');
  const last = log[log.length - 1];
  assert.equal(last.kind, 'win', label + ': the round ends on the "defeated" line, got ' + JSON.stringify(last.text));

  // Every line in the killing round belongs to the fight/boss that just ended.
  for (const l of log) {
    assert.equal(l.boss, before.boss, label + ': line tagged with its boss');
    assert.equal(l.fight, before.fight, label + ': line tagged with its fight');
    assert.equal(typeof l.round, 'number', label + ': line tagged with its round');
    tagChecked++;
  }

  // After the last foe falls: only the "is defeated" line — no leftover attacks.
  let fall = -1;
  log.forEach((l, i) => { if (l.kind === 'down' && String(l.target).startsWith('e')) fall = i; });
  assert.ok(fall >= 0, label + ': a foe falls line exists');
  const after2 = log.slice(fall + 1);
  assert.deepEqual(after2.map((l) => l.kind), ['win'],
    label + ': nothing acts after the boss falls, got: ' + after2.map((l) => l.text).join(' | '));
  // Hero poison only ever ticks at the end of a round, so it must not show up at all
  // once the boss fell mid-round. (Enemy curses earlier in the same round are fine.)
  assert.ok(!log.some((l) => /poison damage/.test(l.text)), label + ': hero poison does not tick after the kill');

  // The party was carrying poison into that round at least sometimes, so the skip above is real.
  if (Object.values(before.party).some((P) => P.dots.length)) poisonSkips++;

  // The next fight starts clean (party full, no dots).
  if (after.phase === 'battle') {
    for (const m of after.members) {
      assert.equal(after.party[m].hp, after.party[m].max, label + ': party is healed for the next boss');
      assert.equal(after.party[m].dots.length, 0, label + ': no poison carries into the next boss');
    }
  }
  kills++;
}

for (let seed = 0; seed < 8; seed++) {
  const session = { id: 'flow-' + seed, host: pks[0] };
  const events = [ev(pks[0], { t: 'join', name: 'Ann' }), ev(pks[1], { t: 'join', name: 'Bo' }), ev(pks[2], { t: 'join', name: 'Cy' }),
    ev(pks[0], { t: 'lock', members: pks }),
    ev(pks[0], { t: 'char', char: { name: 'Wiz', cls: 'wizard', type: 'toxin' } }),
    ev(pks[1], { t: 'char', char: { name: 'Ran', cls: 'ranger', type: 'metal' } }),
    ev(pks[2], { t: 'char', char: { name: 'War', cls: 'warrior', type: 'psychic' } })];
  let st = simulate(session, events), retries = 0;
  for (let i = 0; i < 400 && st.phase !== 'victory'; i++) {
    if (st.phase === 'defeat') {
      if (++retries > 10) break;
      events.push(ev(pks[0], { t: 'retry', fight: st.fight }));
    } else {
      for (const pk of st.waiting) events.push(ev(pk, { t: 'act', fight: st.fight, round: st.round, ...botAction(st, pk, true) }));
    }
    const before = st;
    st = simulate(session, events);
    const won = st.phase === 'victory' && before.phase !== 'victory';
    if (st.boss > before.boss || won) checkKill(before, st, `seed ${seed} boss ${before.boss}`);
    // every logged line on every state is tagged
    for (const l of st.history) assert.equal(typeof l.boss, 'number', 'history lines are tagged');
  }
}
assert.ok(kills >= 8 * 3, 'checked a decent number of boss kills: ' + kills);
assert.ok(poisonSkips > 0, 'at least one boss fell while the party was poisoned (the skip is exercised)');

// ---- 2. screen staging: the new boss never inherits the old boss's damage -----
{
  const session = { id: 'flow-stage', host: pks[0] };
  const events = [ev(pks[0], { t: 'join', name: 'Ann' }), ev(pks[1], { t: 'join', name: 'Bo' }), ev(pks[2], { t: 'join', name: 'Cy' }),
    ev(pks[0], { t: 'lock', members: pks }),
    ev(pks[0], { t: 'char', char: { name: 'Wiz', cls: 'wizard', type: 'toxin' } }),
    ev(pks[1], { t: 'char', char: { name: 'Ran', cls: 'ranger', type: 'metal' } }),
    ev(pks[2], { t: 'char', char: { name: 'War', cls: 'warrior', type: 'psychic' } })];
  let st = simulate(session, events);
  let prev = st, retries = 0;
  while (st.boss === 0 && st.phase !== 'victory') {
    if (st.phase === 'defeat') {
      if (++retries > 10) break;
      events.push(ev(pks[0], { t: 'retry', fight: st.fight }));
    } else {
      for (const pk of st.waiting) events.push(ev(pk, { t: 'act', fight: st.fight, round: st.round, ...botAction(st, pk, true) }));
    }
    prev = st;
    st = simulate(session, events);
  }
  assert.equal(st.boss, 1, 'reached the second boss');
  assert.equal(st.enemies[0].name, BOSSES[1].enemies[0].name, 'state already holds the next boss');

  // state.log still holds the killing round, tagged with boss 0
  assert.ok(st.log.every((l) => l.boss === 0), 'st.log is the killing round of boss 0');

  // first look at boss 0 -> plain battle
  let view = reconcile({ ...FIRST_VIEW }, prev, 0);
  assert.deepEqual(view, { boss: 0, stage: 'battle', until: 0 });

  // the killing round resolved: hold boss 0, replay its final round
  const t0 = 10_000;
  view = reconcile(view, st, t0);
  assert.equal(view.stage, 'aftermath');
  assert.equal(view.boss, 0, 'screen stays on the fallen boss');
  assert.equal(view.until, t0 + aftermathMs(view.lines));
  assert.ok(view.lines.length >= 2, 'aftermath has the killing round to replay');
  assert.equal(view.lines[view.lines.length - 1].kind, 'win');
  assert.deepEqual(view.lines, defeatedRound(st, 0));
  assert.ok(view.lines.some((l) => l.kind === 'hit' && l.amount), 'aftermath replays the damage numbers');

  // animating during the aftermath: lines are boss 0's, and there is really time for them
  const played = screenLines(view, st);
  assert.deepEqual(played, view.lines);
  const lastNumberAt = 150 + (played.length - 1) * LOG_STEP_MS;
  assert.ok(lastNumberAt + 1100 <= view.until - t0, 'aftermath lasts until the last number has faded');
  assert.ok(AFTERMATH_TAIL_MS > 0, 'and then leaves a pause');
  assert.equal(roundKey(played), '0:' + played[played.length - 1].round);

  // a re-render before the timer: still the aftermath, still boss 0
  assert.equal(reconcile(view, st, t0 + 500), view);

  // timer fires: the next boss is introduced
  view = reconcile(view, st, view.until);
  assert.equal(view.stage, 'intro');
  assert.equal(view.boss, 1, 'now showing the next boss');
  const introStart = view.until - INTRO_MS;

  // THE BUG: while boss 1 is on screen, boss 0's killing round must not be animated onto it.
  assert.deepEqual(screenLines(view, st), [], 'the new boss is not shown taking the fallen boss damage');
  assert.equal(roundKey(screenLines(view, st)), null, 'so the old round is not replayed');

  // intro is not interactive and ends on its own
  assert.equal(reconcile(view, st, introStart + INTRO_MS - 1).stage, 'intro');
  view = reconcile(view, st, introStart + INTRO_MS);
  assert.deepEqual(view, { boss: 1, stage: 'battle', until: 0 });

  // a round of the new fight then animates normally on the new boss
  for (const pk of st.waiting) events.push(ev(pk, { t: 'act', fight: st.fight, round: st.round, ...botAction(st, pk, true) }));
  const st2 = simulate(session, events);
  assert.ok(st2.log.length && st2.log.every((l) => l.boss === 1), 'new round is tagged boss 1');
  const lines2 = screenLines(view, st2);
  assert.equal(roundKey(lines2), '1:1');
  assert.ok(lines2.some((l) => l.kind === 'hit' && l.amount), 'new boss takes its own hits');
}

// ---- 3. a boss falling without a replayable round skips straight to the intro --
{
  const st = {
    boss: 2, phase: 'battle', fight: 2, round: 1, log: [], history: [{ text: 'x', boss: 0, fight: 0, round: 1, kind: 'win' }],
  };
  const view = reconcile({ boss: 1, stage: 'battle', until: 0 }, st, 500);
  assert.equal(view.stage, 'intro', 'no lines to replay -> straight to the entrance');
  assert.equal(view.boss, 2);
  assert.equal(view.until, 500 + INTRO_MS);

  // and the last boss falling ends in plain victory (no next boss to introduce)
  const win = { ...st, boss: BOSSES.length - 1, phase: 'victory', log: [], history: [] };
  const fromAfter = reconcile({ boss: BOSSES.length - 2, stage: 'aftermath', until: 100, lines: [] }, win, 200);
  assert.deepEqual(fromAfter, { boss: BOSSES.length - 1, stage: 'battle', until: 0 });
}

console.log(`flow: ok — ${kills} boss kills checked (${poisonSkips} while poisoned), ${tagChecked} tagged log lines, staging verified`);
