// Yield check: the catch-up rule in world/trafficyield.js on its own, then the whole planned fleet on campus.json with a
// player's car left in a busy lane: a queue forms behind it, every vehicle rejoins its timetable, no two vehicles
// overlap and nobody passes a signal on red with the lag applied.
// node tools/yield-check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const { YIELD, fresh, step, inLane, tick } = await src('world/trafficyield.js');
const { planTraffic, poseAt } = await src('world/trafficplan.js');
const { light } = await src('world/signals.js');

const check = (name, fn) => { fn(); console.log('ok  ' + name); };
const run = (s, secs, stop) => { for (let t = 0; t < secs; t += YIELD.tick) step(s, YIELD.tick, stop); return s; };

check('a held vehicle stops, falls behind, then catches up about 15% faster', () => {
  const s = run(fresh(), 6, 2);
  assert.equal(s.rate, 0);
  assert.ok(s.lag > 5 && s.lag < 6, 'lag ' + s.lag);
  assert.ok(s.held > 5.9);
  run(s, 2, 0);
  assert.ok(s.rate > 1 && s.rate <= 1 + YIELD.catchUp + 1e-9 && s.held === 0);
  let t = 2;
  while (s.lag > 0 && t < 200) { step(s, YIELD.tick, 0); t += YIELD.tick; }
  assert.ok(t < (6 / YIELD.catchUp) * 1.3, 'caught up in ' + t.toFixed(1) + ' s');
  assert.equal(s.rate, 1);
});

check('the lag never passes the cap: past it the vehicle drives on at timetable pace', () => {
  const s = run(fresh(), 60, 2);
  assert.ok(s.lag <= YIELD.cap + 1e-9);
  assert.equal(s.rate, 1);
});

check('only a player counts towards the horn', () => {
  assert.equal(run(fresh(), 5, 1).held, 0);
});

check('inLane sees what is ahead in the lane and nothing beside or behind', () => {
  const p = { x: 0, z: 0, dx: 0, dz: 1 };
  assert.ok(inLane(p, 4.6, 1.84, 10, [{ x: 0.5, z: 8, r: 0.4 }]));
  assert.ok(!inLane(p, 4.6, 1.84, 10, [{ x: 3.5, z: 8, r: 0.4 }]));
  assert.ok(!inLane(p, 4.6, 1.84, 10, [{ x: 0, z: -6, r: 0.4 }]));
  assert.ok(!inLane(p, 4.6, 1.84, 10, [{ x: 0, z: 20, r: 0.4 }]));
});

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
const { fleet, period } = planTraffic(data);

// The busiest spot: the lane sample that the most vehicles pass, the same way, each within 15 s of the first, so they
// reach it while the 25 s block still holds the first.
const passes = new Map(), key = (x, z) => Math.round(x / 4) + ',' + Math.round(z / 4);
fleet.forEach((V, i) => {
  let start = 0;
  V.legs.forEach((L, k) => {
    for (let j = 20; j < L.M - 20; j += 4) {
      const e = { i, x: L.x[j], z: L.z[j], dx: L.x[j + 1] - L.x[j], dz: L.z[j + 1] - L.z[j], t: start + L.A[j] - V.offset };
      (passes.get(key(e.x, e.z)) || passes.set(key(e.x, e.z), []).get(key(e.x, e.z))).push(e);
    }
    start += L.dur + V.rest[k];
  });
});
let spot = null;
for (const list of passes.values()) {
  for (const a of list) {
    const al = Math.hypot(a.dx, a.dz) || 1;
    const follow = list.filter((b) => {
      const gap = (((b.t - a.t) % period) + period) % period;
      return b.i !== a.i && (a.dx * b.dx + a.dz * b.dz) / al / (Math.hypot(b.dx, b.dz) || 1) > 0.9 && Math.abs(((b.x - a.x) * a.dz - (b.z - a.z) * a.dx) / al) < 1 && gap > 3 && gap < 15;
    });
    if (!spot || follow.length > spot.n) spot = { ...a, n: follow.length };
  }
}
assert.ok(spot && spot.n >= 1, 'no lane where two vehicles follow each other');

// A parked player's car in that lane from 10 s before the first vehicle reaches it, for `secs`, then 7 minutes on.
const len = Math.hypot(spot.dx, spot.dz), ux = spot.dx / len, uz = spot.dz / len, t0 = spot.t - 10;
const car = [-1.6, 0, 1.6].map((a) => ({ x: spot.x + ux * a, z: spot.z + uz * a, r: 0.95 }));
for (const secs of [25, 90]) {
  const states = fleet.map(fresh), held = new Set(), queued = new Set(), prev = fleet.map(() => null);
  let overlaps = 0, reds = 0, maxLag = 0, past = 0;
  const lags = states.map(() => 0);
  for (let n = 0, T = Math.round((secs + 420) / YIELD.tick); n < T; n++) {
    const t = t0 + n * YIELD.tick, poses = tick(fleet, states, t, t < t0 + secs ? car : []);
    states.forEach((s, i) => {
      maxLag = Math.max(maxLag, s.lag);
      if (s.lag > YIELD.cap + 1e-9 && s.lag > lags[i] + 1e-9 && !s.light) past++;
      lags[i] = s.lag;
      if (s.held > 0) held.add(i);
      else if (s.lag > 0 && s.rate < 1 && !held.has(i)) queued.add(i);
    });
    for (let i = 0; i < fleet.length; i++) {
      const p = poses[i], q = prev[i];
      prev[i] = p && { leg: p.leg, s: p.s };
      if (!p) continue;
      if (q && q.leg === p.leg) for (const g of p.leg.lights) if (q.s <= g.j * p.leg.ds + 0.01 && p.s > g.j * p.leg.ds + 0.01 && light(g.J, g.axis, t) === 2) reds++;
      for (let k = i + 1; k < fleet.length; k++) if (poses[k] && hit(p, fleet[i], poses[k], fleet[k])) overlaps++;
    }
  }
  const tag = ' (car left ' + secs + ' s)';
  check('a queue forms behind it: ' + held.size + ' held, ' + queued.size + ' queued, lag up to ' + maxLag.toFixed(1) + ' s, past the cap only at a light' + tag, () => {
    assert.ok(held.size >= 1 && queued.size + held.size >= 2);
    assert.equal(past, 0, past + ' ticks where the lag grew past the cap away from a light');
  });
  check('every vehicle rejoins its timetable, buses included' + tag, () => assert.ok(states.every((s) => s.lag === 0 && s.rate === 1), states.map((s) => s.lag.toFixed(1)).join(' ')));
  check('with the lag applied, no two vehicles overlap' + tag, () => assert.equal(overlaps, 0, overlaps + ' overlapping ticks'));
  check('with the lag applied, nobody passes a signal on red' + tag, () => assert.equal(reds, 0, reds + ' red passes'));
}

function hit(a, A, b, B) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz > ((A.len + B.len) / 2) ** 2) return false;
  for (const [ax, az] of [[a.dx, a.dz], [-a.dz, a.dx], [b.dx, b.dz], [-b.dz, b.dx]]) {
    const ra = (A.len / 2) * Math.abs(a.dx * ax + a.dz * az) + (A.wide / 2) * Math.abs(-a.dz * ax + a.dx * az);
    const rb = (B.len / 2) * Math.abs(b.dx * ax + b.dz * az) + (B.wide / 2) * Math.abs(-b.dz * ax + b.dx * az);
    if (Math.abs(dx * ax + dz * az) >= ra + rb) return false;
  }
  return true;
}
