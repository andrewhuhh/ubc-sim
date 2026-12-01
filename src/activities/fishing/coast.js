import { heightAt, terrainExtent, WATER_LEVEL } from '../../world/terrain.js';
import { isClear } from '../../world/clear.js';

const STEP = 6;
const REACH = 14;
const SIGN_GAP = 220;
const DIRS = Array.from({ length: 12 }, (_, i) => [Math.sin((i / 12) * Math.PI * 2), Math.cos((i / 12) * Math.PI * 2)]);

export const SECTIONS = [
  { id: 'spanish', name: 'Spanish Banks', area: 'Spanish Banks Beach', at: [1330, -1934], kind: 'sand', tiers: [58, 27, 10, 4, 1], junk: 0.15 },
  { id: 'acadia', name: 'Acadia Beach', area: ['Acadia Beach', 'Acada Beach'], at: [-480, -1830], kind: 'sand', tiers: [56, 27, 11, 4.8, 1.2], junk: 0.14 },
  { id: 'tower', name: 'Tower Beach', area: 'Tower Beach', at: [-1337, -821], kind: 'rock', tiers: [46, 29, 16, 7, 2], junk: 0.1 },
  { id: 'tip', name: 'Point Grey', tip: true, kind: 'rock', tiers: [48, 29, 15, 6.5, 1.5], junk: 0.1 },
  { id: 'wreck', name: 'Wreck Beach', area: 'Wreck Beach', at: [-1236, 20], kind: 'sand', tiers: [52, 28, 13, 5.5, 1.5], junk: 0.12 },
  { id: 'southwest', name: 'Southwest beaches', area: 'Gay Beach', at: [-848, 452], kind: 'sand', tiers: [54, 28, 12, 5, 1.2], junk: 0.12 },
  { id: 'fraser', name: 'Fraser foreshore', at: [420, 1650], kind: 'sand', tiers: [54, 28, 12, 5, 1.2], junk: 0.13 },
];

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
      if (!isClear(s.x, s.z, 0.4) || this.spots.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < SIGN_GAP)) continue;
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
    if (h > WATER_LEVEL + 7 || h < WATER_LEVEL - 0.15 || seaward(x, z) === null) return null;
    return this.sectionAt(x, z);
  }
}
