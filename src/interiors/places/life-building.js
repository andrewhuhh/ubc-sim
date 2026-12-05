import { override } from '../templates.js';
import { bake, partition } from '../kits/place.js';
import { indoorShops } from '../types/shops.js';

const CONCRETE = '#b3b5b7';
const SOFFIT = '#bfc0c0';
const RUBBER = '#5a5d63';
const CARPET = '#4a4d52';
const SLAT = '#e4d3b8';
const WALL = '#e9e7e1';
const PART = '#dcdad4';
const LED = '#f4f6ff';
const GRID = 9.75;
// Levels from the 2020 development permit: basement 83.638 m, main 87.600 m, level 2 91.562 m. The ARC fitness centre
// is on the Lower Level with its change rooms and spin room; the food services kitchen backs onto it.
const LEVELS = [-3.96, 0, 3.96];
const B = 0, M = 1, U = 2;
const DOWN = [20, 28, -5.35, -3.15];
const MURAL = ['#2a88c8', '#3a9a4a', '#e8892a', '#1d2126', '#f0d800', '#c8312b', '#1d2126', '#2a88c8'];

function mural(room, s0, s1, t, side) {
  room.box((s0 + s1) / 2, t, 0, s1 - s0, 3.6, 0.08, '#f6f4ee', { solid: true });
  let k = 0;
  for (let s = s0 + 0.3; s < s1 - 0.3; s += 0.32) {
    for (let r = 0; r < 6; r++) {
      k = Math.imul(k ^ (k >>> 15), 2246822519) + Math.imul(r + 7, 3266489917) + Math.round(s * 97) >>> 0;
      if (k % 3 === 0) continue;
      const w = 0.12 + (k % 7) * 0.07, h = 0.04 + ((k >> 4) % 5) * 0.05;
      room.box(s, t + side * 0.05, 0.3 + r * 0.52 + ((k >> 8) % 5) * 0.06, w, h, 0.02, MURAL[(k >> 3) % MURAL.length]);
      if (k % 5 === 1) room.box(s + 0.1, t + side * 0.06, 0.2 + r * 0.55, 0.025, 0.4 + (k % 4) * 0.15, 0.02, '#1d2126', { rot: 0 });
    }
  }
}

function lounge(room, s, t, rug) {
  bake(room, rug, s, t, M);
  bake(room, 'roundTable', s, t, M);
  bake(room, 'tubChair', s - 1.1, t + 0.5, M, { rot: 2.2 });
  bake(room, 'tubChairBlue', s + 1.1, t + 0.4, M, { rot: -2.2 });
  bake(room, 'shellChair', s + 0.2, t - 1.1, M);
  room.spot('seat', s - 1.1, t + 0.5, M, { heading: 2.2 });
  room.spot('seat', s + 1.1, t + 0.4, M, { heading: -2.2 });
}

function strips(room, s0, s1, t0, t1, y, every = 3.2) {
  for (let t = t0; t <= t1; t += every) room.box((s0 + s1) / 2, t, y - 0.12, s1 - s0, 0.05, 0.12, LED, { mat: 'glow' });
}

