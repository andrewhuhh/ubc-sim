import * as THREE from 'three';
import { override } from '../templates.js';
import { frontsOf, innerFront } from '../types/shops.js';
import { ID, UP, FRONT, R, COOLER, COUNTER, POTS, BOWLS, cooled } from './bigway/plan.js';
import { C, planks, tiles, arch, spandrel } from './bigway/kit.js';
import { bake } from '../kits/place.js';
import { INGREDIENTS, BROTHS } from '../../activities/venues/bigwaydata.js';

// Big Way Hot Pot UBC, #222 - 2155 Allison Road: the street door and stair on Allison Road and the store upstairs, after
// its designer's photos (Lin Han Design, linhandesign.com/bigway/ubc): the open cooler in a birch grid surround under
// four lightboxes, the green-tiled counter under a birch bulkhead, vermilion board-and-batten under cream walls, sage
// banquettes, marble and brass two-tops on a geometric tile field in the oak floor, globe pendants, the sauce bar and
// the arch to the jungle-papered room. Its signs, screens, people and the bowl itself are the venue's
// (activities/venues/hotpot.js), on the spots marked here.

const VENUE = 'bigway', WAINSCOT = 1.42, TOP = 0.752;

override({ id: ID }, function* (room, entry) {
  const spot = (role, s, t, heading, { y = 0, ...tag } = {}, up = y) => room.spot('venue', s, t, 1, { heading, y: up, tag: { venue: VENUE, role, ...tag } });
  entry.name = 'Big Way Hot Pot';
  room.levels = [0, UP];
  room.names = ['Entrance', 'Dining room'];
  room.doors = [];
  const door = room.door(FRONT.door, 0, { w: FRONT.doorW, h: 2.25, frame: false });
  const H = room.top(1) - UP;

  // Street level: the shop front from inside, the lobby and the stair.
  const front = frontsOf(entry.b).find((f) => /^big way/i.test(f.shop.n)), [l0, l1, lt0, lt1] = R.lobby, low = UP - 0.3;
  if (front) {
    for (const [a, d, y, w, h, dd, color, o = {}] of innerFront({ f: front, W: 7.7, doorA: FRONT.s - FRONT.door, doorW: FRONT.doorW }, C.red)) {
      room.box(FRONT.s - a, d, y, Math.max(w, 0.01), h, dd, color, { mat: o.mat || 'paint', solid: false });
    }
  }
  const gap = door ? [[FRONT.door - 0.3, FRONT.doorW + 0.1]] : [];
  for (const [a, b] of [[0.3, FRONT.door - FRONT.doorW / 2 - 0.05], [FRONT.door + FRONT.doorW / 2 + 0.05, 8.2]]) if (gap.length) room.solid((a + b) / 2, 0.2, 0, low, b - a, 0.3);
  room.wall(0, 8.1, 0.3, 16.3, 0.3, { color: C.cream });
  room.wall(0, 0.3, 0.3, 0.3, 2.5, { color: C.cream });
  room.wall(0, 0.3, 2.5, 16.3, 2.5, { color: C.cream, doors: false });
  room.wall(0, 16.3, 0.3, 16.3, 2.5, { color: C.cream });
  room.slab(0, [0.05, 16.4, 0.04, 2.6], { color: '#8b8d8f', under: C.ceiling });
  room.label(0, [0, 16.4, 0, 2.6], 'Entrance');
  yield* wainscot(room, 0, 's', lt1, -1, l0, 8.6);
  room.stairs(0, R.stair, '+s', { color: '#a9835a', rail: C.black });
  for (const s of [2.4, 6.2]) room.light(s, 1.4, 0, { color: C.lamp, power: 0.7, range: 6, w: 0.6, d: 0.25 });
  yield;

  // Upstairs: the floor over the stair well, the dark ceiling grid and the outer walls, glazed along the street.
  const [f0, f1, ft0, ft1] = R.strip, [b0, b1, , bt1] = R.store;
  for (const [level, y, o] of [[1, UP, { color: C.oak, under: C.ceiling }], [2, room.H - 0.28, { color: '#8b8d8f', under: C.ceiling }]]) {
    room.slab(level, [0.05, 22.4, 0.04, 2.7], { ...o, y });
    room.slab(level, [2.12, 20.5, 2.7, 15.48], { ...o, y });
  }
  const well = R.stair;
  room.geometry(() => planks([f0, well[0], ft0, 2.65], UP + 0.004, 1), 0, 0, 0);
  room.geometry(() => planks([well[1], f1, ft0, 2.65], UP + 0.004, 2), 0, 0, 0);
  room.geometry(() => planks([well[0], well[1], well[3], 2.65], UP + 0.004, 3), 0, 0, 0);
  const [q0, q1, qt0, qt1] = R.tile;
  for (const [k, r] of [[b0, q0, 2.65, bt1], [q1, b1, 2.65, bt1], [q0, q1, 2.65, qt0], [q0, q1, qt1, bt1]].entries()) room.geometry(() => planks(r, UP + 0.004, 4 + k), 0, 0, 0);
  room.geometry(() => tiles(R.tile, UP + 0.004), 0, 0, 0);
  yield;
  const band = [0.72, 3.0];
  room.wall(1, 0.35, 0.35, 22.1, 0.35, { color: C.cream, windows: band });
  room.wall(1, 0.35, 0.35, 0.35, 2.55, { color: C.cream, h: H });
  room.wall(1, 0.35, 2.65, 2.35, 2.65, { color: C.cream });
  room.wall(1, 2.35, 2.65, 2.35, 15.25, { color: C.cream });
  room.wall(1, 2.35, 15.25, 20.28, 15.25, { color: C.cream });
  room.wall(1, 20.28, 15.25, 20.28, 2.75, { color: C.cream });
  room.wall(1, 20.28, 2.75, 22.1, 2.75, { color: C.cream });
  room.wall(1, 22.1, 2.75, 22.1, 0.35, { color: C.cream });
  yield;
  // The window wall's dark frames, and its cream and vermilion piers.
  for (let s = 0.45; s < 22; s += 1.075) room.box(s, 0.46, band[0], 0.07, band[1] - band[0], 0.08, C.frame, { solid: false });
  for (const y of [band[0] - 0.02, 1.35, band[1] - 0.05]) room.box((f0 + f1) / 2, 0.47, y, f1 - f0, 0.07, 0.1, C.frame, { solid: false });
  for (const s of [0.72, 5.0, 8.72, 12.2, 15.7, 19.2, 21.75]) {
    room.box(s, 0.5, 0, 0.62, H, 0.14, C.cream, { solid: false });
    room.box(s, 0.52, 0, 0.66, WAINSCOT, 0.16, C.red, { solid: false });
    for (const u of [-0.31, 0, 0.31]) room.box(s + u, 0.61, 0, 0.04, WAINSCOT, 0.03, C.redDark, { solid: false });
  }
  for (let s = 1.2; s < 22; s += 1.2) room.box(s, (s < b0 || s > b1 ? 1.5 : 7.8), H + UP - 0.012, 0.03, 0.012, s < b0 || s > b1 ? 2.1 : 14.7, C.grid, { solid: false });
  for (let t = 1.2; t < 15; t += 1.2) room.box((t < 2.65 ? f0 + f1 : b0 + b1) / 2, t, H + UP - 0.012, t < 2.65 ? f1 - f0 : b1 - b0, 0.012, 0.03, C.grid, { solid: false });
  yield;

  // The well's guard: brass rail over glass.
  const [w0, w1, , wt] = well;
  for (const [s, t, w, d] of [[(w0 + w1) / 2, wt + 0.06, w1 - w0 + 0.12, 0.05], [w0 - 0.06, (0.6 + wt) / 2, 0.05, wt - 0.5]]) {
    room.box(s, t, UP, w, 0.95, d * 0.5, '#cfe0e4', { mat: 'glass', solid: false });
    room.box(s, t, UP + 0.95, w, 0.05, d, C.brass, { solid: false });
    room.box(s, t, UP, w, 0.08, d, C.black, { solid: false });
    room.solid(s, t, UP, UP + 1.0, w, d);
  }
  yield* wainscot(room, 1, 't', 2.45, 1, 2.8, 11.65);
  yield* wainscot(room, 1, 's', 2.55, -1, 0.5, 2.3);
  yield* wainscot(room, 1, 's', 2.65, -1, 20.4, 22.0);
  yield* wainscot(room, 1, 't', 20.18, -1, 2.9, 3.5);

  // First, since the venue's level is its first spot's.
  spot('area', 11, 6, 0, { rect: [0.3, 22.2, 0.3, 15.4] });
  yield* cooler(room, spot, H);
  yield* counter(room, spot, H);
  yield* jungle(room, spot, H);
  yield* dining(room, spot);
  room.label(1, [0, 22.4, 0, 15.5], 'Dining room');
  room.label(1, [2.35, 13.1, 11.7, 15.3], 'Jungle room');
});

