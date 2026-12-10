# Galehouse — Devlog

## v1.0.0 — M6: release (2026-12-11)

Release-only: version bump to 1.0.0, README + DEVLOG refresh, final verification, release tag v1.0.0. No gameplay, feel or UI code changed from the playtested v0.5.0 build — the sim, the days, the depth systems and the PEAK graphics pass are exactly as live-playtested.

**The gates held:** M1–M5 all DONE and playtested GO in a real browser (D1/D9/D12 Rank S at par on v0.5.0; wrong-line D12 loses — the depth systems bite). Visual scorecard 2.5 average, no category below 2 (hero/world 3; lighting/UI 2 — the named target-3 misses stand as known polish, not blockers). Self-tests on the release build: smoke 350/350, bot all gates, render-check 85/85, tail-check 13/13, zero console errors. The swiftshader "dark pill" near the chip row was resolved live as a toast-box compositor artifact — absent in real Chrome at D12 turn 10.

**Known gaps:** lighting and UI sit at 2, not the target 3 (the tower's shadow side is still flat in places; the gear line wraps to two lines on D12). The grind-dust bursts read blobby in stills and the gust streak is a 1.1s transient — both judged live, not from screenshots. None of these is game-breaking; all are recorded here rather than patched into the release build.

## v0.5.0 — M5: graphics & menu max-out (2026-12-10)

No sim changes — the depth systems were already load-bearing (M2/M4). M5 is the PEAK pass: the mill, the cliff, the sea and the menu are authored now, not extruded. The M4 scorecard's weak category was materials (1: flat tower, flat sails); the wind-next chips could sit under the rotor arm; the menu was a flat cream slab hiding the mill.

**Procedural textures on every surface.** Coursed slate stone on the tower (staggered blocks, mortar lines, per-stone shade), canvas weave with seams and sun-bleach on the sails, timber grain on the cap/door/spars/fence, strata bands on the cliff, burlap weave on the sacks, streaked dawn water on the sea — all canvas-authored in game.js, shared per role, and asserted by the render check (`materials()`).

**Authored silhouettes.** The tower gains a stone trim ring at its foot and a timber gallery ring with railing under the cap, plus a brass finial; the sails gain a lattice frame (side rails, five battens, brass tip caps); each millstone gains a timber hopper and chute; boulders anchor the cliff foot and a stone path runs from the door to the fence. The sea gains four drifting white-capped wave ridges, and the dawn sun gains a soft glow sprite.

**Light, deliberately.** A cool western fill light rims the tower against the sky, exposure eased to 1.0, and soft blob contact shadows ground the tower, the stones and the door sacks. The sky gradient gains a dawn-rose band at the horizon.

**The wind-rose moved.** The forecast chips now sit at the right edge of the HUD, clear of the rotor's sweep, and the camera framing pulls back slightly — asserted by the render check (`layout()`: the rotor's highest reach clears the chips' bottom edge). The gear line still wraps to two lines on D12 and fits.

**The menu is a showpiece.** The panel is narrower and drawn to the left on wide screens over a lighter backdrop, so the live mill, the sea and the dawn sun read on the right; the title's gold drifts across the letters like dawn light. The version number is off the menu entirely (the skill: no dev text on player-facing screens) — the live version is verified from the shipped game.js header instead. Existing saves still load (seeded v0.4.0 save asserted in the render check).

**Deploy hardening.** `game.js` and `style.css` load with a `?v=0.5.0` cache-buster (and game.js imports `physics.js?v=0.5.0`), so a push can no longer serve a new index.html with a stale game.js — the mixed-version window that cost M4 its first live pass.

**The gates held:** smoke 350/350, bot all gates (unchanged sim), render-check 80/80 + M5 checks, tail-check 13/13, zero console errors. Motion-sequence evidence (anticipation → impact → aftermath → settled) captured in screenshots.js alongside the late-game and fail states.

## v0.4.0 — M4: depth systems, unlocked in the UI (2026-12-10)

No sim changes — the gears, gusts and links were already load-bearing (M2 proved the blind bots fail the late days). M4 is legibility: the systems were hidden behind a locked "?" slot in the HUD, and the gear line printed a raw sail id. Now the mill's rigging can be read.

**The gear readout names the driver and the ratio.** "South Sail is linked to s0" is gone. The readout now reads "North Sail → Wheat Stone : Barley Stone (2:1) • East Sail rides the North Sail 1:1 • West Sail → Rye Stone" (D12), and counter-rotation gets its own wording: "South Sail counter-rotates to the North Sail" (D11). The phrasing lives in pure helpers in physics.js (`gearLineFor`, `linkPhrase`, `linkShort`) and is unit-tested in smoke.js — the HUD only renders it.

**The "?" slot is unlocked.** The links chip read "Links: ? (locked)" on every linkless day, and its toast claimed the slot was "locked until Day 4" — stale since M2, when the first link landed on Day 7. It now reads "Links: none today" and the toast says links first appear on Day 7. All three chips name this day's rigging instead of a generic rule card: the geared sail and its ratio, the actual gust turns ("turns 6, 10 and 14"), the actual link.

**A linked sail's denial names its driver.** Angling a follower used to toast a generic "linked to another". It now toasts "Linked sail — East Sail rides the North Sail 1:1 — angle the North Sail and it follows." The follower dials name the driver too ("Barley Stone · rides North Sail", "· counter-rotates to North Sail"), and How to Play gains a Links line.

**The gates held:** smoke 350/350 (+9 M4 checks), bot all gates (unchanged sim), render-check 80/80 (+13 M4 checks: driver+ratio readout on D7/D11/D12, day-specific chip toasts, denial naming the driver, rank badge on the complete screen and the day-select card), tail-check 13/13, zero console errors.

**M4 scorecard (baseline — M5 is the max-out pass):** 1.9 average on active-play shots (D1 mid-play, D3 gear day, D12 late game, fail state). Materials is the below-bar category (1: flat tower, flat sails — no stone courses, no canvas weave, no timber grain); the wind-next chips can sit under the rotor arm. Both are M5 work; the PEAK bar (no category <2, avg ≥2.5) is not met yet, and M4 does not pretend otherwise.

**Known gaps (for M5+):** the full screenshots.js sweep timed out on its D2 page load under swiftshader (60s); the missing shots were captured by a targeted script instead, and the fail-state panel evidence comes from render-check (the sweep's fail capture raced the panel under swiftshader — same family as the M3 pop lesson, not a game bug). The 2560×1080 / 1080×2340 size sweep is still captured by `tests/sweep-remainder.js` for a live browser.

## v0.3.0 — M3: feel & juice (2026-12-10)

No new days, no sim changes — the whole milestone is the feedback tier, closing the gaps the M1/M2 audit found. Every event now fires a complete bundle, and two wires that were set but never read are connected.

**The dead wires.** `grindPulse` was set on every grinding turn and exposed to the test hook, but nothing in the game ever read it — the HUD score never moved when the mill ground. It now pops the score readout (`setGrindPulse`, scale 1.12, eased back in the animate loop). `pulsingPips` was the same story: set on every completed order, never consumed. A just-ground order card now pops in the HUD (`just-ground` + `pip-pop` keyframes), clearing after two seconds so a later repaint never replays it.

**The uneven bundles.** The gust pop ("☁ Gust! Square sails catch double") fired on the angle path but not on the wait path — waiting into Day 3's turn-5 gust played the streak and the sound with no words. Both paths now show it. The loss had trauma but no hit-stop, where the win has both — every loss now lands with a 0.06s hit-stop. And a missed deadline sounded exactly like a day run out: a late loss now gets its own sting (`SFX.stale`, two low detuned tones) while a timeout keeps the low fall, and the game-over title ("The order went stale") is asserted.

**The thin bundles.** Restart was a toast and a counter — a fresh start now gets a rising chime and a small shake-settle. The miss already had its bundle; it is now timed: the toast, tone, puff and shake land within 100ms of the tap (asserted in the render check with an in-page timed click).

**The gates held:** smoke 341/341, bot all gates (unchanged — the sim is untouched), render-check 66/66 (four new M3 checks: miss <100ms, score pop, just-ground card pop, wait-path gust bundle; the late-loss check now also asserts the stale title), tail-check 13/13, zero console errors.

**Known gaps (for M4+):** the 2560×1080 / 1080×2340 size sweep is captured by `tests/sweep-remainder.js` (swiftshader cannot produce those captures; a live browser can). The M4 depth systems and the M5 graphics/menu max-out are still ahead.

## v0.2.0 — M2: the mill's full round (2026-12-10)

Twelve days now, pars 6, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17 (strictly increasing from Day 3 on). The new days teach one thing each and then combine them: the long walk (D4), the walking wind (D5), the barley rush with a 2:1 gear (D6), the first link — two sails for one turn (D7), two mirrored gears (D8), the gust line where the gusts do the work (D9), three orders under staggered deadlines (D10), the counterweight — a sail that turns the other way (D11), and the dawn gale, everything at once (D12).

**The park lesson (D5).** The first D5 alternated east and west every turn — but both sails could park on one wind and grind both stones, and random acting flailed into a win 1/500 (base 12000, seed 29: both sails walk west and wait). A level where all sails can sit on one wind is parkable by construction — one-wind always grinds at least as much as the split, for every stone. The fix was a walking wind (east → south-east → south → south-west → west → north-west → north): a sail that sits still is left behind, and random wins 0/500 across all five seed bases. The lesson is recorded in the D5 physics comment.

**The capacity lesson (D11).** The counterweight level's rye stone is fed only by the West Sail's one-third gear share, and 19 sacks is exactly the day's capacity — 20 is unwinnable (the solver proves it). Gear-blind and gust-blind find no solution there; the link-blind plan dies on replay. D11 is the first day where all three blind bots fail.

**The heap lesson (D12).** The D12 link-blind BFS explores ~50s of state and OOMs under Node's default 2GB heap. The test scripts and the CI workflow now run Node with `--max-old-space-size=4096`. The game itself is unaffected — the in-browser solver only ever runs the real (fast) search.

**M1 polish fixes, all four:** the day-intro hint moved out of the top toast into its own banner above the sail dials (it hid the wind-rose forecast rows); the Day 1 hint now states the key fact (one sail alone grinds 24, the order needs 30); the wind-rose big read carries its turn label (`T5 · SW ⚡`) so a gust is never mistaken for the wind that just blew; returning to the menu now rebuilds the level grid, so the "N of 12 days ground" counter refreshes after a win.

**The gates held:** smoke 341/341, bot all gates (decision clears all 12 at par; random 0/500 everywhere; greedy fails all 12; no-input fails; gear-blind fails D3/D6/D8/D11/D12; gust-blind finds no solution on D9–D12; link-blind finds no solution on D7 and dies on replay on D11), render-check green (including the new Day 12 late-board checks), tail-check green.

**Known gaps (for M3+):** the 2560×1080 / 1080×2340 size sweep is captured by `tests/sweep-remainder.js` (swiftshader cannot produce those captures; a live browser can). The M3 feel-and-juice pass and the M5 graphics/menu max-out are still ahead.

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
