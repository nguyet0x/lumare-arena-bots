# Local testing — thanh-nguyet controller

All tests run locally with the official battle.training simulator/harness
downloaded 2026-12-15 from `https://api.battle.training/sdk/arena-sim.mjs`
and `https://api.battle.training/sdk/local-test.mjs` (vendored in `tools/`).
No account was created, nothing was uploaded or published, and no ranked
games were played for these numbers.

Harness notes:

- `--rules s3` in the downloaded harness is rules **s3.0.0** (families
  nature 2, city 2, bridge 1). The live Season 3 patch s3.0.1 changed the
  map mix; `--rules s3.0.1` is not accepted by this harness build
  (`unknown --rules s3.0.1`), so per-family runs are reported separately.
- `--seeds N` plays each seed from both sides against each opponent, so
  `--seeds 10 --vs brawler,holder,random,hunter` is 80 games.
- Every game's replay was re-simulated and verified by the harness
  (`replays verified N/N` in every run below), with 0 tick errors and
  0 refused orders for the final controller.

## Baseline: official starter

```sh
node tools/local-test.mjs /tmp/bt-starter.js --rules s3 --seeds 10 --vs brawler,holder,random,hunter
# games 80  W-L-D 29-51-0  win rate 36.3%
#   vs brawler 6-14 · vs holder 4-16 · vs random 12-8 · vs hunter 7-13
#   damage dealt/taken per game 262/320 · refused 43.3/game
#   hulls blocked by a building/corner on 11.5% of ticks
node tools/local-test.mjs /tmp/bt-starter.js --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter --quiet
# city only: 20-60-0, 25.0%
```

## Iteration history (what changed and why)

1. **v1 — flank-first objective split** (MBT + 2 APC + scout, main effort on
   the near flank, scout to the far flank):
   `node tools/local-test.mjs controller.js --rules s3 --seeds 10 --vs brawler,holder,random,hunter --quiet`
   → **28-52-0 (35.0%)**, 0-20 vs brawler, 1-19 vs holder. Diagnosis: the
   Season 3 centre weighs 4 and out-scores both flanks together; splitting
   the squad lost on points even when it won the damage trade.
2. **Centre main effort** (deploy to the centre before tick 500, APC 2×
   capture on it): same command → **49-31-0 (61.3%)**.
3. **Draft sweep** (`--seeds 6`, 48 games each, same tactics):
   2 MBT + 2 scout 60.4% · MBT + missile + 2 scout 60.4% ·
   MBT + 2 APC + scout 50.0% (52.1% without the city-engineer override) ·
   MBT + artillery + drone + scout 41.7% · MBT + APC + engineer + scout
   35.4% · missile + 2 APC + scout 33.3% · 2 APC + 3 scout 25.0%.
   At `--seeds 10`: 2 MBT + 2 scout **68.8%**, MBT + missile + 2 scout
   56.3%. Draft fixed to 2 MBT + 2 scout.
4. **Scout assignment**: scout to the far flank until tick 900 → 68.8%;
   until tick 1600 → 67.5%; both scouts to the centre → **76.3%**
   (17-3 brawler, 13-7 holder, 17-3 random, 14-6 hunter). Final code keeps
   both scouts at the centre and peels one to the near flank only after
   tick 1400 with the centre securely held (same 76.3%).
   Rejected on measurement: MBT anchor on the centre (62.5%), scout anchor
   on the own edge (73.8%), stronger low-HP focus weight (75.0%), almost no
   low-HP retreat (66.3%).
5. **City diagnosis.** Per-family runs of the 76.3% controller:
   nature 90.0%, bridge 80.0%, **city 35.0%** (2-18 vs brawler).
   State inspection (`runMatch` with `keepStates`) showed hulls wedging at
   a building line around x≈34 and never reaching the centre plaza:
   the radius-3 gradient waypoint sat behind walls, blocked-recovery
   (reverse + full steer for 14 ticks) spun hulls in streets, and
   separation pushed them into walls.
6. **City pathing fix, city-only**: tile-by-tile steepest-descent
   waypoints (4-connected), wall-avoidance tile cost 0.22 → 0.85,
   blocked-recovery 14 → 6 ticks with a gentler reverse, separation
   radius/push reduced, and the obstacle fan must have an enterable
   segment. Applied globally this cost overall win rate (56.3%), so each
   piece is gated on `map.family === "city"`; nature/bridge keep the
   smoother gradient driving that won there.

## Final controller

```sh
node tools/local-test.mjs controller.js --rules s3 --seeds 10 --vs brawler,holder,random,hunter --quiet
# games 80  W-L-D 61-19-0  win rate 76.3%
#   vs brawler 17-3 · vs holder 13-7 · vs random 17-3 · vs hunter 14-6
#   damage dealt/taken per game 368/262 · refused 0.0/game · tick errors 0
#   hulls blocked by a building/corner on 4.8% of ticks (starter: 11.5%)

node tools/local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter --quiet
# games 160  W-L-D 117-43-0  win rate 73.1%
#   vs brawler 30-10 · vs holder 25-15 · vs random 34-6 · vs hunter 28-12
#   damage dealt/taken per game 351/251 · replays verified 160/160

node tools/local-test.mjs controller.js --rules s3 --family nature --seeds 10 --vs brawler,holder,random,hunter --quiet
# nature: 72-8-0 (90.0%) · brawler 18-2 · holder 18-2 · random 20-0 · hunter 16-4
node tools/local-test.mjs controller.js --rules s3 --family bridge --seeds 10 --vs brawler,holder,random,hunter --quiet
# bridge: 64-16-0 (80.0%) · brawler 17-3 · holder 13-7 · random 19-1 · hunter 15-5
node tools/local-test.mjs controller.js --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter --quiet
# city:   33-47-0 (41.3%) · brawler 8-12 · holder 6-14 · random 11-9 · hunter 8-12
#         damage dealt/taken 244/217 — still a losing family, improved
#         from 35.0% (and the starter's 25.0%) but not solved.

node tools/local-test.mjs controller.js --rules s3 --seeds 5 --vs brawler,holder,random,hunter --profile --quiet
# hello() 40 calls p50 5.9 ms max 58.1 ms · draft() max 0.24 ms
# tick() 93,516 calls p50 0.003 ms p99 0.039 ms
# 31 tick() calls (0.03%) exceeded the harness's 0.8 ms Node warning line,
# with max ~41 ms spikes that look like runtime pauses rather than
# controller work (p99 is 20x under the line); the ladder's QuickJS budget
# is the real test and can only be confirmed by an upload smoke test.
```

## Honest caveats

- House bots are not the ladder. A 73% local win rate against
  brawler/holder/random/hunter does not predict a rating, and the bot
  bounty condition (100 ranked sets, rated above house-starter) can only
  be established by actually entering the bot.
- City remains a losing family (41.3%). The centre plaza fight against
  close-range brawlers is the main leak.
- Seeds are the harness's fixed seed sequence, not a held-out set; the
  `--seeds 20` run is the least overfit number reported.
