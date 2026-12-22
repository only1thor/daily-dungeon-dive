import { TYPES } from '../game.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv;
      }
    } else if (k === 'html') el.innerHTML = v;
    else if (typeof v === 'boolean' || (k === 'value' && el.tagName !== 'BUTTON')) el[k] = v;
    else el.setAttribute(k, v);
  }
  return add(el, ...kids);
}

// Like el.append, but flattens arrays and skips null/false.
export function add(el, ...kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

export function topbar(app, title, back, extra) {
  const dot = h('span', { class: 'relay-dot', title: 'Relay connections' });
  updateDot(dot, app.relayStatus);
  return h('div', { class: 'topbar' },
    back ? h('button', { class: 'back', onclick: () => app.go(typeof back === 'string' ? back : '/home') }, '‹') : h('span', { class: 'back-spacer' }),
    h('div', { class: 'title' }, title),
    ...(extra || []),
    dot);
}

export function updateDot(dot, st) {
  if (!st) return;
  dot.className = 'relay-dot ' + (st.open === 0 ? 'off' : st.open < st.total ? 'part' : 'on');
  dot.textContent = st.open + '/' + st.total;
}

export const typeBadge = (type) =>
  h('span', { class: 'tbadge', style: { '--tc': TYPES[type].color } }, TYPES[type].icon + ' ' + TYPES[type].name);

export const hpbar = (hp, max, cls) =>
  h('div', { class: 'bar ' + (cls || '') }, h('i', { style: { width: Math.max(0, (hp / max) * 100) + '%' } }));

export const btn = (label, onclick, cls) => h('button', { class: 'btn ' + (cls || ''), onclick }, label);

export function copyText(text, el) {
  const done = () => { if (el) { const o = el.textContent; el.textContent = 'Copied!'; setTimeout(() => (el.textContent = o), 1200); } };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => prompt('Copy this:', text));
  else prompt('Copy this:', text);
}
