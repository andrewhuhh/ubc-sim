import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, POST, ARCH } from './colliders.js';
import { pointInRing } from './physics.js';
import { bake } from './furniture.js';
import { QUALITY } from '../core/quality.js';

const TILE = 512;
const GROUP = 'sports';
const FILL = 0.112, FILL2 = 0.118, LINE = 0.126, LW = 0.1;
const C = {
  white: new THREE.Color('#eeeee8'), stripe: new THREE.Color('#71ad57'),
  hard: new THREE.Color('#4f5458'), concrete: new THREE.Color('#9a9894'), key: new THREE.Color('#8c4c3e'),
  apron: new THREE.Color('#3f7354'), court: new THREE.Color('#3b6390'), sand: new THREE.Color('#e2d1a4'), tape: new THREE.Color('#2f6db5'),
  dirt: new THREE.Color('#b78a5f'), infield: new THREE.Color('#6eae54'), lane: new THREE.Color('#f1ece4'),
  post: new THREE.Color('#e9e9e4'), net: new THREE.Color('#d6d8d6'), dark: new THREE.Color('#2b2f32'), steel: new THREE.Color('#8b9298'),
  rim: new THREE.Color('#d8632b'), pad: new THREE.Color('#2f5f9e'), table: new THREE.Color('#25587b'), fence: new THREE.Color('#7d8488'),
  turf: new THREE.Color('#3f9438'), turfStripe: new THREE.Color('#479c3f'),
};
/** Pitches lined as several small-sided fields across their length instead of one, by OSM name: how many. */
const SPLIT = { 'MacInnes Family Field': 3 };
const UP = [0, 1, 0];
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** Oriented box of a ring, long side first: centre, unit long axis, length and width. PCA for fan shapes, else the tightest edge-aligned box. */
export function fit(p, pca) {
  const n = p.length / 2;
  let cx = 0, cz = 0;
  for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; }
  cx /= n; cz /= n;
  const dirs = [];
  if (pca) {
    let sxx = 0, szz = 0, sxz = 0;
    for (let i = 0; i < p.length; i += 2) {
      const dx = p[i] - cx, dz = p[i + 1] - cz;
      sxx += dx * dx; szz += dz * dz; sxz += dx * dz;
    }
    dirs.push(0.5 * Math.atan2(2 * sxz, sxx - szz));
  } else for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    if (Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) > 0.5) dirs.push(Math.atan2(p[j + 1] - p[i + 1], p[j] - p[i]));
  }
  let best = null;
  for (const a of dirs) {
    const ux = Math.cos(a), uz = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      const dx = p[i] - cx, dz = p[i + 1] - cz, u = dx * ux + dz * uz, v = -dx * uz + dz * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    if (best && (u1 - u0) * (v1 - v0) >= best.area) continue;
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    best = { area: (u1 - u0) * (v1 - v0), x: cx + ux * um - uz * vm, z: cz + uz * um + ux * vm, ux, uz, L: u1 - u0, W: v1 - v0 };
  }
  if (best.W > best.L) Object.assign(best, { ux: -best.uz, uz: best.ux, L: best.W, W: best.L });
  return best;
}

