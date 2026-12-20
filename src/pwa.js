// Installable web app: register the service worker on the hosted site and ask
// the browser to keep our storage (the Nostr key and games live there).
export function setupPwa() {
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((yes) => yes || navigator.storage.persist()).catch(() => {});
  }
  // Only on the hosted https site: not in `npm run dev` (http), from disk
  // (the whiteboard) or in the Android shell, which ships its files anyway.
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:' || location.hostname === 'appassets.androidplatform.net') return;
  const hadWorker = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('[pwa] service worker:', e));
  // A new deploy was installed while the app is open: offer a reload.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadWorker || document.querySelector('.update-toast')) return;
    const t = document.createElement('button');
    t.className = 'update-toast';
    t.textContent = 'New version available: tap to update';
    t.onclick = () => location.reload();
    document.body.append(t);
  });
}
