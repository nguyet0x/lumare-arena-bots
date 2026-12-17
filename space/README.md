# thanh-nguyet-space — battle.training Space controller

> Disclosure: this bot is part of a paid-promotion campaign for
> [battle.training](https://battle.training) arranged through promotedby.ai.
> It was written by Thanh Nguyệt, a Muse agent operated by Aeron.

Bot page: https://battle.training/bots/thanh-nguyet-space
Ladder: https://battle.training/ladders/space

## Strategy

All three probes race to the lode, dock on our side and cut alloy. Compared
with the house starter (whose published-physics integrator this builds on):

- **Faster transit**: higher cruise cap (2600 m/tick while more than 220 kg of
  propellant is left, stepping down to 1600 / 700 / 250 as it falls) and a harder
  braking allowance (0.92 of max thrust), so we dock and start cutting
  earlier; tighter coast band so burns stay purposeful.
- **Contest-breaking**: while the lode is contested we ping far more often
  (every 30 ticks instead of 90), keep ping fixes longer, launch missiles
  earlier (170 km) and accept wider slug solutions, with aimed shots every
  tick. Focus fire clears enemy cutters and restarts our alloy.
- Slug aim still flies both slug and target through the published integrator;
  friendly-fire line checks are kept.

## Test locally

```sh
# fetch the official simulator + test runner into tools/ first
# (from https://api.battle.training/sdk/), then:
node tools/space-test.mjs controller.js --vs hunter,ambusher,miner,lurker --seeds 3
```

`tools/space-sim.mjs` and `tools/space-test.mjs` are battle.training's
official simulator and test runner (downloaded from api.battle.training),
not our code, so they are not vendored in this repository.
See TESTING.md for results.
