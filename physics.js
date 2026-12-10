// Galehouse v0.5.0 — pure simulation core (no DOM, no Three.js, no Canvas).
//
// A 3D windmill-sail puzzle: a windmill on a sea cliff at dawn.
// Four canvas sails on the rotor (8 notches each); each turn the
// player taps ONE sail to angle it one notch (left or right). The
// wind blows from a direction on a fixed schedule shown on the
// wind-rose board; a sail catches wind by how square it sits to
// the wind. Caught wind turns the rotor and grinds the grain fed
// to the millstones. Win by grinding every grain order to its
// quota before its deadline, inside the turn budget.
//
// Wind rules (deterministic, pure):
//   - The wind schedule is fixed per level: one { dir, str }
//     per turn (dir 0..7 around the compass, str 1..3). The
//     board shows the whole schedule — state, never an oracle.
//   - A sail catches wind by alignment to the wind direction:
//     square-on (diff 0) catches FULL (2 per strength), 45
//     degrees off (diff 1) catches HALF (1 per strength), 90
//     degrees or behind (diff >= 2) catches NOTHING.
//   - The wind blows after EVERY action (angle or wait): a wait
//     still grinds at the current sail angles — waiting for a
//     wind shift or a gust is a real decision.
//   - GUSTS (defined + unit-tested at M1; first seeded on Day 3):
//     on a gust turn, a sail square to the wind (diff 0) catches
//     DOUBLE. A gust rewards being pre-positioned, not chasing.
//
// Grinding rules:
//   - Each sail drives one or more millstones through fixed gear
//     ratios. One sail's catch is SHARED between the stones it
//     drives: the catch is split by ratio (floor per stone, the
//     remainder to the first drive entry, so no power is lost).
//   - Each stone carries one order (grain + quota + deadline).
//     Ground grain is capped at the quota — grinding past an
//     order wastes the wind. A ground order stays ground.
//   - SAIL LINKAGE (defined + unit-tested at M1; planted at M2):
//     some sails are geared to another sail. Angling a driver
//     drags each linked follower by its ratio; a follower cannot
//     be angled directly — the attempt is denied as 'locked' and
//     names its driver.
//
// Turn rules:
//   - One action per turn: angle one sail one notch, or wait.
//     Waiting burns a turn and changes nothing — except the wind
//     still blows at the current angles, so a well-angled mill
//     keeps grinding while the player waits.
//   - Named denials cost no turn: angling a locked sail
//     ('locked'), angling an unknown sail or acting after the day
//     ends ('none').
//   - Turn resolution, in order: WIN (all orders ground) beats
//     LATE (a deadline passed unground) beats BUDGET (turns
//     exhausted). An order must be ground by an action completed
//     on or before its deadline turn.
//   - Score: 1000 for clearing + 300 per order + 50 per turn
//     spare (budget - turn). Ranks: S within 1 turn of par, A
//     within 4, B any other clear.
//
// Deterministic: levels are hand-built from fixed numbers; the sim
// and the solver give identical results for identical inputs. No
// DOM, no Canvas, no Math.random in the sim.
//
// Level design note (M1, recorded 2026-12-10): the sketch said D1
// is "one sail, one stone, one wheat order, steady wind". That is
// mathematically incompatible with the anti-slop gate — a single
// sail against a steady wind is chased down by the greedy bot
// (angle-nearest-to-wind) and flailed into by random acting, so
// it can never measure 0/500. The M1 days therefore keep the
// sketch's identities — D1 the tutorial, D2 two orders, D3 the
// first gear — but the wind SHIFTS mid-day and the deadlines are
// tight: the board shows the shift coming, and the skill is
// pre-positioning for the wind that is coming, not chasing the
// wind that is here. The gate outranks the sketch (Carillon M1
// lesson, Harborlight M1 lesson, Starwheel M1 lesson).

export const VERSION = '0.5.0';

export const NOTCHES = 8; // compass notches around the rotor, 0..7 (0 = north)
export const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// ------------------------------------------------------------------ levels
// sails: [{ id, name, drive: [{ stone: <stone index>, ratio }],
//            link: null | { driver: <sail id>, ratio: 1|-1|2 } }]
//   drive lists the stones a sail powers and the split ratio:
//   one entry and the whole catch goes to that stone; two entries
//   and the catch is shared by ratio (floor per stone, remainder
//   to the first entry). A follower sail (link set) is driven by
//   its driver and cannot be angled directly.
// stones: [{ id, name, grain, quota, deadline }]
//   grain is 'wheat' | 'barley' | 'rye'; quota is in sacks;
//   deadline is the last turn the order may be completed on.
// wind: [{ dir: 0..7, str: 1..3 }] — one entry per turn, turn
//   t blows wind[t-1]. The full schedule is shown on the
//   wind-rose board.
// gusts: [{ turn }] — on that turn a sail square to the wind
//   catches double.
// budget = par + 3. par is solver-certified (see solve()).

