// Game rules and the deterministic simulation.
//
// The whole game state is derived from the list of (decrypted) events, so every
// client that has the same events computes exactly the same state. Clients are
// trusted; the only thing that matters is that the rules and RNG are identical.
//
// Event payloads (field `t`):
//   join   { name }                          asks to join the game
//   lock   { members: [pk, pk, pk] }         host fixes the party (sent automatically once 3 are in)
//   char   { char: { name, cls, type } }     picks a hero while in the lobby
//   act    { fight, round, ability, target } a player's action for one round
//   retry  { fight }                         restart the current boss after a wipe

import { hash32, mulberry32 } from './util.js';
import { PARTY_SIZE } from './config.js';

export const TYPES = {
  metal:   { name: 'Metal',   icon: '⚙', color: '#b8c2cf', dark: '#6b7685' },
  psychic: { name: 'Psychic', icon: '✦', color: '#c06ae0', dark: '#6e2f94' },
  toxin:   { name: 'Toxin',   icon: '☣', color: '#6fd03f', dark: '#2f7a1f' },
};

// key beats value: Toxin corrodes Metal, Metal shields the mind, Psychic overpowers Toxin.
export const BEATS = { toxin: 'metal', metal: 'psychic', psychic: 'toxin' };

export function typeMult(attacker, defender) {
  if (BEATS[attacker] === defender) return 1.5;
  if (BEATS[defender] === attacker) return 0.67;
  return 1;
}

// Every class has Active abilities and one Passive ability (docs/ability-tags.md).
// Tags:
//   force:   physical | energy
//   range:   melee | ranged
//   effects: one or two of damage | healing | status (active abilities only)
//   target:  self | ally-single | ally-all | foe-single | foe-all
// Passives never have ally-single; their foe-single always means the Boss.
export const CLASSES = {
  wizard: {
    name: 'Wizard', hp: 75, atk: 18, def: 7, spd: 10, skl: 15,
    desc: 'Fragile caster: hits every foe at once and lays lingering curses.',
    passive: { id: 'attune', name: 'Attunement', force: 'energy', range: 'melee', target: 'self',
      desc: 'Curses you lay last 1 round longer.' },
    abilities: [
      { id: 'bolt',  name: 'Arcane Bolt', force: 'energy', range: 'ranged', effects: ['damage'], target: 'foe-single', cd: 0, power: 1.1, desc: 'Reliable magic damage.' },
      { id: 'nova',  name: 'Nova',        force: 'energy', range: 'ranged', effects: ['damage'], target: 'foe-all',    cd: 2, power: 0.7, desc: 'Blast every foe.' },
      { id: 'curse', name: 'Curse',       force: 'energy', range: 'ranged', effects: ['damage', 'status'], target: 'foe-single', cd: 3, dot: { power: 0.5, turns: 3 }, desc: 'Damage at the end of each round for 3 rounds; Attunement adds 1.' },
      { id: 'ward',  name: 'Ward',        force: 'energy', range: 'ranged', effects: ['status'], target: 'ally-single', cd: 2, shield: 0.3, priority: true, desc: 'Shield an ally for 30% of their max HP, boosted by Skl. Acts first.' },
    ],
  },
  ranger: {
    name: 'Ranger', hp: 90, atk: 16, def: 9, spd: 14, skl: 10,
    desc: 'Fast archer: quick shots, armour-piercing arrows, short cooldowns.',
    passive: { id: 'keen', name: 'Keen Eye', force: 'physical', range: 'ranged', target: 'foe-single',
      desc: 'Your attacks ignore 20% of the Boss\u2019s armour.' },
    abilities: [
      { id: 'shot',   name: 'Shot',            force: 'physical', range: 'ranged', effects: ['damage'], target: 'foe-single', cd: 0, power: 1.0, desc: 'A solid arrow.' },
      { id: 'quick',  name: 'Quick Shot',      force: 'physical', range: 'ranged', effects: ['damage'], target: 'foe-single', cd: 0, power: 0.75, priority: true, desc: 'Weaker, but always acts first.' },
      { id: 'pierce', name: 'Piercing Arrow',  force: 'physical', range: 'ranged', effects: ['damage'], target: 'foe-single', cd: 1, power: 1.25, pierce: 0.8, desc: 'Ignores 80% of armour.' },
      { id: 'volley', name: 'Volley',          force: 'physical', range: 'ranged', effects: ['damage'], target: 'foe-all',    cd: 2, power: 0.55, desc: 'Arrows rain on every foe.' },
    ],
  },
  warrior: {
    name: 'Warrior', hp: 130, atk: 17, def: 15, spd: 7, skl: 12,
    desc: 'Slow and sturdy: protects the party and lands huge blows.',
    passive: { id: 'bulwark', name: 'Bulwark', force: 'physical', range: 'melee', target: 'ally-all',
      desc: 'All allies take 10% less damage while you stand.' },
    abilities: [
      { id: 'strike', name: 'Strike',         force: 'physical', range: 'melee',  effects: ['damage'], target: 'foe-single', cd: 0, power: 1.0, desc: 'A steady swing.' },
      { id: 'crush',  name: 'Crushing Blow',  force: 'physical', range: 'melee',  effects: ['damage'], target: 'foe-single', cd: 3, power: 2.4, desc: 'Massive damage, long cooldown.' },
      { id: 'taunt',  name: 'Taunt',          force: 'physical', range: 'ranged', effects: ['status'], target: 'self',       cd: 2, taunt: true, priority: true, desc: 'Foes must attack you this round; you take half damage, more with Skl.' },
      { id: 'wall',   name: 'Shield Wall',    force: 'physical', range: 'ranged', effects: ['status'], target: 'ally-all',   cd: 3, guard: 0.65, priority: true, desc: 'The whole party takes 35% less damage this round, boosted by Skl.' },
    ],
  },
};

