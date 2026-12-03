import { QUALITY } from '../core/quality.js';
import { PAINT } from '../render/paint.js';
import { AO_STRENGTH, AO_TILE, AO_SPAN, AO_MARGIN, bakeOcclusionTile, bakeHeightTile, occlusionSlots } from '../render/occlusion.js';
import { colliders, SOLID, TOP, RAY, WALL, MESH, BRUSH } from './colliders.js';
import { heightAt, GROUND } from './terrain.js';

const key = (tx, tz) => tx * 65536 + tz;
const mod = (v) => ((v % AO_SPAN) + AO_SPAN) % AO_SPAN;

function bucket(map, x0, z0, x1, z1, item) {
  for (let tx = Math.floor((x0 - AO_MARGIN) / AO_TILE); tx <= Math.floor((x1 + AO_MARGIN) / AO_TILE); tx++) {
    for (let tz = Math.floor((z0 - AO_MARGIN) / AO_TILE); tz <= Math.floor((z1 + AO_MARGIN) / AO_TILE); tz++) {
      const k = key(tx, tz);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(item);
    }
  }
}

/**
 * Contact occlusion around the camera: building footprints, standing solids from the colliders and tree canopies are
 * baked per 512 m tile, on demand, into the AO_SPAN x AO_SPAN window of slots every paint material reads
 * (`render/occlusion.js`). Nothing is built while `QUALITY.ao` is 0.
 */
export function addContact(data) {
  let slots = null, rings, discs, res, cx = NaN, cz = NaN;
  const queue = [];
  const start = () => {
    res = QUALITY.ao >= 2 ? 512 : 256;
    slots = occlusionSlots(res, 128);
    rings = new Map();
    discs = new Map();
    for (const b of data.buildings) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < b.p.length; i += 2) {
        x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]);
        z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]);
      }
      bucket(rings, x0, z0, x1, z1, [b.p, ...(b.h || [])]);
    }
    for (const t of data.trees) {
      const r = 3.2 * t[2];
      bucket(discs, t[0] - r, t[1] - r, t[0] + r, t[1] + r, { x: t[0], z: t[1], r, k: 0.1 });
    }
    PAINT.uAOTex.value = slots.ao;
    PAINT.uHeightTex.value = slots.height;
    PAINT.uAOAmt.value.y = GROUND;
  };
  const bake = (tx, tz) => {
    const x0 = tx * AO_TILE, z0 = tz * AO_TILE, k = key(tx, tz), shapes = [];
    colliders.query(x0 - AO_MARGIN, z0 - AO_MARGIN, x0 + AO_TILE + AO_MARGIN, z0 + AO_TILE + AO_MARGIN, (s) => {
      if (s.f & (MESH | BRUSH) || s.d?.veh?.kinematic || s.y1 - s.y0 < 0.25 || Math.max(s.hx, s.hz) > 40) return;
      const g = heightAt(s.x, s.z);
      if (s.y0 > g + 0.8) return;
      shapes.push({ x: s.x, z: s.z, ux: s.ux, uz: s.uz, hx: s.hx, hz: s.hz, r: s.k === 1 ? s.r : 0, h: s.y1 - g });
    }, SOLID | TOP | RAY | WALL);
    const slot = mod(tx) + AO_SPAN * mod(tz);
    slots.put(slot, bakeOcclusionTile({ x0, z0, res, rings: rings.get(k), shapes, discs: discs.get(k) }), bakeHeightTile({ x0, z0, res: 128, heightAt }));
    PAINT.uAOSlots.value[slot].set(tx, tz);
  };
  return {
    update(focus) {
      PAINT.uAOAmt.value.x = AO_STRENGTH[QUALITY.ao] ?? 1;
      if (!QUALITY.ao || !focus) return;
      const first = !slots;
      if (first) start();
      const tx = Math.floor(focus.x / AO_TILE), tz = Math.floor(focus.z / AO_TILE);
      if (tx !== cx || tz !== cz) {
        cx = tx;
        cz = tz;
        queue.length = 0;
        const h = (AO_SPAN - 1) / 2;
        for (let i = -h; i <= h; i++) for (let j = -h; j <= h; j++) {
          const s = PAINT.uAOSlots.value[mod(tx + i) + AO_SPAN * mod(tz + j)];
          if (s.x !== tx + i || s.y !== tz + j) queue.push([tx + i, tz + j, Math.abs(i) + Math.abs(j)]);
        }
        queue.sort((a, b) => b[2] - a[2]);
      }
      if (first) while (queue.length) bake(...queue.pop());
      else if (queue.length) bake(...queue.pop());
    },
  };
}
