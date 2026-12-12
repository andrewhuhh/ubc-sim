import { pointInRing } from '../world/physics.js';

const CELL = 25;
const BCELL = 40;
const SNAP = 4;
const COST = [1, 1.15, 1.35];
const WIDE = 6;
const STEP_NODES = 512;
const WIDE_COST = 6;

function nearestOnRing(ring, x, z) {
  let best = Infinity, bx = 0, bz = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = ring[j], az = ring[j + 1], dx = ring[i] - ax, dz = ring[i + 1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bx = px; bz = pz; }
  }
  return { d: best, x: bx, z: bz };
}

export class NavGraph {
  constructor(data) {
    const index = new Map();
    const xs = [], zs = [];
    const raw = [];
    const seen = new Set();
    const node = (x, z) => {
      const k = Math.round(x * 2) + ',' + Math.round(z * 2);
      let i = index.get(k);
      if (i == null) {
        i = xs.length;
        index.set(k, i);
        xs.push(x);
        zs.push(z);
      }
      return i;
    };
    const link = (a, b, type, w) => {
      if (a === b) return;
      const k = a < b ? a + ':' + b : b + ':' + a;
      if (seen.has(k)) return;
      seen.add(k);
      raw.push(a, b, type, w);
    };
    for (const r of data.roads) {
      const type = r.t === 'road' ? 2 : r.t === 'steps' ? 1 : 0;
      let prev = node(r.p[0], r.p[1]);
      for (let i = 2; i < r.p.length; i += 2) {
        const cur = node(r.p[i], r.p[i + 1]);
        link(prev, cur, type, r.cw || r.w);
        prev = cur;
      }
    }
    const ends = new Map();
    const centre = new Set();
    for (const r of data.roads) {
      if (!r.ends) continue;
      for (const [k, [cx, cz]] of [[0, r.ends[0]], [r.p.length - 2, r.ends[1]]]) {
        const a = node(r.p[k], r.p[k + 1]), key = Math.floor(xs[a] / 16) + ',' + Math.floor(zs[a] / 16);
        const c = node(cx, cz);
        link(a, c, 0, 2);
        centre.add(c);
        if (!ends.has(key)) ends.set(key, []);
        ends.get(key).push(a);
      }
    }
    for (const [key, list] of ends) {
      const [i, j] = key.split(',').map(Number);
      for (const a of list) {
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
          for (const b of ends.get(i + di + ',' + (j + dj)) || []) if (a < b && Math.hypot(xs[a] - xs[b], zs[a] - zs[b]) < 16) link(a, b, 0, 2);
        }
      }
    }
    const deg = new Uint16Array(xs.length);
    for (let e = 0; e < raw.length; e += 4) { deg[raw[e]]++; deg[raw[e + 1]]++; }
    const segs = new Map();
    for (let e = 0; e < raw.length; e += 4) {
      const a = raw[e], b = raw[e + 1];
      const x0 = Math.min(xs[a], xs[b]), x1 = Math.max(xs[a], xs[b]), z0 = Math.min(zs[a], zs[b]), z1 = Math.max(zs[a], zs[b]);
      for (let ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++) {
        for (let iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) {
          const k = ix + ',' + iz;
          if (!segs.has(k)) segs.set(k, []);
          segs.get(k).push(e);
        }
      }
    }
    const count = raw.length;
    for (let i = 0; i < deg.length; i++) {
      if (deg[i] !== 1 && !centre.has(i)) continue;
      const x = xs[i], z = zs[i];
      let best = SNAP, hit = -1;
      for (const e of segs.get(this.cellKey(x, z)) || []) {
        if (e >= count) continue;
        const a = raw[e], b = raw[e + 1];
        if (a === i || b === i) continue;
        const ax = xs[a], az = zs[a], dx = xs[b] - ax, dz = zs[b] - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (d < best) { best = d; hit = e; }
      }
      if (hit < 0) continue;
      const a = raw[hit], b = raw[hit + 1], dx = xs[b] - xs[a], dz = zs[b] - zs[a];
      const t = Math.max(0, Math.min(1, ((x - xs[a]) * dx + (z - zs[a]) * dz) / (dx * dx + dz * dz || 1)));
      const p = node(xs[a] + dx * t, zs[a] + dz * t);
      link(i, p, 0, 2.6);
      link(p, a, raw[hit + 2], raw[hit + 3]);
      link(p, b, raw[hit + 2], raw[hit + 3]);
    }
    this.n = xs.length;
    this.x = Float32Array.from(xs);
    this.z = Float32Array.from(zs);
    this.grid = new Map();
    for (let i = 0; i < this.n; i++) {
      const k = this.cellKey(this.x[i], this.z[i]);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(i);
    }
    const ne = raw.length / 4;
    const start = new Uint32Array(this.n + 1);
    for (let e = 0; e < ne; e++) { start[raw[e * 4] + 1]++; start[raw[e * 4 + 1] + 1]++; }
    for (let i = 0; i < this.n; i++) start[i + 1] += start[i];
    const fill = start.slice(0, this.n);
    this.start = start;
    this.adj = new Uint32Array(ne * 2);
    this.type = new Uint8Array(ne * 2);
    this.width = new Float32Array(ne * 2);
    this.len = new Float32Array(ne * 2);
    this.cost = new Float32Array(ne * 2);
    for (let e = 0; e < ne; e++) {
      const a = raw[e * 4], b = raw[e * 4 + 1], t = raw[e * 4 + 2], w = raw[e * 4 + 3];
      const l = Math.hypot(this.x[b] - this.x[a], this.z[b] - this.z[a]);
      for (const [p, q] of [[a, b], [b, a]]) {
        const s = fill[p]++;
        this.adj[s] = q; this.type[s] = t; this.width[s] = w; this.len[s] = l;
        this.cost[s] = l * (t === 2 && w >= WIDE ? WIDE_COST : COST[t]);
      }
    }
    this.comp = new Int32Array(this.n).fill(-1);
    const sizes = [];
    const stack = [];
    for (let i = 0; i < this.n; i++) {
      if (this.comp[i] >= 0) continue;
      const c = sizes.length;
      let size = 0;
      this.comp[i] = c;
      stack.push(i);
      while (stack.length) {
        const u = stack.pop();
        size++;
        for (let s = start[u]; s < start[u + 1]; s++) {
          const v = this.adj[s];
          if (this.comp[v] < 0) { this.comp[v] = c; stack.push(v); }
        }
      }
      sizes.push(size);
    }
    this.main = sizes.indexOf(Math.max(...sizes));
    this.mainSize = sizes[this.main];
    this.crossing = new Uint8Array(this.n);
    this.walkable = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) {
      let road = 0, foot = false;
      for (let s = start[i]; s < start[i + 1]; s++) {
        if (this.type[s] === 2) road = Math.max(road, this.width[s]);
        else foot = true;
        if (!this.carriageway(s)) this.walkable[i] = 1;
      }
      if (foot && road >= WIDE) this.crossing[i] = road >= 9 ? 2 : 1;
    }
    this.g = new Float64Array(this.n);
    this.from = new Int32Array(this.n);
    this.stamp = new Uint32Array(this.n);
    this.closed = new Uint32Array(this.n);
    this.run = 0;
    this.buildings = data.buildings.map((b) => {
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (let i = 0; i < b.p.length; i += 2) {
        minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]);
        minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]);
      }
      return { b, minx, minz, maxx, maxz };
    });
    this.bgrid = new Map();
    this.buildings.forEach((e, i) => {
      for (let ix = Math.floor(e.minx / BCELL); ix <= Math.floor(e.maxx / BCELL); ix++) {
        for (let iz = Math.floor(e.minz / BCELL); iz <= Math.floor(e.maxz / BCELL); iz++) {
          const k = ix + ',' + iz;
          if (!this.bgrid.has(k)) this.bgrid.set(k, []);
          this.bgrid.get(k).push(i);
        }
      }
    });
    this.doorCache = new Map();
  }

  cellKey(x, z) {
    return Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  }

  around(x, z, r, fn) {
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const cell = this.grid.get(ix + ',' + iz);
        if (cell) for (const i of cell) fn(i);
      }
    }
  }

  nearest(x, z, maxR = 120) {
    for (let r = 15; r <= maxR * 2; r *= 2) {
      let best = Infinity, hit = -1;
      this.around(x, z, r, (i) => {
        if (this.comp[i] !== this.main || !this.walkable[i]) return;
        const d = Math.hypot(this.x[i] - x, this.z[i] - z);
        if (d < best && d <= Math.min(r, maxR)) { best = d; hit = i; }
      });
      if (hit >= 0) return hit;
      if (r >= maxR) break;
    }
    return -1;
  }

  insideBuilding(x, z, pad = 0) {
    const cell = this.bgrid.get(Math.floor(x / BCELL) + ',' + Math.floor(z / BCELL));
    if (!cell) return null;
    for (const i of cell) {
      const e = this.buildings[i];
      if (x < e.minx - pad || x > e.maxx + pad || z < e.minz - pad || z > e.maxz + pad) continue;
      let inside = pointInRing(e.b.p, x, z);
      for (const h of e.b.h || []) if (pointInRing(h, x, z)) inside = !inside;
      if (inside || (pad > 0 && nearestOnRing(e.b.p, x, z).d < pad)) return e.b;
    }
    return null;
  }

  doors(bi) {
    if (this.doorCache.has(bi)) return this.doorCache.get(bi);
    const e = this.buildings[bi];
    const ring = e.b.p;
    const cands = [];
    const cx = (e.minx + e.maxx) / 2, cz = (e.minz + e.maxz) / 2;
    const r = Math.max(e.maxx - e.minx, e.maxz - e.minz) / 2 + 30;
    this.around(cx, cz, r, (i) => {
      if (this.comp[i] !== this.main || !this.walkable[i]) return;
      const x = this.x[i], z = this.z[i];
      if (x < e.minx - 30 || x > e.maxx + 30 || z < e.minz - 30 || z > e.maxz + 30) return;
      if (pointInRing(ring, x, z)) return;
      const p = nearestOnRing(ring, x, z);
      if (p.d < 28) cands.push({ node: i, d: p.d, px: p.x, pz: p.z });
    });
    cands.sort((a, b) => a.d - b.d);
    const out = [];
    for (const c of cands) {
      if (out.some((o) => Math.hypot(o.px - c.px, o.pz - c.pz) < 12)) continue;
      const dx = this.x[c.node] - c.px, dz = this.z[c.node] - c.pz, l = Math.hypot(dx, dz) || 1;
      out.push({ node: c.node, x: c.px + (dx / l) * 0.3, z: c.pz + (dz / l) * 0.3 });
      if (out.length === 3) break;
    }
    if (!out.length) {
      const n = this.nearest(cx, cz, 240);
      if (n >= 0) {
        const p = nearestOnRing(ring, this.x[n], this.z[n]);
        out.push({ node: n, x: p.x, z: p.z });
      }
    }
    this.doorCache.set(bi, out);
    return out;
  }

  route(a, b) {
    for (const it = this.search(a, b, this, Infinity); ;) {
      const r = it.next();
      if (r.done) return r.value;
    }
  }

  /**
   * route() in steps, for a caller that spreads it over frames: yields every STEP_NODES settled nodes and returns the
   * path. Keeps its own search arrays, so a route() in between doesn't disturb it; one at a time.
   */
  routing(a, b) {
    this.stepped ??= { g: new Float64Array(this.n), from: new Int32Array(this.n), stamp: new Uint32Array(this.n), closed: new Uint32Array(this.n), run: 0 };
    return this.search(a, b, this.stepped, STEP_NODES);
  }

  *search(a, b, S, every) {
    if (a === b) return [a];
    const run = ++S.run;
    const { x, z, start, adj, cost } = this, { g, from, stamp, closed } = S;
    let settled = 0;
    const bx = x[b], bz = z[b];
    const heap = [], fs = [];
    const swap = (i, j) => {
      const h = heap[i]; heap[i] = heap[j]; heap[j] = h;
      const f = fs[i]; fs[i] = fs[j]; fs[j] = f;
    };
    const push = (i, f) => {
      heap.push(i); fs.push(f);
      let k = heap.length - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (fs[p] <= fs[k]) break;
        swap(p, k);
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const li = heap.pop(), lf = fs.pop();
      if (heap.length) {
        heap[0] = li; fs[0] = lf;
        let k = 0;
        for (;;) {
          const l = k * 2 + 1, r = l + 1;
          let m = k;
          if (l < heap.length && fs[l] < fs[m]) m = l;
          if (r < heap.length && fs[r] < fs[m]) m = r;
          if (m === k) break;
          swap(m, k);
          k = m;
        }
      }
      return top;
    };
    stamp[a] = run; g[a] = 0; from[a] = -1;
    push(a, Math.hypot(x[a] - bx, z[a] - bz));
    let found = false;
    while (heap.length) {
      const u = pop();
      if (closed[u] === run) continue;
      closed[u] = run;
      if (u === b) { found = true; break; }
      if (++settled % every === 0) yield;
      for (let s = start[u]; s < start[u + 1]; s++) {
        const v = adj[s];
        if (closed[v] === run) continue;
        const ng = g[u] + cost[s];
        if (stamp[v] !== run || ng < g[v]) {
          stamp[v] = run; g[v] = ng; from[v] = u;
          push(v, ng + Math.hypot(x[v] - bx, z[v] - bz));
        }
      }
    }
    if (!found) return null;
    const out = [];
    for (let u = b; u !== -1; u = from[u]) out.push(u);
    return out.reverse();
  }

  /** A road edge too wide to walk along: pedestrians only cross it. */
  carriageway(s) {
    return this.type[s] === 2 && this.width[s] >= WIDE;
  }

  edge(a, b) {
    for (let s = this.start[a]; s < this.start[a + 1]; s++) if (this.adj[s] === b) return s;
    return -1;
  }
}
