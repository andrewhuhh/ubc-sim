import { currentOwner, owned } from './owner.js';

export const SOLID = 1, TOP = 2, RAY = 4, WALL = 8, MESH = 16, BRUSH = 32;
export const ARCH = SOLID | TOP | RAY, POST = SOLID | RAY, RIM = TOP | RAY;
export const STEP_UP = 0.6, BIKE_STEP = 0.3;
/** Box colliders push walkers out with their corners rounded this much, so sliding along a wall slips past jambs and corners. */
const ROUND = 0.15;

const CELL = 8, OFF = 2048, SHIFT = 5, BLOCK = 1 << SHIFT, MASK = BLOCK - 1;

/**
 * The grid's cells, each the list of shapes overlapping a CELL m square, held in BLOCK x BLOCK blocks that a Map finds.
 * A Map of every cell rebuilt its whole table, several ms of one frame, whenever streamed shapes added cells past its
 * capacity; the blocks' Map stays a few hundred entries and a block never grows. `values()` lists the cells.
 */
class Cells {
  constructor() {
    this.blocks = new Map();
  }

  get(ix, iz) {
    const a = ix + OFF, b = iz + OFF, block = this.blocks.get((a >> SHIFT) * 65536 + (b >> SHIFT));
    return block && block[(a & MASK) * BLOCK + (b & MASK)];
  }

  make(ix, iz) {
    const a = ix + OFF, b = iz + OFF, k = (a >> SHIFT) * 65536 + (b >> SHIFT), i = (a & MASK) * BLOCK + (b & MASK);
    let block = this.blocks.get(k);
    if (!block) this.blocks.set(k, (block = new Array(BLOCK * BLOCK).fill(null)));
    return (block[i] ??= []);
  }

  drop(ix, iz) {
    const a = ix + OFF, b = iz + OFF;
    this.blocks.get((a >> SHIFT) * 65536 + (b >> SHIFT))[(a & MASK) * BLOCK + (b & MASK)] = null;
  }

  *values() {
    for (const block of this.blocks.values()) for (const cell of block) if (cell) yield cell;
  }
}

export class Colliders {
  constructor() {
    this.cells = new Cells();
    this.groups = new Map();
    this.count = 0;
    this.stamp = 0;
    this.buf = [];
    this.n = 0;
    this.hit = { shape: null, nx: 0, ny: 0, nz: 0, t: 1 };
    /** While set, every query sees only this group's shapes (a residence realm's room). */
    this.scope = null;
  }

  box(x, z, hx, hz, y0, y1, f = ARCH, group = null) {
    return this.obb(x, z, 1, 0, hx, hz, y0, y1, f, group);
  }

  obb(x, z, ux, uz, hx, hz, y0, y1, f = ARCH, group = null) {
    const l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    const ex = Math.abs(ux) * hx + Math.abs(uz) * hz, ez = Math.abs(uz) * hx + Math.abs(ux) * hz;
    return this.add({ k: 0, x, z, ux, uz, hx, hz, r: 0, y0, y1, f, minx: x - ex, minz: z - ez, maxx: x + ex, maxz: z + ez, s: 0, d: null }, group);
  }

  roof(x, z, ux, uz, hx, hz, y0, p, group = null) {
    let y1 = Infinity;
    for (let i = 0; i < p.length; i += 3) y1 = Math.min(y1, p[i + 2] + Math.abs(p[i]) * hx + Math.abs(p[i + 1]) * hz);
    const s = this.obb(x, z, ux, uz, hx, hz, y0, y1, ARCH, group);
    s.k = 2;
    s.p = p;
    return s;
  }

  surf(s, lx, lz) {
    const p = s.p;
    let h = s.y1;
    for (let i = 0; i < p.length; i += 3) h = Math.min(h, p[i] * lx + p[i + 1] * lz + p[i + 2]);
    return h;
  }

  topAt(s, x, z) {
    if (s.k !== 2) return s.y1;
    const dx = x - s.x, dz = z - s.z;
    return this.surf(s, dx * s.ux + dz * s.uz, dz * s.ux - dx * s.uz);
  }

  normalAt(x, z, y, out) {
    const n = this.gather(x, z, x, z, TOP), buf = this.buf;
    for (let i = 0; i < n; i++) {
      const s = buf[i];
      if (s.k !== 2 || !this.inside(s, x, z)) continue;
      const dx = x - s.x, dz = z - s.z, lx = dx * s.ux + dz * s.uz, lz = dz * s.ux - dx * s.uz, p = s.p;
      let best = Infinity, j = -1;
      for (let k = 0; k < p.length; k += 3) {
        const h = p[k] * lx + p[k + 1] * lz + p[k + 2];
        if (h < best) { best = h; j = k; }
      }
      if (j < 0 || Math.abs(best - y) > 0.05) continue;
      return out.set(-p[j] * s.ux + p[j + 1] * s.uz, 1, -p[j] * s.uz - p[j + 1] * s.ux).normalize();
    }
    return null;
  }

