import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';

const RUBBER = '#55585e';
const MAPLE = '#e3cfa0';
const CREAM = '#ede9e0';
const BLACK = '#1e1f22';
const CHAR = '#3a3c40';
const YELLOW = '#e8b612';
const LINE = '#2750a8';
const PAD = '#1f3fa8';
const LED = '#f4f6ff';

function grid(s0, s1, t0, t1, ds, dt, fn) {
  for (let s = s0 + ds / 2; s <= s1 - ds / 2; s += ds) for (let t = t0 + dt / 2; t <= t1 - dt / 2; t += dt) fn(s, t);
}

function strips(room, s0, s1, t0, t1, y, every) {
  for (let t = t0 + every / 2; t < t1; t += every) room.box((s0 + s1) / 2, t, y - 0.1, s1 - s0, 0.05, 0.14, LED, { mat: 'glow' });
}

function court(room, s0, s1, t0, t1) {
  const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2, ls = s1 - s0 - 3, lt = t1 - t0 - 3, y = 0.05;
  room.slab(0, [s0, s1, t0, t1], { color: MAPLE, y: 0.04 });
  for (const t of [tm - lt / 2, tm + lt / 2]) room.box(sm, t, y, ls, 0.005, 0.06, BLACK);
  for (const s of [sm - ls / 2, sm, sm + ls / 2]) room.box(s, tm, y, 0.06, 0.005, lt, BLACK);
  room.box(sm, tm, y, 3.6, 0.004, 3.6, LINE);
  for (const d of [-1, 1]) {
    room.box(sm + d * (ls / 2 - 2.9), tm, y, 5.8, 0.004, 4.9, LINE);
    bake(room, 'hoop', sm + d * (ls / 2 + 0.6), tm, 0, { rot: d > 0 ? -Math.PI / 2 : Math.PI / 2, solid: false });
  }
}

