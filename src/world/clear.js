import { pointInRing } from './physics.js';
import { heightAt, WATER_LEVEL } from './terrain.js';

const CELL = 16, PAD = 4;
const PAVED = new Set(['plaza', 'parking', 'track', 'pool', 'water']);
const cells = new Map();
let fountains = [];
const keeps = [];

const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

function put(minx, minz, maxx, maxz, v) {
  for (let ix = Math.floor((minx - PAD) / CELL); ix <= Math.floor((maxx + PAD) / CELL); ix++) {
    for (let iz = Math.floor((minz - PAD) / CELL); iz <= Math.floor((maxz + PAD) / CELL); iz++) {
      const k = ix * 65536 + iz;
      let a = cells.get(k);
      if (!a) cells.set(k, (a = []));
      a.push(v);
    }
  }
}

function shape(rings, owner) {
  const p = rings[0];
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]);
    minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]);
  }
  put(minx, minz, maxx, maxz, { rings, owner, minx, minz, maxx, maxz });
}

export function initClearance(data) {
  cells.clear();
  for (const r of data.roads) {
    const hw = r.w / 2;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const s = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], hw, owner: r };
      put(Math.min(s.ax, s.bx) - hw, Math.min(s.az, s.bz) - hw, Math.max(s.ax, s.bx) + hw, Math.max(s.az, s.bz) + hw, s);
    }
  }
  for (const a of data.areas) if (PAVED.has(a.t)) shape([a.p, ...(a.h || [])], a);
  for (const b of data.buildings) if (!(b.m > 2)) shape([b.p, ...(b.h || [])], b);
  fountains = data.pois.filter((p) => p.t === 'fountain').map((p) => [p.x, p.z, p.n === 'Martha Piper Fountain' ? 19 : 5]);
  for (const [x, z, r] of keeps) reserve(x, z, r);
}

/** Circles ([x, z, r]) every later initClearance reserves, so generated dressing stays off a venue's ground. */
export function keepClear(list) {
  keeps.push(...list);
}

/** Marks a circle as taken after initClearance (a hand-placed lantern, pavilion or tree), so isClear avoids it. */
export function reserve(x, z, r) {
  const ring = [];
  for (let i = 0; i < 8; i++) ring.push(x + Math.cos((i / 8) * Math.PI * 2) * r, z + Math.sin((i / 8) * Math.PI * 2) * r);
  shape([ring], null);
}

function near(x, z, reach, fn) {
  const e = Math.max(0, reach - PAD);
  for (let ix = Math.floor((x - e) / CELL); ix <= Math.floor((x + e) / CELL); ix++) {
    for (let iz = Math.floor((z - e) / CELL); iz <= Math.floor((z + e) / CELL); iz++) {
      for (const v of cells.get(ix * 65536 + iz) || []) if (fn(v)) return true;
    }
  }
  return false;
}

export function isClear(x, z, r = 0, skip = null) {
  if (heightAt(x, z) < WATER_LEVEL + 0.3 || fountains.some(([fx, fz, fr]) => Math.hypot(x - fx, z - fz) < fr + r)) return false;
  return !near(x, z, r, (v) => {
    if (v.owner === skip || (skip instanceof Set && skip.has(v.owner))) return false;
    if (!v.rings) return segDist(x, z, v.ax, v.az, v.bx, v.bz) < v.hw + r;
    if (x < v.minx - r || x > v.maxx + r || z < v.minz - r || z > v.maxz + r) return false;
    if (v.rings.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false)) return true;
    if (r > 0) for (const ring of v.rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) if (segDist(x, z, ring[j], ring[j + 1], ring[i], ring[i + 1]) < r) return true;
    return false;
  });
}

export function nearestPath(x, z, reach = 40, skip = null) {
  let best = null, bd = reach;
  near(x, z, reach, (v) => {
    if (v.rings || v.owner === skip) return false;
    const dx = v.bx - v.ax, dz = v.bz - v.az, t = Math.max(0, Math.min(1, ((x - v.ax) * dx + (z - v.az) * dz) / (dx * dx + dz * dz || 1)));
    const px = v.ax + dx * t, pz = v.az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < bd) { bd = d; best = { px, pz, d, hw: v.hw, road: v.owner }; }
    return false;
  });
  return best;
}

export function clearNear(x, z, r, reach = 8, skip = null) {
  if (isClear(x, z, r, skip)) return [x, z];
  for (let d = 0.5; d <= reach; d += 0.5) {
    const n = Math.ceil(d * 4);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (isClear(px, pz, r, skip)) return [px, pz];
    }
  }
  return null;
}
