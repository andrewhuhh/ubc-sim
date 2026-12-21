import { override } from '../templates.js';
import { partition } from '../kits/place.js';
import { ANGUS } from '../../landmarks/angusdata.js';

const STONE = '#c9c5ba';
const CEDAR = '#b25f2b';
const WHITE = '#ede9e1';
const STEEL = '#33363a';
const CARPET = '#7d8288';
// The Main Mall wall's inside a desk stands clear of: the storeys over the colonnade and the bay by the north block reach
// out to the upper face, the rest of the ground floor stops at the wall behind the columns.
const backOf = (f, s) => (f > 1 || s <= ANGUS.bay[4] - 4 ? ANGUS.face : ANGUS.wall);
/** How far along Main Mall each floor runs toward University Boulevard. */
const END = [45.6, 45.6, 47.4, 50.2, 50.2];

override({ name: 'Henry Angus Building' }, function* (room, entry) {
  room.levels = ANGUS.levels.slice();
  room.names = ['Level 0', 'Level 1', 'Level 2', 'Level 3', 'Level 4'];
  yield* room.shelling({ wall: WHITE, floor: CARPET, windows: true, band: [0.9, 2.9] });
  yield;
  room.slab(1, null, { color: STONE, y: room.ly(1) + 0.02, poly: room.printAt(room.ly(1)) });
  const A = [-40, 40, -17.5, -11.5], am = (A[0] + A[1]) / 2, len = A[1] - A[0], top = entry.H - 0.35;

  room.label(1, A, 'Sauder atrium');
  // The Main Mall entrances (UBC's door table puts them on the office side): a hall through the office row on Level 1
  // straight to the atrium, as wide as the 4 m office cells the doorway touches, through the cedar wall under a 3 m head.
  const halls = room.doors.filter((d) => (d.level ?? 1) === 1 && d.t < A[2] - 1).map((d) => {
    const c0 = -42 + Math.floor((d.s - d.w / 2 - 0.4 + 42) / 4) * 4, c1 = -42 + Math.ceil((d.s + d.w / 2 + 0.4 + 42) / 4) * 4;
    return [c0, c1];
  });
  const inHall = (s) => halls.some(([c0, c1]) => s > c0 - 0.01 && s < c1 - 0.01);
  for (const [c0, c1] of halls) {
    room.label(1, [c0, c1, ANGUS.wall, A[2] - 0.6], 'Main Mall entrance');
    room.box((c0 + c1) / 2, -20.8, 0.02, c1 - c0 - 1, 0.012, 4.6, '#4a4d52');
  }
  for (let f = 2; f < 5; f++) {
    room.void(f, A);
    const y = room.ly(f);
    room.box(am, A[3] + 0.1, y, len, 1.05, 0.06, '#cfe0e6', { mat: 'glass', solid: true });
    room.box(am, A[3] + 0.1, y + 1.05, len, 0.06, 0.1, STEEL);
    room.box(am, A[3] + 0.15, y - 0.45, len, 0.45, 0.3, WHITE);
    room.box(am, A[2] - 0.6, y, len, 3.0, 0.2, WHITE, { solid: true });
    room.label(f, [-43.6, END[f], ANGUS.face, -4], f === 2 ? 'Undergraduate centre' : 'Faculty offices');
  }
  yield;
  const HEAD = 3.0, gap = (s) => halls.some(([c0, c1]) => s > c0 + 0.3 && s < c1 - 0.3), slats = [];
  for (let s = A[0] + 0.15; s < A[1]; s += 0.3) {
    const y0 = gap(s) ? HEAD : 0;
    slats.push([0.1, top - y0, 0.1, Math.round(s * 3.3) % 5 === 0 ? '#9a4f22' : CEDAR, s, A[2] + 0.12, (top + y0) / 2, 0]);
  }
  room.boxesGeo(slats);
  yield;
  room.box(am, A[2] + 0.02, HEAD, len, top - HEAD, 0.1, '#6e3a1a');
  let s0 = A[0];
  for (const [c0, c1] of [...halls.map(([c0, c1]) => [c0 + 0.3, c1 - 0.3]), [A[1], A[1]]].sort((a, b) => a[0] - b[0])) {
    if (c0 > s0) room.box((s0 + c0) / 2, A[2] + 0.02, 0, c0 - s0, HEAD, 0.1, '#6e3a1a');
    s0 = Math.max(s0, c1);
  }
  room.box(am - 4, A[3] - 1.0, 0, len - 14, 0.45, 0.6, '#b86b30', { solid: true });
  for (let s = A[0]; s <= A[1]; s += 6) room.box(s, (A[2] + A[3]) / 2, top, 0.18, 0.35, A[3] - A[2] + 0.6, STEEL);
  room.box(am, (A[2] + A[3]) / 2, top + 0.2, len, 0.05, A[3] - A[2], '#e6f0f4', { mat: 'glass' });
  room.stairs(1, [A[1] - 9, A[1] - 1, A[2] + 0.5, A[3] - 0.5], '+s');
  room.box(A[1] + 0.3, (A[2] + A[3]) / 2, room.ly(2), 0.1, 2.6, 4.4, '#6b2c3a');
  room.label(2, [A[1] - 2, END[2], ANGUS.face, -4], 'Lecture theatre');
  for (let i = 0; i < 6; i++) room.light(A[0] + 4 + i * ((len - 8) / 5), A[2] + 0.6, 1, { color: '#ffd9a8', power: 0.5, range: 8 });

  yield;
  room.label(1, [-43.6, 45.6, -11.5, -4], 'Atrium lounge');
  room.prop('reception', A[0] + 4, -6, 1, { rot: Math.PI });
  room.spot('counter', A[0] + 4, -7.4, 1);
  room.prop('directory', A[0] + 1.2, -9.5, 1, { rot: Math.PI / 2 });
  room.prop('displayCase', A[0] + 9, -5, 1, { rot: Math.PI });
  for (let s = A[0] + 13; s < A[1] - 12; s += 6) {
    room.prop('loungeChair', s, -7.5, 1, { rot: Math.PI });
    room.prop('loungeChair', s + 1, -7.5, 1, { rot: Math.PI });
    room.prop('cafeTable', s + 0.5, -6.3, 1);
    room.spot('seat', s, -7.5, 1, { heading: Math.PI });
  }
  room.prop('bins', -18.1, -4.7, 1, { rot: Math.PI });
  room.prop('bottleFiller', -16.4, -4.5, 1, { rot: Math.PI });
  room.prop('bannerStand', A[0] + 11, -10.5, 1);

  for (let f = 1; f < 5; f++) {
    const cells = Array.from({ length: 23 }, (_, k) => -42 + k * 4).filter((s) => s + 4 <= END[f] + 0.5);
    const gaps = cells.filter((s) => f > 1 || !inHall(s)).map((s) => [s + 2, A[2] - 0.6, 1.0]);
    if (f === 1) for (const [c0, c1] of halls) gaps.push([(c0 + c1) / 2, A[2] - 0.6, c1 - c0 - 0.6]);
    partition(room, f, -43.6, A[2] - 0.6, END[f], A[2] - 0.6, { color: WHITE, doors: gaps });
    for (const s of cells) {
      const back = backOf(f, s), side = Math.min(back, backOf(f, s - 4)) + 0.3;
      if (f === 1 && inHall(s)) {
        if (!inHall(s - 4)) partition(room, f, s, A[2] - 0.6, s, side, { color: WHITE });
        continue;
      }
      partition(room, f, s, A[2] - 0.6, s, side, { color: WHITE });
      room.prop('officeDesk', s + 2, back + 1.1, f);
      room.prop('chair', s + 2, back + 2, f, { rot: Math.PI });
      if (f > 1) room.spot('seat', s + 2, back + 2, f, { heading: Math.PI });
      yield;
    }
    yield;
    if (f === 1) continue;
    for (let s = -36; s < 40; s += 6) {
      room.prop('studyTable', s, -7, f);
      for (const d of [-1, 1]) room.prop('chair', s, -7 + d * 0.8, f, { rot: d > 0 ? Math.PI : 0 });
      room.spot('table', s, -7, f);
    }
    yield;
    for (const [s0, s1, t0, t1] of [[-43.5, -32, -2.6, 14.7], [-14.8, 17.8, -3.6, 17], [24.6, 39.6, -3.3, 28]]) {
      const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
      room.label(f, [s0, s1, t0, t1], 'Seminar room');
      room.prop('whiteboard', sm, t1 - 0.5, f, { rot: Math.PI });
      for (let t = t0 + 3; t < t1 - 3; t += 1.8) {
        for (let s = s0 + 2; s < s1 - 1.5; s += 1.6) {
          if (!room.inside(s, t)) continue;
          room.prop('desk', s, t, f, { rot: Math.PI });
          room.prop('chair', s, t - 0.6, f, { solid: false });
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
  room.label(0, [-43.6, 45.6, -12, -4], 'Lower concourse');
  partition(room, 0, -43.6, -12, 45.6, -12, { color: WHITE, doors: [[-42, -12, 1.2], ...Array.from({ length: 10 }, (_, k) => [-40 + k * 8 + 4, -12, 1.2])] });
  for (let s = -40; s <= 40; s += 8) {
    partition(room, 0, s, ANGUS.wall + 0.3, s, -12, { color: WHITE });
    if (s >= 40) continue;
    room.label(0, [s, s + 8, ANGUS.wall, -12], 'Learning lab');
    for (let k = 0; k < 3; k++) room.prop('pcDesk', s + 1.8 + k * 2.2, ANGUS.wall + 1.2, 0);
    room.prop('tableSet', s + 4, -16, 0);
    room.spot('table', s + 4, -16, 0);
    yield;
  }
  room.prop('directory', -20, -11.6, 0, { rot: Math.PI });
  for (const s of [-30, 0, 24]) room.light(s, -8, 0, { color: '#fff4e0', power: 0.5, range: 12 });

  yield;
  const T = [-14.8, 17.8, -3.6, 17], tm = (T[0] + T[1]) / 2;
  room.label(0, T, 'Middlefield Lecture Theatre');
  partition(room, 0, T[0], T[2], T[1], T[2], { color: '#6b2c3a', doors: [[T[0] + 3, T[2], 1.8], [T[1] - 3, T[2], 1.8]] });
  room.slab(0, [T[0], T[1], T[2], T[3]], { color: '#5a2f36', y: room.ly(0) + 0.03 });
  room.box(tm, T[3] - 0.35, room.ly(0) + 0.9, T[1] - T[0] - 6, 2.4, 0.05, '#f1f3f4');
  room.prop('lectern', tm, T[3] - 2.5, 0, { rot: Math.PI });
  yield;
  for (let t = T[2] + 3; t < T[3] - 4; t += 1.1) {
    for (let s = T[0] + 2; s < T[1] - 1.5; s += 0.6) if (room.inside(s, t)) room.prop('seat', s, t, 0, { rot: Math.PI, color: '#2b3f66' });
    yield;
  }
  room.light(tm, 6, 0, { color: '#fff4e0', power: 0.6, range: 14 });

  for (const [s0, s1, t0, t1] of [[-43.5, -32, -3.6, 14.7], [24.6, 39.6, -3.6, 28]]) {
    room.label(0, [s0, s1, t0, t1], 'Learning lab');
    partition(room, 0, s0, t0, s1, t0, { color: WHITE, doors: [[(s0 + s1) / 2, t0, 1.8]] });
    for (let t = t0 + 3; t < t1 - 1; t += 2.4) {
      for (let s = s0 + 2; s < s1 - 1.5; s += 2.2) if (room.inside(s, t)) room.prop('pcDesk', s, t, 0);
      yield;
    }
    room.light((s0 + s1) / 2, (t0 + t1) / 2, 0, { color: '#fff4e0', power: 0.5, range: 10 });
  }

  yield;
  room.lift(A[0] - 2, A[2] + 1.4);
  room.stairs(2, [-43.4, -39.4, -10, -3], '-t');
  room.stairs(3, [-43.4, -39.4, -10, -3], '+t');
}, { grade: true });