/** Vermilion board and batten along a wall's face: axis the wall runs on ('s' or 't'), its face at `at` looking `out` along the other axis, from a to b. */
function* wainscot(room, level, axis, at, out, a, b, { h = WAINSCOT, color = C.red } = {}) {
  const y = room.ly(level), put = (u, w, y0, hh, d, col) => {
    const f = at + out * d / 2;
    room.box(axis === 's' ? u : f, axis === 's' ? f : u, y + y0, axis === 's' ? w : d, hh, axis === 's' ? d : w, col, { solid: false });
  };
  put((a + b) / 2, b - a, 0, h, 0.03, color);
  put((a + b) / 2, b - a, h, 0.05, 0.06, C.redDark);
  const n = Math.max(1, Math.round((b - a) / 0.42));
  for (let k = 0; k <= n; k++) put(a + ((b - a) * k) / n, 0.045, 0, h, 0.05, C.redDark);
  yield;
}

/** A birch panel's face: a grid of battens over it, on the plane `at` looking out along s or t. */
function birchGrid(room, axis, at, out, a, b, y0, y1, step = 0.42) {
  const box = (u, w, y, h) => room.box(axis === 's' ? u : at + out * 0.012, axis === 's' ? at + out * 0.012 : u, UP + y, axis === 's' ? w : 0.03, h, axis === 's' ? 0.03 : w, C.batten, { solid: false });
  const n = Math.max(1, Math.round((b - a) / step)), m = Math.max(1, Math.round((y1 - y0) / step));
  for (let k = 0; k <= n; k++) box(a + ((b - a) * k) / n, 0.03, y0, y1 - y0);
  for (let k = 0; k <= m; k++) box((a + b) / 2, b - a, y0 + ((y1 - y0 - 0.03) * k) / m, 0.03);
}

