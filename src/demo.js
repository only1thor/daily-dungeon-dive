// Solo practice: the real rules and battle screen, fully offline.
// You play one hero; bots play the other two (or you give every hero's orders).
// Events are kept in memory and fed to the same simulate() the app uses, so the
// demo always matches the current game. Nothing touches Nostr or the network.
import { h, add, btn, topbar, typeBadge } from './ui/dom.js';
import { charForm, validDraft, roster } from './ui/charform.js';
import { gameScreen, battleBusy } from './ui/game.js';
import { simulate, CLASSES, TYPES, BOSSES } from './game.js';
import { heroCanvas } from './sprites.js';
import { botAction } from './bots.js';
import { randomHex } from './util.js';
import { setupPwa } from './pwa.js';

const PKS = ['1'.repeat(64), '2'.repeat(64), '3'.repeat(64)];
const CLS = Object.keys(CLASSES), TYP = Object.keys(TYPES);
const embedded = window.top !== window; // inside the whiteboard

const opts = {
  me: { name: 'Rynn', cls: 'ranger', type: 'metal' },
  mates: [{ name: 'Mira', cls: 'wizard', type: 'toxin' }, { name: 'Brakk', cls: 'warrior', type: 'psychic' }],
  auto: true,
  startBoss: 0,
};

let game = null;

class LocalGame {
  constructor(party, startBoss) {
    this.s = { id: 'demo-' + randomHex(8), key: '', host: PKS[0], name: 'Solo practice', relays: [], created: Date.now() };
    this.events = [];
    this.clock = Math.floor(Date.now() / 1000);
    this.cache = null;
    party.forEach((c, i) => this.ev(PKS[i], { t: 'join', name: i ? 'Bot ' + c.name : 'You' }));
    this.ev(PKS[0], { t: 'lock', members: PKS });
    party.forEach((c, i) => this.ev(PKS[i], { t: 'char', char: { name: c.name.trim().slice(0, 16), cls: c.cls, type: c.type } }));
    // Skip ahead by letting bots play the earlier bosses.
    for (let n = 0; n < 5000 && this.state().boss < startBoss && this.state().phase !== 'victory'; n++) {
      const st = this.state();
      if (st.phase === 'defeat') this.ev(PKS[0], { t: 'retry', fight: st.fight });
      else for (const pk of st.waiting) this.act(pk);
    }
  }
  ev(pubkey, p) {
    this.events.push({ id: this.events.length.toString(16).padStart(8, '0'), pubkey, created_at: this.clock++, p: { ...p, sid: this.s.id } });
    this.cache = null;
  }
  act(pk) {
    const st = this.state();
    this.ev(pk, { t: 'act', fight: st.fight, round: st.round, ...botAction(st, pk, true) });
  }
  state() { return (this.cache ||= simulate(this.s, this.events)); }
}

const app = {
  identity: { pk: PKS[0] },
  relayStatus: null,
  render,
  go() { stopBots(); game = null; render(); },
  sessions: {
    get: (id) => (game && game.s.id === id ? game.s : null),
    state: () => game.state(),
    publish: (id, p) => { game.ev(app.identity.pk, p); changed(); },
    invite: () => '',
    requestDeletion() {},
    remove() {},
  },
  // Hooks the battle screen uses when running as the demo.
  demo: {
    get auto() { return opts.auto; },
    playAs(pk) { app.identity = { pk }; changed(); },
    restart() { app.go(); },
  },
};

// ---------- bot teammates ----------
let botTimer = 0, seenResolved = -1;
function stopBots() { clearTimeout(botTimer); botTimer = 0; }
function scheduleBots() {
  stopBots();
  if (!game || !opts.auto) return;
  const st = game.state();
  if (st.phase !== 'battle') return;
  // Let the boss-defeat aftermath and the next boss's entrance play out first.
  if (battleBusy(game.s.id)) { botTimer = setTimeout(scheduleBots, 400); return; }
  const pk = st.waiting.find((m) => m !== app.identity.pk);
  if (!pk) return;
  // Let the hit numbers of a round that just resolved play out first.
  let wait = 600 + Math.random() * 900;
  if (st.resolved !== seenResolved) { wait += st.log.length * 450; seenResolved = st.resolved; }
  botTimer = setTimeout(() => {
    const now = game && game.state();
    if (now && now.phase === 'battle' && now.waiting.includes(pk) && pk !== app.identity.pk) { game.act(pk); render(); }
    scheduleBots();
  }, wait);
}