/** Drawing in a pitch's frame: s along its long axis, t across, metres from its centre. Paint goes on the draped tile, props into its parts. */
function framer(T, o) {
  const { x, z, ux, uz } = o;
  const w = (s, t) => [x + ux * s - uz * t, z + uz * s + ux * t];
  const goals = [];
  const P = (s, t, y) => { const [a, b] = w(s, t); return [a, y, b]; };
  const yaw = Math.atan2(ux, uz);
  const f = {
    w, ux, uz, goals, hoops: o.hoops || [], spot: null,
    rect(s0, t0, s1, t1, col, y = FILL) {
      T.d.poly([P(s0, t0, y), P(s1, t0, y), P(s1, t1, y), P(s0, t1, y)], UP, col);
    },
    line(s0, t0, s1, t1, col = C.white, lw = LW, y = LINE) {
      const ds = s1 - s0, dt = t1 - t0, l = Math.hypot(ds, dt);
      if (l < 0.01) return;
      const ns = (-dt / l) * lw / 2, nt = (ds / l) * lw / 2;
      T.d.poly([P(s0 - ns, t0 - nt, y), P(s1 - ns, t1 - nt, y), P(s1 + ns, t1 + nt, y), P(s0 + ns, t0 + nt, y)], UP, col);
    },
    box(s0, t0, s1, t1, col = C.white, lw = LW) {
      f.line(s0, t0 - lw / 2, s0, t1 + lw / 2, col, lw); f.line(s1, t0 - lw / 2, s1, t1 + lw / 2, col, lw);
      f.line(s0, t0, s1, t0, col, lw); f.line(s0, t1, s1, t1, col, lw);
    },
    dashed(s0, t0, s1, t1, dash, gap, col = C.white) {
      const l = Math.hypot(s1 - s0, t1 - t0);
      for (let u = 0; u < l; u += dash + gap) {
        const a = u / l, b = Math.min(l, u + dash) / l;
        f.line(s0 + (s1 - s0) * a, t0 + (t1 - t0) * a, s0 + (s1 - s0) * b, t0 + (t1 - t0) * b, col);
      }
    },
    arc(cs, ct, r, a0, a1, col = C.white, lw = LW) {
      const n = Math.max(4, Math.ceil((Math.abs(a1 - a0) * r) / 1.2));
      for (let i = 0; i < n; i++) {
        const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n;
        f.line(cs + Math.cos(p) * r, ct + Math.sin(p) * r, cs + Math.cos(q) * r, ct + Math.sin(q) * r, col, lw);
      }
    },
    disk(cs, ct, r, col, y = LINE, n = 12) {
      const pts = [];
      for (let i = 0; i < n; i++) pts.push(P(cs + Math.cos((i / n) * Math.PI * 2) * r, ct + Math.sin((i / n) * Math.PI * 2) * r, y));
      T.d.poly(pts, UP, col);
    },
    poly(st, col, y) {
      T.d.poly(st.map(([s, t]) => P(s, t, y)), UP, col);
    },
    stripes(L, W, n) {
      for (let i = 0; i < n; i += 2) f.rect(-L / 2 + (L * i) / n, -W / 2, -L / 2 + (L * (i + 1)) / n, W / 2, o.stripe || C.stripe);
    },
    rod(a, b, r, col, base) {
      const [ax, az] = w(a[0], a[2]), [bx, bz] = w(b[0], b[2]);
      const A = new THREE.Vector3(ax, base + a[1], az), B = new THREE.Vector3(bx, base + b[1], bz);
      const len = A.distanceTo(B);
      if (len < 0.01) return;
      const geo = r > 0.035 ? new THREE.CylinderGeometry(r, r, len, 8) : new THREE.BoxGeometry(r * 2, len, r * 2);
      const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y_AXIS, B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1));
      T.parts.push([geo, m, col]);
    },
    put(geo, s, ly, t, col, base, rx = 0) {
      const [a, b] = w(s, t);
      T.parts.push([geo, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, yaw, 0, 'YXZ')).setPosition(a, base + ly, b), col]);
    },
    ground(s, t) { return heightAt(...w(s, t)); },
    post(s, t, r, h, base = f.ground(s, t)) {
      const [a, b] = w(s, t);
      colliders.cyl(a, b, r + 0.05, base - 0.1, base + h, POST, GROUP);
    },
    wall(s, t, hs, ht, h, base, kind = POST) {
      const [a, b] = w(s, t);
      colliders.obb(a, b, ux, uz, hs, ht, base - 0.1, base + h, kind, GROUP);
    },
    fence(s0, t0, s1, t1, h, base) {
      const [ax, az] = w(s0, t0), [bx, bz] = w(s1, t1), l = Math.hypot(bx - ax, bz - az);
      if (l > 0.01) colliders.obb((ax + bx) / 2, (az + bz) / 2, (bx - ax) / l, (bz - az) / l, l / 2, 0.08, base - 0.1, base + h, POST, GROUP);
    },
  };
  return f;
}

