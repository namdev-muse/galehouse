// Galehouse v0.1.0 — bot harness (anti-slop gates).
// Run: node tests/bot.js
//
// Gates (M1 — 3 days, pars 6, 6, 8):
//  - Decision bot (exact BFS search, replayed through act())
//    clears every level within budget, in exactly par turns.
//  - No-input bot (wait every turn) loses every level.
//  - Greedy-nearest bot (angle the sail nearest the current
//    wind one notch toward it) loses every level: it chases the
//    wind that is here and never pre-positions for the wind that
//    is coming. D1: grinds the north-east wind, reaches the
//    south-west wind three turns late, finishes on 18 (quota
//    30). D2: grinds wheat past its deadline. D3: grinds wheat
//    and starves rye.
//  - Rotate-first bot (always the North Sail, clockwise) loses
//    every level: it spins one sail past the wind it needs.
//  - Random-act bot (uniform random sail / direction / wait, 100
//    seeds per level, plus 4 extra seed bases for margin) wins 0
//    on every level: each day needs two sails walked to two
//    different winds on their windows, and the deadlines are
//    tight — blind angling cannot flail into a win.
//  - Gear-blind bot (the solver with gear sharing disabled)
//    finds a plan for D3 but replaying it through the real sim
//    loses (wheat 13, rye 19 — the 2:1 split is load-bearing),
//    and still clears the gearless days (1, 2) at par.
//  - Gust-blind bot (the solver with gusts disabled) still
//    clears every M1 level at par — the D3 gust is not
//    load-bearing at M1 (M4 will make it load-bearing).
//  - Link-blind bot (the solver with linkage disabled) still
//    clears every M1 level at par — no M1 level has a linked
//    sail (M4 will plant the first link).
import { LEVELS, startRun, act, solve, mulberry32, angleableSails, notchDiff } from '../physics.js';

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('  PASS ' + name);
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

// Greedy-nearest: angle the sail nearest the current wind one
// notch toward it — the "chase today's wind" one-strategy bot.
function playGreedyNearest(run) {
  while (run.phase === 'playing') {
    const wind = run.level.wind[run.turn];
    let best = null;
    for (const id of angleableSails(run.level)) {
      const idx = run.level.sails.findIndex((s) => s.id === id);
      const diff = notchDiff(run.angles[idx], wind.dir);
      if (diff === 0) continue;
      if (!best || diff < best.diff) {
        const cw = ((wind.dir - run.angles[idx]) % 8 + 8) % 8;
        best = { id, diff, dir: cw <= 4 ? 1 : -1 };
      }
    }
    if (!best) { act(run, { type: 'wait' }); continue; }
    if (!act(run, { type: 'angle', sail: best.id, dir: best.dir })) act(run, { type: 'wait' });
  }
  return run;
}

// Rotate-first: always the first sail, clockwise — the "spin the
// big sail" one-strategy bot.
function playRotateFirst(run) {
  const first = run.level.sails[0].id;
  while (run.phase === 'playing') {
    if (!act(run, { type: 'angle', sail: first, dir: 1 })) act(run, { type: 'wait' });
  }
  return run;
}

// Random-act bot, Sunroot model: each turn, up to 30 tries to
// pick a successful action — angle a random sail in a random
// direction (0.8) or wait (0.2); a denial is retried, a wait
// always succeeds. If no action succeeds, wait.
function playRandom(run, rng) {
  const sails = angleableSails(run.level);
  while (run.phase === 'playing') {
    let acted = false;
    for (let tries = 0; tries < 30 && !acted; tries++) {
      if (rng() < 0.8) {
        const sail = sails[Math.floor(rng() * sails.length)];
        acted = act(run, { type: 'angle', sail, dir: rng() < 0.5 ? 1 : -1 });
      } else {
        acted = act(run, { type: 'wait' });
      }
    }
    if (!acted) act(run, { type: 'wait' });
  }
  return run;
}

