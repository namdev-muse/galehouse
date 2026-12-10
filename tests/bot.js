// Galehouse v0.2.0 — bot harness (anti-slop gates).
// Run: node tests/bot.js  (needs --max-old-space-size=4096: the
// D12 link-blind BFS explores ~50s of state under the default 2GB
// heap and OOMs; see package.json "bot" script.)
//
// Gates (M2 — 12 days, pars 6, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17):
//  - Decision bot (exact BFS search, replayed through act())
//    clears every level within budget, in exactly par turns.
//  - No-input bot (wait every turn) loses every level.
//  - Greedy-nearest bot (angle the sail nearest the current
//    wind one notch toward it) loses every level: it chases the
//    wind that is here and never pre-positions for the wind that
//    is coming. D1: grinds the south-east wind, reaches the
//    south-west wind three turns late, finishes on 18 (quota
//    30). D5: chases the walking wind with one sail and grinds
//    no barley at all (28 wheat, 0 barley). D9: grinds the
//    wheat and almost no rye (4 of 28). D10: grinds 5 wheat of
//    22. D11: grinds the wheat and barley and only 10 rye.
//  - Rotate-first bot (always the North Sail, clockwise) loses
//    every level: it spins one sail past the wind it needs.
//  - Random-act bot (uniform random sail / direction / wait, 100
//    seeds per level, plus 4 extra seed bases for margin) wins 0
//    on every level: each day needs two or three sails walked to
//    different winds on their windows, and the deadlines are
//    tight — blind angling cannot flail into a win.
//  - Gear-blind bot (the solver with gear sharing disabled) dies
//    on the gear-load-bearing days (D3, D6, D8, D11, D12): its
//    plan either finds no solution (D11 — no gear, no rye) or
//    loses on replay through the real sim (D3: wheat 13, rye 19;
//    D6, D8, D12: the split starves the minority stone). It
//    still clears the gearless days at par.
//  - Gust-blind bot (the solver with gusts disabled) finds NO
//    solution on the gust-load-bearing days (D9, D10, D11, D12):
//    the weak walking wind alone cannot grind the quotas inside
//    the budget. It still clears the other days at par.
//  - Link-blind bot (the solver with linkage disabled) finds NO
//    solution on D7 (the link carries both stones) and its plan
//    dies on replay on D11 (the counterweight drags the barley
//    sail away from the wind it needs). It still clears the
//    other days at par — on D12 the link helps, it does not
//    constrain, so the blind plan clears at par.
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

// Replay a blind solver's plan through the real sim (denials cost
// no turn, so a plan that leans on a denied action stalls and the
// waits grind whatever is left). Returns 'null' (no blind plan),
// 'won' or 'lost'.
function blindReplay(level, opts) {
  const blind = solve(level, opts);
  if (!blind) return 'null';
  const r = startRun(level.id);
  for (const a of blind.path) act(r, a);
  while (r.phase === 'playing') act(r, { type: 'wait' });
  return r.phase === 'won' ? 'won' : 'lost';
}

const GEAR_LEVELS = new Set([3, 6, 8, 11, 12]);
const GUST_LEVELS = new Set([9, 10, 11, 12]);
const LINK_NULL_LEVELS = new Set([7]);
const LINK_LOST_LEVELS = new Set([11]);

for (const level of LEVELS) {
  const t0 = Date.now();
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

  // Gear-blind: the solver with gear sharing disabled. On a
  // gear-load-bearing day the blind plan dies (no solution, or
  // it loses on replay through the real sim); on a gearless day
  // it still clears at par.
  if (GEAR_LEVELS.has(level.id)) {
    const outcome = blindReplay(level, { ignoreGears: true });
    check(`D${level.id}: gear-blind bot fails (its plan dies at the gear)`, outcome !== 'won', `outcome=${outcome}`);
  } else {
    const blind = solve(level, { ignoreGears: true });
    check(`D${level.id}: gear-blind bot clears the gearless day`,
      blind !== null && blind.turns === level.par, blind ? `gear-blind=${blind.turns}` : 'null');
  }

  // Gust-blind: the solver with gusts disabled. On a gust-load-
  // bearing day it finds NO solution; elsewhere it clears at par.
  const gBlind = solve(level, { ignoreGusts: true });
  if (GUST_LEVELS.has(level.id)) {
    check(`D${level.id}: gust-blind bot finds NO solution (the gusts do the work)`,
      gBlind === null, gBlind ? `gust-blind=${gBlind.turns}` : 'null');
  } else {
    check(`D${level.id}: gust-blind bot clears at par (gust not load-bearing here)`,
      gBlind !== null && gBlind.turns === level.par, gBlind ? `gust-blind=${gBlind.turns}` : 'null');
  }

  // Link-blind: the solver with linkage disabled. On D7 it finds
  // NO solution; on D11 its plan dies on replay; elsewhere it
  // clears at par.
  if (LINK_NULL_LEVELS.has(level.id)) {
    const lBlind = solve(level, { ignoreLinks: true });
    check(`D${level.id}: link-blind bot finds NO solution (the link carries the day)`,
      lBlind === null, lBlind ? `link-blind=${lBlind.turns}` : 'null');
  } else if (LINK_LOST_LEVELS.has(level.id)) {
    const outcome = blindReplay(level, { ignoreLinks: true });
    check(`D${level.id}: link-blind bot fails (its plan dies at the link)`, outcome !== 'won', `outcome=${outcome}`);
  } else {
    const lBlind = solve(level, { ignoreLinks: true });
    check(`D${level.id}: link-blind bot clears at par (no load-bearing link here)`,
      lBlind !== null && lBlind.turns === level.par, lBlind ? `link-blind=${lBlind.turns}` : 'null');
  }

  console.log(`  D${level.id}: gates took ${Date.now() - t0}ms`);
}

if (failed > 0) { console.error(`bot: ${failed} failure(s)`); process.exit(1); }
console.log('bot: all gates pass');
