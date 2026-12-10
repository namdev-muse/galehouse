// Galehouse v0.4.0 — smoke tests for the pure sim (physics.js).
// Run: node tests/smoke.js
import {
  VERSION, NOTCHES, DIRS, LEVELS, levelById, createRun, startRun, act, solve,
  solveFromRun, rankFor, ordersDone, windAt, gustAt, notchDiff, alignFactor,
  sailCatch, splitCatch, countGears, countLinks, countGusts, sailById,
  angleableSails, linkedFollowers, applyAngle, mulberry32,
  gearLineFor, linkPhrase, linkShort, gustTurns,
} from '../physics.js';

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

console.log('smoke: Galehouse ' + VERSION);
check('version is 0.4.0', VERSION === '0.4.0', VERSION);
check('12 levels defined', LEVELS.length === 12);
check('eight compass notches around the rotor', NOTCHES === 8 && DIRS.length === 8);
check('wind directions are the 8 compass points', DIRS.join(',') === 'N,NE,E,SE,S,SW,W,NW');

// --- level data sanity + solver pars ----------------------------------------
const pars = [];
for (const level of LEVELS) {
  check(`D${level.id} ${level.name}: 2–3 sails`, level.sails.length >= 2 && level.sails.length <= 3, `${level.sails.length} sails`);
  check(`D${level.id}: 1–3 stones`, level.stones.length >= 1 && level.stones.length <= 3, `${level.stones.length} stones`);
  check(`D${level.id}: budget is par+3`, level.budget === level.par + 3, `budget=${level.budget} par=${level.par}`);
  check(`D${level.id}: wind schedule covers the whole budget`, level.wind.length === level.budget,
    `wind=${level.wind.length} budget=${level.budget}`);
  check(`D${level.id}: every stone has a quota and a deadline inside the budget`,
    level.stones.every((s) => s.quota > 0 && s.deadline >= 1 && s.deadline <= level.budget),
    JSON.stringify(level.stones));
  check(`D${level.id}: every sail drives a real stone`,
    level.sails.every((s) => s.drive.every((d) => d.stone >= 0 && d.stone < level.stones.length)),
    JSON.stringify(level.sails.map((s) => s.drive)));
  check(`D${level.id}: every link names a real driver sail`,
    level.sails.every((s) => !s.link || sailById(level, s.link.driver)),
    JSON.stringify(level.sails.map((s) => s.link)));
  check(`D${level.id}: every gust turn sits inside the budget`,
    (level.gusts || []).every((g) => g.turn >= 1 && g.turn <= level.budget),
    JSON.stringify(level.gusts));
  const run = startRun(level.id);
  check(`D${level.id}: starting state is NOT won (no-input loses)`, run.phase === 'playing');
  check(`D${level.id}: no orders ground at start`, ordersDone(run) === 0);
  check(`D${level.id}: all sails start at notch 0`, run.angles.join(',') === level.sails.map(() => 0).join(','));
  const sol = solve(level);
  check(`D${level.id}: solver finds a solution`, sol !== null);
  if (sol) {
    pars.push(sol.turns);
    check(`D${level.id}: solver turns match par ${level.par}`, sol.turns === level.par, `solver=${sol.turns} par=${level.par}`);
    check(`D${level.id}: solver turns within budget`, sol.turns <= level.budget);
    const replay = startRun(level.id);
    for (const a of sol.path) act(replay, a);
    check(`D${level.id}: replaying the solver path wins`, replay.phase === 'won', `phase=${replay.phase} turn=${replay.turn}`);
    check(`D${level.id}: replay wins in exactly par turns`, replay.turn === level.par, `turn=${replay.turn}`);
    check(`D${level.id}: optimal play ranks S`, rankFor(replay) === 'S', `rank=${rankFor(replay)}`);
    check(`D${level.id}: won run has a positive score`, replay.score > 1000, `score=${replay.score}`);
    check(`D${level.id}: score parts sum to the score`,
      replay.scoreParts.clear + replay.scoreParts.orders + replay.scoreParts.spare === replay.score,
      JSON.stringify(replay.scoreParts) + ' vs ' + replay.score);
    check(`D${level.id}: score is 1000 + 300*orders + 50*spare`,
      replay.score === 1000 + 300 * level.stones.length + 50 * (level.budget - level.par),
      `score=${replay.score}`);
  }
}
check('solver pars are non-decreasing (6, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17 — the tutorial pair shares par 6)',
  pars.length === 12 && pars.every((p, i) => i === 0 || p >= pars[i - 1]), pars.join(','));