/** Where a ball scores, in world space: the line's centre on the ground, the outward normal (into the goal), the line's direction, the mouth's half width and height, the net's depth and the crossbar's radius. */
function mouth(f, s, out, hw, h, depth, bar) {
  const [x, z] = f.w(s, 0);
  return { x, y: f.ground(s, 0), z, nx: f.ux * out, nz: f.uz * out, tx: -f.uz, tz: f.ux, hw, h, depth, bar };
}

/** A goal frame on the line at s, mouth facing +dir, with a rod net over its back and sides. Returns its mouth. */
function goal(f, s, dir, gw, gh, depth, pr = 0.06) {
  const base = f.ground(s, 0), b = s - dir * depth, top = gh * 0.85;
  for (const t of [-gw / 2, gw / 2]) {
    f.rod([s, 0, t], [s, gh, t], pr, C.post, base);
    f.rod([s, gh, t], [b, top, t], 0.025, C.steel, base);
    f.rod([b, top, t], [b, 0, t], 0.025, C.steel, base);
    f.rod([s, 0, t], [b, 0, t], 0.025, C.steel, base);
    f.post(s, t, pr, gh, base);
  }
  f.rod([s, gh, -gw / 2], [s, gh, gw / 2], pr, C.post, base);
  f.rod([b, top, -gw / 2], [b, top, gw / 2], 0.025, C.steel, base);
  f.rod([b, 0, -gw / 2], [b, 0, gw / 2], 0.025, C.steel, base);
  const n = Math.max(4, Math.round(gw / 0.6));
  for (let i = 1; i < n; i++) {
    const t = -gw / 2 + (gw * i) / n;
    f.rod([b, 0, t], [b, top, t], 0.01, C.net, base);
    f.rod([s, gh, t], [b, top, t], 0.01, C.net, base);
  }
  for (let k = 1; k < 4; k++) {
    const y = (top * k) / 4;
    f.rod([b, y, -gw / 2], [b, y, gw / 2], 0.01, C.net, base);
    for (const t of [-gw / 2, gw / 2]) f.rod([s, (gh * k) / 4, t], [b, y, t], 0.01, C.net, base);
  }
  f.wall(b, 0, 0.05, gw / 2, top, base);
  return mouth(f, s, -dir, gw / 2 - pr, gh, depth, pr);
}

/** A net strung across the court at s = 0 between posts at ±half, its band from y0 to y1. */
function net(f, half, y0, y1, postH) {
  const base = f.ground(0, 0);
  for (const t of [-half, half]) {
    f.rod([0, 0, t], [0, postH, t], 0.04, C.steel, base);
    f.post(0, t, 0.04, postH, base);
  }
  f.put(new THREE.BoxGeometry(half * 2, y1 - y0, 0.015), 0, (y0 + y1) / 2, 0, C.dark, base);
  f.put(new THREE.BoxGeometry(half * 2, 0.06, 0.03), 0, y1, 0, C.white, base);
  f.wall(0, 0, 0.05, half, y1, base);
}

