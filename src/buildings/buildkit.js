import * as THREE from 'three';

export const UP = [0, 1, 0];
export const DOWN = [0, -1, 0];
export const WALL_ATTRS = { position: 3, normal: 3, color: 3, aWall: 2, aFacade: 4, aSeed: 2 };
export const TRIM_ATTRS = { position: 3, normal: 3, color: 3 };
export const SHINGLE_ATTRS = { position: 3, normal: 3, color: 3, aWall: 2 };

export const SOLIDS = { list: null };

/** Open parkade decks: buildings.js draws them and the parkade interior walks on the same planes. */
export const DECK = 3.0;
export const isDeck = (b) => b.k === 'parking' || b.a === 'parking';
/**
 * A parkade's decks above the building's base: the ground deck sits on the highest ground under the footprint (a plinth
 * wall below it on the low side), then one every DECK up to the roof. `ground(x, z)` is the terrain above the base.
 */
export function decks(b, ground) {
  const p = b.p, m = b.m || 0;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, lift = 0;
  for (let i = 0; i < p.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, p[i]), Math.max(x1, p[i]), Math.min(z0, p[i + 1]), Math.max(z1, p[i + 1])];
  for (let x = x0 + 1; x < x1; x += 3) for (let z = z0 + 1; z < z1; z += 3) if (inRing(p, x, z)) lift = Math.max(lift, ground(x, z) + 0.1);
  const g = Math.max(m, Math.min(lift, b.H - 1.2 - DECK)), n = Math.max(1, Math.floor((b.H - g - 1.2) / DECK));
  return { g, n, tops: Array.from({ length: n }, (_, k) => (k || g > m + 0.05 ? g + k * DECK - 0.06 : g)) };
}

function inRing(p, x, z) {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  }
  return c;
}

export function solidRing(ring, inset, thick, y0, y1) {
  const list = SOLIDS.list;
  if (!list) return;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len < 0.3) continue;
    const ux = dx / len, uz = dz / len, d = inset + thick / 2;
    list.push([(p[0] + q[0]) / 2 - uz * d, (p[1] + q[1]) / 2 + ux * d, ux, uz, len / 2 + thick / 2, thick / 2, y0, y1]);
  }
}

