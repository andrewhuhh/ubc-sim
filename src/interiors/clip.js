import * as THREE from 'three';

// Units of work between the cutting steps' yields (Clip.into, cutOut): a triangle kept whole counts 1, a polygon vertex
// clipped against one edge CLIP_VERTEX.
const CLIP_STEP = 1024, CLIP_VERTEX = 8;

// Keeps an interior inside its building: geometry is cut to the footprint pulled in a few centimetres and to just under
// the roof, so nothing a layout draws can poke out through the shell or sit in the shell's wall plane (floor slab
// edges, fronts, partitions laid out on the footprint's bounding frame), and wall colliders are trimmed to the footprint. Rings are flat
// [s, t, ...] lists, counter-clockwise (positive area), in the interior's local frame.

export function inRing(r, s, t) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const si = r[i], ti = r[i + 1], sj = r[j], tj = r[j + 1];
    if ((ti > t) !== (tj > t) && s < ((sj - si) * (t - ti)) / (tj - ti) + si) c = !c;
  }
  return c;
}

/** The ring moved inward by d (mitred corners, capped at three times d on sharp ones). */
export function insetRing(r, d) {
  const n = r.length / 2, out = [];
  for (let k = 0; k < n; k++) {
    const p = ((k - 1 + n) % n) * 2, c = k * 2, q = ((k + 1) % n) * 2;
    const l1 = Math.hypot(r[c] - r[p], r[c + 1] - r[p + 1]) || 1, l2 = Math.hypot(r[q] - r[c], r[q + 1] - r[c + 1]) || 1;
    const n1s = -(r[c + 1] - r[p + 1]) / l1, n1t = (r[c] - r[p]) / l1, n2s = -(r[q + 1] - r[c + 1]) / l2, n2t = (r[q] - r[c]) / l2;
    const k1 = Math.max(1 + n1s * n2s + n1t * n2t, 2 / 9), f = d / k1;
    out.push(r[c] + (n1s + n2s) * f, r[c + 1] + (n1t + n2t) * f);
  }
  return out;
}

const signedArea = (r) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
};

/**
 * The outline of footprints that meet along shared edges (a building's OSM parts): each ring takes the corners of the
 * others that lie on its edges (within 0.15 m), edges walked both ways cancel, and what is left is chained into one
 * ring with straight runs merged. Works on flat [x, z, ...] or [s, t, ...] rings of either winding; the result winds
 * like a positive-area ring. The parts must not overlap.
 */
export function joinRings(...rings) {
  const pts = [], at = (p) => {
    let i = pts.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.05);
    if (i < 0) i = pts.push(p) - 1;
    return i;
  };
  const loops = rings.map((r) => {
    const l = [];
    for (let i = 0; i < r.length; i += 2) l.push([r[i], r[i + 1]]);
    return signedArea(l) < 0 ? l.reverse() : l;
  }).map((l) => l.map(at));
  const edges = new Map(), add = (a, b) => edges.set(a + ',' + b, [a, b]);
  for (const l of loops) {
    for (let k = 0; k < l.length; k++) {
      const a = pts[l[k]], b = pts[l[(k + 1) % l.length]], dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
      const on = [];
      pts.forEach((p, i) => {
        if (i === l[k] || i === l[(k + 1) % l.length]) return;
        const f = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2;
        if (f > 0 && f < 1 && Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / Math.sqrt(len2) < 0.15) on.push([f, i]);
      });
      const run = [l[k], ...on.sort((p, q) => p[0] - q[0]).map((o) => o[1]), l[(k + 1) % l.length]];
      for (let j = 0; j + 1 < run.length; j++) add(run[j], run[j + 1]);
    }
  }
  for (const [k, [a, b]] of [...edges]) if (edges.has(b + ',' + a)) { edges.delete(k); edges.delete(b + ',' + a); }
  const next = new Map();
  for (const [a, b] of edges.values()) next.set(a, [...(next.get(a) || []), b]);
  let best = [];
  while (next.size) {
    const [start] = next.keys(), ring = [];
    for (let i = start; next.has(i);) {
      ring.push(pts[i]);
      const out = next.get(i), j = out.shift();
      if (!out.length) next.delete(i);
      i = j;
    }
    if (Math.abs(signedArea(ring)) > Math.abs(signedArea(best))) best = ring;
  }
  for (let again = true; again && best.length > 3;) {
    again = false;
    for (let k = 0; k < best.length; k++) {
      const p = best[(k + best.length - 1) % best.length], q = best[k], r = best[(k + 1) % best.length];
      const ux = q[0] - p[0], uz = q[1] - p[1], vx = r[0] - q[0], vz = r[1] - q[1];
      if (Math.abs(ux * vz - uz * vx) < 0.02 * Math.hypot(ux, uz) * Math.hypot(vx, vz)) {
        best.splice(k, 1);
        again = true;
        break;
      }
    }
  }
  return best.flat();
}