function soccer(f, L, W) {
  const l = Math.min(105, L - 4), w = Math.min(68, W - 4), k = Math.min(1, w / 68, l / 100), small = l < 70;
  f.stripes(l, w, 12);
  f.box(-l / 2, -w / 2, l / 2, w / 2);
  f.line(0, -w / 2, 0, w / 2);
  f.arc(0, 0, 9.15 * k, 0, Math.PI * 2);
  f.disk(0, 0, 0.15, C.white);
  for (const d of [-1, 1]) {
    const e = (d * l) / 2, pa = 16.5 * k, pw = Math.min(40.32 * k, w - 4) / 2, ga = 5.5 * k, gw = 9.16 * k;
    f.box(Math.min(e, e - d * pa), -pw, Math.max(e, e - d * pa), pw);
    f.box(Math.min(e, e - d * ga), -gw, Math.max(e, e - d * ga), gw);
    f.disk(e - d * 11 * k, 0, 0.12, C.white);
    const a = Math.acos(Math.min(1, (pa - 11 * k) / (9.15 * k)));
    f.arc(e - d * 11 * k, 0, 9.15 * k, d > 0 ? Math.PI - a : -a, d > 0 ? Math.PI + a : a);
    for (const t of [-w / 2, w / 2]) f.arc(e, t, 1, d > 0 ? (t > 0 ? Math.PI : Math.PI / 2) : t > 0 ? -Math.PI / 2 : 0, d > 0 ? (t > 0 ? Math.PI * 1.5 : Math.PI) : t > 0 ? 0 : Math.PI / 2);
    f.goals.push(goal(f, e, -d, small ? 5 : 7.32, small ? 2 : 2.44, small ? 1.2 : 2));
  }
}

function rugby(f, L, W) {
  const l = Math.min(100, L - 24), w = Math.min(70, W - 4), ig = Math.min(10, (L - l) / 2 - 1);
  f.stripes(l, w, 10);
  f.box(-l / 2 - ig, -w / 2, l / 2 + ig, w / 2);
  f.line(0, -w / 2, 0, w / 2);
  for (const t of [-w / 2 + 5, w / 2 - 5]) f.dashed(-l / 2 + 5, t, l / 2 - 5, t, 1, 4);
  for (const d of [-1, 1]) {
    const e = (d * l) / 2;
    f.line(e, -w / 2, e, w / 2, C.white, 0.14);
    f.line(d * (l / 2 - 22), -w / 2, d * (l / 2 - 22), w / 2);
    f.dashed(d * 10, -w / 2, d * 10, w / 2, 2, 2);
    const base = f.ground(e, 0);
    for (const t of [-2.8, 2.8]) {
      f.rod([e, 0, t], [e, 11, t], 0.07, C.post, base);
      f.put(new THREE.CylinderGeometry(0.28, 0.28, 1.8, 10), e, 0.9, t, C.pad, base);
      f.post(e, t, 0.28, 11, base);
    }
    f.rod([e, 3, -2.8], [e, 3, 2.8], 0.07, C.post, base);
    f.goals.push(mouth(f, e, d, 2.8 - 0.07, 3, 0, 0.07));
  }
}

function hockey(f, L, W) {
  const l = Math.min(91.4, L - 4), w = Math.min(55, W - 4), k = Math.min(1, w / 55);
  f.stripes(l, w, 12);
  f.box(-l / 2, -w / 2, l / 2, w / 2);
  f.line(0, -w / 2, 0, w / 2);
  for (const d of [-1, 1]) {
    const e = (d * l) / 2, r = 14.63 * k;
    f.line(d * (l / 2 - 22.9 * k), -w / 2, d * (l / 2 - 22.9 * k), w / 2);
    f.line(e - d * r, -1.83, e - d * r, 1.83);
    f.arc(e, 1.83, r, d > 0 ? Math.PI / 2 : 0, d > 0 ? Math.PI : Math.PI / 2);
    f.arc(e, -1.83, r, d > 0 ? Math.PI : -Math.PI / 2, d > 0 ? Math.PI * 1.5 : 0);
    f.disk(e - d * 6.475, 0, 0.12, C.white);
    goal(f, e, -d, 3.66, 2.14, 1.2, 0.05);
  }
}

