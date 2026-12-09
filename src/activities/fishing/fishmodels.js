import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { Studio } from '../../render/studio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const col = (hex) => new THREE.Color(hex);
const mix = (a, b, t) => a.clone().lerp(b, t);
const hash = (a, b) => {
  let h = Math.imul(a + 0x9e37, 374761393) ^ Math.imul(b + 0x7f4a, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const UP = V(0, 1, 0);
const INK = col('#1d1f23'), WHITE = col('#f4f1ea');

class Shape {
  constructor() {
    this.pos = [];
    this.col = [];
  }

  tri(a, b, c, ca, cb = ca, cc = ca) {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }

  quad(a, b, c, d, ca, cb = ca, cc = ca, cd = ca) {
    this.tri(a, b, c, ca, cb, cc);
    this.tri(a, c, d, ca, cc, cd);
  }

  add(geo, color, m) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      this.pos.push(v.x, v.y, v.z);
      const c = typeof color === 'function' ? color(v, Math.floor(i / 3)) : color;
      this.col.push(c.r, c.g, c.b);
    }
  }

  limb(a, b, r0, color, r1 = r0, sides = 5) {
    const dir = b.clone().sub(a), len = dir.length();
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()), V(1, 1, 1));
    this.add(new THREE.CylinderGeometry(r1, r0, len, sides, 1), color, m);
  }

  box(w, h, d, at, color, rot) {
    const m = new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(rot || new THREE.Euler()), V(1, 1, 1));
    this.add(new THREE.BoxGeometry(w, h, d), color, m);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const PS = [0, 0.15, 0.35, 0.6, 0.85, 1];
const ST = [0, 0.05, 0.14, 0.19, 0.35, 0.5, 0.65, 0.8, 0.92, 1];

