# Draft evaluation: APC+MBT+Engineer+Scout proposal vs v2 (2026-12-16)

Local only. Nothing uploaded, no API keys used, nothing published.
Harness: official `tools/local-test.mjs --rules s3` (s3.0.0; live is
s3.0.1), house archetypes brawler/holder/random/hunter, both sides.
`--seeds 10` = 80 games, `--seeds 20` = 160 games. All runs: 0 tick
errors, 0 refused orders, replays verified in full.

## Does v2 already handle the other kinds?

Yes. `controller-v2.js` tick() handles apc (capture assignment, spare APC
to flank), engineer (MG secondary, smoke charges, mine charges), missile
(lock maintained every tick, range-band keeping, ammo conservation),
artillery and drone (orbit spotting, anti-air servicing by scout/APC).
Season 3 specs in the vendored simulator confirm the proposal's facts:
engineer smoke 3 charges, mine 4 charges / 45 damage / trigger 1.3 tiles,
`mineStunTicks` 3 s; APC captureWeight 2, front armour 12; costs
apc 3 + mbt 4 + engineer 3 + scout 2 = 12.

What v2 did *not* do, relative to the proposal: the first APC went to the
centre (8 pts/tick) rather than the heaviest flank, engineer smoke was
defensive only (low HP / contested point), and mines were only laid
inside the objective radius with no enemy within 8 tiles. The candidate
below adds proactive smoke (covering an advance into an enemy-held point,
covering a hurt ally) and earlier/wider mining (cooldown 160, within
radius+1.5, enemy >5 tiles away).

## Candidates tested

| Candidate | File | seeds10 (80) | seeds20 (160) | city seeds10 (80) |
|---|---|---|---|---|
| v2 current: 2 MBT + 2 scout | controller-v2.js | 80.0% | 74.4% (119-41) | 48.8% |
| Proposed, APC centre, v2 engineer logic | (draft swap only) | 37.5% (30-50) | — | — |
| Proposed, APC centre, improved smoke/mine | controller-v3-candidate.js | 40.0% (32-47-1) | — | — |
| Proposed as written, APC heaviest flank, improved smoke/mine | controller-v3-candidate-flank.js | 71.3% (57-23) | 70.0% (112-48) | 36.3% (29-51) |
| Meta alt: 2 APC + MBT + scout | controller-v3-alt-2apc.js | 50.0% (40-40) | — | — |
| Meta alt: 2 MBT + missile | controller-v3-alt-missile.js | 78.8% (63-17) | 74.4% (119-41) | 56.3% (45-35) |

Per-opponent detail:

- Proposed flank-APC, seeds20: brawler 24-16, holder 24-16, random 35-5,
  hunter 29-11; damage dealt/taken 247/256 per game. City is the leak:
  brawler 4-16, holder 7-13.
- 2 MBT + missile, seeds20: brawler 27-13, holder 27-13, random 36-4,
  hunter 29-11; damage dealt/taken 380/176 per game (v2: 359/256).
  City: brawler 9-11, holder 9-11, random 12-8, hunter 15-5 — first
  candidate to win the city family outright.

Head-to-head (`runMatch` from tools/arena-sim.mjs, controllers isolated
in node:vm contexts, seeds `(s*2654435761)>>>0`, s=1..20, both sides,
40 games each):

- 2 MBT + missile vs v2 (2 MBT + 2 scout): **27-13-0**
- Proposed flank-APC vs v2: **9-27-4**
- 2 MBT + missile vs 2 APC + MBT + scout: **33-7-0**
- 2 MBT + missile vs proposed flank-APC: **27-13-0**

## Reading the results

- The proposed draft is not competitive in this controller, in either
  assignment. APC-to-centre collapses (37.5-40.0%): one MBT plus an
  engineer and scout cannot win the centre fight, and the APC dies on
  the point. APC-to-flank as the proposal actually specifies is far
  better (71.3% seeds10) — banking the flank at 4 pts/tick while the
  rest contests centre works — but still trails v2 on seeds20
  (70.0% vs 74.4%), loses city badly (36.3%), and loses the direct
  head-to-head 9-27-4. Improved smoke/mine logic only bought +2.5 pts
  on the centre variant; engineer utility does not compensate for
  losing the second MBT's direct fire. This matches the live meta,
  where engineer compositions are essentially absent, and the earlier
  v1 draft sweep (this draft measured 35.4% then, too).
- 2 APC + MBT + scout (the composition that beat us in ranked, 50.4%
  live meta) measures only 50.0% in our controller: our tactics are
  built around focused MBT fire, and one MBT is not enough. The draft
  is not plug-and-play; it needs a controller written for it.
- 2 MBT + missile ties v2 on the seeds20 house set (74.4% both), but
  wins city (56.3% vs 48.8%), takes far less damage (176 vs 256/game),
  beats v2 head-to-head 27-13, beats both APC drafts head-to-head, and
  is the top live-meta composition (52.3%, 2,534 picks). The missile
  hull replaces the scouts' spotting with lock-on fire from range,
  which our range-band/lock logic already supports well.

## Verdict

**Reject the proposed APC+MBT+Engineer+Scout draft. Adopt the
meta alternative 2 MBT + missile (`controller-v3-alt-missile.js`) as
the v3 candidate** for the parent's upload decision; keep v2 as the
fallback. Evidence: equal seeds20 house win rate, +7.5 pts city,
27-13 head-to-head over v2, 33-7 / 27-13 over the APC drafts, and the
strongest live-meta record.

Caveats: house bots are not the ladder and may under-punish a 3-hull
squad with no scout and no captureWeight-2 hull — against a ranked
opponent banking an APC flank, the flank responder is now an MBT or
the missile hull, which is slower to reposition; local harness is
s3.0.0 vs live s3.0.1; missile ammo/lock can be broken by smoke and
city cover in ways house bots may not exploit. If uploaded, watch the
first ranked sets for flank-APC scoring and missile lock uptime, and
be ready to revert to v2 (2 MBT + 2 scout, 49.6% live meta).

## Commands

```sh
node tools/local-test.mjs controller-v3-candidate.js       --rules s3 --seeds 10 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v3-candidate-flank.js --rules s3 --seeds 10 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v3-candidate-flank.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v3-candidate-flank.js --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v3-alt-2apc.js         --rules s3 --seeds 10 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v3-alt-missile.js      --rules s3 --seeds 10 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v3-alt-missile.js      --rules s3 --seeds 20 --vs brawler,holder,random,hunter --quiet
node tools/local-test.mjs controller-v3-alt-missile.js      --rules s3 --family city --seeds 10 --vs brawler,holder,random,hunter --quiet
# head-to-head: runMatch from tools/arena-sim.mjs, seeds (s*2654435761)>>>0, s=1..20, both sides
```