export function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

/**
 * A merged position/normal/colour geometry (non-indexed) less what stands over the convex ring q ([s, t, ...], either
 * winding) in plan, in steps: each triangle across it is split along its edges and the pieces outside kept. geo itself
 * when nothing of it is over q.
 */
export function* cutOut(geo, q) {
  const n = q.length / 2, P = geo.attributes.position.array, N = geo.attributes.normal.array, C = geo.attributes.color.array;
  let area = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
    area += q[j] * q[i + 1] - q[i] * q[j + 1];
    x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]);
  }
  const over = [];
  for (let i = 0; i < P.length; i += 9) {
    if (i && i % (9 * 4096) === 0) yield;
    if (Math.max(P[i], P[i + 3], P[i + 6]) <= x0 || Math.min(P[i], P[i + 3], P[i + 6]) >= x1) continue;
    if (Math.max(P[i + 2], P[i + 5], P[i + 8]) <= y0 || Math.min(P[i + 2], P[i + 5], P[i + 8]) >= y1) continue;
    over.push(i);
  }
  if (!over.length) return geo;
  const w = area < 0 ? -1 : 1, out = [];
  let hit = false, work = 0;
  const emit = (poly) => {
    for (let k = 1; k + 1 < poly.length; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) out.push(...v);
  };
  for (const i of over) {
    if (work >= CLIP_STEP) {
      work = 0;
      yield;
    }
    let rest = [0, 1, 2].map((k) => [P[i + k * 3], P[i + k * 3 + 1], P[i + k * 3 + 2], N[i + k * 3], N[i + k * 3 + 1], N[i + k * 3 + 2], C[i + k * 3], C[i + k * 3 + 1], C[i + k * 3 + 2]]);
    for (let e = 0; e < n && rest.length > 2; e++) {
      const ax = q[e * 2], ay = q[e * 2 + 1], bx = q[((e + 1) % n) * 2], by = q[((e + 1) % n) * 2 + 1];
      const side = (v) => w * ((bx - ax) * (v[2] - ay) - (by - ay) * (v[0] - ax));
      const inner = [], outer = [];
      work += CLIP_VERTEX * rest.length;
      for (let k = 0; k < rest.length; k++) {
        const a = rest[k], b = rest[(k + 1) % rest.length], sa = side(a), sb = side(b);
        (sa >= 0 ? inner : outer).push(a);
        if ((sa >= 0) !== (sb >= 0)) {
          const f = sa / (sa - sb), m = a.map((x, j) => x + (b[j] - x) * f);
          inner.push(m);
          outer.push(m);
        }
      }
      if (outer.length > 2) emit(outer);
      rest = inner;
    }
    if (rest.length > 2) hit = true;
  }
  if (!hit) return geo;
  yield;
  const skip = new Set(over), m = out.length / 9, size = (P.length / 9 - over.length) * 9 + m * 3;
  const pos = new Float32Array(size), nor = new Float32Array(size), col = new Float32Array(size);
  let o = 0, run = -1;
  const flush = (end) => {
    if (run < 0) return;
    pos.set(P.subarray(run, end), o); nor.set(N.subarray(run, end), o); col.set(C.subarray(run, end), o);
    o += end - run;
    run = -1;
  };
  for (let i = 0; i < P.length; i += 9) {
    if (skip.has(i)) flush(i);
    else if (run < 0) run = i;
  }
  flush(P.length);
  for (let k = 0; k < out.length; k += 9, o += 3) {
    pos[o] = out[k]; pos[o + 1] = out[k + 1]; pos[o + 2] = out[k + 2];
    nor[o] = out[k + 3]; nor[o + 1] = out[k + 4]; nor[o + 2] = out[k + 5];
    col[o] = out[k + 6]; col[o + 1] = out[k + 7]; col[o + 2] = out[k + 8];
  }
  yield;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Cutting a merged position/normal/colour geometry (non-indexed) to a ring. */
