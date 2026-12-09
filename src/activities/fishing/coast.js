import { heightAt, terrainExtent, WATER_LEVEL } from '../../world/terrain.js';
import { isClear } from '../../world/clear.js';
import { clearOfEdge } from '../../world/playarea.js';
import { SECTIONS } from './fishzones.js';

const STEP = 6;
const REACH = 14;
const SIGN_GAP = 220;
/** Shore casting reaches this far inland from the sea, in m, and out into standing water this deep (where swimming starts, SWIM in player/traverse.js). */
const SHORE = { reach: 18, wade: 1.1 };
const DIRS = Array.from({ length: 12 }, (_, i) => [Math.sin((i / 12) * Math.PI * 2), Math.cos((i / 12) * Math.PI * 2)]);


export const isSea = (x, z) => heightAt(x, z) < WATER_LEVEL - 0.15;

export function seaward(x, z, reach = REACH) {
  let wx = 0, wz = 0;
  for (const [dx, dz] of DIRS) if (isSea(x + dx * reach * 0.5, z + dz * reach * 0.5) || isSea(x + dx * reach, z + dz * reach)) { wx += dx; wz += dz; }
  return wx || wz ? Math.atan2(-wx, -wz) : null;
}

function westTip([, z0, , z1]) {
  const ext = terrainExtent();
  if (!ext) return null;
  let best = null;
  for (let z = z0; z <= z1; z += STEP * 2) {
    for (let x = ext[0]; x < (best ? best[0] : ext[2]); x += STEP) {
      if (heightAt(x, z) < WATER_LEVEL + 0.5) continue;
      best = [x, z];
      break;
    }
  }
  return best;
}

const centroid = (p) => {
  let sx = 0, sz = 0;
  for (let i = 0; i < p.length; i += 2) { sx += p[i]; sz += p[i + 1]; }
  return [(sx * 2) / p.length, (sz * 2) / p.length];
};

export class Coast {
  constructor(bounds, areas = []) {
    const [x0, z0, x1, z1] = bounds;
    this.bounds = bounds;
    this.shore = [];
    for (let x = x0 + 5; x <= x1 - 5; x += STEP) {
      for (let z = z0 + 5; z <= z1 - 5; z += STEP) {
        const h = heightAt(x, z);
        if (h < WATER_LEVEL + 0.5 || h > WATER_LEVEL + 3.5) continue;
        const face = seaward(x, z);
        if (face !== null) this.shore.push({ x, z, face });
      }
    }
    const tip = westTip(bounds);
    this.sections = SECTIONS.map((s) => {
      const area = s.area && areas.find((a) => [s.area].flat().includes(a.n) && a.p?.length);
      const anchor = s.tip ? tip : area ? centroid(area.p) : s.at;
      return { ...s, anchor };
    }).filter((s) => s.anchor);
    this.spots = [];
    for (const s of this.shore) {
      if (!clearOfEdge(s.x, s.z) || !isClear(s.x, s.z, 0.4) || this.spots.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < SIGN_GAP)) continue;
      this.spots.push({ ...s, section: this.sectionAt(s.x, s.z) });
    }
  }

  sectionAt(x, z) {
    let best = null, bd = Infinity;
    for (const s of this.sections) {
      const d = Math.hypot(s.anchor[0] - x, s.anchor[1] - z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  at(x, z) {
    const [x0, z0, x1, z1] = this.bounds;
    if (x < x0 || x > x1 || z < z0 || z > z1) return null;
    const h = heightAt(x, z);
    if (h > WATER_LEVEL + 7 || h < WATER_LEVEL - SHORE.wade || seaward(x, z, SHORE.reach) === null) return null;
    return this.sectionAt(x, z);
  }
}
