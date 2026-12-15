# ANALYSIS v4 — hai set thua 0 điểm vs bastion: Dijkstra field bị Float32 cắt cụt

Ngày: 16/12/2026. Chỉ test local, chưa upload.

## Triệu chứng

| Set | Version | Seed | Score | Blocked (mình) | Fires |
|---|---|---|---|---|---|
| m_a1aab792bf17 | v2 (2 MBT + 2 scout) | 3586600046 | 0–28584 (0–12268, 0–16316) | 4585 | 8 |
| m_adf3ce5cba8f | v3 (2 MBT + missile) | 879697386 | 0–33128 (0–16564 cả hai game) | 2285 | 0 |

Cả hai set đều map **city**, cả hai phía spawn đều thua như nhau (game 2 đổi phía
vẫn 0 điểm). Re-simulate replay bằng engine chính thức (`tools/arena-sim.mjs`,
rules s3.0.0 local so với live s3.0.1) tái tạo đúng score từng game.

Track vị trí cho thấy toàn đội kẹt ở một tuyến phố dọc và dao động y 61–67 suốt
~4.000 tick không qua được dãy nhà: seed 3586600046 kẹt ở x≈49–50 (phía tây) /
x≈78 (phía đông); seed 879697386 kẹt ở x≈37–38 và x≈52 / x≈76 và x≈90. Chỉ
một MBT của v2 lọt vào plaza centre ở mỗi game rồi chết một mình; không hull nào
khác từng vào vòng objective, nên score đúng 0. Blocked events chủ yếu
`building` + `unit` (hulls chen nhau trong phố hẹp), refused = 0, không lỗi tick.

Tái hiện local trên đúng hai seed, đối thủ house bot cầm draft bastion
(mbt+artillery+drone+scout), cả hai phía: v2/v3 đa số hull kết thúc trận vẫn ở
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

- Field centre của v3: chỉ **490 tile finite** (seed 3586600046) và **598 tile**
  (seed 879697386), trong khi BFS từ cùng nguồn tới được **6.142 / 6.668 tile**
  passable — tức field chỉ phủ plaza centre và vùng lân cận, phần còn lại của
  map là `Infinity`, kể cả hai spawn và mọi tuyến phố đội mình đứng.
- `fieldGoal()` khi field tại tile của unit là `Infinity` thì trả thẳng
  **anchor** — unit lái thẳng về anchor xuyên qua dãy nhà, đâm tường, reverse
  6 tick, rồi lặp lại y hệt. Không có stuck detection nên vòng lặp kéo dài cả
  trận (~4.700 tick).

Bug tồn tại từ v1 (mọi version đều dùng chung `distanceField`), chỉ là ở nature/
bridge steering thẳng về anchor thường vẫn tới nơi nên không lộ; city với phố
hẹp và wall penalty lớn làm nó chết hẳn. Nó cũng giải thích city luôn là family
yếu nhất (41,3% v1 → 48,8% v2 → 56,3% v3) dù đã sửa contest-first.

## v4 sửa gì (`controller-v4-candidate.js`, từ v3, draft/tactics giữ nguyên)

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
xuống 2–378 (v3: 130–1.305 và thua 3/8 kể cả trước house bot). Mọi hull kết
thúc trận ở trong/quanh plaza centre.

House bots, `--rules s3`, simulator chính thức, replay verify đủ, 0 tick error,
0 refused:

| | seeds20 (160 trận) | city seeds10 (80) | nature seeds10 | bridge seeds10 |
|---|---|---|---|---|
| v3 | 74,4% | 56,3% | — | — |
| **v4** | **95,0% (152-8-0)** | **100% (80-0-0)** | 91,3% | 93,8% |

Blocked-by-building giảm còn 0,8% hull-ticks seeds20 (city 0,7%). Damage
dealt/taken 438/186 mỗi trận seeds20.

Profile: tick p50 0,004 ms, p99 0,042 ms (Node). Có vài tick spike > 0,8 ms và
hello p50 ~21 ms trên máy đang chia sẻ CPU (bản chỉ-vá-epsilon cũng có spike
tương tự, kể cả hello max bất thường 8,2 s do tranh CPU), nên khi upload cần
nhìn `budgetMaxPerTick`/`helloBudget` của smoke test live để xác nhận ngân sách
QuickJS; Dijkstra giờ expand toàn map thay vì ~500 tile nên hello nặng hơn v3
một cách thật, dù vẫn là 4 field × 16.384 tile.

## Khuyến nghị

**Upload v4 ngay, thay v3.** Đây không phải cải thiện chiến thuật mà là sửa bug
làm bot bất động trên city — mỗi set city trên ladder hiện tại gần như thua chắc
0 điểm, và rating/100-set bounty đều đang bị nó kéo xuống. Bằng chứng: tái tạo
đúng hai set live, field coverage 490 → 6.142 tile, thắng 8/8 trên hai seed đó
trước draft bastion, seeds20 74,4% → 95,0%, city 56,3% → 100%.

Lưu ý sau upload: theo dõi smoke budget, và mấy set city đầu tiên xem blocked
share; nếu một hull vẫn kẹt (trận repro có một trận blocked 378 do chen nhau
trên điểm), stuck detection là lưới đỡ chứ chưa phải điều phối giao thông.
