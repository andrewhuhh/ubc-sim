// Hair geometry: one builder per style in player/hairdata.js HAIR, and the rule that tucks a style under headwear.
// Everything happens when a look is built (player/look.js buildBody), never per frame: a covered style comes out as
// its under-hat shape, with no vertex above the headwear's cut and the hair that met the crown gathered inside it.
// A builder returns parts in body space on the head bone: a geometry in the hair colour, or [geometry, tone] where
// tone is a number (0 to 1, the hair colour faded toward the skin: a fade's sides) or a colour (a hair tie).
import * as THREE from 'three';
import { HAIR, HEAD_Y, TUCK } from './hairdata.js';

const hy = HEAD_Y, PI = Math.PI, TIE = '#c8102e';
const UP = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();
const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
const ball = (r, ws, hs, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, ws, hs).scale(sx, sy, sz).translate(x, y, z);
/** The scalp cap: a sphere section of radius r down to `arc` of a half turn, tilted back so the hairline rises at the front. */
const shell = (r, ws, hs, arc, tilt, zs = 1.05, ys = 1.08) => new THREE.SphereGeometry(r, ws, hs, 0, PI * 2, 0, PI * arc).scale(1, ys, zs).rotateX(tilt).translate(0, hy, 0);
/** A point on the scalp: az 0 is the front, positive to the wearer's left; el is up; k scales out from the head. */
const at = (az, el, k = 1) => [Math.sin(az) * Math.cos(el) * 0.142 * k, hy + Math.sin(el) * 0.153 * k, Math.cos(az) * Math.cos(el) * 0.145 * k + 0.005];
/** A faceted clump on the scalp. */
const lump = (r, az, el, k = 1, sy = 1) => new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(...at(az, el, k));
/** A tapered strand from a to b (radius r0 at a, r1 at b). */
function lock(a, b, r0, r1, seg = 5) {
  _a.set(...a); _b.set(...b);
  const len = _a.distanceTo(_b);
  _q.setFromUnitVectors(UP, _b.clone().sub(_a).normalize());
  return new THREE.CylinderGeometry(r1, r0, len, seg, 1, false).applyQuaternion(_q).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
/** A strand through several points, tapering from r0 to r1. */
const strand = (pts, r0, r1, seg = 5) => pts.slice(1).map((p, i) => lock(pts[i], p, r0 + ((r1 - r0) * i) / (pts.length - 1), r0 + ((r1 - r0) * (i + 1)) / (pts.length - 1), seg));
/** A plait from a to b: n beads that narrow toward the end. */
const plait = (a, b, n, r) => Array.from({ length: n }, (_, i) => {
  const t = (i + 0.5) / n;
  return new THREE.OctahedronGeometry(r * (1 - 0.35 * t), 0).scale(1, 1.25, 0.8).rotateY(i % 2 ? 0.5 : -0.5).translate(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
});
/** Hair hanging round the back and sides from y0 down to y1, open over the face by `gap` radians. */
const curtain = (r0, r1, y0, y1, gap, seg = 12) => new THREE.CylinderGeometry(r0, r1, y0 - y1, seg, 1, true, gap / 2, PI * 2 - gap).scale(1, 1, 1.06).translate(0, hy + (y0 + y1) / 2, -0.004);
const both = (f) => [-1, 1].flatMap((sx) => f(sx));
const burns = (h = 0.05) => both((sx) => [box(0.012, h, 0.036, sx * 0.139, hy + 0.015 - h / 2 + 0.03, 0.045)]);
const nape = (w = 0.2, h = 0.05, y = -0.075) => box(w, h, 0.03, 0, hy + y, -0.128, 0.2);
const cap = () => shell(0.151, 10, 5, 0.5, -0.55);
const tie = (g) => [g, TIE];

/** Each style as a list of parts. */
export const HAIR_BUILD = {
  none: () => [],
  buzz: () => [[shell(0.1465, 10, 4, 0.47, -0.48), 0.25], ...burns(0.04).map((g) => [g, 0.25])],
  short: () => [cap(), box(0.19, 0.03, 0.05, 0.012, hy + 0.1, 0.122, 0.55, 0, 0.12), ball(0.1, 7, 4, -0.02, hy + 0.128, 0.01, 1, 0.36, 1.2), ...burns(), nape()],
  fade: () => [[shell(0.1455, 10, 4, 0.5, -0.5), 0.45], ball(0.118, 8, 4, 0, hy + 0.118, -0.002, 1, 0.42, 1.14), ...[0.4, 1.9, 3.3, 4.7].map((a, i) => lump(0.04, a, 1.2, 1.06 + (i % 2) * 0.03, 0.7)), box(0.19, 0.02, 0.03, 0, hy + 0.1, 0.12, 0.3)],
  sidepart: () => [cap(), ball(0.13, 8, 5, -0.022, hy + 0.115, 0.005, 1, 0.42, 1.12), box(0.17, 0.04, 0.06, -0.03, hy + 0.1, 0.118, 0.45, 0, -0.16), box(0.03, 0.03, 0.19, 0.082, hy + 0.118, -0.005, 0, 0, -0.75), ...burns(), nape()],
  undercut: () => [[shell(0.1455, 10, 4, 0.5, -0.5), 0.45], ball(0.118, 8, 5, -0.03, hy + 0.125, 0.004, 1.08, 0.4, 1.2), ...strand([[-0.07, hy + 0.13, 0.1], [-0.12, hy + 0.085, 0.118], [-0.138, hy + 0.02, 0.1]], 0.04, 0.014), box(0.12, 0.035, 0.06, -0.01, hy + 0.118, 0.118, 0.5, 0, -0.25)],
  curtains: () => [cap(), ...both((sx) => [...strand([[sx * 0.012, hy + 0.15, 0.085], [sx * 0.075, hy + 0.118, 0.132], [sx * 0.128, hy + 0.045, 0.118]], 0.04, 0.015), ball(0.06, 6, 4, sx * 0.062, hy + 0.128, 0.01, 1, 0.5, 1.7)]), ...burns(0.06), nape(0.22, 0.08, -0.09)],
  bob: () => [cap(), curtain(0.158, 0.174, 0.07, -0.09, 1.95), curtain(0.174, 0.138, -0.09, -0.15, 2.05), ...[-0.06, 0, 0.06].map((x) => box(0.055, 0.045, 0.018, x, hy + 0.088, 0.14 - Math.abs(x) * 0.18, 0.12, x * 3)), ball(0.1, 6, 3, 0, hy + 0.135, 0, 1.2, 0.3, 1.25)],
  wavy: () => [cap(), box(0.012, 0.012, 0.17, 0, hy + 0.158, 0.01), curtain(0.158, 0.178, 0.07, -0.05, 1.85), curtain(0.178, 0.158, -0.05, -0.14, 2.2), curtain(0.158, 0.18, -0.14, -0.23, 2.5), curtain(0.18, 0.14, -0.23, -0.33, 2.8), ...both((sx) => strand([[sx * 0.1, hy + 0.1, 0.1], [sx * 0.15, hy + 0.02, 0.08], [sx * 0.132, hy - 0.08, 0.085], [sx * 0.152, hy - 0.17, 0.08]], 0.034, 0.014, 4))],
  long: () => [cap(), box(0.012, 0.012, 0.17, 0, hy + 0.158, 0.01), curtain(0.158, 0.172, 0.07, -0.16, 1.9), curtain(0.166, 0.128, -0.12, -0.37, 3.1, 9), curtain(0.172, 0.15, -0.16, -0.26, 2.3, 10), ...both((sx) => strand([[sx * 0.105, hy + 0.1, 0.1], [sx * 0.142, hy + 0.0, 0.07], [sx * 0.138, hy - 0.27, 0.075]], 0.032, 0.014, 4))],
  curly: () => [shell(0.148, 8, 4, 0.5, -0.5), ...Array.from({ length: 8 }, (_, i) => lump(0.054, 1.0 + (i / 7) * (PI * 2 - 2.0), 0.28 + (i % 2) * 0.1, 1.08, 0.95)), ...Array.from({ length: 6 }, (_, i) => lump(0.06, (i / 6) * PI * 2 + 0.2, 0.85, 1.07)), ...[0.5, 3.6].map((a) => lump(0.062, a, 1.36, 1.07)), ...[-0.35, 0, 0.35].map((a, i) => lump(0.036, a, 0.74 - (i === 1 ? 0.06 : 0), 1.05))],
  afro: () => [clip(new THREE.IcosahedronGeometry(0.212, 1).scale(1.06, 0.98, 0.98).translate(0, hy + 0.062, -0.022), (x, y, z) => !(z > 0.05 && y < hy + 0.1 && Math.abs(x) < 0.118) && y > hy - 0.1), ...[-0.42, 0, 0.42].map((a) => lump(0.045, a, 0.74, 1.1))],
  coils: () => [shell(0.152, 10, 5, 0.5, -0.5), ...Array.from({ length: 30 }, (_, i) => {
    const ring = i < 13 ? 0 : i < 23 ? 1 : i < 29 ? 2 : 3, n = [13, 10, 6, 1][ring], j = i - [0, 13, 23, 29][ring];
    const az = ring ? (j / n) * PI * 2 + ring * 0.4 : 0.85 + (j / (n - 1)) * (PI * 2 - 1.7);
    return new THREE.OctahedronGeometry(0.05, 0).scale(1, 0.72, 1).rotateY(i).rotateX(0.4 * Math.sin(i * 1.7)).translate(...at(az, [0.3, 0.72, 1.12, 1.5][ring], 1.09));
  }), ...[-0.3, 0.3].map((a) => new THREE.OctahedronGeometry(0.04, 0).translate(...at(a, 0.74, 1.06))), ...burns(0.04)],
  twists: () => [shell(0.149, 10, 5, 0.5, -0.5), ...Array.from({ length: 19 }, (_, i) => {
    const ring = i < 9 ? 0 : i < 16 ? 1 : 2, n = [9, 7, 3][ring], j = i - [0, 9, 16][ring], el = [0.5, 0.95, 1.35][ring], az = ring ? (j / n) * PI * 2 + ring : 1.0 + (j / (n - 1)) * (PI * 2 - 2.0);
    const a = at(az, el, 1.02), b = at(az, el - [0.42, 0.5, 0.45][ring], [1.16, 1.2, 1.2][ring]);
    return lock(a, [b[0], b[1] - [0.02, 0, -0.03][ring], b[2]], 0.022, 0.012, 4);
  }), ...[-0.3, 0.3].map((a) => lock(at(a, 0.8, 1.02), at(a * 1.3, 0.56, 1.12), 0.02, 0.01, 4))],
  braids: () => [cap(), box(0.012, 0.012, 0.17, 0, hy + 0.158, 0.01), ...Array.from({ length: 10 }, (_, i) => {
    const az = 1.15 + (i / 9) * (PI * 2 - 2.3), s = Math.sin(az), c = Math.cos(az), len = 0.26 + (i % 3) * 0.035;
    return [...strand([[s * 0.13, hy + 0.1, c * 0.134], [s * 0.158, hy + 0.0, c * 0.162], [s * 0.156, hy - len, c * 0.156]], 0.014, 0.011, 3), [new THREE.OctahedronGeometry(0.014, 0).translate(s * 0.156, hy - len - 0.012, c * 0.156), i % 4 === 1 ? '#f2a900' : 0]];
  }).flat()],
  locs: () => [shell(0.15, 10, 5, 0.5, -0.5), ...Array.from({ length: 11 }, (_, i) => {
    const top = i >= 8, az = top ? [0.75, -0.75, 3.14][i - 8] : 1.25 + (i / 7) * (PI * 2 - 2.5), s = Math.sin(az), c = Math.cos(az), len = top ? 0.1 : [0.3, 0.14, 0.24, 0.33, 0.2, 0.31, 0.16, 0.27][i], r = top ? 0.105 : 0.135;
    return strand([[s * r * 0.6, hy + (top ? 0.155 : 0.12), c * r * 0.6], [s * (r + 0.035), hy + (top ? 0.1 : 0.03), c * (r + 0.04)], [s * (r + 0.03 + (i % 2) * 0.012), hy + (top ? 0.1 : 0.03) - len, c * (r + 0.03)]], 0.034, 0.024, 4);
  }).flat()],
  cornrows: () => [[shell(0.146, 10, 4, 0.5, -0.5), 0.3], ...[-0.1, -0.05, 0, 0.05, 0.1].flatMap((x) => {
    const k = Math.sqrt(1 - (x / 0.15) ** 2);
    return [new THREE.TorusGeometry(0.149, 0.014, 4, 7, PI * 0.92).rotateZ(-0.2).rotateY(PI / 2).scale(1, 1.08 * k + (1 - k) * 0.2, 1.04 * k).translate(x, hy, 0.002), ...plait([x * 0.95, hy - 0.05 * k, -0.146 * k], [x * 0.9, hy - 0.13, -0.135 * k - 0.01], 2, 0.016)];
  })],
  ponytail: () => [cap(), tie(new THREE.TorusGeometry(0.03, 0.012, 4, 8).rotateX(0.9).translate(0, hy + 0.075, -0.158)), ...strand([[0, hy + 0.085, -0.15], [0, hy + 0.09, -0.215], [0, hy - 0.03, -0.25], [0, hy - 0.17, -0.225]], 0.045, 0.014, 6), box(0.15, 0.03, 0.04, 0.02, hy + 0.1, 0.125, 0.5, 0, 0.12), ...burns(0.045)],
  braid: () => [cap(), ...both((sx) => [ball(0.07, 6, 4, sx * 0.056, hy + 0.122, 0.0, 1, 0.42, 1.5)]), ...plait([0, hy + 0.02, -0.165], [0, hy - 0.3, -0.19], 8, 0.036), tie(new THREE.CylinderGeometry(0.016, 0.016, 0.018, 6).translate(0, hy - 0.31, -0.19)), new THREE.ConeGeometry(0.02, 0.05, 5).rotateX(PI).translate(0, hy - 0.345, -0.19), nape(0.2, 0.06, -0.06)],
  bun: () => [cap(), ball(0.07, 8, 5, 0, hy + 0.15, -0.105, 1, 0.9, 1), new THREE.TorusGeometry(0.052, 0.02, 4, 8).rotateX(0.75).translate(0, hy + 0.118, -0.082), ...both((sx) => [lock([sx * 0.13, hy + 0.06, 0.07], [sx * 0.137, hy - 0.02, 0.075], 0.012, 0.004, 4)]), nape(0.16, 0.03, -0.06)],
  topknot: () => [[shell(0.1455, 10, 4, 0.5, -0.5), 0.4], ball(0.11, 8, 4, 0, hy + 0.118, -0.01, 0.8, 0.45, 1.25), ball(0.045, 7, 5, 0, hy + 0.2, -0.04), tie(new THREE.TorusGeometry(0.028, 0.009, 4, 8).rotateX(PI / 2).translate(0, hy + 0.168, -0.04))],
  spacebuns: () => [cap(), box(0.012, 0.012, 0.17, 0, hy + 0.158, 0.01), ...both((sx) => [ball(0.052, 7, 5, sx * 0.088, hy + 0.165, -0.03), tie(new THREE.TorusGeometry(0.03, 0.008, 4, 8).rotateX(PI / 2).rotateZ(-sx * 0.55).translate(sx * 0.072, hy + 0.135, -0.03)), lock([sx * 0.11, hy + 0.09, 0.1], [sx * 0.135, hy - 0.01, 0.085], 0.014, 0.005, 4)]), box(0.17, 0.035, 0.028, 0, hy + 0.088, 0.139, 0.1)],
  pigtails: () => [cap(), box(0.012, 0.012, 0.17, 0, hy + 0.158, 0.01), ...both((sx) => [tie(new THREE.TorusGeometry(0.03, 0.011, 4, 8).rotateY(PI / 2).rotateZ(sx * 0.9).translate(sx * 0.158, hy - 0.03, -0.04)), ...strand([[sx * 0.135, hy - 0.005, -0.04], [sx * 0.195, hy - 0.06, -0.04], [sx * 0.215, hy - 0.16, -0.03], [sx * 0.2, hy - 0.26, -0.02]], 0.05, 0.016, 5)]), ...[-0.06, 0, 0.06].map((x) => box(0.055, 0.045, 0.018, x, hy + 0.088, 0.14 - Math.abs(x) * 0.18, 0.12, x * 3))],
  halfup: () => [cap(), curtain(0.158, 0.172, 0.07, -0.16, 1.9), curtain(0.166, 0.128, -0.12, -0.33, 3.1, 9), curtain(0.172, 0.15, -0.16, -0.24, 2.3, 10), ball(0.045, 7, 5, 0, hy + 0.135, -0.13), tie(new THREE.TorusGeometry(0.027, 0.009, 4, 8).rotateX(0.9).translate(0, hy + 0.11, -0.118)), ...both((sx) => [lock([sx * 0.09, hy + 0.12, 0.06], [sx * 0.03, hy + 0.14, -0.11], 0.022, 0.014, 4)]), ...both((sx) => strand([[sx * 0.105, hy + 0.1, 0.1], [sx * 0.142, hy + 0.0, 0.07], [sx * 0.138, hy - 0.2, 0.075]], 0.032, 0.014, 4))],
};

/** Shapes a style takes under covering headwear instead of being tucked (hairdata.js HAIR[id].under). */
export const UNDER_BUILD = {
  lowbun: () => [cap(), ball(0.05, 7, 5, 0, hy - 0.045, -0.15, 1, 0.9, 0.9), nape(0.16, 0.03, -0.06)],
  lowbuns: () => [cap(), ...both((sx) => [ball(0.042, 7, 5, sx * 0.085, hy - 0.05, -0.125)])],
};

/** A geometry without the triangles whose centre fails `keep(x, y, z)`. */
function clip(geo, keep) {
  const g = geo.index ? geo.toNonIndexed() : geo, pos = g.attributes.position, nor = g.attributes.normal, P = [], N = [];
  for (let i = 0; i < pos.count; i += 3) {
    const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    if (!keep(x, y, z)) continue;
    for (let k = 0; k < 3; k++) { P.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)); N.push(nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k)); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return out;
}

/**
 * One hair part under a cover ({ cut, r } from hairdata.js coverOf): vertices above the cut drop to it and gather
 * inside the radius, and triangles that end up wholly at the cut are dropped with their vertices. Returns the part
 * untouched when nothing reaches the cut, and null when all of it was above.
 */
export function tuck(geo, cover) {
  const pos = geo.attributes.position, n = pos.count, top = hy + cover.cut, moved = new Uint8Array(n);
  let any = 0;
  for (let i = 0; i < n; i++) if (pos.getY(i) > top) any += moved[i] = 1;
  if (!any) return geo;
  if (any === n) return null;
  const src = geo.index ? geo.index.array : null, tris = (src ? src.length : n) / 3, at = (k) => (src ? src[k] : k);
  const keep = [], remap = new Int32Array(n).fill(-1);
  let count = 0;
  for (let t = 0; t < tris; t++) {
    const a = at(t * 3), b = at(t * 3 + 1), c = at(t * 3 + 2);
    if (moved[a] && moved[b] && moved[c]) continue;
    for (const v of [a, b, c]) {
      if (remap[v] < 0) remap[v] = count++;
      keep.push(remap[v]);
    }
  }
  if (!keep.length) return null;
  const P = new Float32Array(count * 3), N = new Float32Array(count * 3), nor = geo.attributes.normal;
  for (let i = 0; i < n; i++) {
    const j = remap[i];
    if (j < 0) continue;
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (moved[i]) {
      const d = Math.hypot(x, z / TUCK.deep);
      if (d > cover.r) { x *= cover.r / d; z *= cover.r / d; }
      y = top;
    }
    P.set([x, y, z], j * 3);
    N.set([nor.getX(i), nor.getY(i), nor.getZ(i)], j * 3);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setIndex(keep);
  return out;
}

/**
 * A style's parts as the look wears them, each [geometry, tone]: whole, or under `cover` (null for bare or open
 * headwear) its under-hat shape when it names one, tucked either way.
 */
export function buildHair(id, cover) {
  const build = (cover && UNDER_BUILD[HAIR[id]?.under]) || HAIR_BUILD[id] || HAIR_BUILD.none;
  const parts = build().map((p) => (Array.isArray(p) ? p : [p, 0]));
  return cover ? parts.map(([g, tone]) => [tuck(g, cover), tone]).filter(([g]) => g) : parts;
}
