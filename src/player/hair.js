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
function lock(a, b, r0, r1, seg = 5, open = false) {
  _a.set(...a); _b.set(...b);
  const len = _a.distanceTo(_b);
  _q.setFromUnitVectors(UP, _b.clone().sub(_a).normalize());
  return new THREE.CylinderGeometry(r1, r0, len, seg, 1, open).applyQuaternion(_q).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
/** A strand through several points, tapering from r0 to r1. */
const strand = (pts, r0, r1, seg = 5, open = false) => pts.slice(1).map((p, i) => lock(pts[i], p, r0 + ((r1 - r0) * i) / (pts.length - 1), r0 + ((r1 - r0) * (i + 1)) / (pts.length - 1), seg, open && i < pts.length - 2));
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


/**
 * The back and sides as layered clumps: n strands from under the cap round the back (open over the face by `gap`),
 * each to its own length `len(i)` below the head's centre, the tip turned out (flick > 0) or under (flick < 0).
 */
const layers = (n, gap, len, { flick = 0, r = 0.16, w = 0.046, tip = 0.02, top = 0.085, wave = 0, under = true } = {}) => Array.from({ length: n }, (_, i) => {
  const az = gap / 2 + (i / (n - 1)) * (PI * 2 - gap), s = Math.sin(az), c = Math.cos(az), L = len(i), o = i % 2 ? 1 : -1;
  const ring = (y, k, side = 0) => [s * k + c * side, hy + y, c * k * 1.04 - s * side + 0.004];
  return strand([ring(top, 0.135), ring(top - 0.085, r + 0.004), ring(-L * 0.55, r + 0.008 + wave * o, wave * o), ring(-L, r + flick, -wave * o)], w, tip, 3, true);
}).flat().concat(under ? [curtain(r - 0.006, r - 0.002 + Math.min(0, flick) * 0.5, top - 0.032, -Math.min(...Array.from({ length: n }, (_, i) => len(i))) * 0.86, gap + 0.2, 10)] : []);
/** See-through bangs: separate thin strands over the forehead, skin showing between them. */
const wisps = (n = 5, y = 0.055, w = 0.072) => Array.from({ length: n }, (_, i) => {
  const x = ((i / (n - 1)) * 2 - 1) * w, z = 0.146 - Math.abs(x) * 0.16;
  return strand([[x * 0.75, hy + 0.125, 0.105], [x * 0.95, hy + 0.095, z - 0.004], [x, hy + y + (i % 2) * 0.008, z + 0.003]], 0.012, 0.005, 3, true);
}).flat();
/** Blunt bangs: a solid fringe cut straight across at the brow. */
const blunt = (y = 0.062, w = 0.085) => [-1, -0.5, 0, 0.5, 1].map((k) => box(w / 2 + 0.004, 0.118 - y, 0.016, k * w, hy + (0.118 + y) / 2, 0.143 - Math.abs(k * w) * 0.2, 0.1, k * 0.32));
/** A curtain fringe: from a centre part, each side sweeps out and down to the cheekbone with a curl at the end. */
const drape = (len = 0.045, r = 0.036) => both((sx) => strand([[sx * 0.012, hy + 0.148, 0.09], [sx * 0.07, hy + 0.122, 0.132], [sx * 0.118, hy + 0.075, 0.126], [sx * 0.132, hy + len, 0.108]], r, 0.012, 4, true));
/** A strand in front of each ear, framing the face. */
const frame = (len, r = 0.02) => both((sx) => strand([[sx * 0.118, hy + 0.09, 0.09], [sx * 0.14, hy + 0.01, 0.078], [sx * 0.134, hy - len, 0.082]], r, 0.008, 3, true));
const part = () => box(0.012, 0.012, 0.17, 0, hy + 0.158, 0.01);
/** The two-block: clipped sides in a faded tone under a longer top that overhangs them with a visible step. */
const twoBlock = (lift = 0) => [[shell(0.1455, 10, 4, 0.5, -0.5), 0.45], shell(0.158, 10, 4, 0.37, -0.32), ball(0.11, 7, 3, 0, hy + 0.14 + lift, 0, 1.1, 0.34, 1.15)];
const stagger = (a, b) => (i) => (i % 2 ? a : b) + ((i * 7) % 3) * 0.012;
/** A faceted ball roughened so its outline is not a plain sphere. */
function rough(geo, cx, cy, cz, k) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - cx, y = p.getY(i) - cy, z = p.getZ(i) - cz, h = Math.sin(x * 91.7 + y * 53.3 + z * 71.9) * 43758.5453, f = 1 + k * ((h - Math.floor(h)) * 2 - 1);
    p.setXYZ(i, cx + x * f, cy + y * f, cz + z * f);
  }
  geo.computeVertexNormals();
  return geo;
}
/** Each style as a list of parts. */
export const HAIR_BUILD = {
  none: () => [],
  buzz: () => [[shell(0.1465, 10, 4, 0.47, -0.48), 0.25], ...burns(0.04).map((g) => [g, 0.25])],
  short: () => [[shell(0.1455, 10, 4, 0.5, -0.5), 0.35], ball(0.122, 8, 4, 0, hy + 0.118, 0.004, 1, 0.42, 1.14), ...[-0.075, -0.038, 0, 0.038, 0.075].map((x, i) => box(0.034, 0.04, 0.022, x, hy + 0.104 - (i % 2) * 0.008, 0.132 - Math.abs(x) * 0.2, 0.5, x * 2.2, (i % 2 ? 0.2 : -0.2))), ...[0.6, 2.2, 3.9, 5.3].map((a) => lump(0.036, a, 1.22, 1.05, 0.6))],
  twoblock: () => [...twoBlock(), ...wisps(4, 0.07, 0.066).map((g) => g.scale(1.5, 1, 1)), ...[1.1, 3.14, 5.18].map((a) => lump(0.04, a, 1.2, 1.06, 0.55))],
  comma: () => [...twoBlock(0.006), ...strand([[0.03, hy + 0.146, 0.092], [-0.035, hy + 0.118, 0.138], [-0.092, hy + 0.078, 0.136], [-0.1, hy + 0.04, 0.128], [-0.072, hy + 0.026, 0.142]], 0.04, 0.011, 4, true), ...strand([[0.035, hy + 0.146, 0.092], [0.085, hy + 0.115, 0.128], [0.12, hy + 0.08, 0.108]], 0.03, 0.012, 4, true)],
  curtains: () => [...twoBlock(), part(), ...drape(0.04, 0.038), nape(0.2, 0.05, -0.07)],
  downperm: () => [cap(), curtain(0.156, 0.163, 0.1, -0.005, 2.05, 12), curtain(0.163, 0.15, -0.005, -0.03, 2.05, 12), ...blunt(0.066), ball(0.1, 6, 3, 0, hy + 0.138, 0, 1.2, 0.3, 1.25), [nape(0.18, 0.04, -0.07), 0.35]],
  shadowperm: () => [...twoBlock(), ...Array.from({ length: 7 }, (_, i) => lump(0.046, (i / 7) * PI * 2 + 0.3, 0.98, 1.07, 0.7)), ...[-0.5, -0.17, 0.17, 0.5].map((a, i) => lump(0.04, a, 0.72 - (i % 2) * 0.06, 1.07, 0.8)), lump(0.05, 0, 1.45, 1.06, 0.6)],
  wolf: () => [cap(), ball(0.118, 8, 4, 0, hy + 0.128, -0.005, 1.05, 0.42, 1.12), ...layers(7, 2.3, stagger(0.1, 0.2), { flick: 0.03, w: 0.05, tip: 0.014 }), ...wisps(4, 0.058), ...frame(0.04, 0.022)],
  long: () => [cap(), part(), ...layers(8, 2.2, stagger(0.33, 0.37), { w: 0.056, tip: 0.03, flick: -0.012 }), ...wisps(5, 0.056), ...frame(0.22)],
  layered: () => [cap(), part(), ...layers(8, 2.2, stagger(0.2, 0.35), { w: 0.056, tip: 0.018, flick: -0.02 }), ...drape(0.02, 0.034), ...frame(0.12, 0.022)],
  hime: () => [cap(), ...layers(8, 2.5, () => 0.36, { w: 0.054, tip: 0.04, r: 0.156 }), ...blunt(0.06), ...both((sx) => [box(0.03, 0.15, 0.075, sx * 0.148, hy - 0.005, 0.07)])],
  hush: () => [cap(), ball(0.115, 8, 4, 0, hy + 0.13, -0.005, 1.05, 0.4, 1.12), ...layers(7, 2.2, stagger(0.15, 0.23), { flick: 0.034, w: 0.052, tip: 0.014 }), ...wisps(4, 0.054), ...frame(0.09, 0.022)],
  bob: () => [cap(), curtain(0.158, 0.174, 0.07, -0.085, 1.95), curtain(0.174, 0.14, -0.085, -0.14, 2.05), ...blunt(0.06), ball(0.1, 6, 3, 0, hy + 0.136, 0, 1.2, 0.3, 1.25)],
  ccurl: () => [cap(), part(), ...layers(8, 2.2, stagger(0.19, 0.2), { w: 0.058, tip: 0.034, flick: -0.04 }), ...drape(0.03, 0.032), ...frame(0.13, 0.024)],
  waves: () => [cap(), part(), ...layers(8, 2.2, stagger(0.28, 0.33), { w: 0.056, tip: 0.022, wave: 0.02 }), ...drape(0.02, 0.034), ...both((sx) => strand([[sx * 0.118, hy + 0.09, 0.09], [sx * 0.15, hy + 0.01, 0.078], [sx * 0.13, hy - 0.08, 0.09], [sx * 0.152, hy - 0.17, 0.08]], 0.024, 0.01, 3, true))],
  ponytail: () => [cap(), tie(new THREE.TorusGeometry(0.03, 0.012, 4, 8).rotateX(0.7).translate(0, hy + 0.11, -0.142)), ...strand([[0, hy + 0.115, -0.13], [0, hy + 0.14, -0.2], [0, hy + 0.06, -0.255], [0, hy - 0.08, -0.25], [0, hy - 0.2, -0.215]], 0.046, 0.012, 5, true), ...wisps(5, 0.058), ...frame(0.03, 0.014)],
  clawclip: () => [cap(), ball(0.05, 6, 5, 0, hy + 0.035, -0.158, 0.85, 1.5, 0.7), [box(0.03, 0.075, 0.03, 0, hy + 0.06, -0.192), '#c9a66b'], ...[-0.5, -0.17, 0.17, 0.5].map((a) => lock([0, hy + 0.1, -0.165], [Math.sin(a) * 0.075, hy + 0.2 - Math.abs(a) * 0.04, -0.19 - Math.abs(a) * 0.02], 0.018, 0.005, 3)), ...drape(0.03, 0.03), ...frame(0.07, 0.016)],
  bun: () => [cap(), part(), ball(0.058, 7, 5, 0, hy - 0.035, -0.158, 1, 0.9, 0.85), new THREE.TorusGeometry(0.04, 0.016, 4, 8).rotateX(0.35).translate(0, hy - 0.035, -0.15), ...frame(0.06, 0.014)],
  twintails: () => [cap(), part(), ...both((sx) => [tie(new THREE.TorusGeometry(0.03, 0.011, 4, 8).rotateY(PI / 2).rotateZ(sx * 0.9).translate(sx * 0.156, hy + 0.0, -0.045)), ...strand([[sx * 0.135, hy + 0.025, -0.045], [sx * 0.198, hy - 0.03, -0.045], [sx * 0.218, hy - 0.15, -0.03], [sx * 0.205, hy - 0.29, -0.01]], 0.05, 0.014, 5, true)]), ...wisps(5, 0.056)],
  twinbraids: () => [cap(), part(), ...both((sx) => [...plait([sx * 0.142, hy - 0.03, -0.03], [sx * 0.125, hy - 0.3, 0.06], 7, 0.034), tie(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 6).translate(sx * 0.125, hy - 0.305, 0.06)), new THREE.ConeGeometry(0.018, 0.045, 5).rotateX(PI).translate(sx * 0.125, hy - 0.336, 0.06)]), ...wisps(5, 0.058)],
  curly: () => [shell(0.148, 8, 4, 0.5, -0.5), ...Array.from({ length: 8 }, (_, i) => lump(0.054, 1.0 + (i / 7) * (PI * 2 - 2.0), 0.28 + (i % 2) * 0.1, 1.08, 0.95)), ...Array.from({ length: 6 }, (_, i) => lump(0.06, (i / 6) * PI * 2 + 0.2, 0.85, 1.07)), ...[0.5, 3.6].map((a) => lump(0.062, a, 1.36, 1.07)), ...[-0.35, 0, 0.35].map((a, i) => lump(0.036, a, 0.74 - (i === 1 ? 0.06 : 0), 1.05))],
  fade: () => [[shell(0.1455, 10, 4, 0.5, -0.5), 0.45], ball(0.118, 8, 4, 0, hy + 0.118, -0.002, 1, 0.42, 1.14), ...[0.4, 1.9, 3.3, 4.7].map((a, i) => lump(0.04, a, 1.2, 1.06 + (i % 2) * 0.03, 0.7)), box(0.19, 0.02, 0.03, 0, hy + 0.1, 0.12, 0.3)],
  cornrows: () => [[shell(0.146, 10, 4, 0.5, -0.5), 0.3], ...[-0.1, -0.05, 0, 0.05, 0.1].flatMap((x) => {
    const k = Math.sqrt(1 - (x / 0.15) ** 2);
    return [new THREE.TorusGeometry(0.149, 0.014, 4, 7, PI * 0.92).rotateZ(-0.2).rotateY(PI / 2).scale(1, 1.08 * k + (1 - k) * 0.2, 1.04 * k).translate(x, hy, 0.002), ...plait([x * 0.95, hy - 0.05 * k, -0.146 * k], [x * 0.9, hy - 0.13, -0.135 * k - 0.01], 2, 0.016)];
  })],
  twists: () => [shell(0.149, 10, 5, 0.5, -0.5), ...Array.from({ length: 19 }, (_, i) => {
    const ring = i < 9 ? 0 : i < 16 ? 1 : 2, n = [9, 7, 3][ring], j = i - [0, 9, 16][ring], el = [0.5, 0.95, 1.35][ring], az = ring ? (j / n) * PI * 2 + ring : 1.0 + (j / (n - 1)) * (PI * 2 - 2.0);
    const a = at(az, el, 1.02), b = at(az, el - [0.42, 0.5, 0.45][ring], [1.16, 1.2, 1.2][ring]);
    return lock(a, [b[0], b[1] - [0.02, 0, -0.03][ring], b[2]], 0.022, 0.012, 4);
  }), ...[-0.3, 0.3].map((a) => lock(at(a, 0.8, 1.02), at(a * 1.3, 0.56, 1.12), 0.02, 0.01, 4))],
  braids: () => [cap(), box(0.012, 0.012, 0.17, 0, hy + 0.158, 0.01), ...Array.from({ length: 10 }, (_, i) => {
    const az = 1.15 + (i / 9) * (PI * 2 - 2.3), s = Math.sin(az), c = Math.cos(az), len = 0.26 + (i % 3) * 0.035;
    return [...strand([[s * 0.13, hy + 0.1, c * 0.134], [s * 0.158, hy + 0.0, c * 0.162], [s * 0.156, hy - len, c * 0.156]], 0.014, 0.011, 3), [new THREE.OctahedronGeometry(0.014, 0).translate(s * 0.156, hy - len - 0.012, c * 0.156), i % 4 === 1 ? '#f2a900' : 0]];
  }).flat()],
  afro: () => [rough(clip(new THREE.IcosahedronGeometry(0.212, 1).scale(1.06, 0.98, 0.98).translate(0, hy + 0.062, -0.022), (x, y, z) => !(z > 0.05 && y < hy + 0.1 && Math.abs(x) < 0.118) && y > hy - 0.1), 0, hy + 0.062, -0.022, 0.07), ...[-0.5, -0.17, 0.17, 0.5].map((a, i) => lump(0.04, a, 0.72 + (i % 2) * 0.05, 1.08))],
  locs: () => [shell(0.15, 10, 5, 0.5, -0.5), ...Array.from({ length: 11 }, (_, i) => {
    const top = i >= 8, az = top ? [0.75, -0.75, 3.14][i - 8] : 1.25 + (i / 7) * (PI * 2 - 2.5), s = Math.sin(az), c = Math.cos(az), len = top ? 0.1 : [0.3, 0.14, 0.24, 0.33, 0.2, 0.31, 0.16, 0.27][i], r = top ? 0.105 : 0.135, k = i % 2 ? 0.014 : -0.014, y1 = top ? 0.1 : 0.03;
    return strand([[s * r * 0.6, hy + (top ? 0.155 : 0.12), c * r * 0.6], [s * (r + 0.035), hy + y1, c * (r + 0.04)], [s * (r + 0.03) + c * k, hy + y1 - len * 0.5, c * (r + 0.03) - s * k], [s * (r + 0.036) - c * k, hy + y1 - len, c * (r + 0.036) + s * k]], 0.036, 0.02, 4, true);
  }).flat()],
  coils: () => [shell(0.152, 10, 5, 0.5, -0.5), ...Array.from({ length: 15 }, (_, i) => {
    const ring = i < 8 ? 0 : i < 12 ? 1 : i < 14 ? 2 : 3, n = [8, 4, 2, 1][ring], j = i - [0, 8, 12, 14][ring];
    const az = ring ? (j / n) * PI * 2 + ring * 0.4 : 0.85 + (j / (n - 1)) * (PI * 2 - 1.7);
    return new THREE.IcosahedronGeometry(0.04, 0).scale(1, 0.8, 1).rotateY(i).rotateX(0.4 * Math.sin(i * 1.7)).translate(...at(az, [0.3, 0.72, 1.12, 1.5][ring], 1.09));
  }), ...[-0.3, 0.3].map((a) => new THREE.OctahedronGeometry(0.04, 0).translate(...at(a, 0.74, 1.06))), ...burns(0.04)],
};

/** Shapes a style takes under covering headwear instead of being tucked (hairdata.js HAIR[id].under). */
export const UNDER_BUILD = {};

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
