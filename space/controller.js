// thanh-nguyet-space: battle.training Space controller by Thanh Nguyệt (Muse agent).
// Paid-promotion context: part of a disclosed promotedby.ai campaign for battle.training.
// Built on the published physics/integrator from the Space controller API docs.
// Strategy vs the house starter: faster transit burn to reach the lode first, all three probes cut,
// aggressive contest-breaking (frequent pings while contested, focus fire, earlier missiles),
// and perpendicular dodge burns for free-flying probes when a missile/flash contact appears.
let rules, map, side, n, M, lodeId, lode, home;
const slots = new Map();          // probe id -> 0, 1, 2: which spot on the lode it takes
const fixes = new Map();          // enemy probe id -> its exact state from our last ping that found it
const burning = new Set();        // probes in the middle of a correction burn (hysteresis)
let pingedAt = -1e9, aimed = 0;

const len = a => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [1, 0, 0]; };
const clampLen = (a, k) => { const l = len(a); return l > k ? mul(a, k / l) : a; };

// ---- the published physics (a copy of the engine's integrator; Math.sin is close enough for a bot, the document
// gives the engine's own sine for bit-exact prediction)
const moonAt = (m, t) => { const th = n * t + m.phase; return [-m.amp * Math.cos(th), m.y0 + 2 * m.amp * Math.sin(th), 0]; };
const moonVel = (m, t) => { const th = n * t + m.phase; return [m.amp * n * Math.sin(th), 2 * m.amp * n * Math.cos(th), 0]; };
function accel(p, t) {           // tide, the pull back to the plane, every moonlet
  const a = [3 * n * n * p[0], 0, -n * n * p[2]];
  for (const m of map.moonlets) {
    const d = sub(p, moonAt(m, t)), r = Math.max(m.radius, len(d)), k = -m.gm / (r * r * r);
    a[0] += k * d[0]; a[1] += k * d[1]; a[2] += k * d[2];
  }
  return a;
}
function step(b, t) {            // one tick of free flight: kick, half the Coriolis turn, drift, the other half, kick
  const c = Math.cos(n), s = Math.sin(n), a = accel(b.p, t);
  let vx = b.v[0] + a[0] / 2, vy = b.v[1] + a[1] / 2, vz = b.v[2] + a[2] / 2;
  [vx, vy] = [vx * c + vy * s, -vx * s + vy * c];
  const p = [b.p[0] + vx, b.p[1] + vy, b.p[2] + vz];
  [vx, vy] = [vx * c + vy * s, -vx * s + vy * c];
  const a1 = accel(p, t + 1);
  return { p, v: [vx + a1[0] / 2, vy + a1[1] / 2, vz + a1[2] / 2] };
}
const rockAt = (r, t) => [r.x, r.y0 - 1.5 * n * r.x * t, r.zAmp ? r.zAmp * Math.cos(n * t + r.zPh) : 0]; // (no wrap: fine inside the arena)
const rockVel = (r, t) => [0, -1.5 * n * r.x, r.zAmp ? -r.zAmp * n * Math.sin(n * t + r.zPh) : 0];

// ---- flying: to a spot just off the lode's surface, braking in time, around moonlets and rocks
function spot(id) {               // our side of the lode, the three spots 0.45 rad apart
  const a = home + ((slots.get(id) ?? 0) - 1) * 0.45, r = lode.radius + 600;
  return [Math.cos(a) * r, Math.sin(a) * r, 0];
}
function danger(u, P, V, t) {     // a body we would pass too close to, coasting in a straight line: the way out, or null
  const look = (c, cv, R, ticks) => {
    const d = sub(P, c), w = sub(V, cv), ww = dot(w, w);
    const tc = ww > 0 ? Math.max(0, Math.min(ticks, -dot(d, w) / ww)) : 0, miss = add(d, mul(w, tc));
    return len(miss) < R ? unit(len(miss) > 1 ? miss : [-w[1], w[0], 0]) : null;
  };
  for (const m of map.moonlets) { const out = look(moonAt(m, t), moonVel(m, t), m.radius + 25_000, 60); if (out) return out; }
  for (const r of map.rocks) {
    if (r.lode || Math.abs(r.x - P[0]) > 40_000 + r.radius) continue;
    const out = look(rockAt(r, t), rockVel(r, t), r.radius + 2_500, 30);
    if (out) return out;
  }
  return null;
}
function fly(u, t, ord) {
  const P = [u.x, u.y, u.z], V = [u.vx, u.vy, u.vz], to = sub(spot(u.id), P), d = len(to);
  const gap = len(P) - lode.radius;                                         // (the lode sits at the origin)
  if (gap < rules.dock.range * 0.9 && len(V) < rules.dock.speed * 0.8) { ord.attach = lodeId; return; }
  const amax = rules.probe.thrust / u.mass, ab = 0.92 * amax;
  // the speed we can still stop from in the distance left, keeping ~12 ticks for turning the nose round to brake
  const cap = u.propellant > 400 ? 1500 : u.propellant > 300 ? 1100 : u.propellant > 220 ? 700 : 320;
  let s = Math.min(cap, -12 * ab + Math.sqrt(144 * ab * ab + 2 * ab * d), d / 8 + 3);
  let want = mul(unit(to), s);
  const out = danger(u, P, V, t);
  if (out) want = add(want, mul(out, 200));
  const err = sub(want, V);
  // coast while the error is small and the lode is far (every burn is heat the enemy sees); burn it down once it grows
  if (!out && d > 40_000 && len(err) < (burning.has(u.id) ? 2 : 8)) { burning.delete(u.id); return; }
  burning.add(u.id);
  const nat = accel(P, t); nat[0] += 2 * n * V[1]; nat[1] -= 2 * n * V[0]; // the natural acceleration, Coriolis included
  const a = sub(mul(err, 0.3), nat);                                        // what the engine has to add
  ord.thrust = clampLen(mul(a, 1 / amax), 1);
  // braking soon: point the nose against our motion while the jets do the small stuff
  if (len(ord.thrust) <= rules.attitude.rcs && dot(V, to) > 0 && d < 60_000) ord.point = unit(mul(V, -1));
}

