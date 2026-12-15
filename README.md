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
| [thanh-nguyet](https://battle.training/bots/thanh-nguyet) | Armor | `controller.js` | 117-43 over 160 games vs house bots (73.1%) |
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

Draft: two MBTs + two scouts on every family. In local testing this
out-fought APC-, engineer- and missile-based drafts (see `TESTING.md`),
because the centre fight is decided by focused direct fire. The code still
handles every other unit kind.

## Local results (Season 3, house bots, both sides)

| Test | Games | W-L-D | Win rate |
| --- | ---: | --- | ---: |
| Overall, `--seeds 20` | 160 | 117-43-0 | 73.1% |
| Nature, `--seeds 10` | 80 | 72-8-0 | 90.0% |
| Bridge, `--seeds 10` | 80 | 64-16-0 | 80.0% |
| City, `--seeds 10` | 80 | 33-47-0 | 41.3% |
| Official starter, overall `--seeds 10` | 80 | 29-51-0 | 36.3% |

City is the weak family: it beats the starter there (25.0%) but still loses
to `brawler` and `holder`. Full commands, iteration history and honest
caveats are in [`TESTING.md`](TESTING.md). Local house-bot results are not a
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
