import * as THREE from 'three';
import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';
import { baseOf } from '../../world/terrain.js';

const CONCRETE = '#9a968c';
const MAPLE = '#d8b77a';
const BROWN = '#6a4a3a';
const TAN = '#c9b07a';
const RED = '#b8322e';

// The entrance off the Main Mall courtyard is Level 3. Levels 1 and 2 are Sedgewick's two underground floors, renovated and
// extended west as the base of the 1997 building (koerner.library.ubc.ca): stacks, silent study carrels and workstations,
// with the bookable group study rooms on Level 1. A stair runs down along the rear wall; the lifts are at the rear.
const LEVELS = [-7.2, -3.6, 0];
const L1 = 0, L2 = 1, L3 = 2;
const DRUMS = [[-31, -3], [-31, 3], [31, -3], [31, 3]];

override({ id: 2114 }, function* (room, entry) {
  room.levels = LEVELS.slice();
  room.names = ['Level 1', 'Level 2', 'Level 3'];
  room.H = Math.min(entry.H, baseOf(entry.b) + entry.b.H - entry.y);
  const L = entry.frame.L / 2 - 1, W = entry.frame.W / 2 - 1, top = room.H - 0.4;
  const RUNS = [[-12, -4, W - 2.4, W - 0.2], [-20, -12, W - 2.4, W - 0.2]];
  const put = (kind, s, t, level, opts) => DRUMS.every(([ds, dt]) => Math.hypot(s - ds, t - dt) > 4.8)
    && RUNS.every(([s0, s1, t0, t1]) => s < s0 - 5 || s > s1 + 2 || t < t0 - 1 || t > t1 + 1)
    && bake(room, kind, s, t, level, opts);
  yield* room.shelling({ wall: '#d8d2c4', floor: '#7c8494', ceiling: CONCRETE, windows: true, band: [0.8, 3.4] });
  yield;
  for (let t = -W + 1.5; t < W - 1; t += 3) room.box(0, t, top - 0.08, 2 * L - 1, 0.05, 0.16, '#f4f6ff', { mat: 'glow' });
  for (const i of [L1, L2]) for (let t = -W + 1.5; t < W - 1; t += 3) room.box(0, t, room.top(i) - 0.08, 2 * L - 1, 0.05, 0.16, '#f4f6ff', { mat: 'glow' });
  for (let s = -L + 3; s < L - 1; s += 6) room.box(s, 0, top - 0.55, 0.4, 0.5, 2 * W, CONCRETE);

  yield;
  room.label(L3, [-L, -8, -W, W], 'Study floor');
  room.slab(L3, [-L, -8, -W, W], { color: BROWN, y: 0.02 });
  for (let s = -L + 1.5; s < -9; s += 2.6) for (const t of [-W + 0.9, W - 0.9]) put('carrelPair', s, t, L3, { rot: t < 0 ? 0 : Math.PI });
  for (let s = -L + 3; s < -10; s += 5) { put('readingTable', s, 0, L3); room.spot('stand', s, 1.4, L3); }
  room.light(-L + 12, 0, L3, { color: '#fff4e0', power: 0.6, range: 14 });

  yield;
  room.label(L3, [-8, 8, -W, W], 'Service desk');
  put('deskCurve', 0, -W + 2.4, L3);
  room.spot('counter', 0, -W + 3.6, L3, { heading: Math.PI });
  put('directory', -6, W - 0.5, L3, { rot: Math.PI });
  for (const s of [-4, 4]) put('bookCart', s, W - 1.2, L3);
  room.box(0, 0, LEVELS[0], 2.2, top - LEVELS[0], 2.2, '#a9a9a4', { solid: true });
  room.light(0, 0, L3, { color: '#ffffff', power: 0.5, range: 12 });

  yield;
  room.label(L3, [8, 22, -W, W], 'Stacks');
  for (let s = 9.5; s < 21; s += 2.3) {
    for (const t of [-W + 3.2, W - 3.2]) put('stackRange', s, t, L3, { rot: Math.PI / 2 });
    put('stackEnd', s, 0, L3, { color: MAPLE });
  }

  yield;
  partition(room, L3, 22, -W, 22, W, { color: TAN, doors: [[22, 0, 2.4]] });
  room.label(L3, [22, L, -W, 0], 'Computer lab');
  room.slab(L3, [22, L, -W, 0], { color: '#d9a98b', y: 0.03 });
  for (let s = 23.5; s < L - 1; s += 2.2) for (const t of [-W + 1.2, -3]) put('pcDesk', s, t, L3);
  yield;
  room.label(L3, [22, L, 0, W], 'Group study');
  room.box(L - 0.05, W / 2, 0, 0.08, top, W, RED);
  for (let s = 24; s < L - 2; s += 4.5) put('tableSet', s, W / 2, L3, { color: '#33363a' });
  room.light(28, 0, L3, { color: '#ffffff', power: 0.6, range: 12 });

  yield;
  room.stairs(L1, RUNS[0], '-s', { color: CONCRETE, rail: BROWN });
  room.stairs(L2, RUNS[1], '-s', { color: CONCRETE, rail: BROWN });
  for (const [i, [s0, s1, t0, t1]] of [[L2, RUNS[0]], [L3, RUNS[1]]]) {
    room.wall(i, s0, t0, s1, t0, { h: 1.1, color: BROWN });
    room.wall(i, s1, t0, s1, t1, { h: 1.1, color: BROWN });
  }
  yield;
  room.lift(0, W - 2.0, { rot: Math.PI });
  for (const [ds, dt] of [[-31.1, 3.0], [31.1, 3.5]]) {
    room.add(new THREE.CylinderGeometry(4, 4, -2.9 - LEVELS[0], 16), '#2b3038', ds, (LEVELS[0] - 2.9) / 2, dt);
    room.solid(ds, dt, LEVELS[0], -2.9, 8, 6);
  }

  yield;
  for (const i of [L1, L2]) {
    for (let s = -L + 2; s < 14; s += 2.3) {
      if (Math.abs(s) < 2) continue;
      for (const t of [-W + 3.2, W - 3.2]) put('stackRange', s, t, i, { rot: Math.PI / 2 });
      put('stackEnd', s, 0, i, { color: MAPLE });
      yield;
    }
    room.light(-L + 10, 0, i, { color: '#fff4e0', power: 0.5, range: 14 });
    room.light(-4, 0, i, { color: '#fff4e0', power: 0.5, range: 12 });
  }
  yield;
  room.label(L2, [-L, 14, -W, W], 'Stacks');
  room.label(L2, [14, L, -W, W], 'Silent study');
  for (let s = 15.5; s < L - 1; s += 2.6) for (const t of [-W + 0.9, W - 0.9]) put('carrelPair', s, t, L2, { rot: t < 0 ? 0 : Math.PI });
  for (let s = 17; s < L - 3; s += 5) { put('readingTable', s, 0, L2); room.spot('stand', s, 1.4, L2); }
  yield;
  put('vending', 15, -W + 0.6, L2);
  put('vending', 16.2, -W + 0.6, L2);
  room.light(24, 0, L2, { color: '#fff4e0', power: 0.5, range: 12 });

  yield;
  room.label(L1, [-L, 14, -W, W], 'Stacks');
  room.label(L1, [14, L, -W, 0], 'Workstations');
  for (let s = 15.5; s < L - 1; s += 2.2) for (const t of [-W + 1.2, -3]) put('pcDesk', s, t, L1);
  yield;
  const gw = 13 / 3;
  partition(room, L1, 14, 0.5, 27, 0.5, { color: TAN, doors: Array.from({ length: 3 }, (_, k) => [14 + (k + 0.5) * gw, 0.5, 1.0]) });
  for (let k = 0; k < 3; k++) {
    const s0 = 14 + k * gw;
    room.label(L1, [s0, s0 + gw, 0.5, W], 'Group study ' + (k + 1));
    partition(room, L1, s0, 0.5, s0, W, { color: TAN });
    put('tableSet', s0 + gw / 2, W / 2 + 0.8, L1, { color: '#33363a' });
    room.box(s0 + gw / 2, W - 0.05, LEVELS[L1] + 0.9, 2.4, 1.2, 0.04, '#f1f3f4');
  }
  partition(room, L1, 27, 0.5, 27, W, { color: TAN });
  room.light(24, -4, L1, { color: '#ffffff', power: 0.5, range: 12 });
});
