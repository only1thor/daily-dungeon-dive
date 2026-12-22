// Battle screen staging: what is on screen while a boss is defeated and the next
// one walks in. Pure (no DOM, no timers) so the battle UI and the tests share it.
//
// view = { boss, stage, until, lines }
//   boss:  boss index currently on screen (-1 before the first render)
//   stage: 'battle'   normal play against boss
//          'aftermath' the boss just shown is dead: hold its last round on screen
//                      and play the damage numbers out
//          'intro'     the next boss is on screen, playing its entrance
//   until: clock time (ms) when the current stage ends

export const LOG_START_MS = 150;   // first hit number (keep in sync with playLog in ui/game.js)
export const LOG_STEP_MS = 450;    // gap between hit numbers
export const NUMBER_MS = 1100;     // how long a hit number floats
export const AFTERMATH_TAIL_MS = 700;
export const INTRO_MS = 1700;

export const FIRST_VIEW = { boss: -1, stage: 'battle', until: 0 };

// How long the aftermath of a round with `lines` log lines lasts.
export function aftermathMs(lines) {
  return LOG_START_MS + Math.max(0, lines.length - 1) * LOG_STEP_MS + NUMBER_MS + AFTERMATH_TAIL_MS;
}

// Log lines of the last round played against boss `bossIdx` (from st.history).
export function defeatedRound(st, bossIdx) {
  let last = null;
  for (let i = st.history.length - 1; i >= 0; i--) {
    if (st.history[i].boss === bossIdx) { last = st.history[i]; break; }
  }
  if (!last) return [];
  return st.history.filter((l) => l.boss === bossIdx && l.fight === last.fight && l.round === last.round);
}

// Next view for state `st` at clock time `now`. Call on every render; arm a timer
// for `until` whenever the returned stage is not 'battle'.
export function reconcile(view, st, now) {
  if (view.boss === -1) return { boss: st.boss, stage: 'battle', until: 0 };

  // A boss fell since the screen last caught up: hold its final round first.
  if (st.boss > view.boss && view.stage !== 'aftermath') {
    const lines = defeatedRound(st, view.boss);
    if (lines.length) return { boss: view.boss, stage: 'aftermath', until: now + aftermathMs(lines), lines };
    if (st.phase === 'victory') return { boss: st.boss, stage: 'battle', until: 0 };
    return { boss: st.boss, stage: 'intro', until: now + INTRO_MS };
  }

  if (view.stage === 'aftermath' && now >= view.until) {
    if (st.phase === 'victory') return { boss: st.boss, stage: 'battle', until: 0 };
    return { boss: st.boss, stage: 'intro', until: now + INTRO_MS };
  }

  if (view.stage === 'intro' && (now >= view.until || st.boss !== view.boss)) {
    return { boss: st.boss, stage: 'battle', until: 0 };
  }

  return view;
}

// Log lines to show (and whose hit numbers to animate) for a view. Lines from
// another boss are dropped: after a transition the new boss must not inherit the
// fallen boss's damage.
export function screenLines(view, st) {
  const base = view.stage === 'aftermath' ? view.lines : (st.log.length ? st.log : st.history.slice(-6));
  return base.filter((l) => l.boss === view.boss);
}

// Identity of the rounded showed by `lines`, so the same round is animated once.
export function roundKey(lines) {
  if (!lines.length) return null;
  const l = lines[lines.length - 1];
  return l.fight + ':' + l.round;
}