check('solver pars are strictly increasing from D3 on',
  pars.length === 12 && pars.slice(2).every((p, i) => i === 0 || p > pars.slice(2)[i - 1]), pars.join(','));
check('solver pars are the recorded pars 6,6,8,9,10,11,12,13,14,15,16,17',
  pars.join(',') === '6,6,8,9,10,11,12,13,14,15,16,17', pars.join(','));
check('scores at par are 1450,1750,1750,1450,1750,1750,1750,1750,1750,2050,2050,2050 (1000 + 300*orders + 50*3)', (() => {
  const scores = LEVELS.map((l) => {
    const run = startRun(l.id);
    for (const a of solve(l).path) act(run, a);
    return run.score;
  });
  return scores.join(',') === '1450,1750,1750,1450,1750,1750,1750,1750,1750,2050,2050,2050';
})(), LEVELS.map((l) => {
  const run = startRun(l.id);
  for (const a of solve(l).path) act(run, a);
  return run.score;
}).join(','));

// --- alignment table --------------------------------------------------------
{
  check('align: square-on (diff 0) is full (2)', alignFactor(2, 2) === 2);
  check('align: 45 degrees (diff 1) is half (1)', alignFactor(3, 2) === 1 && alignFactor(1, 2) === 1);
  check('align: 90 degrees (diff 2) is nothing (0)', alignFactor(4, 2) === 0 && alignFactor(0, 2) === 0);
  check('align: behind (diff 3–4) is nothing (0)', alignFactor(5, 2) === 0 && alignFactor(6, 2) === 0);
  check('notchDiff wraps around the rotor (0 to 7 is 1)', notchDiff(0, 7) === 1);
  check('notchDiff: opposite notches are 4 apart', notchDiff(0, 4) === 4 && notchDiff(2, 6) === 4);
  check('notchDiff: NE to SW is 2', notchDiff(3, 5) === 2);
  const l1 = levelById(1);
  check('catch: square to a strength-3 wind grinds 6 sacks', sailCatch(l1, 3, 1) === 6, `catch=${sailCatch(l1, 3, 1)}`);
  check('catch: 45 degrees to a strength-3 wind grinds 3 sacks', sailCatch(l1, 2, 1) === 3);
  check('catch: 90 degrees off grinds nothing', sailCatch(l1, 0, 1) === 0);
  check('catch: the south-west wind on turn 3 is strength 3', sailCatch(l1, 5, 3) === 6 && windAt(l1, 3).dir === 5);
  check('catch: past the schedule the last wind holds (turn 9: NE strength 2 — square → 4, half → 2)',
    sailCatch(l1, 3, 99) === 4 && sailCatch(l1, 2, 99) === 2 && windAt(l1, 99).dir === 3,
    `catch=${sailCatch(l1, 3, 99)}`);
}

// --- gear split ---------------------------------------------------------------
{
  check('split: a 2:1 gear shares 7 sacks as 5 and 2 (floor + remainder to the first stone)',
    JSON.stringify(splitCatch(7, [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }])) ===
    JSON.stringify([{ stone: 0, amount: 5 }, { stone: 1, amount: 2 }]),
    JSON.stringify(splitCatch(7, [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }])));
  check('split: a 2:1 gear shares 6 sacks evenly as 4 and 2',
    JSON.stringify(splitCatch(6, [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }])) ===
    JSON.stringify([{ stone: 0, amount: 4 }, { stone: 1, amount: 2 }]));
  check('split: no power is lost to rounding (parts sum to the catch)',
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].every((n) => {
      const parts = splitCatch(n, [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }]);
      return parts.reduce((s, p) => s + p.amount, 0) === n;
    }));
  check('split: gear-blind, the whole catch goes to the first stone',
    JSON.stringify(splitCatch(7, [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }], { ignoreGears: true })) ===
    JSON.stringify([{ stone: 0, amount: 7 }]));
  check('split: a single drive takes the whole catch',
    JSON.stringify(splitCatch(5, [{ stone: 0, ratio: 1 }])) === JSON.stringify([{ stone: 0, amount: 5 }]));
  check('split: no drive, no parts', splitCatch(5, []).length === 0);
}