let pending = 0;
function changed() {
  if (!pending) pending = setTimeout(() => { pending = 0; render(); scheduleBots(); }, 60);
}

// ---------- setup screen ----------
function cycle(list, v) { return list[(list.indexOf(v) + 1) % list.length]; }

function setup() {
  const list = roster();
  const err = h('div', { class: 'err' });
  const mates = opts.mates.map((m, i) => h('div', { class: 'member' },
    heroCanvas(m.cls, m.type, 1.8),
    h('div', { class: 'gi-body' },
      h('b', {}, m.name), h('div', { class: 'small' }, CLASSES[m.cls].name + ' ', typeBadge(m.type)),
      h('div', { class: 'row-btns' },
        btn('Class ↻', () => { m.cls = cycle(CLS, m.cls); render(); }, 'small'),
        btn('Type ↻', () => { m.type = cycle(TYP, m.type); render(); }, 'small')))));

  return h('div', { class: 'screen' },
    embedded ? topbar(app, 'Solo practice') : h('div', { class: 'topbar' },
      h('a', { class: 'back', href: 'index.html' }, '‹'), h('div', { class: 'title' }, 'Solo practice'), h('span', { class: 'back-spacer' })),
    h('p', { class: 'muted small' }, 'A full run against the real rules, offline. Your two teammates are bots; nothing is sent anywhere.'),
    h('h2', {}, 'Your hero'),
    list.length ? h('div', { class: 'roster-pick' }, list.map((c) =>
      h('button', { class: 'rp', onclick: () => { Object.assign(opts.me, { name: c.name, cls: c.cls, type: c.type }); render(); } },
        heroCanvas(c.cls, c.type, 2.5), h('b', {}, c.name), h('span', { class: 'small' }, TYPES[c.type].icon + ' ' + CLASSES[c.cls].name)))) : null,
    h('details', { class: 'box' }, h('summary', { class: 'hs' }, heroCanvas(opts.me.cls, opts.me.type, 1.5), ' ' + opts.me.name + ' · ' + CLASSES[opts.me.cls].name + ' ' + TYPES[opts.me.type].icon + ' (tap to change)'),
      charForm(opts.me), btn('Done', () => render(), 'small')),
    h('h2', {}, 'Teammates'),
    h('div', { class: 'members' }, mates),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: opts.auto, onchange: (e) => { opts.auto = e.target.checked; } }),
      ' Bots play my teammates (untick to give every hero\'s orders yourself)'),
    h('label', {}, 'Start at'),
    h('select', { onchange: (e) => { opts.startBoss = +e.target.value; } },
      BOSSES.map((b, i) => h('option', { value: String(i), selected: i === opts.startBoss }, (i + 1) + '. ' + b.name + (i ? ' (bots play the earlier bosses)' : '')))),
    btn('Start run', () => {
      if (!validDraft(opts.me)) { err.textContent = 'Pick a name, class and type.'; return; }
      app.identity = { pk: PKS[0] };
      game = new LocalGame([opts.me, ...opts.mates], opts.startBoss);
      seenResolved = game.state().resolved;
      render();
      scheduleBots();
    }, 'primary'),
    err);
}

function render() {
  const root = document.getElementById('app');
  root.innerHTML = '';
  if (!game) { root.append(setup()); return; }
  const out = gameScreen(app, game.s.id);
  root.append(out instanceof Node ? out : out.el);
}

window.addEventListener('resize', () => { if (game) render(); });
window.bossrushDemo = { opts, render, get game() { return game; } };
render();
setupPwa();