function* cooler(room, spot, H) {
  const { s, t0, blocks, depth, decks } = COOLER, t1 = t0 + blocks, mid = s - depth / 2, face = s - depth - 0.12;
  for (let k = 0; k < blocks; k++) {
    bake(room, 'bwCooler' + k, mid, t0 + 0.5 + k, 1, { rot: -Math.PI / 2 });
    decks.forEach(([y, z, d], j) => spot('pan', mid - z, t0 + 0.5 + k, -Math.PI / 2, { id: INGREDIENTS[cooled(k, j)].id, d }, y));
    yield;
  }
  for (const t of [t0 - 0.09, t1 + 0.09]) {
    room.box((face + s) / 2, t, UP, s - face, H, 0.16, C.birch, { solid: true });
    birchGrid(room, 't', face, -1, t - 0.08, t + 0.08, 0, H, 0.42);
  }
  birchGrid(room, 's', t1 + 0.17, 1, face, s, 0, H);
  birchGrid(room, 's', t0 - 0.17, -1, face, s, 0, H);
  room.box((face + s) / 2, (t0 + t1) / 2, UP + 2.08, s - face, H - 2.08, blocks, C.birch, { solid: false });
  room.box(face - 0.03, (t0 + t1) / 2, UP + 2.26, 0.06, 0.94, blocks - 0.1, C.black, { solid: false });
  spot('steps', face - 0.065, (t0 + t1) / 2, -Math.PI / 2, { y: 2.73, w: blocks - 0.16, h: 0.86 });
  for (const t of [t0 + 1, t0 + 3, t0 + 5]) room.light(face - 0.9, t, 1, { color: C.lamp, power: 0.7, range: 6, w: 0.24, d: 0.24 });

  // Bowls and tongs at the head of the line.
  room.box(BOWLS.s, BOWLS.t, UP, 1.0, BOWLS.h - 0.04, 0.5, C.birch, { solid: true });
  room.box(BOWLS.s, BOWLS.t, UP + BOWLS.h - 0.04, 1.04, 0.04, 0.54, C.black, { solid: false });
  bake(room, 'bwBowls', BOWLS.s, BOWLS.t, 1, { y: BOWLS.h, rot: 0 });
  spot('bowls', BOWLS.s, BOWLS.t - 0.7, 0, { y: BOWLS.h });
  yield;
}