// --- D1: the tutorial chain, step by step ------------------------------------
{
  const run = startRun(1);
  check('D1: walking the North Sail west grinds nothing on turn 1 (the wind is north-east)',
    act(run, { type: 'angle', sail: 's0', dir: -1 }) && run.ground[0] === 0 && run.turn === 1,
    `ground=${run.ground} turn=${run.turn}`);
  check('D1: the second west notch still grinds nothing (turn 2)',
    act(run, { type: 'angle', sail: 's0', dir: -1 }) && run.ground[0] === 0 && run.turn === 2,
    `ground=${run.ground}`);
  check('D1: the third west notch is square to the south-west wind — 6 sacks (turn 3)',
    act(run, { type: 'angle', sail: 's0', dir: -1 }) && run.ground[0] === 6 && run.turn === 3,
    `ground=${run.ground}`);
  check('D1: the South Sail starts west while the North Sail grinds — 12 sacks (turn 4)',
    act(run, { type: 'angle', sail: 's1', dir: -1 }) && run.ground[0] === 12 && run.turn === 4,
    `ground=${run.ground}`);
  check('D1: the South Sail at 45 degrees grinds 3 more — 21 sacks (turn 5)',
    act(run, { type: 'angle', sail: 's1', dir: -1 }) && run.ground[0] === 21 && run.turn === 5,
    `ground=${run.ground}`);
  check('D1: both sails square — 30 sacks, won on turn 6 at par',
    act(run, { type: 'angle', sail: 's1', dir: -1 }) && run.phase === 'won' && run.turn === 6 && run.ground[0] === 30,
    `phase=${run.phase} turn=${run.turn} ground=${run.ground}`);
  check('D1: win score is 1000 + 300 + 50*3 = 1450', run.score === 1450, `score=${run.score}`);
  const after = act(run, { type: 'wait' });
  check('D1: acting after the run ends is denied (named reason)', after === false && run.deniedReason === 'none');
}

// --- D2: sequencing — the wheat deadline forces the order ----------------------
{
  const run = startRun(2);
  check('D2: wheat grinds first — 1 sack on the weak turn-1 wind',
    act(run, { type: 'angle', sail: 's0', dir: 1 }) && run.ground[0] === 1 && run.ground[1] === 0,
    `ground=${run.ground}`);
  check('D2: the North Sail square on turn 2 — wheat 7',
    act(run, { type: 'angle', sail: 's0', dir: 1 }) && run.ground[0] === 7,
    `ground=${run.ground}`);
  check('D2: the South Sail starts barley while wheat keeps grinding — wheat 13, barley 3',
    act(run, { type: 'angle', sail: 's1', dir: 1 }) && run.ground[0] === 13 && run.ground[1] === 3,
    `ground=${run.ground}`);
  check('D2: wheat finishes on its deadline turn 4 (16 sacks)',
    act(run, { type: 'angle', sail: 's1', dir: -1 }) && run.ground[0] === 16 && run.phase === 'playing',
    `ground=${run.ground} phase=${run.phase}`);
  check('D2: barley grinds on the west wind — 6 sacks after turn 5',
    act(run, { type: 'angle', sail: 's1', dir: -1 }) && run.ground[1] === 6,
    `ground=${run.ground}`);
  check('D2: barley finishes on its deadline turn 6 — won at par, score 1750',
    act(run, { type: 'angle', sail: 's1', dir: -1 }) && run.phase === 'won' && run.turn === 6 &&
    run.ground[1] === 12 && run.score === 1750,
    `phase=${run.phase} turn=${run.turn} ground=${run.ground} score=${run.score}`);
  // Grinding barley first: the wheat deadline passes unground.
  const barleyFirst = startRun(2);
  act(barleyFirst, { type: 'angle', sail: 's1', dir: 1 });
  act(barleyFirst, { type: 'angle', sail: 's1', dir: 1 });
  act(barleyFirst, { type: 'angle', sail: 's0', dir: 1 });
  act(barleyFirst, { type: 'angle', sail: 's0', dir: 1 });
  check('D2: grinding barley first loses late on wheat (deadline 4)',
    barleyFirst.phase === 'lost' && barleyFirst.failReason === 'late' && barleyFirst.ground[0] === 7,
    `phase=${barleyFirst.phase} fail=${barleyFirst.failReason} ground=${barleyFirst.ground}`);
}

