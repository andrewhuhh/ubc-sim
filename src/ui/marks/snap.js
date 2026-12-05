// Magnetic snapping: turns a point the player picked (a map click, the world point a ping hit) into the place they most
// likely meant. In order: a bus stop, a named point place (shops and activity places weigh more), the door of the
// building under the point (else its middle), a named area or site holding it, else the point itself. Returns
// { x, z, name, building } with name null when nothing named is near.
import { SNAP } from './markdata.js';

const inRing = (p, x, z) => {
  let c = false;
  for (let i = 0, j = p.length / 2 - 1; i < p.length / 2; j = i++) {
    const xi = p[2 * i], zi = p[2 * i + 1], xj = p[2 * j], zj = p[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};

/** ctx: { places: [{ name, x, z, kind, poly? }], physics, stops: (x, z, r) => stop | null, doors: flat [x, z, ...] } */
export function snapper({ places, physics, stops, doors = [] }) {
  const points = places.filter((p) => !SNAP.skip.includes(p.kind) && !p.poly);
  const areas = places.filter((p) => p.poly && p.poly.length >= 6);
  const door = (b, x, z) => {
    let best = null, bd = Infinity;
    for (let i = 0; i < doors.length; i += 2) {
      const dx = doors[i], dz = doors[i + 1];
      if (dx < b.minx - SNAP.door || dx > b.maxx + SNAP.door || dz < b.minz - SNAP.door || dz > b.maxz + SNAP.door) continue;
      if (physics.closest(b, dx, dz)[2] > SNAP.door * SNAP.door) continue;
      const d = Math.hypot(dx - x, dz - z);
      if (d < bd) { bd = d; best = [dx, dz]; }
    }
    return best;
  };
  return (x, z, r) => {
    const stop = stops?.(x, z, r);
    if (stop) return { x: stop.x, z: stop.z, name: stop.name ? stop.name + ' stop' : null, building: null };
    let best = null, score = Infinity;
    for (const p of points) {
      const d = Math.hypot(p.x - x, p.z - z) / (SNAP.weight[p.kind] || 1);
      if (d < r && d < score) { score = d; best = p; }
    }
    if (best) return { x: best.x, z: best.z, name: best.name, building: null };
    const b = physics.buildingAt(x, z) || physics.nearestNamed(x, z, r);
    if (b?.name) {
      const d = door(b, x, z);
      return { x: d ? d[0] : x, z: d ? d[1] : z, name: b.name, building: b };
    }
    for (const a of areas) if (inRing(a.poly, x, z)) return { x, z, name: a.name, building: null };
    return { x, z, name: null, building: null };
  };
}

/** Every door in data.entrances as one flat [x, z, ...] list. */
export const allDoors = (entrances) => Object.values(entrances || {}).flat();