override({ name: 'Life Building' }, (room, entry) => {
  const L = entry.frame.L / 2 - 0.6, W = entry.frame.W / 2 - 0.6;
  room.levels = LEVELS.slice();
  room.names = ['Lower Level', 'Main Level', 'Level 2'];
  const yb = room.ly(B), y1 = room.ly(U), hb = room.top(B) - yb;
  room.shell({ wall: WALL, floor: CONCRETE, ceiling: SOFFIT, windows: true, band: [1.1, 3.6] });
  room.slab(B, [-L, 0, -W, W], { color: RUBBER, under: SOFFIT, y: yb + 0.02 });
  room.box(-L / 2, 0, room.top(B) - 0.1, L, 0.04, 2 * W, '#1e1f22');

  for (let s = -Math.floor(L / GRID) * GRID; s <= L - 2; s += GRID) {
    for (let t = -Math.floor(W / GRID) * GRID; t <= W - 2; t += GRID) {
      if (Math.abs(s) < 1 || !room.inside(s, t)) continue;
      room.box(s, t, yb, 0.6, -yb, 0.6, s < 0 ? '#2a2c30' : '#c9cacb', { solid: true });
      room.box(s, t, 0, 0.6, y1, 0.6, '#c9cacb', { solid: true });
      if (s < -1 || Math.abs(t) > 15) room.box(s, t, y1, 0.6, room.top(U) - y1, 0.6, '#c9cacb', { solid: true });
    }
  }

  const cw = 5;
  room.label(M, [-L, L, -cw, cw], 'Concourse');
  strips(room, -L + 2, L - 2, -cw + 1, cw - 1, y1, 2.4);
  for (const t of [-cw + 0.6, cw - 0.6]) {
    room.box(0, t, y1 - 0.95, 2 * L - 2, 0.55, 0.55, '#f2f2f0');
    room.box(0, t * 0.5, y1 - 0.5, 2 * L - 2, 0.06, 0.4, '#8d949b');
  }
  mural(room, -L * 0.62, -L * 0.08, -cw - 0.2, 1);
  lounge(room, -L * 0.5, -cw + 2.4, 'rugRound');
  lounge(room, -L * 0.22, -cw + 2.2, 'rugRoundBlue');
  lounge(room, L * 0.35, cw - 2.4, 'rugRound');
  bake(room, 'bins', 2, -cw + 0.5, M);
  bake(room, 'bottleFiller', 3.4, -cw + 0.3, M);
  bake(room, 'directory', -L + 3, 0, M, { rot: Math.PI / 2 });
  for (const s of [-L * 0.6, 0, L * 0.6]) room.light(s, 0, M, { color: LED, power: 0.6, range: 12 });

  const ft = cw + 9;
  room.label(M, [-L, L * 0.2, cw, ft], 'Food outlets');
  partition(room, M, -L, ft, L * 0.2, ft, { color: PART, doors: [[-L * 0.4, ft, 2], [0, ft, 2]] });
  const stalls = ['stallRed', 'stallGreen', 'stallGold', 'stallBlue', 'stallRed'], shops = indoorShops(entry.b);
  for (let i = 0; i < 5; i++) {
    const s = -L + 4 + i * 4.1, it = shops[i];
    bake(room, stalls[i], s, ft - 1.3, M, { rot: Math.PI });
    room.spot('queue', s, ft - 3.2, M, { heading: 0 });
    if (!it) continue;
    room.label(M, [s - 1.6, s + 1.6, ft - 3.6, ft], it.shop.n);
    room.spot('counter', s, ft - 0.9, M, { heading: Math.PI, tag: { shirt: it.look.fascia, pants: '#24282c' } });
  }
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      const s = -L + 3 + c * 3.4, t = cw + 1.8 + r * 2.6;
      if (s > L * 0.2 - 2) continue;
      bake(room, 'cafeTable', s, t, M);
      bake(room, 'cafeChair', s - 0.6, t, M, { rot: Math.PI / 2 });
      bake(room, 'cafeChair', s + 0.6, t, M, { rot: -Math.PI / 2 });
      room.spot('table', s, t, M);
    }
  }
  strips(room, -L + 2, L * 0.2 - 2, cw + 1, ft - 1, y1);

  room.label(M, [-L, L * 0.2, ft, W], 'AMS clubs');
  for (let s = -L + 7; s < L * 0.2 - 2; s += 7) partition(room, M, s, ft, s, W, { color: PART, doors: [[s, ft + 1.4, 1.0]] });

  const ns = L * 0.25;
  room.label(M, [ns, L, cw, W], 'Norm Theatre');
  partition(room, M, ns, cw + 0.5, ns, W, { color: '#3b2f4a', doors: [[ns, cw + 2.5, 2.2]] });
  partition(room, M, ns, cw + 0.5, L, cw + 0.5, { color: '#3b2f4a', doors: [[L - 4, cw + 0.5, 2.2]] });
  room.slab(M, [ns, L, cw + 0.5, W], { color: '#3a2a30', y: 0.04 });
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 16; c++) {
      const s = ns + 4 + c * 0.6, t = cw + 4 + r * 1.0;
      if (s > L - 3 || t > W - 5) continue;
      bake(room, 'seat', s, t, M, { rot: Math.PI, color: '#7a2f3c' });
    }
  }
  room.box((ns + L) / 2, W - 0.4, 0.8, L - ns - 4, 3.0, 0.05, '#f1f3f4');
  room.box((ns + L) / 2, W - 2.2, 0, L - ns - 2, 0.5, 3.2, '#2a2224', { solid: true });

  room.label(M, [-L, L, -W, -cw], 'Study space');
  partition(room, M, -L, -cw - 10, L * 0.1, -cw - 10, { color: PART, doors: [[-L * 0.5, -cw - 10, 2], [-L * 0.1, -cw - 10, 2]] });
  for (let c = 0; c < 6; c++) {
    const s = -L + 5 + c * 4.6;
    if (s > L * 0.1 - 2) continue;
    bake(room, 'longTable', s, -cw - 5, M, { rot: Math.PI / 2 });
    for (const d of [-1, 1]) for (const k of [-1.2, 0, 1.2]) bake(room, 'shellChair', s + d * 0.85, -cw - 5 + k, M, { rot: -d * Math.PI / 2 });
    room.spot('table', s, -cw - 5, M);
  }
  for (let i = 0; i < 9; i++) bake(room, 'pod', -L + 2 + i * 1.2, -cw - 9, M);
  strips(room, -L + 2, L * 0.1 - 2, -cw - 9, -cw - 1, y1);
  room.label(M, [-L, L * 0.1, -W, -cw - 10], 'Wellness Centre');
  for (let s = -L + 8; s < L * 0.1; s += 8) partition(room, M, s, -cw - 10, s, -W, { color: PART, doors: [[s, -cw - 11.4, 1.0]] });
  room.label(M, [L * 0.1, L, -W, -cw], 'International Student Advising');
  partition(room, M, L * 0.1, -cw - 0.5, L * 0.1, -W, { color: PART, doors: [[L * 0.1, -cw - 2, 1.8]] });
  bake(room, 'reception', L * 0.3, -cw - 3, M, { rot: Math.PI });
  for (let i = 0; i < 4; i++) bake(room, 'loungeChair', L * 0.55 + i * 0.8, -cw - 1.5, M, { rot: Math.PI });
  for (let s = L * 0.1 + 6; s < L; s += 6) partition(room, M, s, -cw - 7, s, -W, { color: PART, doors: [[s, -cw - 8.4, 1.0]] });

  room.stairs(M, [-2.5, 2.5, -cw + 0.4, -cw + 0.4 + 7.5], '+t');
  room.lift(-4.2, -cw - 0.1);
  room.stairs(B, DOWN, '-s');
  room.wall(M, DOWN[0], DOWN[3], DOWN[1], DOWN[3], { h: 1.1, color: '#8d949b' });
  room.wall(M, DOWN[1], DOWN[3], DOWN[1], DOWN[2] - 0.2, { h: 1.1, color: '#8d949b' });

  room.label(B, [-L, 0, -W, W], 'ARC fitness centre');
  partition(room, B, 0, -W, 0, W, { color: '#3a3c40', doors: [[0, -3.5, 2.4]] });
  room.box(-L / 2, -W + 0.1, yb, L, hb, 0.1, '#3a3c40');
  room.box(-L + 0.1, 0, yb, 0.1, hb, 2 * W, '#3a3c40');
  room.box(-L + 0.2, -6, yb + 0.8, 0.04, 2.6, 0.9, '#e8b612');
  bake(room, 'deskCurve', -4, 3, B, { rot: -Math.PI / 2 });
  room.spot('counter', -2.4, 3, B, { heading: Math.PI / 2 });
  strips(room, -L + 1.5, -1.5, -W + 2, W - 2, room.top(B), 3);
  for (let i = 0; i < Math.floor((2 * W - 6) / 1.1); i++) {
    const t = -W + 3 + i * 1.1;
    bake(room, i % 3 === 2 ? 'elliptical' : 'treadmill', -L + 1.4, t, B, { rot: Math.PI / 2 });
    if (i % 2 === 0 && t < W * 0.2) bake(room, 'spinBike', -L + 4.2, t, B, { rot: Math.PI / 2 });
  }
  for (let i = 0; i < 5; i++) {
    const s = -L + 9 + i * 3.4;
    if (s > -6) break;
    bake(room, 'halfRack', s, W - 2.2, B, { rot: Math.PI });
    bake(room, 'mirror', s, W - 0.15, B, { rot: Math.PI });
    room.spot('stand', s, W - 3.6, B);
  }
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const s = -L + 9 + c * 3.6, t = -W + 6 + r * 4.4;
    if (s > -8) continue;
    bake(room, 'halfRack', s, t, B, { rot: Math.PI / 2 });
    room.spot('stand', s + 1.4, t, B);
  }
  room.box(-L * 0.35, W * 0.05, yb + 0.03, 4, 0.02, 2 * W * 0.5, '#3f7a4a');
  for (let i = 0; i < 6; i++) room.box(-L * 0.35, -W * 0.45 + 0.1 + i * (W * 0.2), yb + 0.045, 4, 0.005, 0.08, '#f2efe8');
  bake(room, 'dumbbellRack', -L + 12, W * 0.3, B);
  bake(room, 'bumperRack', -L + 16, W * 0.3, B);
  for (let i = 0; i < 5; i++) bake(room, 'benchWhite', -L + 10 + i * 1.6, W * 0.3 - 2.6, B);
  bake(room, 'cableTower', -L + 12, -W + 1.2, B);
  bake(room, 'cableTower', -L + 15, -W + 1.2, B);
  bake(room, 'kettlebells', -L + 18, -W + 1.0, B);
  bake(room, 'matStack', -L + 10, 0, B);
  for (const s of [-L * 0.75, -L * 0.3]) for (const t of [-W / 2, W / 2]) room.light(s, t, B, { color: '#ffffff', power: 0.8, range: 14 });

  const lb0 = -6, lb1 = -1;
  room.label(B, [0, L, lb0, lb1], 'Lower Level');
  partition(room, B, 0, lb0, L, lb0, { color: PART });
  room.label(B, [0, L, -W, lb0], 'Food services kitchen');
  partition(room, B, 0, lb1, L, lb1, { color: PART, doors: [[7, lb1, 1.8], [18, lb1, 1.4], [26, lb1, 1.4], [L - 7, lb1, 1.8]] });
  partition(room, B, 14, lb1, 14, W, { color: PART });
  partition(room, B, 22, lb1, 22, W, { color: PART });
  partition(room, B, 30, lb1, 30, W, { color: PART });
  room.label(B, [0, 14, lb1, W], 'Spin room');
  for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
    const s = 3 + c * 3.6, t = lb1 + 4 + r * 2.4;
    bake(room, 'spinBike', s, t, B, { rot: Math.PI });
    room.spot('stand', s, t + 0.9, B);
  }
  bake(room, 'mirror', 7, W - 0.15, B, { rot: Math.PI });
  for (const [s0, s1, name] of [[14, 22, 'Change room'], [22, 30, 'Change room']]) {
    room.label(B, [s0, s1, lb1, W], name);
    room.box(s0 + 0.35, (lb1 + 2 + W - 1) / 2, yb, 0.5, 1.9, W - lb1 - 3, '#6f7a86', { solid: true });
    for (let t = lb1 + 2.45; t < W - 1; t += 0.45) room.box(s0 + 0.61, t, yb + 0.1, 0.02, 1.7, 0.02, '#4b545e');
    for (let t = lb1 + 4; t < W - 2; t += 2.4) bake(room, 'bench', (s0 + s1) / 2, t, B, { rot: Math.PI / 2 });
  }
  room.label(B, [30, L, lb1, W], 'Studio');
  for (let s = 32; s < L - 1; s += 1.4) bake(room, 'mirror', s, W - 0.15, B, { rot: Math.PI });
  bake(room, 'matStack', L - 2, lb1 + 2, B);
  for (const [s, t] of [[32, 4], [38, 4], [32, 14], [38, 14], [32, 24], [38, 24]]) bake(room, 'rower', s, t, B);
  strips(room, 1, L - 1, lb0 + 1, W - 1, room.top(B), 3.2);
  for (const s of [7, 26, L - 7]) room.light(s, (lb0 + lb1) / 2, B, { color: LED, power: 0.5, range: 10 });

  room.label(U, [-L, 0, -W, W], 'Study rooms');
  for (const side of [-1, 1]) {
    const t0 = side * (W - 7);
    partition(room, U, -L, t0, -1, t0, { color: PART, doors: Array.from({ length: Math.floor((L - 1) / 6) }, (_, k) => [-L + 3 + k * 6, t0, 1.0]) });
    for (let s = -L + 6; s < -1; s += 6) partition(room, U, s, t0, s, side * W, { color: PART });
    for (let s = -L + 3; s < -2; s += 6) {
      bake(room, 'longTable', s, side * (W - 3.5), U);
      room.spot('table', s, side * (W - 3.5), U);
    }
  }
  for (let c = 0; c < 6; c++) {
    const s = -L + 5 + c * 6;
    if (s > -6) break;
    for (const t of [-8, 8]) {
      bake(room, 'longTable', s, t, U, { rot: Math.PI / 2 });
      for (const d of [-1, 1]) for (const k of [-1.2, 0, 1.2]) bake(room, 'shellChair', s + d * 0.85, t + k, U, { rot: -d * Math.PI / 2 });
      room.spot('table', s, t, U);
    }
  }
  strips(room, -L + 2, -2, -W + 8, W - 8, room.top(U), 3.2);
  for (const s of [-L * 0.75, -L * 0.3]) room.light(s, 0, U, { color: LED, power: 0.6, range: 14 });

  const ts0 = 6, ts1 = Math.min(L - 1, 34), th = 14;
  room.label(U, [ts0, ts1, -th, th], 'Life 2201');
  partition(room, U, ts0, -th, ts0, th, { color: '#b8bec4', doors: [[ts0, -th + 2, 1.8], [ts0, th - 2, 1.8]] });
  room.wall(U, ts0, -th, ts1, -th, { color: '#b8bec4' });
  room.wall(U, ts0, th, ts1, th, { color: '#b8bec4' });
  room.slab(U, [ts0, ts1, -th, th], { color: CARPET, y: y1 + 0.04 });
  room.box((ts0 + ts1) / 2, 0, y1 + 4.3, ts1 - ts0, 0.05, 2 * th, SLAT);
  strips(room, ts0 + 1, ts1 - 1, -th + 2, th - 2, y1 + 4.25, 3.5);
  for (let r = 0; r < 8; r++) {
    const s = ts0 + 5 + r * 2.6;
    if (s > ts1 - 2) break;
    for (const side of [-1, 1]) {
      const t = side * th * 0.5;
      room.box(s, t, y1, 0.8, 0.74, th * 0.8, '#d9b77e');
      for (let k = 0; k < 8; k++) bake(room, 'chair', s + 0.7, t - th * 0.36 + k * (th * 0.72 / 7), U, { rot: -Math.PI / 2, color: '#2b3f66' });
    }
  }
  for (const t of [-th * 0.72, -th * 0.24, th * 0.24, th * 0.72]) room.box(ts0 + 0.2, t, y1 + 1.4, 0.05, 2.0, 3.4, '#f1f3f4');
  bake(room, 'lectern', ts0 + 2.2, 0, U, { rot: Math.PI / 2 });
  room.light((ts0 + ts1) / 2, 0, U, { color: '#fff4e0', power: 0.6, range: 14 });
  room.label(U, [0, L, -W, W], 'Life Building level 2');
});
