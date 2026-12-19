// Terrain-aware Season 3 controller for battle.training (Armor) — v6.
//
// v6 change: sidestep to open a shadowed firing lane. Tick-level replay
// analysis of the 18 Dec 2026 losses showed the second MBT shadowed behind
// the first, loaded, in range and aimed but unable to fire, frozen by
// stop-to-shoot, which never checked the friendly lane. A shadowed MBT now
// steps perpendicular to its firing line until the lane clears.
//
// v5 change, from the ranked 0-2 loss m_1dbd2a003e47 vs sevro-pack (game 1
// hill_locked at 4800 ticks, 5150-5738; game 2 eliminated at 1863, 944-1386):
// a missile always stationed at `a.back` (9 tiles behind the circle edge of a
// 5-tile-radius point) cannot see the far half of the point (sensor 18 tiles)
// and, with no contact, never moves. In game 1 the missile sat at `a.back`
// from tick 346 to 4800 (throttle 0 on 4,453 of 4,760 ticks, 3 shots), was the
// only surviving hull from tick 2272, scored nothing, and the set was lost on
// points by 588. Fix: when it is the last ground hull alive and no ground
// enemy is inside the 13-tile kite band, the missile takes its objective
// (anchor `a.own`, inside the circle) instead of idling outside it. With a
// squad still fighting it keeps the v4 staging rule; the kite rule still
// pulls it out when a ground enemy closes inside 13 tiles.
//
// v4 fix, from two ranked city sets vs bastion lost 0-2 with score exactly
// 0 (m_a1aab792bf17, m_adf3ce5cba8f; see ANALYSIS.md): the
// Dijkstra distance fields were stored in a Float32Array, and the stale-
// heap-entry check `c > field[i]` compared the double cost pushed on the
// heap against the float32-rounded value stored in the field. Whenever
// rounding went down (city tile costs like 0.625 + 0.85*walls are not
// float32-exact), the node was treated as stale and never expanded, so
// the centre field covered only ~490 of 6,142 reachable tiles — the plaza
// and little else. Every hull outside that pocket got field=Infinity,
// fieldGoal fell back to steering straight at the anchor, and the squad
// wedged against building walls for the whole game (blocked 2,285-4,585
// per set, score 0). Fixes: Float64Array fields + epsilon stale check,
// a nearest-finite-tile fallback instead of steering at the anchor when
// the field has a hole, and stuck detection with a perpendicular detour
// as a safety net. Draft/tactics unchanged from v3 (2 MBT + missile).
//
// v2 changes, from the first ranked set vs amber-circuit (lost 0-2,
// hill_locked both games; see ANALYSIS.md): we out-damaged and out-killed
// the opponent but lost the objective clock. Their two APCs (captureWeight
// 2) scored 8/tick on the centre and 4/tick on a flank while our MBTs
// stopped outside the circle to shoot, our scouts died before the centre
// even opened, and late-game both surviving MBTs parked on the centre
// (4/tick) exactly matching the uncontested flank APC (4/tick), so the
// lead could never close. Fixes: (1) never stop-to-shoot outside a point
// the enemy is exclusively holding — drive in and contest; (2) one
// designated responder (scout first, then the second MBT/APC) leaves a
// held centre to contest an enemy-held flank;
// (3) captureWeight-2 hulls sitting on an
// objective get extra focus-fire priority.
//
// Paid-promotion disclosure: this integration was prepared for a promotedby.ai
// campaign for battle.training. It is an original controller, not a copy of
// the official starter. See README.md for the full disclosure.
//
// What it does differently from the starter:
//   * Precomputes Dijkstra distance fields (in hello) from every objective
//     and from spawn over the real passability map
//     (h.rules.terrainSpeed[class] > 0), so hulls route around buildings,
//     water, rock and ruins instead of steering into them and fanning out.
//   * Plays the Season 3 objective clock: flanks first, the heavy centre
//     only once it opens (rules.objectives.centreOpensAt), APCs capture,
//     drones spot (they cannot capture in Season 3).
//   * Focus fire: one squad primary target, chosen by threat and remaining
//     HP, with target leading, a friendly-fire lane check, a cover/smoke
//     line-of-fire check, and stop-to-shoot discipline for the moving
//     dispersion rules. MBTs do not waste shells on drones (antiAir false)
//     and conserve their finite ammunition.
//   * Contact memory with velocity estimates, artillery-dodge, low-HP
//     retreat to spawn for resupply, engineer mines/smoke, missile lock
//     discipline (target sent every tick), and range-band kiting.
//
// All numbers that matter are read from h.rules at runtime.

const FP = 65536;
const FULL = 4096;
const DRAFT = ["mbt", "mbt", "missile"];

let R = null;          // rules
let M = null;          // map
let side = 0;
let W = 0, H = 0;
let passableTile = null;   // Uint8Array, from rules.terrainSpeed
let tileCost = null;       // Float32Array, cost of entering a tile
let objFields = [];        // Dijkstra field per objective index
let spawnField = null;     // Dijkstra field to own spawn
let centreIdx = -1;
let flankIdx = [];         // objective indices, nearest flank first
let anchors = [];          // per objective: {centre, own, left, right, far, back}
let ownSpawn = [0, 0];
let enemySpawn = [0, 0];
let memory = new Map();    // enemy id -> last seen contact + velocity
let unitState = new Map(); // own id -> {goal, goalTick, blockedUntil, smokeTick, mineTick}
let kindIndex = new Map(); // own id -> index among its kind

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const angleTo = (ax, ay, bx, by) =>
  Math.round((Math.atan2(by - ay, bx - ax) / (2 * Math.PI)) * FULL) & (FULL - 1);
