# Galehouse — Devlog

## v0.1.0 — M1: the mill turns (2026-12-10)

The core is in: three days, a deterministic sim, and the full shell — menu with a live demo, HUD, dials, wind-rose, juice, music, and the headless gates. The windmill on the sea cliff at dawn: stone tower, timber cap, four-sail rotor with pitch-showing canvas panels, millstones with grain sacks that fill gold, sea and cliff, drifting clouds, gust streaks.

**The gate outranks the sketch.** The design sketch said Day 1 is one sail, one stone, steady wind. That is mathematically incompatible with the anti-slop gate: with one sail and a steady wind, the greedy bot (angle nearest to the wind) clears it, and random acting flails into it. So Day 1 as built has two sails and a shifting wind (south-east at turns 1–2, south-west at turns 3–6): the lesson is pre-positioning — both sails must walk three notches west together, because one sail alone grinds 24 by turn 6 and the order needs 30. Greedy grinds the south-east wind first, reaches the south-west wind three turns late, and finishes on 18. Random acting wins 0/500 (verified over 1000 runs). The same lesson carries Days 2 and 3: staggered deadlines (sequencing) and a shared 2:1 gear (prioritization — the gear-blind solver's plan loses on replay, wheat short by 3).

**Hard-wall deadlines.** An order incomplete at the end of its deadline turn loses on that turn (the `>=` in both `resolveTurn` and the solver's late-prune); winning on the deadline turn still beats the late check. This replaced the softer Starwheel semantics — a deadline that can be missed by a turn is not a deadline.

**Bugs fixed in the M1 run:**
- *Canvas clicks missed the sails.* `sailScreen()` projected the panel group's origin — the spar — while the raycast only tests the panel meshes, 0.95 units to the side. It now projects the panel mesh itself, and the click lands. The rotor was also hiding behind the top HUD: the dials and wait button moved to a pinned bottom bar and the camera pulled back (22 units, look-at 5.5) so the rotor sits in the clear middle band.
- *R did nothing on the end screens.* The key handler guarded `r` behind `phase === 'playing'`, so restarting from complete/game over was dead. R now restarts from playing, complete, game over and pause.
- *Restart wiped its own feedback.* `restartLevel()` counted the restart before `startLevelById` reset the feedback bundle. It counts after the reset now.
- *The wind-rose lied about the compass.* Day 1's wind dir 3 was labelled north-east in the hint and the test; dir 3 is south-east (DIRS: N, NE, E, SE…). The hint, the physics comment and the render check now say south-east / south-west.
- *The loss sun-dim wait was too short for swiftshader.* The sun eases over ~17 frames and the frame delta is clamped to 0.05s, so under swiftshader it takes tens of seconds; the check waits 60s with interval polling. (A real browser does it in under a second.)
- *Re-navigation hangs under swiftshader.* The D3/D2 sections of the render check re-navigated the same page and never reached 'playing'. They now open fresh pages, as the tail check already did.
- *The screen-reader status never cleared.* `hideToast()` cleared the visible toast but not `#sr-status`, so stale warnings sat in the page text after restarts (found via the Starwheel M3 lesson, fixed before it bit here).

**The gates held:** smoke 157/157, bot all gates (decision clears all 3 at par; random 0/500 everywhere; greedy fails all 3; no-input fails; gear-blind fails D3), render-check green (real canvas + dial playthrough clears Day 1 at par 6, score 1450, Rank S; D2/D3 clear at par through fresh pages), tail-check green.

**Known gaps (for M2+):** the live-browser FUN playtest by eye is still owed — the headless harness proves the game is winnable and the gates hold, not that it feels fun in a human hand. The 2560×1080 / 1080×2340 size sweep is captured by `tests/sweep-remainder.js` (swiftshader cannot produce those captures; a live browser can). The gust is scheduled on Day 3 but is not load-bearing there — the gust-blind gate lands at M4.