function* counter(room, spot, H) {
  const { s0, s1, t, depth, h, back, scale, pass } = COUNTER, mid = (s0 + s1) / 2, w = s1 - s0, tm = t + depth / 2;
  room.box(mid + 0.08, tm, UP, w - 0.16, h - 0.05, depth, C.green, { solid: true });
  room.box(mid + 0.08, tm - 0.02, UP + h - 0.05, w - 0.16, 0.05, depth + 0.08, C.black, { solid: false });
  // Upright tiles: light grout lines a tile apart, and a few tiles off the glaze's tone.
  const grout = [];
  for (let s = s0 + 0.2; s < s1; s += 0.1) grout.push([0.006, h - 0.05, 0.006, C.grout, s, UP + (h - 0.05) / 2, t - 0.002, 0]);
  for (let y = 0.25; y < h - 0.1; y += 0.25) grout.push([w - 0.16, 0.006, 0.006, C.grout, mid + 0.08, UP + y, t - 0.002, 0]);
  for (let k = 0; k < 60; k++) grout.push([0.092, 0.242, 0.004, ['#5f8157', '#4b6a44', '#688a5f'][k % 3], s0 + 0.25 + 0.1 * ((k * 37) % 67), UP + 0.125 + 0.25 * (k % 4), t - 0.001, 0]);
  room.boxesGeo(grout.filter(([, hh, , , , y]) => y + hh / 2 < UP + h - 0.04 || hh > 0.9));
  spot('neon', 15.9, t - 0.03, Math.PI, { y: 0.56, w: 2.6, h: 0.86 });
  yield;
  // The birch bulkhead over it with the two menu screens, and the pole display over the scale.
  const y0 = 2.35;
  room.box(mid, tm, UP + y0, w, H - y0, depth, C.birch, { solid: false });
  birchGrid(room, 's', t, -1, s0, s1, y0, H, 0.38);
  room.box(s0 + 0.08, tm, UP, 0.16, H, depth, C.birch, { solid: true });
  birchGrid(room, 't', s0, -1, t, t + depth, 0, H, 0.35);
  for (const [k, s] of [[0, 15.2], [1, 17.45]]) {
    room.box(s, t - 0.06, UP + 2.45, 1.9, 0.9, 0.06, C.black, { solid: false });
    spot('menu', s, t - 0.095, Math.PI, { y: 2.9, w: 1.82, h: 0.82, k });
  }
  room.box(scale, tm - 0.05, UP + h, 0.46, 0.05, 0.42, '#2a2c2f', { solid: false });
  room.box(scale, tm - 0.05, UP + h + 0.05, 0.42, 0.012, 0.38, '#c9cdd0', { solid: false });
  room.box(scale + 0.55, tm + 0.1, UP + h, 0.05, 0.42, 0.05, C.black, { solid: false });
  room.box(scale + 0.55, tm + 0.06, UP + h + 0.42, 0.86, 0.62, 0.07, C.black, { solid: false });
  spot('display', scale + 0.55, tm + 0.02, Math.PI, { y: h + 0.73, w: 0.8, h: 0.56 });
  spot('scale', scale, t - 0.55, 0, { y: h + 0.062, at: [scale, tm - 0.05] });
  spot('order', 16.6, t - 0.6, 0);
  spot('till', 17.2, back - 0.75, Math.PI);
  room.box(17.0, tm + 0.12, UP + h, 0.36, 0.04, 0.3, '#2b2e33', { solid: false });
  room.box(17.0, tm + 0.1, UP + h + 0.04, 0.34, 0.28, 0.03, '#1d2024', { solid: false });
  room.box(pass, tm - 0.05, UP + h, 1.0, 0.02, 0.42, '#8f6b43', { solid: false });
  spot('pass', pass, t - 0.55, 0, { y: h + 0.02, at: [pass, tm - 0.05] });
  yield;
  // The back counter of broth pots, its shelf, and the kitchen wall behind.
  room.box(mid, back + 0.32, UP, w, 0.86, 0.64, '#8f9498', { solid: true });
  room.box(mid, back + 0.32, UP + 0.86, w, 0.03, 0.66, '#b7bbbf', { solid: false });
  POTS.forEach((s, k) => {
    bake(room, 'bwPot', s, back + 0.32, 1, { y: 0.89 });
    room.cyl(s, back + 0.32, UP + 0.89 + 0.36, 0.275, 0.02, BROTHS[k].soup, { seg: 16 });
    spot('broth', s, back + 0.32, Math.PI, { id: BROTHS[k].id, y: 1.35 });
  });
  spot('cook', POTS[1], back - 0.45, 0);
  room.box(mid, back + 0.5, UP + 1.95, w, 0.04, 0.3, C.steel, { solid: false });
  for (let k = 0; k < 9; k++) room.box(s0 + 0.6 + k * 0.72, back + 0.5, UP + 1.99, 0.3, 0.12 + (k % 3) * 0.06, 0.2, ['#c8ccd0', '#8c2f22', '#d9c08a', '#3a3d41'][k % 4], { solid: false });
  room.wall(1, s0 - 0.1, back + 0.76, 20.2, back + 0.76, { color: '#d8dbdc', t: 0.12 });
  room.box(19.5, back + 0.68, UP, 0.9, 2.05, 0.05, C.birch, { solid: false });
  room.wall(1, s0 - 0.1, t + depth, s0 - 0.1, back + 0.76, { color: C.cream, t: 0.16 });
  for (const s of [14.6, 16.9, 19.0]) room.light(s, 12.3, 1, { color: '#fff6e6', power: 0.6, range: 6, w: 0.5, d: 0.5 });
  yield;
}

