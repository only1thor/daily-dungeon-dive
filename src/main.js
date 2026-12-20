import { store } from './storage.js';
import { makeIdentity } from './nostr.js';
import { hexToBytes } from './util.js';
import { Pool } from './relay.js';
import { Sessions } from './session.js';
import { updateDot } from './ui/dom.js';
import { setupScreen, homeScreen, newGameScreen, joinScreen, rosterScreen, profileScreen } from './ui/screens.js';
import { gameScreen } from './ui/game.js';
import { setupPwa } from './pwa.js';

const SCREENS = {
  home: homeScreen,
  new: newGameScreen,
  join: joinScreen,
  roster: rosterScreen,
  profile: profileScreen,
  session: gameScreen,
};

const skHex = store.get('sk');
const app = {
  identity: skHex ? makeIdentity(hexToBytes(skHex)) : null,
  profile: store.get('profile', { name: '' }),
  pool: null,
  sessions: null,
  relayStatus: { open: 0, total: 0, relays: [] },
  go(path) { location.hash = '#' + path; },
  render,
};
window.bossrush = app; // handy for debugging in the console

function start() {
  app.pool = new Pool([], (st) => {
    app.relayStatus = st;
    document.querySelectorAll('.relay-dot').forEach((d) => updateDot(d, st));
  });
  app.sessions = new Sessions(app.identity, app.pool, () => app.profile.name);
  app.sessions.onChange((id) => {
    const r = route();
    if (r.name === 'home' || (r.name === 'session' && r.arg === id)) scheduleRender();
  });
}

function route() {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: name || 'home', arg };
}

let cleanup = null, pending = 0;
function scheduleRender() {
  if (pending) return;
  pending = setTimeout(() => { pending = 0; render(); }, 60);
}

function render() {
  if (cleanup) { cleanup(); cleanup = null; }
  const root = document.getElementById('app');
  const scrollY = root.scrollTop;
  const sameRoute = root.dataset.route === location.hash;
  root.innerHTML = '';
  if (!app.identity) {
    // Keep the hash: after setup an invite link still joins the game.
    root.append(setupScreen(app, () => { start(); if (route().name !== 'join') app.go('/home'); render(); }));
    return;
  }
  let r = route();
  let joinError = '';
  if (r.name === 'join' && r.arg) {
    // Opened an invite link (#/join/<payload>): join, then show the game.
    try {
      const id = app.sessions.joinInvite(app.sessions.fromInviteLink(r.arg));
      history.replaceState(null, '', '#/session/' + id);
      r = { name: 'session', arg: id };
    } catch (e) {
      joinError = e.message;
      r = { name: 'join', arg: null };
    }
  }
  const out = (SCREENS[r.name] || homeScreen)(app, r.arg, joinError);
  if (out instanceof Node) root.append(out);
  else { root.append(out.el); cleanup = out.cleanup || null; }
  root.dataset.route = location.hash;
  if (sameRoute) root.scrollTop = scrollY; // keep place on live updates
}

window.addEventListener('hashchange', render);
window.addEventListener('resize', () => { if (route().name === 'session') scheduleRender(); });
if (app.identity) start();
render();
setupPwa();
