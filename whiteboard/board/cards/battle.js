section({ id: 'battle', title: 'Battle: solo practice (real game code)', x: 440, y: -20, w: 440, h: 860, color: '#e5c07b' });

// Embeds web/public/demo.html: the actual battle screen and rules, offline,
// with bot teammates. Rebuild with `cd web && npm run build` (or keep
// `npm run dev` running) to see game changes here.
card({
  id: 'battle-view',
  title: 'Solo practice',
  meta: 'live demo',
  x: 460, y: 0, w: 400, h: 800,
  color: '#e5c07b',
  caption: 'The real game, offline: pick a hero, bots play your teammates. Tap a teammate to "Play as" them. Needs `npm run build` in web/.',
  bare: true,
  css: `html, body { height: 100%; margin: 0; overflow: hidden; background: #0d0b18; }
    iframe { border: 0; width: 100%; height: 100%; display: block; }
    .missing { color: #eef; font: 13px monospace; padding: 16px; }`,
  html: `<iframe src="../web/public/demo.html"></iframe>`,
});
