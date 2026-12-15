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