// Skill (Skl) governs the potency of Status and Healing effects — never their
// duration, and never damage (Atk does that). It scales powers directly, the
// same way Atk scales damage, with Skl 10 as the ×1.0 baseline.
export const SKL_BASE = 10;
export function skillMult(skl) {
  return skl / SKL_BASE;
}

// Potency of a status or healing effect whose base power is a fraction of the
// target's max HP or of the normal effect (0.3 = 30%, 0.35 = 35%).
export function effectPotency(skl, power) {
  return power * skillMult(skl);
}

// A status that reduces incoming damage (Shield Wall's guard, Taunt's half)
// gets stronger with Skl: the reduction grows, capped at 90%.
export function damageTakenMult(skl, base, cap = 0.9) {
  return 1 - Math.min(cap, (1 - base) * skillMult(skl));
}

// A healing ability restores `power` of the target's max HP, boosted by Skl.
export function healAmount(skl, power, maxHp) {
  return Math.min(maxHp, Math.round(maxHp * effectPotency(skl, power)));
}

// Passive mechanics, kept pure so the rules are testable and easy to read.
// Keen Eye: the ranger ignores an extra 20% armour against the Boss (enemy 0).
export function attackPierce(clsId, foeIdx, base = 0) {
  return foeIdx === 0 && CLASSES[clsId].passive.id === 'keen' ? Math.min(1, base + 0.2) : base;
}

// Bulwark: while a living warrior is in the party, allies take 10% less damage
// (does not stack — one Bulwark is enough).
export function partyDamageMult(st) {
  const holds = st.members.some((m) => st.party[m].hp > 0 && CLASSES[st.chars[m].cls].passive.id === 'bulwark');
  return holds ? 0.9 : 1;
}

