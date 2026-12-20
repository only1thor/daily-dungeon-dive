import jsQR from 'jsqr';
import { h, topbar, btn, copyText, typeBadge } from './dom.js';
import { charForm, validDraft, roster, addToRoster, removeFromRoster } from './charform.js';
import { newIdentity, makeIdentity, parseSecret } from '../nostr.js';
import { store, clearProfile } from '../storage.js';
import { bytesToHex } from '../util.js';
import { BOSSES, CLASSES } from '../game.js';
import { heroCanvas } from '../sprites.js';
import { DEFAULT_RELAYS, INVITE_PREFIX } from '../config.js';

// ---------- first run: create or import a nostr key ----------
export function setupScreen(app, done) {
  let name = '';
  const err = h('div', { class: 'err' });
  const keyIn = h('textarea', { rows: '2', placeholder: 'nsec1… or 64-char hex secret key' });
  const finish = (ident) => {
    store.set('sk', bytesToHex(ident.sk));
    app.identity = ident;
    app.profile = { name: name.trim().slice(0, 24) || 'Player-' + ident.pk.slice(0, 4) };
    store.set('profile', app.profile);
    done();
  };
  return h('div', { class: 'screen setup' },
    h('h1', { class: 'logo' }, 'BOSS', h('br'), 'RUSH'),
    h('p', { class: 'muted center' }, 'A three-player boss rush. Your games sync over Nostr, encrypted so only your party can read them.'),
    h('label', {}, 'Player name'),
    h('input', { maxlength: '24', placeholder: 'What friends call you', oninput: (e) => { name = e.target.value; } }),
    btn('Create a new Nostr identity', () => finish(newIdentity()), 'primary'),
    h('div', { class: 'or' }, 'or use a key you already have'),
    keyIn,
    btn('Import key', () => {
      try { finish(makeIdentity(parseSecret(keyIn.value))); } catch (e) { err.textContent = e.message; }
    }),
    err);
}

// ---------- home: list of games ----------
function describe(app, s, st) {
  const me = app.identity.pk;
  if (!st) return { text: '' };
  if (st.phase === 'lobby') {
    if (st.members.length < 3) return { text: 'Lobby · ' + st.members.length + '/3 players' };
    if (!st.chars[me]) return { text: 'Lobby · pick your hero', yourMove: st.members.includes(me) };
    return { text: 'Lobby · waiting for heroes' };
  }
  if (st.phase === 'victory') return { text: '🏆 All bosses defeated!' };
  if (st.phase === 'defeat') return { text: '💀 Party wiped at ' + BOSSES[st.boss].name, yourMove: true };
  const waitNames = st.waiting.filter((m) => m !== me).map((m) => st.chars[m].name);
  return {
    text: 'Boss ' + (st.boss + 1) + '/' + BOSSES.length + ' · ' + BOSSES[st.boss].name + ' · round ' + st.round +
      (waitNames.length ? ' · waiting for ' + waitNames.join(', ') : ''),
    yourMove: st.waiting.includes(me),
  };
}

export function homeScreen(app) {
  const games = app.sessions.list.slice().sort((a, b) => b.created - a.created).map((s) => {
    const st = app.sessions.state(s.id);
    const info = describe(app, s, st);
    const me = st && st.chars[app.identity.pk];
    return h('button', { class: 'game-item' + (info.yourMove ? ' your-move' : ''), onclick: () => app.go('/session/' + s.id) },
      me ? heroCanvas(me.cls, me.type, 2) : h('div', { class: 'gi-ph' }, '?'),
      h('div', { class: 'gi-body' },
        h('div', { class: 'gi-name' }, s.name, info.yourMove ? h('span', { class: 'badge' }, 'Your move') : null),
        h('div', { class: 'gi-info' }, info.text)));
  });
  return h('div', { class: 'screen' },
    topbar(app, 'Boss Rush'),
    h('div', { class: 'row2' }, btn('Host a game', () => app.go('/new'), 'primary'), btn('Join (scan QR)', () => app.go('/join'), 'primary')),
    h('h2', {}, 'Your games'),
    games.length ? h('div', { class: 'games' }, games)
      : h('p', { class: 'muted' }, 'No games yet. Host a game and send the invite link to two friends.'),
    btn('Solo practice (offline, with bots)', () => { location.href = 'demo.html'; }),
    h('div', { class: 'row2 bottom' }, btn('My heroes', () => app.go('/roster')), btn('Profile & relays', () => app.go('/profile'))));
}

// ---------- host a new game ----------
export function newGameScreen(app) {
  const input = h('input', { maxlength: '32', placeholder: 'e.g. Friday crew', value: '' });
  return h('div', { class: 'screen' },
    topbar(app, 'Host a game', true),
    h('label', {}, 'Game name'),
    input,
    h('p', { class: 'muted small' }, 'You\'ll get an invite link and a QR code to send the other two players. They carry the game\'s secret key, so only share them with your party.'),
    btn('Create game', () => { const s = app.sessions.create(input.value); app.go('/session/' + s.id); }, 'primary'));
}

