import QRCode from 'qrcode';
import { h, add, topbar, btn, copyText, typeBadge, hpbar } from './dom.js';
import { charForm, validDraft, roster, addToRoster } from './charform.js';
import { BOSSES, CLASSES, TYPES, typeMult, abilityReady, cooldownLeft, turnQueue } from '../game.js';
import { reconcile, FIRST_VIEW, screenLines, roundKey, LOG_START_MS, LOG_STEP_MS } from '../flow.js';
import { heroCanvas, enemyCanvas } from '../sprites.js';
import { short } from '../util.js';

const lobbyUi = {};  // per game: { editing, draft, save }
const battleUi = {}; // per game: { sel, pending, seen, fight, view, timer }
let spriteScale = 1;  // last fitted --k, reused so re-renders don't jump

// True while the battle screen is holding a defeated boss or introducing the next.
export function battleBusy(id) {
  const ui = battleUi[id];
  return !!ui && ui.view.stage !== 'battle';
}

export function gameScreen(app, id) {
  const s = app.sessions.get(id);
  if (!s) {
    return h('div', { class: 'screen' }, topbar(app, 'Not found', true), h('p', {}, 'This game is not on this device.'));
  }
  const st = app.sessions.state(id);
  return st.phase === 'lobby' ? lobby(app, s, st) : battle(app, s, st);
}

const nameOf = (st, pk) => st.names[pk] || short(pk);

function removeButton(app, s) {
  if (app.demo) return btn('New run', () => app.demo.restart(), 'small primary');
  return btn('Remove game', () => {
    if (!confirm('Remove "' + s.name + '" from this device? The other players keep their copy.')) return;
    if (confirm('Also ask the relays to delete your events for this game?\n\nDo this when the game is over or abandoned. (Events expire on their own after 90 days anyway.)')) {
      app.sessions.requestDeletion(s.id);
    }
    app.sessions.remove(s.id);
    app.go('/home');
  }, 'danger small');
}

