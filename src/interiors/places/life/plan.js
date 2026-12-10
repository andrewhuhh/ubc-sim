import * as THREE from 'three';
import { registerProps } from '../../interior-props.js';
export { face, shopBay, listed } from '../../kits/shopbay.js';

// The UBC Life Building (the 1968 Student Union Building, renewed by Perkins&Will for UBC in 2017-18) in its footprint's
// frame: +s runs campus east (true bearing ~62°), +t campus south. The 1968 column grid (2014 development permit sheets
// DP-03-00..04) is centred on the footprint at true scale: columns L..A at 7315 / 9754 mm bays, rows 1..10 at 7315 mm.
// Sources and confidence per floor: the Mapper handoff dossier (handoffs/UBCS-296 in the captain drive).

/** Floor levels from the permit (basement 83.638 m, main 87.600 m, level 2 91.562 m), and the roof deck (95.068 m). */
export const LEVELS = [-3.96, 0, 3.96];
export const ROOF = 7.47;
export const B = 0, M = 1, U = 2;

const BAYS = { L: 0, K: 7.315, J: 14.63, H: 24.384, G: 34.138, F: 43.892, E: 53.646, D: 63.4, C: 73.154, B: 80.469, A: 87.784 };
/** s of a grid column (F is the centre line), t of a grid row (1 north .. 10 south). */
export const col = (c) => BAYS[c] - 43.892;
export const row = (r) => (r - 1) * 7.315 - 32.918;
export const COLS = Object.keys(BAYS);

/** UBC's Level 2 room plan (OSIS, March 2025) in its printed pixels, campus north up: x to s, y to t. */
export const ox = (x) => (x - 553) / 15.5 - 9.754;
export const oy = (y) => (y - 280) / 15.5 - 18.288;
export const orect = (x0, x1, y0, y1) => [ox(x0), ox(x1), oy(y0), oy(y1)];
/** The two cars (EV1, EV2) in the wood-clad central core, opening west onto the Level 2 concourse 2000: the shaft and each car's middle (t). */
export const SHAFT = orect(700, 735, 480, 600);
export const LIFTS = [oy(510), oy(570)];

/** Where the inner face of the outer walls stands, a little inside the footprint's own edge. */
export const EDGE = { w: -45.8, e: 45.8, n: -34.0, s: 34.8 };

export const C = {
  concrete: '#a3a7aa', rawConcrete: '#b5b3ae', rubber: '#2e2f33', waffle: '#f1f0ec', white: '#f2f1ec', slat: '#e8e2d6',
  oak: '#d9bc8e', maple: '#e2cda8', ply: '#e5ded3', teal: '#1f8fb0', aqua: '#8ed8cf', lime: '#8dc63f', blue: '#1f63c6',
  yellow: '#f2cc00', brace: '#f5e100', navy: '#1e2a4a', orange: '#f07a2a', charcoal: '#3b3b3d', mint: '#9fd8c2',
  bronze: '#2e2a26', glass: '#9fc3d6', carpet: '#4a4c52', panel: '#e5dcc8', wallBlue: '#bfc9d2', plaque: '#26282b',
  copperHi: '#8fb7a2', copper: '#5f8a76', copperLo: '#7a5b3e', board: '#a9a8a3', door: '#f4f4f0', mesh: '#d7d9da',
};

