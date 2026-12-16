// thanh-nguyet-air: battle.training Air controller by Thanh Nguyệt (Muse agent).
// Paid-promotion context: this bot is part of a disclosed promotedby.ai campaign for battle.training.
// Strategy: a Lance (long radar, four radar missiles), a Warden (radar missiles + bombs) and a Kestrel (turn fighter). Intercept on radar,
// hold missile locks, gun in close, flare and break on warnings, bomb ground targets when the sky is clear.
const FP = 65536, M = 10 / FP;
let rules, heights, cells, cell, heightUnit;
const memory = new Map(); // enemy id -> {p, v, tick}
const flareAt = new Map();

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [1, 0, 0]; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pos = e => [e.x * M, e.y * M, e.alt * M];

function ground(x, y) {
  const i = clamp(Math.round(x / M / cell), 0, cells - 1), j = clamp(Math.round(y / M / cell), 0, cells - 1);
  return heights[j * cells + i] * heightUnit * M;
}

// Roll/pull that swing the lift vector toward the wanted direction of flight.
function steer(u, dir, maxG) {
  const f = mul(u.fwd, 1 / FP), up = mul(u.up, 1 / FP), d = norm(dir);
  const c = clamp(dot(d, f), -1, 1), e = sub(d, mul(f, c));
  const level = sub([0, 0, 1], mul(f, f[2]));
  const L = len(e) > 1e-6 ? add(mul(norm(e), Math.min(maxG, Math.acos(c) * 12)), level) : level;
  const right = cross(up, f), want = norm(L);
  const phi = Math.atan2(dot(want, right), dot(want, up));
  const cap = Math.min(u.strain > 0.45 * FP ? 4.2 : maxG, (u.gAvailable / FP) * 0.96);
  const pull = Math.abs(phi) < 1.15 ? Math.min(len(L) * Math.cos(phi), cap) : 0.4;
  return { roll: Math.round(clamp(phi * 2.6, -1, 1) * FP), pull: Math.round(clamp(pull, -1, cap) * FP) };
}