// ====================== lobby ======================
function lobby(app, s, st) {
  const me = app.identity.pk;
  const isMember = st.members.includes(me);
  const ui = (lobbyUi[s.id] ||= { editing: false, draft: { name: '', cls: '', type: '' }, save: true });

  const slots = [0, 1, 2].map((i) => {
    const pk = st.members[i];
    if (!pk) return h('div', { class: 'member empty' }, h('div', { class: 'gi-ph' }, '…'), h('div', {}, 'Waiting for a player to scan'));
    const c = st.chars[pk];
    return h('div', { class: 'member' + (pk === me ? ' me' : '') },
      c ? heroCanvas(c.cls, c.type, 1.8) : h('div', { class: 'gi-ph' }, '?'),
      h('div', { class: 'gi-body' },
        h('b', {}, nameOf(st, pk), pk === me ? ' (you)' : '', pk === s.host ? ' ★' : ''),
        h('div', { class: 'small' }, c ? [c.name + ' · ' + CLASSES[c.cls].name + ' ', typeBadge(c.type)] : 'choosing a hero…')));
  });

  const parts = [topbar(app, s.name, true), h('h2', {}, 'Party'), h('div', { class: 'members' }, slots)];

  if (st.members.length < 3) {
    const text = app.sessions.invite(s);
    const link = app.sessions.inviteLink(s, location.origin + location.pathname);
    const canvas = h('canvas', { class: 'qr' });
    // The QR carries the same link as the Share button, so the phone's own camera
    // scanner opens it and the in-app scanner accepts it too.
    QRCode.toCanvas(canvas, link, { width: 280, margin: 2, errorCorrectionLevel: 'L' }, (err) => { if (err) console.error(err); });
    parts.push(h('div', { class: 'invite' },
      h('p', {}, 'Share this invite link, or let the others scan the QR with the app or their phone camera:'),
      btn('Share invite link', (e) => {
        if (navigator.share) navigator.share({ title: s.name, text: 'Join my Boss Rush game', url: link }).catch(() => {});
        else copyText(link, e.target);
      }, 'primary'),
      canvas,
      h('details', {}, h('summary', {}, 'Invite link and text (for testing)'),
        h('textarea', { rows: '4', readOnly: true, value: link, onclick: (e) => e.target.select() }),
        btn('Copy invite link', (e) => copyText(link, e.target)),
        h('textarea', { rows: '4', readOnly: true, value: text, onclick: (e) => e.target.select() }),
        btn('Copy invite', (e) => copyText(text, e.target)))));
  }

  const ageDays = Math.floor((Date.now() - s.created) / 86400000);
  if (st.phase === 'lobby' && !st.locked && ageDays >= 30) {
    parts.push(h('p', { class: 'muted small' }, 'This game was started ' + ageDays + ' days ago. Relays may have dropped its events, so an old invite might not find the other players.'));
  }

  if (!isMember) {
    parts.push(h('p', { class: 'err' }, 'This game already has three players, and you are not one of them.'));
  } else {
    const mine = st.chars[me];
    const submit = (c) => {
      app.sessions.publish(s.id, { t: 'char', char: { name: c.name.trim(), cls: c.cls, type: c.type } });
      ui.editing = false;
    };
    if (mine && !ui.editing) {
      parts.push(h('div', { class: 'box' },
        h('p', {}, 'You\'re bringing ', h('b', {}, mine.name), '. ',
          st.members.length < 3 ? 'Waiting for more players…' : 'The fight starts as soon as everyone has picked.'),
        btn('Change hero', () => { ui.editing = true; app.render(); })));
    } else {
      parts.push(h('h2', {}, 'Choose your hero'));
      const list = roster();
      if (list.length) {
        parts.push(h('div', { class: 'roster-pick' }, list.map((c) =>
          h('button', { class: 'rp', onclick: () => submit(c) },
            heroCanvas(c.cls, c.type, 2.5), h('b', {}, c.name), h('span', { class: 'small' }, TYPES[c.type].icon + ' ' + CLASSES[c.cls].name)))));
      }
      const err = h('div', { class: 'err' });
      parts.push(h('details', { class: 'box', open: !list.length },
        h('summary', {}, 'Create a new hero'),
        charForm(ui.draft),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: ui.save, onchange: (e) => { ui.save = e.target.checked; } }), ' Also save to My heroes'),
        btn('Use this hero', () => {
          if (!validDraft(ui.draft)) { err.textContent = 'Pick a name, class and type.'; return; }
          if (ui.save) addToRoster(ui.draft);
          submit(ui.draft);
        }, 'primary'),
        err));
    }
  }

  parts.push(h('div', { class: 'bottom' }, removeButton(app, s)));
  return h('div', { class: 'screen' }, parts);
}