export function roofParts(o, [s0, s1, t0, t1], faces, y0) {
  const c = Math.cos(o.a), n = Math.sin(o.a), sc = (s0 + s1) / 2, tc = (t0 + t1) / 2, p = [];
  for (const [A, B, C] of faces) {
    const us = B[0] - A[0], ut = B[1] - A[1], uh = B[2] - A[2], vs = C[0] - A[0], vt = C[1] - A[1], vh = C[2] - A[2];
    const Ns = ut * vh - uh * vt, Nt = uh * vs - us * vh, Nh = us * vt - ut * vs;
    if (Math.abs(Nh) < 1e-9) continue;
    const a = -Ns / Nh, b = -Nt / Nh;
    p.push(a, b, A[2] - a * (A[0] - sc) - b * (A[1] - tc));
  }
  return { x: o.x + c * sc - n * tc, z: o.z + n * sc + c * tc, ux: c, uz: n, hx: (s1 - s0) / 2, hz: (t1 - t0) / 2, y0, p };
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHIFT = 15, BLOCK = 1 << SHIFT, MASK = BLOCK - 1, EDGES = 32;

/**
 * A growing list of numbers kept in Float64Array blocks of BLOCK: the first doubles up to BLOCK, then whole blocks are
 * added, so a big part never copies itself in one go as a JS array grows (milliseconds of one frame at a near cell's
 * million floats). Values read back exactly as pushed.
 */
export class Floats {
  constructor() {
    this.blocks = [];
    this.length = 0;
  }

  push(v) {
    const n = this.length, k = n >> SHIFT, i = n & MASK;
    let b = this.blocks[k];
    if (!b) this.blocks.push((b = new Float64Array(k ? BLOCK : 64)));
    else if (i === b.length) {
      const g = new Float64Array(b.length * 2);
      g.set(b);
      this.blocks[k] = b = g;
    }
    b[i] = v;
    this.length = n + 1;
  }

  get(i) {
    return this.blocks[i >> SHIFT][i & MASK];
  }

  set(i, v) {
    this.blocks[i >> SHIFT][i & MASK] = v;
  }

  /** Copies [from, to) into out (a typed array) at from. */
  copy(out, from = 0, to = this.length) {
    for (let i = from; i < to; ) {
      const k = i >> SHIFT, o = i & MASK, e = Math.min(to - i, BLOCK - o);
      out.set(this.blocks[k].subarray(o, o + e), i);
      i += e;
    }
    return out;
  }
}

export class Acc {
  constructor(spec) {
    this.spec = spec;
    this.names = Object.keys(spec);
    this.a = Object.fromEntries(this.names.map((k) => [k, new Floats()]));
  }

  vert(p, n, c, ex = this.ex) {
    const a = this.a, pos = a.position, nor = a.normal, col = a.color;
    pos.push(p[0]);
    pos.push(p[1]);
    pos.push(p[2]);
    nor.push(n[0]);
    nor.push(n[1]);
    nor.push(n[2]);
    col.push(c.r);
    col.push(c.g);
    col.push(c.b);
    let o = 0;
    for (let i = 3; i < this.names.length; i++) {
      const name = this.names[i], arr = a[name];
      for (let k = 0; k < this.spec[name]; k++) arr.push(ex ? ex[o++] : 0);
    }
  }

  tri(p0, p1, p2, n, c, e0, e1, e2) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) {
      [p1, p2] = [p2, p1];
      [e1, e2] = [e2, e1];
    }
    this.vert(p0, n, c, e0);
    this.vert(p1, n, c, e1);
    this.vert(p2, n, c, e2);
  }

  quad(p0, p1, p2, p3, n, c, e0, e1, e2, e3) {
    this.tri(p0, p1, p2, n, c, e0, e1, e2);
    this.tri(p0, p2, p3, n, c, e0, e2, e3);
  }

  lift(from, dy) {
    const p = this.a.position;
    for (let i = from + 1; i < p.length; i += 3) p.set(i, p.get(i) + dy);
  }

  arrays() {
    return Object.fromEntries(this.names.map((k) => [k, this.a[k].copy(new Float32Array(this.a[k].length))]));
  }
}

export function geometryFrom(spec, parts) {
  const g = new THREE.BufferGeometry();
  for (const [name, size] of Object.entries(spec)) {
    const total = parts.reduce((s, p) => s + p[name].length, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const p of parts) { arr.set(p[name], o); o += p[name].length; }
    g.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  g.computeBoundingSphere();
  return g;
}

export function normalOf(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

export function signedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function toRing(flat, outer = true) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) {
    const p = [flat[i], flat[i + 1]], q = pts[pts.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) pts.push(p);
  }
  if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05) pts.pop();
  if ((signedArea(pts) > 0) !== outer) pts.reverse();
  return pts;
}

export function offsetRing(ring, d) {
  const n = ring.length;
  const normals = ring.map((p, i) => {
    const q = ring[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
    return [dz / l, -dx / l];
  });
  return ring.map((p, i) => {
    const a = normals[(i + n - 1) % n], b = normals[i];
    let mx = a[0] + b[0], mz = a[1] + b[1];
    const dot = 1 + a[0] * b[0] + a[1] * b[1];
    if (dot < 1e-3) { mx = b[0]; mz = b[1]; } else { mx /= dot; mz /= dot; }
    const ml = Math.hypot(mx, mz);
    if (ml > 2.5) { mx *= 2.5 / ml; mz *= 2.5 / ml; }
    return [p[0] + mx * d, p[1] + mz * d];
  });
}

function segmentsCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

export function insetRing(ring, d) {
  const out = offsetRing(ring, -d);
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n], a = out[i], b = out[(i + 1) % n];
    if ((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) <= 0) return null;
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(out[i], out[(i + 1) % n], out[j], out[(j + 1) % n])) return null;
    }
  }
  return signedArea(out) > signedArea(ring) * 0.3 ? out : null;
}

export function fillRing(acc, outer, holes, y, c, n = UP) {
  const contour = outer.map((p) => new THREE.Vector2(p[0], p[1]));
  const hs = holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
  const all = contour.concat(...hs);
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, hs)) {
    acc.tri([all[i].x, y, all[i].y], [all[j].x, y, all[j].y], [all[k].x, y, all[k].y], n, c);
  }
}

