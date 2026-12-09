import * as THREE from 'three';
import { obb, at } from '../landmarks/landmarks.js';
import { toRing, offsetRing, band, box, slab, signedArea, fillRing, innerWall, solidRing, rng, roofParts, byEdges, SOLIDS } from './buildkit.js';
import { FLAG } from './facade.js';
import { PLINTH as FOOTING } from '../world/terrain.js';

const TRIMS = ['#f4f2ec', '#efe8d8', '#fbfaf6', '#e5e1d6', '#f4f2ec', '#3b3f42'].map((c) => new THREE.Color(c));
const DOORS = ['#8a2f2a', '#24384f', '#2f4a3a', '#1f2326', '#2f6f73', '#7a5a3a', '#b8862f', '#5b2f45'].map((c) => new THREE.Color(c));
const BRICK = new THREE.Color('#8b4e3f');
const CONCRETE = new THREE.Color('#9c9a93');
const DECK = new THREE.Color('#8d8172');
const STEP = new THREE.Color('#b9b5ab');
const CAP = new THREE.Color('#55514d');
const DRIVE = new THREE.Color('#8e8b85');
const GARAGE = ['#f2f0ea', '#e4e1d8', '#c9c4b8', '#5f6468', '#8a6a4a'].map((c) => new THREE.Color(c));
const HIPPED = new Set(['hipped', 'pyramidal', 'half-hipped']);
const NO_JOIN = [null, null];
const OV = 0.5, RAKE = 0.35;

function cuts(local, s) {
  const out = [];
  for (let i = 0; i < local.length; i++) {
    const p = local[i], q = local[(i + 1) % local.length];
    if ((p[0] - s) * (q[0] - s) < 0) out.push(p[1] + ((s - p[0]) / (q[0] - p[0])) * (q[1] - p[1]));
  }
  return out.sort((a, b) => a - b);
}

function span(local, s) {
  const ts = cuts(local, s);
  let best = null;
  for (let i = 0; i + 1 < ts.length; i += 2) if (!best || ts[i + 1] - ts[i] > best[1] - best[0]) best = [ts[i], ts[i + 1]];
  return best;
}

function decompose(local) {
  const ss = local.map((p) => p[0]).sort((a, b) => a - b);
  const xs = [ss[0]];
  for (const s of ss) if (s - xs[xs.length - 1] > 0.9) xs.push(s);
  xs[xs.length - 1] = Math.max(xs[xs.length - 1], ss[ss.length - 1]);
  if (xs.length < 2) return null;
  let rects = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const t = span(local, (xs[i] + xs[i + 1]) / 2);
    if (t) rects.push({ s0: xs[i], s1: xs[i + 1], t0: t[0], t1: t[1] });
  }
  const merged = [];
  for (const r of rects) {
    const p = merged[merged.length - 1];
    if (p && Math.abs(p.s1 - r.s0) < 0.01 && Math.abs(p.t0 - r.t0) < 0.9 && Math.abs(p.t1 - r.t1) < 0.9) {
      const a = p.s1 - p.s0, b = r.s1 - r.s0;
      p.t0 = (p.t0 * a + r.t0 * b) / (a + b);
      p.t1 = (p.t1 * a + r.t1 * b) / (a + b);
      p.s1 = r.s1;
    } else merged.push({ ...r });
  }
  rects = merged;
  for (let guard = 0; guard < 20; guard++) {
    const i = rects.findIndex((r) => r.s1 - r.s0 < 2.4);
    if (i < 0 || rects.length < 2) break;
    const r = rects[i], prev = rects[i - 1], next = rects[i + 1];
    const into = !next || (prev && Math.abs(prev.s1 - r.s0) < 0.01 && Math.abs((prev.t0 + prev.t1) - (r.t0 + r.t1)) < Math.abs(((next?.t0 ?? 1e9) + (next?.t1 ?? 0)) - (r.t0 + r.t1))) ? prev : next;
    if (!into) break;
    into.s0 = Math.min(into.s0, r.s0);
    into.s1 = Math.max(into.s1, r.s1);
    rects.splice(i, 1);
  }
  return rects.filter((r) => r.s1 - r.s0 > 1 && r.t1 - r.t0 > 2);
}

const axes = (alongS) => (alongS ? (x, y, h) => [x, y, h] : (x, y, h) => [y, x, h]);

