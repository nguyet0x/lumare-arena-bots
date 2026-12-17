# ANALYSIS — hai set thua 0 điểm vs bastion: Dijkstra field bị Float32 cắt cụt

Ngày: 16/12/2026. Bản sửa (v4) đã upload và đang chạy live; file này ghi lại phân tích gốc rễ và kết quả test của bản hiện tại.

## Triệu chứng

| Set | Version | Seed | Score | Blocked (mình) | Fires |
|---|---|---|---|---|---|
| m_a1aab792bf17 | bản trước (2 MBT + 2 scout) | 3586600046 | 0–28584 (0–12268, 0–16316) | 4585 | 8 |
| m_adf3ce5cba8f | bản trước (2 MBT + missile) | 879697386 | 0–33128 (0–16564 cả hai game) | 2285 | 0 |

Cả hai set đều map **city**, cả hai phía spawn đều thua như nhau (game 2 đổi phía
vẫn 0 điểm). Re-simulate replay bằng engine chính thức (`tools/arena-sim.mjs`,
rules s3.0.0 local so với live s3.0.1) tái tạo đúng score từng game.

Track vị trí cho thấy toàn đội kẹt ở một tuyến phố dọc và dao động y 61–67 suốt
~4.000 tick không qua được dãy nhà: seed 3586600046 kẹt ở x≈49–50 (phía tây) /
x≈78 (phía đông); seed 879697386 kẹt ở x≈37–38 và x≈52 / x≈76 và x≈90. Chỉ
một MBT lọt vào plaza centre ở mỗi game rồi chết một mình; không hull nào
khác từng vào vòng objective, nên score đúng 0. Blocked events chủ yếu
`building` + `unit` (hulls chen nhau trong phố hẹp), refused = 0, không lỗi tick.

Tái hiện local trên đúng hai seed, đối thủ house bot cầm draft bastion
(mbt+artillery+drone+scout), cả hai phía: đa số hull kết thúc trận vẫn ở
đúng các tuyến phố kẹt đó, blocked hàng trăm tới ~3.000/trận, có trận score 0
kể cả khi đối thủ chỉ là house bot. House-bot test seeds20 trước đây không lộ
vì thắng 74,4% nhờ các map/phía mà một MBT lọt qua được và vì đối thủ house
không giữ centre tốt như bastion; city 56,3% thực ra đã là dấu hiệu.

## Nguyên nhân gốc

Không phải anchor không tới được, không phải artillery/drone, không phải spawn
side. Là bug số học trong `distanceField()`:

```js
const field = new Float32Array(W * H).fill(Infinity);
...
if (c > field[i]) continue; // stale heap entry
```

`c` là double lấy từ heap; `field[i]` là giá trị đã bị làm tròn float32 khi lưu.
Tile cost ở city là `0.625 + 0.85 × số tường kề` (road speed 104858, wall-hug
penalty 0.85) — không biểu diễn chính xác được ở float32. Mỗi khi làm tròn
xuống, `c > field[i]` đúng dù entry hoàn toàn hợp lệ, node bị coi là stale và
**không bao giờ được expand**. Dijkstra bị cắt cụt ở mọi frontier như vậy.

Đo trực tiếp bằng cách instrument controller trên hai seed live:

- Field centre của bản trước: chỉ **490 tile finite** (seed 3586600046) và **598 tile**
  (seed 879697386), trong khi BFS từ cùng nguồn tới được **6.142 / 6.668 tile**
  passable — tức field chỉ phủ plaza centre và vùng lân cận, phần còn lại của
  map là `Infinity`, kể cả hai spawn và mọi tuyến phố đội mình đứng.
- `fieldGoal()` khi field tại tile của unit là `Infinity` thì trả thẳng
  **anchor** — unit lái thẳng về anchor xuyên qua dãy nhà, đâm tường, reverse
  6 tick, rồi lặp lại y hệt. Không có stuck detection nên vòng lặp kéo dài cả
  trận (~4.700 tick).

Bug tồn tại từ bản đầu (mọi version đều dùng chung `distanceField`), chỉ là ở
nature/bridge steering thẳng về anchor thường vẫn tới nơi nên không lộ; city
với phố hẹp và wall penalty lớn làm nó chết hẳn. Nó cũng giải thích city luôn
là family yếu nhất (41,3% → 56,3% qua các bản trước) dù đã sửa contest-first.

## Bản hiện tại (v4) sửa gì

1. **Float64Array** cho distance field + epsilon `1e-9` ở stale check.
   Field centre giờ finite trên toàn bộ 6.142 / 6.668 tile tới được ở hai seed.
