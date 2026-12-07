import { QUALITY } from '../core/quality.js';
import { until } from '../core/framebudget.js';
import { PAINT } from '../render/paint.js';
import { STYLE } from '../render/style.js';
import { AO_TILE, AO_SPAN, AO_MARGIN, bakeOcclusionTile, bakeHeightTile, occlusionSlots } from '../render/occlusion.js';
import { colliders, SOLID, TOP, RAY, WALL, MESH, BRUSH } from './colliders.js';
import { heightAt, GROUND } from './terrain.js';

const BUDGET = 0.5, LEAD = 192, STRIP = 32;
const mod = (v) => ((v % AO_SPAN) + AO_SPAN) % AO_SPAN;

/**
 * Contact occlusion around the camera: building footprints, standing solids from the colliders and tree canopies are
 * baked per 512 m tile into the AO_SPAN x AO_SPAN window of slots every paint material reads (`render/occlusion.js`).
 * Bakes run as generators with a per-frame time budget, nearest tile first. The window leads the camera by LEAD metres
 * in its direction of travel, so the row ahead is baked before you reach it, and a slot keeps its old tile until the
 * new one finishes. Nothing is built while `QUALITY.ao` is 0.
 */
export function addContact(data) {
  let slots = null, res = 0, job = null, cx = NaN, cz = NaN, px = NaN, pz = NaN, vx = 0, vz = 0;
  let queue = [];

  function* bake(tx, tz) {
    const x0 = tx * AO_TILE, z0 = tz * AO_TILE, lo = -AO_MARGIN, hi = AO_TILE + AO_MARGIN;
    const rings = [], discs = [], shapes = [], seen = new Set();
    for (let n = 0; n < data.buildings.length; n++) {
      if ((n & 255) === 255) yield;
      const b = data.buildings[n];
      let x1 = Infinity, z1 = Infinity, x2 = -Infinity, z2 = -Infinity;
      for (let i = 0; i < b.p.length; i += 2) {
        x1 = Math.min(x1, b.p[i]); x2 = Math.max(x2, b.p[i]);
        z1 = Math.min(z1, b.p[i + 1]); z2 = Math.max(z2, b.p[i + 1]);
      }
      if (x2 - x0 > lo && x1 - x0 < hi && z2 - z0 > lo && z1 - z0 < hi) rings.push([b.p, ...(b.h || [])]);
    }
    yield;
    for (let i = 0; i < data.trees.length; i++) {
      const t = data.trees[i], r = 3.2 * t[2];
      if (t[0] + r - x0 > lo && t[0] - r - x0 < hi && t[1] + r - z0 > lo && t[1] - r - z0 < hi) discs.push({ x: t[0], z: t[1], r, k: 0.1 });
      if ((i & 1023) === 1023) yield;
    }
    for (let sz = z0 + lo; sz < z0 + hi; sz += STRIP) {
      colliders.query(x0 + lo, sz, x0 + hi, Math.min(sz + STRIP, z0 + hi), (s) => {
        if (seen.has(s) || s.f & (MESH | BRUSH) || s.d?.veh?.kinematic || s.y1 - s.y0 < 0.25 || Math.max(s.hx, s.hz) > 40) return;
        seen.add(s);
        const g = heightAt(s.x, s.z);
        if (s.y0 > g + 0.8) return;
        shapes.push({ x: s.x, z: s.z, ux: s.ux, uz: s.uz, hx: s.hx, hz: s.hz, r: s.k === 1 ? s.r : 0, h: s.y1 - g });
      }, SOLID | TOP | RAY | WALL);
      yield;
    }
    const occ = yield* bakeOcclusionTile({ x0, z0, res, rings, shapes, discs });
    const height = yield* bakeHeightTile({ x0, z0, res: 128, heightAt });
    const slot = mod(tx) + AO_SPAN * mod(tz);
    slots.put(slot, occ, height);
    PAINT.uAOSlots.value[slot].set(tx, tz);
  }

  return {
    update(focus) {
      PAINT.uAOAmt.value.x = STYLE.ao.strength[QUALITY.ao] ?? 1;
      if (!QUALITY.ao || !focus) return;
      if (!slots) {
        res = QUALITY.ao >= 2 ? 512 : 256;
        slots = occlusionSlots(res, 128);
        PAINT.uAOTex.value = slots.ao;
        PAINT.uHeightTex.value = slots.height;
        PAINT.uAOAmt.value.y = GROUND;
      }
      const dx = focus.x - px, dz = focus.z - pz;
      if (Math.hypot(dx, dz) < 50) { vx += (dx - vx) * 0.1; vz += (dz - vz) * 0.1; } else vx = vz = 0;
      px = focus.x;
      pz = focus.z;
      const v = Math.hypot(vx, vz), lead = v > 0.02 ? LEAD / v : 0;
      const tx = Math.floor((focus.x + vx * lead) / AO_TILE), tz = Math.floor((focus.z + vz * lead) / AO_TILE);
      if (tx !== cx || tz !== cz) {
        cx = tx;
        cz = tz;
        const h = (AO_SPAN - 1) / 2, want = [];
        for (let i = -h; i <= h; i++) for (let j = -h; j <= h; j++) {
          const s = PAINT.uAOSlots.value[mod(tx + i) + AO_SPAN * mod(tz + j)];
          if (s.x !== tx + i || s.y !== tz + j) want.push([tx + i, tz + j]);
        }
        const d = ([x, z]) => Math.hypot((x + 0.5) * AO_TILE - focus.x, (z + 0.5) * AO_TILE - focus.z);
        want.sort((a, b) => d(a) - d(b));
        if (job && !want.some(([x, z]) => x === job.tx && z === job.tz)) job = null;
        queue = want.filter(([x, z]) => !job || x !== job.tx || z !== job.tz);
      }
      const end = until(BUDGET);
      while (performance.now() < end) {
        if (!job) {
          const next = queue.shift();
          if (!next) break;
          job = { tx: next[0], tz: next[1], run: bake(next[0], next[1]) };
        }
        if (job.run.next().done) job = null;
      }
    },
  };
}