for (const level of LEVELS) {
  const sol = solve(level);
  check(`D${level.id} ${level.name}: solver finds a solution`, sol !== null);
  if (sol) {
    const run = startRun(level.id);
    for (const a of sol.path) act(run, a);
    check(`D${level.id}: decision bot clears within budget`, run.phase === 'won' && run.turn <= level.budget,
      `phase=${run.phase} turn=${run.turn}/${level.budget}`);
    check(`D${level.id}: decision bot turns == par (${level.par})`, sol.turns === level.par, `solver=${sol.turns}`);
  }

  const idle = startRun(level.id);
  while (idle.phase === 'playing') act(idle, { type: 'wait' });
  check(`D${level.id}: no-input bot loses`, idle.phase === 'lost', `phase=${idle.phase} fail=${idle.failReason}`);

  const greedy = playGreedyNearest(startRun(level.id));
  check(`D${level.id}: greedy-nearest bot loses (chases today's wind)`, greedy.phase === 'lost',
    `phase=${greedy.phase} fail=${greedy.failReason} turn=${greedy.turn} ground=${greedy.ground}`);

  const first = playRotateFirst(startRun(level.id));
  check(`D${level.id}: rotate-first bot loses`, first.phase === 'lost',
    `phase=${first.phase} fail=${first.failReason} turn=${first.turn} ground=${first.ground}`);

  // Random-act bot: 100 seeds on the documented base, plus 4
  // extra bases for margin — blind angling must fail everywhere.
  const BASES = [2000, 7000, 12000, 17000, 22000];
  let totalWins = 0;
  for (const base of BASES) {
    let wins = 0;
    for (let s = 0; s < 100; s++) {
      const rng = mulberry32(base + level.id * 317 + s);
      const run = playRandom(startRun(level.id), rng);
      if (run.phase === 'won') wins++;
    }
    console.log(`  D${level.id}: random-act bot won ${wins}/100 (seed base ${base})`);
    totalWins += wins;
  }
  check(`D${level.id}: random-act bot wins 0/500 across 5 seed bases`, totalWins === 0, `wins=${totalWins}`);

  // Gear-blind: the solver with gear sharing disabled. D3 is
  // built so the 2:1 split is load-bearing — the blind plan
  // sends the North Sail's whole catch to wheat, and replaying
  // it through the real sim starves wheat (13 of 18). The
  // gearless days still clear at par.
  const GEAR_LEVELS = new Set([3]);
  const blind = solve(level, { ignoreGears: true });
  if (GEAR_LEVELS.has(level.id)) {
    check(`D${level.id}: gear-blind bot fails (its plan dies at the gear)`, (() => {
      if (!blind) return false;
      const r = startRun(level.id);
      for (const a of blind.path) act(r, a);
      while (r.phase === 'playing') act(r, { type: 'wait' });
      return r.phase === 'lost';
    })(), blind ? `gear-blind=${blind.turns}` : 'no gear-blind solution');
  } else {
    check(`D${level.id}: gear-blind bot clears the gearless day`,
      blind !== null && blind.turns === level.par, blind ? `gear-blind=${blind.turns}` : 'null');
  }

  // Gust-blind: the solver with gusts disabled. On a gust level
  // the blind plan skips the doubling — replaying it through the
  // real sim must lose when the gust is load-bearing. At M1 the
  // D3 gust is NOT load-bearing (the blind solver still clears
  // at par); M4 will make it load-bearing.
  const gBlind = solve(level, { ignoreGusts: true });
  check(`D${level.id}: gust-blind bot clears at par (gust not load-bearing at M1)`,
    gBlind !== null && gBlind.turns === level.par, gBlind ? `gust-blind=${gBlind.turns}` : 'null');

  // Link-blind: the solver with linkage disabled. No M1 level
  // has a linked sail, so the blind solver still clears at par.
  const lBlind = solve(level, { ignoreLinks: true });
  check(`D${level.id}: link-blind bot clears at par (no links at M1)`,
    lBlind !== null && lBlind.turns === level.par, lBlind ? `link-blind=${lBlind.turns}` : 'null');
}

if (failed > 0) { console.error(`bot: ${failed} failure(s)`); process.exit(1); }
console.log('bot: all gates pass');
