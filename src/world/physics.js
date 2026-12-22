import { heightAt, baseOf, PLINTH } from './terrain.js';
import { colliders, RAY } from './colliders.js';

export const STEP = 0.6;
/** How far inside an open building's wall a player still counts as on its threshold (outside the interior's walls). */
const THRESHOLD = 0.55;
/** An open building's roof thickness, seen from below. */
const ROOF = 0.3;
/** How far a head may already be into a ceiling and still meet it (rounding at the start of a step). */
const HEAD_SLACK = 0.02;
/** segmentBlocked samples every SEGMENT.step metres, at least SEGMENT.min and at most SEGMENT.cap times (NPC fights call it every frame). */
const SEGMENT = { step: 0.5, min: 14, cap: 64 };
const NONE = [];

export function pointInRing(r, x, z) {
  let inside = false;
  const n = r.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export class Physics {
  constructor(data) {
    this.cell = 40;
    this.grid = new Map();
    this.list = [];
    this.stamp = 0;
    this.extra = [];
    this.scoped = false;
    this.layers = this.extra;
    this.colliders = colliders;
    for (const d of data.buildings) {
      const b = this.record(d), { minx, minz, maxx, maxz } = b;
      if (d.roof) b.roof = d.roof.parts.map((r) => colliders.roof(r.x, r.z, r.ux, r.uz, r.hx, r.hz, baseOf(d) + r.y0 - 0.05, r.p.map((v, i) => (i % 3 === 2 ? v + baseOf(d) : v))));
      this.list.push(b);
      for (let ix = Math.floor(minx / this.cell); ix <= Math.floor(maxx / this.cell); ix++) {
        for (let iz = Math.floor(minz / this.cell); iz <= Math.floor(maxz / this.cell); iz++) {
          const k = this.key(ix, iz);
          if (!this.grid.has(k)) this.grid.set(k, []);
          this.grid.get(k).push(b);
        }
      }
    }
    // Underground structures (data.under, the Rose Garden Parkade): no shell above ground, so they stay out of the grid
    // (no wall, roof or solid for anything on the surface); only their interior (Interiors) opens them.
    for (const d of data.under || []) this.list.push({ ...this.record(d), top: baseOf(d), m: baseOf(d), under: true });
    for (const b of this.list) if (b.src.lent) b.lent = b.src.lent.map(({ wing, p }) => ({ ...this.record({ ...wing, p }), wing: this.list.find((r) => r.src === wing) }));
  }

  /**
   * Whether (x, z) at y is space building b has lent to a neighbour's wing standing inside it (landmarks/village.js) while
   * that wing's interior is open: b's own walls, floors and solid don't hold there.
   */
  lent(b, x, z, y) {
    return !!b.lent?.some((r) => r.wing?.open && y > r.m - 0.3 && y < r.top && this.contains(r, x, z));
  }

  record(d) {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < d.p.length; i += 2) {
      minx = Math.min(minx, d.p[i]); maxx = Math.max(maxx, d.p[i]);
      minz = Math.min(minz, d.p[i + 1]); maxz = Math.max(maxz, d.p[i + 1]);
    }
    const y = baseOf(d);
    const b = { src: d, rings: [d.p, ...(d.h || [])], H: y + d.H, top: y + (d.roof ? d.roof.top : d.H), m: d.m ? y + d.m : y - PLINTH, name: d.n || null, minx, minz, maxx, maxz, s: 0, roof: null };
    // A street-level recess has its own wall outline under the first slab.
    // Keep the full footprint for roof landings, place names and the upper floors.
    if (d.recess) b.recess = { rings: [d.recess.p, ...(d.h || [])], minx, minz, maxx, maxz, top: y + d.recess.y };
    // A tower drawn back from its podium (buildings/buildings.js): above the podium's roof (ledge) only the tower is solid.
    if (d.tower) {
      const r = d.tower.p, t = { rings: [r], minx: Infinity, minz: Infinity, maxx: -Infinity, maxz: -Infinity };
      for (let i = 0; i < r.length; i += 2) {
        t.minx = Math.min(t.minx, r[i]); t.maxx = Math.max(t.maxx, r[i]);
        t.minz = Math.min(t.minz, r[i + 1]); t.maxz = Math.max(t.maxz, r[i + 1]);
      }
      b.tower = t;
      b.ledge = y + d.tower.y;
    }
    return b;
  }

  /** The building's top over (x, z): its podium's roof around a tower drawn back from the footprint, else its top. */
  topAt(b, x, z) {
    return b.tower && !this.contains(b.tower, x, z) ? b.ledge : b.top;
  }

  /**
   * Limits every query to one collider group (a realm's room) or, with null, back to the whole world: while scoped, the
   * buildings, the terrain and every extra layer but the ones passed (a hub realm's interiors) are out of reach.
   */
  scope(group, layers = NONE) {
    this.scoped = group != null;
    this.layers = this.scoped ? layers : this.extra;
    colliders.scope = group ?? null;
  }

  key(ix, iz) {
    return (ix + 1000) * 4000 + (iz + 1000);
  }

  query(x0, z0, x1, z1, fn) {
    if (this.scoped) return;
    const s = ++this.stamp;
    for (let ix = Math.floor(x0 / this.cell); ix <= Math.floor(x1 / this.cell); ix++) {
      for (let iz = Math.floor(z0 / this.cell); iz <= Math.floor(z1 / this.cell); iz++) {
        const cell = this.grid.get(this.key(ix, iz));
        if (!cell) continue;
        for (const b of cell) {
          if (b.s === s) continue;
          b.s = s;
          if (b.maxx < x0 || b.minx > x1 || b.maxz < z0 || b.minz > z1) continue;
          fn(b);
        }
      }
    }
  }

  contains(b, x, z) {
    if (x < b.minx || x > b.maxx || z < b.minz || z > b.maxz) return false;
    let inside = false;
    for (const r of b.rings) if (pointInRing(r, x, z)) inside = !inside;
    return inside;
  }

  closest(b, x, z) {
    let best = Infinity, bx = 0, bz = 0;
    for (const r of b.rings) {
      const n = r.length;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const ax = r[j], az = r[j + 1], dx = r[i] - ax, dz = r[i + 1] - az;
        const l2 = dx * dx + dz * dz || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const px = ax + t * dx, pz = az + t * dz;
        const d2 = (x - px) ** 2 + (z - pz) ** 2;
        if (d2 < best) { best = d2; bx = px; bz = pz; }
      }
    }
    return [bx, bz, best];
  }

  groundAt(x, z, y, base) {
    let h = base;
    this.query(x, z, x, z, (b) => {
      if ((b.ledge ?? b.top) > y + STEP || !this.contains(b, x, z)) return;
      const top = this.topAt(b, x, z);
      if ((!b.open || y >= top - STEP) && top <= y + STEP && top > h) h = top;
    });
    for (const e of this.layers) h = e.groundAt(x, z, y, h);
    return colliders.top(x, z, y, h);
  }

  /** The lowest underside at or above y over (x, z): a raised building's underside, interior slabs and ramps, an open building's roof, and the bottoms of walkable tops. */
  ceilingAt(x, z, y) {
    let c = Infinity;
    this.query(x, z, x, z, (b) => {
      if (!b.open) {
        if (b.m >= y && b.m < c && this.contains(b, x, z)) c = b.m;
        return;
      }
      if (b.top - ROOF < y || !this.contains(b, x, z)) return;
      const under = this.topAt(b, x, z) - ROOF;
      if (under >= y && under < c) c = under;
    });
    for (const e of this.layers) if (e.ceilingAt) c = e.ceilingAt(x, z, y, c);
    return colliders.under(x, z, y, c);
  }

  /** Holds a body of height tall under the lowest ceiling its head started below (fromY is its feet at the start of the
   * step), so slabs, roofs and decks are solid from below. Returns whether the head met one. */
  headroom(pos, fromY, tall) {
    const c = this.ceilingAt(pos.x, pos.z, fromY + tall - HEAD_SLACK);
    if (pos.y + tall <= c) return false;
    pos.y = c - tall;
    return true;
  }

  surfaceAt(b, x, z) {
    let h = this.topAt(b, x, z);
    if (b.roof) for (const s of b.roof) if (colliders.inside(s, x, z)) h = Math.max(h, colliders.topAt(s, x, z));
    return h;
  }

  roofNormal(x, z, y, out) {
    return colliders.normalAt(x, z, y, out);
  }

  waterAt(x, z) {
    for (const e of this.extra) {
      const w = e.waterAt?.(x, z);
      if (w != null) return w;
    }
    return null;
  }

  buildingAt(x, z) {
    let top = null;
    this.query(x, z, x, z, (b) => {
      if ((!top || b.H > top.H) && this.contains(b, x, z)) top = b;
    });
    return top;
  }

  nearestNamed(x, z, maxD) {
    let best = null, bestD = maxD * maxD;
    this.query(x - maxD, z - maxD, x + maxD, z + maxD, (b) => {
      if (!b.name) return;
      const d2 = this.contains(b, x, z) ? 0 : this.closest(b, x, z)[2];
      if (d2 < bestD) { bestD = d2; best = b; }
    });
    return best;
  }

  resolve(pos, r, height, pass = null) {
    let hit = null;
    const sx = pos.x, sz = pos.z;
    // A closed building pushes anyone out. An open one (its interior streamed in) keeps its outer wall, except across a
    // door, on the side the step started: whoever started outside stays out, whoever started inside on its threshold
    // stays in; further in, the interior's own walls take over. Inside an open building its interior rules, so a closed
    // neighbour whose footprint overlaps it doesn't throw the walker out to its own nearest wall.
    const host = this.openAt(sx, sz, pos.y);
    const wall = (b) => {
      if (pos.y >= b.top - STEP || pos.y + height <= b.m || this.lent(b, pos.x, pos.z, pos.y)) return false;
      if (host && !b.open && this.contains(host, pos.x, pos.z)) return false;
      const w = b.recess && pos.y < b.recess.top ? b.recess : b.tower && pos.y >= b.ledge - STEP ? b.tower : b;
      const keep = !!b.open && this.contains(w, sx, sz);
      if (keep && this.closest(w, sx, sz)[2] > THRESHOLD * THRESHOLD) return false;
      const [cx, cz, d2] = this.closest(w, pos.x, pos.z);
      const inside = this.contains(w, pos.x, pos.z);
      if (inside === keep && d2 >= r * r) return false;
      if (b.open && this.doorway(b, cx, cz, pos.y)) return false;
      const d = Math.sqrt(d2);
      if (d < 1e-6) return false;
      const k = inside === keep ? 1 : -1;
      const nx = (k * (pos.x - cx)) / d;
      const nz = (k * (pos.z - cz)) / d;
      pos.x = cx + nx * r;
      pos.z = cz + nz * r;
      hit = { b, nx, nz };
      return true;
    };
    for (let it = 0; it < 3; it++) {
      let moved = false;
      this.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r, (b) => { if (wall(b)) moved = true; });
      for (const e of this.layers) {
        const h = e.resolve(pos, r, height);
        if (h) { hit = h; moved = true; }
      }
      const c = colliders.resolve(pos, r, height, pass);
      if (c) { hit ||= c; moved = true; }
      if (!moved) break;
    }
    this.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r, (b) => { if (b.open && this.contains(b, pos.x, pos.z)) wall(b); });
    return hit;
  }

  /** The open building whose footprint holds (x, z) below its roof, or null. */
  openAt(x, z, y) {
    let hit = null;
    this.query(x, z, x, z, (b) => { if (!hit && b.open && this.contains(b, x, z) && y < this.topAt(b, x, z) - STEP) hit = b; });
    return hit;
  }

  /** Whether a point on an open building's wall lies in one of its doors (an open building keeps its outer wall); a wing's portal opens only from its floor up. */
  doorway(b, x, z, y) {
    for (const d of b.doors || []) {
      if (y < d.y + d.h && (!d.portal || y > d.y - 0.5) && Math.abs((x - d.x) * d.ex + (z - d.z) * d.ez) < d.w / 2 && Math.abs((x - d.x) * d.nx + (z - d.z) * d.nz) < 0.5) return true;
    }
    return false;
  }

  segmentBlocked(a, b, mask = RAY) {
    const steps = Math.min(SEGMENT.cap, Math.max(SEGMENT.min, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / SEGMENT.step))), near = mask ? colliders.ray(a, b, mask) : 1;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (t > near) return near;
      if (this.solidAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return Math.min(near, (i - 1) / steps);
    }
    return near;
  }

  /** The terrain's height at (x, z), lower where an open interior digs a basement into it (for a body at y, under a lid: an underground interior's roof). */
  terrainAt(x, z, y) {
    if (this.scoped) return -Infinity;
    let h = heightAt(x, z);
    for (const e of this.extra) {
      const d = e.dug?.(x, z, y);
      if (d != null && d < h) h = d;
    }
    return h;
  }

  solidAt(x, y, z) {
    if (y < this.terrainAt(x, z, y) + 0.2) return true;
    const cell = !this.scoped && this.grid.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (cell) {
      for (const bd of cell) {
        if (bd.open || y >= bd.top + 0.3 || y <= bd.m - 0.3 || bd.maxx < x || bd.minx > x || bd.maxz < z || bd.minz > z) continue;
        if (this.contains(bd.recess && y < bd.recess.top ? bd.recess : bd, x, z) && y < this.topAt(bd, x, z) + 0.3 && !this.lent(bd, x, z, y)) return true;
      }
    }
    for (const e of this.layers) if (e.blocked(x, y, z)) return true;
    return false;
  }
}
