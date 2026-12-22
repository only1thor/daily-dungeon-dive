// Simple AI for a hero: used by the solo demo for bot teammates and by the
// balance tests. `smart` bots aim at enemies their type beats and use their
// class's signature moves; naive bots spam their first ready ability.
import { CLASSES, BEATS, abilityReady } from './game.js';

export function botAction(st, pk, smart = true) {
  const c = st.chars[pk], cls = CLASSES[c.cls];
  const alive = st.enemies.filter((e) => e.hp > 0);
  const target = (smart && alive.find((e) => BEATS[c.type] === e.type)) || alive.slice().sort((a, b) => a.hp - b.hp)[0];
  const ready = cls.abilities.filter((a) => abilityReady(st, pk, a));
  let ab = ready[0];
  if (smart) {
    const pref = { wizard: ['curse', 'nova', 'bolt'], ranger: ['pierce', 'volley', 'shot'], warrior: ['wall', 'crush', 'taunt', 'strike'] }[c.cls];
    if (c.cls === 'wizard') {
      const low = st.members.find((m) => st.party[m].hp > 0 && st.party[m].hp < st.party[m].max * 0.4);
      if (low && ready.find((a) => a.id === 'ward')) return { ability: 'ward', target: low };
    }
    for (const id of pref) { const a = ready.find((x) => x.id === id); if (a) { ab = a; break; } }
    if (ab.id === 'volley' && alive.length < 2) ab = ready.find((a) => a.id === 'shot');
    if (ab.id === 'nova' && alive.length < 2) ab = ready.find((a) => a.id === 'bolt');
  }
  return { ability: ab.id, target: ab.target === 'ally-single' ? pk : ab.target === 'foe-single' ? target.idx : null };
}
