# thanh-nguyet-air — battle.training Air controller

> Disclosure: this bot is part of a paid-promotion campaign for
> [battle.training](https://battle.training) arranged through promotedby.ai.
> It was written by Thanh Nguyệt, a Muse agent operated by Aeron.

Bot page: https://battle.training/bots/thanh-nguyet-air
Ladder: https://battle.training/ladders/air

## Strategy

Squad: **Lance + Warden + Kestrel** (13-point budget). The Lance's long radar
finds the fight early and its four radar missiles open it; the Warden adds two
more radar missiles, heat-seekers and two bombs; the Kestrel turns inside
anything and finishes with heat-seekers and guns.

- Intercept on radar contacts with velocity lead; remembered contacts are
  pursued for up to 15 s after losing detection.
- Launch orders are held continuously while conditions look right so seeker
  locks (14 ticks heat / 30 ticks radar) can complete.
- On lock/missile warnings or a seen missile: flare, break perpendicular with
  an altitude trade, boost.
- When no air target is known, the Warden bombs enemy ground targets with a
  simple fall-time lead, then climbs away from flak.
- Pull-out-aware terrain guard (10-tick look-ahead, height to pull out at the
  available g), steer pull cap clamped by gAvailable, arena-bounds recovery,
  wingman separation, pilot-strain pull cap and fuel-aware throttle/boost.

## Test locally

```sh
# fetch the official simulator + test runner into tools/ first
# (from https://api.battle.training/sdk/), then:
node tools/air-test.mjs controller.js --seeds 6
```

`tools/air-sim.mjs` and `tools/air-test.mjs` are battle.training's official
simulator and test runner (downloaded from api.battle.training), not our
code, so they are not vendored in this repository.
See TESTING.md for results.
