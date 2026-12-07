import { AREA_STYLE, ROAD_STYLE } from './groundlayers.js';
import { pointInRing } from './physics.js';
import { heightAt, slopeAt, WATER_LEVEL } from './terrain.js';

const CELL = 32;
const COVER = new Set(['farm', 'grass', 'park', 'garden', 'scrub', 'wood', 'dirt']);
const KIND = { road: 'pave', path: 'pave', steps: 'pave', parking: 'pave', plaza: 'pave', track: 'pave', pitch: 'grass', farm: 'grass', grass: 'grass', park: 'grass', garden: 'grass', scrub: 'dirt', wood: 'dirt', dirt: 'dirt', sand: 'sand', pool: 'water', water: 'water' };
export const WADE = 0.22;

export const SURFACES = {
  pave: { walk: 1, grip: 14, bike: 1, roll: 0.7 },
  indoor: { walk: 1, grip: 16, bike: 1, roll: 0.7 },
  grass: { walk: 0.96, grip: 12, bike: 0.8, roll: 1.1 },
  dirt: { walk: 0.95, grip: 11, bike: 0.85, roll: 0.9 },
  sand: { walk: 0.8, grip: 6, bike: 0.5, roll: 2.4 },
  water: { walk: 0.62, grip: 5, bike: 0.45, roll: 3 },
};

export class Surface {
  constructor(data) {
    this.grid = new Map();
    this.stamp = 0;
    this.hit = { kind: 'grass', y: 0, top: 0 };
    for (const a of data.areas) {
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (let i = 0; i < a.p.length; i += 2) {
        minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
        minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
      }
      const rank = AREA_STYLE[a.t]?.y ?? 0;
      this.add({ rings: [a.p, ...(a.h || [])], minx, minz, maxx, maxz, rank, y: COVER.has(a.t) ? 0 : rank, kind: KIND[a.t] || 'grass', t: a.t, s: 0 });
    }
    for (const r of data.roads) {
      const hw = r.w / 2, y = ROAD_STYLE[r.t]?.y ?? 0.1;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3];
        this.add({ ax, az, bx, bz, hw, minx: Math.min(ax, bx) - hw, minz: Math.min(az, bz) - hw, maxx: Math.max(ax, bx) + hw, maxz: Math.max(az, bz) + hw, rank: y, y, kind: 'pave', t: r.t, s: 0 });
      }
    }
  }

  add(item) {
    for (let ix = Math.floor(item.minx / CELL); ix <= Math.floor(item.maxx / CELL); ix++) {
      for (let iz = Math.floor(item.minz / CELL); iz <= Math.floor(item.maxz / CELL); iz++) {
        const k = ix * 65536 + iz;
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(item);
      }
    }
  }

  at(x, z) {
    const out = this.hit, s = ++this.stamp;
    let best = null;
    for (const it of this.grid.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []) {
      if (it.s === s || (best && it.rank <= best.rank) || x < it.minx || x > it.maxx || z < it.minz || z > it.maxz) continue;
      it.s = s;
      if (it.rings) {
        let inside = false;
        for (const r of it.rings) if (pointInRing(r, x, z)) inside = !inside;
        if (inside) best = it;
      } else {
        const dx = it.bx - it.ax, dz = it.bz - it.az;
        const t = Math.max(0, Math.min(1, ((x - it.ax) * dx + (z - it.az) * dz) / (dx * dx + dz * dz || 1)));
        if ((x - it.ax - t * dx) ** 2 + (z - it.az - t * dz) ** 2 <= it.hw * it.hw) best = it;
      }
    }
    const h = heightAt(x, z);
    out.top = h;
    out.t = best && h >= WATER_LEVEL - 0.05 ? best.t : null;
    if (h < WATER_LEVEL - 0.05) {
      out.kind = 'water';
      out.y = 0;
      out.top = WATER_LEVEL;
    } else if (best) {
      out.kind = best.kind;
      out.y = best.kind === 'water' ? -WADE : best.y;
      out.top = h + best.y;
    } else {
      out.kind = h < WATER_LEVEL + 2 ? 'sand' : slopeAt(x, z).y < 0.8 ? 'dirt' : 'grass';
      out.y = 0;
    }
    return out;
  }
}
