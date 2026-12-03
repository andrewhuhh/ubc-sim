// Traffic check: plans the scheduled traffic on campus.json the way every client does (world/trafficplan.js) and checks
// that no two vehicles ever overlap, that no vehicle passes a signal's stop line on red, and that the roads are busier
// at rush hour than at night (world/trafficdensity.js).
// node tools/traffic-check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const { planTraffic, running } = await src('world/trafficplan.js');
const { controllers, light, axisOf } = await src('world/signals.js');
const { busyAt } = await src('world/trafficdensity.js');
const { CARS, SIZE } = await src('world/trafficdata.js');
const { DAY_MS } = await src('core/gametime.js');

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
for (const c of CARS) assert.ok(SIZE[c.kind], 'SIZE has no ' + c.kind);
const t0 = performance.now();
const { fleet, period } = planTraffic(data);
console.log('planned ' + fleet.length + ' vehicles in ' + Math.round(performance.now() - t0) + ' ms, period ' + period + ' s');

const clashes = fleet.reduce((s, V) => s + V.clash, 0);
assert.equal(clashes, 0, clashes + ' sampled overlaps between vehicles');
console.log('ok  no two vehicles overlap');

const J = controllers(data.ctl);
let red = 0, amber = 0, passes = 0;
for (const V of fleet) {
  let start = 0;
  V.legs.forEach((L, k) => {
    for (const C of J) {
      const r2 = C.r * C.r, d2 = (j) => (L.x[j] - C.x) ** 2 + (L.z[j] - C.z) ** 2;
      for (let j = 1; j <= L.M; j++) {
        if (d2(j) >= r2 || d2(j - 1) < r2) continue;
        let deep = false;
        for (let q = j; q <= Math.min(L.M, j + Math.round((2 * C.r) / L.ds)) && !deep; q++) deep = d2(q) < r2 * 0.6;
        if (!deep) continue;
        const b = Math.max(0, j - 4), dx = L.x[j] - L.x[b], dz = L.z[j] - L.z[b], dl = Math.hypot(dx, dz) || 1;
        let at = Math.max(0, j - Math.round((V.len / 2 + 0.5) / L.ds));
        for (let q = j; q > at; q--) if (L.D[q] - L.A[q] > 0.01) { at = q; break; }
        const state = light(C, axisOf(C, dx / dl, dz / dl), start + L.D[at] - V.offset + 0.05);
        passes++;
        if (state === 2) red++;
        if (state === 1) amber++;
      }
    }
    start += L.dur + V.rest[k];
  });
}
assert.equal(red, 0, red + ' of ' + passes + ' signal passes on red');
console.log('ok  ' + passes + ' signal passes a cycle, none on red (' + amber + ' on amber)');

const cars = fleet.filter((V) => !V.bus), day = Date.UTC(2026, 0, 5) + 3 * DAY_MS, hours = [];
for (let h = 0; h < 24; h++) {
  let n = 0, k = 0;
  for (let m = 0; m < 50; m += 5, k++) {
    const ms = day + ((h + m / 50) * DAY_MS) / 24;
    n += cars.filter((V) => running(V, ms, busyAt)).length;
  }
  hours.push(n / k);
}
const at = (a, b) => hours.slice(a, b).reduce((s, v) => s + v, 0) / (b - a);
console.log('cars driving by game hour: ' + hours.map((v) => v.toFixed(0)).join(' '));
assert.ok(at(7, 10) > at(1, 5) * 2 && at(16, 19) > at(1, 5) * 2, 'rush hours are not busier than the night');
console.log('ok  rush hours (' + at(7, 10).toFixed(1) + ', ' + at(16, 19).toFixed(1) + ' cars) busier than the night (' + at(1, 5).toFixed(1) + ')');