export const LEVELS = [
  {
    id: 1,
    name: 'First Wind',
    hint: 'One sail alone grinds 24 sacks by turn 6 — the order needs 30. Both sails must walk three notches west together, starting on turn 1, and the sail you leave behind still grinds the south-east wind while you walk the other.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'South Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Great Stone', grain: 'wheat', quota: 30, deadline: 6 },
    ],
    // Solver path (par 6): s0- s0- s0- s1- s1- s1- — BOTH sails
    // walk three notches west, one after the other, and grind
    // the south-west wind together. One sail alone grinds 24
    // by turn 6; the order needs 30, so both sails must make
    // the walk. The lesson is pre-positioning: the south-west
    // wind is three notches away, so a sail must be walking
    // west BEFORE it arrives — the greedy bot grinds the
    // south-east wind first, reaches the south-west wind three
    // turns late, and finishes on 18. Random acting must walk
    // TWO independent sails three notches west each — it cannot
    // flail into 30 sacks by turn 6.
    wind: [
      { dir: 3, str: 3 }, { dir: 3, str: 3 },
      { dir: 5, str: 3 }, { dir: 5, str: 3 }, { dir: 5, str: 3 }, { dir: 5, str: 3 },
      { dir: 3, str: 2 }, { dir: 5, str: 2 }, { dir: 3, str: 2 },
    ],
    gusts: [],
    budget: 9, par: 6,
  },
  {
    id: 2,
    name: 'Two Orders',
    hint: 'Two stones, two orders — the wheat is due at turn 4, the barley at turn 6. One sail per stone, one turn per sail.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'South Sail', drive: [{ stone: 1, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 16, deadline: 4 },
      { id: 'm1', name: 'Barley Stone', grain: 'barley', quota: 12, deadline: 6 },
    ],
    // Solver path (par 6): s0+ (wheat, half), s0+ (wheat, full
    // — 7), wait (wheat 13), s1- (pre-position south for the
    // west wind while the wheat finishes), s1- (square), wait
    // (barley finishes, 12, on turn 6). The wheat stone needs
    // its sail square for three straight turns — a random walk
    // cannot hold it — and the sequencing is the lesson: the
    // barley sail must be pre-positioned DURING the east wind,
    // while the wheat sail grinds. Greedy angles the barley
    // sail toward the east wind instead, and never recovers.
    wind: [
      { dir: 2, str: 1 }, { dir: 2, str: 3 }, { dir: 2, str: 3 }, { dir: 2, str: 2 },
      { dir: 6, str: 3 }, { dir: 6, str: 3 },
      { dir: 4, str: 1 }, { dir: 2, str: 2 }, { dir: 6, str: 2 },
    ],
    gusts: [],
    budget: 9, par: 6,
  },
  {
    id: 3,
    name: 'The First Gear',
    hint: 'The North Sail drives both stones — two parts wheat, one part rye. Feed the stone that is due, and mind the gust at turn 5.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }], link: null },
      { id: 's1', name: 'East Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's2', name: 'West Sail', drive: [{ stone: 1, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 18, deadline: 8 },
      { id: 'm1', name: 'Rye Stone', grain: 'rye', quota: 19, deadline: 8 },
    ],
    // Solver path (par 8): s0+ (wheat 1), s0+ (wheat +4, rye
    // +2), s2- (pre-position west), s2- (square — the gust at
    // turn 5 doubles the West Sail to 12 sacks of rye, and the
    // order finishes on the gust itself), s0+ (positioning),
    // s0+ (square to the south wind), s1+ (wheat top-up), s1+
    // (wheat finishes on turn 8). The gear is load-bearing: a
    // gear-blind plan feeds the whole shared catch to the wheat
    // stone, leaves the rye stone short, and its replay loses.
    wind: [
      { dir: 2, str: 1 }, { dir: 2, str: 3 }, { dir: 2, str: 3 },
      { dir: 4, str: 1 },
      { dir: 5, str: 3 }, { dir: 5, str: 3 },
      { dir: 4, str: 1 },
      { dir: 2, str: 3 }, { dir: 2, str: 3 },
      { dir: 5, str: 2 }, { dir: 5, str: 2 },
    ],
    gusts: [{ turn: 5 }],
    budget: 11, par: 8,
  },
  {
    id: 4,
    name: 'The Long Walk',
    hint: 'The north wind dies after turn 2 and the south wind blows from turn 3. The south wind is four notches away — a sail must start walking south on turn 1, and the sail you leave behind still grinds the north wind while you walk the other.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'South Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Great Stone', grain: 'wheat', quota: 56, deadline: 9 },
    ],
    // Solver path (par 9): s0+ s0+ s0+ s0+ s1+ s1+ s1+ s1+ s0+ —
    // both sails walk four notches south, one after the other;
    // the sail left behind grinds the north wind (turns 1–2)
    // while the other walks, and both sit square to the south
    // wind together from turn 8. Greedy walks one sail to the
    // south wind and never brings the second — it finishes on
    // 46 of 56. Random acting wins 0/500.
    wind: [
      { dir: 0, str: 2 }, { dir: 0, str: 2 },
      { dir: 4, str: 3 }, { dir: 4, str: 3 }, { dir: 4, str: 3 }, { dir: 4, str: 3 }, { dir: 4, str: 3 }, { dir: 4, str: 3 }, { dir: 4, str: 3 },
      { dir: 4, str: 2 }, { dir: 4, str: 2 }, { dir: 4, str: 2 },
    ],
    gusts: [],
    budget: 12, par: 9,
  },
  {
    id: 5,
    name: 'Crosswinds',
    hint: 'The wind walks around the compass — east, then south-east, then south, then south-west, then west. A sail that sits still is left behind; both sails must keep walking with the wind.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'South Sail', drive: [{ stone: 1, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 28, deadline: 10 },
      { id: 'm1', name: 'Barley Stone', grain: 'barley', quota: 20, deadline: 10 },
    ],
    // Solver path (par 10): s0+ s0+ s0+ s0+ s1- s1- s1- s0+ s1+
    // s0+ — the North Sail walks the wind around the compass
    // (east to south to west) while the South Sail walks the
    // other way to meet it; neither sail can sit still. (The
    // first D5 sketch alternated east and west every turn — but
    // both sails could park on one wind and grind both stones,
    // and random acting flailed into a win 1/500. The walking
    // wind forces movement, and random wins 0/500.) Greedy
    // chases the wind with one sail and grinds no barley at all.
    // Random acting wins 0/500.
    wind: [
      { dir: 2, str: 3 }, { dir: 2, str: 3 },
      { dir: 3, str: 2 }, { dir: 3, str: 2 },
      { dir: 4, str: 3 }, { dir: 4, str: 3 },
      { dir: 5, str: 2 }, { dir: 5, str: 2 },
      { dir: 6, str: 3 }, { dir: 6, str: 3 },
      { dir: 7, str: 2 }, { dir: 7, str: 2 },
      { dir: 0, str: 2 },
    ],
    gusts: [],
    budget: 13, par: 10,
  },
  {
    id: 6,
    name: 'The Barley Rush',
    hint: 'Barley is due at turn 7 and wheat at turn 11, and the wind walks around the compass. The West Sail splits its catch two parts wheat, one part barley — feed the stone that is due.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'East Sail', drive: [{ stone: 1, ratio: 1 }], link: null },
      { id: 's2', name: 'West Sail', drive: [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 32, deadline: 11 },
      { id: 'm1', name: 'Barley Stone', grain: 'barley', quota: 28, deadline: 7 },
    ],
    // Solver path (par 11): s1+ s1+ s0- s1+ s1+ s0- s0- s2- s0+
    // s2- s0+ — barley first (the East Sail walks east while the
    // wind is there), then the North Sail walks west for the
    // late wheat wind while the geared West Sail tops up both.
    // The gear is load-bearing: a gear-blind plan loses on
    // replay. Greedy fixates on the first sail and grinds no
    // barley at all. Random acting wins 0/500.
    wind: [
      { dir: 2, str: 3 }, { dir: 2, str: 3 },
      { dir: 3, str: 2 }, { dir: 3, str: 2 },
      { dir: 4, str: 3 }, { dir: 4, str: 3 },
      { dir: 5, str: 2 }, { dir: 5, str: 2 },
      { dir: 6, str: 3 }, { dir: 6, str: 3 },
      { dir: 7, str: 2 },
      { dir: 0, str: 2 }, { dir: 0, str: 2 }, { dir: 0, str: 2 },
    ],
    gusts: [],
    budget: 14, par: 11,
  },
  {
    id: 7,
    name: 'The Linked Pair',
    hint: 'The South Sail is geared to the North Sail — angle one and the other follows. Two sails move for one turn, but they can never point different ways.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'South Sail', drive: [{ stone: 1, ratio: 1 }], link: { driver: 's0', ratio: 1 } },
      { id: 's2', name: 'West Sail', drive: [{ stone: 1, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 32, deadline: 12 },
      { id: 'm1', name: 'Barley Stone', grain: 'barley', quota: 44, deadline: 12 },
    ],
    // Solver path (par 12): s0- s0- s0- s0- s2+ s2+ s0- s0- wait
    // s2- s0- wait — the linked pair walks the wind together (one
    // action moves two sails) while the free West Sail tops up
    // the barley; the barley quota is only reachable because the
    // pair grinds both stones at once.
    // The link is load-bearing: the link-blind solver finds NO
    // solution. Greedy finishes barley 10 sacks short (34 of
    // 44). Random acting wins 0/500.
    wind: [
      { dir: 6, str: 2 }, { dir: 6, str: 2 },
      { dir: 5, str: 1 }, { dir: 5, str: 1 },
      { dir: 4, str: 2 }, { dir: 4, str: 2 },
      { dir: 3, str: 1 }, { dir: 3, str: 1 },
      { dir: 2, str: 2 }, { dir: 2, str: 2 },
      { dir: 1, str: 1 }, { dir: 1, str: 1 },
      { dir: 0, str: 1 }, { dir: 0, str: 1 }, { dir: 0, str: 1 },
    ],
    gusts: [],
    budget: 15, par: 12,
  },
  {
    id: 8,
    name: 'Two Gears',
    hint: 'Two sails split their catch between wheat and rye, mirrored — two parts to one stone, one part to the other. A shared sail feeds the stone that is due; the gear decides, not the wind.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }], link: null },
      { id: 's1', name: 'East Sail', drive: [{ stone: 1, ratio: 2 }, { stone: 0, ratio: 1 }], link: null },
      { id: 's2', name: 'West Sail', drive: [{ stone: 1, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 32, deadline: 13 },
      { id: 'm1', name: 'Rye Stone', grain: 'rye', quota: 40, deadline: 13 },
    ],
    // Solver path (par 13): s0+ s1+ s0+ s0+ s1+ s1+ s0+ s1+ s0+
    // s1+ s1+ s0+ s2- — the two geared sails trade the wind
    // between them, one notch at a time: each feeds its majority
    // stone while the minority share keeps the other stone
    // alive, and the free West Sail closes the rye gap on the
    // last turn. Both gears are load-bearing:
    // a gear-blind plan loses on replay. Greedy finishes rye
    // one sack short (39 of 40). Random acting wins 0/500.
    wind: [
      { dir: 1, str: 2 }, { dir: 1, str: 2 },
      { dir: 2, str: 1 }, { dir: 2, str: 1 },
      { dir: 3, str: 2 }, { dir: 3, str: 2 },
      { dir: 4, str: 1 }, { dir: 4, str: 1 },
      { dir: 5, str: 2 }, { dir: 5, str: 2 },
      { dir: 6, str: 1 }, { dir: 6, str: 1 },
      { dir: 7, str: 2 },
      { dir: 0, str: 1 }, { dir: 0, str: 1 }, { dir: 0, str: 1 },
    ],
    gusts: [],
    budget: 16, par: 13,
  },
  {
    id: 9,
    name: 'The Gust Line',
    hint: 'The wind walks one notch every turn and pauses with a gust at turns 6, 10 and 14 — W, then E, then W again. A sail square to the wind on a gust turn catches double; anywhere else the wind is too weak to carry the day.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'East Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's2', name: 'West Sail', drive: [{ stone: 1, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 40, deadline: 14 },
      { id: 'm1', name: 'Rye Stone', grain: 'rye', quota: 28, deadline: 14 },
    ],
    // Solver path (par 14): s0+ s0+ s0+ s0+ s0+ s0+ s1+ s1+ s2+
    // s2+ s2+ s2+ s2+ s2+ — the North Sail walks to the W gust
    // (turn 6), the East Sail joins it for the E gust (turn 10),
    // and the West Sail walks to the W gust (turn 14) for the
    // rye. The gusts are load-bearing: the gust-blind solver
    // finds NO solution — the weak walking wind alone cannot
    // grind 40 wheat and 28 rye inside the budget. Greedy grinds the wheat and almost no
    // rye (4 of 28). Random acting wins 0/500.
    wind: [
      { dir: 2, str: 1 }, { dir: 3, str: 1 }, { dir: 4, str: 1 }, { dir: 5, str: 1 },
      { dir: 6, str: 1 }, { dir: 6, str: 3 },
      { dir: 7, str: 1 }, { dir: 0, str: 1 }, { dir: 1, str: 1 }, { dir: 2, str: 3 },
      { dir: 3, str: 1 }, { dir: 4, str: 1 }, { dir: 5, str: 1 }, { dir: 6, str: 3 },
      { dir: 7, str: 1 }, { dir: 0, str: 1 }, { dir: 1, str: 1 },
    ],
    gusts: [{ turn: 6 }, { turn: 10 }, { turn: 14 }],
    budget: 17, par: 14,
  },
  {
    id: 10,
    name: 'Three Orders',
    hint: 'Three stones, three deadlines — wheat due at turn 10, barley at 13, rye at 15. One sail per stone, and the wind walks one notch every turn. Every turn is triage: which stone walks today?',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'East Sail', drive: [{ stone: 1, ratio: 1 }], link: null },
      { id: 's2', name: 'West Sail', drive: [{ stone: 2, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 22, deadline: 10 },
      { id: 'm1', name: 'Barley Stone', grain: 'barley', quota: 22, deadline: 13 },
      { id: 'm2', name: 'Rye Stone', grain: 'rye', quota: 22, deadline: 15 },
    ],
    // Solver path (par 15): s0- s0- s0- s2- s0+ s0+ s0+ s2+ s1+
    // s1+ s1+ s2- s2- s0+ s2+ — wheat first (the North Sail walks
    // west for the early winds, wheat due turn 10), then the
    // rye sail, then the barley sail for the late winds. The
    // gust at turn 8 is load-bearing: the gust-blind solver
    // finds NO solution. Greedy chases the walking wind and grinds only
    // 5 wheat of 22. Random acting wins 0/500.
    wind: [
      { dir: 2, str: 1 }, { dir: 3, str: 1 }, { dir: 4, str: 1 }, { dir: 5, str: 1 },
      { dir: 6, str: 1 }, { dir: 7, str: 1 }, { dir: 0, str: 1 }, { dir: 0, str: 3 },
      { dir: 1, str: 1 }, { dir: 2, str: 1 }, { dir: 3, str: 1 }, { dir: 4, str: 1 },
      { dir: 5, str: 1 }, { dir: 6, str: 1 }, { dir: 7, str: 1 }, { dir: 0, str: 1 },
      { dir: 1, str: 1 }, { dir: 2, str: 1 },
    ],
    gusts: [{ turn: 8 }], budget: 18, par: 15,
  },
  {
    id: 11,
    name: 'The Counterweight',
    hint: 'The South Sail counter-rotates to the North Sail — angle one and the other turns the other way. The pair can never both be square except on a north or south wind. Every other wind is a choice: wheat or barley?',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 1 }], link: null },
      { id: 's1', name: 'South Sail', drive: [{ stone: 1, ratio: 1 }], link: { driver: 's0', ratio: -1 } },
      { id: 's2', name: 'West Sail', drive: [{ stone: 0, ratio: 2 }, { stone: 2, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 28, deadline: 16 },
      { id: 'm1', name: 'Barley Stone', grain: 'barley', quota: 20, deadline: 12 },
      { id: 'm2', name: 'Rye Stone', grain: 'rye', quota: 19, deadline: 17 },
    ],
    // Solver path (par 16): s0+ s0+ s2+ s0+ s2+ s0+ s2+ s0+ s2+
    // s0- s2+ s0- s2+ s0+ s2+ s0+ — the driver and the West Sail
    // alternate: every driver step swings the counterweight
    // between the wheat wind and the barley wind, and the West
    // Sail keeps the rye stone fed one-third at a time. The rye
    // stone is the crux: it is fed only by the West Sail's
    // one-third share, and 19 sacks is exactly the capacity of
    // the day (20 is unwinnable). Gear-blind and gust-blind
    // solvers find NO solution; the link-blind plan dies on
    // replay. Greedy grinds the wheat and barley and only 10
    // rye. Random acting wins 0/500.
    wind: [
      { dir: 0, str: 2 }, { dir: 0, str: 2 },
      { dir: 1, str: 2 }, { dir: 1, str: 2 },
      { dir: 2, str: 2 }, { dir: 2, str: 2 },
      { dir: 3, str: 2 }, { dir: 3, str: 2 },
      { dir: 4, str: 3 },
      { dir: 4, str: 2 },
      { dir: 5, str: 2 }, { dir: 5, str: 2 },
      { dir: 6, str: 2 }, { dir: 6, str: 2 },
      { dir: 7, str: 2 }, { dir: 7, str: 2 },
      { dir: 0, str: 2 }, { dir: 0, str: 2 },
      { dir: 1, str: 2 },
    ],
    gusts: [{ turn: 9 }], budget: 19, par: 16,
  },
  {
    id: 12,
    name: 'The Dawn Gale',
    hint: 'The last day. A 2:1 gear, a linked pair, three gusts, three orders — and a wind that walks one notch every turn and pauses with a gust at turns 5, 11 and 15. Everything the mill taught you, at once.',
    sails: [
      { id: 's0', name: 'North Sail', drive: [{ stone: 0, ratio: 2 }, { stone: 1, ratio: 1 }], link: null },
      { id: 's1', name: 'East Sail', drive: [{ stone: 1, ratio: 1 }], link: { driver: 's0', ratio: 1 } },
      { id: 's2', name: 'West Sail', drive: [{ stone: 2, ratio: 1 }], link: null },
    ],
    stones: [
      { id: 'm0', name: 'Wheat Stone', grain: 'wheat', quota: 34, deadline: 14 },
      { id: 'm1', name: 'Barley Stone', grain: 'barley', quota: 24, deadline: 17 },
      { id: 'm2', name: 'Rye Stone', grain: 'rye', quota: 24, deadline: 17 },
    ],
    // Solver path (par 17): s0+ s0- s0- s0- s2- s0+ s0+ s0+ s0+
    // s0+ s0+ s0+ s0+ s0+ s2+ s2+ s0+ — the linked pair walks the
    // gust winds together (W at turn 5, S at turn 11, N at turn
    // 15) while the West Sail closes the rye order late. The
    // wheat quota (34, due 14) is the binding order; the rye
    // stone caps at 24 (30 is unwinnable). The gear is load-bearing
    // (the gear-blind plan loses on replay, wheat 26 of 34)
    // and the gusts are load-bearing (the gust-blind solver
    // finds NO solution). The link-blind plan clears at par —
    // the link helps here, it does not constrain. Greedy
    // finishes wheat 20 of 34 and rye 13 of 24. Random acting
    // wins 0/500.
    wind: [
      { dir: 2, str: 1 }, { dir: 3, str: 1 }, { dir: 4, str: 1 }, { dir: 5, str: 1 },
      { dir: 6, str: 3 },
      { dir: 7, str: 1 }, { dir: 0, str: 1 }, { dir: 1, str: 1 }, { dir: 2, str: 1 },
      { dir: 3, str: 1 }, { dir: 4, str: 3 },
      { dir: 5, str: 1 }, { dir: 6, str: 1 }, { dir: 7, str: 1 }, { dir: 0, str: 3 },
      { dir: 1, str: 1 }, { dir: 2, str: 1 }, { dir: 3, str: 1 }, { dir: 4, str: 1 },
      { dir: 5, str: 1 },
    ],
    gusts: [{ turn: 5 }, { turn: 11 }, { turn: 15 }],
    budget: 20, par: 17,
  },
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === id) || null;
}