function angDiff(a, b) { const d = (b - a) & (FULL - 1); return d > FULL / 2 ? d - FULL : d; }
const tileOf = (x, y) => [clamp(Math.floor(x / FP), 0, W - 1), clamp(Math.floor(y / FP), 0, H - 1)];

function tilePassable(tx, ty) {
  return tx >= 0 && ty >= 0 && tx < W && ty < H && passableTile[ty * W + tx] === 1;
}
function pointPassable(x, y) {
  const tx = Math.floor(x / FP), ty = Math.floor(y / FP);
  return tilePassable(tx, ty);
}
// Sample a segment; every sampled tile must be enterable (no corner cutting).
function segmentPassable(ax, ay, bx, by) {
  const d = dist(ax, ay, bx, by);
  const steps = Math.max(1, Math.ceil(d / (FP * 0.5)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!pointPassable(ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
  }
  return pointPassable(bx, by);
}

// --- Dijkstra distance field over the passability map (4-connected) -------
function distanceField(sources) {
  // Float64, not Float32: see the v4 note at the top. Float32 rounding
  // silently pruned Dijkstra expansion and left most of a city map with
  // field=Infinity.
  const field = new Float64Array(W * H).fill(Infinity);
  const heap = []; // [cost, index] binary heap
  const push = (c, i) => {
    heap.push([c, i]);
    let n = heap.length - 1;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (heap[p][0] <= heap[n][0]) break;
      const tmp = heap[p]; heap[p] = heap[n]; heap[n] = tmp; n = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let n = 0;
      for (;;) {
        const l = n * 2 + 1, r = l + 1;
        let m = n;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === n) break;
        const tmp = heap[m]; heap[m] = heap[n]; heap[n] = tmp; n = m;
      }
    }
    return top;
  };
  for (const [tx, ty] of sources) {
    if (!tilePassable(tx, ty)) continue;
    const i = ty * W + tx;
    if (field[i] > 0) { field[i] = 0; push(0, i); }
  }
  while (heap.length) {
    const [c, i] = pop();
    if (c > field[i] + 1e-9) continue; // stale heap entry (epsilon: v4)
    const x = i % W, y = (i / W) | 0;
    const h0 = M.heights[i];
    const nb = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
    for (const [nx, ny] of nb) {
      if (!tilePassable(nx, ny)) continue;
      const j = ny * W + nx;
      const slope = Math.abs(M.heights[j] - h0) * 0.012;
      const nc = c + tileCost[j] + slope;
      if (nc < field[j]) { field[j] = nc; push(nc, j); }
    }
  }
  return field;
}

// Nearest passable tile to (tx, ty), spiralling outward.
function snapTile(tx, ty) {
  tx = clamp(Math.round(tx), 0, W - 1); ty = clamp(Math.round(ty), 0, H - 1);
  if (tilePassable(tx, ty)) return [tx, ty];
  for (let r = 1; r < 24; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (tilePassable(tx + dx, ty + dy)) return [tx + dx, ty + dy];
      }
    }
  }
  return [tx, ty];
}
const tileCentre = ([tx, ty]) => [tx * FP + FP / 2, ty * FP + FP / 2];

function buildMap(h) {
  R = h.rules; M = h.map; side = h.side;
  W = M.width; H = M.height;
  passableTile = new Uint8Array(W * H);
  tileCost = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const cls = M.terrain[i];
    const speed = (R.terrainSpeed[cls] ?? R.terrainSpeed[String(cls)] ?? 0);
    passableTile[i] = speed > 0 ? 1 : 0;
    // Cost of crossing a tile ~ 1 / speed factor; forest/ford are slow,
    // roads fast. A small extra cost keeps hulls off walls and bridges.
    tileCost[i] = speed > 0 ? FP / speed : 1e9;
    if (cls === 7) tileCost[i] += 0.15; // destructible bridge deck
  }
  // Wall-hugging penalty: tiles next to impassable ground clip corners.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!passableTile[i]) continue;
      let walls = 0;
      if (!tilePassable(x + 1, y)) walls++;
      if (!tilePassable(x - 1, y)) walls++;
      if (!tilePassable(x, y + 1)) walls++;
      if (!tilePassable(x, y - 1)) walls++;
      tileCost[i] += walls * (M.family === 'city' ? 0.85 : 0.22);
    }
  }

  ownSpawn = tileCentre(snapTile(M.spawns[side][0], M.spawns[side][1]));
  enemySpawn = tileCentre(snapTile(M.spawns[1 - side][0], M.spawns[1 - side][1]));
  spawnField = distanceField([tileOf(ownSpawn[0], ownSpawn[1])]);

  const objs = h.objectives || [];
  // The centre objective is the one nearest the map centre.
  let bestCentre = Infinity;
  objs.forEach((o, i) => {
    const d = dist(o.x, o.y, (W / 2) * FP, (H / 2) * FP);
    if (d < bestCentre) { bestCentre = d; centreIdx = i; }
  });
  flankIdx = objs.map((_, i) => i).filter(i => i !== centreIdx)
    .sort((a, b) =>
      dist(ownSpawn[0], ownSpawn[1], objs[a].x, objs[a].y) -
      dist(ownSpawn[0], ownSpawn[1], objs[b].x, objs[b].y));

  objFields = objs.map(o => {
    const [cx, cy] = tileOf(o.x, o.y);
    const sources = [];
    const r = Math.max(1, Math.floor((o.radius / FP) * 0.5));
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (dx * dx + dy * dy <= r * r) sources.push([cx + dx, cy + dy]);
    if (!sources.some(([x, y]) => tilePassable(x, y))) sources.push(snapTile(cx, cy));
    return distanceField(sources);
  });

  // Anchor points around each objective, snapped onto passable ground.
  anchors = objs.map(o => {
    const radiusTiles = o.radius / FP;
    const toOwn = Math.atan2(ownSpawn[1] - o.y, ownSpawn[0] - o.x);
    const at = (ang, tiles) => tileCentre(snapTile(
      o.x / FP + Math.cos(ang) * tiles, o.y / FP + Math.sin(ang) * tiles));
    return {
      centre: at(0, 0),
      own: at(toOwn, radiusTiles * 0.55),
      left: at(toOwn + Math.PI / 2, radiusTiles * 0.7),
      right: at(toOwn - Math.PI / 2, radiusTiles * 0.7),
      far: at(toOwn + Math.PI, radiusTiles * 0.55),
      back: at(toOwn, radiusTiles + 9),
      farBack: at(toOwn, radiusTiles + 16),
    };
  });

  memory = new Map();
  unitState = new Map();
  kindIndex = new Map();
  const counts = {};
  for (const u of h.units || []) {
    counts[u.kind] = (counts[u.kind] || 0) + 1;
    kindIndex.set(u.id, counts[u.kind] - 1);
  }
}

