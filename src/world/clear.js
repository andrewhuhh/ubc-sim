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

/** The owner a landmark (src/landmarks) gives the circles it reserves; UBC's surveyed trees keep off these alone (inLandmark). */
export const LANDMARK = Object.freeze({ landmark: true });

/** Marks a circle as taken after initClearance (a hand-placed lantern, pavilion or tree), so isClear avoids it; a landmark passes LANDMARK. */
export function reserve(x, z, r, owner = null) {
  const ring = [];
  for (let i = 0; i < 8; i++) ring.push(x + Math.cos((i / 8) * Math.PI * 2) * r, z + Math.sin((i / 8) * Math.PI * 2) * r);
  shape([ring], owner);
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

function inShape(v, x, z, r) {
  if (x < v.minx - r || x > v.maxx + r || z < v.minz - r || z > v.maxz + r) return false;
  if (v.rings.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false)) return true;
  if (r > 0) for (const ring of v.rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) if (segDist(x, z, ring[j], ring[j + 1], ring[i], ring[i + 1]) < r) return true;
  return false;
}

export function isClear(x, z, r = 0, skip = null) {
  if (heightAt(x, z) < WATER_LEVEL + 0.3 || fountains.some(([fx, fz, fr]) => Math.hypot(x - fx, z - fz) < fr + r)) return false;
  return !near(x, z, r, (v) => {
    if (v.owner === skip || (skip instanceof Set && skip.has(v.owner))) return false;
    if (!v.rings) return segDist(x, z, v.ax, v.az, v.bx, v.bz) < v.hw + r;
    return inShape(v, x, z, r);
  });
}

/** Whether (x, z), with r m of margin, falls in a circle a landmark reserved (reserve(..., LANDMARK)). */
export const inLandmark = (x, z, r = 0) => near(x, z, r, (v) => v.owner === LANDMARK && inShape(v, x, z, r));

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

/**
 * The clearance every car carriageway keeps (data.roads t 'road', the centreline +- w / 2), which roadside placement
 * holds to and tools/clearance-check.mjs checks: nothing more than `tol` m past the edge (the kerb and gutter), and
 * nothing over a lane below the tallest vehicle that uses it plus headroom (clearHeight): `street` m on arterials (a
 * bus: `arterialW` m wide or more, or with a bus lane), `local` m on other streets (a box truck), `service` m on service
 * roads narrower than `serviceW` m (lanes, driveways, aisles); these classes go by a narrowed one-way's class width, `cw`. A parked car may stand in a street's carriageway only
 * flush to the kerb, where the travel lanes (`lane` m each, a bike lane `bike` m) leave a strip of at least `strip` m.
 */
export const ROAD_CLEAR = { tol: 0.3, street: 3.6, local: 3.0, service: 2.4, arterialW: 9, serviceW: 5, lane: 3, bike: 1.5, strip: 2.2 };

/** Streets: the car roads that are not service roads. */
export const isStreet = (road) => (road.cw || road.w) >= ROAD_CLEAR.serviceW;

/** The height (m) a road keeps clear over its lanes. */
export const clearHeight = (road) => (!isStreet(road) ? ROAD_CLEAR.service : (road.cw || road.w) >= ROAD_CLEAR.arterialW || road.bl ? ROAD_CLEAR.street : ROAD_CLEAR.local);

/** The car roads' segments near (x, z) within `reach`, each { ax, az, bx, bz, hw, owner } once. */
function roadsNear(x, z, reach, fn) {
  const seen = new Set();
  near(x, z, reach, (v) => {
    if (v.rings || v.owner?.t !== 'road' || seen.has(v)) return false;
    seen.add(v);
    return fn(v);
  });
}

/**
 * How deep (m) a circle of radius r at (x, z) goes into the deepest carriageway (negative when clear of all), with that
 * segment; `only(road)` limits it to some roads.
 */
export function roadDepth(x, z, r = 0, only = null) {
  let d = -Infinity, seg = null;
  roadsNear(x, z, r + 1, (v) => {
    if (only && !only(v.owner)) return false;
    const e = v.hw - segDist(x, z, v.ax, v.az, v.bx, v.bz) + r;
    if (e > d) { d = e; seg = v; }
    return false;
  });
  return { d, seg };
}