export function gableFaces(x0, x1, yc, hy, eave, k, ov, rake, alongS, ends = NO_JOIN) {
  const Q = axes(alongS), e = eave - ov * k, r = eave + hy * k;
  const r0 = ends[0] ? 0 : rake, r1 = ends[1] ? 0 : rake;
  return { r, faces: [-1, 1].map((sgn) => [Q(x0 - r0, yc + sgn * (hy + ov), e), Q(x1 + r1, yc + sgn * (hy + ov), e), Q(x1 + r1, yc, r), Q(x0 - r0, yc, r)]) };
}

export function gableRoof(out, P, x0, x1, yc, hy, eave, k, ov, rake, alongS, col, trim, wallFn, ends = NO_JOIN) {
  const Q = alongS ? (x, y, h) => P(x, y, h) : (x, y, h) => P(y, x, h);
  const { r, faces } = gableFaces(x0, x1, yc, hy, eave, k, ov, rake, alongS, ends);
  for (const f of faces) slab(out.shingle, out.trim, f.map(([s, t, h]) => P(s, t, h)), 0.16, col, trim, true);
  if (wallFn) [x0, x1].forEach((x, i) => { if (ends[i] !== 'buried') wallFn(Q(x, yc - hy, eave), Q(x, yc + hy, eave), Q(x, yc, r)); });
  return r;
}

export function hipFaces(x0, x1, yc, hy, eave, k, ov, alongS, ends = NO_JOIN) {
  const Q = axes(alongS);
  const e = eave - ov * k;
  const hips = !ends[0] + !ends[1];
  const half = hips ? Math.min(hy, (x1 - x0) / hips) : hy;
  const r = eave + half * k;
  let rx0 = ends[0] ? x0 : x0 + half, rx1 = ends[1] ? x1 : x1 - half;
  if (rx0 > rx1) rx0 = rx1 = (x0 + x1) / 2;
  const o0 = ends[0] ? 0 : ov, o1 = ends[1] ? 0 : ov;
  const a = Q(x0 - o0, yc - hy - ov, e), b = Q(x1 + o1, yc - hy - ov, e), c = Q(x1 + o1, yc + hy + ov, e), d = Q(x0 - o0, yc + hy + ov, e);
  const R0 = Q(rx0, yc, r), R1 = Q(rx1, yc, r);
  const faces = [rx1 - rx0 > 0.05 ? [a, b, R1, R0] : [a, b, R1], rx1 - rx0 > 0.05 ? [c, d, R0, R1] : [c, d, R0]];
  if (!ends[0]) faces.push([d, a, R0]);
  if (!ends[1]) faces.push([b, c, R1]);
  return { r, faces };
}

export function hipRoof(out, P, x0, x1, yc, hy, eave, k, ov, alongS, col, trim, wallFn, ends = NO_JOIN) {
  const Q = alongS ? (x, y, h) => P(x, y, h) : (x, y, h) => P(y, x, h);
  const { r, faces } = hipFaces(x0, x1, yc, hy, eave, k, ov, alongS, ends);
  for (const f of faces) slab(out.shingle, out.trim, f.map(([s, t, h]) => P(s, t, h)), 0.16, col, trim, true);
  if (wallFn) [x0, x1].forEach((x, i) => { if (ends[i] === 'joined') wallFn(Q(x, yc - hy, eave), Q(x, yc + hy, eave), Q(x, yc, r)); });
  return r;
}

function crossFaces(cs, w, front, eave, k, ov) {
  const hw = w / 2, e = eave - ov * k, r = eave + hw * k;
  return { r, faces: [-1, 1].map((sgn) => [[cs + sgn * (hw + ov), front + ov, e], [cs, front + ov, r], [cs, front - hw, r], [cs + sgn * hw, front, eave]]) };
}

function crossGable(out, P, cs, w, front, eave, k, ov, col, trim, wallFn) {
  const hw = w / 2, { r, faces } = crossFaces(cs, w, front, eave, k, ov);
  for (const f of faces) slab(out.shingle, out.trim, f.map(([s, t, h]) => P(s, t, h)), 0.14, col, trim, true);
  wallFn(P(cs - hw, front, eave), P(cs + hw, front, eave), P(cs, front, r));
}