  cyl(x, z, r, y0, y1, f = POST, group = null) {
    return this.add({ k: 1, x, z, ux: 1, uz: 0, hx: r, hz: r, r, y0, y1, f, minx: x - r, minz: z - r, maxx: x + r, maxz: z + r, s: 0, d: null }, group);
  }

  add(s, group = null) {
    const o = currentOwner();
    if (o) {
      group ??= o.key;
      owned(o, 'colliders', () => this.remove(group), group);
    }
    s.g = group;
    for (let ix = Math.floor(s.minx / CELL); ix <= Math.floor(s.maxx / CELL); ix++) {
      for (let iz = Math.floor(s.minz / CELL); iz <= Math.floor(s.maxz / CELL); iz++) {
        this.cells.make(ix, iz).push(s);
      }
    }
    if (group != null) {
      let g = this.groups.get(group);
      if (!g) this.groups.set(group, (g = []));
      g.push(s);
    }
    this.count++;
    return s;
  }

  move(s, x, z, ux, uz, y0, y1) {
    this.cellsOf(s, false);
    const ex = Math.abs(ux) * s.hx + Math.abs(uz) * s.hz, ez = Math.abs(uz) * s.hx + Math.abs(ux) * s.hz;
    s.x = x;
    s.z = z;
    s.ux = ux;
    s.uz = uz;
    s.y0 = y0;
    s.y1 = y1;
    s.minx = x - ex;
    s.maxx = x + ex;
    s.minz = z - ez;
    s.maxz = z + ez;
    this.cellsOf(s, true);
  }

  cellsOf(s, add) {
    for (let ix = Math.floor(s.minx / CELL); ix <= Math.floor(s.maxx / CELL); ix++) {
      for (let iz = Math.floor(s.minz / CELL); iz <= Math.floor(s.maxz / CELL); iz++) {
        if (add) {
          this.cells.make(ix, iz).push(s);
          continue;
        }
        const cell = this.cells.get(ix, iz);
        const i = cell ? cell.indexOf(s) : -1;
        if (i < 0) continue;
        cell[i] = cell[cell.length - 1];
        cell.pop();
      }
    }
  }

  knock(s) {
    if (s.f) [s.off, s.f] = [s.f, 0];
  }

  restore(s) {
    if (!s.f && s.off) [s.f, s.off] = [s.off, 0];
  }

  remove(group) {
    const list = this.groups.get(group);
    if (!list) return;
    this.groups.delete(group);
    for (const s of list) {
      for (let ix = Math.floor(s.minx / CELL); ix <= Math.floor(s.maxx / CELL); ix++) {
        for (let iz = Math.floor(s.minz / CELL); iz <= Math.floor(s.maxz / CELL); iz++) {
          const cell = this.cells.get(ix, iz);
          const i = cell ? cell.indexOf(s) : -1;
          if (i < 0) continue;
          cell[i] = cell[cell.length - 1];
          cell.pop();
          if (!cell.length) this.cells.drop(ix, iz);
        }
      }
      this.count--;
    }
  }