/** The arch, and the room behind it: jungle paper over vermilion battens, a banquette down its back wall. */
function* jungle(room, spot, H) {
  const [s0, s1, t0, t1] = R.jungle, gap = 1.5, a = 11.7, spring = 1.75, front = t0 - 0.1;
  room.wall(1, s0, front, s1 + 0.1, front, { color: C.cream, t: 0.2, gaps: [[a - s0, gap, H]], doors: false });
  room.wall(1, s1 + 0.1, front, s1 + 0.1, t1, { color: C.cream, t: 0.2 });
  room.add(() => spandrel(gap, spring, H, 0.2), C.cream, a, UP, front);
  room.add(() => arch(gap - 0.02, spring, 0.14, 0.3), C.red, a, UP, front);
  yield* wainscot(room, 1, 's', t0 - 0.2, -1, s0, a - gap / 2 - 0.16);
  for (const [axis, at, out, u, v] of [['s', t0, 1, s0, a - gap / 2 - 0.16], ['s', t1, -1, s0, s1], ['t', s0, 1, t0, t1], ['t', s1, -1, t0, t1]]) {
    yield* wainscot(room, 1, axis, at, out, u, v);
    const w = v - u, m = (u + v) / 2, heading = axis === 's' ? (out > 0 ? 0 : Math.PI) : out * Math.PI / 2;
    spot('paper', axis === 's' ? m : at + out * 0.02, axis === 's' ? at + out * 0.02 : m, heading, { y: (WAINSCOT + 0.05 + H) / 2, w, h: H - WAINSCOT - 0.07 });
  }
  yield* banquette(room, spot, 's', t1 - 0.03, -1, 3.0, 10.0);
  for (const s of [4.0, 5.9, 7.8, 9.4]) {
    table(room, s, t1 - 0.98);
    chair(room, spot, s, t1 - 1.62, 0);
  }
  for (const s of [4.0, 7.8]) pendant(room, s, t1 - 1.0, 1.95, 0.2);
  for (const s of [5, 9.5]) room.light(s, (t0 + t1) / 2, 1, { color: C.lamp, power: 0.55, range: 6, w: 0.24, d: 0.24 });
}

