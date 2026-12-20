// Pixel-art sprites drawn from character grids. Heroes are seen from behind and
// tinted by their type; enemies are stored as left halves and mirrored.
import { TYPES } from './game.js';

const BASE = {
  k: '#1a1420', y: '#f2c14e', j: '#5ee0ff', s: '#f1c39a', b: '#7a4a26', u: '#a8703a',
  l: '#e6e6e6', r: '#d8453b', m: '#c9ced6', M: '#7d8794', w: '#f4f4e8',
};

// Which palette keys carry the hero's type colour (main, shade).
const HERO_KEYS = { wizard: ['p', 'P'], ranger: ['g', 'G'], warrior: ['c', 'C'] };

const HERO = {
  wizard: [
    '......k.........', '.....kpk........', '.....kppk.......', '....kpppk.......',
    '....kppPPk...kjk', '...kpppPPk...kjk', '...kppppPPk...k.', '..kyyyyyyyyk..b.',
    '.kppppppppPPk.b.', '..kkpppppPkk..b.', '...kpppppPPk.sb.', '..kpppppppPPksb.',
    '..kpppppppPPk.b.', '..kppyppppPPk.b.', '..kppyppppPPk.b.', '..kpppppppPPk.b.',
    '.kpppppppppPPkb.', '.kpppppppppPPkb.', '.kkkkkkkkkkkkkb.', '..............b.',
  ],
  ranger: [
    '...r.r..........', '...rbr...kkk....', '....b.b.kgggk...', '....b.bkggggGk..',
    '....bkbkggggGk..', '....kbkgggggGGk.', '.....kbkgggGGk.u', '....kkkbbkkkkk.u',
    '...kGgggbbgggGku', '..kGgggggbbggGku', '..kGggggggbbgGkl', '..kGgsgggggbbGsl',
    '..kGgggggggggGku', '..kGggbbbbbbgGku', '..kGgggggggggGku', '...kGgggggggGk.u',
    '...kGGgggggGGk.u', '....kkGk.kGkk...', '.....kbk.kbk....', '.....kkk.kkk....',
  ],
  warrior: [
    '.......rr.........', '......rrr.........', '.....kkrkk......k.', '....kmmmMMk....kmk',
    '...kmmmmmMMk...kmk', '...kmmmmmMMk...kmk', '...kmmmmmMMk...kmk', '....kkkkkkk....kmk',
    '.kkkkcccccCkkk.kmk', 'kmmmkcccccCkmmkkyk', 'kmmMkcccccCkmMkyyy', '.kkkcccccccCkkksk.',
    '...kcccccccCCk.kbk', '...kcccccccCCk..k.', '...kcyyyyyyCCk....', '...kcccccccCCk....',
    '..kccccccccCCCk...', '..kccccccccCCCk...', '...kMMk...kMMk....', '...kkkk...kkkk....',
  ],
};

