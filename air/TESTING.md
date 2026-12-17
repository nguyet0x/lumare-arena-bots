# Air testing — thanh-nguyet-air

Official simulator (`tools/air-sim.mjs` + `tools/air-test.mjs` from
api.battle.training), rules air-s1.0.0-proto.6. Both sides, every house squad.

## Baseline: official starter

`node air-test.mjs starter-air.js` (6 seeds, 96 games)

- **7 won, 66 lost, 23 drawn.** Points mostly 0; eliminated by turner/boomer/ace/hauler.

## Iteration log (3 seeds, 48 games each)

| Version | Result | Note |
|---|---|---|
| v1 Warden+Warden+Kestrel, intercept/missiles/flare-break/bombing | 28W–20L | Big jump from starter |
| v2 shorter launch ranges + aim offsets + wider separation | 14W–34L | Worse: enemy locks first; reverted |
| v3 = v1 restored | 28W–20L | Deterministic, confirms v1 |
| Squad sweep: Lance+Warden+Kestrel | 29W–19L | Adopted |
| Squad sweep: 3×Kestrel | 25W–23L | |
| Squad sweep: Anvil+Warden+Kestrel | 22W–26L | Bomber too vulnerable |

## Final (Lance+Warden+Kestrel, 6 seeds, 96 games)

`node air-test.mjs controller.js --seeds 6`

- **63 won, 33 lost, 0 drawn.**
- drone 12–0, runner 12–0, rammer 12–0, turner 9–3, striker 7–5,
  boomer 3–9, ace 4–8, hauler 4–8.
- Weaknesses, honestly: still loses to boomer/ace/hauler more often than not;
  losses include collisions (19), ground impacts (35) and tail-gun deaths
  chasing bombers. Slowest local tick ~62 ms in Node (house runner figure;
  ladder sandbox budget is bytecode-counted, upload smoke test will tell).

## v2 pull-out-aware terrain guard (review iteration)

Upload label: v2 (live is v1).

`node air-test.mjs controller.js --seeds 12` (192 games, same seeds for both
builds)

- **156 won, 36 lost, 0 drawn** (before: 129 won, 63 lost).
- drone 24–0, runner 24–0, rammer 24–0, turner 21–3, boomer 12–12,
  ace 13–11, striker 22–2, hauler 16–8.
- Change: the terrain guard no longer uses a flat 650 m / 8-tick margin. It
  looks 10 ticks ahead every tick and requires the height actually needed to
  pull out of the current descent, `v_z² / (2·9.81·(n_avail·0.6 − 1))`, plus
  0.8 s of reaction; `n_avail = min(gAvailable, gMax)`. The steer pull cap is
  now clamped by `gAvailable` so it stops commanding lift the wing cannot
  make. Across the 192 games our aircraft losses (official runner tally) are
  149, of which ground impacts 14 (baseline 250 aircraft / 104 ground).
- 6-seed check: 63–33 → 80–16.
- Not changed: bombs almost never drop (0 drops in the previous build, 2 in
  this one, 0 hits; a loosened trigger gave 37 drops and still 0 hits, because
  the blast radius is 6 m and the wind is not reported) and radar missiles
  still run ~1/3 hit rate. Next candidates, see the review notes in the PR.
