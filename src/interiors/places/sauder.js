import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';

const STONE = '#c9c5ba';
const CEDAR = '#b25f2b';
const WHITE = '#ede9e1';
const STEEL = '#33363a';
const CARPET = '#7d8288';

override({ name: 'Henry Angus Building' }, (room, entry) => {
  room.levels = [0, 3.6, 7.2, 10.8];
  room.names = ['Level 1', 'Level 2', 'Level 3', 'Level 4'];
  room.shell({ wall: WHITE, floor: CARPET, windows: true, band: [0.9, 2.9] });
  floor(room, 0, STONE);
  const A = [-40, 40, -17.5, -11.5], am = (A[0] + A[1]) / 2, len = A[1] - A[0], top = entry.H - 0.35;

  room.label(0, A, 'Sauder atrium');
  for (let f = 1; f < 4; f++) {
    room.void(f, A);
    const y = room.ly(f);
    room.box(am, A[3] + 0.1, y, len, 1.05, 0.06, '#cfe0e6', { mat: 'glass', solid: true });
    room.box(am, A[3] + 0.1, y + 1.05, len, 0.06, 0.1, STEEL);
    room.box(am, A[3] + 0.15, y - 0.45, len, 0.45, 0.3, WHITE);
    room.box(am, A[2] - 0.6, y, len, 3.0, 0.2, WHITE, { solid: true });
    room.label(f, [-46, 46, -27, -3], f === 1 ? 'Undergraduate centre' : 'Faculty offices');
  }
  for (let s = A[0] + 0.15; s < A[1]; s += 0.3) room.box(s, A[2] + 0.12, 0, 0.1, top, 0.1, Math.round(s * 3.3) % 5 === 0 ? '#9a4f22' : CEDAR);
  room.box(am, A[2] + 0.02, 0, len, top, 0.1, '#6e3a1a');
  room.box(am - 4, A[3] - 1.0, 0, len - 14, 0.45, 0.6, '#b86b30', { solid: true });
  for (let s = A[0]; s <= A[1]; s += 6) room.box(s, (A[2] + A[3]) / 2, top, 0.18, 0.35, A[3] - A[2] + 0.6, STEEL);
  room.box(am, (A[2] + A[3]) / 2, top + 0.2, len, 0.05, A[3] - A[2], '#e6f0f4', { mat: 'glass' });
  room.stairs(0, [A[1] - 9, A[1] - 1, A[2] + 0.5, A[3] - 0.5], '+s');
  room.box(A[1] + 0.3, (A[2] + A[3]) / 2, 3.6, 0.1, 2.6, 4.4, '#6b2c3a');
  room.label(1, [A[1] - 2, 46, -27, -3], 'Lecture theatre');
  for (let i = 0; i < 6; i++) room.light(A[0] + 4 + i * ((len - 8) / 5), A[2] + 0.6, 0, { color: '#ffd9a8', power: 0.5, range: 8 });

  room.label(0, [-46, 46, -11.5, -3], 'Atrium lounge');
  bake(room, 'reception', A[0] + 4, -6, 0, { rot: Math.PI });
  room.spot('counter', A[0] + 4, -7.4, 0);
  bake(room, 'directory', A[0] + 1.2, -9.5, 0, { rot: Math.PI / 2 });
  bake(room, 'displayCase', A[0] + 9, -5, 0, { rot: Math.PI });
  for (let s = A[0] + 13; s < A[1] - 12; s += 6) {
    bake(room, 'loungeChair', s, -7.5, 0, { rot: Math.PI });
    bake(room, 'loungeChair', s + 1, -7.5, 0, { rot: Math.PI });
    bake(room, 'cafeTable', s + 0.5, -6.3, 0);
    room.spot('seat', s, -7.5, 0, { heading: Math.PI });
  }
  bake(room, 'bins', A[0] + 7, -3.8, 0, { rot: Math.PI });
  bake(room, 'bottleFiller', A[0] + 9, -3.7, 0, { rot: Math.PI });
  bake(room, 'bannerStand', A[0] + 11, -10.5, 0);

  for (let f = 0; f < 4; f++) {
    const y = room.ly(f);
    partition(room, f, -44, A[2] - 0.6, 44, A[2] - 0.6, { color: WHITE, doors: Array.from({ length: 22 }, (_, k) => [-42 + k * 4 + 2, A[2] - 0.6, 1.0]) });
    for (let s = -42; s < 44; s += 4) {
      if (!room.inside(s + 2, -22)) continue;
      partition(room, f, s, A[2] - 0.6, s, -26, { color: WHITE });
      bake(room, 'officeDesk', s + 2, -24.6, f);
      bake(room, 'chair', s + 2, -23.7, f, { rot: Math.PI });
      if (f > 0) room.spot('seat', s + 2, -23.7, f, { heading: Math.PI });
    }
    if (f === 0) continue;
    for (let s = -40; s < 40; s += 6) {
      if (!room.inside(s, -7)) continue;
      bake(room, 'studyTable', s, -7, f);
      for (const d of [-1, 1]) bake(room, 'chair', s, -7 + d * 0.8, f, { rot: d > 0 ? Math.PI : 0 });
      room.spot('table', s, -7, f);
    }
    for (const [s0, s1, t0, t1] of [[-44, -31, -3, 17], [-13.5, 18.5, -2, 16], [24.5, 41, -5, 25]]) {
      const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
      room.label(f, [s0, s1, t0, t1], f === 0 ? 'Classroom' : 'Seminar room');
      bake(room, 'whiteboard', sm, t1 - 0.5, f, { rot: Math.PI });
      for (let t = t0 + 3; t < t1 - 3; t += 1.8) for (let s = s0 + 2; s < s1 - 1.5; s += 1.6) {
        if (!room.inside(s, t)) continue;
        bake(room, 'desk', s, t, f, { rot: Math.PI });
        bake(room, 'chair', s, t - 0.6, f, { solid: false });
      }
      room.light(sm, tm, f, { color: '#fff4e0', power: 0.5, range: 10 });
    }
  }
  room.lift(A[0] - 2, A[2] + 1);
  room.stairs(1, [-44, -40, -10, -3], '-t');
  room.stairs(2, [-44, -40, -10, -3], '+t');
});
