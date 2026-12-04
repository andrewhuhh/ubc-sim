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