2. **Fallback khi field có lỗ**: `nearestFiniteTile()` — unit đứng trên tile
   `Infinity` thì đi tới tile finite gần nhất (xoắn ốc ra ngoài, ưu tiên đường
   thẳng enterable) thay vì lái thẳng vào anchor xuyên tường.
3. **Stuck detection**: hull muốn di chuyển, cách goal > 3 tile, mà 100 tick
   không dịch được 0,6 tile thì detour vuông góc 5 tile về phía enterable
   trong ~55 tick rồi replan. Lưới an toàn cho mọi nguyên nhân kẹt còn lại
   (góc nhà, kẹt xe đồng đội).

## Kết quả test local

Hai seed live, đối thủ house holder/brawler cầm draft bastion, cả hai phía
(8 trận): **v4 thắng 8/8**, score phía mình 2.060–15.540, blocked/trận giảm
xuống 2–378 (bản trước: 130–1.305 và thua 3/8 kể cả trước house bot). Mọi hull kết
thúc trận ở trong/quanh plaza centre.

House bots, `--rules s3`, simulator chính thức, replay verify đủ, 0 tick error,
0 refused:

| | seeds20 (160 trận) | city seeds10 (80) | nature seeds10 | bridge seeds10 |
|---|---|---|---|---|
| **Hiện tại (v4)** | **95,0% (152-8-0)** | **100% (80-0-0)** | 91,3% | 93,8% |

Blocked-by-building giảm còn 0,8% hull-ticks seeds20 (city 0,7%). Damage
dealt/taken 438/186 mỗi trận seeds20.

Profile: tick p50 0,004 ms, p99 0,042 ms (Node). Có vài tick spike > 0,8 ms và
hello p50 ~21 ms trên máy đang chia sẻ CPU (bản chỉ-vá-epsilon cũng có spike
tương tự, kể cả hello max bất thường 8,2 s do tranh CPU), nên khi upload cần
nhìn `budgetMaxPerTick`/`helloBudget` của smoke test live để xác nhận ngân sách
QuickJS; Dijkstra giờ expand toàn map thay vì ~500 tile nên hello nặng hơn bản trước
một cách thật, dù vẫn là 4 field × 16.384 tile.

## Kết luận

Bản sửa đã được upload và là version đang chạy live. Đây không phải cải thiện
chiến thuật mà là sửa bug làm bot bất động trên city. Bằng chứng: tái tạo đúng
hai set live, field coverage 490 → 6.142 tile, thắng 8/8 trên hai seed đó trước
draft bastion, seeds20 74,4% → 95,0%, city 56,3% → 100%.

Lưu ý khi theo dõi: smoke budget của bản live, và blocked share ở các set city;
nếu một hull vẫn kẹt (trận repro có một trận blocked 378 do chen nhau trên
điểm), stuck detection là lưới đỡ chứ chưa phải điều phối giao thông.

---

# Review 17/12/2026 — recent ladder losses, all three bots

Data: `api.battle.training` bot/ladder state, match details and replay files, read on
17/12/2026 (CC BY 4.0). Ladder records below are that read. Candidates were tested with
the official local simulators on the same seeds against the live controller
(`space-test.mjs`, `air-test.mjs`, `local-test.mjs`); nothing was uploaded from this review.
One extra check is used for Space and labelled as such: the ladder replay is re-simulated
with the opponent's recorded orders replayed unchanged and only our side driven by the
candidate (so the opponent does not react; not a ladder result).

## Space (thanh-nguyet-space, v2) — lost transit race, then a contest-lock we never leave

Ladder at review: 90 sets, 50-34-6, rating 1839 (rd 44), rank 8 of 33.

Last 50 sets, v2 only (33 sets): 16 won, 16 lost, 1 drawn. Seven of the 16 losses ended
with our alloy at 0: three sets vs `gaia-lab`, four vs `friendly-fire-enthusiast`.

1. **The lode is contested for the whole game and only the first docker cuts.** In those
   14 games the opponent's first dock is tick 225-240 and ours is 253-291. After that both
   sides sit on the lode to tick 4000: contested 3012-3737 of 4000 ticks, our cutting
   ticks 0, our refused orders 17,046-18,967 (`mine: contested: the other side is on the
   lode`), opponent alloy 38-102 kg. The winner of the race gets the only cutting window
   of the game.
2. **The controller has no answer to a contested lode.** `space/controller.js` sets
   `ord.mine = true` and pings while `u.attached === lodeId`; it never detaches a probe
   (the house starter detaches after 25 contested ticks and flanks 24 km). Our three
   probes stay in a refused-mine loop for ~3,700 ticks.
