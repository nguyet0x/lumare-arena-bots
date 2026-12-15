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