  gather(x0, z0, x1, z1, mask) {
    const s = ++this.stamp, buf = this.buf;
    let n = 0;
    for (let ix = Math.floor(x0 / CELL), ix1 = Math.floor(x1 / CELL); ix <= ix1; ix++) {
      for (let iz = Math.floor(z0 / CELL), iz1 = Math.floor(z1 / CELL); iz <= iz1; iz++) {
        const cell = this.cells.get(ix, iz);
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const c = cell[i];
          if (c.s === s || !(c.f & mask)) continue;
          c.s = s;
          if (this.scope !== null && c.g !== this.scope) continue;
          if (c.maxx < x0 || c.minx > x1 || c.maxz < z0 || c.minz > z1) continue;
          buf[n++] = c;
        }
      }
    }
    this.n = n;
    return n;
  }

  query(x0, z0, x1, z1, fn, mask = SOLID | TOP | RAY) {
    const n = this.gather(x0, z0, x1, z1, mask);
    for (let i = 0; i < n; i++) fn(this.buf[i]);
    return n;
  }

  inside(s, x, z, pad = 0) {
    const dx = x - s.x, dz = z - s.z;
    if (s.k === 1) return dx * dx + dz * dz < (s.r + pad) * (s.r + pad);
    return Math.abs(dx * s.ux + dz * s.uz) < s.hx + pad && Math.abs(dz * s.ux - dx * s.uz) < s.hz + pad;
  }

  top(x, z, y, h = -Infinity) {
    const n = this.gather(x, z, x, z, TOP), buf = this.buf;
    for (let i = 0; i < n; i++) {
      const s = buf[i];
      const t = s.k === 2 ? this.topAt(s, x, z) : s.y1;
      if (t <= y + STEP_UP && t > h && t > s.y0 && this.inside(s, x, z)) h = t;
    }
    return h;
  }

  /** The lowest bottom at or above y of a walkable top over (x, z): roofs, canopies and decks are solid from below too. A
   * sloped roof shape has a bottom only where its surface stands above it (a triangle's box is empty past its edges). */
  under(x, z, y, c = Infinity) {
    const n = this.gather(x, z, x, z, TOP), buf = this.buf;
    for (let i = 0; i < n; i++) {
      const s = buf[i];
      if (s.y0 >= y && s.y0 < c && this.inside(s, x, z) && (s.k !== 2 || this.topAt(s, x, z) > s.y0)) c = s.y0;
    }
    return c;
  }

  resolve(pos, r, height, pass = null) {
    const n = this.gather(pos.x - r, pos.z - r, pos.x + r, pos.z + r, SOLID), buf = this.buf;
    const step = r >= 0.45 ? BIKE_STEP : STEP_UP;
    let hit = null;
    for (let i = 0; i < n; i++) {
      const s = buf[i];
      if (pos.y >= s.y1 - (s.f & WALL ? 0.05 : step) || pos.y + height <= s.y0) continue;
      const dx = pos.x - s.x, dz = pos.z - s.z;
      let nx, nz;
      if (s.k === 1) {
        const R = s.r + r, d2 = dx * dx + dz * dz;
        if (d2 >= R * R || (pass && s.c && pass(s))) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-6) { nx = 1; nz = 0; } else { nx = dx / d; nz = dz / d; }
        pos.x = s.x + nx * R;
        pos.z = s.z + nz * R;
      } else {
        let lx = dx * s.ux + dz * s.uz, lz = dz * s.ux - dx * s.uz;
        if (Math.abs(lx) >= s.hx + r || Math.abs(lz) >= s.hz + r) continue;
        const ro = Math.min(ROUND, s.hx, s.hz), hx = s.hx - ro, hz = s.hz - ro, rr = r + ro;
        const cx = Math.max(-hx, Math.min(hx, lx)), cz = Math.max(-hz, Math.min(hz, lz));
        if (s.k === 2) {
          const top = this.surf(s, Math.max(-s.hx, Math.min(s.hx, lx)), Math.max(-s.hz, Math.min(s.hz, lz)));
          if (top <= s.y0 || pos.y >= top - step) continue;
        }
        const ex = lx - cx, ez = lz - cz, d2 = ex * ex + ez * ez;
        let ax, az;
        if (d2 > 1e-12) {
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2);
          ax = ex / d;
          az = ez / d;
          lx = cx + ax * rr;
          lz = cz + az * rr;
        } else if (s.hx - Math.abs(lx) < s.hz - Math.abs(lz)) {
          ax = lx < 0 ? -1 : 1;
          az = 0;
          lx = ax * (s.hx + r);
        } else {
          ax = 0;
          az = lz < 0 ? -1 : 1;
          lz = az * (s.hz + r);
        }
        if (pass && s.c && pass(s)) continue;
        pos.x = s.x + lx * s.ux - lz * s.uz;
        pos.z = s.z + lx * s.uz + lz * s.ux;
        nx = ax * s.ux - az * s.uz;
        nz = ax * s.uz + az * s.ux;
      }
      hit = this.hit;
      hit.shape = s;
      hit.nx = nx;
      hit.ny = 0;
      hit.nz = nz;
      hit.t = 0;
    }
    return hit;
  }

  test(s, ax, ay, az, dx, dy, dz, best) {
    let t0 = 0, t1 = best, nx = 0, ny = 0, nz = 0;
    if (Math.abs(dy) < 1e-9) {
      if (ay < s.y0 || ay > s.y1) return best;
    } else {
      let a = (s.y0 - ay) / dy, b = (s.y1 - ay) / dy, sy = -1;
      if (a > b) { const t = a; a = b; b = t; sy = 1; }
      if (a > t0) { t0 = a; ny = sy; }
      if (b < t1) t1 = b;
      if (t0 > t1) return best;
    }
    const ox = ax - s.x, oz = az - s.z;
    if (s.k === 1) {
      const A = dx * dx + dz * dz, B = ox * dx + oz * dz, C = ox * ox + oz * oz - s.r * s.r;
      if (C > 0) {
        if (A < 1e-12) return best;
        const disc = B * B - A * C;
        if (disc < 0) return best;
        const q = Math.sqrt(disc), e = (-B - q) / A, l = (-B + q) / A;
        if (e > t0) {
          t0 = e;
          ny = 0;
          nx = (ox + dx * e) / s.r;
          nz = (oz + dz * e) / s.r;
        }
        if (l < t1) t1 = l;
        if (t0 > t1) return best;
      }
    } else {
      const lx = ox * s.ux + oz * s.uz, lz = oz * s.ux - ox * s.uz;
      const vx = dx * s.ux + dz * s.uz, vz = dz * s.ux - dx * s.uz;
      let px = 0, pz = 0;
      if (Math.abs(vx) < 1e-9) {
        if (lx < -s.hx || lx > s.hx) return best;
      } else {
        let a = (-s.hx - lx) / vx, b = (s.hx - lx) / vx, sx = -1;
        if (a > b) { const t = a; a = b; b = t; sx = 1; }
        if (a > t0) { t0 = a; px = sx; pz = 0; ny = 0; }
        if (b < t1) t1 = b;
        if (t0 > t1) return best;
      }
      if (Math.abs(vz) < 1e-9) {
        if (lz < -s.hz || lz > s.hz) return best;
      } else {
        let a = (-s.hz - lz) / vz, b = (s.hz - lz) / vz, sz = -1;
        if (a > b) { const t = a; a = b; b = t; sz = 1; }
        if (a > t0) { t0 = a; px = 0; pz = sz; ny = 0; }
        if (b < t1) t1 = b;
        if (t0 > t1) return best;
      }
      if (s.k === 2) {
        const p = s.p;
        for (let i = 0; i < p.length; i += 3) {
          const f0 = ay - p[i] * lx - p[i + 1] * lz - p[i + 2], f1 = dy - p[i] * vx - p[i + 1] * vz;
          if (Math.abs(f1) < 1e-12) {
            if (f0 > 0) return best;
            continue;
          }
          const t = -f0 / f1;
          if (f1 > 0) { if (t < t1) t1 = t; } else if (t > t0) { t0 = t; px = -p[i]; pz = -p[i + 1]; ny = 1; }
          if (t0 > t1) return best;
        }
      }
      nx = px * s.ux - pz * s.uz;
      nz = px * s.uz + pz * s.ux;
      if (ny === 1 && s.k === 2) {
        const l = Math.hypot(nx, 1, nz);
        nx /= l;
        ny = 1 / l;
        nz /= l;
      }
    }
    if (t0 >= best) return best;
    if (nx === 0 && ny === 0 && nz === 0) {
      const l = Math.hypot(dx, dy, dz) || 1;
      nx = -dx / l;
      ny = -dy / l;
      nz = -dz / l;
    }
    const h = this.hit;
    h.shape = s;
    h.nx = nx;
    h.ny = ny;
    h.nz = nz;
    h.t = t0;
    return t0;
  }

  ray(a, b, mask = RAY, skip = 0) {
    const ax = a.x, ay = a.y, az = a.z, dx = b.x - ax, dy = b.y - ay, dz = b.z - az;
    const s = ++this.stamp, adx = Math.abs(dx), adz = Math.abs(dz);
    let best = 1;
    this.hit.shape = null;
    this.hit.t = 1;
    let ix = Math.floor(ax / CELL), iz = Math.floor(az / CELL);
    const ex = Math.floor(b.x / CELL), ez = Math.floor(b.z / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = adx > 1e-9 ? CELL / adx : Infinity, tdz = adz > 1e-9 ? CELL / adz : Infinity;
    let tx = adx > 1e-9 ? (sx > 0 ? (ix + 1) * CELL - ax : ax - ix * CELL) / adx : Infinity;
    let tz = adz > 1e-9 ? (sz > 0 ? (iz + 1) * CELL - az : az - iz * CELL) / adz : Infinity;
    for (let guard = 0; guard < 2048; guard++) {
      const cell = this.cells.get(ix, iz);
      if (cell) {
        for (let i = 0; i < cell.length; i++) {
          const c = cell[i];
          if (c.s === s || !(c.f & mask) || c.f & skip) continue;
          c.s = s;
          if (this.scope !== null && c.g !== this.scope) continue;
          best = this.test(c, ax, ay, az, dx, dy, dz, best);
        }
      }
      if (ix === ex && iz === ez) break;
      const next = Math.min(tx, tz);
      if (next >= best || next > 1) break;
      if (tx < tz) { ix += sx; tx += tdx; } else { iz += sz; tz += tdz; }
    }
    return best;
  }
}

export const colliders = new Colliders();
