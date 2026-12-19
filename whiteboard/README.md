# Whiteboard

A live brainstorming board. Open `index.html` in a browser straight from disk (no server
needed). About once a second it reloads `board/manifest.js` and every file listed there,
and redraws only the cards that changed. Pan, zoom and card moves are saved in the browser.

## Format

`board/manifest.js`:

```js
manifest(['cards/welcome.js', 'cards/combat.js']);
```

Each listed file calls `card({...})` and/or `section({...})` any number of times:

```js
card({
  id: 'combat-ui',          // required, unique; keeps the card's place across reloads
  title: 'Combat screen',
  x: 0, y: 0,               // world position (optional: if left out, cards go in a row)
  w: 400, h: 300,           // h optional: if left out the card grows to fit its content
  color: '#e06c75',         // colour of the title-bar dot
  meta: 'v2',               // small text at the right of the title bar
  caption: 'Notes under the card',
  bare: true,               // no padding in the body (for full-bleed mockups)
  css: `...`, html: `...`, js: `...`,   // rendered in a sandboxed iframe
});

section({ id: 'ui', title: 'UI ideas', x: -20, y: -20, w: 900, h: 500, color: '#888', fill: 'rgba(255,255,255,.02)' });
```

Files are plain JS loaded with `<script>`, so a syntax error shows up in the red panel at the bottom.
Moves and resizes you make by hand override x/y/w/h from the files until you press **Reset layout**.