// ------------------------------------------------------------------ wind
export function windAt(level, turn) {
  if (!level || turn < 1) return null;
  return level.wind[Math.min(turn, level.wind.length) - 1] || null;
}

export function gustAt(level, turn) {
  return !!level.gusts && level.gusts.some((g) => g.turn === turn);
}

// Compass distance between two notches (0..4): 0 is square-on,
// 1 is 45 degrees off, 2+ is 90 degrees or behind.
export function notchDiff(a, b) {
  const d = Math.abs(a - b) % NOTCHES;
  return Math.min(d, NOTCHES - d);
}

// Alignment factor: 2 = square-on (full), 1 = 45 degrees (half),
// 0 = 90 degrees or behind (nothing).
export function alignFactor(sailAngle, windDir) {
  const d = notchDiff(sailAngle, windDir);
  if (d === 0) return 2;
  if (d === 1) return 1;
  return 0;
}

// The catch of one sail on one turn, in sacks: alignment × wind
// strength, doubled on a gust turn when the sail sits square.
export function sailCatch(level, sailAngle, turn, opts = {}) {
  const wind = windAt(level, turn);
  if (!wind) return 0;
  const align = alignFactor(sailAngle, wind.dir);
  if (align === 0) return 0;
  let caught = align * wind.str;
  if (align === 2 && !opts.ignoreGusts && gustAt(level, turn)) caught *= 2;
  return caught;
}