// Enemy moves: power (damage multiplier), all (hits whole party), dot, drain (heal share), w (weight).
export const BOSSES = [
  {
    name: 'Rustjaw', title: 'the Scrap Hound',
    enemies: [
      { name: 'Rustjaw', type: 'metal', hp: 260, atk: 14, def: 10, spd: 9, sprite: 'hound', scale: 6,
        moves: [{ name: 'Bite', power: 1.2, w: 3 }, { name: 'Iron Fang', power: 1.7, w: 1 }] },
    ],
  },
  {
    name: 'Mire Witch', title: 'of the Sunken Bog',
    enemies: [
      { name: 'Mire Witch', type: 'toxin', hp: 220, atk: 12, def: 6, spd: 11, sprite: 'witch', scale: 5,
        moves: [{ name: 'Poison Cloud', power: 0.45, all: true, dot: { power: 0.2, turns: 2 }, w: 2 }, { name: 'Hex Bolt', power: 1.3, w: 2 }] },
      { name: 'Bog Wisp', type: 'toxin', hp: 45, atk: 7, def: 4, spd: 13, sprite: 'wisp', scale: 5,
        moves: [{ name: 'Sting', power: 1.0, w: 1 }] },
      { name: 'Bog Wisp', type: 'toxin', hp: 45, atk: 7, def: 4, spd: 13, sprite: 'wisp', scale: 5,
        moves: [{ name: 'Sting', power: 1.0, w: 1 }] },
    ],
  },
  {
    name: 'The Whispering Eye', title: 'who sees all',
    enemies: [
      { name: 'Whispering Eye', type: 'psychic', hp: 360, atk: 15, def: 8, spd: 12, sprite: 'eye', scale: 6,
        moves: [{ name: 'Mind Spike', power: 1.4, w: 3 }, { name: 'Psychic Wave', power: 0.7, all: true, w: 2 }] },
    ],
  },
  {
    name: 'Iron Colossus', title: 'the Unbroken',
    enemies: [
      { name: 'Iron Colossus', type: 'metal', hp: 400, atk: 16, def: 20, spd: 5, sprite: 'golem', scale: 6,
        moves: [{ name: 'Slam', power: 1.5, w: 3 }, { name: 'Quake', power: 0.8, all: true, w: 2 }] },
    ],
  },
  {
    name: 'Abyssal Oracle', title: 'the Final Prophecy',
    enemies: [
      { name: 'Abyssal Oracle', type: 'psychic', hp: 480, atk: 16, def: 12, spd: 12, sprite: 'oracle', scale: 6,
        moves: [{ name: 'Mind Spike', power: 1.4, w: 2 }, { name: 'Doom Wave', power: 0.85, all: true, w: 2 }, { name: 'Soul Drain', power: 1.2, drain: 0.5, w: 1 }] },
      { name: 'Toxic Thrall', type: 'toxin', hp: 60, atk: 9, def: 6, spd: 10, sprite: 'brute', scale: 3,
        moves: [{ name: 'Claw', power: 1.0, w: 1 }] },
      { name: 'Toxic Thrall', type: 'toxin', hp: 60, atk: 9, def: 6, spd: 10, sprite: 'brute', scale: 3,
        moves: [{ name: 'Claw', power: 1.0, w: 1 }] },
    ],
  },
];

export function validChar(c) {
  return c && typeof c.name === 'string' && c.name.trim() && CLASSES[c.cls] && TYPES[c.type];
}

export function abilityReady(st, pk, ab) {
  return (st.party[pk].cd[ab.id] || 0) <= st.round;
}

export function cooldownLeft(st, pk, ab) {
  return Math.max(0, (st.party[pk].cd[ab.id] || 0) - st.round);
}

// The turn order for a round: priority abilities act first, then everyone by speed
// (ties broken by key, heroes and foes alike). resolveRound uses this, and the battle
// screen's turn-order window shows the same list. `chosen` defaults to the actions
// picked so far; a hero who has not picked yet is listed at their plain speed.
export function turnQueue(st, chosen = st.chosen || {}) {
  const queue = [];
  for (const m of st.members) {
    if (st.party[m].hp <= 0) continue;
    const c = st.chars[m], cls = CLASSES[c.cls];
    const pick = chosen[m];
    let ab = pick ? cls.abilities.find((a) => a.id === pick.ability) : null;
    if (pick && (!ab || !abilityReady(st, m, ab))) ab = cls.abilities[0];
    queue.push({ who: 'p', m, ab, target: pick ? pick.target : null,
      spd: cls.spd + (ab && ab.priority ? 100 : 0), key: 'p' + m });
  }
  st.enemies.forEach((e, i) => { if (e.hp > 0) queue.push({ who: 'e', i, spd: e.spd, key: 'e' + i }); });
  return queue.sort((a, b) => b.spd - a.spd || (a.key < b.key ? -1 : 1));
}

