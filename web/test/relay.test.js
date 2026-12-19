// Relay politeness: rate limiting, reacting to relay rejections, incremental
// re-subscription, and repair that only sends what a relay is missing.
import assert from 'node:assert/strict';

class FakeWS {
  static all = [];
  constructor(url) {
    this.url = url; this.sent = []; this.readyState = 0;
    FakeWS.all.push(this);
    setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 0);
  }
  send(m) { this.sent.push(JSON.parse(m)); }
  close() { this.readyState = 3; this.onclose && this.onclose(); }
  recv(msg) { this.onmessage({ data: JSON.stringify(msg) }); }
  events() { return this.sent.filter((m) => m[0] === 'EVENT'); }
}
globalThis.WebSocket = FakeWS;
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const { Pool } = await import('../src/relay.js');
const { Sessions } = await import('../src/session.js');
const { newIdentity } = await import('../src/nostr.js');
const { KIND } = await import('../src/config.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeEv = (i) => ({ id: 'e' + i, kind: KIND, created_at: 1000 + i, tags: [], content: '', pubkey: 'x', sig: 'y' });

// ---- rate limit: burst of 6, then 2 per second
{
  const pool = new Pool(['wss://a']);
  await sleep(10);
  const ws = FakeWS.all.at(-1);
  for (let i = 0; i < 20; i++) pool.publish(fakeEv(i));
  assert.equal(ws.events().length, 6, 'burst');
  await sleep(1100);
  assert.ok(ws.events().length >= 7 && ws.events().length <= 9, 'about 2/s after burst, got ' + ws.events().length);
  const queued = pool.status().relays[0].queued;
  pool.publish(fakeEv(19));
  assert.equal(pool.status().relays[0].queued, queued, 'an event already queued is not queued twice');
  console.log('relay: rate limit ok (' + ws.events().length + ' sent after ~1.1s of 20 queued)');
  pool.setRelays([]);
}

// ---- rate-limited reply pauses; blocked reply stops sending to that relay
{
  const pool = new Pool(['wss://b']);
  await sleep(10);
  const ws = FakeWS.all.at(-1);
  pool.publish(fakeEv(1));
  ws.recv(['OK', 'e1', false, 'rate-limited: slow down']);
  for (let i = 2; i < 6; i++) pool.publish(fakeEv(i));
  assert.equal(ws.events().length, 1, 'nothing sent while paused');
  assert.equal(pool.status().relays[0].paused, true);
  ws.recv(['OK', 'e1', false, 'blocked: not on whitelist']);
  pool.publish(fakeEv(9));
  assert.equal(pool.status().relays[0].queued, 0, 'blocked relay gets nothing queued');
  assert.match(pool.status().relays[0].blocked, /blocked/);
  console.log('relay: rate-limited pauses, blocked stops: ok');
  pool.setRelays([]);
}

// ---- reconnect asks only for recent events (since), with backoff
{
  const pool = new Pool(['wss://c']);
  await sleep(10);
  let ws = FakeWS.all.at(-1);
  const sub = pool.subscribe({ kinds: [KIND], '#s': ['g'] }, () => {}, () => {});
  const req1 = ws.sent.find((m) => m[0] === 'REQ');
  assert.equal(req1[2].since, undefined, 'first sync is full');
  ws.recv(['EVENT', req1[1], { ...fakeEv(1), created_at: 50000 }]);
  ws.recv(['EOSE', req1[1]]);
  const before = FakeWS.all.length;
  ws.close();
  await sleep(100);
  assert.equal(FakeWS.all.length, before, 'does not reconnect instantly');
  await sleep(4600); // backoff is 3s * (0.5..1.5)
  ws = FakeWS.all.at(-1);
  assert.ok(FakeWS.all.length > before, 'reconnected after backoff');
  await sleep(10);
  const req2 = ws.sent.find((m) => m[0] === 'REQ');
  assert.equal(req2[2].since, 50000 - 15 * 60, 'reconnect only asks for recent events');
  console.log('relay: backoff + incremental re-subscribe ok');
  sub.close();
  pool.setRelays([]);
}

// ---- events carry expiration + alt; repair sends a relay only what it lacks
{
  const pool = new Pool(['wss://d']);
  await sleep(10);
  const ws = FakeWS.all.at(-1);
  localStorage.setItem('bossrush:relays', JSON.stringify(['wss://d']));
  const sessions = new Sessions(newIdentity(), pool, () => 'Ann');
  const g = sessions.create('repair test');
  const mine = [...sessions.raw.get(g.id).values()];
  assert.equal(mine.length, 1);
  const tags = Object.fromEntries(mine[0].tags.map((t) => [t[0], t[1]]));
  assert.ok(Number(tags.expiration) > mine[0].created_at + 89 * 86400, 'expiration ~90 days');
  assert.ok(tags.alt, 'alt tag');
  await sleep(10);
  // relay already has the join event and reports EOSE: repair must send nothing more
  const req = ws.sent.filter((m) => m[0] === 'REQ').at(-1);
  ws.recv(['EVENT', req[1], mine[0]]);
  const sentBefore = ws.events().length;
  ws.recv(['EOSE', req[1]]);
  await sleep(10);
  assert.equal(ws.events().length, sentBefore, 'nothing re-sent when the relay has everything');
  console.log('relay: expiration/alt tags + targeted repair ok');

  // deletion request covers only my events, as kind 5 with k tag
  const n = sessions.requestDeletion(g.id);
  await sleep(10);
  const del = ws.events().map((m) => m[1]).find((e) => e.kind === 5);
  assert.equal(n, 1);
  assert.deepEqual(del.tags, [['e', mine[0].id], ['k', String(KIND)]]);
  console.log('relay: NIP-09 deletion request ok');

  // a relay that lost our events (fresh relay, app restart) gets exactly those, once
  await sleep(400); // let the event cache persist
  localStorage.setItem('bossrush:relays', JSON.stringify(['wss://fresh']));
  const pool2 = new Pool(['wss://fresh']);
  const s2 = new Sessions(sessions.identity, pool2, () => 'Ann');
  await sleep(10);
  const ws2 = FakeWS.all.at(-1);
  const req2 = ws2.sent.filter((m) => m[0] === 'REQ').at(-1);
  ws2.recv(['EOSE', req2[1]]);
  ws2.recv(['EOSE', req2[1]]);
  await sleep(10);
  const resent = ws2.events().map((m) => m[1].id);
  assert.deepEqual(resent, [mine[0].id], 'missing event re-sent exactly once');
  assert.equal(s2.list.length, 1);
  console.log('relay: repair re-sends only missing events, once per run: ok');

  // cleanup: nothing for a fresh game; a deletion request once it has been idle 90+ days; never twice
  assert.deepEqual(s2.cleanup(), { games: 0, events: 0 });
  const later = Date.now() + 91 * 86400 * 1000;
  assert.deepEqual(s2.cleanup(later), { games: 1, events: 1 });
  assert.deepEqual(s2.cleanup(later), { games: 0, events: 0 });
  await sleep(10);
  assert.ok(ws2.events().some((m) => m[1].kind === 5), 'deletion request sent');
  console.log('relay: cleanup of idle games, once: ok');
}
process.exit(0);
