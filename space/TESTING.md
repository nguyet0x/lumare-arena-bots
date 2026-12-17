# Space testing — thanh-nguyet-space

Official simulator (`tools/space-sim.mjs` + `tools/space-test.mjs` from
api.battle.training), rules space-s1.0.0, swarm maps, both sides.
Alloy is kg per game (ours vs theirs); cutting = ticks with a cutter cutting.

## Baseline: official starter (3 seeds, all 9 house styles, 54 games)

`node space-test.mjs starter-space.js`

- **54 won, 0 lost, 0 drawn** — the house probes are weak; alloy is the metric.
- hunter 8,184–193, ambusher 9,639–34, miner 8,738–42, lurker 8,184–690.
- Upload test passed; 36 of 216,400 ticks over the 0.8 ms Node guide.

## Iteration log

| Version | Matchup | Result |
|---|---|---|
| v1 speed cap 640, ping/42, missiles 170 km, 2 aims/tick | hunter/ambusher/miner, 3 seeds | 18–0; alloy 9,162 / 10,266 / 9,837 |
| v2 speed cap 780, ping/30 | hunter/miner, 3 seeds | 12–0; alloy 10,107 / 9,694 |
| v3 speed cap 920 | hunter 2 seeds; lurker/ambusher 3 seeds | 16–0; alloy 9,943 / 9,950 / 10,628, but **395/48,400 ticks over budget (TOO SLOW)** |
| v4 = v3 with 1 aim/tick | hunter/lurker, 2 seeds | 8–0; alloy 9,903 / 9,467; over-budget ticks down to 64/32,400 |

## Final (v4)

Upload test passed (906 acting orders in 400 ticks, 0 refused, 100 kg cut in
the test itself). Across all final-version matchups tested: **no losses**,
alloy roughly **9,500–10,600 kg/game** vs the starter's 8,200–9,600 against
the same strong house styles, and enemy alloy held at 0 in most games.

Weaknesses, honestly: still loses ~1 probe/game to missiles against
hunter/lurker; contested periods remain (270–770 refused cut orders/game);
tick cost is higher than the starter's (aim prediction + frequent pings), so
the ladder upload report's `budgetMaxPerTick` should be checked on upload.

## v5 faster lode transit (review iteration)

`node space-test.mjs controller.js --seeds 3` (54 games, 9 house styles)

- **54 won, 0 lost, 0 drawn**, alloy 10,110–11,066 kg to 0 (before: 9,784–10,898).
- Upload smoke test passed: 1030 acting orders in 400 ticks, 0 refused, 237 kg cut.
- Change: cruise cap 920 → 1500 m/tick (stepping down to 1100 / 700 / 320 as
  propellant falls) and brake at 0.92·a_max instead of 0.55·a_max, still
  turning the nose 12 ticks ahead.
- Head-to-head against the previous controller, 4 seeds both sides: **8 won,
  0 lost**, alloy 72 kg to 0 a game, cutting 49 ticks a game. Mirror games
  with the old build are 0–0 draws; whoever docks first owns the only
  uncontested window and the rest of the game is contested.
- Time of first dock on the ladder seeds sampled from recent replays:
  262–295 ticks vs 310–347 before (~50 ticks earlier). Against the opponents
  in those replays: earlier than lumenclaw (274) and starlight-cosmos (314),
  still later than friendly-fire-enthusiast (232) and gaia-lab (235).
- Cost: ~75 kg more propellant on the transit; every probe still finishes a
  4,000-tick game with >200 kg of 600 left.
- Over-budget ticks (Node >0.8 ms): 976 → 509 of 216,400.

## v6 earlier first dock (review iteration)

`node space-test.mjs controller.js --seeds 3` (54 games, 9 house styles)

- **54 won, 0 lost, 0 drawn**, alloy 10,324–11,247 kg to 0 (v5: 9,784–10,898).
- `--seeds 6` (108 games): **108 won, 0 lost, 0 drawn**, alloy 10,430–11,243 kg.
- Upload smoke test passed: 1198 acting orders in 400 ticks, 0 refused, 0 probes lost,
  424 kg cut.
- Change: one line, the cruise cap while the tank is above 220 kg: 1500 → 2600 m/tick,
  stepping down 2600 / 1600 / 700 / 250 at 220 / 160 / 110 kg (was 1500 / 1100 / 700 / 320
  at 400 / 300 / 220). No new state, no API change.
- First dock on 4 of the harness seeds, three probes: **222–231 ticks** (v5: 270–292);
  arrives with 100–122 kg of 600 left (v5: 235–237). No probe-flies-dry tick in 108
  games; once docked the tank is not used.
- Head-to-head against the live controller, 4 seeds both sides: **8 won, 0 lost**,
  alloy 95 kg to 0 a game.
- Cutting 3,774 ticks a game (v5: 3,670).
- Replays of the seven zero-alloy ladder losses (gaia-lab ×3, friendly-fire-enthusiast
  ×4), our side driven by this controller with the opponent's recorded orders replayed
  unchanged: **14 of 14 games won**, our first dock 220–231 ticks (live controller in the
  same replays: 264–291), opponent alloy 0 in all 14 (live: 38–102 kg). The live
  controller reproduces the recorded alloy to the kg on these replays. Supplement only —
  the opponent does not react to us.
- Timing: 3 seeds 823 (858 on a rerun) of 216,400 ticks over 0.8 ms (v5: 976); on 6
  seeds 2,527 and 2,623 of 432,400 (0.58–0.61%, the harness prints TOO SLOW) against
  v5's 1,792 on the same box and seeds — see the PR risk note.