// ====================== battle ======================
function battle(app, s, st) {
  const me = app.identity.pk;
  const isMember = st.members.includes(me);
  const ui = (battleUi[s.id] ||= { sel: isMember ? me : st.members[0], pending: null, seen: -1, played: null, fight: -1,
    view: { ...FIRST_VIEW }, timer: 0, log: false, order: false });
  if (ui.fight !== st.fight) { ui.pending = null; ui.fight = st.fight; }

  // The screen lags the state just after a boss falls: it holds the fallen boss
  // while its final round plays out, then introduces the next one.
  const now = Date.now();
  const view = (ui.view = reconcile(ui.view, st, now));
  const stage = view.stage, busy = stage !== 'battle';
  if (ui.timer) clearTimeout(ui.timer);
  ui.timer = busy ? setTimeout(() => { if (app.sessions.get(s.id)) app.render(); }, Math.max(0, view.until - now) + 20) : 0;

  const myChar = st.chars[me];
  const myTurn = !busy && st.phase === 'battle' && st.waiting.includes(me);
  if (!myTurn) ui.pending = null;
  const boss = BOSSES[view.boss];
  const foes = stage === 'aftermath'
    ? BOSSES[view.boss].enemies.map((e, i) => ({ ...e, idx: i, hp: 0, max: e.hp, dots: [] }))
    : st.enemies;

  const submit = (ab, target) => {
    app.sessions.publish(s.id, { t: 'act', fight: st.fight, round: st.round, ability: ab.id, target });
    ui.pending = null;
    ui.sel = me;
  };
  const click = (key) => {
    if (busy) return;
    const ab = ui.pending;
    if (ab && ab.target === 'foe-single' && key[0] === 'e' && foes[+key.slice(1)].hp > 0) return submit(ab, +key.slice(1));
    if (ab && ab.target === 'ally-single' && key[0] !== 'e' && st.party[key].hp > 0) return submit(ab, key);
    ui.sel = key;
    app.render();
  };

  // ----- enemy half -----
  const sky = h('div', { class: 'sky' }, h('div', { class: 'stars' }),
    h('div', { class: 'plate' },
      h('div', { class: 'plate-name' }, h('b', {}, boss.name), h('span', { class: 'small muted' }, ' ' + boss.title)),
      h('div', { class: 'small' }, 'Boss ' + (view.boss + 1) + '/' + BOSSES.length)),
    h('div', { class: 'shadow' }));
  if (stage === 'intro') {
    sky.append(h('div', { class: 'boss-in' },
      h('span', { class: 'bi-n' }, 'BOSS ' + (view.boss + 1) + ' / ' + BOSSES.length),
      h('b', {}, boss.name),
      h('i', {}, boss.title)));
  }
  foes.forEach((e, i) => {
    const key = 'e' + i;
    const targetable = ui.pending && ui.pending.target === 'foe-single' && e.hp > 0;
    sky.append(h('div', {
      class: 'foe pos' + i + (foes.length === 1 ? ' solo' : '') + (e.hp <= 0 ? ' dead' : '') + (ui.sel === key ? ' sel' : '') + (targetable ? ' targetable' : ''),
      id: 'u-' + key, onclick: () => click(key),
    },
    h('span', { class: 'ptr' }, '▼'),
    enemyCanvas(e),
    h('div', { class: 'etag' }, h('span', { style: { color: TYPES[e.type].color } }, TYPES[e.type].icon), ' ', e.name, hpbar(e.hp, e.max))));
  });

  // ----- status strip -----
  let status;
  if (stage === 'aftermath') {
    status = h('div', { class: 'turns' }, h('span', { class: 'l' }, 'BOSS DEFEATED'));
  } else if (stage === 'intro') {
    status = h('div', { class: 'turns' }, h('span', { class: 'l' }, 'BOSS ' + (view.boss + 1) + '/' + BOSSES.length));
  } else if (st.phase === 'battle') {
    status = h('div', { class: 'turns' }, h('span', { class: 'l' }, 'ROUND ' + st.round),
      st.members.filter((m) => st.party[m].hp > 0).map((m) =>
        h('span', { class: 'chip' + (st.waiting.includes(m) ? ' wait' : ' done') + (m === me ? ' youc' : '') },
          (st.waiting.includes(m) ? '… ' : '✓ ') + st.chars[m].name)));
  } else {
    status = h('div', { class: 'turns' }, h('span', { class: 'l' }, st.phase === 'victory' ? 'VICTORY' : 'DEFEAT'));
  }

  // ----- party half -----
  const field = h('div', { class: 'field' }, h('div', { class: 'plat' }));
  const others = st.members.filter((m) => m !== me);
  const layout = isMember
    ? [[others[0], 20, 34, 4], [me, 50, 6, 5.5], [others[1], 80, 34, 4]]
    : st.members.map((m, i) => [m, 20 + i * 30, 20, 4]);
  for (const [pk, x, y, scale] of layout) {
    if (!pk) continue;
    const c = st.chars[pk], P = st.party[pk];
    const targetable = ui.pending && ui.pending.target === 'ally-single' && P.hp > 0;
    const done = !busy && st.phase === 'battle' && P.hp > 0 && !st.waiting.includes(pk);
    field.append(h('div', {
      class: 'hero ' + (pk === me ? 'you' : 'other') + (P.hp <= 0 ? ' dead' : '') + (ui.sel === pk ? ' sel' : '') + (targetable ? ' targetable' : ''),
      id: 'u-' + pk, style: { left: x + '%', bottom: y + '%' }, onclick: () => click(pk),
    },
    h('span', { class: 'ptr' }, pk === me ? 'YOU ▼' : '▼'),
    heroCanvas(c.cls, c.type, scale),
    h('div', { class: 'tag' }, (done ? '✓ ' : '') + c.name + (P.shield > 0 ? ' 🛡' + P.shield : ''), hpbar(P.hp, P.max))));
  }

  // ----- command window -----
  const panel = h('div', { class: 'panel' });
  const cols = h('div', { class: 'cols' });
  const left = h('div', { class: 'stats' }), right = h('div', { class: 'acts' });
  cols.append(left, right);
  panel.append(cols);
  const row = (k, v) => h('div', { class: 'r' }, h('em', {}, k), h('span', {}, v));

  if (ui.sel && ui.sel[0] === 'e' && foes[+ui.sel.slice(1)]) {
    const e = foes[+ui.sel.slice(1)];
    add(left, h('h3', {}, e.name), h('div', { class: 'who' }, typeBadge(e.type)),
      row('HP', e.hp + '/' + e.max), row('ATK', e.atk), row('DEF', e.def), row('SPD', e.spd),
      e.dots.length ? row('Cursed', e.dots.map((d) => d.dmg + '×' + d.turns).join(', ')) : null);
    if (myChar) {
      const out = typeMult(myChar.type, e.type), inc = typeMult(e.type, myChar.type);
      const word = (m) => (m > 1 ? 'strong ×1.5' : m < 1 ? 'weak ×0.67' : 'normal');
      add(right, h('div', { class: 'h' }, 'MATCHUP'),
        h('div', { class: 'small' }, 'Your attacks: ', h('b', { class: out > 1 ? 'good' : out < 1 ? 'bad' : '' }, word(out))),
        h('div', { class: 'small' }, 'Its attacks on you: ', h('b', { class: inc > 1 ? 'bad' : inc < 1 ? 'good' : '' }, word(inc))),
        h('ul', { class: 'small moves' }, e.moves.map((m) => h('li', {}, m.name + (m.all ? ' (all)' : '')))));
    }
  } else if (ui.sel && st.party[ui.sel]) {
    const pk = ui.sel, c = st.chars[pk], P = st.party[pk], cls = CLASSES[c.cls];
    add(left, h('h3', {}, c.name, ' · ', cls.name),
      h('div', { class: 'who' + (pk === me ? ' me' : '') }, pk === me ? '★ Your hero ' : nameOf(st, pk) + ' ', typeBadge(c.type)),
      row('HP', P.hp + '/' + P.max), row('ATK', cls.atk), row('DEF', cls.def), row('SPD', cls.spd), row('SKL', cls.skl),
      P.shield ? row('Shield', P.shield) : null,
      P.dots.length ? row('Poison', P.dots.map((d) => d.dmg + '×' + d.turns).join(', ')) : null);

    if (pk !== me) {
      add(right, h('div', { class: 'lock' }, app.demo ? (app.demo.auto ? '🤖 A bot plays ' + c.name + '.' : '') : ['🔒 Played by ', h('b', {}, nameOf(st, pk)), '. You can look, but only they can give orders.'],
        st.phase === 'battle' ? h('div', { class: 'mt' }, st.waiting.includes(pk) ? 'Still choosing…' : P.hp > 0 ? '✓ Ready' : 'Knocked out') : null),
        app.demo && P.hp > 0 ? btn('Play as ' + c.name, () => app.demo.playAs(pk), 'small') : null);
    } else if (busy) {
      add(right, h('div', { class: 'lock' }, stage === 'aftermath' ? '⚔ ' + boss.name + ' is defeated!' : '⚔ ' + boss.name + ' approaches!'));
    } else if (st.phase !== 'battle') {
      add(right, h('div', { class: 'lock' }, '—'));
    } else if (P.hp <= 0) {
      add(right, h('div', { class: 'lock' }, 'You\'re knocked out. You\'ll be back on your feet for the next boss.'));
    } else if (!myTurn) {
      const a = st.chosen[me];
      const ab = a && cls.abilities.find((x) => x.id === a.ability);
      add(right, h('div', { class: 'h' }, 'WAITING…'), h('div', { class: 'lock' }, ab ? 'You chose ' + ab.name + '.' : '', h('br'),
        'Waiting for ', st.waiting.map((m) => st.chars[m].name).join(', ') || 'the round to resolve', '.'),
        app.demo && !app.demo.auto && st.waiting.length ? btn('Play as ' + st.chars[st.waiting[0]].name, () => app.demo.playAs(st.waiting[0]), 'small primary') : null);
    } else if (ui.pending) {
      add(right, h('div', { class: 'h' }, ui.pending.name.toUpperCase()),
        h('div', { class: 'lock' }, ui.pending.target === 'ally-single' ? 'Tap an ally (or yourself) to protect.' : 'Tap an enemy to target.'),
        btn('Cancel', () => { ui.pending = null; app.render(); }, 'small'));
    } else {
      add(right, h('div', { class: 'h' }, 'ACTIVE ABILITIES'), cls.abilities.map((ab) => {
        const ready = abilityReady(st, me, ab);
        return h('button', {
          class: 'act' + (ready ? '' : ' off'),
          onclick: () => {
            if (!ready) return;
            const alive = st.enemies.filter((e) => e.hp > 0);
            if (ab.target === 'foe-single' && alive.length === 1) return submit(ab, alive[0].idx);
            if (ab.target === 'foe-single' || ab.target === 'ally-single') { ui.pending = ab; app.render(); return; }
            submit(ab, null);
          },
        }, h('span', { class: 'an' }, ab.name), h('span', { class: 'acd' }, ready ? '' : cooldownLeft(st, me, ab) + 'r'), h('span', { class: 'ad' }, ab.desc));
      }));
    }
  }

  // log / outcome
  const msg = h('div', { class: 'msg' });
  if (stage === 'intro') {
    add(msg, h('b', { class: 'good' }, '⚔ ' + boss.name + ' approaches!'));
  } else if (!busy && st.phase === 'victory') {
    add(msg, h('b', {}, '🏆 Victory! All ' + BOSSES.length + ' bosses defeated.'), ' ', removeButton(app, s));
  } else if (!busy && st.phase === 'defeat') {
    add(msg, h('b', {}, '💀 The party has fallen to ' + boss.name + '.'), ' ',
      isMember ? btn('Retry this boss', () => app.sessions.publish(s.id, { t: 'retry', fight: st.fight }), 'small primary') : null);
  } else if (!busy && myTurn && !ui.pending && ui.sel !== me) {
    add(msg, h('b', { class: 'good' }, 'Your move! '), h('a', { href: '#', onclick: (e) => { e.preventDefault(); ui.sel = me; app.render(); } }, 'Open your actions'));
  }
  const lines = screenLines(view, st);
  if (msg.childNodes.length) panel.append(msg);

  const closeLog = () => { ui.log = false; app.render(); };
  const closeOrder = () => { ui.order = false; app.render(); };
  const logBtn = h('button', {
    class: 'back logbtn', title: 'Battle log', 'aria-label': 'Battle log',
    onclick: () => { ui.log = true; ui.order = false; app.render(); },
  }, '📜');
  const orderBtn = h('button', {
    class: 'back orderbtn', title: 'Turn order', 'aria-label': 'Turn order',
    onclick: () => { ui.order = true; ui.log = false; app.render(); },
  }, '⏱');

  // The order the round will be fought in: priority abilities first, then by speed.
  // Same helper resolveRound uses, so the window cannot disagree with the fight.
  const queue = turnQueue(st);
  const orderOverlay = ui.order ? h('div', { class: 'overlay' },
    h('div', { class: 'logpanel orderpanel', role: 'dialog', 'aria-label': 'Turn order' },
      h('div', { class: 'loghead' },
        h('b', {}, 'TURN ORDER'),
        h('button', { class: 'icon-btn logclose', title: 'Close', 'aria-label': 'Close turn order', onclick: closeOrder }, '✕')),
      h('ol', { class: 'order' }, queue.length
        ? queue.map((q, i) => {
          const foe = q.who === 'e';
          const ent = foe ? st.enemies[q.i] : st.chars[q.m];
          const base = foe ? ent.spd : CLASSES[ent.cls].spd;
          return h('li', { class: 'orow ' + (foe ? 'side-foe' : 'side-hero') + (!foe && q.m === me ? ' is-you' : '') },
            h('span', { class: 'onum' }, String(i + 1)),
            h('span', { class: 'oname' },
              h('span', { style: { color: TYPES[ent.type].color } }, TYPES[ent.type].icon), ' ', ent.name,
              q.ab && q.ab.priority ? h('i', { class: 'oprio' }, 'acts first') : null),
            h('span', { class: 'ospd' }, 'SPD ' + base));
        })
        : h('li', { class: 'small muted' }, 'Nobody can act right now.')))) : null;

  const overlay = ui.log ? h('div', { class: 'overlay' },
    h('div', { class: 'logpanel', role: 'dialog', 'aria-label': 'Battle log' },
      h('div', { class: 'loghead' },
        h('b', {}, 'BATTLE LOG'),
        h('button', { class: 'icon-btn logclose', title: 'Close', 'aria-label': 'Close battle log', onclick: closeLog }, '✕')),
      h('div', { class: 'log' }, lines.length
        ? lines.map((l) => h('div', { class: 'll ' + (l.kind || '') }, l.text))
        : h('div', { class: 'small muted' }, 'Nothing has happened yet.')))) : orderOverlay;

  const root = h('div', { class: 'battle' + (stage === 'intro' ? ' intro' : ''), style: { '--k': String(spriteScale) } },
    topbar(app, s.name, true, [orderBtn, logBtn]), sky, field, status, panel, overlay);
  fitSprites(root, sky, field);

  // Play hit numbers once per resolved round, on the sprites they belong to: after a
  // boss falls the screen is still on that boss, and the next one never inherits them.
  const key = roundKey(lines);
  if (ui.seen === -1) {
    ui.seen = st.resolved;
    ui.played = key;
  } else if (key && ui.played !== key) {
    ui.played = key;
    playLog(lines);
  }
  return root;
}

// Sprites are absolutely positioned, so the halves' sizes don't depend on them:
// measure once laid out and scale sprites to what fits (designed for ~195px each).
function fitSprites(root, sky, field) {
  requestAnimationFrame(() => {
    if (!sky.isConnected) return;
    const k = Math.max(0.45, Math.min(1.3, sky.clientHeight / 195, field.clientHeight / 195, sky.clientWidth / 360));
    if (Math.abs(k - spriteScale) > 0.01) {
      spriteScale = k;
      root.style.setProperty('--k', String(k));
    }
  });
}

function playLog(log) {
  log.forEach((l, i) => {
    if (!l.target) return;
    setTimeout(() => {
      const el = document.getElementById('u-' + l.target);
      if (!el) return;
      const text = l.amount != null ? String(l.amount) : l.fx;
      if (text) {
        const d = h('div', { class: 'dmg ' + (l.kind || '') }, text);
        el.append(d);
        setTimeout(() => d.remove(), 1100);
      }
      const cv = el.querySelector('canvas');
      if (cv && (l.kind === 'hit' || l.kind === 'hurt')) { cv.classList.remove('hit'); void cv.offsetWidth; cv.classList.add('hit'); }
    }, LOG_START_MS + i * LOG_STEP_MS);
  });
}
