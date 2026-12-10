import { heightAt, baseOf } from '../world/terrain.js';
import { pointInRing } from '../world/physics.js';
import { colliders, POST } from '../world/colliders.js';
import { roadDepth } from '../world/clear.js';
import { tag } from '../world/props.js';
import { obb, at } from '../landmarks/landmarks.js';

// Footprints kept free of raised-walkway columns (the Nest atrium and IKB).
const NEST_RING = [-432.4, -702.0, -432.1, -700.1, -409.36, -657.68, -412.0, -656.7, -394.5, -623.4, -349.7, -647.6, -391.9, -727.1, -431.0, -706.2];
const IKB_RING = [-632.2, -793.82, -641.02, -789.71, -634.47, -775.66, -635.83, -775.03, -631.18, -765.06, -629.82, -765.7, -623.26, -751.65, -620.56, -752.91, -616.2, -745.2, -605.6, -751.1, -604.7, -749.4, -603.4, -750.1, -601.2, -746.2, -606.1, -743.5, -605.0, -741.5, -606.0, -740.9, -596.8, -724.4, -595.1, -725.3, -588.8, -714.1, -551.8, -734.7, -553.4, -737.5, -546.1, -741.6, -607.2, -849.9, -621.5, -842.0, -626.1, -850.3, -643.0, -840.9, -638.2, -832.4, -650.2, -825.7];

const CELL = 40;
const SPAN = 20;

function bounds(p) {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]);
    minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]);
  }
  return { minx, minz, maxx, maxz };
}