// Follow a distance field downhill towards an anchor point. Walk the
// steepest-descent path tile by tile (4-connected, so it rounds building
// corners instead of cutting them) and aim at a waypoint a few tiles along
// it. A radius-lookahead gradient gets stuck behind city blocks; the
// tile-by-tile descent cannot, because Dijkstra guarantees a downhill
// neighbour on every passable tile outside the source.
// v4 safety net: if the unit stands on a tile the field never reached
// (Infinity), do NOT steer straight at the anchor — that is exactly how
// the squad wedged on city walls for two whole sets. Head for the nearest
// tile the field did reach, spiralling outward, preferring one we can
// drive to in a straight enterable line.
function nearestFiniteTile(field, u) {
  const [tx, ty] = tileOf(u.x, u.y);
  let fallback = null;
  for (let r = 1; r <= 24; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = tx + dx, ny = ty + dy;
        if (!tilePassable(nx, ny) || !isFinite(field[ny * W + nx])) continue;
        const c = tileCentre([nx, ny]);
        if (segmentPassable(u.x, u.y, c[0], c[1])) return c;
        if (!fallback) fallback = c;
      }
    }
    if (fallback && r >= 6) return fallback;
  }
  return fallback;
}

function fieldGoal(field, u, anchor) {
  if (dist(u.x, u.y, anchor[0], anchor[1]) < FP * 5
      && segmentPassable(u.x, u.y, anchor[0], anchor[1])) return anchor;
  if (M.family !== 'city') {
    // Open maps: a radius-3 gradient lookahead drives smoother lines.
    const [tx, ty] = tileOf(u.x, u.y);
    if (!isFinite(field[ty * W + tx])) return nearestFiniteTile(field, u) || anchor;
    let best = null, bestScore = Infinity;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (!dx && !dy) continue;
        const nx = tx + dx, ny = ty + dy;
        if (!tilePassable(nx, ny)) continue;
        const fv = field[ny * W + nx];
        if (!isFinite(fv)) continue;
        const px = nx * FP + FP / 2, py = ny * FP + FP / 2;
        const score = fv + 0.45 * (dist(px, py, anchor[0], anchor[1]) / FP);
        if (score < bestScore && segmentPassable(u.x, u.y, px, py)) {
          bestScore = score; best = [px, py];
        }
      }
    }
    return best || anchor;
  }
  let [tx, ty] = tileOf(u.x, u.y);
  if (!isFinite(field[ty * W + tx])) return nearestFiniteTile(field, u) || anchor;
  const path = [];
  for (let step = 0; step < 16; step++) {
    const here = field[ty * W + tx];
    let bx = -1, by = -1, best = here - 1e-6;
    const nb = [[tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]];
    for (const [nx, ny] of nb) {
      if (!tilePassable(nx, ny)) continue;
      const fv = field[ny * W + nx];
      if (fv < best) { best = fv; bx = nx; by = ny; }
    }
    if (bx < 0) break; // at the source basin: head for the anchor itself
    tx = bx; ty = by;
    path.push([tx, ty]);
    if (best <= 0) break;
  }
  if (!path.length) return anchor;
  // Farthest path tile we can drive to in a straight enterable line,
  // at least a few tiles ahead so steering stays smooth.
  let waypoint = path[Math.min(path.length - 1, 3)];
  for (let i = Math.min(path.length - 1, 10); i >= 3; i--) {
    const c = tileCentre(path[i]);
    if (segmentPassable(u.x, u.y, c[0], c[1])) { waypoint = path[i]; break; }
  }
  return tileCentre(waypoint);
}

// --- Target selection -------------------------------------------------------
const THREAT = { missile: 50, artillery: 46, mbt: 44, apc: 34, engineer: 26, scout: 22, drone: 12 };