registerProps({
  navyChair: (L, { box }) => {
    box(L, 0.42, 0.04, 0.4, 0, 0.45, 0, '#ffffff');
    for (const x of [-0.17, -0.06, 0.06, 0.17]) box(L, 0.04, 0.42, 0.03, x, 0.49, -0.19, '#ffffff');
    box(L, 0.42, 0.06, 0.04, 0, 0.88, -0.19, '#ffffff');
    for (const [x, z] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) box(L, 0.03, 0.45, 0.03, x, 0, z, '#ffffff');
  },
  communal: (L, { box }) => {
    box(L, 3.6, 0.05, 1.0, 0, 0.72, 0, '#e2cda8');
    for (const x of [-1.6, 1.6]) box(L, 0.08, 0.72, 0.9, x, 0, 0, '#e2cda8');
  },
  benchBox: (L, { box }) => {
    box(L, 3.4, 0.38, 0.32, 0, 0, 0, '#f2f1ec');
    box(L, 3.5, 0.06, 0.4, 0, 0.38, 0, '#d9bc8e');
  },
  pouf: (L, { cyl }) => cyl(L, 0.26, 0.26, 0.45, 0, 0, 0, '#ffffff', 14),
  roundCafe: (L, { box, cyl }) => {
    cyl(L, 0.4, 0.4, 0.03, 0, 0.72, 0, '#f2f1ec', 18);
    box(L, 0.08, 0.72, 0.08, 0, 0, 0, '#8d949b');
    cyl(L, 0.28, 0.28, 0.03, 0, 0, 0, '#8d949b', 12);
  },
  classTable: (L, { box }) => {
    box(L, 1.8, 0.04, 0.6, 0, 0.72, 0, '#e2cda8');
    box(L, 1.8, 0.45, 0.03, 0, 0.27, 0.27, '#e2cda8');
    for (const x of [-0.8, 0.8]) box(L, 0.06, 0.72, 0.5, x, 0, 0, '#8d949b');
  },
  stackChair: (L, { box }) => {
    box(L, 0.46, 0.05, 0.44, 0, 0.45, 0, '#ffffff');
    box(L, 0.46, 0.4, 0.04, 0, 0.5, -0.21, '#ffffff');
    for (const [x, z] of [[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]]) box(L, 0.025, 0.45, 0.025, x, 0, z, '#9aa0a6');
  },
}, {
  navyChair: [0.45, 0.45, 0], communal: [3.6, 1.0, 0.77], benchBox: [3.5, 0.4, 0.44], pouf: [0.52, 0.52, 0.45],
  roundCafe: [0.8, 0.8, 0.75], classTable: [1.8, 0.6, 0.76], stackChair: [0.46, 0.46, 0],
});

/** A sign plate (room-number plaque, stair or level sign) flat on a wall at (s, t), facing (ds, dt). */
export function plate(room, level, s, t, ds, dt, w, h, color, y = 1.5) {
  room.box(s + ds * 0.06, t + dt * 0.06, room.ly(level) + y, ds ? 0.03 : w, h, ds ? w : 0.03, color);
}

/** A yellow wide-flange seismic brace leaning in the vertical plane through (s0, t0)-(s1, t1), from y0 up to y1. */
export function brace(room, level, s0, t0, s1, t1, y0, y1, color = C.brace) {
  const len = Math.hypot(s1 - s0, t1 - t0), h = y1 - y0, run = Math.hypot(len, h);
  const g = new THREE.BoxGeometry(run, 0.22, 0.2).rotateZ(Math.atan2(h, len));
  room.add(g, color, (s0 + s1) / 2, room.ly(level) + (y0 + y1) / 2, (t0 + t1) / 2, Math.atan2(-(t1 - t0), s1 - s0));
}

/** Walls round rect on level i with door gaps [s, t, w] on any side; glass: a glazed enclosure (the yellow stair). */
export function enclose(room, level, [s0, s1, t0, t1], doors = [], { color = C.white, glass = false, h = null } = {}) {
  const sides = [[s0, t0, s1, t0], [s1, t0, s1, t1], [s1, t1, s0, t1], [s0, t1, s0, t0]];
  for (const [a, b, c, d] of sides) {
    const len = Math.hypot(c - a, d - b), es = (c - a) / len, et = (d - b) / len;
    const gaps = doors.filter(([s, t]) => Math.abs((s - a) * et - (t - b) * es) < 0.3).map(([s, t, w, head]) => [(s - a) * es + (t - b) * et, w, head]);
    room.wall(level, a, b, c, d, { color, gaps, h, windows: glass ? [0.12, Math.min(2.7, (h ?? room.top(level) - room.ly(level)) - 0.1)] : null });
  }
}
