import * as THREE from 'three';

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

function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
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

  geometry(geo) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, C = geo.attributes.color.array;
    const out = [], v = new Float32Array(27);
    let cut = 0;
    for (let i = 0; i < P.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        for (let j = 0; j < 3; j++) {
          v[k * 9 + j] = P[i + k * 3 + j];
          v[k * 9 + 3 + j] = N[i + k * 3 + j];
          v[k * 9 + 6 + j] = C[i + k * 3 + j];
        }
      }
      if (this.holds(v)) { for (let k = 0; k < 27; k++) out.push(v[k]); continue; }
      cut++;
      const minx = Math.min(v[0], v[9], v[18]), maxx = Math.max(v[0], v[9], v[18]), miny = Math.min(v[2], v[11], v[20]), maxy = Math.max(v[2], v[11], v[20]);
      for (const T of this.tris) {
        if (T.maxx < minx || T.minx > maxx || T.maxy < miny || T.miny > maxy) continue;
        let poly = [v.slice(0, 9), v.slice(9, 18), v.slice(18, 27)];
        for (let e = 0; e < 4 && poly.length > 2; e++) {
          const A = T.p[e], B = T.p[(e + 1) % 3], side = e < 3 ? (q) => (B.x - A.x) * (q[2] - A.y) - (B.y - A.y) * (q[0] - A.x) : (q) => this.top - q[1];
          if (e === 3 && !Number.isFinite(this.top)) break;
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
        for (let k = 1; k + 1 < poly.length; k++) for (const q of [poly[0], poly[k], poly[k + 1]]) for (let j = 0; j < 9; j++) out.push(q[j]);
      }
    }
    if (!cut) return geo;
    const n = out.length / 9, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { pos[i * 3 + j] = out[i * 9 + j]; nor[i * 3 + j] = out[i * 9 + 3 + j]; col[i * 3 + j] = out[i * 9 + 6 + j]; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.dispose();
    return g;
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