/** Calls draw(from, to) over a ring's n edges EDGES at a time and yields between calls, so a long ring's walls spread over steps. */
export function* byEdges(n, draw) {
  for (let i = 0; i < n; i += EDGES) {
    if (i) yield;
    draw(i, Math.min(n, i + EDGES));
  }
}

export function band(acc, inner, outer, y0, y1, c, cTop = c, bottom = false, from = 0, to = inner.length) {
  const n = inner.length;
  for (let i = from; i < to; i++) {
    const p = outer[i], q = outer[(i + 1) % n], a = inner[i], b = inner[(i + 1) % n];
    const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz);
    if (l < 0.02) continue;
    const nrm = [dz / l, 0, -dx / l];
    acc.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], nrm, c);
    acc.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], UP, cTop);
    if (bottom) acc.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [q[0], y0, q[1]], [p[0], y0, p[1]], DOWN, c);
  }
}

export function innerWall(acc, ring, y0, y1, c, from = 0, to = ring.length) {
  const n = ring.length;
  for (let i = from; i < to; i++) {
    const p = ring[i], q = ring[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz);
    if (l < 0.02) continue;
    acc.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [-dz / l, 0, dx / l], c);
  }
}

export function box(acc, x, z, ux, uz, y0, y1, hl, hw, c, cTop = c) {
  if (SOLIDS.list && hl >= 0.06 && hw >= 0.06 && y1 - y0 >= 0.05) SOLIDS.list.push([x, z, ux, uz, hl, hw, y0, y1]);
  const P = (s, t) => [x + ux * s - uz * t, z + uz * s + ux * t];
  const ring = [P(-hl, -hw), P(hl, -hw), P(hl, hw), P(-hl, hw)];
  const outward = [[uz, -ux], [ux, uz], [-uz, ux], [-ux, -uz]];
  for (let i = 0; i < 4; i++) {
    const p = ring[i], q = ring[(i + 1) % 4];
    acc.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [outward[i][0], 0, outward[i][1]], c);
  }
  acc.quad([ring[0][0], y1, ring[0][1]], [ring[1][0], y1, ring[1][1]], [ring[2][0], y1, ring[2][1]], [ring[3][0], y1, ring[3][1]], UP, cTop);
}

export function slab(top, under, pts, thick, cTop, cUnder, uv) {
  let up = normalOf(pts[0], pts[1], pts[2]);
  if (up[1] < 0) up = up.map((v) => -v);
  if (uv) {
    const hl = Math.hypot(up[0], up[2]);
    const h = hl < 1e-4 ? [1, 0, 0] : [-up[2] / hl, 0, up[0] / hl];
    let s = [up[1] * h[2] - up[2] * h[1], up[2] * h[0] - up[0] * h[2], up[0] * h[1] - up[1] * h[0]];
    if (s[1] < 0) s = s.map((v) => -v);
    const ex = pts.map((p) => [p[0] * h[0] + p[2] * h[2], p[0] * s[0] + p[1] * s[1] + p[2] * s[2]]);
    for (let i = 1; i + 1 < pts.length; i++) top.tri(pts[0], pts[i], pts[i + 1], up, cTop, ex[0], ex[i], ex[i + 1]);
  } else {
    for (let i = 1; i + 1 < pts.length; i++) top.tri(pts[0], pts[i], pts[i + 1], up, cTop);
  }
  const low = pts.map((p) => [p[0], p[1] - thick, p[2]]);
  const down = up.map((v) => -v);
  for (let i = 1; i + 1 < low.length; i++) under.tri(low[0], low[i], low[i + 1], down, cUnder);
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz);
    if (l < 1e-3) continue;
    let nrm = [dz / l, 0, -dx / l];
    if (nrm[0] * ((p[0] + q[0]) / 2 - cx) + nrm[2] * ((p[2] + q[2]) / 2 - cz) < 0) nrm = nrm.map((v) => -v);
    under.quad(p, q, low[(i + 1) % pts.length], low[i], nrm, cUnder);
  }
}
