# v2 analysis — first ranked set vs amber-circuit, and the v2 candidate

Date: 2026-12-16. Public data only; nothing uploaded, no API key used.
`controller-v2.js` is a local candidate next to the live v1 `controller.js`.

## The set

Match `m_f3451ca286bd`, thanh-nguyet v1 (mbt, mbt, scout, scout) vs
amber-circuit v1-circuit (apc, apc, mbt, scout), seed 654735653, lost 0-2,
both games `hill_locked` at tick 4721, score 29604 vs 38948. Across the set
we fired 63, hit 52, dealt 760 damage, took 517, lost 4 units, killed 6 —
we won the fighting and lost the objective clock.

Method: downloaded both game replays from the public API
(`api.battle.training/api/replays/m_f3451ca286bd.jsonl?game=1|2`) and
re-simulated them with the vendored official engine (`tools/arena-sim.mjs`,
`decodeReplay` + `verifyReplay`). The local engine is rules s3.0.0 and the
replay is s3.0.1, so the rules hash differs; the re-simulation still
reproduces the games (final scores within 4 points of the recorded ones),
so the per-tick positions/objective occupancy below are trustworthy.

## Why hill control was lost (diagnosis)

Scoring rule that decides this matchup: an objective only scores for a side
that is **exclusively** inside its radius (contested = nobody scores), and
the rate is `weight × max captureWeight present`. An APC has
captureWeight 2, so amber-circuit's APC on the centre (weight 4) scored
**8/tick**, and their second APC on a flank (weight 2) scored **4/tick**.
Our draft has no captureWeight-2 hull at all.

1. **Scouts died before the centre opened.** Centre opens at tick 500
   (`centreOpensAt` 25 s). Both our scouts rushed the centre anchors and
   died at ticks 277/359 (game 1) and 227/324 (game 2) — before the point
   could score for anyone. That left 2 MBTs to cover 3 objectives.
2. **MBTs stopped outside the circle to shoot.** v1's stop-to-shoot rule
   let MBTs halt anywhere in effective range. In game 2 both MBTs sat
   10-13 tiles from the centre centre (radius 6) through tick ~900 while
   the enemy APC inside scored 8/tick uncontested; game 1 was the same
   (11-16 tiles out at tick 500). We were killing their centre squad
   (their scout/MBT/APC died at 326/633/964 in game 1) but never
   contesting the point, so they banked ~1,480 centre points in ticks
   500-1000 of game 1 alone against our 144.
3. **The flank APC was never answered.** Their second APC parked on their
   flank from ~tick 330 and scored 4/tick for the entire game, both
   games, completely uncontested. Our near flank sat empty all game too.
   v1 assigned everyone to the centre and only peeled scout #0 to the near
   flank after tick 1400 with the centre held — and the scouts were dead.
4. **Endgame parity trap.** After we finally cleared and held the centre
   (~tick 1000+), both surviving MBTs parked on it making 4/tick —
   exactly the flank APC's 4/tick. The lead was mathematically frozen;
   `hill_locked` was inevitable. Splitting one MBT to contest the flank
   (centre still held by the other) would have swung 4/tick in our favour.
5. **Draft contributed but is not the main fix.** 2 MBT + 2 scout has no
   double-capture hull and only 2 survivors can't cover 3 points; but
   APC drafts tested much worse against house bots in v1 development
   (MBT + 2 APC + scout 50.0% vs 76.3%, see TESTING.md). v2 keeps the
   draft and fixes assignment/contesting instead.

## v2 changes (controller-v2.js)

1. **Contest-first movement + shooting.** If the enemy exclusively holds
   our assigned objective and we are outside its radius, the movement goal
   is the objective centre itself (not the anchor, which can snap onto
   passable ground outside the circle — bridge gorge/city block — where v1
   "arrived" and parked), and stop-to-shoot is suppressed until we are
   inside the circle.