override({ name: 'Recreation Centre North' }, function* (room, entry) {
  const L = entry.frame.L / 2 - 1, W = entry.frame.W / 2 - 1;
  room.levels = [0, 4.6, 9.2, 13.2];
  room.names = ['Level 1', 'Level 2', 'Level 3', 'Level 4'];
  yield* room.shelling({ wall: CREAM, floor: RUBBER, ceiling: BLACK, windows: true, band: [1.0, 3.9] });
  yield;
  const split = 4;
  const gs0 = split + 1, gs1 = L - 0.5, gt0 = -W + 0.5, gt1 = W - 0.5;
  room.label(0, [split, L, -W, W], 'Gym');
  room.void(1, [split, L + 2, -W - 2, W + 2]);
  room.void(2, [split, L + 2, -W - 2, W + 2]);
  court(room, gs0, (gs0 + gs1) / 2 - 0.5, gt0, gt1);
  yield;
  court(room, (gs0 + gs1) / 2 + 0.5, gs1, gt0, gt1);
  yield;
  for (const t of [gt0 + 0.2, gt1 - 0.2]) {
    room.box((gs0 + gs1) / 2, t, 0, gs1 - gs0, 2.0, 0.12, PAD);
    room.box((gs0 + gs1) / 2, t, 2.0, gs1 - gs0, 7.0, 0.1, CREAM);
  }
  room.box((gs0 + gs1) / 2, 0, 9.0, 0.2, 0.2, gt1 - gt0, CHAR);
  room.box((gs0 + gs1) / 2, 0, 6.5, 0.08, 2.4, gt1 - gt0 - 1, '#d9d6cf');
  for (let s = gs0 + 4; s < gs1; s += 8) room.box(s, 0, 9.6, 0.5, 0.6, gt1 - gt0, BLACK);
  strips(room, gs0, gs1, gt0, gt1, 12.8, 4);
  for (let i = 0; i < 4; i++) room.light(gs0 + 6 + i * ((gs1 - gs0 - 12) / 3), 0, 2, { color: '#ffffff', power: 0.8, range: 18 });
  bake(room, 'ballCart', gs0 + 1.5, gt1 - 1.5, 0);
  for (let i = 0; i < 3; i++) bake(room, 'benchSlat', gs0 + 5 + i * 8, gt0 + 1.0, 0);

  yield;
  room.label(0, [-L, split, -W, W], 'Front desk');
  floor(room, 0, '#c9c5ba');
  partition(room, 0, split, -W, split, W, { color: CREAM, doors: [[split, -W * 0.5, 3], [split, W * 0.5, 3]] });
  bake(room, 'deskCurve', -L * 0.45, 0, 0, { rot: Math.PI / 2 });
  room.spot('counter', -L * 0.45 + 1.6, 0, 0, { heading: -Math.PI / 2 });
  room.box(-L * 0.45 - 2.4, 0, 0, 0.15, 3.6, 7, BLACK);
  room.box(-L * 0.45 - 2.3, 0, 0.8, 0.02, 2.2, 1.0, YELLOW);
  bake(room, 'bottleFiller', -L * 0.2, -W + 0.4, 0);
  bake(room, 'bins', -L * 0.3, -W + 0.4, 0);
  bake(room, 'kiosk', -L * 0.7, W - 1, 0, { rot: Math.PI });
  for (let i = 0; i < 4; i++) bake(room, 'benchSlat', -L * 0.8 + i * 2.2, -W + 1, 0);
  bake(room, 'holds', -L + 0.3, 0, 0, { rot: Math.PI / 2 });
  room.box(-L + 2.5, 0, 0, 3.5, 0.4, 8, '#2f5f8f', { solid: true });
  room.label(0, [-L, -L + 6, -6, 6], 'Bouldering');
  yield;
  room.stairs(0, [-6, -2, -W + 1, -W + 9], '+t');
  room.stairs(1, [-6, -2, W - 9, W - 1], '-t');
  room.stairs(2, [-6, -2, -W + 1, -W + 9], '+t');
  room.lift(-7.1, W - 1.5, { rot: Math.PI });
  strips(room, -L + 1, split - 1, -W + 1, W - 1, 4.6 - 0.3, 3);

  yield;
  const area = [-L + 1, -8, -W + 1, W - 1];
  // Kit against the long walls stops where the outline cuts its corner (the slanted south-west face).
  const clear = (s, t, d) => room.inside(s, t + Math.sign(t) * d);
  room.label(1, [-L, split, -W, W], 'Cardio');
  for (const t of [-W + 2, -W + 4.6, W - 4.6, W - 2]) {
    for (let s = area[0] + 0.7; s < area[1]; s += 1.4) if (clear(s, t, 1.6)) bake(room, Math.round(s * 7) % 3 === 0 ? 'elliptical' : 'treadmill', s, t, 1, { rot: t < 0 ? 0 : Math.PI });
    yield;
  }
  for (let s = area[0] + 2; s < area[1] - 2; s += 1.2) for (const t of [-3, 3]) bake(room, 'spinBike', s, t, 1, { rot: t < 0 ? Math.PI : 0 });
  yield;
  room.box((area[0] + area[1]) / 2, 0, 4.6 + 0.03, area[1] - area[0] - 2, 0.02, 3.2, '#3f7a4a');
  room.box(-L + 0.2, 0, 4.6 + 0.6, 0.06, 3.0, 1.4, YELLOW);
  strips(room, -L + 1, split - 1, -W + 1, W - 1, 9.2 - 0.3, 3);

  yield;
  room.label(2, [-L, split, -W, W], 'Strength');
  for (const t of [-W + 3, W - 3]) for (let s = area[0] + 2; s < area[1]; s += 4) if (clear(s, t, 1.2)) { bake(room, 'halfRack', s, t, 2, { rot: t < 0 ? 0 : Math.PI }); room.spot('stand', s, t + (t < 0 ? 1.6 : -1.6), 2); }
  yield;
  for (let s = area[0] + 3; s < area[1] - 2; s += 2.4) for (const t of [-2.5, 2.5]) bake(room, 'benchWhite', s, t, 2);
  for (let s = area[0] + 6; s < area[1] - 4; s += 12) bake(room, 'dumbbellRack', s, 0, 2);
  yield;
  for (let s = -L + 2; s < -8; s += 2.1) if (clear(s, -W + 0.1, 0.8)) bake(room, 'mirror', s, -W + 0.1, 2);
  bake(room, 'dumbbellRack', -4, -W * 0.3, 2, { rot: Math.PI / 2 });
  bake(room, 'bumperRack', -4, W * 0.3, 2, { rot: Math.PI / 2 });
  strips(room, -L + 1, split - 1, -W + 1, W - 1, 13.2 - 0.3, 3);

  yield;
  room.label(3, [-L, split, -W, W], 'Studio');
  floor(room, 3, '#c9a77c');
  grid(-L + 2, -2, -W + 2, W - 2, 2.2, 2.4, (s, t) => room.box(s, t, 13.2 + 0.03, 0.62, 0.02, 1.8, '#2f5f8f'));
  yield;
  bake(room, 'matStack', -L + 2, W - 1, 3);
  for (let s = -L + 2; s < -2; s += 2.1) if (clear(s, -W + 0.1, 0.8)) bake(room, 'mirror', s, -W + 0.1, 3);
  room.label(3, [split, L, -W, W], 'Track');
  for (const t of [-W + 1.5, W - 1.5]) room.box((split + L) / 2, t, 13.2 + 0.02, L - split, 0.02, 2.6, '#a8453a');
  for (const s of [split + 1.5, L - 1.5]) room.box(s, 0, 13.2 + 0.02, 2.6, 0.02, 2 * W - 1, '#a8453a');
  for (let f = 1; f < 4; f++) for (const s of [-L * 0.75, -L * 0.3]) room.light(s, 0, f, { color: '#ffffff', power: 0.7, range: 14 });
});