// --- D3: the first gear — one sail, two stones, a 2:1 split -------------------
{
  const run = startRun(3);
  check('D3: the North Sail drives both stones (gear count 1)', countGears(levelById(3)) === 1);
  check('D3: the North Sail is the only geared sail', levelById(3).sails[0].drive.length === 2);
  check('D3: turn 1 — a catch of 1 splits 2:1 as wheat 1, rye 0',
    act(run, { type: 'angle', sail: 's0', dir: 1 }) && run.ground[0] === 1 && run.ground[1] === 0,
    `ground=${run.ground}`);
  check('D3: turn 2 — a catch of 6 splits as wheat +4, rye +2',
    act(run, { type: 'angle', sail: 's0', dir: 1 }) && run.ground[0] === 5 && run.ground[1] === 2,
    `ground=${run.ground}`);
  check('D3: the East Sail feeds wheat only — wheat 12, rye 4 after turn 3 (the North Sail keeps grinding too)',
    act(run, { type: 'angle', sail: 's1', dir: 1 }) && run.ground[0] === 12 && run.ground[1] === 4,
    `ground=${run.ground}`);
  act(run, { type: 'angle', sail: 's2', dir: -1 }); // turn 4: positioning, nothing grinds
  check('D3: turn 4 is a positioning turn (the wind is south, nothing grinds)',
    run.ground[0] === 12 && run.ground[1] === 4 && run.turn === 4, `ground=${run.ground}`);
  check('D3: turn 5 is a gust turn (scheduled)', gustAt(levelById(3), 5) === true);
  check('D3: turn 5 — the West Sail at 45 degrees grinds 3 rye (the gust only doubles square sails)',
    act(run, { type: 'angle', sail: 's2', dir: -1 }) && run.ground[1] === 7,
    `ground=${run.ground}`);
  act(run, { type: 'angle', sail: 's2', dir: -1 }); // turn 6: rye 13
  act(run, { type: 'angle', sail: 's2', dir: -1 }); // turn 7: rye 15
  check('D3: the West Sail square on turns 6–7 — rye 15, wheat still 12',
    run.ground[0] === 12 && run.ground[1] === 15, `ground=${run.ground}`);
  check('D3: turn 8 — wheat 18 and rye 19 together, won at par, score 1750',
    act(run, { type: 'angle', sail: 's2', dir: -1 }) && run.phase === 'won' && run.turn === 8 &&
    run.ground[0] === 18 && run.ground[1] === 19 && run.score === 1750,
    `phase=${run.phase} turn=${run.turn} ground=${run.ground} score=${run.score}`);
}

// --- named denials (cheap failure: no turn spent, reason named) -------------
{
  const run = startRun(1);
  const t0 = run.turn;
  check('denial: angling an unknown sail names none',
    act(run, { type: 'angle', sail: 'nope', dir: 1 }) === false && run.deniedReason === 'none');
  check('denial: a bad direction names none',
    act(run, { type: 'angle', sail: 's0', dir: 2 }) === false && run.deniedReason === 'none');
  check('denial: unknown action names none',
    act(run, { type: 'dance' }) === false && run.deniedReason === 'none');
  check('denial: a null action names none',
    act(run, null) === false && run.deniedReason === 'none');
  check('denials cost no turns', run.turn === t0, `turn=${run.turn}`);
  check('startRun rejects unknown level', startRun(999) === null);
}

