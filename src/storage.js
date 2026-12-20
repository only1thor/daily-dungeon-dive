// localStorage wrapper. Add ?p=2 (etc.) to the URL to run a separate player
// profile in the same browser, handy for testing three players on one machine.
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const NS = 'bossrush' + (params.get('p') ? ':' + params.get('p') : '') + ':';

export const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(NS + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) { localStorage.setItem(NS + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem(NS + k); },
};

// Remove every key belonging to this profile.
export function clearProfile() {
  Object.keys(localStorage).filter((k) => k.startsWith(NS)).forEach((k) => localStorage.removeItem(k));
}