// Split one sail's catch between the stones it drives, by ratio:
// floor per stone, the remainder to the first drive entry, so no
// power is lost to rounding — the split is uneven, never wasteful.
// With ignoreGears the whole catch goes to the first stone (the
// gear-blind bot's plan).
export function splitCatch(catchSacks, drive, opts = {}) {
  if (!drive || drive.length === 0) return [];
  if (opts.ignoreGears || drive.length === 1) {
    return [{ stone: drive[0].stone, amount: catchSacks }];
  }
  const total = drive.reduce((s, d) => s + d.ratio, 0);
  const parts = drive.map((d) => ({ stone: d.stone, amount: Math.floor((catchSacks * d.ratio) / total) }));
  const assigned = parts.reduce((s, p) => s + p.amount, 0);
  parts[0].amount += catchSacks - assigned;
  return parts;
}

export function countGears(level) {
  return level.sails.filter((s) => s.drive && s.drive.length > 1).length;
}

export function countLinks(level) {
  return level.sails.filter((s) => s.link).length;
}

export function countGusts(level) {
  return (level.gusts || []).length;
}

// ------------------------------------------------------------------ rigging
// Presentation strings for the depth systems (pure, no DOM): the
// gear readout names the driver sail and its ratio, so the HUD
// can say what the rigging does without the game layer
// re-deriving it. M4 unlocks these in the UI — at M1–M3 the link
// slot read as a locked "?" and the gear line printed the raw
// driver id ("linked to s0"); now every line names the sail.
export function linkPhrase(level, sail) {
  if (!sail || !sail.link) return null;
  const driver = sailById(level, sail.link.driver);
  const driverName = driver ? driver.name : sail.link.driver;
  if (sail.link.ratio === -1) return `${sail.name} counter-rotates to the ${driverName}`;
  if (sail.link.ratio === 2) return `${sail.name} rides the ${driverName} ×2`;
  return `${sail.name} rides the ${driverName} 1:1`;
}

