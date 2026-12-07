/**
 * Shop units: the floor space behind each storefront that a walk-in shop fills.
 * A unit is the storefront's width plus a little, as deep as the footprint allows
 * (probed along the inward normal), shortened where it would overlap another unit
 * of the same building. Units shallower than MIN_D get no interior. The floor (y) clears the ground under it.
 */
import { pointInRing } from '../world/physics.js';
import { TEMPLATES } from '../buildings/storetypes.js';
import { heightAt } from '../world/terrain.js';

const MIN_D = 3.5, STEP = 0.5;
const MAX_D = { aisles: 14, pharmacy: 13, dining: 11, pub: 11, hotpot: 12 };

function corners(u) {
  const { f, W, D } = u;
  return [[-W / 2, 0], [W / 2, 0], [W / 2, D], [-W / 2, D]].map(([a, d]) => [f.x + f.ux * a - f.nx * d, f.z + f.uz * a - f.nz * d]);
}

function overlaps(p, q) {
  for (const poly of [p, q]) {
    for (let i = 0; i < 4; i++) {
      const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % 4], nx = bz - az, nz = ax - bx;
      const proj = (pts) => pts.map(([x, z]) => x * nx + z * nz);
      const pa = proj(p), qa = proj(q);
      if (Math.max(...pa) <= Math.min(...qa) + 1e-3 || Math.max(...qa) <= Math.min(...pa) + 1e-3) return false;
    }
  }
  return true;
}

/**
 * Kiosk units for a building's indoor shops: a unit like a front's with its open side towards the nearest door, set
 * at the shop's mapped spot, moved towards that door (or to the nearest free floor) until it clears the walls, the doors
 * and the units in taken. In steps.
 */
export function* kioskUnits(items, ring, doors, taken = []) {
  const out = [], all = [...taken];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < ring.length; i += 2) { x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]); z0 = Math.min(z0, ring[i + 1]); z1 = Math.max(z1, ring[i + 1]); }
  const grid = [];
  for (let x = x0 + 2; x < x1 - 1; x += 2) for (let z = z0 + 2; z < z1 - 1; z += 2) if (pointInRing(ring, x, z)) grid.push([x, z]);
  yield;
  for (const it of items) {
    yield;
    const room = TEMPLATES[it.kind.template].room, W = Math.max(4.2, Math.min(6.4, it.shop.n.length * 0.3 + 2.4)), max = Math.min(MAX_D[room] || 10, 7);
    const toward = (x, z) => {
      const door = doors.reduce((a, d) => (!a || Math.hypot(d.x - x, d.z - z) < Math.hypot(a.x - x, a.z - z) ? d : a), null);
      const dx = door ? door.x - x : 1, dz = door ? door.z - z : 0, len = Math.hypot(dx, dz) || 1;
      return [dx / len, dz / len];
    };
    const [nx0, nz0] = toward(it.x, it.z);
    const starts = [];
    for (let k = 0; k <= 14; k++) starts.push([it.x + nx0 * k, it.z + nz0 * k]);
    starts.push(...grid.slice().sort((a, b) => Math.hypot(a[0] - it.x, a[1] - it.z) - Math.hypot(b[0] - it.x, b[1] - it.z)).slice(0, 300));
    let placed = null;
    for (const [x, z] of starts) {
      yield;
      const [nx, nz] = toward(x, z);
      for (let D = max; D >= MIN_D && !placed; D -= 1) {
        const f = { ...it, x, z, ux: -nz, uz: nx, nx, nz, w: W - 0.6, bays: 1, door: 0 };
        const u = { f, W, D, room };
        const edge = [];
        for (let a = -W / 2 - 0.8; a <= W / 2 + 0.81; a += (W + 1.6) / 4) for (let d = -0.8; d <= D + 0.81; d += (D + 1.6) / 4) edge.push([f.x + f.ux * a - f.nx * d, f.z + f.uz * a - f.nz * d]);
        if (!edge.every(([px, pz]) => pointInRing(ring, px, pz))) continue;
        const c = corners(u);
        if (doors.some((dd) => c.some(([px, pz]) => Math.hypot(px - dd.x, pz - dd.z) < 3) || Math.hypot(f.x - dd.x, f.z - dd.z) < 3)) continue;
        if (all.some((o) => overlaps(corners(o), c))) continue;
        placed = u;
      }
      if (placed) break;
    }
    if (!placed) continue;
    placed.y = -Infinity;
    placed.doorA = 0;
    placed.doorW = placed.W - 0.6;
    placed.kiosk = true;
    all.push(placed);
    out.push(placed);
  }
  return out;
}

/** Units for the storefronts on one building, in storefront order. */
export function shopUnits(fronts) {
  const out = [];
  for (const f of fronts) {
    const room = TEMPLATES[f.kind.template].room, W = f.w + 0.6, max = MAX_D[room] || 10, ring = f.b.p;
    let D = 0;
    for (let d = STEP; d <= max + 0.4; d += STEP) {
      if (![-W / 2 + 0.4, 0, W / 2 - 0.4].every((a) => pointInRing(ring, f.x + f.ux * a - f.nx * d, f.z + f.uz * a - f.nz * d))) break;
      D = d;
    }
    const u = { f, W, D: Math.min(max, D - 0.3), room };
    while (u.D >= MIN_D && out.some((o) => overlaps(corners(o), corners(u)))) u.D -= STEP;
    if (u.D < MIN_D) continue;
    u.y = f.g;
    for (let d = 0.5; d < u.D; d += 1.5) for (const a of [-W / 2 + 0.3, 0, W / 2 - 0.3]) u.y = Math.max(u.y, heightAt(f.x + f.ux * a - f.nx * d, f.z + f.uz * a - f.nz * d));
    const bay = f.w / f.bays;
    u.doorA = -f.w / 2 + bay * (f.door + 0.5);
    u.doorW = Math.min(1.6, bay - 0.1);
    out.push(u);
  }
  return out;
}
