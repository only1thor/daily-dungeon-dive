section({ id: 'start', title: 'Start here', x: -20, y: -20, w: 420, h: 300, color: '#6cb6ff' });

card({
  id: 'welcome',
  title: 'Whiteboard is live',
  x: 0, y: 0, w: 380,
  color: '#6cb6ff',
  html: `
    <h2>👋 Ready to brainstorm</h2>
    <p>Mockups for the game will show up here as we talk. Cards that change flash yellow.</p>
    <ul>
      <li>Drag a card by its title bar, resize it from the corner</li>
      <li>Double-click empty space to add a sticky note</li>
      <li><b>Copy notes</b> puts your notes on the clipboard, ready to paste into chat</li>
    </ul>`,
});
