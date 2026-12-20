// Invite links: a game invite carried in the URL fragment (#/join/<payload>).
import assert from 'node:assert/strict';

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
const { INVITE_PREFIX, DEFAULT_RELAYS, KIND } = await import('../src/config.js');
const { b64urlEncode, b64urlDecode } = await import('../src/util.js');

class FakePool {
  constructor() { this.published = []; }
  setRelays() {}
  subscribe() { return { close() {} }; }
  publish(ev) { this.published.push(ev); }
}

const player = (name) => {
  const storage = new MemStorage();
  globalThis.localStorage = storage;
  const pool = new FakePool();
  return { name, storage, pool, id: newIdentity(), s: null };
};
const as = (p, fn) => { globalThis.localStorage = p.storage; return fn(p.s); };
const init = (p) => { globalThis.localStorage = p.storage; p.s = new Sessions(p.id, p.pool, () => p.name); return p; };

const A = init(player('Ann'));
const B = init(player('Bo'));
const C = init(player('Cy'));

const BASE = 'https://example.github.io/bossrush/';
const game = as(A, (s) => s.create('Fredagsgjeng ⚔️'));

// ---- host builds a link; payload is URL-safe base64 in the fragment
const link = as(A, (s) => s.inviteLink(game, BASE));
assert.ok(link.startsWith(BASE + '#/join/'), 'link points at the app with a join route');
const payload = link.slice((BASE + '#/join/').length);
assert.match(payload, /^[A-Za-z0-9_-]+$/, 'payload is URL-safe (no +, / or =)');
assert.ok(!link.slice(BASE.length).includes('.'), 'fragment is not a dot segment (no relative-path breakage)');
// an existing hash on the base is replaced, not appended to
assert.equal(as(A, (s) => s.inviteLink(game, BASE + '#/session/abc')), link);

// ---- another player joins from the link
const id = as(B, (s) => s.joinInvite(s.fromInviteLink(payload)));
assert.equal(id, game.id);
const bGame = as(B, (s) => s.get(game.id));
assert.equal(bGame.key, game.key);
assert.equal(bGame.host, A.id.pk);
assert.equal(bGame.name, 'Fredagsgjeng ⚔️');
assert.deepEqual(bGame.relays, DEFAULT_RELAYS);
assert.equal(bGame.created, Math.floor(game.created / 1000) * 1000, 'keeps the host creation time');
assert.equal(as(B, (s) => s.state(game.id)).members.includes(A.id.pk), true);
assert.equal(B.pool.published.filter((e) => e.kind === KIND).length, 1, 'joiner publishes one join event');

// ---- opening the same old link again does not publish another join
as(B, (s) => s.joinInvite(s.fromInviteLink(payload)));
assert.equal(B.pool.published.length, 1, 're-opening an invite link is a no-op');

// ---- non-default relays travel in the link
const custom = as(A, (s) => s.create('Relay test'));
as(A, (s) => { s.get(custom.id).relays = ['wss://one.example', 'wss://two.example']; });
const customPayload = as(A, (s) => s.inviteLink(s.get(custom.id), BASE)).split('#/join/')[1];
as(C, (s) => s.joinInvite(s.fromInviteLink(customPayload)));
assert.deepEqual(as(C, (s) => s.get(custom.id)).relays, ['wss://one.example', 'wss://two.example']);

// ---- an old invite link still parses, and its age survives to the lobby
const oldSec = Math.floor(Date.now() / 1000) - 40 * 86400;
const oldData = as(A, (s) => s.inviteData(s.get(custom.id)));
oldData.c = oldSec;
oldData.i = 'aa'.repeat(16);
oldData.k = 'bb'.repeat(32);
const oldLink = BASE + '#/join/' + b64urlEncode(JSON.stringify(oldData));
assert.ok(!oldLink.includes('='));
const D = init(player('Dee'));
as(D, (s) => s.joinInvite(s.fromInviteLink(oldLink.split('#/join/')[1])));
assert.equal(as(D, (s) => s.get(oldData.i)).created, oldSec * 1000, 'old creation time preserved for the "old invite" notice');

// ---- broken or foreign links are rejected cleanly
assert.throws(() => as(B, (s) => s.fromInviteLink('not*base64*')), /not a Boss Rush invite link/);
assert.throws(() => as(B, (s) => s.joinInvite(s.fromInviteLink(b64urlEncode('hello')))), /damaged/);
assert.throws(() => as(B, (s) => s.joinInvite(s.fromInviteLink(b64urlEncode('bossrush:{"v":1}')))), /damaged/);

// ---- text invite and link carry the same payload
const textData = JSON.parse(as(A, (s) => s.invite(game)).slice(INVITE_PREFIX.length));
assert.deepEqual(JSON.parse(b64urlDecode(payload)), textData);
assert.deepEqual(b64urlDecode(b64urlEncode('æøå ⚔️')), 'æøå ⚔️');

// ---- parseInvite accepts the link, its bare fragment, and the old text
assert.equal(as(B, (s) => s.parseInvite(link)), as(A, (s) => s.invite(game)));
assert.equal(as(B, (s) => s.parseInvite('#/join/' + payload)), as(A, (s) => s.invite(game)));
assert.equal(as(B, (s) => s.parseInvite('  ' + link + '\n')), as(A, (s) => s.invite(game)));
assert.equal(as(B, (s) => s.parseInvite(as(A, (s) => s.invite(game)))), as(A, (s) => s.invite(game)));
assert.throws(() => as(B, (s) => s.parseInvite('https://example.com/other')), /not a Boss Rush invite link/);
assert.throws(() => as(B, (s) => s.joinInvite(s.parseInvite(link.slice(0, -4) + '!!!!'))), /damaged/);

console.log('invite: link is', link.length, 'chars; round-trip, re-open, relays, old link and bad links all ok');
process.exit(0);
