// Three players, each with their own key and storage, play a full game through
// a fake relay using the real Sessions code (invites, NIP-44 encryption,
// signatures, simulation). Also writes seed files for UI screenshots.
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';

class MemStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  key(i) { return [...this.m.keys()][i]; }
  get length() { return this.m.size; }
}
globalThis.localStorage = new MemStorage();

const { Sessions } = await import('../src/session.js');
const { newIdentity } = await import('../src/nostr.js');
const { CLASSES, abilityReady, BEATS } = await import('../src/game.js');
const { KIND } = await import('../src/config.js');

// ---- fake relay shared by all players; can also drop events to simulate flaky relays
const relay = { events: [], subs: [] };
const matches = (f, ev) => f.kinds.includes(ev.kind) && ev.tags.some((t) => t[0] === 's' && f['#s'].includes(t[1]));
class FakePool {
  constructor() { this.outbox = []; }
  setRelays() {}
  subscribe(filter, onEvent) {
    const sub = { filter, onEvent };
    relay.subs.push(sub);
    for (const ev of relay.events) if (matches(filter, ev)) onEvent(ev);
    return { close: () => { relay.subs = relay.subs.filter((s) => s !== sub); } };
  }
  publish(ev) {
    if (relay.events.some((e) => e.id === ev.id)) return;
    relay.events.push(ev);
    for (const s of [...relay.subs]) if (matches(s.filter, ev)) s.onEvent(ev);
  }
}

const players = ['Ann', 'Bo', 'Cy'].map((name) => {
  const storage = new MemStorage();
  globalThis.localStorage = storage;
  const id = newIdentity();
  return { name, id, storage, s: new Sessions(id, new FakePool(), () => name) };
});
const as = (p, fn) => { globalThis.localStorage = p.storage; return fn(p.s); };

// relay never sees plaintext
// (checks the decoded bytes: matching names against the base64 text itself fails at random)
const leak = () => relay.events.some((e) => e.kind !== KIND || !/^[A-Za-z0-9+/=]+$/.test(e.content) ||
  /"t"|"sid"|"char"|Mira|Rynn|Brakk/.test(Buffer.from(e.content, 'base64').toString('latin1')));

const [A, B, C] = players;
const game = as(A, (s) => s.create('Test night'));
const invite = as(A, (s) => s.invite(game));
assert.ok(invite.startsWith('bossrush:'));
const seeds = {};
const snapshot = (label) => { seeds[label] = { events: [...relay.events], game }; };

as(B, (s) => s.joinInvite(invite));
snapshot('lobby-2');
as(C, (s) => s.joinInvite(invite));
as(B, (s) => s.joinInvite(invite)); // scanning twice is harmless
assert.deepEqual([...as(A, (s) => s.state(game.id)).members].sort(), [A.id.pk, B.id.pk, C.id.pk].sort());
assert.equal(as(C, (s) => s.state(game.id)).names[A.id.pk], 'Ann');

as(A, (s) => s.publish(game.id, { t: 'char', char: { name: 'Mira', cls: 'wizard', type: 'toxin' } }));
as(B, (s) => s.publish(game.id, { t: 'char', char: { name: 'Rynn', cls: 'ranger', type: 'metal' } }));
snapshot('lobby-pick');
assert.equal(as(A, (s) => s.state(game.id)).phase, 'lobby');
as(C, (s) => s.publish(game.id, { t: 'char', char: { name: 'Brakk', cls: 'warrior', type: 'psychic' } }));
for (const p of players) assert.equal(as(p, (s) => s.state(game.id)).phase, 'battle');

// an outsider with the invite cannot take a seat, and a stranger's events are ignored
const D = { name: 'Dee', id: newIdentity(), storage: new MemStorage() };
globalThis.localStorage = D.storage; D.s = new Sessions(D.id, new FakePool(), () => 'Dee');
as(D, (s) => s.joinInvite(invite));
assert.equal(as(A, (s) => s.state(game.id)).members.length, 3);

