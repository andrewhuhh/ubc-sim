import * as THREE from 'three';
import { registerProps } from '../../interior-props.js';
import { TEMPLATES, classify } from '../../../buildings/storetypes.js';
import { fitShop, wallsOf } from '../../shopfit.js';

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

/** Where the inner face of the outer walls stands, a little inside the footprint's own edge. */
export const EDGE = { w: -45.8, e: 45.8, n: -34.0, s: 34.8 };

export const C = {
  concrete: '#a3a7aa', rawConcrete: '#b5b3ae', rubber: '#2e2f33', waffle: '#f1f0ec', white: '#f2f1ec', slat: '#e8e2d6',
  oak: '#d9bc8e', maple: '#e2cda8', ply: '#e5ded3', teal: '#1f8fb0', aqua: '#8ed8cf', lime: '#8dc63f', blue: '#1f63c6',
  yellow: '#f2cc00', brace: '#f5e100', navy: '#1e2a4a', orange: '#f07a2a', charcoal: '#3b3b3d', mint: '#9fd8c2',
  bronze: '#2e2a26', glass: '#9fc3d6', carpet: '#4a4c52', panel: '#e5dcc8', wallBlue: '#bfc9d2', plaque: '#26282b',
  copperHi: '#8fb7a2', copper: '#5f8a76', copperLo: '#7a5b3e', board: '#a9a8a3', door: '#f4f4f0', mesh: '#d7d9da',
};

/** The local heading that faces direction (ds, dt) in the room's frame. */
export function face(room, ds, dt) {
  const wx = room.c * ds - room.n * dt, wz = room.n * ds + room.c * dt;
  return Math.atan2(wx, wz) + room.o.a;
}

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

/**
 * A shop counter seated as the shop system fits a storefront unit (shopfit.js): the unit's template room in its brand's
 * colours, with an open front (no glazing) under a fascia in the brand colour, like the Life Building's food bays.
 * front: [s, t] of the front's centre, out: the outward normal along s or t ('+s', '-s', '+t', '-t').
 */
export function shopBay(room, level, front, out, W, D, it, { seed = 0, height = 3.6, walls = true } = {}) {
  const ax = out[1] === 's', sg = out[0] === '+' ? 1 : -1;
  const ns = ax ? sg : 0, nt = ax ? 0 : sg, us = ax ? 0 : sg, ut = ax ? -sg : 0, y0 = room.ly(level);
  const rot = Math.atan2(-ut, us);
  const at = (a, d) => [front[0] + us * a - ns * d, front[1] + ut * a - nt * d];
  const box = (a, d, y, w, h, dd, color, o = {}) => {
    const [s, t] = at(a, d);
    room.box(s, t, y0 + y, Math.max(w, 0.01), Math.max(h, 0.01), Math.max(dd, 0.01), color, { rot, solid: !!o.solid, mat: o.mat || 'paint' });
  };
  const staff = { shirt: it.kind.tier === 3 ? '#3a4046' : it.look.fascia, pants: '#24282c' }, out0 = face(room, ns, nt);
  let lights = 0;
  const put = {
    box,
    light(a, d, y, o = {}) {
      const [s, t] = at(a, d);
      if (lights++ < 2) room.light(s, t, level, { color: o.color, power: 0.45, range: 6, w: 0.9, d: 0.3 });
      else box(a, d, height - 0.08, 0.9, 0.04, 0.3, o.color || '#fff6e0', { mat: 'glow' });
    },
    spot(kind, a, d, o = {}) {
      const [s, t] = at(a, d);
      if (kind === 'counter') room.spot('counter', s, t, level, { heading: out0, tag: staff });
      else if (kind === 'queue' || kind === 'seat') room.spot(kind, s, t, level, { heading: out0 + (o.heading ?? 0) });
    },
  };
  const unit = { W, D, H: height, door: 0, room: TEMPLATES[it.kind.template].room, template: it.kind.template, look: { ...it.look, tier3: it.kind.tier === 3 }, brand: it.kind.brand, seed };
  const { floor, side, back } = wallsOf(unit);
  box(0, D / 2, 0.005, W, 0.02, D, floor);
  if (walls) {
    box(-W / 2 - 0.07, D / 2, 0, 0.14, height, D, side, { solid: true });
    box(W / 2 + 0.07, D / 2, 0, 0.14, height, D, side, { solid: true });
    box(0, D + 0.07, 0, W + 0.28, height, 0.14, back, { solid: true });
  }
  box(0, 0.08, 2.95, W + 0.28, height - 2.95, 0.14, it.look.fascia);
  box(0, -0.0, 3.12, Math.min(W - 0.6, it.shop.n.length * 0.24 + 0.4), 0.3, 0.04, it.look.ink, { mat: 'glow' });
  fitShop(put, unit);
  const [p, q] = [at(-W / 2, 0), at(W / 2, D)];
  room.label(level, [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])], it.shop.n);
}

/** An outlet UBC Food lists here that the shop data lacks: classified by the shop system, in the plain look of a shop
 * whose own colours are not sourced. */
export function listed(n, k, t, c) {
  const shop = { n, k, t, c }, kind = classify(shop), b = kind.brand;
  const look = b ? { fascia: b.fascia, ink: b.ink, accent: b.accent } : { fascia: '#3a4046', ink: '#f4efe4', accent: '#8d949b' };
  return { shop, kind: { ...kind, tier: b ? 1 : 3 }, look };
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
    const gaps = doors.filter(([s, t]) => Math.abs((s - a) * et - (t - b) * es) < 0.3).map(([s, t, w]) => [(s - a) * es + (t - b) * et, w]);
    room.wall(level, a, b, c, d, { color, gaps, h, windows: glass ? [0.12, Math.min(2.7, (h ?? room.top(level) - room.ly(level)) - 0.1)] : null });
  }
}