// --- wait is a real turn (the wind still blows) -------------------------------
{
  const run = startRun(1);
  check('wait consumes a turn and grinds nothing at rest (the sails sit at north)',
    act(run, { type: 'wait' }) === true && run.turn === 1 && run.ground[0] === 0,
    `turn=${run.turn} ground=${run.ground}`);
  check('wait on turn 2 still grinds nothing',
    act(run, { type: 'wait' }) === true && run.turn === 2 && run.ground[0] === 0);
  const run3 = startRun(3);
  act(run3, { type: 'angle', sail: 's0', dir: 1 });
  act(run3, { type: 'angle', sail: 's0', dir: 1 });
  check('wait grinds at the current angles (D3: wheat +4, rye +2 on turn 3)',
    act(run3, { type: 'wait' }) && run3.ground[0] === 9 && run3.ground[1] === 4,
    `ground=${run3.ground}`);
}

// --- deadlines: late loss ----------------------------------------------------
{
  const run = startRun(2);
  act(run, { type: 'wait' });
  act(run, { type: 'wait' });
  act(run, { type: 'wait' });
  act(run, { type: 'wait' });
  check('D2: passing the wheat deadline loses as late', run.phase === 'lost' && run.failReason === 'late',
    `phase=${run.phase} fail=${run.failReason} turn=${run.turn}`);
  check('D2: lost run scores ground orders only', run.scoreParts && run.scoreParts.orders === run.score);
}

// --- budget exhaustion -------------------------------------------------------
{
  const level = {
    id: 91, name: 'Budget Test', hint: '',
    sails: [{ id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null }],
    stones: [{ id: 'm0', name: 'Great Stone', grain: 'wheat', quota: 99, deadline: 99 }],
    wind: [{ dir: 2, str: 3 }, { dir: 2, str: 3 }, { dir: 2, str: 3 }],
    gusts: [],
    budget: 3, par: 1,
  };
  const run = createRun(level);
  act(run, { type: 'wait' });
  act(run, { type: 'wait' });
  act(run, { type: 'wait' });
  check('budget exhaustion loses with named reason', run.phase === 'lost' && run.failReason === 'budget',
    `phase=${run.phase} fail=${run.failReason} turn=${run.turn}`);
}

// --- turn resolution: win beats late beats budget ---------------------------
{
  const level = {
    id: 92, name: 'Win Beats Late', hint: '',
    sails: [{ id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null }],
    stones: [{ id: 'm0', name: 'Great Stone', grain: 'wheat', quota: 6, deadline: 2 }],
    wind: [{ dir: 2, str: 3 }, { dir: 2, str: 3 }],
    gusts: [],
    budget: 4, par: 2,
  };
  const run = createRun(level);
  act(run, { type: 'angle', sail: 's0', dir: 1 });
  act(run, { type: 'angle', sail: 's0', dir: 1 });
  check('win on the deadline turn beats late', run.phase === 'won' && run.turn === 2,
    `phase=${run.phase} turn=${run.turn}`);
  const level2 = {
    id: 93, name: 'Late Beats Budget', hint: '',
    sails: [{ id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null }],
    stones: [{ id: 'm0', name: 'Great Stone', grain: 'wheat', quota: 12, deadline: 2 }],
    wind: [{ dir: 2, str: 3 }, { dir: 2, str: 3 }],
    gusts: [],
    budget: 2, par: 1,
  };
  const run2 = createRun(level2);
  act(run2, { type: 'wait' });
  act(run2, { type: 'wait' });
  check('late beats budget on the same turn', run2.phase === 'lost' && run2.failReason === 'late',
    `phase=${run2.phase} fail=${run2.failReason}`);
}

// --- ranks -------------------------------------------------------------------
{
  const mk = (extraTurns) => {
    const run = startRun(1);
    const sol = solve(run.level);
    for (const a of sol.path) act(run, a);
    run.turn = run.level.par + extraTurns;
    return run;
  };
  check('rank S: par turns', rankFor(mk(0)) === 'S');
  check('rank S: par+1 turns', rankFor(mk(1)) === 'S');
  check('rank A: par+2 turns', rankFor(mk(2)) === 'A');
  check('rank A: par+4 turns', rankFor(mk(4)) === 'A');
  check('rank B: par+5 turns', rankFor(mk(5)) === 'B');
  check('rank null when not won', rankFor(startRun(1)) === null);
}