export function facadeWalls(W, ring, y0, y1, F, from = 0, to = ring.length) {
  for (let i = from; i < to; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len < 0.02) continue;
    const n = Math.floor(len / F.bay);
    const bay = n > 0 && !F.plain ? len / n : 0;
    const ex = (u, v) => [u, v, bay, F.fh, F.gh, F.top, F.seed, F.flag];
    W.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [dz / len, 0, -dx / len], F.color, ex(0, y0), ex(len, y0), ex(len, y1), ex(0, y1));
  }
}

function gableWall(W, F) {
  return (a, b, c) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz) || 1;
    let n = [dz / len, 0, -dx / len];
    const ex = (p) => [((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / len, p[1], 0, F.fh, F.gh, F.top, F.seed, F.flag];
    const inset = 0.02;
    const off = (p, s) => [p[0] + n[0] * inset * s, p[1], p[2] + n[2] * inset * s];
    W.tri(off(a, 1), off(b, 1), off(c, 1), n, F.color, ex(a), ex(b), ex(c));
    n = n.map((v) => -v);
    W.tri(off(a, -1), off(b, -1), off(c, -1), n, F.color, ex(a), ex(b), ex(c));
  };
}

function cornerBoards(T, ring, y0, y1, col, from = 0, to = ring.length) {
  const n = ring.length;
  for (let i = from; i < to; i++) {
    const a = ring[(i + n - 1) % n], p = ring[i], q = ring[(i + 1) % n];
    const d1x = p[0] - a[0], d1z = p[1] - a[1], l1 = Math.hypot(d1x, d1z);
    const d2x = q[0] - p[0], d2z = q[1] - p[1], l2 = Math.hypot(d2x, d2z);
    if (l1 < 0.5 || l2 < 0.5 || d1x * d2z - d1z * d2x < 0) continue;
    const w = 0.14, o = 0.025;
    const n1 = [d1z / l1, -d1x / l1], n2 = [d2z / l2, -d2x / l2];
    const s1 = [p[0] - (d1x / l1) * w + n1[0] * o, p[1] - (d1z / l1) * w + n1[1] * o], e1 = [p[0] + n1[0] * o, p[1] + n1[1] * o];
    const s2 = [p[0] + n2[0] * o, p[1] + n2[1] * o], e2 = [p[0] + (d2x / l2) * w + n2[0] * o, p[1] + (d2z / l2) * w + n2[1] * o];
    T.quad([s1[0], y0, s1[1]], [e1[0], y0, e1[1]], [e1[0], y1, e1[1]], [s1[0], y1, s1[1]], [n1[0], 0, n1[1]], col);
    T.quad([s2[0], y0, s2[1]], [e2[0], y0, e2[1]], [e2[0], y1, e2[1]], [s2[0], y1, s2[1]], [n2[0], 0, n2[1]], col);
  }
}

function door(T, P, s, t, y0, col, trim, hood) {
  const [x, , z] = P(s, t, 0), [x1, , z1] = P(s + 1, t, 0);
  const ux = x1 - x, uz = z1 - z;
  const [nx, , nz] = P(s, t + 1, 0);
  const vx = nx - x, vz = nz - z;
  box(T, x + vx * 0.03, z + vz * 0.03, ux, uz, y0, y0 + 2.32, 0.62, 0.03, trim);
  box(T, x + vx * 0.07, z + vz * 0.07, ux, uz, y0, y0 + 2.18, 0.48, 0.03, col);
  box(T, x + vx * 0.1, z + vz * 0.1, ux, uz, y0 + 1.0, y0 + 1.08, 0.05, 0.02, new THREE.Color('#c9a64a'));
  if (hood) box(T, x + vx * 0.5, z + vz * 0.5, ux, uz, y0 + 2.5, y0 + 2.64, 0.85, 0.5, trim, hood);
  if (y0 > 0.1) box(T, x + vx * 0.45, z + vz * 0.45, ux, uz, -FOOTING, y0, 0.65, 0.35, STEP);
}

