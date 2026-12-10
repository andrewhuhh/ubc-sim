import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';

const GLULAM = '#c58821';
const COBALT = '#1f2fc4';
const CONCRETE = '#8a8c90';
const CHARTREUSE = '#a8b820';
const ESPRESSO = '#4a2e26';
const DUCT = '#c8ccd0';

override({ id: 747 }, function* (room, entry) {
  const S0 = -12.9, S1 = 12.9, T0 = -7.3, T1 = 4.6, top = entry.H - 0.4, M = 3.7;
  room.levels = [0, M];
  room.names = ['Main lounge', 'Mezzanine'];
  yield* room.shelling({ wall: '#efede4', floor: CONCRETE, ceiling: '#d0913a', windows: true, band: (i) => (i ? [0.4, 3.6] : [0.9, 3.4]) });
  yield;

  for (let s = S0 + 0.4; s < S1; s += 4.3) {
    for (const t of [T0 + 0.4, T1 - 0.4]) room.box(s, t, 0, 0.4, top, 0.4, GLULAM, { solid: true });
    room.box(s, (T0 + T1) / 2, top - 0.6, 0.3, 0.6, T1 - T0, GLULAM);
  }
  for (let t = T0 + 1; t < T1; t += 1.2) room.box(0, t, top - 0.75, S1 - S0, 0.15, 0.1, '#d79a3a');
  room.box(0, T1 - 2.2, top - 1.3, S1 - S0 - 1, 0.6, 0.6, DUCT);
  for (let s = S0 + 2.5; s < S1; s += 4.3) for (const t of [T0 + 3, T1 - 3.5]) {
    room.box(s, t, top - 1.6, 0.03, 0.4, 0.03, '#2e2e34');
    room.box(s, t, top - 1.75, 0.6, 0.12, 0.6, '#fffbe8', { mat: 'glow' });
  }

  yield;
  room.label(0, [-4, 5, T0, T1 + 3], 'Main lounge');
  room.void(1, [-4, 5, T0, T1 + 3]);
  for (const [s, t, r] of [[-1.5, 2.6, Math.PI], [2.5, 2.6, Math.PI], [-1.5, -2.2, 0]]) bake(room, 'sofaGrey', s, t, 0, { rot: r, color: COBALT });
  for (const [s, t] of [[1.2, -1.8], [3.4, -0.6]]) bake(room, 'armchair', s, t, 0, { color: COBALT });
  bake(room, 'coffeeTable', 0.5, 0.4, 0);
  bake(room, 'cafeTable', 3.2, -4.6, 0);
  for (const a of [0, 1.6, 3.2, 4.7]) bake(room, 'cafeChair', 3.2 + Math.cos(a) * 0.8, -4.6 + Math.sin(a) * 0.8, 0, { rot: -a + Math.PI / 2 });
  for (let k = 0; k < 4; k++) room.spot('stand', -2 + k * 2, 0.6, 0);
  room.box(4.4, T0 + 0.12, 0, 2.6, top - 0.5, 0.12, '#8a93a0');
  for (let k = 0; k < 3; k++) room.box(4.4, T0 + 0.2, 0.8 + k * 2.2, 2.2, 1.8, 0.03, ['#5f607e', '#767b98', '#8f97b0'][k]);
  room.lift(6.1, T0 + 2.15);
  room.stairs(0, [-4.6, 0.4, T0 + 0.2, T0 + 1.6], '-s', { color: '#b9824a', rail: '#2a3350' });

  yield;
  room.label(0, [S0, -4, T0, T1], 'Kitchen bar');
  room.box(S0 + 0.3, -1.4, 0.9, 0.06, 1.5, 4.2, '#1e3a9a');
  for (let k = 0; k < 3; k++) room.box(S0 + 0.36, -2.6 + k * 1.2, 2.5, 0.06, 0.6, 1.0, '#15171b', { mat: 'glow' });
  bake(room, 'kitchenette', S0 + 0.6, -1.4, 0, { rot: Math.PI / 2 });
  room.box(S0 + 2.6, -1.4, 0, 0.7, 1.05, 4.2, '#5a3a22', { solid: true });
  room.box(S0 + 2.6, -1.4, 1.05, 0.9, 0.05, 4.4, '#3a2a1e');
  for (let k = 0; k < 4; k++) { bake(room, 'stoolWhite', S0 + 3.4, -2.9 + k, 0); room.spot('stand', S0 + 3.6, -2.9 + k, 0); }
  room.spot('counter', S0 + 1.6, -1.4, 0, { heading: Math.PI / 2 });
  for (const t of [T0 + 2, 2.4]) { bake(room, 'cafeTable', -6.5, t, 0); room.spot('stand', -6.5, t + 0.8, 0); }

  yield;
  room.label(1, [S0, -4, T0, T1], 'Mezzanine');
  room.slab(1, [S0, -4, T0, T1], { color: ESPRESSO, under: '#f2f2ee' });
  room.box(-4, (T0 + T1) / 2 + 0.8, M, 0.04, 1.05, T1 - T0 - 1.6, '#cfe6f0', { mat: 'glass' });
  room.box(-4, (T0 + T1) / 2 + 0.8, M + 1.05, 0.06, 0.05, T1 - T0 - 1.6, '#2a3350');
  for (const [s, t, r, c] of [[-10, -4.5, 0, '#6b3a58'], [-7, -4.5, 0, '#5a5560'], [-10, 2.6, Math.PI, '#6b3a58']]) bake(room, 'sofaGrey', s, t, 1, { rot: r, color: c });
  bake(room, 'coffeeTable', -8.5, -1, 1);
  room.spot('stand', -8.5, 0.2, 1);
  room.light(-8.5, -1, 1, { color: '#fff1cc', power: 0.5, range: 9 });

  yield;
  partition(room, 0, 5, T0, 5, T1, { color: CHARTREUSE, doors: [[5, -2, 2.4]] });
  room.label(0, [5, S1, T0, T1], 'Study area');
  room.slab(1, [5, S1, T0, T1], { color: CONCRETE, under: '#f2f2ee' });
  room.label(1, [5, S1, T0, T1], 'Upper study');
  room.slab(0, [5, S1, T0, T1], { color: '#b5ae8c', y: 0.02 });
  room.box(S1 - 0.1, (T0 + T1) / 2, 0, 0.08, M - 0.3, T1 - T0, CHARTREUSE);
  for (const [s, t] of [[7, 2.5], [10, 2.5]]) { bake(room, 'diningTable', s, t, 0); room.spot('stand', s, t - 1, 0); }
  for (let s = 7.8; s < 9.5; s += 1.4) bake(room, 'carrel', s, T0 + 0.8, 0);
  yield;
  partition(room, 0, 9.6, T0, 9.6, -2.4, { color: '#efede4', doors: [[9.6, -4, 1.2]] });
  partition(room, 0, 9.6, -2.4, S1, -2.4, { color: '#efede4' });
  room.label(0, [9.6, S1, T0, -2.4], 'Meeting room');
  room.slab(0, [9.6, S1, T0, -2.4], { color: '#45373f', y: 0.03 });
  bake(room, 'longTable', 11.3, -4.8, 0, { rot: Math.PI / 2, color: '#f0f0f0' });
  for (const t of [-6, -3.6]) for (const s of [10.6, 12]) bake(room, 'slatChair', s, t, 0, { rot: t < -4.8 ? 0 : Math.PI, color: '#7a7a2a' });
  for (const [s, t] of [[7, 0], [10, 0]]) bake(room, 'tableSet', s, t, 1);
  room.light(8, 0, 0, { color: '#ffffff', power: 0.5, range: 9 });
  room.light(0, 0, 0, { color: '#fff1cc', power: 0.7, range: 14 });
});