function updateMemory(o) {
  for (const c of o.contacts) {
    const prev = memory.get(c.id);
    let vx = 0, vy = 0;
    if (prev && o.tick > prev.tick) {
      const dt = o.tick - prev.tick;
      vx = (c.x - prev.x) / dt; vy = (c.y - prev.y) / dt;
      // Contacts can jump when a different sensor picks them up; cap speed.
      const sp = Math.hypot(vx, vy), cap = FP * 0.4;
      if (sp > cap) { vx *= cap / sp; vy *= cap / sp; }
    } else if (c.speed) {
      const rad = (c.heading / FULL) * 2 * Math.PI;
      vx = Math.cos(rad) * c.speed; vy = Math.sin(rad) * c.speed;
    }
    memory.set(c.id, { ...c, tick: o.tick, vx, vy, visible: true });
  }
  const visibleIds = new Set(o.contacts.map(c => c.id));
  for (const [id, m] of memory) {
    if (o.tick - m.tick > 400) memory.delete(id);
    else if (!visibleIds.has(id)) m.visible = false;
  }
}

function pickPrimary(o, alive) {
  let best = null, bestScore = -Infinity;
  for (const c of o.contacts) {
    if (c.kind === "drone") continue; // ground primary; drones handled per-unit
    const hpFrac = c.hpFrac / FP;
    let nearest = Infinity, inRange = 0;
    for (const u of alive) {
      const d = dist(u.x, u.y, c.x, c.y);
      nearest = Math.min(nearest, d);
      const gun = R.units[u.kind].gun;
      if (gun.mode !== "none" && d <= gun.maxRange) inRange++;
    }
    let score = (THREAT[c.kind] || 20) + (1 - hpFrac) * 55 + inRange * 14
      - (nearest / FP) * 0.7;
    // Enemies sitting on an objective are worth removing first; a
    // captureWeight-2 hull (APC) there is scoring double, so it is the
    // highest-value kill on the map (v2: amber-circuit's APCs out-scored
    // us while we shot their MBT/scout).
    for (const ob of o.objectives || []) {
      if (dist(c.x, c.y, ob.x, ob.y) <= ob.radius) {
        score += 10 + ob.weight * 3
          + ((R.units[c.kind]?.captureWeight ?? 1) - 1) * 22;
      }
    }
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

function predict(c, ticks) {
  const m = memory.get(c.id);
  if (!m) return [c.x, c.y];
  const t = clamp(ticks, 0, 120);
  return [Math.round(c.x + m.vx * t), Math.round(c.y + m.vy * t)];
}

// Approximate line-of-fire: ruins/buildings stop shells, deep forest stops
// them after a few tiles, smoke blocks sight. Sensor contact relaxes the
// height test (if we can see it, the shell usually gets there).
function lineOfFireClear(u, tx, ty, o) {
  const d = dist(u.x, u.y, tx, ty);
  const steps = Math.max(1, Math.ceil(d / (FP * 0.75)));
  let forest = 0;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = u.x + (tx - u.x) * t, y = u.y + (ty - u.y) * t;
    const [gx, gy] = tileOf(x, y);
    const cls = M.terrain[gy * W + gx];
    if (cls === 6 || cls === 8) return false;
    if (cls === 1) { forest++; if (forest >= 5) return false; }
  }
  for (const s of o.smokes || []) {
    // Distance from smoke centre to the shot segment.
    const vx = tx - u.x, vy = ty - u.y;
    const len2 = vx * vx + vy * vy || 1;
    const t = clamp(((s.x - u.x) * vx + (s.y - u.y) * vy) / len2, 0, 1);
    if (dist(s.x, s.y, u.x + vx * t, u.y + vy * t) < s.radius * 0.8) return false;
  }
  return true;
}

// Season 3 friendly fire: never shoot through a friendly hull.
// v6: laneBlocker returns the friendly hull shadowing the lane (or null),
// so a shadowed MBT can sidestep to open it; friendlyInLane wraps it.
function laneBlocker(u, tx, ty, alive) {
  const vx = tx - u.x, vy = ty - u.y;
  const len2 = vx * vx + vy * vy || 1;
  for (const f of alive) {
    if (f.id === u.id || f.kind === "drone") continue;
    const t = ((f.x - u.x) * vx + (f.y - u.y) * vy) / len2;
    if (t < 0.08 || t > 0.92) continue;
    const clear = (R.units[f.kind].radius || FP * 0.55) + FP * 0.3;
    if (dist(f.x, f.y, u.x + vx * t, u.y + vy * t) < clear) return f;
  }
  return null;
}

function friendlyInLane(u, tx, ty, alive) {
  return laneBlocker(u, tx, ty, alive) !== null;
}
// --- Objective assignment ---------------------------------------------------
function assignObjective(u, o) {
  const objs = o.objectives || [];
  if (!objs.length) return -1;
  const near = flankIdx.length ? flankIdx[0] : centreIdx;
  const far = flankIdx.length > 1 ? flankIdx[1] : near;
  const idx = kindIndex.get(u.id) || 0;
  const centreObj = objs[centreIdx];
  const centreOurs = centreObj && centreObj.owner === side && centreObj.state === "held";
  const centreContested = centreObj && centreObj.state === "contested";
  // Season 3's centre (weight 4, bridge mid-span 3) out-scores both flanks
  // together. The main effort therefore deploys to the centre before it
  // opens at centreOpensAt and fights for it; flanks are held by the spare
  // capture hull and the scout, not by splitting the squad evenly.
  if (u.kind === "drone") return centreIdx;

  // v2 flank responder. v1 sent everyone to the centre and only peeled a
  // scout to the near flank after tick 1400 with the centre held; against
  // amber-circuit both scouts were dead by then, the enemy flank APC scored
  // 4/tick uncontested all game, and our two MBTs on the centre also made
  // 4/tick, so the deficit was frozen. Now exactly one responder — scout
  // first, then the second MBT/APC — contests an enemy-held flank (stopping
  // its scoring is worth as much as holding the centre) once the centre is
  // ours, or banks an empty flank. At least one hull always stays centre.
  const aliveGround = (o.units || []).filter(x => x.alive && x.kind !== "drone");
  if (aliveGround.length >= 2) {
    const enemyFlank = flankIdx
      .filter(i => objs[i] && objs[i].owner === 1 - side && objs[i].state === "held")
      .sort((a, b) => objs[b].weight - objs[a].weight)[0];
    // Strict gating, measured: also banking an empty flank and raiding an
    // enemy flank before the centre is ours both looked right on paper but
    // lost the v2-vs-v1 head-to-head (14-18-8 vs 19-13-8 strict, same 80.0%
    // seeds10 house set). Only contest an enemy-held flank, only from a
    // held centre.
    let flankJob = -1;
    if (centreOurs && enemyFlank !== undefined) flankJob = enemyFlank;
    if (flankJob >= 0) {
      const pref = ["scout", "mbt", "apc", "engineer", "missile", "artillery"];
      const responder = aliveGround.slice().sort((a, b) =>
        pref.indexOf(a.kind) - pref.indexOf(b.kind)
        || (kindIndex.get(b.id) || 0) - (kindIndex.get(a.id) || 0))[0];
      if (responder && u.id === responder.id) return flankJob;
    }
  }

  if (u.kind === "scout") return centreIdx;
  if (u.kind === "apc") {
    if (idx === 0) return centreIdx;      // 2x capture on the heavy point
    return centreOurs ? near : centreIdx; // spare APC: flank, or reinforce
  }
  if (u.kind === "engineer") return centreIdx;
  return centreIdx; // MBT / missile / artillery support the centre fight
}

function anchorFor(u, objIdx, o) {
  const a = anchors[objIdx];
  if (!a) return ownSpawn;
  const idx = kindIndex.get(u.id) || 0;
  switch (u.kind) {
    case "apc": return idx === 0 ? a.centre : a.own;
    case "engineer": return a.own;
    case "mbt": return idx % 2 ? a.left : a.right;
    case "missile": return a.back;
    case "artillery": return a.farBack;
    case "scout":
      // NOTE (v2, tested and rejected): staging scouts on the own-side
      // approach until just before the centre opens — tempting after both
      // scouts died at ticks 227-359 vs amber-circuit, before
      // centreOpensAt (500) — cost 7.5 points locally (68.8% vs 76.3%,
      // seeds10 house set); own-side anchors (71.3%) and earlier scout
      // kiting (73.8%) also regressed. Early scout presence on the centre
      // is worth more than scout survival. See ANALYSIS.md.
      return idx === 0 ? a.far : a.left;
    case "drone": return a.centre;
    default: return a.own;
  }
}

// --- Steering ---------------------------------------------------------------
function steerToward(order, u, goal, throttleScale = 1) {
  const spec = R.units[u.kind];
  // Local obstacle fan if the straight line is not enterable.
  let want = angleTo(u.x, u.y, goal[0], goal[1]);
  if (u.kind !== "drone" && !segmentPassable(u.x, u.y,
      u.x + Math.cos((want / FULL) * 2 * Math.PI) * FP * 2,
      u.y + Math.sin((want / FULL) * 2 * Math.PI) * FP * 2)) {
    for (const off of [256, -256, 512, -512, 768, -768, 1024, -1024]) {
      const a = (want + off) & (FULL - 1);
      const rad = (a / FULL) * 2 * Math.PI;
      const px = u.x + Math.cos(rad) * FP * 1.8, py = u.y + Math.sin(rad) * FP * 1.8;
      if (pointPassable(px, py)
          && (M.family !== 'city' || segmentPassable(u.x, u.y, px, py))) {
        want = a; break;
      }
    }
  }
  const d = angDiff(u.heading, want);
  order.steer = clamp(Math.round((d / Math.max(1, spec.turnRate)) * FP), -FP, FP);
  const goalDist = dist(u.x, u.y, goal[0], goal[1]) / FP;
  let throttle = FP * throttleScale;
  if (Math.abs(d) > 700) throttle *= 0.15;
  else if (Math.abs(d) > 340) throttle *= 0.55;
  if (goalDist < 2.5) throttle *= clamp(goalDist / 2.5, 0.12, 1);
  order.throttle = Math.round(throttle);
  return d;
}

globalThis.controller = {
  draft(h) {
    const d = h.draft;
    if (!d) return undefined;
    // Two MBTs and two scouts on every family: in local Season 3 testing
    // this out-fought APC/engineer/missile drafts (see TESTING.md), because
    // the centre fight is decided by focused direct fire. tick() still
    // handles every other kind if the draft is changed.
    const pick = DRAFT.slice();
    const cost = pick.reduce((c, k) => c + (d.costs[k] ?? 99), 0);
    const armed = pick.some(k => k !== "drone");
    return cost <= d.budget && pick.length >= d.min && pick.length <= d.max
      && armed && pick.every(k => d.roster.includes(k)) ? pick : undefined;
  },

  hello(h) { buildMap(h); },

  tick(o) {
    if (!R) return { units: [] };
    updateMemory(o);
    const alive = o.units.filter(u => u.alive);
    const soloGround = alive.filter(x => x.kind !== "drone").length === 1;
    const primary = pickPrimary(o, alive);
    const orders = [];
    let say = null;
    if (o.tick === 60) say = "main effort centre, deploy before it opens";
    if (o.tick === 540) say = "centre open: main effort shifts";

    for (const u of alive) {
      const spec = R.units[u.kind];
      const gun = spec.gun;
      const order = { id: u.id };
      let st = unitState.get(u.id);
      if (!st) { st = { goal: null, goalTick: -99, blockedUntil: 0, smokeTick: -999, mineTick: -999, progPos: null, progTick: 0, unstickUntil: 0, unstickGoal: null }; unitState.set(u.id, st); }
      if (u.blocked) st.blockedUntil = o.tick + (M.family === 'city' ? 6 : 14);

      const hpFrac = u.hp / u.maxHp;
      const objIdx = assignObjective(u, o);
      const obj = objIdx >= 0 ? (o.objectives || [])[objIdx] : null;
      const anchor = objIdx >= 0 ? anchorFor(u, objIdx, o) : ownSpawn;

      // Nearest visible enemy (any kind) and nearest ground enemy.
      let nearest = null, nearestD = Infinity, nearestGround = null, nearestGroundD = Infinity;
      for (const c of o.contacts) {
        const d = dist(u.x, u.y, c.x, c.y);
        if (d < nearestD) { nearestD = d; nearest = c; }
        if (c.kind !== "drone" && d < nearestGroundD) { nearestGroundD = d; nearestGround = c; }
      }

      // --- decide movement goal -------------------------------------------
      let goal = null, goalField = null, urgency = 1;
      const incoming = (o.incoming || [])
        .filter(s => dist(u.x, u.y, s.x, s.y) < FP * 4.5)
        .sort((a, b) => a.ticks - b.ticks)[0];

      const outOfAmmo = u.ammo === 0 && (u.kind === "mbt" || u.kind === "missile" || u.kind === "artillery");
      const mustRetreat = (hpFrac < 0.22 && nearestGroundD < FP * 18) || outOfAmmo;

      if (!o.canMove) {
        goal = null;
      } else if (incoming && u.kind !== "drone") {
        // Step sideways out of the splash, away from the impact point.
        const away = Math.atan2(u.y - incoming.y, u.x - incoming.x) + Math.PI / 3;
        goal = [u.x + Math.cos(away) * FP * 6, u.y + Math.sin(away) * FP * 6];
        urgency = 1;
      } else if (mustRetreat) {
        goal = ownSpawn; goalField = spawnField;
      } else if (u.kind === "drone") {
        // Spot from an offset orbit; flee anti-air hulls. Drones cannot
        // capture in Season 3, so never park on the point.
        const threat = o.contacts.find(c =>
          (c.kind === "scout" || c.kind === "apc") && dist(u.x, u.y, c.x, c.y) < FP * 20);
        if (threat) {
          goal = [u.x * 2 - threat.x, u.y * 2 - threat.y];
        } else {
          const base = primary ? [primary.x, primary.y] : anchor;
          const ang = o.tick / 260 + u.id * 1.7;
          goal = [base[0] + Math.cos(ang) * FP * 15, base[1] + Math.sin(ang) * FP * 15];
        }
      } else if (nearestGround && nearestGroundD < FP * 7 && u.kind !== "mbt" && u.kind !== "apc") {
        // Fragile hulls kite away from point-blank ground enemies.
        goal = [u.x + (u.x - nearestGround.x) * 1.6, u.y + (u.y - nearestGround.y) * 1.6];
      } else {
        goal = anchor;
        goalField = objIdx >= 0 ? objFields[objIdx] : spawnField;
      }

      // v2 contest-first, movement half: anchors can snap onto passable
      // ground outside the circle (bridge gorge, city block), and v1 then
      // "arrives" and parks there while the enemy scores. If the enemy
      // exclusively holds our assigned point and we are outside it, the
      // goal is the point itself, not the anchor.
      if (!mustRetreat && !incoming && obj && obj.owner === 1 - side
          && obj.state === "held" && dist(u.x, u.y, obj.x, obj.y) > obj.radius
          && u.kind !== "drone" && u.kind !== "artillery" && u.kind !== "missile") {
        goal = [obj.x, obj.y];
        goalField = objFields[objIdx];
      }

      // v5 last-hull rule: a missile left alone with no ground enemy in
      // the kite band takes the point itself instead of holding a.back
      // outside the circle while the enemy scores.
      if (u.kind === "missile" && soloGround && objIdx >= 0 && obj
          && (!nearestGround || nearestGroundD >= FP * 13)) {
        goal = anchors[objIdx].own;
        goalField = objFields[objIdx];
      }

      // Range-band keeping for shooters with a visible primary: close to
      // effective range, then stop and shoot (moving dispersion is real).
      let wantStop = false;
      const myTarget = primary && !(u.kind === "mbt" && primary.kind === "drone")
        ? primary : nearestGround;
      if (myTarget && gun.mode === "direct" && u.kind !== "engineer") {
        const d = dist(u.x, u.y, myTarget.x, myTarget.y);
        const effRange = gun.maxRange * (u.kind === "scout" ? 0.82 : 0.9);
        const onObjective = obj && dist(u.x, u.y, obj.x, obj.y) <= obj.radius;
        // v2 contest-first: if the enemy exclusively holds our assigned
        // point they are scoring every tick (an APC there scores double).
        // Stopping outside the circle to shoot — v1's MBT behaviour, which
        // parked 10-16 tiles out while amber-circuit's centre APC made
        // 8/tick — never contests it. Drive into the circle first; the
        // stop-to-shoot discipline resumes once we are inside.
        const enemyScoring = obj && obj.owner === 1 - side && obj.state === "held";
        if (d <= effRange && lineOfFireClear(u, myTarget.x, myTarget.y, o)
            && !incoming && !mustRetreat
            && !(enemyScoring && !onObjective)
            && (onObjective || u.kind === "mbt" || u.reload <= 25)) {
          // v6: a shadowed MBT (friendly hull in its firing lane) must not
        // freeze loaded and aimed behind it; sidestep perpendicular to
        // the firing line until the lane clears.
        const blocker = u.kind === "mbt" ? laneBlocker(u, myTarget.x, myTarget.y, alive) : null;
        if (!blocker) {
          wantStop = true;
        } else {
          const vx = myTarget.x - u.x, vy = myTarget.y - u.y;
          const len = Math.hypot(vx, vy) || 1;
          const cross = vx * (blocker.y - u.y) - vy * (blocker.x - u.x);
          let sgn = cross >= 0 ? -1 : 1;
          const px = -vy / len, py = vx / len;
          let gx = u.x + px * sgn * FP * 4, gy = u.y + py * sgn * FP * 4;
          if (!pointPassable(gx, gy) || !segmentPassable(u.x, u.y, gx, gy)) {
            sgn = -sgn;
            gx = u.x + px * sgn * FP * 4;
            gy = u.y + py * sgn * FP * 4;
          }
          if (pointPassable(gx, gy)) {
            goal = [gx, gy];
            goalField = null;
            st.goal = null;
          }
        }
        } else if (d > gun.maxRange && obj && obj.owner === 1 - side
            && dist(u.x, u.y, obj.x, obj.y) > obj.radius * 1.6) {
          // Enemy holds our assigned point and we cannot reach them from
          // the anchor: close to firing range of the point itself.
          goal = [obj.x, obj.y]; goalField = objFields[objIdx];
        }
      }
      if (u.kind === "missile" && nearestGround && nearestGroundD < FP * 13 && !mustRetreat) {
        goal = [u.x + (u.x - nearestGround.x), u.y + (u.y - nearestGround.y)];
        wantStop = false;
      }
      if (u.kind === "artillery" && nearestGround && nearestGroundD < gun.minRange * 1.4) {
        goal = [u.x + (u.x - nearestGround.x) * 1.5, u.y + (u.y - nearestGround.y) * 1.5];
        wantStop = false;
      }

      // v4 stuck detection (safety net): a hull that wants to move, is far
      // from its goal, and has not displaced 0.6 tiles in 100 ticks is
      // wedged (wall, corner, traffic). Detour perpendicular to the goal
      // direction for ~55 ticks towards whichever side is enterable, then
      // replan. The bastion sets had hulls oscillating against one wall
      // for 4,000+ ticks with no such escape.
      if (u.kind !== "drone" && o.canMove && goal && !wantStop && !incoming) {
        if (!st.progPos || dist(u.x, u.y, st.progPos[0], st.progPos[1]) > FP * 0.6) {
          st.progPos = [u.x, u.y]; st.progTick = o.tick;
        } else if (o.tick - st.progTick > 100
            && dist(u.x, u.y, goal[0], goal[1]) > FP * 3
            && o.tick >= st.unstickUntil) {
          const base = Math.atan2(goal[1] - u.y, goal[0] - u.x);
          let detour = null;
          for (const sgn of [1, -1]) {
            const a = base + sgn * Math.PI / 2;
            const px = u.x + Math.cos(a) * FP * 5, py = u.y + Math.sin(a) * FP * 5;
            if (pointPassable(px, py) && segmentPassable(u.x, u.y, px, py)) {
              detour = [px, py]; break;
            }
          }
          if (!detour) { // both sides walled: back out the way we came
            detour = [u.x - Math.cos(base) * FP * 5, u.y - Math.sin(base) * FP * 5];
          }
          st.unstickGoal = detour;
          st.unstickUntil = o.tick + 55;
          st.goal = null; // force waypoint replan after the detour
          st.progPos = [u.x, u.y]; st.progTick = o.tick;
        }
        if (o.tick < st.unstickUntil && st.unstickGoal) {
          goal = st.unstickGoal; goalField = null;
        }
      } else {
        st.progPos = [u.x, u.y]; st.progTick = o.tick;
      }

      if (o.canMove && goal) {
        if (wantStop) {
          order.throttle = 0;
          // Fixed-gun hulls (scout) aim with the hull.
          if (spec.fixedGun && myTarget) {
            const want = angleTo(u.x, u.y, myTarget.x, myTarget.y);
            const d = angDiff(u.heading, want);
            order.steer = clamp(Math.round((d / Math.max(1, spec.turnRate)) * FP), -FP, FP);
          }
        } else if (o.tick < st.blockedUntil && u.kind !== "drone") {
          // In streets a long reverse-and-spin wedges the hull; back out
          // briefly and turn towards the open side instead.
          if (M.family === 'city') {
            order.throttle = -Math.round(FP * 0.5);
            order.steer = (u.id % 2 ? FP : -FP);
          } else {
            order.throttle = -Math.round(FP * 0.7);
            order.steer = FP;
          }
        } else {
          // Recompute the field-following waypoint a few times a second,
          // staggered by unit id, to stay inside the tick CPU budget.
          if (!st.goal || o.tick - st.goalTick >= 6 || dist(u.x, u.y, st.goal[0], st.goal[1]) < FP) {
            st.goal = goalField && u.kind !== "drone" ? fieldGoal(goalField, u, goal) : goal;
            st.goalTick = o.tick;
          }
          // Separation: do not stack hulls on one tile.
          let gx = st.goal[0], gy = st.goal[1];
          for (const f of alive) {
            if (f.id === u.id || f.kind === "drone" || u.kind === "drone") continue;
            const d = dist(u.x, u.y, f.x, f.y);
            if (d > 0 && d < FP * (M.family === 'city' ? 1.8 : 2.4)) {
              gx += ((u.x - f.x) / d) * FP * (M.family === 'city' ? 0.8 : 1.6);
              gy += ((u.y - f.y) / d) * FP * (M.family === 'city' ? 0.8 : 1.6);
            }
          }
          if (dist(u.x, u.y, goal[0], goal[1]) < FP * 1.1 && !incoming) {
            order.throttle = 0; // arrived: hold instead of pushing into walls
          } else {
            steerToward(order, u, [gx, gy], urgency);
          }
        }
      }

      // --- weapons ----------------------------------------------------------
      if (u.kind === "missile") {
        const t = primary || nearestGround;
        if (t) {
          order.target = t.id; // every tick, or the lock resets
          const d = dist(u.x, u.y, t.x, t.y);
          const lockTicks = gun.lockTicks || 50;
          if (u.reload === 0 && u.ammo !== 0 && u.lockTarget === t.id
              && u.lockTicks >= lockTicks
              && d >= gun.minRange && d <= gun.maxRange
              && !(u.ammo <= 2 && t.hpFrac > FP * 0.75 && t.kind === "scout")) {
            order.fire = true;
          }
        }
      } else if (u.kind === "artillery") {
        // Fire at the primary, or at a remembered cluster on an objective.
        let t = primary;
        if (!t) {
          for (const m of memory.values()) {
            if (o.tick - m.tick < 240 && m.kind !== "drone"
                && (o.objectives || []).some(ob => dist(m.x, m.y, ob.x, ob.y) <= ob.radius)) {
              t = m; break;
            }
          }
        }
        if (t && u.reload === 0 && u.ammo !== 0) {
          const d = dist(u.x, u.y, t.x, t.y);
          if (d >= gun.minRange && d <= gun.maxRange) {
            const flight = 40 + d / FP; // ~2 s + 0.05 s per tile
            const aim = predict(t, flight);
            const splash = gun.splash || FP * 3;
            const friendlyNear = alive.some(f =>
              f.kind !== "drone" && dist(f.x, f.y, aim[0], aim[1]) < splash + FP);
            const worthIt = u.ammo > 3 || t.kind === "mbt" || t.kind === "apc"
              || t.kind === "missile" || t.hpFrac < FP * 0.6;
            if (!friendlyNear && worthIt) order.fire = aim;
          }
        }
        if (!order.fire && nearest && spec.secondary && u.reload2 === 0
            && nearestD <= spec.secondary.maxRange) {
          order.fire = true;
        }
      } else if (u.kind === "engineer") {
        // MG fires straight ahead; aim by steering when close.
        if (nearest && u.reload2 === 0 && nearestD <= (spec.secondary?.maxRange || FP * 8)) {
          const want = angleTo(u.x, u.y, nearest.x, nearest.y);
          if (Math.abs(angDiff(u.heading, want)) < 220) order.fire = true;
        }
        const charges = u.charges || {};
        if (charges.smoke > 0 && o.tick - st.smokeTick > 260
            && ((hpFrac < 0.45 && nearestGroundD < FP * 16)
              || (obj && obj.state === "contested" && nearestGroundD < FP * 12))) {
          order.ability = "smoke";
          st.smokeTick = o.tick;
        } else if (charges.mine > 0 && o.tick - st.mineTick > 220 && obj
            && dist(u.x, u.y, obj.x, obj.y) <= obj.radius
            && nearestGroundD > FP * 8
            && !(o.mines || []).some(m => dist(m.x, m.y, u.x, u.y) < FP * 4)) {
          order.ability = "mine";
          st.mineTick = o.tick;
        }
      } else if (gun.mode === "direct") {
        // Anti-air hulls service drones; the MBT (antiAir false) does not.
        let t = myTarget;
        if (gun.antiAir) {
          const drone = o.contacts
            .filter(c => c.kind === "drone" && dist(u.x, u.y, c.x, c.y) <= gun.maxRange)
            .sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))[0];
          if (drone && (!t || t.hpFrac > FP * 0.35)) t = drone;
        }
        if (t) {
          const d = dist(u.x, u.y, t.x, t.y);
          const travel = gun.shellSpeed ? d / gun.shellSpeed : 0;
          const aim = predict(t, travel);
          order.aimAt = aim;
          const aimed = Math.abs(angDiff(u.turret, angleTo(u.x, u.y, aim[0], aim[1])));
          const tolerance = Math.max(6, (gun.aimTolerance || 20) * 0.75);
          const movingFast = Math.abs(u.speed || 0) > (spec.maxSpeed || FP) * 0.45;
          const conserve = u.kind === "mbt" && u.ammo >= 0 && u.ammo <= 4
            && t.hpFrac > FP * 0.5 && t.kind !== "mbt" && t.kind !== "missile";
          if (u.reload === 0 && u.ammo !== 0 && d <= gun.maxRange * 0.99
              && aimed <= tolerance && !conserve
              && !(movingFast && d < gun.maxRange * 0.8 && t.hpFrac > FP * 0.3)
              && lineOfFireClear(u, t.x, t.y, o)
              && !friendlyInLane(u, t.x, t.y, alive)) {
            order.fire = true;
          }
        }
      }

      orders.push(order);
    }

    const out = { units: orders };
    if (say) out.say = say;
    return out;
  },
};
