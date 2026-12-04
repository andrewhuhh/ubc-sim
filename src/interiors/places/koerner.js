import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';
import { baseOf } from '../../world/terrain.js';

const CONCRETE = '#9a968c';
const MAPLE = '#d8b77a';
const BROWN = '#6a4a3a';
const TAN = '#c9b07a';
const RED = '#b8322e';

const DRUMS = [[-31, -3], [-31, 3], [31, -3], [31, 3]];
const put = (room, kind, s, t, level, opts) => DRUMS.every(([ds, dt]) => Math.hypot(s - ds, t - dt) > 4.8) && bake(room, kind, s, t, level, opts);

override({ id: 2114 }, (room, entry) => {
  room.H = Math.min(entry.H, baseOf(entry.b) + entry.b.H - entry.y);
  const L = entry.frame.L / 2 - 1, W = entry.frame.W / 2 - 1, top = room.H - 0.4;
  room.shell({ wall: '#d8d2c4', floor: '#7c8494', ceiling: CONCRETE, windows: true, band: [0.8, 3.4] });
  for (let t = -W + 1.5; t < W - 1; t += 3) room.box(0, t, top - 0.08, 2 * L - 1, 0.05, 0.16, '#f4f6ff', { mat: 'glow' });
  for (let s = -L + 3; s < L - 1; s += 6) room.box(s, 0, top - 0.55, 0.4, 0.5, 2 * W, CONCRETE);

  room.label(0, [-L, -8, -W, W], 'Study floor');
  room.slab(0, [-L, -8, -W, W], { color: BROWN, y: 0.02 });
  for (let s = -L + 1.5; s < -9; s += 2.6) for (const t of [-W + 0.9, W - 0.9]) put(room, 'carrelPair', s, t, 0, { rot: t < 0 ? 0 : Math.PI });
  for (let s = -L + 3; s < -10; s += 5) { put(room, 'readingTable', s, 0, 0); room.spot('stand', s, 1.4, 0); }
  room.light(-L + 12, 0, 0, { color: '#fff4e0', power: 0.6, range: 14 });

  room.label(0, [-8, 8, -W, W], 'Service desk');
  put(room, 'deskCurve', 0, -W + 2.4, 0);
  room.spot('counter', 0, -W + 3.6, 0, { heading: Math.PI });
  put(room, 'directory', -6, W - 0.5, 0, { rot: Math.PI });
  for (const s of [-4, 4]) put(room, 'bookCart', s, W - 1.2, 0);
  room.box(0, 0, 0, 2.2, top, 2.2, '#a9a9a4', { solid: true });
  room.light(0, 0, 0, { color: '#ffffff', power: 0.5, range: 12 });

  room.label(0, [8, 22, -W, W], 'Stacks');
  for (let s = 9.5; s < 21; s += 2.3) {
    for (const t of [-W + 3.2, W - 3.2]) put(room, 'stackRange', s, t, 0, { rot: Math.PI / 2 });
    put(room, 'stackEnd', s, 0, 0, { color: MAPLE });
  }

  partition(room, 0, 22, -W, 22, W, { color: TAN, doors: [[22, 0, 2.4]] });
  room.label(0, [22, L, -W, 0], 'Computer lab');
  room.slab(0, [22, L, -W, 0], { color: '#d9a98b', y: 0.03 });
  for (let s = 23.5; s < L - 1; s += 2.2) for (const t of [-W + 1.2, -3]) put(room, 'pcDesk', s, t, 0);
  room.label(0, [22, L, 0, W], 'Group study');
  room.box(L - 0.05, W / 2, 0, 0.08, top, W, RED);
  for (let s = 24; s < L - 2; s += 4.5) put(room, 'tableSet', s, W / 2, 0, { color: '#33363a' });
  room.light(28, 0, 0, { color: '#ffffff', power: 0.6, range: 12 });
});