function fishShape(L, seed) {
  const s = new Shape();
  const back = col(L.back), belly = col(L.belly), fin = L.fin ? col(L.fin) : mix(col(L.back), INK, 0.25);
  const H = 1 / (L.len || 3), W = L.W ?? 0.42, flat = !!L.flat, head = L.head || 0;
  const eel = L.tail === 'eel' || L.tail === 'whip';
  const tailLen = eel ? 0 : 0.17, bodyLen = 1 - tailLen;
  const P = L.prof || (flat ? [0.3, 0.9, 1, 0.92, 0.6, 0.25] : [0.25, 0.85, 1, 0.82, 0.45, 0.22]);
  const prof = (u) => {
    for (let i = 1; i < PS.length; i++) if (u <= PS[i]) return P[i - 1] + (P[i] - P[i - 1]) * (u - PS[i - 1]) / (PS[i] - PS[i - 1]);
    return P[P.length - 1];
  };
  const X = (u) => 0.5 - u * bodyLen;
  const hh = (u) => (prof(u) * H) / 2;
  const hw = (u) => hh(u) * W * (1 + head * 0.7 * Math.max(0, 1 - u / 0.4));
  const N = 8;
  const ring = ST.map((u) => Array.from({ length: N }, (_, k) => {
    const a = (k / N) * Math.PI * 2;
    return V(X(u), Math.cos(a) * hh(u), Math.sin(a) * hw(u));
  }));
  const side = (p, u) => (flat ? -p.z / Math.max(1e-4, hw(u)) : p.y / Math.max(1e-4, hh(u)));
  const vcol = (p, u) => {
    const t = side(p, u);
    return t > 0.35 ? back : t < -0.35 ? belly : mix(belly, back, (t + 0.35) / 0.7);
  };
  const pattern = (i, k) => {
    const am = ((k + 0.5) / N) * Math.PI * 2, cy = Math.cos(am), cz = Math.sin(am);
    const up = flat ? -cz : cy;
    if (L.crown && i <= 2 && up > 0.3) return col(L.crown);
    if (L.throat && i >= 1 && i <= 2 && cy < -0.5) return col(L.throat);
    if (L.ear && i === 3 && cy > 0 && cy < 0.5) return col(L.ear);
    if (L.stripe && i >= 2 && i <= 7 && cy > 0 && cy < 0.5) return col(L.stripe);
    if (L.bars && (i === 4 || i === 6 || i === 8) && up > -0.2) return col(L.bars);
    if (L.patches && i >= 1 && up > -0.1) {
      const h = hash((i >> 1) + seed, k >> 1);
      if (h > 0.82 && L.patches2) return col(L.patches2);
      if (h > 0.45) return col(L.patches);
    }
    if (L.scutes && i % 2 === 0 && i > 0 && (up > 0.9 || (cy > 0 && cy < 0.5))) return col(L.scutes);
    if (L.spots && i >= 1 && up > 0.05 && hash(i + seed * 7, k) < 0.38) return col(L.spots);
    if (i === 2 && !flat && !L.patches && !L.crown) return mix(vcol(ring[i][k], ST[i]), INK, 0.3);
    return null;
  };
  for (let i = 0; i < ST.length - 1; i++) {
    for (let k = 0; k < N; k++) {
      const k2 = (k + 1) % N;
      const a = ring[i][k], b = ring[i + 1][k], c = ring[i + 1][k2], d = ring[i][k2];
      const f = pattern(i, k);
      if (f) s.quad(a, b, c, d, f);
      else s.quad(a, b, c, d, vcol(a, ST[i]), vcol(b, ST[i + 1]), vcol(c, ST[i + 1]), vcol(d, ST[i]));
    }
  }
  const nose = V(0.5 + (L.snout ? 0.12 : 0.025), -hh(0) * (L.snout ? 0.7 : 0.15), 0);
  const tailTip = V(X(1) - (L.tail === 'whip' ? 0.38 : L.tail === 'eel' ? 0.05 : 0), 0, 0);
  for (let k = 0; k < N; k++) {
    const k2 = (k + 1) % N;
    const a = ring[0][k], b = ring[0][k2];
    s.tri(a, b, nose, vcol(a, 0), vcol(b, 0), k >= 2 && k <= 5 ? mix(belly, INK, 0.4) : vcol(nose, 0));
    const c = ring[ST.length - 1][k], d = ring[ST.length - 1][k2];
    s.tri(c, d, tailTip, vcol(c, 1), vcol(d, 1), L.tail === 'whip' ? back : vcol(tailTip, 1));
  }

  const strip = (u0, u1, n, hf, bottom = false, bars = null) => {
    const sg = bottom ? -1 : 1;
    for (let j = 0; j < n; j++) {
      const ua = u0 + ((u1 - u0) * j) / n, ub = u0 + ((u1 - u0) * (j + 1)) / n;
      const c = bars && j % 2 ? bars : fin;
      s.quad(V(X(ua), sg * hh(ua) * 0.9, 0), V(X(ua), sg * (hh(ua) + hf(j / n) * H), 0), V(X(ub), sg * (hh(ub) + hf((j + 1) / n) * H), 0), V(X(ub), sg * hh(ub) * 0.9, 0), c);
    }
  };
  const spikes = (u0, u1, n, h) => {
    for (let j = 0; j < n; j++) {
      const ua = u0 + ((u1 - u0) * j) / n, ub = u0 + ((u1 - u0) * (j + 1)) / n;
      s.tri(V(X(ua), hh(ua) * 0.9, 0), V(X(ua + (ub - ua) * 0.3), hh(ua) + h * H * (1 - (0.4 * j) / n), 0), V(X(ub), hh(ub) * 0.9, 0), fin);
    }
  };
  const spine = (u, h, w = 0.03) => s.tri(V(X(u - w), hh(u) * 0.9, 0), V(X(u + w * 0.2), hh(u) + h * H, 0), V(X(u + w), hh(u) * 0.9, 0), fin);
  switch (L.dorsal || 'soft') {
    case 'adipose':
      strip(0.3, 0.52, 3, (t) => 0.42 * (1 - t) + 0.08);
      strip(0.8, 0.86, 1, () => 0.12);
      break;
    case 'spiny':
      spikes(0.2, 0.58, 6, 0.42);
      strip(0.58, 0.8, 2, (t) => 0.28 * (1 - t) + 0.06);
      break;
    case 'quill':
      spikes(0.2, 0.62, 6, 0.75);
      break;
    case 'long':
      strip(0.24, 0.9, 6, (t) => 0.24 - 0.1 * t);
      break;
    case 'fringe':
      strip(0.06, 0.96, 9, () => 0.14, false, L.finBars ? col(L.finBars) : null);
      strip(0.25, 0.96, 7, () => 0.14, true, L.finBars ? col(L.finBars) : null);
      break;
    case 'three':
      for (const u of [0.25, 0.34, 0.43]) spine(u, 0.55, 0.02);
      break;
    case 'shark':
      s.tri(V(X(0.33), hh(0.33) * 0.9, 0), V(X(0.45), hh(0.45) + 0.5 * H, 0), V(X(0.5), hh(0.5) * 0.9, 0), fin);
      s.tri(V(X(0.68), hh(0.68) * 0.9, 0), V(X(0.78), hh(0.78) + 0.3 * H, 0), V(X(0.8), hh(0.8) * 0.9, 0), fin);
      break;
    case 'spike':
      spine(0.24, 0.85, 0.04);
      strip(0.34, 0.92, 5, () => 0.08);
      break;
    case 'eel':
      strip(0.14, 1, 8, (t) => 0.14 * (1 - t * 0.5));
      strip(0.5, 1, 5, (t) => 0.12 * (1 - t * 0.5), true);
      break;
    default:
      strip(0.32, 0.6, 3, (t) => 0.4 * (1 - t) + 0.08);
  }
  if (!['fringe', 'eel'].includes(L.dorsal)) strip(0.62, 0.8, 2, (t) => 0.2 * (1 - t) + 0.05, true);

  const xt = X(1), hb = hh(1) * 0.9, Ht = (flat ? 0.32 : 0.5) * H, tl = tailLen;
  const bt = V(xt, hb, 0), bb = V(xt, -hb, 0), mid = V(xt, 0, 0);
  switch (L.tail || 'fork') {
    case 'fork':
    case 'moon': {
      const n = V(xt - tl * (L.tail === 'moon' ? 0.3 : 0.5), 0, 0), tt = V(xt - tl, Ht * (L.tail === 'moon' ? 1.1 : 1), 0), tb = V(xt - tl, -Ht * (L.tail === 'moon' ? 1.1 : 1), 0);
      s.tri(bt, tt, n, fin);
      s.tri(bt, n, bb, fin);
      s.tri(bb, n, tb, fin);
      break;
    }
    case 'round': {
      const pts = [bt];
      for (let a = -60; a <= 60; a += 20) pts.push(V(xt - tl * Math.cos((a * Math.PI) / 180) * 1.05, -Math.sin((a * Math.PI) / 180) * Ht * 1.1, 0));
      pts.push(bb);
      for (let i = 0; i < pts.length - 1; i++) s.tri(mid, pts[i], pts[i + 1], L.finBars && i % 2 ? col(L.finBars) : fin);
      break;
    }
    case 'square':
      s.quad(bt, V(xt - tl, Ht * 0.85, 0), V(xt - tl, -Ht * 0.85, 0), bb, fin);
      break;
    case 'shark': {
      const up = V(xt - tl * 1.35, Ht * 1.15, 0), n = V(xt - tl * 0.5, -0.02 * H, 0), lo = V(xt - tl * 0.75, -Ht * 0.6, 0);
      s.tri(bt, up, n, fin);
      s.tri(bt, n, bb, fin);
      s.tri(bb, n, lo, fin);
      break;
    }
  }

  for (const sg of flat ? [] : [-1, 1]) {
    const big = L.fins === 'wing' ? 1 : 0, shark = L.fins === 'shark' ? 1 : 0;
    const u0 = 0.2, u1 = big ? 0.3 : 0.25, ut = big ? 0.52 : 0.38;
    s.tri(V(X(u0), -hh(u0) * 0.2, sg * hw(u0) * 0.95), V(X(u1), -hh(u1) * 0.5, sg * hw(u1) * 0.95), V(X(ut), -hh(ut) * (big ? 0.3 : shark ? 1 : 0.6), sg * (hw(ut) + (big ? 0.6 : shark ? 0.32 : 0.14) * H)), fin);
  }

  const ue = 0.07 + head * 0.03, e = 0.07 * H * (L.eye || 1) + 0.008;
  const eyeCol = L.eye ? col('#7fd0a0') : WHITE;
  const eyes = flat ? [[-1, 0.5], [-1, 0.05]] : [[-1, 0.3], [1, 0.3]];
  for (const [sg, yy] of eyes) {
    const z = sg * hw(ue) * (flat ? 0.6 : 0.85), y = hh(ue) * yy;
    s.box(e, e, e * 0.5, V(X(ue), y, z), eyeCol);
    s.box(e * 0.55, e * 0.55, e * 0.5, V(X(ue) + e * 0.05, y, z + sg * e * 0.22), INK);
  }
  if (L.teeth) {
    const mouth = mix(belly, INK, 0.6), tooth = WHITE;
    for (const sg of [-1, 1]) {
      for (let j = 0; j < 7; j++) {
        const u = 0.015 + j * 0.018, y = -hh(u) * 0.42, z = sg * hw(u) * 0.97, w = 0.006;
        s.quad(V(X(u) + w, y + 0.004, z), V(X(u) - w * 2, y + 0.004, z), V(X(u) - w * 2, y - 0.006, z), V(X(u) + w, y - 0.006, z), mouth);
        s.tri(V(X(u) + w * 0.8, y, z + sg * 0.001), V(X(u) - w * 0.8, y, z + sg * 0.001), V(X(u), y - 0.016, z + sg * 0.001), tooth);
      }
    }
  }
  if (L.barbels) {
    for (const sg of [-1, 1]) s.tri(V(X(0.02), -hh(0.02) * 0.6, sg * hw(0.02) * 0.5), V(X(0.04), -hh(0.04) * 0.6, sg * hw(0.04) * 0.5), V(X(0.06), -hh(0.04) - 0.12 * H, sg * hw(0.04) * 0.7), mix(belly, back, 0.5));
  }
  return s.geometry();
}

