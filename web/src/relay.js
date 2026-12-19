// Minimal nostr relay pool: keeps a WebSocket per relay, reconnects with
// backoff, replays subscriptions on reconnect and queues events while offline.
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
        try { c.ws && c.ws.close(); } catch { /* ignore */ }
        this.conns.delete(u);
      }
    }
    for (const u of want) {
      if (!this.conns.has(u)) {
        const c = { url: u, ws: null, open: false, outbox: [], retry: 0, closed: false };
        this.conns.set(u, c);
        this.connect(c);
      }
    }
    this.emit();
  }

  connect(c) {
    if (c.closed) return;
    let ws;
    try { ws = new WebSocket(c.url); } catch { this.schedule(c); return; }
    c.ws = ws;
    ws.onopen = () => {
      c.open = true; c.retry = 0; this.emit();
      for (const [id, s] of this.subs) this.send(c, ['REQ', id, s.filter]);
      const out = c.outbox; c.outbox = [];
      for (const m of out) this.send(c, m);
    };
    ws.onmessage = (m) => {
      let d;
      try { d = JSON.parse(m.data); } catch { return; }
      const s = this.subs.get(d[1]);
      if (d[0] === 'EVENT' && s && d[2]) s.onEvent(d[2], c.url);
      else if (d[0] === 'EOSE' && s && s.onEose) s.onEose(c.url);
      else if (d[0] === 'OK' && d[2] === false) console.warn('[relay] rejected by', c.url, d[3]);
      else if (d[0] === 'CLOSED') console.warn('[relay] subscription closed by', c.url, d[2]);
      else if (d[0] === 'NOTICE') console.info('[relay] notice from', c.url, d[1]);
    };
    ws.onclose = () => {
      if (c.ws !== ws) return;
      c.open = false; c.ws = null; this.emit();
      this.schedule(c);
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  schedule(c) {
    if (c.closed) return;
    const delay = Math.min(60000, 1000 * 2 ** c.retry++);
    setTimeout(() => this.connect(c), delay);
  }

  send(c, msg) {
    if (c.open && c.ws && c.ws.readyState === 1) {
      c.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  publish(ev) {
    for (const c of this.conns.values()) {
      if (!this.send(c, ['EVENT', ev])) {
        c.outbox.push(['EVENT', ev]);
        if (c.outbox.length > 1000) c.outbox.shift();
      }
    }
  }

  subscribe(filter, onEvent, onEose) {
    const id = 'br' + this.nextId++;
    this.subs.set(id, { filter, onEvent, onEose });
    for (const c of this.conns.values()) this.send(c, ['REQ', id, filter]);
    return {
      close: () => {
        this.subs.delete(id);
        for (const c of this.conns.values()) this.send(c, ['CLOSE', id]);
      },
    };
  }

  status() {
    let open = 0;
    for (const c of this.conns.values()) if (c.open) open++;
    return { open, total: this.conns.size, relays: [...this.conns.values()].map((c) => ({ url: c.url, open: c.open })) };
  }

  emit() { this.onStatus(this.status()); }
}