/** A hoop facing +dir from the baseline at s. Returns its rim (centre, radius) and backboard (centre, facing, half sizes) in world space. */
function hoop(f, s, dir) {
  const base = f.ground(s, 0), pole = s - dir * 1.0;
  f.rod([pole, 0, 0], [pole, 3.45, 0], 0.08, C.dark, base);
  f.rod([pole, 3.3, 0], [s + dir * 0.05, 3.3, 0], 0.05, C.dark, base);
  f.put(new THREE.BoxGeometry(1.8, 1.05, 0.04), s + dir * 0.1, 3.38, 0, C.white, base);
  f.put(new THREE.BoxGeometry(0.59, 0.45, 0.01), s + dir * 0.125, 3.25, 0, C.rim, base);
  f.put(new THREE.TorusGeometry(0.23, 0.015, 4, 12), s + dir * 0.38, 3.05, 0, C.rim, base, Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, cs = s + dir * 0.38;
    f.rod([cs + Math.cos(a) * 0.23, 3.05, Math.sin(a) * 0.23], [cs + Math.cos(a) * 0.14, 2.65, Math.sin(a) * 0.14], 0.008, C.net, base);
  }
  f.post(pole, 0, 0.1, 3.4, base);
  const [rx, rz] = f.w(s + dir * 0.38, 0), [bx, bz] = f.w(s + dir * 0.1, 0);
  return { x: rx, y: base + 3.05, z: rz, r: 0.23, nx: f.ux * dir, nz: f.uz * dir, board: { x: bx, y: base + 3.38, z: bz, hw: 0.9, hh: 0.525, hd: 0.02 } };
}

function basketball(f, L, W, surface) {
  f.rect(-L / 2, -W / 2, L / 2, W / 2, surface === 'concrete' ? C.concrete : C.hard);
  const full = L >= 22, l = full ? Math.min(28, L - 2) : Math.min(14, L - 1), w = Math.min(15, W - 1), k = Math.min(1, w / 15);
  const s0 = full ? -l / 2 : -L / 2 + 0.5, s1 = full ? l / 2 : s0 + l;
  f.box(s0, -w / 2, s1, w / 2);
  if (full) {
    f.line(0, -w / 2, 0, w / 2);
    f.arc(0, 0, 1.8 * k, 0, Math.PI * 2);
  }
  for (const d of full ? [-1, 1] : [-1]) {
    const e = d < 0 ? s0 : s1, inw = -d, kd = 5.8 * k, kw = 2.45 * k, hs = e + inw * 1.575;
    const a = Math.min(e, e + inw * kd), b = Math.max(e, e + inw * kd);
    f.rect(a, -kw, b, kw, C.key, FILL2);
    f.box(a, -kw, b, kw);
    f.arc(e + inw * kd, 0, 1.8 * k, inw > 0 ? -Math.PI / 2 : Math.PI / 2, inw > 0 ? Math.PI / 2 : Math.PI * 1.5);
    const r3 = 6.75 * k, t3 = Math.min(6.6 * k, w / 2 - 0.3), a3 = Math.asin(t3 / r3), s3 = hs + inw * Math.cos(a3) * r3;
    for (const t of [-t3, t3]) f.line(e, t, s3, t);
    f.arc(hs, 0, r3, inw > 0 ? -a3 : Math.PI - a3, inw > 0 ? a3 : Math.PI + a3);
    f.hoops.push(hoop(f, e + inw * 1.2, inw));
    if (!f.spot) f.spot = f.w(e + inw * kd, 0);
  }
}

function tennis(f, L, W, pickle) {
  const cl = pickle ? 13.41 : 23.77, cw = pickle ? 6.1 : 10.97, k = Math.min(1, (L - 1) / cl, (W - 0.6) / cw);
  const l = cl * k, w = cw * k;
  f.rect(-L / 2, -W / 2, L / 2, W / 2, C.apron);
  f.rect(-l / 2, -w / 2, l / 2, w / 2, C.court, FILL2);
  f.box(-l / 2, -w / 2, l / 2, w / 2);
  if (pickle) {
    const kz = 2.13 * k;
    for (const s of [-kz, kz]) f.line(s, -w / 2, s, w / 2);
    for (const d of [-1, 1]) f.line(d * kz, 0, (d * l) / 2, 0);
    net(f, w / 2 + 0.3, 0.1, 0.86, 0.91);
    return;
  }
  const sw = 4.115 * k, sv = 6.4 * k;
  for (const t of [-sw, sw]) f.line(-l / 2, t, l / 2, t);
  for (const s of [-sv, sv]) f.line(s, -sw, s, sw);
  f.line(-sv, 0, sv, 0);
  for (const d of [-1, 1]) f.line((d * l) / 2, 0, (d * l) / 2 - d * 0.2, 0);
  net(f, w / 2 + 0.914 * k, 0.05, 0.95, 1.07);
}

