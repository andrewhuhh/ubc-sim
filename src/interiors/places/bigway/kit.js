import * as THREE from 'three';
import { registerProps } from '../../interior-props.js';
import { box, cyl, tilt, curve } from '../../kits/parts.js';
import { INGREDIENTS } from '../../../activities/venues/bigwaydata.js';
import { COOLER, cooled } from './plan.js';

/** The store's finishes, off its designer's photos (Lin Han Design, linhandesign.com/bigway/ubc). */
export const C = {
  oak: '#c3996b', birch: '#e2c598', batten: '#f0dcb8', red: '#cf6552', redDark: '#b75543', cream: '#f4ecdd', sage: '#9dbbab', sageDark: '#86a696',
  marble: '#f3f1ec', brass: '#b8923f', black: '#26282b', frame: '#2b3c39', green: '#5d7250', grout: '#a3b39b', ceiling: '#717379', grid: '#a2a4a9',
  white: '#ece8e1', steel: '#9aa0a5', lamp: '#fff1d8',
};

const range = (n) => Array.from({ length: n }, (_, k) => k);
/** A repeatable 0 to 1 number for piece k of a prop. */
const rnd = (k) => { const x = Math.sin(k * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** One metre of the open cooler (its back at -z): black casework, four raked decks of pans and the lit canopy; its upper decks hold one ingredient and its lower decks another. */
function coolerBlock(L, k) {
  const D = COOLER.depth, back = -D / 2, front = D / 2;
  box(L, 1, 0.42, D - 0.06, 0, 0, -0.03, C.black);
  box(L, 1, 0.06, 0.03, 0, 0.3, front - 0.05, '#3a3c40');
  box(L, 1, 1.63, 0.08, 0, 0.42, back + 0.04, '#141517');
  box(L, 1, 0.16, 0.62, 0, 1.93, back + 0.35, C.black);
  box(L, 0.98, 0.02, 0.05, 0, 1.91, back + 0.6, '#fff8e6');
  COOLER.decks.forEach(([y, z, d], j) => {
    tilt(L, 1, 0.03, d + 0.06, 0, y - 0.035, z, '#2b2d30', 0.3);
    tilt(L, 0.99, 0.05, 0.02, 0, y - 0.075, z + d / 2 + 0.02, '#c9cbcd', 0.3);
    const it = INGREDIENTS[cooled(k, j)], n = 5 + Math.round(4 * (0.05 / it.size[0]) ** 0.5);
    for (const p of [-1, 1]) {
      tilt(L, 0.46, 0.05, d, p * 0.245, y, z, '#0f1011', 0.3);
      tilt(L, 0.42, 0.03, d - 0.05, p * 0.245, y + 0.02, z, it.colors[it.colors.length - 1], 0.3);
      for (const i of range(n)) {
        const q = i + j * 31 + (p + 1) * 57 + k * 91, x = p * 0.245 + (rnd(q) - 0.5) * 0.36, u = (rnd(q + 0.5) - 0.5) * (d - 0.12);
        const [w, h, l] = it.size.map((v) => v * 2.6);
        tilt(L, w, h, l, x, y + 0.045 + h / 3 - u * 0.3, z + u, it.colors[i % it.colors.length], 0.3, rnd(q + 0.25) * 3);
      }
    }
  });
}

registerProps(
  {
    // A tub chair: a white shell wrapped round the seat on splayed birch legs, with a birch arm band.
    bwChair: (L) => {
      cyl(L, 0.23, 0.2, 0.07, 0, 0.41, 0.01, C.white, 12);
      curve(L, 0.25, 0.27, 0.035, Math.PI - 1.75, Math.PI + 1.75, 8, 0.5, C.white);
      curve(L, 0.275, 0.035, 0.03, Math.PI - 1.55, Math.PI + 1.55, 8, 0.6, C.birch);
      for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) cyl(L, 0.02, 0.014, 0.44, x * 0.19, 0, z * 0.17, C.birch, 6);
    },
    // A two-top: a marble top edged in brass on a brass post and disc.
    bwTable: (L) => {
      box(L, 0.72, 0.022, 0.72, 0, 0.706, 0, C.brass);
      box(L, 0.705, 0.024, 0.705, 0, 0.728, 0, C.marble);
      cyl(L, 0.035, 0.035, 0.7, 0, 0.01, 0, C.brass, 8);
      cyl(L, 0.2, 0.23, 0.025, 0, 0, 0, C.brass, 14);
    },
    // A stock pot of broth on its burner, the ladle hooked on the rim.
    bwPot: (L) => {
      cyl(L, 0.3, 0.32, 0.06, 0, 0, 0, C.black, 12);
      cyl(L, 0.29, 0.27, 0.34, 0, 0.06, 0, C.steel, 16);
      cyl(L, 0.305, 0.305, 0.02, 0, 0.4, 0, '#b9bec2', 16);
      tilt(L, 0.018, 0.34, 0.018, 0.2, 0.52, -0.14, '#c9cdd0', -0.35);
    },
    bwBowls: (L) => {
      for (const x of [-0.24, 0.12]) for (const i of range(6)) cyl(L, 0.17, 0.09, 0.05, x, i * 0.034, 0, i % 2 ? '#d5d8da' : '#c4c8cb', 16);
      for (const i of range(4)) tilt(L, 0.03, 0.02, 0.26, 0.38 + (i % 2) * 0.05, 0.02 + i * 0.012, 0, '#d8dbdd', 0, 0.1 * i);
    },
    ...Object.fromEntries(range(COOLER.blocks).map((k) => ['bwCooler' + k, (L) => coolerBlock(L, k)])),
  },
  { bwChair: [0.5, 0.5, 0], bwTable: [0.72, 0.72, 0.75], bwPot: [0.6, 0.6, 0], bwBowls: [0.9, 0.35, 0], ...Object.fromEntries(range(COOLER.blocks).map((k) => ['bwCooler' + k, [1, COOLER.depth, 2.05]])) },
  { bwChair: { y: 0.47, at: [[0, 0.02]] }, bwTable: { top: 0.752 } },
);

/** Flat coloured triangles facing up as one geometry: tris is [[s, t, s, t, s, t, colour], ...] at height y. */
export function flat(tris, y) {
  const P = [], N = [], K = [], c = new THREE.Color();
  for (const [a, b, d, e, f, g, color] of tris) {
    const up = (d - a) * (g - b) - (e - b) * (f - a) < 0;
    for (const [s, t] of up ? [[a, b], [d, e], [f, g]] : [[a, b], [f, g], [d, e]]) { P.push(s, y, t); N.push(0, 1, 0); }
    c.set(color);
    for (let i = 0; i < 3; i++) K.push(c.r, c.g, c.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  return geo;
}
const quad = (s0, s1, t0, t1, color) => [[s0, t0, s1, t0, s1, t1, color], [s0, t0, s1, t1, s0, t1, color]];

const OAKS = ['#c3996b', '#bd9264', '#c99f72', '#b88c60', '#c6a075'];
/** Oak planks running along t over rect [s0, s1, t0, t1], each a little off its neighbour's tone. */
export function planks([s0, s1, t0, t1], y, seed = 0) {
  const W = 0.24, out = [];
  for (let i = 0; s0 + i * W < s1 - 0.01; i++) {
    const a = s0 + i * W, b = Math.min(s1, a + W - 0.008);
    for (let t = t0 - rnd(i + seed) * 1.6, j = 0; t < t1; t += 1.6, j++) {
      const p = Math.max(t0, t), q = Math.min(t1, t + 1.592);
      if (q - p > 0.02) out.push(...quad(a, b, p, q, OAKS[Math.floor(rnd(i * 7 + j * 3 + seed) * OAKS.length)]));
    }
  }
  return flat(out, y);
}

/** The black, grey and white geometric tile over rect: nested diamonds, one a square. */
export function tiles([s0, s1, t0, t1], y) {
  const N = Math.round((s1 - s0) / 0.6), M = Math.round((t1 - t0) / 0.6), a = (s1 - s0) / N, b = (t1 - t0) / M, out = [];
  const ring = (s, t, r0, r1, color) => {
    const pt = (r, k) => [s + [r, 0, -r, 0][k % 4] * a, t + [0, r, 0, -r][k % 4] * b];
    for (let k = 0; k < 4; k++) {
      const [p, q, u, v] = [pt(r1, k), pt(r1, k + 1), pt(r0, k), pt(r0, k + 1)];
      out.push([...p, ...q, ...u, color]);
      if (r0) out.push([...q, ...v, ...u, color]);
    }
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const s = s0 + (i + 0.5) * a, t = t0 + (j + 0.5) * b;
    ring(s, t, 0.41, 0.5, '#4a4d50');
    ring(s, t, 0.26, 0.41, '#e9e6de');
    ring(s, t, 0.14, 0.26, '#8d9092');
    ring(s, t, 0, 0.14, '#e9e6de');
    for (const [x, z] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      out.push([s + x * a / 2, t + z * b / 2, s + x * a / 2, t, s, t + z * b / 2, '#e9e6de']);
    }
  }
  return flat(out, y);
}

/** A flat arch band facing out along t: a jamb each side of a gap w wide up to spring, and a half ring over it, band wide and d deep (centred on z 0). */
export function arch(w, spring, band, d) {
  const shape = new THREE.Shape(), r = w / 2, R = r + band;
  shape.moveTo(-R, 0);
  shape.lineTo(-R, spring);
  shape.absarc(0, spring, R, Math.PI, 0, true);
  shape.lineTo(R, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, spring);
  shape.absarc(0, spring, r, 0, Math.PI, false);
  shape.lineTo(-r, 0);
  return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -d / 2);
}

/** What fills a wall over an arched gap w wide springing at spring, up to top: the square spandrel round the half circle. */
export function spandrel(w, spring, top, d) {
  const shape = new THREE.Shape(), r = w / 2;
  shape.moveTo(-r, spring);
  shape.lineTo(-r, top);
  shape.lineTo(r, top);
  shape.lineTo(r, spring);
  shape.absarc(0, spring, r, 0, Math.PI, false);
  return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -d / 2);
}