function botMove(st, pk) {
  const c = st.chars[pk], cls = CLASSES[c.cls];
  const alive = st.enemies.filter((e) => e.hp > 0);
  const target = alive.find((e) => BEATS[c.type] === e.type) || alive[0];
  const ready = cls.abilities.filter((a) => abilityReady(st, pk, a));
  const pref = { wizard: ['curse', 'nova', 'bolt'], ranger: ['pierce', 'shot'], warrior: ['wall', 'crush', 'strike'] }[c.cls];
  const ab = pref.map((id) => ready.find((a) => a.id === id)).find(Boolean) || ready[0];
  return { t: 'act', fight: st.fight, round: st.round, ability: ab.id, target: ab.target === 'ally-single' ? pk : target.idx };
}

let turns = 0;
for (;;) {
  const st = as(A, (s) => s.state(game.id));
  if (st.phase === 'victory') break;
  if (st.phase === 'defeat') { as(B, (s) => s.publish(game.id, { t: 'retry', fight: st.fight })); continue; }
  if (st.boss === 1 && st.round === 3 && !seeds['battle-mid']) {
    // Ann and Cy moved, Bo (the viewer in the screenshot) still has to choose
    for (const p of [A, C]) if (st.waiting.includes(p.id.pk)) as(p, (s) => s.publish(game.id, botMove(st, p.id.pk)));
    snapshot('battle-mid');
  }
  for (const p of players) {
    const mine = as(p, (s) => s.state(game.id));
    if (mine.waiting.includes(p.id.pk)) as(p, (s) => s.publish(game.id, botMove(mine, p.id.pk)));
  }
  if (++turns > 500) throw new Error('game did not finish');
}
snapshot('victory');

const finals = players.map((p) => as(p, (s) => s.state(game.id)));
assert.deepEqual(finals[1], finals[0]);
assert.deepEqual(finals[2], finals[0]);
assert.ok(!leak(), 'relay saw plaintext');
// after a win: no cleanup right away, deletion request of own events after 14 days, only once
assert.equal(as(A, (s) => s.cleanup()).games, 0);
const twoWeeks = Date.now() + 15 * 86400 * 1000;
const cleaned = as(A, (s) => s.cleanup(twoWeeks));
assert.equal(cleaned.games, 1);
assert.equal(cleaned.events, [...relay.events].filter((e) => e.kind === KIND && e.pubkey === A.id.pk).length);
assert.equal(as(A, (s) => s.cleanup(twoWeeks)).games, 0);
assert.ok(relay.events.filter((e) => e.kind === 5).every((e) => e.pubkey === A.id.pk));
console.log('e2e: 3 players finished the game in', finals[0].resolved, 'rounds; states identical; relay saw only ciphertext');

// A late device (e.g. reinstall with the same key) catches up from the relay alone.
{
  const late = { storage: new MemStorage() };
  globalThis.localStorage = late.storage;
  const s = new Sessions(C.id, new FakePool(), () => 'Cy');
  s.joinInvite(invite);
  assert.deepEqual(s.state(game.id).phase, 'victory');
  console.log('e2e: rejoining device rebuilt the finished game from relay events');
}

// ---- seed files for UI screenshots: Bo's view of each snapshot
mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
for (const [label, snap] of Object.entries(seeds)) {
  const ns = 'bossrush:';
  const ls = {
    [ns + 'sk']: JSON.stringify(Buffer.from(B.id.sk).toString('hex')),
    [ns + 'profile']: JSON.stringify({ name: 'Bo' }),
    [ns + 'relays']: JSON.stringify([]),
    [ns + 'roster']: JSON.stringify([{ id: 'r1', name: 'Vex', cls: 'wizard', type: 'psychic' }]),
    [ns + 'sessions']: JSON.stringify([{ ...snap.game, relays: [] }]),
    [ns + 'ev:' + snap.game.id]: JSON.stringify(snap.events),
  };
  writeFileSync(new URL('./out/seed-' + label + '.js', import.meta.url),
    'localStorage.clear();' + Object.entries(ls).map(([k, v]) => 'localStorage.setItem(' + JSON.stringify(k) + ',' + JSON.stringify(v) + ');').join('\n') +
    '\nlocation.hash = "#/session/' + snap.game.id + '";\n');
}
console.log('seeds written:', Object.keys(seeds).join(', '));
process.exit(0);