// Short link phrase for a sail dial: "rides North Sail",
// "counter-rotates to North Sail", "rides North Sail ×2".
export function linkShort(level, sail) {
  if (!sail || !sail.link) return null;
  const driver = sailById(level, sail.link.driver);
  const driverName = driver ? driver.name : sail.link.driver;
  if (sail.link.ratio === -1) return `counter-rotates to ${driverName}`;
  if (sail.link.ratio === 2) return `rides ${driverName} ×2`;
  return `rides ${driverName}`;
}

// The gear readout: one line per sail — a shared drive names its
// stones and its ratio ("North Sail → Wheat Stone : Rye Stone
// (2:1)"), a single drive names its stone, and a linked sail
// names its driver and ratio. Joined with •, as the HUD shows.
export function gearLineFor(level) {
  const parts = [];
  for (const sail of level.sails) {
    if (sail.drive.length > 1) {
      parts.push(`${sail.name} → ${sail.drive.map((d) => level.stones[d.stone].name).join(' : ')} (${sail.drive.map((d) => d.ratio).join(':')})`);
    } else if (sail.drive.length === 1) {
      parts.push(`${sail.name} → ${level.stones[sail.drive[0].stone].name}`);
    }
    if (sail.link) parts.push(linkPhrase(level, sail));
  }
  return parts.join('  •  ') || 'No gears rigged today.';
}