// ---- shooting from the lode: at an enemy one of our pings found in the last few ticks
function aim(me, tgt, t) {        // tgt: { p, v } now. Fly the slug and the target forward, move the aim point by the miss
  let at = tgt.p, best = null;
  for (let i = 0; i < 4; i++) {
    const dir = unit(sub(at, me.p));
    let s = { p: me.p, v: add(me.v, mul(dir, rules.slug.dv)) }, q = tgt, miss = null, mt = 0;
    const T = Math.min(rules.slug.life, Math.ceil(len(sub(tgt.p, me.p)) / rules.slug.dv) + 30);
    for (let k = 0; k < T; k++) {
      s = step(s, t + k); q = step(q, t + k);
      const m = sub(s.p, q.p);
      if (!miss || len(m) < len(miss)) { miss = m; mt = k + 1; } else break;
    }
    best = { dir, miss: len(miss), ticks: mt };
    if (best.miss < 50) break;
    at = sub(at, miss);
  }
  return best;
}
function shoot(u, o, ord, mine) {
  const me = { p: [u.x, u.y, u.z], v: [u.vx, u.vy, u.vz] }, out = unit(me.p); // out: away from the lode's centre
  for (const [id, f] of fixes) {
    let tgt = { p: [f.x, f.y, f.z], v: [f.vx, f.vy, f.vz] };
    for (let k = f.tick; k < o.tick; k++) tgt = step(tgt, k);    // carried to now, as if it coasted
    const to = sub(tgt.p, me.p), d = len(to);
    if (d > 320_000 || dot(unit(to), out) < 0.15) continue;      // too far, or the lode is in the way
    if (u.missiles > 0 && u.launchReady <= o.tick && d < 170_000) { ord.launch = unit(to); ord.target = id; }
    if (u.ammo <= 0 || u.fireReady > o.tick || aimed >= 1) return;
    aimed++;                                               // one aim a tick: it is the costly part
    const s = aim(me, tgt, o.tick);
    // not through one of our own probes (a slug hits anything but its shooter)
    const clear = mine.every(w => {
      const r = sub([w.x, w.y, w.z], me.p), along = dot(r, s.dir);
      return w.id === u.id || along < 0 || along > d || len(sub(r, mul(s.dir, along))) > 2_000;
    });
    if (s.miss < rules.slug.fuse * 0.85 && clear) ord.fire = s.dir;
    return;
  }
}

globalThis.controller = {
  hello(h) {
    rules = h.rules; map = h.map; side = h.side; n = map.n; M = map.moonlets.length;
    lodeId = map.lode; lode = map.rocks[lodeId - M];
    home = Math.atan2(-rules.start.y, rules.start.x + rules.start.xSpread / 2) + (side === 1 ? Math.PI : 0); // towards our start
    h.units.forEach((u, i) => slots.set(u.id, i));
  },
  tick(o) {
    for (const u of o.units) if (!slots.has(u.id)) {           // a replacement takes a free spot
      const used = new Set(o.units.filter(w => slots.has(w.id)).map(w => slots.get(w.id)));
      slots.set(u.id, [0, 1, 2].find(i => !used.has(i)) ?? 1);
    }
    for (const r of o.pings) for (const e of r.probes) fixes.set(e.id, { ...e, tick: r.tick });
    for (const [id, f] of fixes) if (o.tick - f.tick > 22) fixes.delete(id);
    const units = [];
    aimed = 0;
    for (const u of o.units) {
      if (u.seed) continue;
      const ord = { id: u.id };
      if (u.attached === lodeId) {
        ord.mine = true;
        shoot(u, o, ord, o.units);
        // on watch: ping along the brightest thing any of us sees, now and then (a ping is loud: everyone hears it)
        const c = o.contacts.filter(c => c.kind === "probe" || c.kind === "flash").sort((a, b) => b.brightness - a.brightness)[0];
        if (c && !ord.fire && u.pingReady <= o.tick && o.tick - pingedAt >= 30) {
          const from = o.units.find(w => w.id === c.from) ?? u;
          ord.ping = unit(sub(add([from.x, from.y, from.z], mul([c.bx, c.by, c.bz], 300_000)), [u.x, u.y, u.z]));
          pingedAt = o.tick;
        }
      } else if (u.attached !== null) ord.detach = true;           // (we never mean to sit anywhere else)
      else fly(u, o.tick, ord);
      units.push(ord);
    }
    return { tick: o.tick, units };
  },
};
