import * as THREE from 'three';
import { pointInRing } from './physics.js';
import { heightAt, GROUND, WATER_LEVEL } from './terrain.js';
import { WADE } from './surface.js';

export function groundQueries(data, physics) {
  const wetAreas = data.areas.filter((a) => a.t === 'water' || a.t === 'pool').map((a) => {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < a.p.length; i += 2) {
      minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
      minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
    }
    return { rings: [a.p, ...(a.h || [])], minx, minz, maxx, maxz };
  });
  const probe = new THREE.Vector3();

  /**
   * The water at (x, z): its surface `level`, its `depth` from the surface to the floor and its `kind` ('sea', 'pool'
   * for physics extras such as the fountain basin, 'pond' for water and pool areas), or null on dry ground.
   */
  function waterAt(x, z) {
    const h = heightAt(x, z);
    if (h < WATER_LEVEL) return { level: WATER_LEVEL, depth: WATER_LEVEL - h, kind: 'sea' };
    const pool = physics.waterAt(x, z);
    if (pool != null) return { level: pool, depth: Math.max(0, pool - physics.groundAt(x, z, pool, h)), kind: 'pool' };
    for (const a of wetAreas) {
      if (x < a.minx || x > a.maxx || z < a.minz || z > a.maxz) continue;
      let ins = false;
      for (const ring of a.rings) if (pointInRing(ring, x, z)) ins = !ins;
      if (ins) return { level: h, depth: WADE, kind: 'pond' };
    }
    return null;
  }

  function inWater(x, z) {
    return heightAt(x, z) < WATER_LEVEL + 0.1 || waterAt(x, z) != null;
  }

  function openGround(x, z, r = 1) {
    if (heightAt(x, z) < WATER_LEVEL + 0.3 || physics.buildingAt(x, z)) return false;
    if (wetAreas.some((a) => x >= a.minx && x <= a.maxx && z >= a.minz && z <= a.maxz && a.rings.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false))) return false;
    probe.set(x, heightAt(x, z) + GROUND, z);
    physics.resolve(probe, r, 1.7);
    return Math.abs(probe.x - x) + Math.abs(probe.z - z) < 1e-4;
  }

  return { waterAt, inWater, openGround };
}

export function pickSpawn(spawns, fallback, physics, openGround) {
  const s = spawns[Math.floor(Math.random() * spawns.length)] || fallback;
  const reach = s.size ? Math.sqrt(s.size) * 0.5 : 4;
  const eye = new THREE.Vector3(), aim = new THREE.Vector3(s.x, heightAt(s.x, s.z) + GROUND + 3, s.z);
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2, r = reach + 8 + Math.random() * 18;
    const x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
    if (!openGround(x, z, 1.2)) continue;
    eye.set(x, heightAt(x, z) + GROUND + 1.6, z);
    if ((1 - physics.segmentBlocked(eye, aim)) * r > reach + 2) continue;
    return { x, z, heading: Math.atan2(s.x - x, s.z - z), label: s.label };
  }
  return { x: s.x, z: s.z + reach + 8, heading: Math.PI, label: s.label };
}

/** nearestOpen's search: rings `step` m apart out to `max` m, over open ground no steeper than `slope` (rise per metre). */
export const SHORE = { step: 4, max: 900, slope: 0.6 };

/**
 * The nearest walkable open ground to (x, z) (a player back from the sea: the shore nearest where they were), searched
 * in rings SHORE.step m apart out to SHORE.max m, facing back toward (x, z); null when there is none.
 */
export function nearestOpen(x, z, openGround) {
  const flat = (px, pz) => Math.abs(heightAt(px + 1, pz) - heightAt(px - 1, pz)) / 2 <= SHORE.slope && Math.abs(heightAt(px, pz + 1) - heightAt(px, pz - 1)) / 2 <= SHORE.slope;
  for (let r = 0; r <= SHORE.max; r += SHORE.step) {
    const n = Math.max(1, Math.ceil((Math.PI * 2 * r) / SHORE.step));
    let best = null;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (heightAt(px, pz) < WATER_LEVEL + 0.3 || !flat(px, pz) || !openGround(px, pz, 1.2)) continue;
      best = { x: px, z: pz, heading: r ? Math.atan2(x - px, z - pz) : 0 };
      break;
    }
    if (best) return best;
  }
  return null;
}