// --- determinism ---------------------------------------------------------------
{
  const a = startRun(2);
  const b = startRun(2);
  const sol = solve(a.level);
  for (const action of sol.path) { act(a, action); act(b, action); }
  check('same inputs, same outcome', a.phase === b.phase && a.turn === b.turn && a.score === b.score);
  const r1 = mulberry32(42);
  const r2 = mulberry32(42);
  check('mulberry32 is deterministic', r1() === r2() && r1() === r2());
}

// --- depth systems: gears, gusts and linkage are defined + unit-tested -------
// M1 planted the seeds; M2 plants them in the levels (gear links, gust
// windows, grain types). M4 makes them load-bearing across the board;
// the load-bearing levels below are already proven here.
{
  check('systems: the geared levels are exactly D3, D6, D8, D11, D12',
    LEVELS.filter((l) => countGears(l) > 0).map((l) => l.id).join(',') === '3,6,8,11,12',
    LEVELS.map((l) => `${l.id}:${countGears(l)}`).join(' '));
  check('systems: the gust levels are exactly D3, D9, D10, D11, D12',
    LEVELS.filter((l) => countGusts(l) > 0).map((l) => l.id).join(',') === '3,9,10,11,12',
    LEVELS.map((l) => `${l.id}:${JSON.stringify(l.gusts)}`).join(' '));
  check('systems: the gust turns are D3:5, D9:6/10/14, D10:8, D11:9, D12:5/11/15',
    JSON.stringify(levelById(3).gusts) === JSON.stringify([{ turn: 5 }]) &&
    JSON.stringify(levelById(9).gusts) === JSON.stringify([{ turn: 6 }, { turn: 10 }, { turn: 14 }]) &&
    JSON.stringify(levelById(10).gusts) === JSON.stringify([{ turn: 8 }]) &&
    JSON.stringify(levelById(11).gusts) === JSON.stringify([{ turn: 9 }]) &&
    JSON.stringify(levelById(12).gusts) === JSON.stringify([{ turn: 5 }, { turn: 11 }, { turn: 15 }]));
  check('systems: the linked levels are exactly D7, D11, D12',
    LEVELS.filter((l) => countLinks(l) > 0).map((l) => l.id).join(',') === '7,11,12',
    LEVELS.map((l) => `${l.id}:${countLinks(l)}`).join(' '));
  check('systems: D7 links s1 to s0 at +1, D11 at -1, D12 at +1',
    levelById(7).sails[1].link.driver === 's0' && levelById(7).sails[1].link.ratio === 1 &&
    levelById(11).sails[1].link.driver === 's0' && levelById(11).sails[1].link.ratio === -1 &&
    levelById(12).sails[1].link.driver === 's0' && levelById(12).sails[1].link.ratio === 1);
  check('systems: the gust-blind solver finds NO solution on the gust-load-bearing days (9, 10, 11, 12)',
    [9, 10, 11, 12].every((id) => solve(levelById(id), { ignoreGusts: true }) === null),
    [9, 10, 11, 12].map((id) => `${id}:${JSON.stringify(solve(levelById(id), { ignoreGusts: true }))}`).join(' '));
  check('systems: the gust-blind solver still clears the other days at par',
    [1, 2, 3, 4, 5, 6, 7, 8].every((id) => {
      const s = solve(levelById(id), { ignoreGusts: true });
      return s !== null && s.turns === levelById(id).par;
    }));
  check('systems: the link-blind solver finds NO solution on D7 (the link carries both stones)',
    solve(levelById(7), { ignoreLinks: true }) === null,
    JSON.stringify(solve(levelById(7), { ignoreLinks: true })));
  check('systems: the link-blind solver still clears the linkless days at par',
    [1, 2, 3, 4, 5, 6, 8, 9, 10].every((id) => {
      const s = solve(levelById(id), { ignoreLinks: true });
      return s !== null && s.turns === levelById(id).par;
    }));
  check('systems: the gear-blind solver finds NO solution on D11 (no gear, no rye)',
    solve(levelById(11), { ignoreGears: true }) === null,
    JSON.stringify(solve(levelById(11), { ignoreGears: true })));
}