// ---------- join by scanning ----------
export function joinScreen(app, _arg, error) {
  const video = h('video', { class: 'scan-video', muted: true, playsInline: true, autoplay: true });
  const msg = h('p', { class: error ? 'err' : 'muted small' }, error || 'Point the camera at the host\'s QR code, or open the invite link they sent you.');
  const ta = h('textarea', { rows: '3', placeholder: '…or paste the invite link or text (' + INVITE_PREFIX + '…)' });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let stream = null, timer = 0, done = false;

  const tryJoin = (text) => {
    if (done) return;
    try {
      const id = app.sessions.joinInvite(app.sessions.parseInvite(text));
      done = true;
      app.go('/session/' + id);
    } catch (e) { msg.textContent = e.message; msg.className = 'err'; }
  };
  const scan = () => {
    if (done) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const scale = Math.min(1, 640 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      if (code && (code.data.startsWith(INVITE_PREFIX) || /#\/join\/[A-Za-z0-9_-]+/.test(code.data))) { tryJoin(code.data); return; }
    }
    timer = setTimeout(scan, 200);
  };

  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((s) => {
      if (done) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      video.srcObject = s;
      video.play().catch(() => {});
      scan();
    }).catch((e) => { msg.textContent = 'Camera unavailable (' + e.message + '). Paste the invite text instead.'; });
  } else {
    msg.textContent = 'No camera access here. Paste the invite text instead.';
  }

  const el = h('div', { class: 'screen' },
    topbar(app, 'Join a game', true),
    h('div', { class: 'scan-box' }, video, h('div', { class: 'scan-frame' })),
    msg,
    ta,
    btn('Join with pasted invite', () => tryJoin(ta.value)));
  return {
    el,
    cleanup: () => { done = true; clearTimeout(timer); if (stream) stream.getTracks().forEach((t) => t.stop()); },
  };
}

// ---------- pre-made heroes ----------
const rosterDraft = { name: '', cls: '', type: '' };
export function rosterScreen(app) {
  const list = roster();
  const err = h('div', { class: 'err' });
  return h('div', { class: 'screen' },
    topbar(app, 'My heroes', true),
    h('p', { class: 'muted small' }, 'Heroes you make here can be picked when a game starts.'),
    list.length ? h('div', { class: 'roster' }, list.map((c) =>
      h('div', { class: 'roster-item' },
        heroCanvas(c.cls, c.type, 2.5),
        h('div', { class: 'gi-body' }, h('b', {}, c.name), h('div', { class: 'small' }, CLASSES[c.cls].name, ' ', typeBadge(c.type))),
        h('button', { class: 'icon-btn', title: 'Delete', onclick: () => { if (confirm('Delete ' + c.name + '?')) { removeFromRoster(c.id); app.render(); } } }, '✕'))))
      : h('p', { class: 'muted' }, 'No heroes yet.'),
    h('h2', {}, 'New hero'),
    charForm(rosterDraft),
    btn('Save hero', () => {
      if (!validDraft(rosterDraft)) { err.textContent = 'Pick a name, class and type.'; return; }
      addToRoster(rosterDraft);
      Object.assign(rosterDraft, { name: '', cls: '', type: '' });
      app.render();
    }, 'primary'),
    err);
}

// ---------- profile, keys and relays ----------
export function profileScreen(app) {
  const id = app.identity;
  const nameIn = h('input', { maxlength: '24', value: app.profile.name });
  const relaysIn = h('textarea', { rows: '6', value: store.get('relays', DEFAULT_RELAYS).join('\n') });
  const nsec = h('code', { class: 'key hidden' }, id.nsec);
  const st = app.relayStatus || { relays: [] };
  return h('div', { class: 'screen' },
    topbar(app, 'Profile & relays', true),
    h('label', {}, 'Player name (used when you join new games)'),
    nameIn,
    btn('Save name', (e) => { app.profile.name = nameIn.value.trim().slice(0, 24) || app.profile.name; store.set('profile', app.profile); e.target.textContent = 'Saved'; }),
    h('label', {}, 'Your public key (npub)'),
    h('code', { class: 'key' }, id.npub),
    btn('Copy npub', (e) => copyText(id.npub, e.target)),
    h('label', {}, 'Your secret key (nsec): back it up, never share it'),
    nsec,
    h('div', { class: 'row2' },
      btn('Show / hide', () => nsec.classList.toggle('hidden')),
      btn('Copy nsec', (e) => copyText(id.nsec, e.target))),
    h('label', {}, 'Relays (one per line)'),
    relaysIn,
    h('ul', { class: 'relay-list small' }, (st.relays || []).map((r) => h('li', {},
      h('span', { class: r.open && !r.blocked ? 'ok' : 'bad' }, r.open ? '●' : '○'), ' ', r.url,
      r.blocked ? h('div', { class: 'bad' }, '  refuses our events: ' + r.blocked) : null,
      r.paused ? h('div', { class: 'muted' }, '  asked us to slow down, pausing') : null,
      r.queued ? h('span', { class: 'muted' }, ' (' + r.queued + ' waiting)') : null))),
    h('p', { class: 'muted small' }, 'Events are sent at most 2 per second per relay, expire after 90 days, and are only re-sent to relays that are missing them.'),
    btn('Save relays', () => {
      const list = relaysIn.value.split(/\s+/).map((s) => s.trim()).filter((s) => /^wss?:\/\//.test(s));
      store.set('relays', list.length ? list : DEFAULT_RELAYS);
      app.sessions.resubscribe();
      app.render();
    }),
    h('h2', { class: 'danger-h' }, 'Danger zone'),
    btn('Remove key and all data from this device', () => {
      if (!confirm('This deletes your key, heroes and games from this device. Make sure you backed up your nsec. Continue?')) return;
      clearProfile();
      location.hash = '';
      location.reload();
    }, 'danger'));
}
