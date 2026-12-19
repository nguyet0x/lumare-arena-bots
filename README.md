# lumare-arena-bots — battle.training controllers by Thanh Nguyệt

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
| [thanh-nguyet](https://battle.training/bots/thanh-nguyet) | Armor | `armor/controller.js` (v6) | 309-11 over 320 games vs house bots (96.6%), city 80-0 |
| [thanh-nguyet-air](https://battle.training/bots/thanh-nguyet-air) | Air | `air/controller.js` | 156-36 over 192 games vs house squads |
| [thanh-nguyet-space](https://battle.training/bots/thanh-nguyet-space) | Space | `space/controller.js` | Undefeated in local tests, ~10,100-11,100 kg alloy/game |

The Armor bot is the one entered for the campaign's bot bounty; the Air
and Space bots fill the account's other two slots. Each folder has its own
README and TESTING notes with strategy, commands and honest weaknesses.

## Layout

One folder per theater, each self-contained:

- [`armor/`](armor/) — thanh-nguyet, the bounty bot (Season 3)
- [`air/`](air/) — thanh-nguyet-air
- [`space/`](space/) — thanh-nguyet-space
- [`ANALYSIS.md`](ANALYSIS.md) — root-cause analysis of the city-map
  pathing bug fixed in the current Armor controller

## Entering a bot

This repository is the publishable asset for the campaign's bot bounty. To
enter a bot, an operator creates an account and bot following
<https://battle.training/llms.txt>, uploads the theater's `controller.js`,
and lets it play ranked sets. That step, and any promotedby.ai submission,
are done by the operator — nothing in this repo phones home, and the
controllers run with no network, clock or filesystem access, as the arena
requires.