function crabShape(L) {
  const s = new Shape(), back = col(L.back), belly = col(L.belly), tips = col(L.tips);
  const shade = (v) => (v.y > 0.02 ? back : belly);
  s.add(new THREE.CylinderGeometry(0.5, 0.44, 0.16, 10, 1).scale(1, 1, 0.66), shade);
  s.add(new THREE.SphereGeometry(0.47, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 0.64).translate(0, 0.07, 0), (v) => (Math.abs(v.x) < 0.12 && v.z < -0.1 ? mix(back, INK, 0.25) : back));
  for (const sg of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const z = -0.08 + j * 0.11, root = V(sg * 0.4, 0, z), knee = V(sg * 0.68, 0.14, z + (j - 1.5) * 0.07), foot = V(sg * 0.84, -0.18, z + (j - 1.5) * 0.12);
      s.limb(root, knee, 0.04, back, 0.035);
      s.limb(knee, foot, 0.035, back, 0.012);
    }
    const sh = V(sg * 0.26, 0, -0.26), el = V(sg * 0.44, 0.06, -0.46), palm = V(sg * 0.36, 0.08, -0.66);
    s.limb(sh, el, 0.06, back, 0.055);
    s.limb(el, palm, 0.06, back, 0.08);
    s.box(0.16, 0.12, 0.2, palm, back, new THREE.Euler(0, sg * 0.4, 0));
    s.limb(V(sg * 0.34, 0.11, -0.74), V(sg * 0.26, 0.11, -0.92), 0.04, tips, 0.012, 4);
    s.limb(V(sg * 0.4, 0.04, -0.74), V(sg * 0.3, 0.04, -0.88), 0.035, tips, 0.01, 4);
    s.limb(V(sg * 0.08, 0.12, -0.28), V(sg * 0.09, 0.2, -0.33), 0.016, back);
    s.box(0.04, 0.04, 0.04, V(sg * 0.09, 0.22, -0.34), INK);
  }
  return s.geometry();
}

function octopusShape(L) {
  const s = new Shape(), back = col(L.back), belly = col(L.belly);
  s.add(new THREE.SphereGeometry(0.15, 8, 6).scale(1, 1.5, 1).translate(0, 0.3, 0), (v, f) => (hash(f, 3) < 0.25 ? belly : back));
  for (const sg of [-1, 1]) {
    s.box(0.05, 0.05, 0.03, V(sg * 0.1, 0.17, -0.1), WHITE);
    s.box(0.03, 0.03, 0.03, V(sg * 0.1, 0.17, -0.115), INK);
  }
  for (let a = 0; a < 8; a++) {
    const t = (a / 8) * Math.PI * 2 + 0.2, c = Math.cos(t), sn = Math.sin(t), curl = a % 2 ? 1 : -1;
    const pts = [V(c * 0.08, 0.12, sn * 0.08), V(c * 0.2, 0.02, sn * 0.2), V(c * 0.3, -0.16, sn * 0.3), V(c * 0.32 - sn * 0.05 * curl, -0.36, sn * 0.32 + c * 0.05 * curl), V(c * 0.26 - sn * 0.12 * curl, -0.52, sn * 0.26 + c * 0.12 * curl), V(c * 0.2 - sn * 0.06 * curl, -0.6, sn * 0.2 + c * 0.06 * curl)];
    const r = [0.06, 0.05, 0.04, 0.03, 0.018, 0.006];
    for (let i = 0; i < pts.length - 1; i++) s.limb(pts[i], pts[i + 1], r[i], (v) => (v.x * c + v.z * sn < Math.hypot(v.x, v.z) * 0.92 ? belly : back), r[i + 1], 5);
  }
  return s.geometry();
}