function volleyball(f, L, W) {
  f.rect(-L / 2, -W / 2, L / 2, W / 2, C.sand);
  const l = Math.min(16, L - 1), w = Math.min(8, W - 1);
  f.box(-l / 2, -w / 2, l / 2, w / 2, C.tape, 0.06);
  net(f, w / 2 + 0.9, 1.43, 2.43, 2.55);
}

function pingpong(f, L, W) {
  const ns = Math.max(1, Math.min(3, Math.floor(L / 6))), nt = Math.max(1, Math.min(2, Math.floor(W / 5)));
  for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) {
    const s = -L / 2 + (L * (i + 0.5)) / ns, t = -W / 2 + (W * (j + 0.5)) / nt, base = f.ground(s, t);
    f.put(new THREE.BoxGeometry(1.525, 0.04, 2.74), s, 0.74, t, C.table, base);
    f.put(new THREE.BoxGeometry(0.03, 0.006, 2.74), s, 0.763, t, C.white, base);
    for (const e of [-1.355, 1.355]) f.put(new THREE.BoxGeometry(1.525, 0.006, 0.03), s + e, 0.763, t, C.white, base);
    f.put(new THREE.BoxGeometry(1.7, 0.15, 0.03), s, 0.835, t, C.steel, base);
    for (const e of [-0.8, 0.8]) f.put(new THREE.BoxGeometry(1.1, 0.72, 0.25), s + e, 0.36, t, C.concrete, base);
    f.wall(s, t, 1.37, 0.77, 0.78, base, ARCH);
  }
}