// The gust turns of a day, in order — the chips toast names them.
export function gustTurns(level) {
  return (level.gusts || []).map((g) => g.turn);
}

// ------------------------------------------------------------------ sails
export function sailIndex(level, sailId) {
  return level.sails.findIndex((s) => s.id === sailId);
}

export function sailById(level, sailId) {
  return level.sails.find((s) => s.id === sailId) || null;
}

// Sails that can be angled directly: every sail that is not a
// follower of another sail. A driver sail is itself angleable.
export function angleableSails(level) {
  return level.sails.filter((s) => !s.link).map((s) => s.id);
}

// Followers of a sail, transitively, with their compounded ratio:
// angling `sailId` by `dir` drags follower f by ratio * dir.
export function linkedFollowers(level, sailId) {
  const out = [];
  const walk = (driverId, mult) => {
    for (const s of level.sails) {
      if (s.link && s.link.driver === driverId) {
        const ratio = mult * s.link.ratio;
        out.push({ id: s.id, ratio });
        walk(s.id, ratio);
      }
    }
  };
  walk(sailId, 1);
  return out;
}

export function mod(n, m) {
  return ((n % m) + m) % m;
}

// Pure angling: returns the new angles after angling `sailId`
// one notch in `dir` (+1 clockwise, -1 counter-clockwise), with
// linkage applied — or null when the sail cannot be angled
// directly (it is a follower) or does not exist.
export function applyAngle(level, angles, sailId, dir) {
  const sail = sailById(level, sailId);
  if (!sail || (dir !== 1 && dir !== -1)) return null;
  if (sail.link) return null; // a follower is driven, never angled directly
  const next = angles.slice();
  const idx = sailIndex(level, sailId);
  next[idx] = mod(next[idx] + dir, NOTCHES);
  for (const f of linkedFollowers(level, sailId)) {
    const fi = sailIndex(level, f.id);
    next[fi] = mod(next[fi] + f.ratio * dir, NOTCHES);
  }
  return next;
}