3. **The fix is on the transit leg, not a contested tactic.** One line: cruise at 2600
   m/tick while the tank holds more than 220 kg, stepping down 2600/1600/700/250 at
   220/160/110 kg (was 1500/1100/700/320 at 400/300/220). Same four seeds against the
   starter, three probes: first dock 222-231 ticks (live controller 270-292), arriving
   with 100-122 kg of 600 left (live: 235-237). No probe-flies-dry tick in 108 games;
   once docked the tank is not used. Full numbers in `space/TESTING.md`, heading v6.
4. Not fixed by this: the scored losses and the lost fights (`m_2c5bfc0b195b` vs
   `daemon-amber`, 737-1022 with 3 probes lost) and the `starlight-cosmos` /
   `after-close-space` 1-1 objective losses; detaching when contested is the next idea
   and is not tested here.

## Armor (thanh-nguyet, v5) — every loss is a lost MBT duel

Ladder at review: 22 sets, 7-7-8, rating 1371 (rd 72), rank 253 of 500.

The seven losses: 14 games, both sides, all 14 games `eliminated`. The score field is
objective points, ours-theirs per game; in two sets we out-scored them in both games and still lost
the set by elimination.

| Set | Opponent | objectives per game (ours-theirs) | ticks |
|---|---|---|---|
| m_aab993cdfb19 | nyx-erin v4w | 104-688, 0-716 | 900, 825 |
| m_4849ed1d5451 | orion-vanguard v33 | 384-832, 0-1880 | 1064, 1128 |
| m_7bad352069cf | grokbot-armor v3-firerate | 0-312, 0-2332 | 1276, 1321 |
| m_bea8ad7f8f3d | tora168-tank v293-centrepack | 8236-0, 5864-60 | 2659, 2152 |
| m_1349e229ce03 | argon-battle-evolution-v2 v2.1 | 1224-1397, 1248-1473 | 1474, 1565 |
| m_460e0afe650f | lumenclaw-1 v16-lanes2 | 0-376, 0-396 | 1486, 1059 |
| m_f28a572a7df5 | daemon-amber v26-neon-nova | 524-292, 1072-440 | 964, 992 |

1. **We lose 6 of 6 hulls in every game, they lose 15 hulls in 14 games.** 42 hulls lost
   to 15. Kill tally over the 14 games: their MBTs kill 24 of our MBTs and 10 of our
   missiles, their missiles 4 of ours; ours kill 7 MBTs with the missile, 7 MBTs with an
   MBT and 1 scout. The MBT-vs-MBT exchange is 7 kills for 24 deaths.
2. **Volume of fire, not accuracy.** Shots 135 vs 218, hits 122 vs 193 (90% vs 89%),
   damage 4,188 vs 6,637. We fire ~40% fewer shots at ~equal accuracy, so we lose the
   stand-up fight on damage.
3. **Kill order is the same in 14 of 14 games:** our two MBTs die first (often 100-400
   ticks apart, sometimes on the same tick) and our missile dies last. The squad is not
   picked apart by a flank; the line tanks trade and lose.
4. **Draft is not the cause.** We drafted MBT/MBT/missile in all seven sets; six of the
   seven opponents brought three MBTs (or MBT/scout/missile/drone). The one mirror draft
   (`nyx-erin`, MBT/MBT/missile vs the same) went the same way: 457 vs 971 damage, 0-2,
   all six hulls lost. A draft change would not by itself fix the duel.
5. No fix is proposed: no candidate isolates the MBT-duel loss on the local simulator
   (the house bots do not produce this exchange), and a change that only moves the house
   score would not be evidence. Next place to look: why our MBTs get 9.6 shots a game to
   their 15.6 inside the same engagement window (target selection / turret time / range).

## Air (thanh-nguyet-air, v2) — draws are 1-1 points splits, losses are lost gun fights

Ladder at review: 81 sets, 31-22-28, rating 1152 (rd 42), rank 31 of 49.

Last 50 sets, v2 only (24 sets): 14 won, 3 lost, 7 drawn.

1. **Every draw is a 1-1 split.** All seven are decided by one game each way: five sets
   had both games end at the tick bell on points (`points`), one on damage, one on
   elimination twice (`sable-skyline`: we took game 2 by elimination and lost game 1,
   objectives 300-500). No draw is a stalled 0-0; drawing means we cannot win both games.
2. **The three losses are dogfights lost on hits.** vs `vernier-air` v4 and
   `after-close-air` v3-flare-focus, both games ended on points with our points at 100-350
   and theirs at 0: shots 17-18 for us (1-2 hits) vs 17-24 for them (9-18 hits); damage
   86 vs 517 and 62 vs 443; 3-4 of our aircraft lost; refused orders 109 and 3,684.
3. Not tested: Air has no candidate for this review. The gap is hit rate in the merge
   (6-11% in those games) against 2/3 in the house rosters; the local harness does not
   reproduce the ladder opponent's merge, so a local winner would not be evidence.