export class Clip {
  constructor(ring, top = Infinity) {
    this.r = ring;
    this.top = top;
    const pts = [];
    for (let i = 0; i < ring.length; i += 2) pts.push(new THREE.Vector2(ring[i], ring[i + 1]));
    this.tris = THREE.ShapeUtils.triangulateShape(pts, []).map((tri) => {
      let [a, b, c] = tri.map((i) => pts[i]);
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0) [b, c] = [c, b];
      return { p: [a, b, c], minx: Math.min(a.x, b.x, c.x), maxx: Math.max(a.x, b.x, c.x), miny: Math.min(a.y, b.y, c.y), maxy: Math.max(a.y, b.y, c.y) };
    });
  }

  /** Whether the s,t triangle lies wholly inside the ring (its corners inside and no ring edge across it). */
  holds(v) {
    const r = this.r;
    for (let k = 0; k < 3; k++) if (v[k * 9 + 1] > this.top || !inRing(r, v[k * 9], v[k * 9 + 2])) return false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      for (let k = 0; k < 3; k++) {
        const a = k * 9, b = ((k + 1) % 3) * 9;
        if (crosses(r[j], r[j + 1], r[i], r[i + 1], v[a], v[a + 2], v[b], v[b + 2])) return false;
      }
    }
    return true;
  }

  /**
   * A coarse grid over the ring: 2 for cells wholly inside it, 1 where an edge passes (or might), 0 outside. A triangle
   * whose cells are all 2 lies inside, the same answer holds() gives, without walking the ring.
   */
  grid() {
    if (this.cells) return this.cells;
    for (const it = this.gridding(); !it.next().done; );
    return this.cells;
  }

  /** grid() in steps: yields every few rows of cells. */
  *gridding() {
    if (this.cells) return;
    const r = this.r;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]);
      y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]);
    }
    const size = Math.max(0.25, Math.max(x1 - x0, y1 - y0) / 128), nx = Math.ceil((x1 - x0) / size) + 1, ny = Math.ceil((y1 - y0) / size) + 1;
    const c = new Uint8Array(nx * ny);
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const a0 = Math.max(0, Math.floor((Math.min(r[i], r[j]) - x0) / size) - 1), a1 = Math.min(nx - 1, Math.floor((Math.max(r[i], r[j]) - x0) / size) + 1);
      const b0 = Math.max(0, Math.floor((Math.min(r[i + 1], r[j + 1]) - y0) / size) - 1), b1 = Math.min(ny - 1, Math.floor((Math.max(r[i + 1], r[j + 1]) - y0) / size) + 1);
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) c[b * nx + a] = 1;
    }
    for (let b = 0; b < ny; b++) {
      for (let a = 0; a < nx; a++) if (!c[b * nx + a] && inRing(r, x0 + (a + 0.5) * size, y0 + (b + 0.5) * size)) c[b * nx + a] = 2;
      if (this.cells) return;
      yield;
    }
    this.cells = { c, x0, y0, size, nx, ny };
  }

  /** Whether triangle i of P (positions, 9 floats a triangle) is under the top and over cells wholly inside the ring. */
  inside(P, i) {
    if (P[i + 1] > this.top || P[i + 4] > this.top || P[i + 7] > this.top) return false;
    const { c, x0, y0, size, nx, ny } = this.grid();
    const a0 = Math.floor((Math.min(P[i], P[i + 3], P[i + 6]) - x0) / size), a1 = Math.floor((Math.max(P[i], P[i + 3], P[i + 6]) - x0) / size);
    const b0 = Math.floor((Math.min(P[i + 2], P[i + 5], P[i + 8]) - y0) / size), b1 = Math.floor((Math.max(P[i + 2], P[i + 5], P[i + 8]) - y0) / size);
    if (a0 < 0 || b0 < 0 || a1 >= nx || b1 >= ny || (a1 - a0 + 1) * (b1 - b0 + 1) > 64) return false;
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) if (c[b * nx + a] !== 2) return false;
    return true;
  }

  geometry(geo) {
    const it = this.cutting(geo);
    for (;;) {
      const r = it.next();
      if (r.done) return r.value;
    }
  }

  /** geometry() in steps: yields every few thousand triangles. Returns the cut geometry (geo itself when nothing was cut). */
  *cutting(geo) {
    const P = geo.attributes.position.array;
    let pos = new Float32Array(P.length), nor = new Float32Array(P.length), col = new Float32Array(P.length);
    const out = {
      o: 0,
      get pos() { return pos; },
      get nor() { return nor; },
      get col() { return col; },
      room(n) {
        if (this.o + n <= pos.length) return;
        const size = Math.max(pos.length * 2, this.o + n);
        for (const [k, a] of [['pos', pos], ['nor', nor], ['col', col]]) {
          const b = new Float32Array(size);
          b.set(a.subarray(0, this.o));
          if (k === 'pos') pos = b;
          else if (k === 'nor') nor = b;
          else col = b;
        }
      },
    };
    const cut = yield* this.into(geo, out);
    const o = out.o;
    if (!cut) {
      pos = nor = col = null;
      return geo;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, o), 3));
    yield;
    g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, o), 3));
    yield;
    g.setAttribute('color', new THREE.BufferAttribute(col.slice(0, o), 3));
    pos = nor = col = null;
    geo.dispose();
    return g;
  }

  /**
   * Writes geo's triangles, cut to the ring and the top, to out: out.room(n) makes room for n more floats at out.o in
   * out.pos, out.nor and out.col (it may swap them), and out.o moves past what was written. Yields every CLIP_STEP units
   * of work (a triangle kept whole counts 1, a ring walk or a piece of the ring a triangle is clipped against counts
   * what it visits), so a step costs about the same whether the triangles are kept or cut. Returns how many triangles were cut.
   */
  *into(geo, out) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, C = geo.attributes.color.array;
    const v = new Float32Array(27);
    let cut = 0, work = 0;
    for (let i = 0; i < P.length; i += 9) {
      if (work >= CLIP_STEP) {
        work = 0;
        yield;
      }
      work++;
      const fast = this.inside(P, i);
      if (!fast) {
        work += this.r.length;
        for (let k = 0; k < 3; k++) {
          for (let j = 0; j < 3; j++) {
            v[k * 9 + j] = P[i + k * 3 + j];
            v[k * 9 + 3 + j] = N[i + k * 3 + j];
            v[k * 9 + 6 + j] = C[i + k * 3 + j];
          }
        }
      }
      if (fast || this.holds(v)) {
        out.room(9);
        const pos = out.pos, nor = out.nor, col = out.col, o = out.o;
        for (let k = 0; k < 9; k++) {
          pos[o + k] = P[i + k];
          nor[o + k] = N[i + k];
          col[o + k] = C[i + k];
        }
        out.o += 9;
        continue;
      }
      cut++;
      const minx = Math.min(v[0], v[9], v[18]), maxx = Math.max(v[0], v[9], v[18]), miny = Math.min(v[2], v[11], v[20]), maxy = Math.max(v[2], v[11], v[20]);
      work += this.tris.length;
      for (const T of this.tris) {
        if (T.maxx < minx || T.minx > maxx || T.maxy < miny || T.miny > maxy) continue;
        let poly = [v.slice(0, 9), v.slice(9, 18), v.slice(18, 27)];
        for (let e = 0; e < 4 && poly.length > 2; e++) {
          const A = T.p[e], B = T.p[(e + 1) % 3], side = e < 3 ? (q) => (B.x - A.x) * (q[2] - A.y) - (B.y - A.y) * (q[0] - A.x) : (q) => this.top - q[1];
          if (e === 3 && !Number.isFinite(this.top)) break;
          work += CLIP_VERTEX * poly.length;
          const next = [];
          for (let k = 0; k < poly.length; k++) {
            const p = poly[k], q = poly[(k + 1) % poly.length], sp = side(p), sq = side(q);
            if (sp >= 0) next.push(p);
            if ((sp >= 0) !== (sq >= 0)) {
              const f = sp / (sp - sq), m = new Float32Array(9);
              for (let j = 0; j < 9; j++) m[j] = p[j] + (q[j] - p[j]) * f;
              next.push(m);
            }
          }
          poly = next;
        }
        for (let k = 1; k + 1 < poly.length; k++) {
          out.room(9);
          const pos = out.pos, nor = out.nor, col = out.col;
          for (const q of [poly[0], poly[k], poly[k + 1]]) {
            const o = out.o;
            for (let j = 0; j < 3; j++) {
              pos[o + j] = q[j];
              nor[o + j] = q[3 + j];
              col[o + j] = q[6 + j];
            }
            out.o += 3;
          }
        }
      }
    }
    return cut;
  }

  /**
   * The stretches of a box's long axis inside the ring, as [u0, u1] within [-half, half]: the box centred at (s, t)
   * with unit axis (us, ut), checked along its centre line and both long faces (side apart).
   */
  spans(s, t, us, ut, half, side) {
    const lines = side > 0.05 ? [0, side * 0.95, -side * 0.95] : [0];
    let keep = [[-half, half]];
    for (const off of lines) {
      const cs = s - ut * off, ct = t + us * off, hits = [-half, half], r = this.r;
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const es = r[i] - r[j], et = r[i + 1] - r[j + 1], den = us * et - ut * es;
        if (Math.abs(den) < 1e-9) continue;
        const u = ((r[j] - cs) * et - (r[j + 1] - ct) * es) / den, w = ((r[j] - cs) * ut - (r[j + 1] - ct) * us) / den;
        if (w >= 0 && w <= 1 && u > -half && u < half) hits.push(u);
      }
      hits.sort((a, b) => a - b);
      const inside = [];
      for (let k = 0; k + 1 < hits.length; k++) {
        const m = (hits[k] + hits[k + 1]) / 2;
        if (hits[k + 1] - hits[k] > 1e-4 && inRing(r, cs + us * m, ct + ut * m)) inside.push([hits[k], hits[k + 1]]);
      }
      keep = keep.flatMap(([a, b]) => inside.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([c, d]) => d - c > 0.05));
    }
    return keep;
  }
}
