import { heightAt } from '../world/terrain.js';
import { edges } from './shapes.js';

// Yosef Wosk Reflecting Pool: a band of pale granite coping laid around the OSM water outline (the water sheet itself stays in the ground build),
// with the pool's edge kept a hand's width above the surrounding paving so it reads as a rim.
const NAME = 'Yosef Wosk Reflecting Pool';
const W = 0.55, RISE = 0.14, DROP = 0.4;

export function addPoolCoping({ data, M, merge, box, T }) {
  const a = data.areas.find((x) => x.n === NAME && x.t === 'water');
  if (!a) return;
  const stone = merge(M('#cfcac0', { roughness: 0.8 }));
  for (const e of edges(a.p)) {
    const hi = Math.max(heightAt(e.mx, e.mz), heightAt(e.mx + e.ux * e.len / 2, e.mz + e.uz * e.len / 2), heightAt(e.mx - e.ux * e.len / 2, e.mz - e.uz * e.len / 2), heightAt(e.mx + e.nx * W, e.mz + e.nz * W));
    stone.add(box(e.len + 0.1, DROP + RISE, W), T(e.mx + e.nx * W * 0.4, hi + RISE - (DROP + RISE) / 2, e.mz + e.nz * W * 0.4, e.ry));
  }
}