function frogShape(L) {
  const s = new Shape(), back = col(L.back), belly = col(L.belly), spots = col(L.spots);
  s.add(new THREE.SphereGeometry(0.42, 9, 6).scale(1, 0.55, 0.78), (v, f) => (v.y < -0.04 ? belly : hash(f, 9) < 0.22 ? spots : back));
  for (const sg of [-1, 1]) {
    s.add(new THREE.SphereGeometry(0.07, 6, 4).translate(0.24, 0.17, sg * 0.15), (v) => (v.x > 0.29 ? INK : col('#c9a43a')));
    s.add(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 8).rotateX(Math.PI / 2).translate(0.1, 0.07, sg * 0.3), mix(back, INK, 0.3));
    s.limb(V(-0.22, -0.08, sg * 0.24), V(0.02, -0.12, sg * 0.46), 0.07, back, 0.06);
    s.limb(V(0.02, -0.12, sg * 0.46), V(-0.3, -0.2, sg * 0.44), 0.055, back, 0.04);
    s.box(0.2, 0.025, 0.1, V(-0.36, -0.22, sg * 0.44), back);
    s.limb(V(0.2, -0.1, sg * 0.2), V(0.3, -0.22, sg * 0.28), 0.04, back, 0.03);
  }
  return s.geometry();
}

function turtleShape(L) {
  const s = new Shape(), back = col(L.back), belly = col(L.belly), skin = col('#5a6b3a');
  s.add(new THREE.SphereGeometry(0.42, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 0.8), (v, f) => (hash(f, 5) < 0.3 ? mix(back, INK, 0.3) : back));
  s.add(new THREE.CylinderGeometry(0.4, 0.38, 0.05, 8).scale(1, 1, 0.78).translate(0, -0.01, 0), belly);
  s.add(new THREE.SphereGeometry(0.09, 6, 4).scale(1.3, 0.9, 1).translate(0.5, 0.03, 0), skin);
  s.limb(V(0.35, 0.01, 0), V(0.44, 0.03, 0), 0.06, skin);
  for (const sg of [-1, 1]) {
    s.box(0.06, 0.03, 0.02, V(0.5, 0.05, sg * 0.085), col(L.ear));
    s.box(0.025, 0.025, 0.02, V(0.56, 0.06, sg * 0.07), INK);
    s.box(0.16, 0.04, 0.1, V(0.24, -0.03, sg * 0.34), skin, new THREE.Euler(0, sg * 0.5, 0));
    s.box(0.12, 0.04, 0.09, V(-0.26, -0.03, sg * 0.3), skin, new THREE.Euler(0, -sg * 0.4, 0));
  }
  s.limb(V(-0.38, 0, 0), V(-0.5, -0.02, 0), 0.03, skin, 0.005, 4);
  return s.geometry();
}