// --- gusts: a square sail catches double on a gust turn ----------------------
{
  const level = {
    id: 94, name: 'Gust Test', hint: '',
    sails: [{ id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null }],
    stones: [{ id: 'm0', name: 'Great Stone', grain: 'wheat', quota: 12, deadline: 2 }],
    wind: [{ dir: 2, str: 3 }, { dir: 2, str: 3 }],
    gusts: [{ turn: 2 }],
    budget: 5, par: 2,
  };
  check('gust: a square sail catches double on the gust turn (6 → 12)',
    sailCatch(level, 2, 2) === 12, `catch=${sailCatch(level, 2, 2)}`);
  check('gust: a half sail is NOT doubled on the gust turn (3 stays 3)',
    sailCatch(level, 1, 2) === 3, `catch=${sailCatch(level, 1, 2)}`);
  check('gust: no doubling off the gust turn (6 stays 6)',
    sailCatch(level, 2, 1) === 6, `catch=${sailCatch(level, 2, 1)}`);
  check('gust: the gust-blind catch is never doubled',
    sailCatch(level, 2, 2, { ignoreGusts: true }) === 6);
  check('gust: the real solver lets the gust do the work (par 2)', (() => {
    const sol = solve(level);
    if (!sol || sol.turns !== 2) return false;
    const r = createRun(level);
    for (const a of sol.path) act(r, a);
    return r.phase === 'won' && r.lastEvent.gust === true;
  })());
  check('gust: the gust is load-bearing here — the gust-blind solver finds NO solution',
    solve(level, { ignoreGusts: true }) === null,
    JSON.stringify(solve(level, { ignoreGusts: true })));
}

// --- linkage: a follower is driven, never angled directly --------------------
{
  const level = {
    id: 95, name: 'Link Test', hint: '',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'South Sail', drive: [{ stone: 1, ratio: 1 }], link: { driver: 's0', ratio: 1 } },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 9, deadline: 2 },
      { id: 'm1', name: 'Barley Stone', grain: 'barley', quota: 6, deadline: 2 },
    ],
    wind: [{ dir: 2, str: 3 }, { dir: 2, str: 3 }],
    gusts: [],
    budget: 4, par: 2,
  };
  check('linkage: exactly one sail is linked, driven by s0 at ratio +1',
    countLinks(level) === 1 && level.sails[1].link.driver === 's0' && level.sails[1].link.ratio === 1);
  check('linkage: only the driver sail is directly angleable',
    angleableSails(level).join(',') === 's0', angleableSails(level).join(','));
  check('linkage: the follower is listed as a follower of s0',
    JSON.stringify(linkedFollowers(level, 's0')) === JSON.stringify([{ id: 's1', ratio: 1 }]),
    JSON.stringify(linkedFollowers(level, 's0')));
  check('linkage: angling the driver drags the follower with it',
    JSON.stringify(applyAngle(level, [0, 0], 's0', 1)) === JSON.stringify([1, 1]),
    JSON.stringify(applyAngle(level, [0, 0], 's0', 1)));
  check('linkage: the follower cannot be angled directly (null)',
    applyAngle(level, [0, 0], 's1', 1) === null);
  const run = createRun(level);
  check('denial: angling a linked follower names locked and costs no turn',
    act(run, { type: 'angle', sail: 's1', dir: 1 }) === false && run.deniedReason === 'locked' && run.turn === 0,
    `denied=${run.deniedReason} turn=${run.turn}`);
  check('linkage: the real solver clears it at par 2 (the drag carries both stones)', (() => {
    const sol = solve(level);
    if (!sol || sol.turns !== 2) return false;
    const r = createRun(level);
    for (const a of sol.path) act(r, a);
    return r.phase === 'won' && r.ground[0] === 9 && r.ground[1] === 6;
  })());
  check('linkage: the linkage-blind solver finds NO solution (the drag is load-bearing)',
    solve(level, { ignoreLinks: true }) === null,
    JSON.stringify(solve(level, { ignoreLinks: true })));
}