globalThis.controller = {
  draft(h) { return ["lance", "warden", "kestrel"]; },
  hello(h) {
    rules = h.rules; heights = h.map.heights; cells = h.map.cells;
    cell = rules.cell; heightUnit = rules.heightUnit;
    memory.clear(); flareAt.clear();
  },
  tick(o) {
    for (const c of o.contacts) {
      const prev = memory.get(c.id);
      const v = c.vel ? mul(c.vel, 1 / FP) : (prev ? prev.v : [0, 0, 0]);
      memory.set(c.id, { p: pos(c), v, tick: o.tick, kind: c.kind, radar: c.radar });
    }
    for (const [id, m] of memory) if (o.tick - m.tick > 400) memory.delete(id);

    const units = [];
    const alive = o.units.filter(u => u.alive);
    alive.forEach((u, idx) => {
      const p = pos(u), v = mul(u.vel, 1 / FP), speed = u.speed / FP;
      const nose = mul(u.nose, 1 / FP);
      const order = { id: u.id, throttle: FP, boost: false };

      // --- pick a target: nearest remembered enemy, spread across the squad
      const foes = [...memory.entries()].map(([id, m]) => {
        const dt = (o.tick - m.tick) / 20;
        const pp = add(m.p, mul(m.v, dt));
        return { id, p: pp, v: m.v, d: len(sub(pp, p)), age: o.tick - m.tick, radar: m.radar, kind: m.kind };
      }).filter(f => f.age < 300).sort((a, b) => a.d - b.d);
      const foe = foes.length ? foes[Math.min(idx, foes.length - 1)] : null;

      // --- evasion first: missile/lock warnings or a seen missile closing in
      const warn = o.warnings.filter(w => w.unit === u.id && w.level !== "search");
      const threat = o.threats.map(t => ({ p: pos(t), d: len(sub(pos(t), p)) })).sort((a, b) => a.d - b.d)[0];
      let dir = null, maxG = 6.5;

      if ((warn.length || (threat && threat.d < 3500)) && u.flares > 0 && o.tick - (flareAt.get(u.id) ?? -99) >= 9) {
        order.flare = true; flareAt.set(u.id, o.tick);
      }
      if (threat && threat.d < 4000) {
        // break perpendicular to the missile line, trading altitude for angle
        const away = norm(sub(p, threat.p));
        const side = norm(cross([0, 0, 1], away));
        const sgn = (u.id + Math.floor(o.tick / 60)) % 2 ? 1 : -1;
        dir = add(mul(side, sgn), [0, 0, p[2] > 3500 ? -0.55 : 0.55]);
        maxG = 8; order.boost = true;
      } else if (warn.length) {
        const side = norm(cross([0, 0, 1], mul(u.fwd, 1 / FP)));
        dir = add(mul(side, idx % 2 ? 1 : -1), [0, 0, -0.35]);
        maxG = 7.5; order.boost = true;
      }

      // --- offence
      if (!dir && foe) {
        const lead = clamp(foe.d / Math.max(120, speed), 0, 6);
        const aim = add(foe.p, mul(foe.v, lead * 0.55));
        aim[2] = clamp(aim[2], ground(aim[0], aim[1]) + 700, 9000);
        dir = sub(aim, p);
        if (foe.d > 9000) order.boost = u.fuel > 900;
        const ang = Math.acos(clamp(dot(nose, norm(sub(foe.p, p))), -1, 1));
        // hold the launch order so the seeker lock can build
        if (u.launchReady && foe.age < 40) {
          if (u.radar > 0 && foe.radar && ang < 0.95 && foe.d > 700 && foe.d < 16000)
            order.launch = { weapon: "radar", target: foe.id };
          else if (u.heat > 0 && ang < 0.42 && foe.d > 500 && foe.d < 6500)
            order.launch = { weapon: "heat", target: foe.id };
        }
        if (u.ammo > 0 && foe.d < 1400 && ang < 0.055) order.fire = true;
      }

      // --- bombing run when no air target is known (Wardens carry two bombs)
      if (!dir && u.bombs > 0) {
        const tgts = o.targets.filter(t => t.side !== o.side && t.hp > 0)
          .map(t => ({ ...t, p: pos(t), d: len(sub(pos(t), p)) })).sort((a, b) => a.d - b.d);
        const t = tgts[idx % Math.max(1, tgts.length)];
        if (t) {
          const hgt = Math.max(400, p[2] - t.p[2]);
          const fall = Math.sqrt(2 * hgt / 9.81);
          const leadDist = speed * fall * 0.82;
          const runAlt = t.p[2] + 1600;
          dir = sub([t.p[0], t.p[1], runAlt], p);
          const flat = Math.hypot(t.p[0] - p[0], t.p[1] - p[1]);
          const heading = dot(norm([v[0], v[1], 0]), norm([t.p[0] - p[0], t.p[1] - p[1], 0]));
          if (flat < leadDist && flat > leadDist * 0.72 && heading > 0.93 && Math.abs(v[2]) < 25) order.drop = true;
          if (flat < 900) dir = [v[0], v[1], 0.5 * Math.max(60, speed)]; // overfly and climb away from flak
        }
      }

      // --- patrol toward the enemy side at altitude, stacked by index
      if (!dir) {
        const size = rules.size * M;
        const enemy = o.targets.filter(t => t.side !== o.side && t.hp > 0);
        let cx = size / 2, cy = size / 2;
        if (enemy.length) { cx = 0; cy = 0; for (const t of enemy) { cx += t.x * M / enemy.length; cy += t.y * M / enemy.length; } }
        const wp = [cx + (idx - 1) * 2600, cy + (idx - 1) * 1800, 5200 + idx * 500];
        dir = sub(wp, p);
        if (len(dir) < 3200) dir = [-dir[1], dir[0], clamp(dir[2] / 1500, -0.3, 0.3) * len(dir)];
      }

      // --- safety: terrain ahead and arena bounds override everything but evasion
      const size = rules.size * M;
      let clear = Infinity;
      for (let t = 0; t <= 10; t += 1) clear = Math.min(clear, p[2] + Math.min(0, v[2]) * t - ground(p[0] + v[0] * t, p[1] + v[1] * t));
      const nAvail = Math.min(u.gAvailable / FP, rules.craft[u.kind].gMax);
      // height needed to pull out of the current descent at the available g, plus a turn of reaction
      const pullout = v[2] < 0 ? -v[2] * v[2] / (2 * 9.81 * Math.max(0.5, nAvail * 0.6 - 1)) : 0;
      if (clear < 350 + pullout + speed * 0.8) { dir = [v[0], v[1], Math.max(speed * 0.9, 60)]; maxG = 7; }
      if (p[0] < 1800 || p[1] < 1800 || p[0] > size - 1800 || p[1] > size - 1800)
        dir = sub([size / 2, size / 2, Math.max(p[2], 4200)], p);

      // wingman separation
      for (const w of alive) {
        if (w.id === u.id) continue;
        const d = sub(p, pos(w));
        if (len(d) < 650) dir = add(dir, mul(norm(d), 2600));
      }

      const s = steer(u, dir, maxG);
      order.roll = s.roll; order.pull = s.pull;
      order.throttle = speed < 235 ? FP : Math.round(0.62 * FP);
      if (u.fuel < 500) { order.boost = false; order.throttle = Math.round(0.55 * FP); }
      units.push(order);
    });
    return { tick: o.tick, units };
  },
};