function junkShape(id, L) {
  const s = new Shape();
  switch (L.t) {
    case 'card':
      s.box(0.086, 0.054, 0.002, V(0, 0, 0), col('#f4f4f0'));
      s.box(0.086, 0.016, 0.0024, V(0, 0.019, 0), col(L.color));
      s.box(0.014, 0.011, 0.0026, V(-0.026, -0.004, 0), col('#d8b04a'));
      break;
    case 'book':
      s.box(0.2, 0.26, 0.036, V(0.006, 0, 0), col('#f1ead8'));
      s.box(0.204, 0.264, 0.004, V(0, 0, 0.02), col('#2e6fa8'));
      s.box(0.204, 0.264, 0.004, V(0, 0, -0.02), col('#2e6fa8'));
      s.box(0.006, 0.264, 0.044, V(-0.1, 0, 0), col('#2e6fa8'));
      s.box(0.15, 0.03, 0.002, V(0.01, 0.07, -0.0225), col('#f2a900'));
      break;
    case 'cookie':
      s.add(new THREE.CylinderGeometry(0.05, 0.048, 0.012, 9).rotateX(Math.PI / 2), col('#d8a35c'));
      for (const [x, y] of [[-0.02, 0.015], [0.018, 0.022], [0.004, -0.01], [0.026, -0.018], [-0.024, -0.02]]) s.box(0.011, 0.011, 0.008, V(x, y, -0.004), col('#4a2a17'));
      break;
    case 'lock':
      s.add(new THREE.TorusGeometry(0.07, 0.009, 4, 8, Math.PI).translate(0, 0.04, 0), col('#9aa3ad'));
      s.limb(V(-0.07, 0.04, 0), V(-0.07, -0.08, 0), 0.009, col('#9aa3ad'));
      s.limb(V(0.07, 0.04, 0), V(0.07, -0.08, 0), 0.009, col('#9aa3ad'));
      s.box(0.18, 0.04, 0.035, V(0, -0.075, 0), col('#2f3a4a'));
      s.box(0.02, 0.02, 0.038, V(0.03, -0.075, 0), col('#f2a900'));
      break;
    case 'boot': {
      const leather = col('#6b4a2f');
      s.box(0.11, 0.2, 0.09, V(-0.03, 0.06, 0), leather);
      s.box(0.24, 0.08, 0.095, V(0.03, -0.06, 0), leather);
      s.box(0.25, 0.022, 0.1, V(0.03, -0.11, 0), col('#3b2a1a'));
      for (let i = 0; i < 4; i++) s.box(0.004, 0.006, 0.07, V(0.026, 0.12 - i * 0.04, 0), col('#e8e1d4'));
      break;
    }
    case 'cone':
      s.add(new THREE.CylinderGeometry(0.018, 0.13, 0.42, 8).translate(0, 0.21, 0), (v) => ((v.y > 0.2 && v.y < 0.27) || (v.y > 0.1 && v.y < 0.15) ? col('#f7f7f4') : col('#f26a1b')));
      s.box(0.3, 0.025, 0.3, V(0, 0.012, 0), col('#f26a1b'));
      break;
    case 'can':
      s.add(new THREE.CylinderGeometry(0.033, 0.033, 0.12, 8), (v) => (Math.abs(v.y) > 0.055 ? col('#c9ced4') : v.y > -0.01 && v.y < 0.025 ? col('#f4f1ea') : col('#c8202e')));
      break;
    case 'kelp': {
      const k = col('#6b6a2a'), kd = col('#4f4a1e');
      s.add(new THREE.SphereGeometry(0.06, 7, 5).scale(1, 1.2, 1), k);
      s.limb(V(0, -0.06, 0), V(0.03, -0.9, 0.02), 0.014, kd, 0.01);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2, x = Math.cos(a) * 0.05, z = Math.sin(a) * 0.05;
        s.quad(V(x, 0.02, z), V(x + Math.cos(a) * 0.04, 0.02, z + Math.sin(a) * 0.04), V(x * 2.4, -0.55 - i * 0.04, z * 2.4), V(x * 1.2, -0.5 - i * 0.05, z * 1.2), i % 2 ? k : kd);
      }
      break;
    }
    case 'bottle': {
      const glass = col('#3f7a5a');
      s.add(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8), (v) => (v.y > -0.02 && v.y < 0.03 ? col('#efe6cc') : glass));
      s.add(new THREE.CylinderGeometry(0.014, 0.04, 0.05, 8).translate(0, 0.105, 0), glass);
      s.add(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8).translate(0, 0.155, 0), glass);
      s.add(new THREE.CylinderGeometry(0.012, 0.012, 0.025, 6).translate(0, 0.19, 0), col('#b08a5a'));
      break;
    }
    case 'ring':
      s.add(new THREE.TorusGeometry(0.011, 0.0028, 5, 12), col('#b6bcc3'));
      break;
    case 'thunderbird': {
      const g = col('#f2b822'), dark = col('#002145');
      s.box(0.07, 0.17, 0.05, V(0, 0, 0), g);
      s.box(0.07, 0.07, 0.055, V(0, 0.11, 0), g);
      s.add(new THREE.ConeGeometry(0.02, 0.06, 4).rotateZ(-Math.PI / 2).translate(0.06, 0.1, 0), g);
      s.box(0.016, 0.016, 0.06, V(0.012, 0.12, 0), dark);
      s.box(0.05, 0.04, 0.06, V(0, 0.155, 0), g, new THREE.Euler(0, 0, 0.6));
      for (const sg of [-1, 1]) {
        const pts = [V(0, 0.06, sg * 0.02), V(0, -0.02, sg * 0.02)];
        const tips = [[0.08, 0.13], [0.16, 0.15], [0.22, 0.1], [0.2, 0.04], [0.15, 0.03], [0.1, -0.01]];
        for (let i = 0; i < tips.length - 1; i++) s.tri(i < 3 ? pts[0] : pts[1], V(0, tips[i][1] * 0.6, sg * tips[i][0]), V(0, tips[i + 1][1] * 0.6, sg * tips[i + 1][0]), i % 2 ? g : mix(g, dark, 0.15));
        s.tri(pts[0], pts[1], V(0, 0.03 * 0.6, sg * 0.1), g);
      }
      s.tri(V(0, -0.08, 0.025), V(0, -0.17, 0.06), V(0, -0.17, -0.06), g);
      s.box(0.02, 0.02, 0.02, V(0.036, 0.0, 0), col('#fff6c8'));
      break;
    }
  }
  return s.geometry();
}