// ------------------------------------------------------------------ runs
export function createRun(level) {
  const run = {
    level,
    angles: level.sails.map(() => 0),
    ground: level.stones.map(() => 0), // sacks ground per stone, capped at quota
    turn: 0,
    phase: 'playing', // 'playing' | 'won' | 'lost'
    failReason: null, // 'late' | 'budget'
    score: 0,
    scoreParts: { clear: 0, orders: 0, spare: 0 },
    deniedReason: null,
    lastEvent: null,
  };
  return run;
}

export function startRun(levelId) {
  const level = levelById(levelId);
  if (!level) return null;
  return createRun(level);
}

export function ordersDone(run) {
  return run.ground.filter((g, i) => g >= run.level.stones[i].quota).length;
}

// The wind blows at the current sail angles: every sail catches
// what its alignment allows, and the catch is shared between the
// stones it drives. Returns the per-sail catches and the orders
// completed by this blow.
function blowWind(run, opts = {}) {
  const turn = run.turn;
  const catches = [];
  const newly = [];
  run.level.sails.forEach((sail, i) => {
    const caught = sailCatch(run.level, run.angles[i], turn, opts);
    catches.push({ sail: sail.id, angle: run.angles[i], caught });
    if (caught <= 0) return;
    for (const part of splitCatch(caught, sail.drive, opts)) {
      const stone = run.level.stones[part.stone];
      if (!stone) continue;
      const before = run.ground[part.stone];
      run.ground[part.stone] = Math.min(stone.quota, before + part.amount);
      if (before < stone.quota && run.ground[part.stone] >= stone.quota) newly.push(stone.id);
    }
  });
  return { catches, newly };
}

function resolveTurn(run) {
  if (run.ground.every((g, i) => g >= run.level.stones[i].quota)) {
    run.phase = 'won';
    const spare = run.level.budget - run.turn;
    run.scoreParts = {
      clear: 1000,
      orders: 300 * run.level.stones.length,
      spare: 50 * spare,
    };
    run.score = run.scoreParts.clear + run.scoreParts.orders + run.scoreParts.spare;
    return;
  }
  // Late beats budget: a deadline passed unground ends the day
  // even on the turn the budget would also run out. The deadline
  // is a hard wall: an order incomplete at the end of its
  // deadline turn is lost on that turn (win on the deadline turn
  // still beats late — the win check above runs first).
  for (let i = 0; i < run.level.stones.length; i++) {
    const stone = run.level.stones[i];
    if (run.ground[i] < stone.quota && run.turn >= stone.deadline) {
      run.phase = 'lost';
      run.failReason = 'late';
      run.scoreParts = { clear: 0, orders: 300 * ordersDone(run), spare: 0 };
      run.score = run.scoreParts.orders;
      return;
    }
  }
  if (run.turn >= run.level.budget) {
    run.phase = 'lost';
    run.failReason = 'budget';
    run.scoreParts = { clear: 0, orders: 300 * ordersDone(run), spare: 0 };
    run.score = run.scoreParts.orders;
  }
}

// act(run, action) — the ONE public input. Returns true when the
// action was taken (a turn spent); false + run.deniedReason when
// it was refused and no turn was spent (cheap failure, named).
// Actions: { type: 'angle', sail: <sail id>, dir: +1|-1 } |
// { type: 'wait' }.
export function act(run, action) {
  if (!run || run.phase !== 'playing') {
    if (run) run.deniedReason = 'none';
    return false;
  }
  if (!action || typeof action !== 'object') {
    run.deniedReason = 'none';
    return false;
  }
  if (action.type === 'wait') {
    run.deniedReason = null;
    run.turn += 1;
    const blow = blowWind(run);
    run.lastEvent = { type: 'wait', newly: blow.newly, catches: blow.catches, turn: run.turn, gust: gustAt(run.level, run.turn) };
    resolveTurn(run);
    return true;
  }
  if (action.type === 'angle') {
    const sail = sailById(run.level, action.sail);
    if (!sail || (action.dir !== 1 && action.dir !== -1)) {
      run.deniedReason = 'none';
      return false;
    }
    if (sail.link) {
      run.deniedReason = 'locked';
      return false;
    }
    run.deniedReason = null;
    const next = applyAngle(run.level, run.angles, action.sail, action.dir);
    run.angles = next;
    run.turn += 1;
    const blow = blowWind(run);
    run.lastEvent = {
      type: 'angle',
      sail: action.sail,
      dir: action.dir,
      angles: run.angles.slice(),
      newly: blow.newly,
      catches: blow.catches,
      ground: run.ground.slice(),
      turn: run.turn,
      gust: gustAt(run.level, run.turn),
    };
    resolveTurn(run);
    return true;
  }
  run.deniedReason = 'none';
  return false;
}