/**
 * (x, z) moved the least it takes (at most `reach` m) for a circle of radius r to stand clear of every carriageway, as
 * [x, z], or null when no spot that close is clear. Already clear, it comes back unmoved.
 */
export function offRoad(x, z, r = 0, reach = 6) {
  const ok = (px, pz) => roadDepth(px, pz, r).d <= 0;
  let px = x, pz = z;
  for (let k = 0; k < 4; k++) {
    const { d, seg } = roadDepth(px, pz, r);
    if (d <= 0) return Math.hypot(px - x, pz - z) <= reach ? [px, pz] : null;
    const dx = seg.bx - seg.ax, dz = seg.bz - seg.az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - seg.ax) * dx + (pz - seg.az) * dz) / l2)), cx = seg.ax + dx * t, cz = seg.az + dz * t;
    let nx = px - cx, nz = pz - cz, n = Math.hypot(nx, nz);
    if (n < 1e-3) { nx = -dz; nz = dx; n = Math.sqrt(l2); }
    px += (nx / n) * (d + 0.05);
    pz += (nz / n) * (d + 0.05);
  }
  for (let s = 0.5; s <= reach; s += 0.5) {
    const n = Math.ceil(s * 4);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, qx = x + Math.cos(a) * s, qz = z + Math.sin(a) * s;
      if (ok(qx, qz)) return [qx, qz];
    }
  }
  return null;
}

/** The width (m) a road's travel lanes take: its lanes (bus lanes among them) and any painted bike lanes. */
export function travelWidth(road) {
  const lanes = Math.max(road.l ?? (road.o ? 1 : 2), road.bl?.[0] ?? 0);
  return lanes * ROAD_CLEAR.lane + (road.c || []).filter((k) => k === 1).length * ROAD_CLEAR.bike;
}

/**
 * Where a parked vehicle W by L m, centred at (x, z) and heading `a` (its nose along (sin a, cos a)), may stand: unmoved
 * when it is clear of every street's carriageway (or on a service road: a driveway, a lane); set flush to the kerb when
 * it stands along a street whose parking strip has room; else null. Returns [x, z].
 */
export function kerbPark(x, z, a, W, L) {
  const c = Math.cos(a), s = Math.sin(a), corners = [];
  for (const ox of [-1, -0.5, 0, 0.5, 1]) for (const oz of [-1, -0.5, 0, 0.5, 1]) corners.push([x + (ox * W) / 2 * c + (oz * L) / 2 * s, z - (ox * W) / 2 * s + (oz * L) / 2 * c]);
  let d = -Infinity, seg = null;
  for (const [px, pz] of corners) {
    const q = roadDepth(px, pz);
    if (q.d > d) { d = q.d; seg = q.seg; }
  }
  if (d <= ROAD_CLEAR.tol || !isStreet(seg.owner)) return [x, z];
  const road = seg.owner, dx = seg.bx - seg.ax, dz = seg.bz - seg.az, l = Math.hypot(dx, dz) || 1;
  if (Math.abs((s * dx + c * dz) / l) < 0.97 || (road.w - travelWidth(road)) / 2 < Math.max(ROAD_CLEAR.strip, W + 0.2)) return null;
  const t = Math.max(0, Math.min(1, ((x - seg.ax) * dx + (z - seg.az) * dz) / (l * l))), cx = seg.ax + dx * t, cz = seg.az + dz * t;
  const side = Math.sign(-dz * (x - cx) + dx * (z - cz)) || 1, off = seg.hw - 0.15 - W / 2;
  const px = cx + (-dz / l) * side * off, pz = cz + (dx / l) * side * off;
  for (const [ox, oz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const q = roadDepth(px + (ox * W) / 2 * c + (oz * L) / 2 * s, pz - (ox * W) / 2 * s + (oz * L) / 2 * c);
    if (q.seg && q.seg.owner !== road && q.d > ROAD_CLEAR.tol) return null;
  }
  return [px, pz];
}