/** A sea serpent one unit long down x, head at +x: a tube that rises and dips in `humps`, a long horse-like head and a mane. */
function serpentShape(L) {
  const s = new Shape(), back = col(L.back), belly = col(L.belly), mane = col(L.mane), r0 = 0.5 / (L.len || 20), N = 64, SIDES = 8;
  const humps = L.humps || 4, rad = (u) => r0 * (u < 0.08 ? 0.75 + u * 3 : u > 0.6 ? Math.max(0.12, 1 - (u - 0.6) * 2.1) : 1);
  const at = (u) => V(0.42 - u * 0.92, Math.max(0, Math.sin(u * humps * Math.PI * 2 - 0.6)) * 0.05 * (1 - u * 0.5) - 0.01, Math.sin(u * 5.5) * 0.02);
  const rings = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = at(u), t = at(Math.min(1, u + 0.01)).sub(at(Math.max(0, u - 0.01))).normalize();
    const side = new THREE.Vector3(0, 0, 1).cross(t).normalize(), up = t.clone().cross(side).normalize().negate();
    rings.push(Array.from({ length: SIDES }, (_, k) => {
      const a = (k / SIDES) * Math.PI * 2;
      return p.clone().addScaledVector(up, Math.cos(a) * rad(u)).addScaledVector(side, Math.sin(a) * rad(u) * 0.9);
    }));
  }
  const shade = (k) => (Math.cos((k / SIDES) * Math.PI * 2) > -0.2 ? back : belly);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < SIDES; k++) {
      const k2 = (k + 1) % SIDES, f = i % 6 === 0 && k === 0 ? mix(back, INK, 0.3) : null;
      s.quad(rings[i][k], rings[i + 1][k], rings[i + 1][k2], rings[i][k2], f || shade(k), f || shade(k), f || shade(k2), f || shade(k2));
    }
    if (i < N * 0.55 && i % 2 === 0) {
      const a = rings[i][0], b = rings[i + 2]?.[0] || rings[i + 1][0];
      s.tri(a, b, a.clone().lerp(b, 0.3).add(V(0, r0 * (1.6 - i / N), 0)), mane);
    }
  }
  const tail = at(1);
  for (let k = 0; k < SIDES; k++) s.tri(rings[N][k], rings[N][(k + 1) % SIDES], tail.clone().add(V(-0.03, 0, 0)), shade(k));
  const neck = at(0), h = r0 * 1.4;
  s.add(new THREE.SphereGeometry(1, 8, 6).scale(h * 2.4, h * 1.05, h * 0.95).translate(neck.x + h * 1.6, neck.y + h * 0.35, neck.z), (v) => (v.y < neck.y + h * 0.05 ? belly : back));
  s.add(new THREE.CylinderGeometry(h * 0.55, h * 0.8, h * 1.6, 7).rotateZ(Math.PI / 2).translate(neck.x + h * 3.6, neck.y + h * 0.1, neck.z), (v) => (v.y < neck.y ? belly : back));
  for (const sg of [-1, 1]) {
    s.box(h * 0.5, h * 0.5, h * 0.2, V(neck.x + h * 2.4, neck.y + h * 0.75, neck.z + sg * h * 0.85), WHITE);
    s.box(h * 0.28, h * 0.28, h * 0.22, V(neck.x + h * 2.5, neck.y + h * 0.75, neck.z + sg * h * 0.92), INK);
    s.limb(V(neck.x + h * 1.6, neck.y + h * 1.1, neck.z + sg * h * 0.4), V(neck.x + h * 0.9, neck.y + h * 2.4, neck.z + sg * h * 0.7), h * 0.22, mane, h * 0.04, 4);
    s.tri(V(neck.x + h * 1.1, neck.y - h * 0.3, neck.z + sg * h), V(neck.x + h * 0.4, neck.y - h * 1.6, neck.z + sg * h * 1.8), V(neck.x - h * 0.4, neck.y - h * 0.5, neck.z + sg * h), mix(back, INK, 0.2));
  }
  return s.geometry();
}

/** A giant octopus one unit across its arms: a mantle, two eyes and eight long arms spread flat, their tips curling up. */
function krakenShape(L) {
  const s = new Shape(), back = col(L.back), belly = col(L.belly), sucker = mix(belly, WHITE, 0.45);
  s.add(new THREE.SphereGeometry(0.075, 10, 8).scale(1.2, 0.9, 1).translate(-0.06, 0.06, 0), (v, f) => (hash(f, 4) < 0.2 ? mix(back, INK, 0.25) : back));
  s.add(new THREE.SphereGeometry(0.05, 9, 6).scale(1, 0.7, 1.1).translate(0.03, 0.02, 0), (v) => (v.y < 0.005 ? belly : back));
  for (const sg of [-1, 1]) {
    s.box(0.03, 0.026, 0.012, V(0.05, 0.045, sg * 0.05), col('#f2d27a'));
    s.box(0.022, 0.008, 0.014, V(0.052, 0.045, sg * 0.054), INK);
  }
  for (let a = 0; a < 8; a++) {
    const t = (a / 8) * Math.PI * 2 + 0.2, c = Math.cos(t), sn = Math.sin(t), curl = a % 2 ? 1 : -1, n = 9;
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n, r = 0.04 + u * 0.44, sw = Math.sin(u * 3.2) * 0.06 * curl * u;
      return V(c * r - sn * sw + 0.02, 0.01 + Math.max(0, u - 0.7) * 0.25 * (1 + (a % 3) * 0.3) - u * 0.02, sn * r + c * sw);
    });
    for (let i = 0; i < n; i++) {
      const r1 = 0.028 * (1 - i / n) + 0.003, r2 = 0.028 * (1 - (i + 1) / n) + 0.003;
      s.limb(pts[i], pts[i + 1], r1, (v) => (v.y < pts[i].y - r1 * 0.3 ? (hash(i, a) < 0.5 ? sucker : belly) : back), r2, 6);
    }
  }
  return s.geometry();
}