const order = (a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function simulate(session, events) {
  const sorted = [...events].sort(order);
  const st = {
    phase: 'lobby', members: [session.host], locked: false, names: {}, chars: {},
    party: {}, enemies: [], fight: 0, boss: 0, round: 1,
    waiting: [], chosen: {}, log: [], history: [], resolved: 0,
  };

  // Pass 1: membership. Until the host locks the party it is the host plus the
  // first two joiners; after the host's first lock event it is fixed.
  const joined = [];
  for (const e of sorted) {
    if (e.p.t === 'join' && !joined.includes(e.pubkey) && e.pubkey !== session.host) joined.push(e.pubkey);
  }
  const lock = sorted.find((e) => e.p.t === 'lock' && e.pubkey === session.host && Array.isArray(e.p.members) &&
    e.p.members.length === PARTY_SIZE && e.p.members[0] === session.host && new Set(e.p.members).size === PARTY_SIZE);
  if (lock) { st.members = [...lock.p.members]; st.locked = true; }
  else st.members.push(...joined.slice(0, PARTY_SIZE - 1));
  for (const e of sorted) {
    if (e.p.t === 'join' && st.members.includes(e.pubkey) && typeof e.p.name === 'string') st.names[e.pubkey] = e.p.name.slice(0, 24);
  }

  // Pass 2: characters (latest pick wins until the battle starts), actions, retries.
  const acts = new Map();
  const retries = new Set();
  for (const e of sorted) {
    const p = e.p, pk = e.pubkey;
    if (!st.members.includes(pk)) continue;
    if (p.t === 'char') {
      if (st.phase !== 'lobby' || !validChar(p.char)) continue;
      st.chars[pk] = { name: p.char.name.trim().slice(0, 16), cls: p.char.cls, type: p.char.type };
      if (st.locked && st.members.every((m) => st.chars[m])) st.phase = 'battle';
    } else if (p.t === 'act') {
      const k = p.fight + ':' + p.round + ':' + pk;
      if (!acts.has(k)) acts.set(k, p);
    } else if (p.t === 'retry') {
      retries.add(p.fight);
    }
  }
  if (st.phase === 'lobby') return st;

  for (const m of st.members) {
    const hp = CLASSES[st.chars[m].cls].hp;
    st.party[m] = { hp, max: hp, cd: {}, shield: 0, dots: [], taunt: false };
  }
  startFight(st);

  for (let guard = 0; guard < 100000; guard++) {
    if (st.phase === 'defeat') {
      if (!retries.has(st.fight)) break;
      st.fight++; st.phase = 'battle'; startFight(st);
      continue;
    }
    if (st.phase === 'victory') break;

    const living = st.members.filter((m) => st.party[m].hp > 0);
    const chosen = {}, waiting = [];
    for (const m of living) {
      const a = acts.get(st.fight + ':' + st.round + ':' + m);
      if (a) chosen[m] = a; else waiting.push(m);
    }
    st.chosen = chosen; st.waiting = waiting;
    if (waiting.length) break;

    resolveRound(st, chosen, mulberry32(hash32(session.id + ':' + st.fight + ':' + st.round)));
    st.resolved++;
    st.chosen = {};

    if (st.enemies.every((e) => e.hp <= 0)) {
      pushLog(st, { text: BOSSES[st.boss].name + ' is defeated!', kind: 'win' });
      st.boss++;
      if (st.boss >= BOSSES.length) { st.phase = 'victory'; st.boss = BOSSES.length - 1; break; }
      st.fight++;
      startFight(st);
    } else if (st.members.every((m) => st.party[m].hp <= 0)) {
      pushLog(st, { text: 'The party has fallen…', kind: 'lose' });
      st.phase = 'defeat';
    } else {
      st.round++;
    }
  }
  if (st.phase !== 'battle') { st.waiting = []; st.chosen = {}; }
  return st;
}

function startFight(st) {
  st.enemies = BOSSES[st.boss].enemies.map((e, i) => ({ ...e, idx: i, hp: e.hp, max: e.hp, dots: [] }));
  st.round = 1;
  for (const m of st.members) {
    const P = st.party[m];
    P.hp = P.max; P.cd = {}; P.shield = 0; P.dots = []; P.taunt = false;
  }
}

function pushLog(st, entry) {
  // Tagged so the battle screen can tell which round/boss a line belongs to.
  const tagged = { ...entry, fight: st.fight, round: st.round, boss: st.boss };
  st.log.push(tagged);
  st.history.push(tagged);
  if (st.history.length > 60) st.history.shift();
}

function resolveRound(st, chosen, rng) {
  st.log = [];
  const L = (entry) => pushLog(st, entry);
  let guard = 1;
  for (const m of st.members) st.party[m].taunt = false;

  const calc = (atk, power, at, dt, def, pierce = 0) => {
    const base = atk * power * typeMult(at, dt) * 50 / (50 + def * (1 - pierce));
    return Math.max(1, Math.round(base * (0.9 + rng() * 0.2)));
  };
  const effText = (at, dt) => {
    const m = typeMult(at, dt);
    return m > 1 ? ' Super effective!' : m < 1 ? ' Resisted.' : '';
  };
  const living = () => st.members.filter((m) => st.party[m].hp > 0);
  const aliveEnemies = () => st.enemies.filter((e) => e.hp > 0);

  const hurtEnemy = (e, dmg) => {
    e.hp = Math.max(0, e.hp - dmg);
    if (e.hp === 0) L({ text: e.name + ' falls!', kind: 'down', target: 'e' + e.idx });
  };
  const hurtHero = (m, dmg) => {
    const P = st.party[m];
    let absorbed = 0;
    if (P.shield > 0) { absorbed = Math.min(P.shield, dmg); P.shield -= absorbed; dmg -= absorbed; }
    P.hp = Math.max(0, P.hp - dmg);
    return { dmg, absorbed };
  };

  // Build the turn order: priority abilities first, then by speed.
  const queue = turnQueue(st, chosen);

  for (const q of queue) {
    if (!aliveEnemies().length || !living().length) break;

    if (q.who === 'p') {
      const P = st.party[q.m];
      if (P.hp <= 0) continue;
      const c = st.chars[q.m], cls = CLASSES[c.cls], ab = q.ab, nm = c.name;
      P.cd[ab.id] = st.round + ab.cd + 1;

      if (ab.target === 'foe-single' || ab.target === 'foe-all') {
        let targets;
        if (ab.target === 'foe-all') targets = aliveEnemies();
        else {
          const t = st.enemies[q.target];
          targets = [t && t.hp > 0 ? t : aliveEnemies()[0]];
        }
        for (const t of targets) {
          if (ab.dot) {
            const per = calc(cls.atk, ab.dot.power, c.type, t.type, t.def, 0.5);
            // Attunement (wizard passive): curses last 1 round longer.
            const turns = ab.dot.turns + (cls.passive.id === 'attune' ? 1 : 0);
            t.dots.push({ dmg: per, turns, src: nm });
            L({ text: nm + ' casts ' + ab.name + ' on ' + t.name + ' (' + per + '/round).' + effText(c.type, t.type), kind: 'fx', target: 'e' + t.idx, fx: '☠' });
          } else {
            // Keen Eye (ranger passive) adds pierce against the Boss only.
            const dmg = calc(cls.atk, ab.power, c.type, t.type, t.def, attackPierce(c.cls, t.idx, ab.pierce || 0));
            L({ text: nm + ' uses ' + ab.name + ' on ' + t.name + ': ' + dmg + '.' + effText(c.type, t.type), kind: 'hit', target: 'e' + t.idx, amount: dmg });
            hurtEnemy(t, dmg);
          }
        }
      } else if (ab.heal) {
        const targets = ab.target === 'ally-all' ? living()
          : ab.target === 'ally-single' && st.party[q.target] && st.party[q.target].hp > 0 ? [q.target] : [q.m];
        for (const t of targets) {
          const T = st.party[t];
          const healed = Math.min(T.max - T.hp, healAmount(cls.skl, ab.heal, T.max));
          T.hp += healed;
          L({ text: nm + ' heals ' + st.chars[t].name + ' (+' + healed + ' HP).', kind: 'heal', target: t, fx: '+' + healed });
        }
      } else if (ab.shield) {
        const t = st.party[q.target] && st.party[q.target].hp > 0 ? q.target : q.m;
        const T = st.party[t];
        const amt = Math.round(T.max * effectPotency(cls.skl, ab.shield));
        T.shield = Math.max(T.shield, amt);
        L({ text: nm + ' wards ' + st.chars[t].name + ' (+' + amt + ' shield).', kind: 'buff', target: t, fx: '+' + amt });
      } else if (ab.taunt) {
        P.taunt = true;
        L({ text: nm + ' taunts the enemy!', kind: 'buff', target: q.m, fx: '!' });
      } else if (ab.guard) {
        guard = Math.min(guard, damageTakenMult(cls.skl, ab.guard));
        L({ text: nm + ' raises a Shield Wall!', kind: 'buff', target: q.m, fx: '▣' });
      }
    } else {
      const e = st.enemies[q.i];
      if (e.hp <= 0) continue;
      const total = e.moves.reduce((s, mv) => s + mv.w, 0);
      let roll = rng() * total, mv = e.moves[0];
      for (const x of e.moves) { roll -= x.w; if (roll < 0) { mv = x; break; } }

      const alive = living();
      let targets;
      if (mv.all) targets = alive;
      else {
        const taunters = alive.filter((m) => st.party[m].taunt);
        targets = [taunters.length ? taunters[0] : alive[Math.floor(rng() * alive.length)]];
      }
      let dealt = 0;
      for (const m of targets) {
        const c = st.chars[m], cls = CLASSES[c.cls];
        let dmg = calc(e.atk, mv.power, e.type, c.type, cls.def);
        dmg = Math.max(1, Math.round(dmg * guard * (st.party[m].taunt ? damageTakenMult(cls.skl, 0.5) : 1) * partyDamageMult(st)));
        const r = hurtHero(m, dmg);
        dealt += r.dmg;
        L({ text: e.name + ' uses ' + mv.name + ' on ' + c.name + ': ' + r.dmg + (r.absorbed ? ' (' + r.absorbed + ' blocked)' : '') + '.' + effText(e.type, c.type),
          kind: 'hurt', target: m, amount: r.dmg });
        if (mv.dot && st.party[m].hp > 0) st.party[m].dots.push({ dmg: calc(e.atk, mv.dot.power, e.type, c.type, cls.def), turns: mv.dot.turns, src: e.name });
        if (st.party[m].hp <= 0) L({ text: c.name + ' is knocked out!', kind: 'down', target: m });
      }
      if (mv.drain && dealt > 0) {
        const heal = Math.round(dealt * mv.drain);
        e.hp = Math.min(e.max, e.hp + heal);
        L({ text: e.name + ' drains ' + heal + ' HP.', kind: 'heal', target: 'e' + e.idx, fx: '+' + heal });
      }
    }
  }

  // The round ends the moment the last foe falls: nobody else acts, and no curse
  // or poison ticks after the boss is defeated.
  if (!aliveEnemies().length) return;

  // End of round: damage over time.
  for (const e of st.enemies) {
    if (e.hp <= 0) { e.dots = []; continue; }
    for (const d of e.dots) {
      if (e.hp <= 0) break;
      L({ text: e.name + ' suffers ' + d.dmg + ' from ' + d.src + "'s curse.", kind: 'hit', target: 'e' + e.idx, amount: d.dmg });
      hurtEnemy(e, d.dmg);
      d.turns--;
    }
    e.dots = e.dots.filter((d) => d.turns > 0);
  }
  for (const m of st.members) {
    const P = st.party[m];
    if (P.hp <= 0) { P.dots = []; continue; }
    for (const d of P.dots) {
      if (P.hp <= 0) break;
      const dmg = Math.max(1, Math.round(d.dmg * partyDamageMult(st)));
      P.hp = Math.max(0, P.hp - dmg);
      d.turns--;
      L({ text: st.chars[m].name + ' takes ' + dmg + ' poison damage.', kind: 'hurt', target: m, amount: dmg });
      if (P.hp === 0) L({ text: st.chars[m].name + ' is knocked out!', kind: 'down', target: m });
    }
    P.dots = P.dots.filter((d) => d.turns > 0);
  }
}
