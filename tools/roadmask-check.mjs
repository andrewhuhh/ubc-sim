// Checks src/world/roadmask.js (the region's "on or near a car road" bitmap, tools/roadmask.mjs) is what the current
// data/campus.json bakes to, and that its lookup agrees with the roads: every point along a car road's centreline and
// 8 m off its edge (the client's rule) is in, and a point more than NEAR m plus a cell's diagonal from every road is out.
// Run: node tools/roadmask-check.mjs
import fs from 'node:fs';
import { bake, readData, OUT, CELL, NEAR } from './roadmask.mjs';
import { ROADMASK, nearRoad } from '../src/world/roadmask.js';

const data = readData();
const fails = [];
if (fs.readFileSync(OUT, 'utf8') !== bake(data)) fails.push(OUT + ' is stale: run node tools/roadmask.mjs');

const roads = data.roads.filter((r) => r.t === 'road');
let tried = 0;
for (const r of roads) {
  const p = r.p;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], len = Math.hypot(dx, dz);
    if (!len) continue;
    const nx = -dz / len, nz = dx / len, off = r.w / 2 + 8;
    for (let d = 0; d <= len; d += 5) {
      const x = p[i] + (dx * d) / len, z = p[i + 1] + (dz * d) / len;
      tried += 3;
      if (!nearRoad(x, z) || !nearRoad(x + nx * off, z + nz * off) || !nearRoad(x - nx * off, z - nz * off)) fails.push('a spot by ' + (r.n || 'a road') + ' at ' + x.toFixed(1) + ', ' + z.toFixed(1) + ' is not in the mask');
      if (fails.length > 5) break;
    }
  }
}
const dist = (x, z) => {
  let best = Infinity;
  for (const r of roads) {
    const p = r.p;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l2 = dx * dx + dz * dz;
      const t = l2 ? Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2)) : 0;
      best = Math.min(best, Math.hypot(x - p[i] - dx * t, z - p[i + 1] - dz * t) - r.w / 2);
    }
  }
  return best;
};
let inside = 0, far = 0;
for (let k = 0; k < 4000; k++) {
  const x = data.bounds[0] + ((k * 0.6180339887) % 1) * (data.bounds[2] - data.bounds[0]), z = data.bounds[1] + ((k * 0.7548776662) % 1) * (data.bounds[3] - data.bounds[1]);
  const d = dist(x, z), on = nearRoad(x, z);
  if (on) inside++;
  if (d > NEAR + CELL * Math.SQRT2) {
    far++;
    if (on) fails.push('the mask holds ' + x.toFixed(1) + ', ' + z.toFixed(1) + ', ' + d.toFixed(1) + ' m from any road');
  } else if (d <= NEAR && !on) fails.push('the mask misses ' + x.toFixed(1) + ', ' + z.toFixed(1) + ', ' + d.toFixed(1) + ' m from a road');
  if (fails.length > 5) break;
}
if (nearRoad(ROADMASK.x0 - 1, 0) || nearRoad(NaN, 0) || nearRoad(0, ROADMASK.z0 + ROADMASK.h * ROADMASK.cell + 1)) fails.push('a spot off the grid is in the mask');

if (fails.length) {
  for (const f of fails) console.error('roadmask-check: ' + f);
  process.exit(1);
}
console.log('roadmask-check: ' + OUT + ' is current (' + ROADMASK.w + ' x ' + ROADMASK.h + ' cells), ' + tried + ' road spots in, ' + far + ' far spots out, ' + ((inside / 4000) * 100).toFixed(0) + '% of the map callable: OK');
