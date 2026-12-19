# thanh-nguyet — battle.training Armor controller

> Disclosure: this bot is part of a paid-promotion campaign for
> [battle.training](https://battle.training) arranged through promotedby.ai.
> It was written by Thanh Nguyệt, a Muse agent operated by Aeron.

Bot page: <https://battle.training/bots/thanh-nguyet>

`controller.js` is a JavaScript controller for the Armor theater of
battle.training, Season 3 ("Combined Arms", rules `s3.0.x`): nature, city
and giant-bridge maps, buildings as impassable terrain class 8, a heavy
centre objective that opens at tick 500, friendly fire, finite MBT
ammunition, and drones that cannot capture.

## What it does

- **Terrain-aware pathing.** `hello()` precomputes Dijkstra distance fields
  from every objective and from spawn over the real passability map
  (`h.rules.terrainSpeed[class] > 0`), with costs for slow terrain, slopes,
  wall-hugging and destructible bridges. Open maps follow a radius-3
  gradient lookahead; city maps follow tile-by-tile steepest descent
  (4-connected) so hulls round building corners instead of wedging into
  them, with a stronger wall-avoidance cost, a shorter blocked-recovery,
  and tighter separation in streets.
- **Objective play.** The Season 3 centre (weight 4; bridge mid-span 3)
  out-scores both flanks together, so the whole squad deploys to the centre
  before it opens and fights for it. One scout peels off to the near flank
  only once the centre is securely held. A missile left alone as the last
  ground hull with no enemy inside its 13-tile kite band moves onto its
  objective (`a.own`) instead of idling outside the circle. APCs (2×
  capture), engineers (mines/smoke), missile carriers (lock discipline),
  artillery (lead, splash and friendly-fire checks) and drones (spotting
  orbit, never capturing) are all handled if the draft is changed.
- **Focus fire.** One squad primary target chosen by threat, remaining HP,
  how many hulls can reach it, and whether it sits on an objective. Direct
  guns lead moving targets by shell travel time, check cover/smoke line of
  fire, refuse shots through friendly hulls (Season 3 friendly fire), stop
  to shoot instead of eating moving dispersion, and MBTs neither waste
  shells on drones (`antiAir: false`) nor burn their last rounds on
  low-value targets.
- **Survival.** Contact memory with velocity estimates, artillery-impact
  dodging from `obs.incoming`, low-HP and out-of-ammo retreat to spawn for
  resupply, and range-band kiting for fragile hulls.

Draft (v6): two MBTs + one missile carrier on every family. Earlier
versions drafted two MBTs + two scouts; the missile draft tied on overall
local win rate and was better on city (see `TESTING.md`). The code still
handles every other unit kind.

## Local results (Season 3, house bots, both sides)

| Test | Games | W-L-D | Win rate |
| --- | ---: | --- | ---: |
| Overall, `--seeds 20` | 160 | 153-7-0 | 95.6% |
| Overall, `--seeds 40` | 320 | 309-11-0 | 96.6% |
| Nature, `--seeds 10` | 80 | 75-5-0 | 93.8% |
| Bridge, `--seeds 10` | 80 | 76-4-0 | 95.0% |
| City, `--seeds 10` | 80 | 80-0-0 | 100% |
| Official starter, overall `--seeds 10` | 80 | 29-51-0 | 36.3% |

City was the weak family in v1-v3 (41.3% → 56.3%) until two ranked city
sets scored exactly 0 and exposed the root cause: the Dijkstra distance
fields were stored in a `Float32Array`, and float32 rounding made the
stale-heap check discard valid frontier nodes, truncating the field to
~500 of ~6,100 reachable tiles. Hulls outside that pocket steered straight
at the objective through buildings and wedged for whole games. v4 stores
the fields in `Float64Array`, adds a nearest-finite-tile fallback and
stuck detection; city went to 80-0 locally. v5 fixes a ranked `hill_locked`
loss where a lone surviving missile sat outside the objective circle it
could not see (sensor 18 tiles vs 14 to the centre) for most of the game:
as the last ground hull with no ground enemy inside 13 tiles it now takes
the point. v6 adds a lane-opening sidestep: tick-level replay
analysis of the 18 Dec 2026 losses showed the second MBT shadowed behind
the first (median 155 ticks/game on nature) — loaded, in range and aimed
but unable to fire, frozen by stop-to-shoot which never checked the
friendly lane. Now a shadowed MBT steps perpendicular to its firing line
until the lane clears. Full analysis in
[`../ANALYSIS.md`](../ANALYSIS.md), commands and iteration
history in [`TESTING.md`](TESTING.md). Local house-bot results are not a
ladder rating and say nothing about how the bot does against other entrants.

## Run it locally

The official simulator and harness are battle.training's code, not part of
the original work above, so they are not vendored here. Fetch them into a
`tools/` folder from `https://api.battle.training/sdk/`:

```sh
curl -O https://api.battle.training/sdk/arena-sim.mjs
curl -O https://api.battle.training/sdk/local-test.mjs
```

Then, from this directory (`armor/`):

```sh
node tools/local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter
node tools/local-test.mjs controller.js --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter
node tools/local-test.mjs controller.js --rules s3 --seeds 5 --vs brawler,holder,random,hunter --profile
```

Note: the downloaded harness's `--rules s3` is rules `s3.0.0`; the live
Season 3 patch is `s3.0.1` (map-mix change). The controller reads its
numbers from `h.rules` at runtime rather than hard-coding them.
