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
    root.append(setupScreen(app, () => { start(); app.go('/home'); render(); }));
    return;
  }
  const r = route();
  const out = (SCREENS[r.name] || homeScreen)(app, r.arg);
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
