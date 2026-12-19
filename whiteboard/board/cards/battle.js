section({ id: 'battle', title: 'Battle view', x: 440, y: -20, w: 440, h: 860, color: '#e5c07b' });

card({
  id: 'battle-view',
  title: 'Mockup: Battle (portrait, multiplayer)',
  meta: 'v1',
  x: 460, y: 0, w: 400, h: 800,
  color: '#e5c07b',
  caption: 'You play Rynn the Archer (gold outline). Tap anyone to see stats. Only your own hero gets the action menu.',
  bare: true,
  css: `
    * { box-sizing: border-box; }
    html, body { height: 100%; overflow: hidden; }
    .b { height: 100%; display: flex; flex-direction: column; background: #0d0b18; color: #fff;
      font-family: 'Courier New', monospace; user-select: none; }
    canvas { image-rendering: pixelated; display: block; }

    /* --- enemy half --- */
    .sky { flex: 0 0 40%; position: relative; overflow: hidden;
      background: linear-gradient(#17122f 0 16%, #1e1840 16% 32%, #261f4f 32% 48%, #30275c 48% 62%,
        #3b4a2c 62% 66%, #324024 66% 80%, #29351f 80%); }
    .stars { position: absolute; width: 2px; height: 2px; background: #fff8; top: 12%; left: 10%;
      box-shadow: 40px 18px #fff6, 110px 6px #fff8, 190px 30px #fff5, 260px 10px #fff8, 320px 40px #fff6,
        70px 55px #fff4, 230px 62px #fff5, 300px 80px #fff4; }
    .plate { position: absolute; top: 8px; left: 8px; right: 8px; padding: 5px 8px; font-size: 12px;
      background: #0008; border: 1px solid #fff5; border-radius: 4px; display: flex; align-items: center; gap: 8px; }
    .plate b { flex: 1; }
    .bar { height: 6px; background: #000; border: 1px solid #fff5; width: 110px; }
    .bar i { display: block; height: 100%; background: #e04848; transition: width .4s; }
    .bar.mp i { background: #4a8ef0; }
    .foe { position: absolute; left: 50%; bottom: 9%; transform: translateX(-50%); cursor: pointer; }
    .foe canvas { animation: bob 1.4s steps(2) infinite; }
    .foe.dead canvas { opacity: 0; transition: opacity .8s; }
    .shadow { position: absolute; left: 50%; bottom: 6%; width: 150px; height: 16px; margin-left: -75px;
      background: #0007; border-radius: 50%; }
    @keyframes bob { 50% { translate: 0 -3px; } }

    /* --- turn order strip --- */
    .turns { display: flex; gap: 4px; align-items: center; padding: 4px 8px; background: #000;
      border-top: 2px solid #fff3; border-bottom: 2px solid #fff3; font-size: 11px; }
    .turns span.l { color: #889; margin-right: 2px; }
    .chip { padding: 2px 6px; border-radius: 3px; background: #222; color: #aab; }
    .chip.foec { color: #e88; }
    .chip.now { background: #ffd84a; color: #000; font-weight: bold; }
    .chip.youc { outline: 1px solid #ffd84a; }

    /* --- party half --- */
    .field { flex: 1; position: relative;
      background: linear-gradient(#29351f 0 12%, #222c1a 12% 45%, #1b2315 45%); }
    .hero { position: absolute; transform: translateX(-50%); text-align: center; cursor: pointer; }
    .hero canvas { margin: 0 auto; animation: bob 1.1s steps(2) infinite; }
    .hero.other canvas { filter: brightness(.82); }
    .hero.you canvas { filter: drop-shadow(2px 0 0 #ffd84a) drop-shadow(-2px 0 0 #ffd84a)
      drop-shadow(0 2px 0 #ffd84a) drop-shadow(0 -2px 0 #ffd84a) drop-shadow(0 0 8px #ffd84a88); }
    .hero .tag { font-size: 10px; margin-top: 4px; text-shadow: 1px 1px 0 #000; white-space: nowrap; }
    .hero .tag .bar { width: 54px; height: 4px; margin: 2px auto 0; }
    .hero.you .tag { font-size: 12px; color: #ffd84a; }
    .hero.you .tag .bar { width: 70px; height: 5px; }
    .plat { position: absolute; left: 50%; bottom: 18px; width: 120px; height: 20px; margin-left: -60px;
      border-radius: 50%; background: radial-gradient(#ffd84a55, transparent 70%); }
    .ptr { position: absolute; left: 50%; top: -18px; transform: translateX(-50%); font-size: 14px;
      color: #fff; display: none; animation: bob .5s steps(2) infinite; text-shadow: 1px 1px 0 #000; }
    .sel > .ptr { display: block; }
    .you > .ptr { color: #ffd84a; }

    /* --- command window --- */
    .panel { flex: 0 0 214px; margin: 6px; padding: 8px 10px; border: 2px solid #fff; border-radius: 6px;
      background: linear-gradient(#3646b8, #111a62); box-shadow: inset 0 0 0 2px #0a0f40;
      display: flex; flex-direction: column; font-size: 12px; }
    .cols { flex: 1; display: flex; gap: 10px; min-height: 0; }
    .stats { flex: 1; }
    .stats h3 { margin: 0; font-size: 14px; }
    .stats .who { font-size: 11px; color: #bcd; margin: 1px 0 6px; }
    .stats .who.me { color: #ffd84a; }
    .r { display: flex; justify-content: space-between; padding: 1px 0; }
    .r em { font-style: normal; color: #9bd; }
    .acts { flex: 0 0 140px; border-left: 2px solid #fff4; padding-left: 10px; }
    .acts .h { color: #ffd84a; margin-bottom: 4px; }
    .act { position: relative; padding: 3px 0 3px 14px; cursor: pointer; }
    .act:hover::before { content: '▶'; position: absolute; left: 0; }
    .act .mp { float: right; color: #9cf; }
    .act.off { color: #8890b0; cursor: default; }
    .act.off:hover::before { content: ''; }
    .lock { color: #bcd; font-size: 11px; line-height: 1.5; }
    .lock b { color: #fff; }
    .msg { border-top: 1px solid #fff4; margin-top: 6px; padding-top: 5px; min-height: 2.6em; color: #e8ecff; }

    .dmg { position: absolute; left: 50%; top: 10px; transform: translateX(-50%); font-weight: bold;
      font-size: 20px; text-shadow: 2px 2px 0 #000; pointer-events: none; animation: up 1s forwards; }
    @keyframes up { to { top: -30px; opacity: 0; } }
    .hit { animation: hit .15s steps(2) 3; }
    @keyframes hit { 50% { filter: brightness(3) saturate(0); } }`,
  html: `
    <div class="b">
      <div class="sky">
        <div class="stars"></div>
        <div class="plate"><b id="foename"></b><div class="bar"><i id="foehp"></i></div></div>
        <div class="shadow"></div>
        <div class="foe" id="foe"><span class="ptr">▼</span></div>
      </div>
      <div class="turns" id="turns"></div>
      <div class="field" id="field"><div class="plat"></div></div>
      <div class="panel" id="panel"></div>
    </div>`,
  js: `
    const PAL = { k:'#1a1420', p:'#7b4bb8', P:'#4e2c80', y:'#f2c14e', j:'#5ee0ff', s:'#f1c39a',
      g:'#3fa34d', G:'#22663a', b:'#7a4a26', u:'#a8703a', l:'#e6e6e6', r:'#d8453b',
      m:'#c9ced6', M:'#7d8794', c:'#b8323a', C:'#741d25',
      o:'#6d8f3a', O:'#435a22', h:'#e8dcb8', e:'#ffdd33', w:'#f4f4e8' };

    // party is drawn from behind (we look over their shoulders at the enemy)
    const SPR = {
      wizard: [
        '......k.........', '.....kpk........', '.....kppk.......', '....kpppk.......',
        '....kppPPk...kjk', '...kpppPPk...kjk', '...kppppPPk...k.', '..kyyyyyyyyk..b.',
        '.kppppppppPPk.b.', '..kkpppppPkk..b.', '...kpppppPPk.sb.', '..kpppppppPPksb.',
        '..kpppppppPPk.b.', '..kppyppppPPk.b.', '..kppyppppPPk.b.', '..kpppppppPPk.b.',
        '.kpppppppppPPkb.', '.kpppppppppPPkb.', '.kkkkkkkkkkkkkb.', '..............b.' ],
      archer: [
        '...r.r..........', '...rbr...kkk....', '....b.b.kgggk...', '....b.bkggggGk..',
        '....bkbkggggGk..', '....kbkgggggGGk.', '.....kbkgggGGk.u', '....kkkbbkkkkk.u',
        '...kGgggbbgggGku', '..kGgggggbbggGku', '..kGggggggbbgGkl', '..kGgsgggggbbGsl',
        '..kGgggggggggGku', '..kGggbbbbbbgGku', '..kGgggggggggGku', '...kGgggggggGk.u',
        '...kGGgggggGGk.u', '....kkGk.kGkk...', '.....kbk.kbk....', '.....kkk.kkk....' ],
      warrior: [
        '.......rr.........', '......rrr.........', '.....kkrkk......k.', '....kmmmMMk....kmk',
        '...kmmmmmMMk...kmk', '...kmmmmmMMk...kmk', '...kmmmmmMMk...kmk', '....kkkkkkk....kmk',
        '.kkkkcccccCkkk.kmk', 'kmmmkcccccCkmmkkyk', 'kmmMkcccccCkmMkyyy', '.kkkcccccccCkkksk.',
        '...kcccccccCCk.kbk', '...kcccccccCCk..k.', '...kcyyyyyyCCk....', '...kcccccccCCk....',
        '..kccccccccCCCk...', '..kccccccccCCCk...', '...kMMk...kMMk....', '...kkkk...kkkk....' ],
      // left half only; mirrored into a symmetric front-facing monster
      ogre: [
        '..hk........', '..hhk.......', '...hhk......', '...khhk.kkkk', '....kkkooooo',
        '...koooooooo', '..kooooooooo', '..kooOkkoooo', '..koOkeekooo', '..koOkekkooo',
        '..kooOooooOo', '..koooookkkk', '..koookwkwkw', '..kooookkkkk', '...kooooOooo',
        '.kkkkooooOoo', 'kooookOOOooo', 'koooookOOooo', 'kooOookkOOoo', 'kooOok.kOOoo',
        '.kOOk..kOOOo', '.kkkk..kOOOk', '......kOOk.k', '......kkkk..' ],
    };

    function sprite(rows, scale, mirror) {
      if (mirror) rows = rows.map(r => r + r.split('').reverse().join(''));
      const w = Math.max(...rows.map(r => r.length)), h = rows.length;
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const x = cv.getContext('2d');
      rows.forEach((r, j) => r.split('').forEach((ch, i) => { if (PAL[ch]) { x.fillStyle = PAL[ch]; x.fillRect(i, j, 1, 1); } }));
      cv.style.width = w * scale + 'px'; cv.style.height = h * scale + 'px';
      return cv;
    }

    const foe = { name: 'Mossback Ogre', lvl: 12, hp: 640, max: 800, atk: 34, def: 18, spd: 7,
      weak: 'Fire, Pierce', resist: 'Blunt', desc: 'Swamp brute. Hits hard, moves slow.' };
    const party = {
      wizard:  { name: 'Mira',  cls: 'Wizard',  owner: 'Player 2 · mira_k',    hp: 58,  max: 70,  mp: 41, mmp: 60, atk: 9,  mag: 31, def: 8,  spd: 12, x: 20, y: 30, scale: 4 },
      archer:  { name: 'Rynn',  cls: 'Archer',  owner: 'You',                  hp: 84,  max: 96,  mp: 22, mmp: 30, atk: 24, mag: 8,  def: 12, spd: 22, x: 50, y: 8,  scale: 5.5, you: true },
      warrior: { name: 'Brakk', cls: 'Warrior', owner: 'Player 3 · oakheart',  hp: 131, max: 150, mp: 6,  mmp: 12, atk: 29, mag: 2,  def: 26, spd: 9,  x: 80, y: 30, scale: 4 },
    };
    const ACTIONS = [
      { n: 'Attack',     mp: 0,  dmg: [28, 38], d: 'Basic bow shot.' },
      { n: 'Aimed Shot', mp: 8,  dmg: [62, 78], d: 'Pierce. Never misses. Ogre is weak to it!' },
      { n: 'Volley',     mp: 14, dmg: [45, 95], d: 'Rain of arrows. Damage varies a lot.' },
      { n: 'Item',       mp: 0,  heal: 40,      d: 'Potion ×3: restore 40 HP.' },
      { n: 'Defend',     mp: 0,  d: 'Halve damage until your next turn.' },
    ];
    const ORDER = ['archer', 'wizard', 'ogre', 'warrior'];
    let sel = 'archer', turn = 0, msg = 'Your turn! Choose an action.';

    const $ = id => document.getElementById(id);
    const foeEl = $('foe');
    foeEl.appendChild(sprite(SPR.ogre, 6, true));
    foeEl.onclick = () => select('ogre');
    $('foename').textContent = foe.name + '  Lv' + foe.lvl;

    for (const id in party) {
      const c = party[id];
      const el = document.createElement('div');
      el.className = 'hero ' + (c.you ? 'you' : 'other');
      el.id = 'h-' + id;
      el.style.left = c.x + '%'; el.style.bottom = c.y + '%';
      el.innerHTML = '<span class="ptr">' + (c.you ? 'YOU ▼' : '▼') + '</span>';
      el.appendChild(sprite(SPR[id], c.scale));
      el.insertAdjacentHTML('beforeend', '<div class="tag">' + c.name + '<div class="bar"><i></i></div></div>');
      el.onclick = () => select(id);
      $('field').appendChild(el);
    }

    function select(id) { sel = id; render(); }
    const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    const pct = (a, b) => Math.max(0, a / b * 100) + '%';

    function pop(el, text, color) {
      const d = document.createElement('div'); d.className = 'dmg'; d.textContent = text; d.style.color = color;
      el.appendChild(d); setTimeout(() => d.remove(), 1000);
      const target = el.querySelector('canvas');
      target.classList.remove('hit'); void target.offsetWidth; target.classList.add('hit');
    }
    function hitFoe(n) { foe.hp = Math.max(0, foe.hp - n); pop(foeEl, n, '#fff'); }
    function hitHero(id, n) { party[id].hp = Math.max(1, party[id].hp - n); pop($('h-' + id), n, '#ff6b6b'); }

    function render() {
      document.querySelectorAll('.sel').forEach(e => e.classList.remove('sel'));
      (sel === 'ogre' ? foeEl : $('h-' + sel)).classList.add('sel');
      $('foehp').style.width = pct(foe.hp, foe.max);
      foeEl.classList.toggle('dead', foe.hp <= 0);
      for (const id in party) $('h-' + id).querySelector('.tag i').style.width = pct(party[id].hp, party[id].max);

      $('turns').innerHTML = '<span class="l">TURN</span>' + ORDER.map((id, i) =>
        '<span class="chip' + (i === turn ? ' now' : '') + (id === 'ogre' ? ' foec' : '') + (id === 'archer' ? ' youc' : '') + '">' +
        (id === 'ogre' ? 'Ogre' : party[id].name) + '</span>').join('');

      let left, right = '';
      if (sel === 'ogre') {
        left = '<h3>' + foe.name + '</h3><div class="who">Enemy · Lv ' + foe.lvl + '</div>' +
          row('HP', foe.hp + '/' + foe.max) + row('ATK', foe.atk) + row('DEF', foe.def) + row('SPD', foe.spd) +
          row('Weak', foe.weak) + row('Resists', foe.resist);
        right = '<div class="lock">' + foe.desc + '</div>';
      } else {
        const c = party[sel];
        left = '<h3>' + c.name + ' · ' + c.cls + '</h3><div class="who' + (c.you ? ' me' : '') + '">' +
          (c.you ? '★ Your hero' : c.owner) + '</div>' +
          row('HP', c.hp + '/' + c.max) + row('MP', c.mp + '/' + c.mmp) + row('ATK', c.atk) +
          row('MAG', c.mag) + row('DEF', c.def) + row('SPD', c.spd);
        if (c.you) {
          const myTurn = ORDER[turn] === 'archer';
          right = '<div class="h">' + (myTurn ? 'ACTIONS' : 'WAITING…') + '</div>' + ACTIONS.map((a, i) =>
            '<div class="act' + (!myTurn || a.mp > c.mp ? ' off' : '') + '" data-i="' + i + '">' + a.n +
            (a.mp ? '<span class="mp">' + a.mp + '</span>' : '') + '</div>').join('');
        } else {
          right = '<div class="lock">🔒 Controlled by<br><b>' + c.owner.split(' · ')[1] + '</b> (' + c.owner.split(' · ')[0] +
            ')<br><br>You can view this hero, but only its player can give orders.</div>';
        }
      }
      $('panel').innerHTML = '<div class="cols"><div class="stats">' + left + '</div><div class="acts">' + right +
        '</div></div><div class="msg" id="msg">' + msg + '</div>';
      document.querySelectorAll('.act').forEach(el => {
        const a = ACTIONS[el.dataset.i];
        el.onmouseenter = () => { $('msg').textContent = a.d; };
        el.onmouseleave = () => { $('msg').textContent = msg; };
        el.onclick = () => { if (!el.classList.contains('off')) act(a); };
      });
    }
    const row = (k, v) => '<div class="r"><em>' + k + '</em><span>' + v + '</span></div>';

    function act(a) {
      const me = party.archer;
      me.mp -= a.mp;
      if (a.dmg) { const n = rand(a.dmg[0], a.dmg[1]); hitFoe(n); msg = 'Rynn uses ' + a.n + '! ' + n + ' damage.'; }
      else if (a.heal) { me.hp = Math.min(me.max, me.hp + a.heal); pop($('h-archer'), '+' + a.heal, '#7dff8a'); msg = 'Rynn drinks a Potion.'; }
      else msg = 'Rynn takes a defensive stance.';
      advance();
    }

    // other players' and the enemy's turns, simulated for the mockup
    const SCRIPT = {
      wizard:  () => { const n = rand(80, 96); hitFoe(n); return 'Mira (mira_k) casts Fire! Weak spot! ' + n + ' damage.'; },
      ogre:    () => { const t = ['archer', 'wizard', 'warrior'][rand(0, 2)], n = rand(18, 34); hitHero(t, n);
                       return 'Mossback Ogre smashes ' + party[t].name + ' for ' + n + '!'; },
      warrior: () => { const n = rand(30, 42); hitFoe(n); return 'Brakk (oakheart) cleaves! ' + n + ' damage.'; },
    };
    function advance() {
      render();
      setTimeout(() => {
        if (foe.hp <= 0) {
          msg = 'Victory! The ogre falls. (Mockup resets in a moment.)'; turn = 0; render();
          setTimeout(() => { foe.hp = foe.max; msg = 'A new Mossback Ogre appears! Your turn.'; render(); }, 2500);
          return;
        }
        turn = (turn + 1) % ORDER.length;
        const who = ORDER[turn];
        if (who === 'archer') { msg = 'Your turn! Choose an action.'; render(); return; }
        msg = (who === 'ogre' ? 'Enemy turn…' : 'Waiting for ' + party[who].name + '…');
        render();
        setTimeout(() => { msg = SCRIPT[who](); advance(); }, 900);
      }, 1100);
    }

    render();`,
});
