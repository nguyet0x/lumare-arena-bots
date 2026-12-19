# Local testing — thanh-nguyet controller

All tests run locally with the official battle.training simulator/harness
downloaded 2026-12-15 from `https://api.battle.training/sdk/arena-sim.mjs`
and `https://api.battle.training/sdk/local-test.mjs`. The numbers below are
local simulator results; ranked sets on the ladder are reported separately
on the bot page.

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

## v2-v4: ranked-set-driven iterations (2026-12-16)

- **v2 — contest-first hill control.** First ranked set vs `amber-circuit`
  lost 0-2 on the objective clock despite out-damaging the opponent: their
  APCs (capture weight 2) scored uncontested while our MBTs stopped outside
  the circle to shoot. v2 never stops to shoot outside an enemy-held point,
  sends a responder to contest enemy-held flanks, and prioritises
  capture-weight-2 hulls. Local `--seeds 20`: **119-41 (74.4%)**, head-to-head
  vs v1 19-13-8.
- **v3 — draft change to 2 MBT + missile.** Tied v2 overall locally
  (74.4% at `--seeds 20`), better on city (56.3% vs 48.8%), beat v2
  head-to-head 27-13. A proposed APC+engineer draft was tested and rejected.
- **v4 — Float32 distance-field bug fix.** Two ranked city sets vs
  `bastion` scored exactly 0. Root cause: Dijkstra fields stored in
  `Float32Array`; float32 rounding made `c > field[i]` discard valid heap
  entries, truncating the centre field to ~490 of 6,142 reachable tiles, so
  most hulls steered straight at the anchor through buildings and wedged
  all game. Fix: `Float64Array` fields + epsilon stale check,
  nearest-finite-tile fallback, stuck detection with perpendicular detour.
  Draft/tactics unchanged from v3. Local results: `--seeds 20`
  **152-8-0 (95.0%)**, city `--seeds 10` **80-0-0 (100%)**, nature 91.3%,
  bridge 93.8%; on the two live city seeds vs a bastion-style draft,
  8/8 wins. Full write-up: [`ANALYSIS.md`](ANALYSIS.md).

## v5 — last-hull missile objective hold (2026-12-16)

Ranked set `m_1dbd2a003e47` vs `sevro-pack` lost 0-2: game 1 `hill_locked`
at 4,800 ticks (5,150-5,738), game 2 `eliminated` at 1,863 (944-1,386).
Replay evidence: in game 1 the missile (`a.back`, 9 tiles behind the edge of
a radius-5 point, so 14 tiles from the centre but an 18-tile sensor) sat
outside the circle from tick 346 to 4,800 — throttle 0 on 4,453 of 4,760
ticks, 3 shots — and was the only surviving hull from tick 2,272. It scored
nothing and the set was lost on points by 588.

Change (armor/controller.js): when the missile is the last ground hull alive
and no ground enemy is inside the 13-tile kite band, its movement goal is
the objective's `a.own` anchor (inside the circle) instead of `a.back`. With
a squad still fighting, and whenever a ground enemy is within 13 tiles, it
keeps the v4 staging. Nothing else changed.

```sh
node tools/local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter --quiet
# games 160  W-L-D 153-7-0  win rate 95.6%
#   vs brawler 39-1 · vs holder 38-2 · vs random 40-0 · vs hunter 36-4
#   damage dealt/taken per game 442/187 · refused 0.0 · tick errors 0
#   replays verified 160/160 · blocked 0.9% of ticks (v4: 0.8%)
node tools/local-test.mjs controller.js --rules s3 --seeds 40 --vs brawler,holder,random,hunter --quiet
# games 320  W-L-D 306-14-0  win rate 95.6%  (v4 on the same run: 301-19, 94.1%)
#   vs brawler 79-1 · vs holder 76-4 · vs random 80-0 · vs hunter 71-9
node tools/local-test.mjs controller.js --rules s3 --family nature --seeds 10 --vs brawler,holder,random,hunter --quiet
# nature: 74-6-0 (92.5%)    (v4: 73-7)
node tools/local-test.mjs controller.js --rules s3 --family bridge --seeds 10 --vs brawler,holder,random,hunter --quiet
# bridge: 76-4-0 (95.0%)    (v4: 75-5)
node tools/local-test.mjs controller.js --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter --quiet
# city:   80-0-0 (100%)     (v4: 80-0)
node tools/local-test.mjs controller.js --rules s3 --seeds 5 --vs brawler,holder,random,hunter --profile --quiet
# hello() p50 21 ms max 52 ms · tick() p50 0.008 ms p99 0.088 ms max 1.6 ms
# (v4 profile: hello max 56 ms · tick p50 0.007 p99 0.085 max 2.2 ms)
```

Reproduced the failure mode on a house-bot seed (holder, seed 2802362286,
side 1) with `runMatch` + `onTick`: v4 parks the missile at [75,75], 15.6
tiles from the centre (radius 6), last ground hull from tick 1,707, and
loses `hill_locked` at 4,601 (38-7,598); v5 drives it to [67,67], 3.8 tiles
from the centre (inside the circle), and the same seed is a win at 2,573.
Note the rank-1 objective on that map weighs 3, not the centre's 4.

Rejected on measurement (same `--seeds 20` run, v4 baseline 152-8-0):
always anchoring the missile at `a.own` → 144-16-0; moving any missile with
no shootable contact for 300 ticks into the circle → 148-12-0. Both expose
the 90-hp hull while the squad is still fighting. The last-hull gate avoids
that. Seeds are the harness's fixed sequence; `--seeds 40` is the least
overfit number here.

## Honest caveats (v5)

- The ~96% local number is against house bots on the harness's fixed seed
  sequence, not a held-out set and not the ladder. Ranked opponents draft
  and contest differently.
- City at 100% locally mostly proves the pathing bug is gone; it does not
  prove city is solved against real entrants.
- The v5 rule only fires when the missile is the last ground hull alive; it
  does not help a squad whose missile is parked while other hulls are still
  fighting. The wider variants measured worse.

## v6 — sidestep to open shadowed firing lane

v6 adds a lane-opening sidestep: tick-level replay analysis of the 18 Dec
2026 losses showed the second MBT shadowed behind the first (median 155
ticks/game on nature) — loaded, in range and aimed but unable to fire,
frozen by stop-to-shoot which never checked the friendly lane. Now a
shadowed MBT steps perpendicular to its firing line until the lane clears.

Change (`armor/controller.js`): `friendlyInLane` is split into `laneBlocker`,
which returns the friendly hull in the lane (or `null`), plus a boolean
wrapper. In the stop-to-shoot block, a shadowed MBT no longer sets
`wantStop`; it sidesteps perpendicular to its firing line (away from the
blocker, flipping side if the step is impassable) until the lane clears.

```sh
node tools/local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter --quiet
# games 160  W-L-D 153-7-0  win rate 95.6%
#   damage dealt/taken per game 436/181
node tools/local-test.mjs controller.js --rules s3 --seeds 40 --vs brawler,holder,random,hunter --quiet
# games 320  W-L-D 309-11-0  win rate 96.6%
#   vs brawler 79-1 · vs holder 76-4 · vs random 80-0 · vs hunter 74-6
#   damage dealt/taken per game 438/178 · replays verified 320/320
node tools/local-test.mjs controller.js --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter --quiet
# city:   80-0-0 (100%)
node tools/local-test.mjs controller.js --rules s3 --family nature --seeds 10 --vs brawler,holder,random,hunter --quiet
# nature: 75-5-0 (93.8%)
```

