# Galehouse

**A 3D windmill-sail puzzle.** A windmill on a sea cliff at dawn. Angle the cream canvas sails of the mill so the dawn wind grinds every grain order before its deadline — while the wind shifts, the gears share the power, and the days run out.

Angle one sail one notch per turn. The wind blows after every action — a sail catches it by alignment (square-on full, 45° half, 90° or behind none), and the caught wind grinds the grain fed to the millstones. A ground order stays ground — its sack fills gold by the mill door and the millstone glows. A turn that grinds nothing still moves the sails — positioning is never wasted, but the day is short.

**Play it:** https://namdev-muse.github.io/galehouse/

**v1.0.0 — released 2026-12-11.** The full release: 12 days with solver-certified pars, gear/gust/link depth systems, and the PEAK graphics & menu pass (procedural textures, authored silhouettes, showpiece menu). Playtested FUN in a real browser — every day clears at par, and a wrong line loses.

![Menu](docs/screenshots/menu-1280x720.png)
![Active play](docs/screenshots/gameplay-1280x720.png)
![Mid-day — the North Sail is square](docs/screenshots/gameplay-mid-1280x720.png)
![Day complete](docs/screenshots/complete-1280x720.png)
![Day 3 — the first gear](docs/screenshots/mill3-1280x720.png)

## How to play

- **One sail per turn.** Click a sail — or its timber dial buttons, or press its number key (Shift+number angles it the other way) — and the sail steps one notch. The wind blows after every action, so **Space** waits a turn and still grinds at the current angles.
- **Grind every order** — each millstone asks for grain by its deadline — inside the turn budget. A ground order stays ground: its sack fills gold and the stone glows.
- **The wind is the puzzle.** The wind-rose board shows the day's wind (direction + strength) and the next three turns — state, never an oracle. A sail must be walking toward the coming wind before it arrives: the south-west wind is three notches away, so a sail that starts walking on turn 1 grinds on turn 3, and one that waits for the wind arrives three turns late.
- **Gears share the power.** One sail can drive two stones at a fixed ratio (2:1 on Day 3) — its catch is split between them, so feeding the stone that is due first is the decision.
- **Gusts.** On a gust turn, a sail square to the wind catches double. The wind-rose marks the gust (⚡) — plan the square sail around it.
- Denied turns cost nothing and always name the reason (locked sail, no such sail). There is **no suggested sail**: reading the wind-rose is the skill.
- Score: 1000 for clearing, 300 per order, 50 per turn spare. Best score and rank (S at par · A within 2 · B any other clear) are saved per day; clearing unlocks the next. Restart is instant with a fresh dawn.

## Days (M2 — 12 days)

| Day | Name | Stones | Orders | Par | Notes |
|---|---|---|---|---|---|
| 1 | First Wind | 1 | Wheat 30, due turn 6 | 6 | The tutorial: both sails must walk three notches west together — one sail alone grinds 24, the order needs 30 |
| 2 | Two Orders | 2 | Wheat 16, due turn 4 · Barley 12, due turn 6 | 6 | Two stones, staggered deadlines — sequencing |
| 3 | The First Gear | 2 | Wheat 18, due turn 8 · Rye 19, due turn 8 | 8 | The North Sail drives both stones 2:1 — prioritization; gust at turn 5 |
| 4 | The Long Walk | 1 | Wheat 56, due turn 9 | 9 | The south wind is four notches away — both sails walk it together; the sail left behind still grinds the north wind |
| 5 | Crosswinds | 2 | Wheat 28, due turn 10 · Barley 20, due turn 10 | 10 | The wind walks around the compass — a sail that sits still is left behind |
| 6 | The Barley Rush | 2 | Wheat 32, due turn 11 · Barley 28, due turn 7 | 11 | Barley due early, wheat late; the West Sail splits 2:1 — the gear is load-bearing |
| 7 | The Linked Pair | 2 | Wheat 32, due turn 12 · Barley 44, due turn 12 | 12 | The South Sail is geared to the North Sail (+1) — two sails move for one turn; the link-blind solver finds no solution |
| 8 | Two Gears | 2 | Wheat 32, due turn 13 · Rye 40, due turn 13 | 13 | Two mirrored 2:1 gears; the wind steps around the compass — the gears are load-bearing |
| 9 | The Gust Line | 2 | Wheat 40, due turn 14 · Rye 28, due turn 14 | 14 | The wind walks one notch per turn and pauses with a gust at 6, 10, 14 — the gusts are load-bearing |
| 10 | Three Orders | 3 | Wheat 22, due turn 10 · Barley 22, due turn 13 · Rye 22, due turn 15 | 15 | Three stones, staggered deadlines — every turn is triage; the turn-8 gust is load-bearing |
| 11 | The Counterweight | 3 | Wheat 28, due turn 16 · Barley 20, due turn 12 · Rye 19, due turn 17 | 16 | The South Sail counter-rotates (−1) — the pair can never both be square except on a north or south wind; gear-, gust- and link-blind all fail |
| 12 | The Dawn Gale | 3 | Wheat 34, due turn 14 · Barley 24, due turn 17 · Rye 24, due turn 17 | 17 | The climax: a 2:1 gear, a +1 link, three gusts, three orders, a walking wind |

Pars are solver-certified (exact BFS over sail angles × grain ground × turn) and strictly increasing from Day 3 on (the tutorial pair D1/D2 share par 6). Budgets are par + 3. Random acting wins 0/500 on every day (asserted in `tests/bot.js`).

## Depth systems (seeded at M1, planted at M2, live at M4)

- **Gear linkage** — sails drive stones by fixed ratios; a sail's catch is split between the stones it drives. Live on Days 3, 6, 8, 11, 12; the gear-blind solver's plan loses on replay on all of them (and finds no solution on Day 11 — without the gear there is no rye at all).
- **Wind & gusts** — the wind shifts on a fixed schedule; a gust turn doubles the catch of sails square to the wind. The gusts are load-bearing on Days 9–12: the gust-blind solver finds no solution on any of them (the weak walking wind alone cannot carry the day).
- **Sail linkage** — a follower sail is geared to its driver and cannot be angled directly. Live on Days 7 (+1), 11 (−1, the counterweight) and 12 (+1); the link-blind solver finds no solution on Day 7 and its plan dies on replay on Day 11.
- **Grain orders & deadlines** — every order has a quota and a hard deadline (an order incomplete at the end of its deadline turn loses that turn). Deadlines live in every day.

## Tech

- Three.js 0.160.0 via pinned jsdelivr import map, no build step, static files on GitHub Pages.
- Pure deterministic sim in `physics.js` (no DOM, no Three.js, no `Math.random`); an exact solver certifies every par.
- Web Audio mill creaks and grind noise plus generative dawn music that gains a voice per ground order.
- Desktop-first 1920×1080, mouse + keyboard, discrete taps only — no holds.

## Development

```bash
npm test            # smoke + bot harness (anti-slop gates)
npm run render-check # headless browser: menu, real-click playthrough, denials, a11y
npm run tail-check   # deep links, a11y toggles, portrait, HUD overflow
npm run screenshots  # size sweep + docs/screenshots copies
npm run sweep-remainder # the 2560x1080 / 1080x2340 / gameover shots (needs a non-swiftshader browser)
npm run serve        # serve locally on :8963
```

Deep links for playtesting (not in the player UI): `?mill=N` starts that day if unlocked; `?unlock=1` unlocks all days.
