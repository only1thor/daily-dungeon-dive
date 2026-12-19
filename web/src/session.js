// Games ("sessions"): invites, encrypted event publishing, local cache and relay sync.
//
// A game is { id, key, host, name, relays, created }. `key` is a random 32-byte
// secret shared only through the in-person QR invite; every event's content is
// NIP-44 encrypted with it, so relays (and anyone else) see only opaque blobs
// tagged with the random game id.

import { KIND, DEFAULT_RELAYS, INVITE_PREFIX } from './config.js';
import { signEvent, verify, encryptWith, decryptWith } from './nostr.js';
import { store } from './storage.js';
import { randomHex, isHex } from './util.js';
import { simulate } from './game.js';

export class Sessions {
  constructor(identity, pool, getName) {
    this.identity = identity;
    this.pool = pool;
    this.getName = getName;
    this.listeners = new Set();
    this.list = store.get('sessions', []);
    this.raw = new Map();    // game id -> Map(event id -> signed event)
    this.dec = new Map();    // game id -> Map(event id -> { id, pubkey, created_at, p })
    this.states = new Map(); // game id -> memoized state
    this.persistTimers = new Map();
    for (const s of this.list) this.initMaps(s.id);
    for (const s of this.list) for (const ev of store.get('ev:' + s.id, [])) this.ingest(ev, true);
    this.sub = null;
    this.resubscribe();
    // Re-send everything we know so events survive relays that dropped them.
    setTimeout(() => this.republishAll(), 4000);
    for (const s of this.list) this.maybeLock(s.id);
  }

  initMaps(id) {
    if (!this.raw.has(id)) this.raw.set(id, new Map());
    if (!this.dec.has(id)) this.dec.set(id, new Map());
  }

  get(id) { return this.list.find((s) => s.id === id); }

  onChange(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  emit(id) { for (const cb of this.listeners) cb(id); }

  relays() {
    const all = new Set(store.get('relays', DEFAULT_RELAYS));
    for (const s of this.list) for (const r of s.relays || []) all.add(r);
    return [...all];
  }

  resubscribe() {
    this.pool.setRelays(this.relays());
    if (this.sub) this.sub.close();
    this.sub = null;
    const ids = this.list.map((s) => s.id);
    if (!ids.length) return;
    this.sub = this.pool.subscribe({ kinds: [KIND], '#s': ids }, (ev) => this.ingest(ev));
  }

  add(s) {
    this.list.push(s);
    store.set('sessions', this.list);
    this.initMaps(s.id);
    this.resubscribe();
  }

  remove(id) {
    this.list = this.list.filter((s) => s.id !== id);
    store.set('sessions', this.list);
    store.del('ev:' + id);
    this.raw.delete(id); this.dec.delete(id); this.states.delete(id);
    this.resubscribe();
  }

  create(name) {
    const s = {
      id: randomHex(16), key: randomHex(32), host: this.identity.pk,
      name: (name || '').trim().slice(0, 32) || 'Boss Rush',
      relays: store.get('relays', DEFAULT_RELAYS), created: Date.now(),
    };
    this.add(s);
    this.publish(s.id, { t: 'join', name: this.getName() });
    return s;
  }

  invite(s) {
    // Leave the relay list out when it is the default one: a smaller QR scans more easily.
    const d = { v: 1, i: s.id, k: s.key, h: s.host, n: s.name };
    const isDefault = s.relays.length === DEFAULT_RELAYS.length && s.relays.every((r) => DEFAULT_RELAYS.includes(r));
    if (!isDefault) d.r = s.relays;
    return INVITE_PREFIX + JSON.stringify(d);
  }

  joinInvite(text) {
    const t = (text || '').trim();
    if (!t.startsWith(INVITE_PREFIX)) throw new Error('That is not a Boss Rush invite.');
    let d;
    try { d = JSON.parse(t.slice(INVITE_PREFIX.length)); } catch { throw new Error('The invite is damaged.'); }
    if (d.v !== 1 || !isHex(d.i, 32) || !isHex(d.k, 64) || !isHex(d.h, 64)) throw new Error('The invite is damaged.');
    if (!this.get(d.i)) {
      const relays = Array.isArray(d.r) ? d.r.filter((r) => typeof r === 'string' && /^wss?:\/\//.test(r)).slice(0, 10) : DEFAULT_RELAYS;
      this.add({ id: d.i, key: d.k, host: d.h, name: String(d.n || 'Boss Rush').slice(0, 32), relays, created: Date.now() });
    }
    if (d.h !== this.identity.pk) this.publish(d.i, { t: 'join', name: this.getName() });
    return d.i;
  }

  ingest(ev, fromCache = false) {
    if (!ev || ev.kind !== KIND || !Array.isArray(ev.tags)) return;
    const tag = ev.tags.find((t) => t[0] === 's');
    const s = tag && this.get(tag[1]);
    if (!s) return;
    const raw = this.raw.get(s.id);
    if (raw.has(ev.id)) return;
    if (!verify(ev)) return;
    let p;
    try { p = JSON.parse(decryptWith(ev.content, s.key)); } catch { return; }
    if (!p || p.sid !== s.id || typeof p.t !== 'string') return;
    raw.set(ev.id, ev);
    this.dec.get(s.id).set(ev.id, { id: ev.id, pubkey: ev.pubkey, created_at: ev.created_at, p });
    this.states.delete(s.id);
    if (!fromCache) { this.persist(s.id); this.maybeLock(s.id); this.emit(s.id); }
  }

  // The host fixes the party as soon as three players have joined, so a late
  // fourth scan (or a skewed clock) can never take someone's seat.
  maybeLock(id) {
    const s = this.get(id);
    if (!s || s.host !== this.identity.pk) return;
    const st = this.state(id);
    if (st.phase === 'lobby' && !st.locked && st.members.length === 3) this.publish(id, { t: 'lock', members: st.members });
  }

  persist(id) {
    clearTimeout(this.persistTimers.get(id));
    this.persistTimers.set(id, setTimeout(() => {
      const raw = this.raw.get(id);
      if (raw) store.set('ev:' + id, [...raw.values()]);
    }, 300));
  }

  publish(id, payload) {
    const s = this.get(id);
    if (!s) return;
    const content = encryptWith(JSON.stringify({ ...payload, sid: id }), s.key);
    const ev = signEvent({ kind: KIND, created_at: Math.floor(Date.now() / 1000), tags: [['s', id]], content }, this.identity.sk);
    this.ingest(ev);
    this.pool.publish(ev);
  }

  republishAll() {
    for (const raw of this.raw.values()) for (const ev of raw.values()) this.pool.publish(ev);
  }

  state(id) {
    const s = this.get(id);
    if (!s) return null;
    let st = this.states.get(id);
    if (!st) {
      st = simulate(s, [...this.dec.get(id).values()]);
      this.states.set(id, st);
    }
    return st;
  }
}