2. **Flank responder.** Exactly one responder (scout first, then second
   MBT/APC) leaves a **held** centre to contest an **enemy-held** flank.
   At least one hull always stays on the centre. This is the direct fix
   for the parity trap: contesting stops their 4/tick while we keep 4/tick.
3. **Anti-APC focus.** A captureWeight-2 hull sitting on an objective gets
   +22 focus-fire priority — it is the highest-value kill on the map.

Tested and **rejected** during iteration (see numbers below): scout
staging before the centre opens, own-side scout anchors, earlier scout
kiting, responder also banking empty flanks, and responder raiding an
enemy flank before the centre is ours.

## Local test results

Harness: official `tools/local-test.mjs`, `--rules s3` (s3.0.0), house
archetypes brawler/holder/random/hunter, both sides per seed. 0 tick
errors, 0 refused orders, replays verified in every run.

| controller | seeds10 (80g) | seeds20 (160g) | city seeds10 (80g) |
|---|---|---|---|
| v1 (live) | 61-19, 76.3% | 117-43, 73.1% | 33-47, 41.3% |
| v2 first cut (incl. scout staging) | 55-25, 68.8% | — | — |
| v2 final | **64-16, 80.0%** | **119-41, 74.4%** | **39-41, 48.8%** |

Final v2 detail, seeds20: brawler 26-14, holder 27-13, random 35-5,
hunter 31-9; damage dealt/taken 359/256 per game (v1: 351/251).
City seeds10: brawler 9-11, holder 7-13, random 12-8, hunter 11-9 —
city is still a losing family but improved from 41.3% to 48.8%.

Head-to-head v2 vs v1 (custom `runMatch` script, harness seed sequence,
20 seeds × both sides = 40 games, controllers isolated in `node:vm`
contexts): **v2 wins 19, v1 wins 13, 8 draws**. The draws are mostly
0-0 bridge games where neither controller's pathing reaches the centre
from one spawn — a pre-existing v1 weakness v2 does not fix.

Iteration/ablation log (seeds10 house set unless noted):

- v2 first cut (contest-first + responder + APC focus + scout staging):
  68.8%. Ablations: removing scout staging → 76.3% (staging was the whole
  regression); removing responder → 67.5%; removing contest-first stop
  suppression → 62.5%; removing APC focus → 67.5%.
- Scout-preservation variants on the no-staging base: own-side scout
  anchor 71.3%, scout kites at 11 tiles instead of 7 → 73.8%. Both
  rejected: early scout presence on the centre is worth more than scout
  survival, even though the ranked set punished it.
- Adding the movement half of contest-first (goal = point itself when
  enemy-held): 76.3% → 80.0% seeds10, city 41.3% → 50.0% at that stage.
- Responder gating: loose version (also bank empty flank after tick 900,
  scout raid before centre held) went 14-18-8 head-to-head vs v1; strict
  version (only enemy-held flank, only from held centre) went 19-13-8 at
  the same 80.0% seeds10. Strict is what shipped in v2 final.

Commands:

```sh
node tools/local-test.mjs controller.js    --rules s3 --seeds 10 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v2.js --rules s3 --seeds 10 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v2.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v2.js --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter --quiet
# head-to-head: runMatch from tools/arena-sim.mjs, v2 vs v1, seeds (s*2654435761)>>>0, s=1..20, both sides
```

## Recommendation

**Upload v2 as the next version.** Evidence: it fixes the exact failure
mode of the only ranked set played (uncontested APC scoring + parity
trap), improves every local aggregate (seeds10 +3.7 pts, seeds20 +1.3 pts,
city +7.5 pts), and beats v1 head-to-head 19-13-8, with no tick errors or
refused orders. Caveats: house bots are not the ladder and the local
harness is s3.0.0 vs live s3.0.1; city remains below 50%; bridge pathing
from some spawns still stalls (the 0-0 head-to-head draws); and one ranked
set is a tiny sample — the responder/contest logic should be watched over
the next sets, especially whether the responder gets picked off alone on
the flank. Nothing was uploaded for this analysis.
