import { h, add, typeBadge } from './dom.js';
import { CLASSES, TYPES } from '../game.js';
import { heroCanvas } from '../sprites.js';
import { store } from '../storage.js';
import { randomHex } from '../util.js';

export const validDraft = (d) => !!(d.name && d.name.trim() && CLASSES[d.cls] && TYPES[d.type]);

export const roster = () => store.get('roster', []);

export function addToRoster(c) {
  const list = roster();
  list.push({ id: randomHex(8), name: c.name.trim().slice(0, 16), cls: c.cls, type: c.type });
  store.set('roster', list);
}

export function removeFromRoster(id) {
  store.set('roster', roster().filter((c) => c.id !== id));
}

export function classInfo(clsId) {
  const c = CLASSES[clsId], p = c.passive;
  return h('div', { class: 'classinfo' },
    h('p', { class: 'small' }, c.desc),
    h('div', { class: 'statline small' }, 'HP ' + c.hp + ' · ATK ' + c.atk + ' · DEF ' + c.def + ' · SPD ' + c.spd + ' · SKL ' + c.skl),
    h('div', { class: 'ablhead small' }, 'Active Abilities'),
    h('ul', { class: 'ablist' }, c.abilities.map((a) =>
      h('li', {}, h('b', {}, a.name), a.cd ? h('span', { class: 'cd' }, ' cd ' + a.cd) : null, ' — ', a.desc))),
    h('div', { class: 'ablhead small' }, 'Passive Ability'),
    h('ul', { class: 'ablist' }, h('li', {}, h('b', {}, p.name), ' — ', p.desc)));
}

// Character creator. `draft` ({ name, cls, type }) is mutated in place so it
// survives re-renders triggered by network updates.
export function charForm(draft) {
  const wrap = h('div', { class: 'charform' });
  const draw = () => {
    wrap.innerHTML = '';
    add(wrap,
      h('label', {}, 'Name'),
      h('input', { value: draft.name || '', maxlength: '16', placeholder: 'Hero name', oninput: (e) => { draft.name = e.target.value; } }),
      h('label', {}, 'Class'),
      h('div', { class: 'pick-row' }, Object.entries(CLASSES).map(([id, c]) =>
        h('button', { class: 'pick' + (draft.cls === id ? ' on' : ''), onclick: () => { draft.cls = id; draw(); } },
          heroCanvas(id, draft.type || 'metal', 3), h('b', {}, c.name)))),
      draft.cls ? classInfo(draft.cls) : null,
      h('label', {}, 'Type'),
      h('div', { class: 'pick-row' }, Object.entries(TYPES).map(([id, t]) =>
        h('button', { class: 'pick type' + (draft.type === id ? ' on' : ''), style: { '--tc': t.color }, onclick: () => { draft.type = id; draw(); } },
          h('span', { class: 'ticon' }, t.icon), h('b', {}, t.name)))),
      h('div', { class: 'typechart small' },
        typeBadge('toxin'), ' beats ', typeBadge('metal'), ' beats ', typeBadge('psychic'), ' beats ', typeBadge('toxin'),
        h('div', { class: 'muted' }, '×1.5 damage when you have the advantage, ×0.67 against it. Your type also decides what hurts you.')),
    );
  };
  draw();
  return wrap;
}