// ------------------------------------------------------------------ ranks
export function rankFor(run) {
  if (!run || run.phase !== 'won') return null;
  const over = run.turn - run.level.par;
  if (over <= 1) return 'S';
  if (over <= 4) return 'A';
  return 'B';
}

// ------------------------------------------------------------------ solver
// Exact BFS over (angles x ground x turn). The turn is the BFS
// depth, so the first win found is the par. The wind schedule is
// a function of the turn, so the turn stays in the visited key —
// two paths reaching the same angles and ground at different
// turns face different winds ahead. Deadline and budget prune
// dead branches (late beats budget, as in resolveTurn).
// opts: { ignoreGears, ignoreGusts, ignoreLinks } for the
// gear-blind, gust-blind and linkage-blind bots. With ignoreGears
// a shared sail's whole catch goes to its first stone; with
// ignoreGusts no gust ever doubles a catch; with ignoreLinks
// every sail is angleable directly and no follower is dragged.
function bfsSolve(level, startAngles, startGround, baseTurn, opts = {}) {
  const stones = level.stones;
  const allDone = (ground) => ground.every((g, i) => g >= stones[i].quota);
  const keyOf = (angles, ground, turn) =>
    angles.join(',') + '|' + ground.join(',') + '|' + turn;
  const queue = [{ angles: startAngles.slice(), ground: startGround.slice(), depth: 0, prev: -1, action: null }];
  const seen = new Set([keyOf(startAngles, startGround, baseTurn)]);
  let head = 0;
  while (head < queue.length) {
    const stateIndex = head;
    const state = queue[head++];
    const turn = baseTurn + state.depth;
    if (allDone(state.ground)) {
      const path = [];
      let idx = stateIndex;
      while (queue[idx].action) {
        path.push(queue[idx].action);
        idx = queue[idx].prev;
      }
      path.reverse();
      return { turns: turn, path };
    }
    if (turn >= level.budget) continue;
    const angleable = opts.ignoreLinks
      ? level.sails.map((s) => s.id)
      : angleableSails(level);
    const actions = [];
    for (const sailId of angleable) {
      actions.push({ type: 'angle', sail: sailId, dir: 1 });
      actions.push({ type: 'angle', sail: sailId, dir: -1 });
    }
    actions.push({ type: 'wait' });
    for (const action of actions) {
      let nextAngles = state.angles;
      if (action.type === 'angle') {
        if (opts.ignoreLinks) {
          const idx = sailIndex(level, action.sail);
          nextAngles = state.angles.slice();
          nextAngles[idx] = mod(nextAngles[idx] + action.dir, NOTCHES);
        } else {
          nextAngles = applyAngle(level, state.angles, action.sail, action.dir);
          if (!nextAngles) continue;
        }
      }
      const newTurn = turn + 1;
      // The wind blows at the new angles: replicate blowWind
      // over a copied ground array (pure, no run needed).
      const newGround = state.ground.slice();
      level.sails.forEach((sail, i) => {
        const caught = sailCatch(level, nextAngles[i], newTurn, opts);
        if (caught <= 0) return;
        for (const part of splitCatch(caught, sail.drive, opts)) {
          const stone = stones[part.stone];
          if (!stone) continue;
          newGround[part.stone] = Math.min(stone.quota, newGround[part.stone] + part.amount);
        }
      });
      // Late check: any order still unground at the end of its
      // deadline turn ends the run (the deadline is a hard wall).
      let late = false;
      for (let i = 0; i < stones.length; i++) {
        if (newGround[i] < stones[i].quota && newTurn >= stones[i].deadline) { late = true; break; }
      }
      if (late) continue;
      const key = keyOf(nextAngles, newGround, newTurn);
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({
        angles: nextAngles,
        ground: newGround,
        depth: state.depth + 1,
        prev: stateIndex,
        action,
      });
    }
  }
  return null;
}

export function solve(level, opts = {}) {
  const startAngles = level.sails.map(() => 0);
  const startGround = level.stones.map(() => 0);
  // A level whose orders are already ground at the start (quota
  // 0) has par 0 — the design must not do this.
  return bfsSolve(level, startAngles, startGround, 0, opts);
}

export function solveFromRun(run, opts = {}) {
  if (!run || run.phase !== 'playing') return null;
  return bfsSolve(run.level, run.angles, run.ground, run.turn, opts);
}

// ------------------------------------------------------------------ rng
// mulberry32 — deterministic seeded RNG for the bot harness (the
// sim itself never rolls dice).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