/** A ball diamond with home plate at the narrow end of the fan: dirt infield, grass square, bases, mound, foul lines to the edge and a backstop. */
function diamond(f, o, a, B) {
  const pts = [];
  for (let i = 0; i < a.p.length; i += 2) {
    const dx = a.p[i] - o.x, dz = a.p[i + 1] - o.z;
    pts.push([dx * o.ux + dz * o.uz, -dx * o.uz + dz * o.ux]);
  }
  const spread = (lo) => {
    let t0 = Infinity, t1 = -Infinity;
    for (const [s, t] of pts) if (lo ? s < -o.L * 0.35 : s > o.L * 0.35) { t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    return [t1 - t0, (t0 + t1) / 2];
  };
  const [wa, ca] = spread(true), [wb, cb] = spread(false);
  const d = wa <= wb ? 1 : -1, hs = -d * (o.L / 2 - Math.max(4, o.L * 0.06)), ht = d > 0 ? ca : cb;
  const k = B / 27.43, sm = 18.44 * k, R = 29 * k, c = B / Math.SQRT2;
  const S = (u, v) => [hs + d * u, ht + v];
  const sx = (sm + Math.sqrt(2 * R * R - sm * sm)) / 2, phi = Math.atan2(sx, sx - sm);
  const dirt = [S(0, 0)];
  for (let i = 0; i <= 16; i++) {
    const q = -phi + (2 * phi * i) / 16;
    dirt.push(S(sm + Math.cos(q) * R, Math.sin(q) * R));
  }
  f.poly(dirt, C.dirt, FILL);
  const g = 0.86;
  f.poly([S(c - c * g, 0), S(c, c * g), S(c + c * g, 0), S(c, -c * g)], C.infield, FILL2);
  const [ms, mt] = S(sm, 0), [ps, pt] = S(0, 0);
  f.disk(ms, mt, 2.74 * k, C.dirt, FILL2 + 0.004);
  f.disk(ps, pt, 4 * k, C.dirt, FILL2 - 0.003, 16);
  for (const [u, v] of [[c, c], [2 * c, 0], [c, -c]]) {
    const [bs, bt] = S(u, v);
    f.rect(bs - 0.19, bt - 0.19, bs + 0.19, bt + 0.19, C.white, LINE);
  }
  f.poly([S(0.43, 0), S(0.22, 0.22), S(0, 0.22), S(0, -0.22), S(0.22, -0.22)], C.white, LINE);
  f.disk(ms, mt, 0.3, C.white, LINE);
  for (const side of [-1, 1]) {
    let len = 0;
    for (let u = 2; u < 130; u += 2) {
      const [x, z] = f.w(...S(u / Math.SQRT2, (side * u) / Math.SQRT2));
      if (!pointInRing(a.p, x, z)) break;
      len = u;
    }
    f.line(ps, pt, ...S(len / Math.SQRT2, (side * len) / Math.SQRT2));
  }
  const base = f.ground(ps, pt), rb = Math.max(6, 18 * k), posts = [];
  for (let i = 0; i <= 6; i++) {
    const q = Math.PI - 1.1 + (2.2 * i) / 6;
    posts.push(S(Math.cos(q) * rb, Math.sin(q) * rb));
  }
  for (let i = 0; i < posts.length; i++) {
    const [s, t] = posts[i];
    f.rod([s, 0, t], [s, 4, t], 0.05, C.fence, base);
    if (i === 0) continue;
    const [s0, t0] = posts[i - 1];
    for (const y of [0.05, 1.3, 2.6, 4]) f.rod([s0, y, t0], [s, y, t], 0.02, C.fence, base);
    for (let j = 1; j < 6; j++) f.rod([s0 + ((s - s0) * j) / 6, 0, t0 + ((t - t0) * j) / 6], [s0 + ((s - s0) * j) / 6, 4, t0 + ((t - t0) * j) / 6], 0.008, C.fence, base);
    f.fence(s0, t0, s, t, 4, base);
  }
}

/** Lane lines of an oval running track fitted to the outer ring: two straights and two bends, 1.22 m lanes. */
function track(f, L, W) {
  const R0 = W / 2 - 0.3, S = L - W, lanes = Math.min(8, Math.floor((R0 - 30) / 1.22));
  if (S <= 0 || lanes < 3) return;
  for (let k = 0; k <= lanes; k++) {
    const r = R0 - k * 1.22;
    for (const t of [-r, r]) f.line(-S / 2, t, S / 2, t, C.lane, 0.12);
    f.arc(S / 2, 0, r, -Math.PI / 2, Math.PI / 2, C.lane, 0.12);
    f.arc(-S / 2, 0, r, Math.PI / 2, Math.PI * 1.5, C.lane, 0.12);
  }
  f.line(S / 2, -R0, S / 2, -(R0 - lanes * 1.22), C.lane, 0.15);
}

const SPORTS = ['soccer', 'rugby', 'field_hockey', 'basketball', 'tennis', 'pickleball', 'beachvolleyball', 'volleyball', 'table_tennis', 'baseball', 'softball', 'running', 'multi'];

/**
 * Court and field markings, goals, hoops and nets on OSM pitches by their sport (areas[].sp), and lanes on the
 * running track. Thunderbird Stadium's field is drawn by landmarks. One merged mesh per 512 m tile, shown while one
 * of its pitches is in marking range. Returns each pitch with goals or hoops as a venue (`venues`) for the pickup sports.
 */
export function addSports({ data, group, paint, drape }) {
  const own = { objects: [], colliders: GROUP };
  const bowl = data.areas.find((a) => a.n === 'Thunderbird Stadium');
  const tiles = new Map(), venues = [];
  for (const a of data.areas) {
    const sp = (a.sp || '').split(';').find((v) => SPORTS.includes(v));
    if (!sp || (a.t !== 'pitch' && a.t !== 'track') || (sp === 'running' && !a.h)) continue;
    const ball = sp === 'baseball' || sp === 'softball';
    const o = fit(a.p, ball);
    if (bowl && bowl !== a && pointInRing(bowl.p, o.x, o.z)) continue;
    const key = Math.floor(o.x / TILE) + '_' + Math.floor(o.z / TILE);
    if (!tiles.has(key)) {
      const t = { p: [], n: [], c: [], parts: [], at: [] };
      t.d = drape(t);
      tiles.set(key, t);
    }
    const turf = a.s === 'artificial_turf' && !ball;
    const T = tiles.get(key), f = framer(T, turf ? { ...o, stripe: C.turfStripe } : o), { L, W } = o;
    T.at.push([o.x, o.z, Math.hypot(L, W) / 2]);
    if (turf) f.rect(-L / 2, -W / 2, L / 2, W / 2, C.turf, FILL - 0.006);
    if (sp === 'soccer' && SPLIT[a.n]) {
      const n = SPLIT[a.n];
      for (let i = 0; i < n; i++) {
        const off = -L / 2 + (L * (i + 0.5)) / n, g = framer(T, { x: o.x + o.ux * off, z: o.z + o.uz * off, ux: -o.uz, uz: o.ux, stripe: turf && C.turfStripe });
        soccer(g, W, L / n);
        f.goals.push(...g.goals);
      }
    } else if (sp === 'soccer' || sp === 'multi') { if (L > 30 && W > 20) soccer(f, L, W); }
    else if (sp === 'rugby') { if (L > 70) rugby(f, L, W); }
    else if (sp === 'field_hockey') hockey(f, L, W);
    else if (sp === 'basketball') {
      const n = Math.max(1, Math.min(3, Math.floor(W / 16.5)));
      for (let i = 0; i < n; i++) {
        const off = -W / 2 + (W * (i + 0.5)) / n, g = framer(T, { ...o, x: o.x - o.uz * off, z: o.z + o.ux * off, hoops: f.hoops });
        basketball(g, L, W / n, a.s);
        f.spot ||= g.spot;
      }
    } else if (sp === 'tennis' || sp === 'pickleball') tennis(f, L, W, sp === 'pickleball');
    else if (sp === 'beachvolleyball' || sp === 'volleyball') volleyball(f, L, W);
    else if (sp === 'table_tennis') pingpong(f, L, W);
    else if (ball) diamond(f, o, a, Math.min(sp === 'baseball' ? 27.43 : 18.29, (L - 4) / 3.3));
    else track(f, L, W);
    if (f.goals.length || f.hoops.length) venues.push({ name: a.n || null, sport: sp, surface: a.s || null, ring: a.p, x: o.x, z: o.z, ux: o.ux, uz: o.uz, L, W, goals: f.goals, hoops: f.hoops, spot: f.spot });
  }

  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const meshes = [];
  for (const t of tiles.values()) {
    const props = t.parts.length ? bake(t.parts) : null;
    const join = (arr, name) => (props ? [...arr, ...props.attributes[name].array] : arr);
    if (!t.p.length && !props) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(join(t.p, 'position'), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(join(t.n, 'normal'), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(join(t.c, 'color'), 3));
    g.computeBoundingSphere();
    props?.dispose();
    const m = new THREE.Mesh(g, mat);
    m.name = 'sports';
    m.receiveShadow = true;
    m.visible = false;
    m.userData.at = t.at;
    group.add(m);
    own.objects.push(m);
    meshes.push(m);
  }

  let fx = Infinity, fz = Infinity, rev = -1;
  return {
    ...own,
    venues,
    update(focus) {
      if (!focus || (Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 10 && rev === QUALITY.rev)) return;
      fx = focus.x;
      fz = focus.z;
      rev = QUALITY.rev;
      const reach = QUALITY.markRange * 1.5;
      for (const m of meshes) m.visible = m.userData.at.some(([x, z, r]) => Math.hypot(x - fx, z - fz) < reach + r);
    },
  };
}