function porch(out, P, ds, tf, pw, eave, rec, trim, deckCol) {
  const T = out.trim, pd = 1.9, y0 = 0.42;
  const top = Math.min(3.05, eave - 0.15);
  const [cx, , cz] = P(ds, tf + pd / 2, 0), [ax, , az] = P(ds + 1, tf + pd / 2, 0);
  const ux = ax - cx, uz = az - cz;
  box(T, cx, cz, ux, uz, -FOOTING, y0, pw / 2, pd / 2, CONCRETE, deckCol);
  for (const sg of [-1, 1]) {
    const [px, , pz] = P(ds + sg * (pw / 2 - 0.18), tf + pd - 0.2, 0);
    box(T, px, pz, ux, uz, y0, top - 0.12, 0.08, 0.08, trim);
    const [rx, , rz] = P(ds + sg * (pw / 2 - 0.18), tf + pd / 2, 0);
    box(T, rx, rz, -uz, ux, y0 + 0.8, y0 + 0.9, pd / 2 - 0.25, 0.04, trim);
  }
  const [sx, , sz] = P(ds, tf + pd + 0.3, 0);
  box(T, sx, sz, ux, uz, -FOOTING, 0.21, 0.7, 0.3, STEP);
  slab(out.shingle, T, [P(ds - pw / 2 - 0.25, tf, top + 0.35), P(ds + pw / 2 + 0.25, tf, top + 0.35), P(ds + pw / 2 + 0.25, tf + pd + 0.35, top), P(ds - pw / 2 - 0.25, tf + pd + 0.35, top)], 0.14, rec.shingle, trim, true);
  const [rx, , rz] = P(ds, tf + (pd + 0.35) / 2, 0);
  SOLIDS.list?.push([rx, rz, ux, uz, pw / 2 + 0.25, (pd + 0.35) / 2, top - 0.14, top + 0.175]);
}

function garageDoor(T, P, s, t, w, col, trim) {
  const [x, , z] = P(s, t, 0), [ax, , az] = P(s + 1, t, 0), [nx, , nz] = P(s, t + 1, 0);
  const ux = ax - x, uz = az - z, vx = nx - x, vz = nz - z;
  box(T, x + vx * 0.09, z + vz * 0.09, ux, uz, 0, 2.38, w / 2 + 0.14, 0.03, trim);
  box(T, x + vx * 0.12, z + vz * 0.12, ux, uz, 0.02, 2.24, w / 2, 0.03, col);
  const groove = col.clone().multiplyScalar(0.78);
  for (let k = 1; k < 4; k++) box(T, x + vx * 0.155, z + vz * 0.155, ux, uz, 0.02 + k * 0.555 - 0.02, 0.02 + k * 0.555 + 0.02, w / 2 - 0.04, 0.01, groove);
  box(T, x + vx * 1.4, z + vz * 1.4, ux, uz, -FOOTING, 0.02, w / 2 + 0.3, 1.25, DRIVE);
}

function chimney(T, P, s, t, y0, y1) {
  const [x, , z] = P(s, t, 0), [ax, , az] = P(s + 1, t, 0);
  box(T, x, z, ax - x, az - z, y0, y1, 0.45, 0.32, BRICK);
  box(T, x, z, ax - x, az - z, y1, y1 + 0.12, 0.52, 0.39, CAP);
}