// Left halves; o/O = body colours, h = accent, e = eyes (all set by enemy type).
const ENEMY = {
  brute: [
    '..hk........', '..hhk.......', '...hhk......', '...khhk.kkkk', '....kkkooooo',
    '...koooooooo', '..kooooooooo', '..kooOkkoooo', '..koOkeekooo', '..koOkekkooo',
    '..kooOooooOo', '..koooookkkk', '..koookwkwkw', '..kooookkkkk', '...kooooOooo',
    '.kkkkooooOoo', 'kooookOOOooo', 'koooookOOooo', 'kooOookkOOoo', 'kooOok.kOOoo',
    '.kOOk..kOOOo', '.kkkk..kOOOk', '......kOOk.k', '......kkkk..',
  ],
  hound: [
    '..kk........', '..kOk.......', '..kOOk..kkkk', '..kOOOkkoooo', '...kOooooooo',
    '...kooeekooo', '...kooekkooo', '....kooooooo', '....koooooOO', '.....kooohhk',
    '.....koohwkw', '......kookkk', '...kkkkoooOO', '..kOooooooOO', '.kOoooooooOo',
    '.kOooooooooo', '.kOook.koooo', '.kOook.kOOko', '.khhk..khhkk', '.kkkk..kkkk.',
  ],
  eye: [
    '........kkkk', '......kkoooo', '....kkoooooo', '...koooooooo', '..kooookkkkk',
    '..koookhhhhh', '.koookhhheee', '.kooookhheek', '.kooookhheek', '.koookhhheee',
    '..koookhhhhh', '..kooookkkkk', '...koooooooo', '....kkoooooo', '...k.kkkOoOo',
    '..kO.kO.kO.k', '.kO..kO..kO.', '.k...k...k..',
  ],
  golem: [
    '....kkkkkkkk', '...kOOoooooo', '...kOoookkkk', '...kOookeeee', '...kOoookkkk',
    '...kOOoooooo', '....kkkkkkkk', '.kkkkOOooooo', 'kOOOkOoooooo', 'kOooOkOOoooo',
    'kOookkOoooho', 'kOook.kOoooh', 'kOook.kOoooo', 'kOook.kOoooo', 'kkkkk.kOOooo',
    'khhhk.kOOOkk', 'kkkkk.kOOk..', '.....kOOOk..', '.....kOOOk..', '.....kkkkk..',
  ],
  witch: [
    '...........k', '..........kO', '.........kOO', '........kOOO', '.......kOOOO',
    '..kkkkkkkkkk', '......khhhhh', '......khkeeh', '......khhhhh', '......kkhkkk',
    '.....koohhhh', '....koooookk', '...kooooooOO', '..khoooooooO', '..khooooooOO',
    '...kooooooOO', '...koooooOOO', '..kooooooOOO', '..kooooooOOO', '..kkkkkkkkkk',
  ],
  wisp: [
    '...kkk', '..khhh', '.khhoo', '.khoek', '.khooo', '..kooo', '...koO', '..kOk.', '...k..',
  ],
  oracle: [
    '.......kkkkk', '.....kkOOOOO', '....kOOOoooo', '...kOOookkkk', '...kOOokeeee',
    '...kOOookkkk', '...kOOoooooo', '..kOOOooohhh', '..kOOooohhkh', '.kOOOoooohhh',
    '.kOOooooooOO', 'kOOOoooooooO', 'kOOooooooooO', 'kOOooooooooO', 'kOOOoooooooO',
    '.kOOOoooooOO', '..kkkkkkkkkk',
  ],
};

const ENEMY_PAL = {
  metal:   { o: '#8d96a3', O: '#4f5764', h: '#d9b26a', e: '#ff5533' },
  psychic: { o: '#9a5cc8', O: '#5a2f80', h: '#f0c8ff', e: '#7dffea' },
  toxin:   { o: '#6d8f3a', O: '#435a22', h: '#e8dcb8', e: '#ffdd33' },
};

function draw(rows, pal, scale) {
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const x = cv.getContext('2d');
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) {
      const c = pal[r[i]];
      if (c) { x.fillStyle = c; x.fillRect(i, j, 1, 1); }
    }
  });
  cv.className = 'px';
  // --k lets a screen shrink or grow all sprites to fit (the battle screen sets it).
  cv.style.width = 'calc(' + w * scale + 'px * var(--k, 1))';
  cv.style.height = 'calc(' + h * scale + 'px * var(--k, 1))';
  return cv;
}

export function heroCanvas(cls, type, scale) {
  const [a, b] = HERO_KEYS[cls];
  const t = TYPES[type] || TYPES.metal;
  return draw(HERO[cls], { ...BASE, [a]: t.color, [b]: t.dark }, scale);
}

// Rows and palette of an enemy sprite (also used to draw the app icons).
export function enemyPixels(sprite, type) {
  return { rows: ENEMY[sprite].map((r) => r + r.split('').reverse().join('')), pal: { ...BASE, ...ENEMY_PAL[type] } };
}

export function enemyCanvas(e, scale) {
  const { rows, pal } = enemyPixels(e.sprite, e.type);
  return draw(rows, pal, scale || e.scale);
}