/** A squid one unit long, mantle tip at +x: the mantle and its two tail fins, the head and eyes, eight arms and two longer tentacles with clubs. `arms` is the arms' share of the length. */
function squidShape(L) {
  const s = new Shape(), back = col(L.back), belly = col(L.belly), sucker = mix(belly, WHITE, 0.45);
  const R = 0.5 / (L.len || 4.5), body = 1 - (L.arms ?? 0.35), x0 = 0.5, xm = x0 - body * 0.8, xh = x0 - body, N = 8;
  const shade = (v) => (v.y > 0 ? back : v.y < -R * 0.3 ? belly : mix(belly, back, 0.5));
  const prof = [0.05, 0.45, 0.75, 0.92, 1, 1, 0.95, 0.9];
  const ring = prof.map((r, i) => Array.from({ length: N }, (_, k) => {
    const a = (k / N) * Math.PI * 2;
    return V(x0 - ((x0 - xm) * i) / (prof.length - 1), Math.cos(a) * r * R, Math.sin(a) * r * R);
  }));
  for (let i = 0; i < ring.length - 1; i++) {
    for (let k = 0; k < N; k++) {
      const k2 = (k + 1) % N, a = ring[i][k], b = ring[i + 1][k], c = ring[i + 1][k2], d = ring[i][k2];
      s.quad(a, b, c, d, shade(a), shade(b), shade(c), shade(d));
    }
  }
  const fin = mix(back, INK, 0.15), fl = (x0 - xm) * 0.38;
  for (const sg of [-1, 1]) {
    const root = V(x0 - fl * 0.15, 0, sg * R * 0.2), mid = V(x0 - fl * 0.55, 0, sg * R * 0.75);
    s.tri(root, V(x0 - fl * 0.45, 0, sg * R * 2.1), mid, fin);
    s.tri(mid, V(x0 - fl * 0.45, 0, sg * R * 2.1), V(x0 - fl, 0, sg * R * 0.85), fin);
  }
  const hx = (xm + xh) / 2, hr = R * 0.82;
  s.add(new THREE.SphereGeometry(1, 8, 6).scale((xm - xh) * 0.62, hr, hr * 1.05).translate(hx, 0, 0), shade);
  for (const sg of [-1, 1]) {
    const e = hr * 0.55;
    s.box(e, e, e * 0.4, V(hx, hr * 0.1, sg * hr * 0.95), WHITE);
    s.box(e * 0.6, e * 0.6, e * 0.4, V(hx, hr * 0.1, sg * hr * 1.02), INK);
  }
  const reach = xh + 0.5, armEnd = xh - reach * 0.42;
  for (let a = 0; a < 10; a++) {
    const tent = a >= 8, t = tent ? (a === 8 ? 0.4 : -0.4) : (a / 8) * Math.PI * 2 + 0.3, c = Math.cos(t), sn = Math.sin(t), n = tent ? 8 : 6;
    const end = tent ? -0.5 : armEnd, r0 = tent ? R * 0.18 : R * 0.26, curl = a % 2 ? 1 : -1;
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n, spread = R * (0.45 + (tent ? 0.15 : 0.9) * Math.sin(u * 2.6)), sw = Math.sin(u * 3) * R * 0.4 * curl * u;
      return V(xh + R * 0.2 - (xh + R * 0.2 - end) * u, c * spread - sn * sw, sn * spread + c * sw);
    });
    for (let i = 0; i < n; i++) {
      const f = tent ? 1 - (i / n) * 0.5 : 1 - i / n, f2 = tent ? 1 - ((i + 1) / n) * 0.5 : 1 - (i + 1) / n;
      s.limb(pts[i], pts[i + 1], r0 * f + R * 0.03, (v, k) => (hash(i + a * 9, k) < 0.25 ? sucker : back), r0 * f2 + R * 0.03, 5);
    }
    if (tent) s.add(new THREE.SphereGeometry(1, 6, 4).scale(reach * 0.07, R * 0.22, R * 0.16).translate(pts[n].x + reach * 0.04, pts[n].y, pts[n].z), (v, k) => (hash(k, a) < 0.4 ? sucker : back));
  }
  return s.geometry();
}

const HEAD_UP = new Set(['fish', 'frog', 'squid']);

function starTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,245,200,0.8)');
  grad.addColorStop(1, 'rgba(255,240,180,0)');
  g.fillStyle = grad;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, r = i % 2 ? 7 : 31;
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function shinyEnv(renderer) {
  const scene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 16, 8);
  const c = [], p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 10, x = p.getX(i) / 10;
    const k = y > 0.25 ? col('#cfe6ff').lerp(col('#ffffff'), y) : y > -0.05 ? col('#fff4d8').multiplyScalar(1.6 + x * 0.6) : col('#6a5a48');
    c.push(k.r, k.g, k.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(scene, 0.02).texture;
  pm.dispose();
  geo.dispose();
  return env;
}