// --- M4: the rigging readout names the driver and the ratio ----------------
// The gear line is the HUD's voice for the depth systems: a shared
// drive names its stones and ratio, a linked sail names its driver
// and ratio — never a raw sail id ("linked to s0" was the M3 bug).
{
  check('M4: D3 gear line names the shared drive and its ratio',
    gearLineFor(levelById(3)) === 'North Sail → Wheat Stone : Rye Stone (2:1)  •  East Sail → Wheat Stone  •  West Sail → Rye Stone',
    gearLineFor(levelById(3)));
  check('M4: D7 gear line names the link driver and its ratio',
    gearLineFor(levelById(7)).includes('South Sail rides the North Sail 1:1'),
    gearLineFor(levelById(7)));
  check('M4: D11 gear line names the counter-rotation',
    gearLineFor(levelById(11)).includes('South Sail counter-rotates to the North Sail'),
    gearLineFor(levelById(11)));
  check('M4: D12 gear line names the gear, the link and the free sail',
    gearLineFor(levelById(12)).includes('North Sail → Wheat Stone : Barley Stone (2:1)') &&
    gearLineFor(levelById(12)).includes('East Sail rides the North Sail 1:1') &&
    gearLineFor(levelById(12)).includes('West Sail → Rye Stone'),
    gearLineFor(levelById(12)));
  check('M4: D1 gear line has no gear, no link — two plain drives',
    gearLineFor(levelById(1)) === 'North Sail → Great Stone  •  South Sail → Great Stone',
    gearLineFor(levelById(1)));
  check('M4: linkPhrase is null for an unlinked sail',
    linkPhrase(levelById(1), levelById(1).sails[0]) === null);
  check('M4: linkShort is terse for a dial ("rides North Sail", "counter-rotates to North Sail")',
    linkShort(levelById(7), levelById(7).sails[1]) === 'rides North Sail' &&
    linkShort(levelById(11), levelById(11).sails[1]) === 'counter-rotates to North Sail',
    linkShort(levelById(7), levelById(7).sails[1]) + ' / ' + linkShort(levelById(11), levelById(11).sails[1]));
  check('M4: no gear line ever prints a raw sail id (no "s0"/"s1" anywhere)',
    LEVELS.every((l) => !/s[0-9]/.test(gearLineFor(l))),
    LEVELS.map((l) => gearLineFor(l)).join(' // '));
  check('M4: gustTurns names the gust turns (D12: 5, 11, 15; D1: none)',
    JSON.stringify(gustTurns(levelById(12))) === JSON.stringify([5, 11, 15]) &&
    JSON.stringify(gustTurns(levelById(1))) === JSON.stringify([]),
    JSON.stringify(gustTurns(levelById(12))));
}

// --- solveFromRun recovers mid-run --------------------------------------------
{
  const run = startRun(2);
  act(run, { type: 'angle', sail: 's0', dir: 1 });
  const sol = solveFromRun(run);
  check('solveFromRun finds a path from a mid-run state', sol !== null);
  if (sol) {
    for (const a of sol.path) act(run, a);
    check('solveFromRun path wins from the mid-run state', run.phase === 'won', `phase=${run.phase}`);
  }
  check('solveFromRun returns null once the run is over', (() => {
    const r2 = startRun(1);
    for (let i = 0; i < 8; i++) act(r2, { type: 'wait' });
    return solveFromRun(r2) === null;
  })());
  check('solveFromRun returns null when the mid-run state is doomed (s0 spun east three times on D1)', (() => {
    const r3 = startRun(1);
    act(r3, { type: 'angle', sail: 's0', dir: 1 });
    act(r3, { type: 'angle', sail: 's0', dir: 1 });
    act(r3, { type: 'angle', sail: 's0', dir: 1 });
    return solveFromRun(r3) === null;
  })());
}

console.log(`smoke: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