function* dining(room, spot) {
  // Two-tops in rows on the tile, chairs either side.
  for (const s of [6.0, 8.0, 10.0, 12.0, 13.9]) for (const t of [5.3, 7.2, 9.1]) {
    if (s > 13 && t > 9) continue;
    table(room, s, t);
    chair(room, spot, s, t - 0.62, 0);
    chair(room, spot, s, t + 0.62, Math.PI);
    yield;
  }
  yield* banquette(room, spot, 't', 2.48, 1, 7.4, 11.5);
  for (const t of [8.2, 9.6, 10.9]) {
    table(room, 3.42, t);
    chair(room, spot, 4.06, t, -Math.PI / 2);
  }
  yield* banquette(room, spot, 's', 0.62, 1, 1.1, 8.3);
  for (const s of [2.0, 3.7, 5.4, 7.1]) {
    table(room, s, 1.55);
    chair(room, spot, s, 2.18, Math.PI);
  }
  for (const s of [6.0, 8.0, 10.0, 12.0]) pendant(room, s, 7.2, 2.05, 0.16);
  for (const s of [2.85, 6.25]) pendant(room, s, 1.55, 2.05, 0.16);
  yield;
  // The sauce bar: an oak cabinet with a black top, jars and squeeze bottles, its sign hung over it.
  const sb = [2.5, 3.1, 3.6, 6.2], sm = (sb[0] + sb[1]) / 2, tm = (sb[2] + sb[3]) / 2;
  room.box(sm, tm, UP, 0.6, 0.88, sb[3] - sb[2], C.birch, { solid: true });
  room.box(sm + 0.01, tm, UP + 0.88, 0.64, 0.04, sb[3] - sb[2] + 0.04, C.black, { solid: false });
  for (let k = 1; k < 5; k++) room.box(sb[1] + 0.004, sb[2] + k * 0.52, UP + 0.06, 0.012, 0.78, 0.012, '#8d6c45', { solid: false });
  for (let k = 0; k < 9; k++) {
    const t = sb[2] + 0.22 + k * 0.27, tall = k % 3 === 2;
    room.cyl(sm + (k % 2 ? 0.1 : -0.08), t, UP + 0.92, tall ? 0.035 : 0.07, tall ? 0.2 : 0.11, ['#2c2d2f', '#c9ccce', '#a8301c', '#d9a441', '#5f7f3a'][k % 5], { seg: 10 });
  }
  for (const t of [4.35, 5.45]) room.box(3.3, t, UP + 2.72, 0.02, room.top(1) - UP - 2.72, 0.02, C.brass, { solid: false });
  room.box(3.3, tm, UP + 2.38, 0.08, 0.34, 1.5, C.black, { solid: false });
  spot('sauce', 3.345, tm, Math.PI / 2, { y: 2.55, w: 1.44, h: 0.29 });
  for (const [s, t] of [[5, 3.4], [10.2, 3.6], [15.6, 3.4], [15.9, 7], [5, 10.7], [10.2, 10.7], [18.2, 1.4], [21.2, 1.5]]) room.light(s, t, 1, { color: C.lamp, power: 0.6, range: 7, w: 0.24, d: 0.24 });
  // Birch wall lights: brass sconces on the cream.
  for (const [s, t] of [[2.5, 9], [2.5, 3.1], [2.5, 6.8]]) {
    room.box(s, t, UP + 1.95, 0.05, 0.24, 0.24, C.brass, { solid: false });
    room.box(s + 0.035, t, UP + 1.98, 0.04, 0.18, 0.18, C.lamp, { mat: 'glow', solid: false });
  }
  spot('stairhead', 16.6, 1.4, Math.PI / 2);
}

function table(room, s, t) {
  room.prop('bwTable', s, t, 1);
}

/** A chair facing local heading (0 is +t), and its place at the table for the venue. */
function chair(room, spot, s, t, heading) {
  room.prop('bwChair', s, t, 1, { rot: heading });
  spot('seat', s + Math.sin(heading) * 0.02, t + Math.cos(heading) * 0.02, heading, { y: 0.47, table: TOP });
}

/** A sage banquette with its back on the plane `at` looking `out`, channelled every 0.16 m, from a to b. */
function* banquette(room, spot, axis, at, out, a, b) {
  const m = (a + b) / 2, w = b - a;
  const put = (d, y, dd, h, color, u = m, len = w, solid = false) => {
    const f = at + out * (d + dd / 2);
    room.box(axis === 's' ? u : f, axis === 's' ? f : u, UP + y, axis === 's' ? len : dd, h, axis === 's' ? dd : len, color, { solid });
  };
  put(0, 0, 0.56, 0.3, C.birch, m, w, true);
  put(0, 0.3, 0.6, 0.16, C.sage);
  put(0, 0.46, 0.12, 0.6, C.sage);
  const f = at + out * 0.123, seams = [];
  for (let u = a + 0.16; u < b - 0.05; u += 0.16) seams.push(axis === 's' ? [0.012, 0.58, 0.006, C.sageDark, u, UP + 0.77, f, 0] : [0.006, 0.58, 0.012, C.sageDark, f, UP + 0.77, u, 0]);
  room.boxesGeo(seams);
  yield;
}

function pendant(room, s, t, y, r) {
  const top = room.top(1) - UP;
  room.box(s, t, UP + y + r * 0.95, 0.018, top - y - r * 0.95, 0.018, C.brass, { solid: false });
  room.add(() => new THREE.SphereGeometry(r, 14, 10), C.lamp, s, UP + y, t, 0, 'glow');
}