export class LootModels {
  constructor(renderer, loot) {
    this.renderer = renderer;
    this.loot = loot;
    this.cache = new Map();
    this.env = renderer ? shinyEnv(renderer) : null;
    const flat = { flatShading: true, side: THREE.DoubleSide };
    this.mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, ...flat }), { snow: false });
    this.gold = paintMaterial(new THREE.MeshStandardMaterial({ color: '#ffcf4a', roughness: 0.3, metalness: 0.8, emissive: '#4a2e00', envMap: this.env, envMapIntensity: 1.2, ...flat }), { snow: false });
    this.opal = paintMaterial(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.35, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 820, emissive: '#2a2440', envMap: this.env, envMapIntensity: 1.1, ...flat }), { snow: false });
    this.sparkleMat = new THREE.PointsMaterial({ map: starTexture(), size: 0.2, color: '#fff2c4', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const sp = [];
    for (let i = 0; i < 18; i++) {
      const a = i * 2.39996, y = 1 - (i / 17) * 2, r = Math.sqrt(1 - y * y);
      sp.push(Math.cos(a) * r * 0.75, y * 0.75, Math.sin(a) * r * 0.75);
    }
    this.sparkleGeo = new THREE.BufferGeometry();
    this.sparkleGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    for (const m of [this.mat, this.gold, this.opal]) m.userData.plain = true;
    this.materials = [this.mat, this.gold, this.opal, this.sparkleMat];
    this.icons = new Map();
    this.photos = new Map();
  }

  /** Builds the shapes of `items` now, at boot, so an ambusher's first catch builds nothing mid-fight. */
  prime(items) {
    for (const it of items) this.get(it);
  }

  get(item) {
    let d = this.cache.get(item.id);
    if (d) return d;
    const L = item.model, t = L.t || 'fish';
    const seed = [...item.id].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7) % 97;
    const geo = t === 'fish' ? fishShape(L, seed) : t === 'squid' ? squidShape(L) : t === 'serpent' ? serpentShape(L) : t === 'kraken' ? krakenShape(L) : t === 'crab' ? crabShape(L) : t === 'octopus' ? octopusShape(L) : t === 'frog' ? frogShape(L) : t === 'turtle' ? turtleShape(L) : junkShape(item.id, L);
    const rot = new THREE.Euler(0, 0, HEAD_UP.has(t) ? Math.PI / 2 : 0);
    const box = geo.boundingBox.clone().applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot));
    d = { geo, t, rot, unit: !!item.cm, scale: L.t === 'ring' ? 2.5 : 1, top: new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2), center: box.getCenter(new THREE.Vector3()), radius: box.getSize(new THREE.Vector3()).length() / 2, metal: L.t === 'thunderbird' };
    this.cache.set(item.id, d);
    return d;
  }

  material(item, shiny) {
    if (item.model.t === 'thunderbird') return this.gold;
    return shiny ? (item.shiny === 'gold' ? this.gold : this.opal) : this.mat;
  }

  icon(item, { shiny = false, sil = false } = {}) {
    const key = item.id + (shiny ? '*' : '') + (sil ? '?' : '');
    if (this.icons.has(key)) return this.icons.get(key);
    const url = this.renderer ? this.renderIcon(item, shiny, sil) : '';
    this.icons.set(key, url);
    return url;
  }

  photo(item, { shiny = false, canvas = false } = {}) {
    const key = item.id + (shiny ? '*' : '') + (canvas ? '#' : '');
    if (this.photos.has(key)) return this.photos.get(key);
    let out = canvas ? null : '';
    if (this.renderer) {
      const { mesh, elev } = this.subject(item, shiny, false);
      const backdrop = item.kind === 'junk' || item.kind === 'treasure' ? 'shore' : item.water === 'fresh' ? 'fresh' : 'sea';
      out = this.studio.photo(mesh, { elev, backdrop, seed: item.id, canvas });
    }
    this.photos.set(key, out);
    return out;
  }

  subject(item, shiny, sil) {
    if (!this.studio) {
      this.studio = new Studio(this.renderer);
      this.iconMesh = new THREE.Mesh();
      const flat = { flatShading: true, side: THREE.DoubleSide };
      this.iconMats = {
        mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, ...flat }),
        gold: new THREE.MeshStandardMaterial({ color: '#ffcf4a', roughness: 0.3, metalness: 0.8, emissive: '#4a2e00', envMap: this.env, ...flat }),
        opal: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.35, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 820, emissive: '#2a2440', envMap: this.env, ...flat }),
        sil: new THREE.MeshBasicMaterial({ color: '#4a5560', side: THREE.DoubleSide }),
      };
    }
    const d = this.get(item), m = this.iconMesh, mat = this.material(item, shiny);
    m.geometry = d.geo;
    m.material = sil ? this.iconMats.sil : mat === this.gold ? this.iconMats.gold : mat === this.opal ? this.iconMats.opal : this.iconMats.mat;
    const top = ['crab', 'turtle', 'kraken'].includes(d.t), side = d.t === 'fish' || d.t === 'serpent' || d.t === 'squid';
    m.rotation.set(0, side ? 0 : top ? 0.5 : 0.6, 0);
    return { mesh: m, elev: side ? 0.14 : top ? 0.75 : 0.35 };
  }

  renderIcon(item, shiny, sil) {
    const { mesh, elev } = this.subject(item, shiny, sil);
    return this.studio.icon(mesh, { elev });
  }
}

export class CatchView {
  constructor(models, scene) {
    this.models = models;
    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), models.mat);
    this.mesh.castShadow = true;
    this.sparkle = new THREE.Points(models.sparkleGeo, models.sparkleMat);
    this.sparkle.frustumCulled = false;
    this.pivot.add(this.mesh);
    this.root.add(this.pivot, this.sparkle);
    this.root.visible = false;
    this.item = null;
    scene.add(this.root);
  }

  show(item, cm, shiny) {
    const d = this.models.get(item);
    const k = d.unit ? Math.max(0.08, Math.min(1.6, (cm || item.cm[0]) / 100)) : d.scale;
    this.mesh.geometry = d.geo;
    this.mesh.material = this.models.material(item, shiny);
    this.mesh.rotation.copy(d.rot);
    this.mesh.scale.setScalar(k);
    this.mesh.position.copy(d.top).multiplyScalar(-k);
    this.pivot.rotation.order = 'XYZ';
    this.full = false;
    this.sparkle.visible = shiny;
    this.sparkle.position.copy(d.center).sub(d.top).multiplyScalar(k);
    this.sparkle.scale.setScalar(Math.max(0.35, d.radius * k * 1.3));
    this.item = item;
    this.k = k;
    this.root.visible = true;
  }

  /** Shows a Fabled at its real size (cm), level and centred on the root, for the breach and the release. */
  showFull(item, cm) {
    const d = this.models.get(item), k = (cm || item.cm[0]) / 100;
    this.mesh.geometry = d.geo;
    this.mesh.material = this.models.material(item, false);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.scale.setScalar(k);
    this.mesh.position.copy(d.geo.boundingBox.getCenter(new THREE.Vector3())).multiplyScalar(-k);
    this.sparkle.visible = false;
    this.item = item;
    this.k = k;
    this.full = true;
    this.root.visible = true;
  }

  /** Places a full-size Fabled: root at `at`, facing `yaw`, nose pitched up by `pitch` and rolled by `roll`. */
  pose(at, yaw, pitch = 0, roll = 0) {
    this.root.position.copy(at);
    this.root.rotation.set(0, 0, 0);
    this.pivot.rotation.set(roll, yaw, pitch, 'YZX');
  }

  hide() {
    this.root.visible = false;
    this.item = null;
    this.full = false;
  }

  place(at, time, flop = 0, roll = 0) {
    this.root.position.copy(at);
    this.root.rotation.set(0, 0, roll);
    this.pivot.rotation.set(Math.sin(time * 9) * 0.25 * flop, Math.sin(time * 0.9) * 0.8, Math.sin(time * 7.3) * 0.12 * flop);
    if (this.sparkle.visible) {
      this.sparkle.rotation.y = time * 0.8;
      this.models.sparkleMat.opacity = 0.55 + 0.45 * Math.abs(Math.sin(time * 5));
    }
  }
}
