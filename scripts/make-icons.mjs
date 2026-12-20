// Draws the PWA icons from the Rustjaw sprite: node scripts/make-icons.mjs
// Writes public/icons/*.png (committed; rerun only when the art changes).
import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { enemyPixels } from '../src/sprites.js';

const BG = [0x0d, 0x0b, 0x18];
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

// `fill`: share of the icon the sprite may cover (maskable icons keep to the safe zone).
function icon(size, fill, file) {
  const { rows, pal } = enemyPixels('hound', 'metal');
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const scale = Math.max(1, Math.floor((size * fill) / Math.max(w, h)));
  const ox = Math.floor((size - w * scale) / 2), oy = Math.floor((size - h * scale) / 2);
  const png = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const sx = Math.floor((x - ox) / scale), sy = Math.floor((y - oy) / scale);
    const key = x >= ox && y >= oy && rows[sy] ? rows[sy][sx] : undefined;
    const [r, g, b] = key && pal[key] ? hex(pal[key]) : BG;
    png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = 255;
  }
  writeFileSync(new URL('../public/icons/' + file, import.meta.url), PNG.sync.write(png));
}

icon(192, 0.8, 'icon-192.png');
icon(512, 0.8, 'icon-512.png');
icon(512, 0.55, 'maskable-512.png');
icon(180, 0.75, 'apple-touch-icon.png');
console.log('icons written to public/icons/');