export function planSupports(data) {
  const grid = new Map();
  const key = (ix, iz) => ix * 100000 + iz;
  const put = (map, minx, minz, maxx, maxz, v) => {
    for (let ix = Math.floor(minx / CELL); ix <= Math.floor(maxx / CELL); ix++) {
      for (let iz = Math.floor(minz / CELL); iz <= Math.floor(maxz / CELL); iz++) {
        const k = key(ix, iz);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(v);
      }
    }
  };
  const recs = data.buildings.map((b) => {
    const base = baseOf(b), e = { b, base, bot: base + (b.m || 0), top: base + b.H, ...bounds(b.p) };
    put(grid, e.minx, e.minz, e.maxx, e.maxz, e);
    return e;
  });
  const holds = (e, x, z) => {
    for (const o of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
      if (o === e || x < o.minx || x > o.maxx || z < o.minz || z > o.maxz) continue;
      if (o.top >= e.bot - 0.6 && o.bot < e.bot - 0.3 && pointInRing(o.b.p, x, z)) return true;
    }
    return false;
  };
  const rooms = [NEST_RING, IKB_RING];
  const free = (e, x, z) => heightAt(x, z) < e.bot - 0.4 && !holds(e, x, z) && !rooms.some((r) => pointInRing(r, x, z));
  const clear = (e, x, z, m) => free(e, x, z) && [[m, 0], [-m, 0], [0, m], [0, -m]].every(([dx, dz]) => !pointInRing(e.b.p, x + dx, z + dz) || free(e, x + dx, z + dz));

  const cols = [];
  const stats = { columns: 0, piers: 0, grounded: 0, spans: 0, parts: [] };
  const add = (e, x, z, ux, uz, hl, hw, kind) => {
    if (roadDepth(x, z, Math.hypot(hl, hw)).d > 0) return;
    const c = { x, z, ux, uz, hl, hw, g: heightAt(x, z), top: e.bot };
    e.b.sup.push(c);
    cols.push(c);
    stats[kind]++;
  };

  for (const e of recs) {
    const b = e.b, m = b.m || 0;
    if (m <= 0.5 || b.skip) continue;
    let n = 0, nf = 0, gap = 0;
    for (let x = e.minx + 0.5; x < e.maxx; x += 1.5) {
      for (let z = e.minz + 0.5; z < e.maxz; z += 1.5) {
        if (!pointInRing(b.p, x, z)) continue;
        n++;
        if (!free(e, x, z)) continue;
        nf++;
        gap = Math.max(gap, e.bot - heightAt(x, z));
      }
    }
    b.sup = [];
    if (!nf) continue;
    const kind = b.k || '', frac = nf / n, o = obb(b.p), ux = Math.cos(o.a), uz = Math.sin(o.a);
    const [cx, cz] = at(o, 0, 0), where = [Math.round(cx), Math.round(cz)];
    const before = cols.length;
    let how;
    if (kind === 'bridge' || kind === 'corridor') {
      const end = (sg) => { const [x, z] = at(o, sg * (o.L / 2 + 1), 0); return !free(e, x, z); };
      const ends = [end(-1), end(1)];
      if (ends[0] && ends[1] && o.L <= SPAN) {
        stats.spans++;
        stats.parts.push({ id: b.id, at: where, how: 'span between buildings, left as is', L: +o.L.toFixed(1) });
        continue;
      }
      const k = Math.max(1, Math.ceil(o.L / 12)), ss = [];
      for (let i = 1; i < k; i++) ss.push(-o.L / 2 + (i * o.L) / k);
      if (!ends[0]) ss.push(-o.L / 2 + 0.6);
      if (!ends[1]) ss.push(o.L / 2 - 0.6);
      const ts = o.W > 3.2 ? [-(o.W / 2 - 0.45), o.W / 2 - 0.45] : [0];
      for (const s of ss) for (const t of ts) {
        const [x, z] = at(o, s, t);
        if (free(e, x, z)) add(e, x, z, ux, uz, 0.4, ts.length > 1 ? 0.4 : Math.max(0.4, o.W / 2 - 0.25), 'piers');
      }
      how = 'bridge piers';
    } else if (gap > 9 && frac > 0.85 && kind !== 'roof' && b.H - m >= 1.2) {
      b.m = 0;
      b.sup = null;
      stats.grounded++;
      stats.parts.push({ id: b.id, at: where, how: 'walls brought down to the ground', gap: +gap.toFixed(1) });
      continue;
    } else {
      const canopy = kind === 'roof' || b.H - m < 1.2;
      const sp = canopy ? 6 : 7, hw = canopy ? 0.14 : gap < 4.5 ? 0.22 : gap < 8 ? 0.3 : 0.4, inset = canopy ? 0.35 : 0.6;
      const near = (x, z, d) => { for (let i = before; i < cols.length; i++) if (Math.hypot(cols[i].x - x, cols[i].z - z) < d) return true; return false; };
      const nv = b.p.length / 2;
      for (let i = 0; i < nv; i++) {
        const ax = b.p[i * 2], az = b.p[i * 2 + 1], j = (i + 1) % nv, dx = b.p[j * 2] - ax, dz = b.p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
        if (len < 0.5) continue;
        const ex = dx / len, ez = dz / len;
        let nx = -ez, nz = ex;
        if (!pointInRing(b.p, ax + dx / 2 + nx * 0.3, az + dz / 2 + nz * 0.3)) { nx = -nx; nz = -nz; }
        const k = Math.max(1, Math.round(len / sp));
        for (let q = 0; q < k; q++) {
          const u = Math.min(Math.max((q * len) / k, inset), len - inset);
          const x = ax + ex * u + nx * inset, z = az + ez * u + nz * inset;
          if (!pointInRing(b.p, x, z) || near(x, z, sp * 0.55) || !clear(e, x, z, 0.6)) continue;
          add(e, x, z, ex, ez, hw, hw, 'columns');
        }
      }
      const gs = canopy ? 8 : 7.5;
      for (let s = -o.L / 2 + gs; s < o.L / 2 - gs * 0.5; s += gs) {
        for (let t = -o.W / 2 + gs; t < o.W / 2 - gs * 0.5; t += gs) {
          const [x, z] = at(o, s, t);
          if (!pointInRing(b.p, x, z) || near(x, z, gs * 0.55) || !clear(e, x, z, 2.5)) continue;
          add(e, x, z, ux, uz, hw, hw, 'columns');
        }
      }
      how = canopy ? 'canopy columns' : frac > 0.85 ? 'pilotis' : 'columns under overhang';
    }
    if (cols.length > before) stats.parts.push({ id: b.id, at: where, how, n: cols.length - before, gap: +gap.toFixed(1) });
  }

  for (const c of cols) tag([colliders.obb(c.x, c.z, c.ux, c.uz, c.hl, c.hw, c.g - 0.2, c.top, POST)], 'pillar');
  return { stats, count: cols.length };
}