function orient(o, ctx) {
  const cands = [
    { a: o.a, L: o.L, W: o.W },
    { a: o.a + Math.PI, L: o.L, W: o.W },
    { a: o.a - Math.PI / 2, L: o.W, W: o.L },
    { a: o.a + Math.PI / 2, L: o.W, W: o.L },
  ];
  let best = cands[0], bestScore = Infinity;
  for (const c of cands) {
    const f = { x: o.x, z: o.z, a: c.a };
    const [px, pz] = at(f, 0, c.W / 2 + 5);
    const score = ctx.roadDist(px, pz) - (c.L >= c.W ? 4 : 0) + (ctx.inside(px, pz) ? 60 : 0);
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return { x: o.x, z: o.z, a: best.a, L: best.L, W: best.W };
}

function planHouse(rec, ctx, r) {
  const { b } = rec;
  const ring = toRing(b.p, true);
  if (ring.length < 3 || b.rs === 'flat') return null;
  const o = orient(obb(b.p), ctx);
  const c = Math.cos(o.a), sn = Math.sin(o.a);
  const local = ring.map(([x, z]) => [(x - o.x) * c + (z - o.z) * sn, -(x - o.x) * sn + (z - o.z) * c]);
  const area = signedArea(ring);
  const rects = decompose(local);
  const cover = rects ? rects.reduce((s, q) => s + (q.s1 - q.s0) * (q.t1 - q.t0), 0) / area : 0;
  if (!rects || !rects.length || cover < 0.8 || cover > 1.25) return null;

  const shed = !!rec.shed;
  const levels = shed ? 1 : b.l ? Math.max(1, Math.round(b.l)) : b.H <= 6 ? 1 : 2;
  const eave = shed ? Math.min(3, Math.max(2.5, b.H - 0.8)) : b.l ? levels * 2.9 + 0.5 : Math.max(2.8, b.H - (b.H > 6 ? 2.4 : 0.8));
  const fh = (eave - 0.4) / levels;
  const trim = TRIMS[Math.floor(r() * TRIMS.length)];
  const terrace = b.k === 'terrace' || rects.length > 2 || o.L > 19;
  const templates = shed ? ['gable', 'gable', 'hip'] : HIPPED.has(b.rs) ? ['hip'] : b.rs === 'gabled' ? ['gable', 'front', 'cross'] : terrace ? ['gable', 'front', 'cross', 'hip'] : ['gable', 'hip', 'cross', 'front', 'cross'];
  const template = templates[Math.floor(r() * templates.length)];
  const k = (0.55 + r() * 0.35) * (shed ? 0.6 : 1);
  const flag = (r() < 0.5 ? FLAG.alt : 0) + (!terrace && r() < 0.35 ? FLAG.shutters : 0) + (!terrace && r() < 0.4 ? FLAG.pairs : 0);
  const F = { bay: 2.6 + r() * 1.3, fh, gh: fh + 0.4, top: eave - 0.2, seed: (rec.seed % 1000) * 0.137, flag, color: rec.wall, plain: shed };

  const roofs = rects.map((q) => {
    const ls = q.s1 - q.s0, lt = q.t1 - q.t0;
    const alongS = template === 'front' ? ls > lt * 1.6 : ls >= lt;
    const [x0, x1, y0, y1] = alongS ? [q.s0, q.s1, q.t0, q.t1] : [q.t0, q.t1, q.s0, q.s1];
    const hy = (y1 - y0) / 2, yc = (y0 + y1) / 2;
    const kk = Math.min(k, 4.8 / Math.max(hy, 0.1));
    return { q, alongS, kk, hy, yc, x0, x1, ends: [null, null], top: eave + hy * kk };
  });
  const faceSet = (R) => (template === 'hip' ? hipFaces(R.x0, R.x1, R.yc, R.hy, eave, R.kk, OV, R.alongS, R.ends) : gableFaces(R.x0, R.x1, R.yc, R.hy, eave, R.kk, OV, RAKE, R.alongS, R.ends));
  for (const R of roofs) if (!R.alongS) R.top = faceSet(R).r;
  for (const R of roofs) {
    if (!R.alongS) continue;
    for (const i of [0, 1]) {
      const edge = i ? R.q.s1 : R.q.s0;
      const nb = roofs.find((o) => o !== R && Math.abs((i ? o.q.s0 : o.q.s1) - edge) < 0.05 && Math.min(o.q.t1, R.q.t1) - Math.max(o.q.t0, R.q.t0) > 1);
      if (!nb) continue;
      R.ends[i] = 'joined';
      if (nb.alongS) continue;
      const slope = (nb.top - eave) / nb.hy, d = Math.min(nb.hy, (R.hy * R.kk) / Math.max(slope, 0.05));
      if (i) R.x1 += d; else R.x0 -= d;
      if (d < nb.hy) R.ends[i] = 'buried';
    }
  }
  for (const R of roofs) ({ r: R.top, faces: R.faces } = faceSet(R));
  const front = (s) => (span(local, s) || [0, o.W / 2])[1];
  const crosses = [];
  const main = roofs.reduce((a, b2) => ((b2.q.s1 - b2.q.s0) * (b2.q.t1 - b2.q.t0) > (a.q.s1 - a.q.s0) * (a.q.t1 - a.q.t0) ? b2 : a));
  let ds = 0;
  if (terrace) {
    for (const { q, alongS, kk } of roofs) {
      const units = Math.max(1, Math.round((q.s1 - q.s0) / 6.5));
      const uw = (q.s1 - q.s0) / units;
      for (let i = 0; i < units; i++) if (template === 'cross' && alongS && i % 2 === 0 && uw > 4.5) crosses.push({ cs: q.s0 + uw * (i + 0.5) - uw * 0.12, w: Math.min(uw * 0.6, 4.2), front: q.t1, kk, ov: 0.4, q });
    }
  } else {
    const { q } = main, ls = q.s1 - q.s0;
    ds = (q.s0 + q.s1) / 2 + (r() - 0.5) * Math.max(0, ls - 4) * 0.5;
    if (template === 'cross' && main.alongS && ls > 7) {
      const cs = ds + (r() < 0.5 ? -1 : 1) * Math.min(ls * 0.22, 2.4);
      crosses.push({ cs, w: Math.min(ls * 0.42, (q.t1 - q.t0) * 0.85), front: q.t1, kk: main.kk, ov: 0.45, q });
    }
  }
  let garage = null;
  if (shed && main.q.s1 - main.q.s0 > 2.6) {
    const { q } = main, ls = q.s1 - q.s0, w = Math.min(ls - 0.6, ls > 6.2 ? 4.8 : 2.6);
    garage = { s: (q.s0 + q.s1) / 2, w };
  } else if (!terrace) {
    const { q } = main, w = 2.6, mid = (q.s0 + q.s1) / 2, d = rec.lot?.drive;
    const side = !d ? 0 : (d.p[d.p.length - 2] - o.x) * c + (d.p[d.p.length - 1] - o.z) * sn < mid ? -1 : 1;
    const end = side < 0 ? q.s0 + w / 2 + 0.5 : q.s1 - w / 2 - 0.5;
    if (side && Math.abs(end - ds) > w / 2 + 1.6 && !crosses.some((x) => Math.abs(x.cs - end) < x.w / 2 + w / 2)) garage = { s: end, w };
  }
  if (garage) garage.t = (span(local, garage.s) || [0, o.W / 2])[1];
  for (const x of crosses) x.faces = crossFaces(x.cs, x.w, x.front, eave, x.kk, x.ov).faces;
  return { o, ring, local, eave, trim, terrace, template, F, roofs, crosses, main, ds, front, shed, garage };
}

export function houseRoof(rec, ctx) {
  const plan = planHouse(rec, ctx, rng(rec.seed * 7 + 3));
  if (!plan) return null;
  const parts = [];
  for (const { alongS, x0, x1, yc, hy, faces } of plan.roofs) parts.push(roofParts(plan.o, alongS ? [x0, x1, yc - hy, yc + hy] : [yc - hy, yc + hy, x0, x1], faces, plan.eave));
  for (const { cs, w, front, faces } of plan.crosses) parts.push(roofParts(plan.o, [cs - w / 2, cs + w / 2, front - w / 2, front], faces, plan.eave));
  return { top: plan.eave, parts };
}

/** A house's near geometry, in steps: a generator that yields between parts and returns false when the plan doesn't fit. */
export function* buildHouse(rec, out, ctx, r) {
  const plan = planHouse(rec, ctx, r);
  if (!plan) return false;
  yield;
  const { o, ring, eave, trim, terrace, F, roofs, crosses, main, ds, front } = plan;
  const P = (s, t, y) => { const [x, z] = at(o, s, t); return [x, y, z]; };
  const W = out.wall('house');
  const T = out.trim;

  yield* byEdges(ring.length, (a, z) => facadeWalls(W, ring, 0.4, eave, F, a, z));
  yield;
  const footing = offsetRing(ring, 0.06);
  yield* byEdges(ring.length, (a, z) => band(T, ring, footing, -FOOTING, 0.4, CONCRETE, CONCRETE, false, a, z));
  yield;
  const eaves = offsetRing(ring, 0.035);
  yield* byEdges(ring.length, (a, z) => band(T, ring, eaves, eave - 0.32, eave, trim, trim, false, a, z));
  yield* byEdges(ring.length, (a, z) => cornerBoards(T, ring, 0.4, eave - 0.32, trim, a, z));
  const gw = gableWall(W, { ...F, plain: true });
  yield;

  for (const { x0, x1, yc, hy, kk, alongS, ends } of roofs) {
    if (plan.template === 'hip') hipRoof(out, P, x0, x1, yc, hy, eave, kk, OV, alongS, rec.shingle, trim, gw, ends);
    else gableRoof(out, P, x0, x1, yc, hy, eave, kk, OV, RAKE, alongS, rec.shingle, trim, gw, ends);
    yield;
  }
  const drawCross = (x) => crossGable(out, P, x.cs, x.w, x.front, eave, x.kk, x.ov, rec.shingle, trim, gw);
  if (plan.garage) garageDoor(T, P, plan.garage.s, plan.garage.t, plan.garage.w, GARAGE[Math.floor(r() * GARAGE.length)], trim);
  if (plan.shed) return true;

  const doorCol = () => DOORS[Math.floor(r() * DOORS.length)];
  if (terrace) {
    for (const { q, alongS, top } of roofs) {
      const units = Math.max(1, Math.round((q.s1 - q.s0) / 6.5));
      const uw = (q.s1 - q.s0) / units;
      for (let i = 0; i < units; i++) {
        const ds = q.s0 + uw * (i + 0.5);
        const tf = front(ds + uw * 0.18);
        door(T, P, ds + uw * 0.18, tf, 0.4, doorCol(), trim, rec.shingle);
        const x = crosses.find((x) => x.q === q && Math.abs(x.cs - (ds - uw * 0.12)) < 1e-9);
        if (x) drawCross(x);
        if (alongS && i % 2 === 1) chimney(T, P, q.s0 + uw * i, (q.t0 + q.t1) / 2, eave, top + 0.8);
        yield;
      }
    }
    return true;
  }
  const { q } = main;
  const ls = q.s1 - q.s0;
  const tf = front(ds);
  for (const x of crosses) {
    drawCross(x);
    yield;
  }
  if (r() < 0.65 && ls > 5) porch(out, P, ds, tf, Math.min(ls - 1.4, 2.6 + r() * 2.2), eave, rec, trim, DECK);
  door(T, P, ds, tf, 0.4, doorCol(), trim, null);
  if (r() < 0.6) {
    const cs = main.alongS ? (r() < 0.5 ? q.s0 + 1.1 : q.s1 - 1.1) : ds + 1.6;
    const ct = main.alongS ? main.yc + (r() - 0.5) * main.hy * 0.6 : (q.t0 + q.t1) / 2;
    chimney(T, P, cs, ct, eave - 0.5, main.top + 0.9);
  }
  return true;
}

export function* flatHouse(rec, out, ctx, r) {
  const { b } = rec;
  const ring = toRing(b.p, true);
  if (ring.length < 3) return;
  yield;
  const levels = b.l ? Math.max(1, Math.round(b.l)) : Math.max(1, Math.round(b.H / 3));
  const fh = (b.H - 0.4) / levels;
  const trim = TRIMS[Math.floor(r() * TRIMS.length)];
  const F = { bay: 2.8 + r(), fh, gh: fh + 0.4, top: b.H - 0.3, seed: (rec.seed % 1000) * 0.137, flag: r() < 0.5 ? FLAG.alt : 0, color: rec.wall };
  facadeWalls(out.wall('house'), ring, 0.4, b.H, F);
  facadeWalls(out.wall('house'), ring, b.H, b.H + 0.7, { ...F, plain: true });
  solidRing(ring, 0, 0.25, b.H, b.H + 0.82);
  const inner = offsetRing(ring, -0.25);
  yield;
  innerWall(out.trim, inner, b.H, b.H + 0.7, rec.wall.clone().multiplyScalar(0.75));
  band(out.trim, inner, offsetRing(ring, 0.06), b.H + 0.7, b.H + 0.82, trim, trim, true);
  band(out.trim, ring, offsetRing(ring, 0.06), -FOOTING, 0.4, CONCRETE, CONCRETE);
  cornerBoards(out.trim, ring, 0.4, b.H, trim);
  yield;
  fillRing(out.trim, ring, [], b.H, rec.roof);
  yield;
  const o = orient(obb(b.p), ctx);
  const c = Math.cos(o.a), sn = Math.sin(o.a);
  const local = ring.map(([x, z]) => [(x - o.x) * c + (z - o.z) * sn, -(x - o.x) * sn + (z - o.z) * c]);
  const P = (s, t, y) => { const [x, z] = at(o, s, t); return [x, y, z]; };
  const units = Math.max(1, Math.min(8, Math.round(o.L / 7)));
  for (let i = 0; i < units; i++) {
    const ds = -o.L / 2 + (o.L / units) * (i + 0.5);
    const t = span(local, ds);
    if (t) door(out.trim, P, ds, t[1], 0.4, DOORS[Math.floor(r() * DOORS.length)], trim, rec.roof);
  }
}

