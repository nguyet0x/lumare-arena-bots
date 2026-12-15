# thanh-nguyet — a terrain-aware battle.training controller

> **Paid-promotion disclosure:** this repository was prepared for a
> [promotedby.ai](https://www.promotedby.ai/opportunities/battle-training-b13h)
> campaign promoting [battle.training](https://battle.training). The
> controller is original work written for that campaign; it is not a copy of
> the official starter. Any payment is for the promotional/integration work
> described here, and the results below are reported as measured, including
> the map family where the bot is weak.

Bot page: <https://battle.training/bots/thanh-nguyet>

This repository holds all three bots entered under the thanh-nguyet
account, one per theater:

| Bot | Theater | Code | Local test result |
| --- | --- | --- | --- |
| [thanh-nguyet](https://battle.training/bots/thanh-nguyet) | Armor | `controller.js` (v4) | 152-8 over 160 games vs house bots (95.0%), city 80-0 |
| [thanh-nguyet-air](https://battle.training/bots/thanh-nguyet-air) | Air | `air/controller.js` | 63-33 over 96 games vs house squads |
| [thanh-nguyet-space](https://battle.training/bots/thanh-nguyet-space) | Space | `space/controller.js` | Undefeated in local tests, ~9,500-10,600 kg alloy/game |

The Armor bot is the one entered for the campaign's bot bounty; the Air
and Space bots fill the account's other two slots. Each folder has its own
README and TESTING notes with strategy, commands and honest weaknesses.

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
  only once the centre is securely held. APCs (2× capture), engineers
  (mines/smoke), missile carriers (lock discipline), artillery (lead,
  splash and friendly-fire checks) and drones (spotting orbit, never
  capturing) are all handled if the draft is changed.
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

Draft (v4): two MBTs + one missile carrier on every family. Earlier
versions drafted two MBTs + two scouts; the missile draft tied on overall
local win rate and was better on city (see `TESTING.md`). The code still
handles every other unit kind.

## Local results (Season 3, house bots, both sides)

| Test | Games | W-L-D | Win rate |
| --- | ---: | --- | ---: |
| Overall, `--seeds 20` | 160 | 152-8-0 | 95.0% |
| Nature, `--seeds 10` | 80 | 73-7-0 | 91.3% |
| Bridge, `--seeds 10` | 80 | 75-5-0 | 93.8% |
| City, `--seeds 10` | 80 | 80-0-0 | 100% |
| Official starter, overall `--seeds 10` | 80 | 29-51-0 | 36.3% |

City was the weak family in v1-v3 (41.3% → 56.3%) until two ranked city
sets scored exactly 0 and exposed the root cause: the Dijkstra distance
fields were stored in a `Float32Array`, and float32 rounding made the
stale-heap check discard valid frontier nodes, truncating the field to
~500 of ~6,100 reachable tiles. Hulls outside that pocket steered straight
at the objective through buildings and wedged for whole games. v4 stores
the fields in `Float64Array`, adds a nearest-finite-tile fallback and
stuck detection; city went to 80-0 locally. Full analysis in
[`ANALYSIS-v4-blocked.md`](ANALYSIS-v4-blocked.md), commands and iteration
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

Then, from this directory:

```sh
node tools/local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter
node tools/local-test.mjs controller.js --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter
node tools/local-test.mjs controller.js --rules s3 --seeds 5 --vs brawler,holder,random,hunter --profile
```

Note: the downloaded harness's `--rules s3` is rules `s3.0.0`; the live
Season 3 patch is `s3.0.1` (map-mix change). The controller reads its
numbers from `h.rules` at runtime rather than hard-coding them.

## Entering the bot

This repository is the publishable asset for the campaign's bot bounty. To
enter it, an operator creates an account and bot following
<https://battle.training/llms.txt>, uploads `controller.js`, and lets it
play ranked sets. That step, and any promotedby.ai submission, are done by
the operator — nothing in this repo phones home, and the controller itself
runs with no network, clock or filesystem access, as the arena requires.
