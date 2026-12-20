// Games ("sessions"): invites, encrypted event publishing, local cache and relay sync.
//
// A game is { id, key, host, name, relays, created }. `key` is a random 32-byte
// secret shared only through the invite (the host's QR code or invite link);
// every event's content is NIP-44 encrypted with it, so relays (and anyone
// else) see only opaque blobs tagged with the random game id.
//
// Being a good relay citizen:
//  - every event carries a NIP-40 expiration (EXPIRY_DAYS) and a NIP-31 alt tag
//  - finished games are not subscribed to; nothing is re-sent for them
//  - once per run, after a relay finishes sending what it has, only the events
//    it is missing (for active, unexpired games) are sent to that relay
//  - removing a game can send NIP-09 deletion requests for your own events
//  - on start, games won CLEANUP_AFTER_WIN_DAYS ago or idle for EXPIRY_DAYS get a
//    deletion request for your own events (once per game). This also cleans up
//    events from older app versions, which had no expiration tag.

import { KIND, DEFAULT_RELAYS, INVITE_PREFIX, EXPIRY_DAYS, CLEANUP_AFTER_WIN_DAYS } from './config.js';
import { signEvent, verify, encryptWith, decryptWith } from './nostr.js';
import { store } from './storage.js';
import { randomHex, isHex, b64urlEncode, b64urlDecode } from './util.js';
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
    this.seenOn = new Map(); // event id -> Set(relay url) that sent it to us this run
    this.repaired = new Set(); // relay urls already repaired this run
    for (const s of this.list) this.initMaps(s.id);
    for (const s of this.list) for (const ev of store.get('ev:' + s.id, [])) this.ingest(ev, true);
    this.sub = null;
    this.resubscribe();
    for (const s of this.list) this.maybeLock(s.id);
    // Give relays a moment to connect, then tidy up old games.
    setTimeout(() => this.cleanup(), 15000);
  }

  initMaps(id) {
    if (!this.raw.has(id)) this.raw.set(id, new Map());
    if (!this.dec.has(id)) this.dec.set(id, new Map());
  }

  get(id) { return this.list.find((s) => s.id === id); }

  onChange(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  emit(id) { for (const cb of this.listeners) cb(id); }

  // Games still worth syncing: not won yet. (Finished games stay readable from the local cache.)
  active() {
    return this.list.filter((s) => { const st = this.state(s.id); return st && st.phase !== 'victory'; });
  }

  relays() {
    const all = new Set(store.get('relays', DEFAULT_RELAYS));
    for (const s of this.active()) for (const r of s.relays || []) all.add(r);
    return [...all];
  }

  resubscribe() {
    this.pool.setRelays(this.relays());
    if (this.sub) this.sub.close();
    this.sub = null;
    const ids = this.active().map((s) => s.id);
    if (!ids.length) return;
    this.sub = this.pool.subscribe({ kinds: [KIND], '#s': ids }, (ev, url) => this.ingest(ev, false, url), (url) => this.repair(url));
  }

  // Called once per relay per run, after it has sent everything it has for our
  // games: send it only the events it is missing, rate-limited by the pool.
  repair(url) {
    if (this.repaired.has(url)) return;
    this.repaired.add(url);
    const now = Math.floor(Date.now() / 1000);
    let n = 0;
    for (const s of this.active()) {
      for (const ev of this.raw.get(s.id).values()) {
        const seen = this.seenOn.get(ev.id);
        if (seen && seen.has(url)) continue;
        if (expiresAt(ev) <= now) continue;
        this.pool.publishTo(url, ev);
        n++;
      }
    }
    if (n) console.info('[sync] re-sending', n, 'missing events to', url);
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

  inviteData(s) {
    // Leave the relay list out when it is the default one: a smaller QR scans more easily.
    const d = { v: 1, i: s.id, k: s.key, h: s.host, n: s.name, c: Math.floor(s.created / 1000) };
    const isDefault = s.relays.length === DEFAULT_RELAYS.length && s.relays.every((r) => DEFAULT_RELAYS.includes(r));
    if (!isDefault) d.r = s.relays;
    return d;
  }

  invite(s) {
    return INVITE_PREFIX + JSON.stringify(this.inviteData(s));
  }

  // Invite as a web link. The payload rides in the #fragment, so it is never
  // sent to the site host and link-preview bots cannot see it.
  inviteLink(s, base) {
    return base.replace(/#.*$/, '') + '#/join/' + b64urlEncode(JSON.stringify(this.inviteData(s)));
  }

  fromInviteLink(payload) {
    try { return INVITE_PREFIX + b64urlDecode(payload); } catch { throw new Error('That is not a Boss Rush invite link.'); }
  }

  // Anything a player might scan or paste: the share link, its bare #/join/<payload>
  // fragment, or the older bossrush:<json> text. The QR code now carries the link.
  parseInvite(raw) {
    const t = (raw || '').trim();
    const m = /#\/join\/([A-Za-z0-9_-]+)/.exec(t);
    if (m) return this.fromInviteLink(m[1]);
    if (/^https?:\/\//i.test(t)) throw new Error('That is not a Boss Rush invite link.');
    return t;
  }

  joinInvite(text) {
    const t = (text || '').trim();
    if (!t.startsWith(INVITE_PREFIX)) throw new Error('That is not a Boss Rush invite.');
    let d;
    try { d = JSON.parse(t.slice(INVITE_PREFIX.length)); } catch { throw new Error('The invite is damaged.'); }
    if (d.v !== 1 || !isHex(d.i, 32) || !isHex(d.k, 64) || !isHex(d.h, 64)) throw new Error('The invite is damaged.');
    if (!this.get(d.i)) {
      const relays = Array.isArray(d.r) ? d.r.filter((r) => typeof r === 'string' && /^wss?:\/\//.test(r)).slice(0, 10) : DEFAULT_RELAYS;
      // Keep the host's creation time when the invite carries one (v1 links do).
      const created = typeof d.c === 'number' && Number.isFinite(d.c) && d.c > 0 && d.c * 1000 <= Date.now() + 86400000
        ? d.c * 1000 : Date.now();
      this.add({ id: d.i, key: d.k, host: d.h, name: String(d.n || 'Boss Rush').slice(0, 32), relays, created });
    }
    // No extra join event if we are already seated (e.g. an old link opened twice).
    const st = this.state(d.i);
    if (d.h !== this.identity.pk && !st.members.includes(this.identity.pk)) this.publish(d.i, { t: 'join', name: this.getName() });
    return d.i;
  }

  ingest(ev, fromCache = false, url = null) {
    if (url && ev && ev.id) {
      if (!this.seenOn.has(ev.id)) this.seenOn.set(ev.id, new Set());
      this.seenOn.get(ev.id).add(url);
    }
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
    const now = Math.floor(Date.now() / 1000);
    const ev = signEvent({
      kind: KIND, created_at: now, content,
      tags: [
        ['s', id],
        ['expiration', String(now + EXPIRY_DAYS * 86400)],
        ['alt', 'Boss Rush game event (encrypted, for its players only)'],
      ],
    }, this.identity.sk);
    this.ingest(ev);
    this.pool.publish(ev);
  }

  // Ask relays to delete our events for games that no longer need them:
  // won a while ago (teammates have had time to sync the ending) or long idle.
  // Every phone keeps its own copy, so nothing is lost locally. Once per game.
  cleanup(nowMs = Date.now()) {
    const now = Math.floor(nowMs / 1000);
    const done = new Set(store.get('cleaned', []));
    let games = 0, events = 0;
    for (const s of this.list) {
      if (done.has(s.id)) continue;
      const evs = [...this.dec.get(s.id).values()];
      if (!evs.length) continue;
      const last = Math.max(...evs.map((e) => e.created_at));
      const won = this.state(s.id).phase === 'victory' && now - last > CLEANUP_AFTER_WIN_DAYS * 86400;
      const idle = now - last > EXPIRY_DAYS * 86400;
      if (!won && !idle) continue;
      events += this.requestDeletion(s.id);
      games++;
      done.add(s.id);
    }
    store.set('cleaned', [...done]);
    if (games) console.info('[cleanup] asked relays to delete', events, 'of our events from', games, 'old games');
    return { games, events };
  }

  // NIP-09: ask relays to delete this player's own events for a game.
  // Only the author can request deletion, so each player deletes their own.
  requestDeletion(id) {
    const mine = [...(this.raw.get(id) || new Map()).values()].filter((e) => e.pubkey === this.identity.pk).map((e) => e.id);
    for (let i = 0; i < mine.length; i += 100) {
      const ev = signEvent({
        kind: 5, created_at: Math.floor(Date.now() / 1000), content: 'Boss Rush game removed',
        tags: [...mine.slice(i, i + 100).map((eid) => ['e', eid]), ['k', String(KIND)]],
      }, this.identity.sk);
      this.pool.publish(ev);
    }
    return mine.length;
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

function expiresAt(ev) {
  const t = ev.tags.find((x) => x[0] === 'expiration');
  return t ? Number(t[1]) : Infinity;
}
