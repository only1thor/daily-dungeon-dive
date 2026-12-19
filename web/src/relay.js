// Minimal nostr relay pool, written to be polite to public relays:
//  - EVENT messages go through a per-relay token bucket (RATE/s, BURST max)
//  - reconnects back off exponentially with jitter; the backoff only resets
//    after a connection has stayed up for a while
//  - "rate-limited:" replies pause publishing to that relay; "blocked:",
//    "restricted:", "auth-required:" and "pow:" stop publishing to it for this run
//  - after the first full sync of a run, re-subscriptions only ask for recent
//    events (`since`), so reconnects don't re-download everything

const RATE = 2;                 // EVENT messages per second per relay
const BURST = 6;                // short bursts allowed
const MAX_QUEUE = 300;          // per relay; oldest dropped beyond this (resent by repair next run)
const STABLE_MS = 30000;        // connection must survive this long to reset backoff
const MIN_BACKOFF = 3000;
const MAX_BACKOFF = 5 * 60000;
const RATE_LIMIT_PAUSE = 90000;
const SINCE_MARGIN = 15 * 60;   // seconds; covers clock skew between phones

export class Pool {
  constructor(urls, onStatus) {
    this.conns = new Map();
    this.subs = new Map();
    this.nextId = 1;
    this.onStatus = onStatus || (() => {});
    this.setRelays(urls);
  }

  setRelays(urls) {
    const want = new Set(urls);
    for (const [u, c] of this.conns) {
      if (!want.has(u)) {
        c.closed = true;
        clearTimeout(c.retryTimer); clearTimeout(c.drainTimer); clearTimeout(c.stableTimer);
        try { c.ws && c.ws.close(); } catch { /* ignore */ }
        this.conns.delete(u);
      }
    }
    for (const u of want) {
      if (!this.conns.has(u)) {
        const c = {
          url: u, ws: null, open: false, closed: false, queue: [], tokens: BURST, refilled: Date.now(),
          retry: 0, pausedUntil: 0, blocked: null, lastSeen: 0, eosed: new Set(),
        };
        this.conns.set(u, c);
        this.connect(c);
      }
    }
    this.emit();
  }

  connect(c) {
    if (c.closed) return;
    let ws;
    try { ws = new WebSocket(c.url); } catch { this.reconnectLater(c); return; }
    c.ws = ws;
    ws.onopen = () => {
      c.open = true;
      c.stableTimer = setTimeout(() => { c.retry = 0; }, STABLE_MS);
      this.emit();
      for (const id of this.subs.keys()) this.req(c, id);
      this.drain(c);
    };
    ws.onmessage = (m) => {
      let d;
      try { d = JSON.parse(m.data); } catch { return; }
      const s = this.subs.get(d[1]);
      if (d[0] === 'EVENT' && s && d[2]) {
        if (typeof d[2].created_at === 'number') c.lastSeen = Math.max(c.lastSeen, d[2].created_at);
        s.onEvent(d[2], c.url);
      } else if (d[0] === 'EOSE' && s) {
        const first = !c.eosed.has(d[1]);
        c.eosed.add(d[1]);
        if (first && s.onEose) s.onEose(c.url);
      } else if (d[0] === 'OK' && d[2] === false) {
        this.rejected(c, String(d[3] || ''));
      } else if (d[0] === 'CLOSED') {
        const why = String(d[2] || '');
        console.warn('[relay] subscription closed by', c.url, why);
        if (/^rate-limited/.test(why) && s) setTimeout(() => this.subs.has(d[1]) && this.req(c, d[1]), RATE_LIMIT_PAUSE);
        else if (/^(blocked|restricted|auth-required)/.test(why)) { c.blocked = why; this.emit(); }
      } else if (d[0] === 'NOTICE') {
        console.info('[relay] notice from', c.url, d[1]);
      }
    };
    ws.onclose = () => {
      if (c.ws !== ws) return;
      clearTimeout(c.stableTimer);
      c.open = false; c.ws = null;
      this.emit();
      this.reconnectLater(c);
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  rejected(c, msg) {
    if (/^duplicate/.test(msg)) return; // relay already has it: fine
    console.warn('[relay] event rejected by', c.url, msg);
    if (/^rate-limited/.test(msg)) {
      c.pausedUntil = Date.now() + RATE_LIMIT_PAUSE;
    } else if (/^(blocked|restricted|auth-required|pow)/.test(msg)) {
      c.blocked = msg;
      c.queue = [];
    }
    this.emit();
  }

  reconnectLater(c) {
    if (c.closed) return;
    const base = Math.min(MAX_BACKOFF, MIN_BACKOFF * 2 ** c.retry++);
    clearTimeout(c.retryTimer);
    c.retryTimer = setTimeout(() => this.connect(c), base * (0.5 + Math.random()));
  }

  req(c, id) {
    const s = this.subs.get(id);
    if (!s || !c.open) return;
    // After this relay finished one full sync, ask only for recent events.
    const filter = c.eosed.has(id) && c.lastSeen ? { ...s.filter, since: c.lastSeen - SINCE_MARGIN } : s.filter;
    c.ws.send(JSON.stringify(['REQ', id, filter]));
  }

  enqueue(c, ev) {
    if (c.blocked) return;
    if (c.queue.some((e) => e.id === ev.id)) return;
    c.queue.push(ev);
    if (c.queue.length > MAX_QUEUE) c.queue.shift();
    this.drain(c);
  }

  drain(c) {
    clearTimeout(c.drainTimer);
    if (!c.open || c.blocked || !c.queue.length) return;
    const now = Date.now();
    if (now < c.pausedUntil) { c.drainTimer = setTimeout(() => this.drain(c), c.pausedUntil - now); return; }
    c.tokens = Math.min(BURST, c.tokens + ((now - c.refilled) / 1000) * RATE);
    c.refilled = now;
    while (c.tokens >= 1 && c.queue.length && c.ws && c.ws.readyState === 1) {
      c.ws.send(JSON.stringify(['EVENT', c.queue.shift()]));
      c.tokens -= 1;
    }
    if (c.queue.length) c.drainTimer = setTimeout(() => this.drain(c), Math.ceil(1000 / RATE));
  }

  publish(ev) {
    for (const c of this.conns.values()) this.enqueue(c, ev);
  }

  publishTo(url, ev) {
    const c = this.conns.get(url);
    if (c) this.enqueue(c, ev);
  }

  subscribe(filter, onEvent, onEose) {
    const id = 'br' + this.nextId++;
    this.subs.set(id, { filter, onEvent, onEose });
    for (const c of this.conns.values()) this.req(c, id);
    return {
      close: () => {
        this.subs.delete(id);
        for (const c of this.conns.values()) {
          c.eosed.delete(id);
          if (c.open) c.ws.send(JSON.stringify(['CLOSE', id]));
        }
      },
    };
  }

  status() {
    let open = 0;
    for (const c of this.conns.values()) if (c.open) open++;
    return {
      open, total: this.conns.size,
      relays: [...this.conns.values()].map((c) => ({
        url: c.url, open: c.open, blocked: c.blocked, queued: c.queue.length, paused: c.pausedUntil > Date.now(),
      })),
    };
  }

  emit() { this.onStatus(this.status()); }
}
