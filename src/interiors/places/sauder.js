import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';

const STONE = '#c9c5ba';
const CEDAR = '#b25f2b';
const WHITE = '#ede9e1';
const STEEL = '#33363a';
const CARPET = '#7d8288';

override({ name: 'Henry Angus Building' }, function* (room, entry) {
  room.levels = [-3.6, 0, 3.6, 7.2, 10.8];
  room.names = ['Level 0', 'Level 1', 'Level 2', 'Level 3', 'Level 4'];
  yield* room.shelling({ wall: WHITE, floor: CARPET, windows: true, band: [0.9, 2.9] });
  yield;
  floor(room, 1, STONE);
  const A = [-40, 40, -17.5, -11.5], am = (A[0] + A[1]) / 2, len = A[1] - A[0], top = entry.H - 0.35;

  room.label(1, A, 'Sauder atrium');
  for (let f = 2; f < 5; f++) {
    room.void(f, A);
    const y = room.ly(f);
    room.box(am, A[3] + 0.1, y, len, 1.05, 0.06, '#cfe0e6', { mat: 'glass', solid: true });
    room.box(am, A[3] + 0.1, y + 1.05, len, 0.06, 0.1, STEEL);
    room.box(am, A[3] + 0.15, y - 0.45, len, 0.45, 0.3, WHITE);
    room.box(am, A[2] - 0.6, y, len, 3.0, 0.2, WHITE, { solid: true });
    room.label(f, [-46, 46, -27, -3], f === 2 ? 'Undergraduate centre' : 'Faculty offices');
  }
  yield;
  for (let s = A[0] + 0.15; s < A[1]; s += 0.3) room.box(s, A[2] + 0.12, 0, 0.1, top, 0.1, Math.round(s * 3.3) % 5 === 0 ? '#9a4f22' : CEDAR);
  yield;
  room.box(am, A[2] + 0.02, 0, len, top, 0.1, '#6e3a1a');
  room.box(am - 4, A[3] - 1.0, 0, len - 14, 0.45, 0.6, '#b86b30', { solid: true });
  for (let s = A[0]; s <= A[1]; s += 6) room.box(s, (A[2] + A[3]) / 2, top, 0.18, 0.35, A[3] - A[2] + 0.6, STEEL);
  room.box(am, (A[2] + A[3]) / 2, top + 0.2, len, 0.05, A[3] - A[2], '#e6f0f4', { mat: 'glass' });
  room.stairs(1, [A[1] - 9, A[1] - 1, A[2] + 0.5, A[3] - 0.5], '+s');
  room.box(A[1] + 0.3, (A[2] + A[3]) / 2, 3.6, 0.1, 2.6, 4.4, '#6b2c3a');
  room.label(2, [A[1] - 2, 46, -27, -3], 'Lecture theatre');
  for (let i = 0; i < 6; i++) room.light(A[0] + 4 + i * ((len - 8) / 5), A[2] + 0.6, 1, { color: '#ffd9a8', power: 0.5, range: 8 });

  yield;
  room.label(1, [-46, 46, -11.5, -3], 'Atrium lounge');
  bake(room, 'reception', A[0] + 4, -6, 1, { rot: Math.PI });
  room.spot('counter', A[0] + 4, -7.4, 1);
  bake(room, 'directory', A[0] + 1.2, -9.5, 1, { rot: Math.PI / 2 });
  bake(room, 'displayCase', A[0] + 9, -5, 1, { rot: Math.PI });
  for (let s = A[0] + 13; s < A[1] - 12; s += 6) {
    bake(room, 'loungeChair', s, -7.5, 1, { rot: Math.PI });
    bake(room, 'loungeChair', s + 1, -7.5, 1, { rot: Math.PI });
    bake(room, 'cafeTable', s + 0.5, -6.3, 1);
    room.spot('seat', s, -7.5, 1, { heading: Math.PI });
  }
  bake(room, 'bins', A[0] + 7, -3.8, 1, { rot: Math.PI });
  bake(room, 'bottleFiller', A[0] + 9, -3.7, 1, { rot: Math.PI });
  bake(room, 'bannerStand', A[0] + 11, -10.5, 1);

  yield;
  for (let f = 1; f < 5; f++) {
    const y = room.ly(f);
    partition(room, f, -44, A[2] - 0.6, 44, A[2] - 0.6, { color: WHITE, doors: Array.from({ length: 22 }, (_, k) => [-42 + k * 4 + 2, A[2] - 0.6, 1.0]) });
    for (let s = -42; s < 44; s += 4) {
      if (!room.inside(s + 2, -22)) continue;
      partition(room, f, s, A[2] - 0.6, s, -26, { color: WHITE });
      bake(room, 'officeDesk', s + 2, -24.6, f);
      bake(room, 'chair', s + 2, -23.7, f, { rot: Math.PI });
      if (f > 1) room.spot('seat', s + 2, -23.7, f, { heading: Math.PI });
      yield;
    }
    yield;
    if (f === 1) continue;
    for (let s = -40; s < 40; s += 6) {
      if (!room.inside(s, -7)) continue;
      bake(room, 'studyTable', s, -7, f);
      for (const d of [-1, 1]) bake(room, 'chair', s, -7 + d * 0.8, f, { rot: d > 0 ? Math.PI : 0 });
      room.spot('table', s, -7, f);
    }
    yield;
    for (const [s0, s1, t0, t1] of [[-44, -31, -3, 17], [-13.5, 18.5, -2, 16], [24.5, 41, -5, 25]]) {
      const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
      room.label(f, [s0, s1, t0, t1], f === 1 ? 'Classroom' : 'Seminar room');
      bake(room, 'whiteboard', sm, t1 - 0.5, f, { rot: Math.PI });
      for (let t = t0 + 3; t < t1 - 3; t += 1.8) {
        for (let s = s0 + 2; s < s1 - 1.5; s += 1.6) {
          if (!room.inside(s, t)) continue;
          bake(room, 'desk', s, t, f, { rot: Math.PI });
          bake(room, 'chair', s, t - 0.6, f, { solid: false });
        }
        yield;
      }
      room.light(sm, tm, f, { color: '#fff4e0', power: 0.5, range: 10 });
    }
  }
  // Level 0, the basement (Sauder virtual tour, UGO building tour): the Middlefield Lecture Theatre (HA 098), the
  // largest hall in the building, and the learning labs, down a stair off the atrium lounge.
  yield;
  const D = [32, 40, -10.5, -6.5];
  room.stairs(0, D, '+s', { color: STONE, rail: STEEL });
  room.wall(1, D[0], D[2], D[1], D[2], { h: 1.1, color: '#cfe0e6', t: 0.05 });
  room.wall(1, D[0], D[3], D[1], D[3], { h: 1.1, color: '#cfe0e6', t: 0.05 });
  room.wall(1, D[0], D[2], D[0], D[3], { h: 1.1, color: '#cfe0e6', t: 0.05 });
  yield;
  room.label(0, [-46, 46, -12, -4], 'Lower concourse');
  partition(room, 0, -44, -12, 44, -12, { color: WHITE, doors: [[-42, -12, 1.2], ...Array.from({ length: 10 }, (_, k) => [-40 + k * 8 + 4, -12, 1.2])] });
  for (let s = -40; s <= 40; s += 8) {
    partition(room, 0, s, -24, s, -12, { color: WHITE });
    if (s >= 40) continue;
    room.label(0, [s, s + 8, -24, -12], 'Learning lab');
    for (let k = 0; k < 3; k++) if (room.inside(s + 1.8 + k * 2.2, -22.5)) bake(room, 'pcDesk', s + 1.8 + k * 2.2, -22.5, 0);
    if (room.inside(s + 4, -16)) { bake(room, 'tableSet', s + 4, -16, 0); room.spot('table', s + 4, -16, 0); }
    yield;
  }
  bake(room, 'directory', -20, -11.6, 0, { rot: Math.PI });
  for (const s of [-30, 0, 24]) room.light(s, -8, 0, { color: '#fff4e0', power: 0.5, range: 12 });

  yield;
  const T = [-13.5, 18.5, -4, 16], tm = (T[0] + T[1]) / 2;
  room.label(0, T, 'Middlefield Lecture Theatre');
  partition(room, 0, T[0], T[2], T[1], T[2], { color: '#6b2c3a', doors: [[T[0] + 3, T[2], 1.8], [T[1] - 3, T[2], 1.8]] });
  room.slab(0, [T[0], T[1], T[2], T[3]], { color: '#5a2f36', y: room.ly(0) + 0.03 });
  room.box(tm, T[3] - 0.35, room.ly(0) + 0.9, T[1] - T[0] - 6, 2.4, 0.05, '#f1f3f4');
  bake(room, 'lectern', tm, T[3] - 2.5, 0, { rot: Math.PI });
  yield;
  for (let t = T[2] + 3; t < T[3] - 4; t += 1.1) {
    for (let s = T[0] + 2; s < T[1] - 1.5; s += 0.6) if (room.inside(s, t)) bake(room, 'seat', s, t, 0, { rot: Math.PI, color: '#2b3f66' });
    yield;
  }
  room.light(tm, 6, 0, { color: '#fff4e0', power: 0.6, range: 14 });

  for (const [s0, s1, t0, t1] of [[-44, -31, -4, 17], [24.5, 41, -4, 25]]) {
    room.label(0, [s0, s1, t0, t1], 'Learning lab');
    partition(room, 0, s0, t0, s1, t0, { color: WHITE, doors: [[(s0 + s1) / 2, t0, 1.8]] });
    for (let t = t0 + 3; t < t1 - 1; t += 2.4) {
      for (let s = s0 + 2; s < s1 - 1.5; s += 2.2) if (room.inside(s, t)) bake(room, 'pcDesk', s, t, 0);
      yield;
    }
    room.light((s0 + s1) / 2, (t0 + t1) / 2, 0, { color: '#fff4e0', power: 0.5, range: 10 });
  }

  yield;
  room.lift(A[0] - 2, A[2] + 1);
  room.stairs(2, [-44, -40, -10, -3], '-t');
  room.stairs(3, [-44, -40, -10, -3], '+t');
}, { grade: true });
