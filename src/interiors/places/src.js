import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';

const HONEY = '#c98a33';
const OFFWHITE = '#e8e1d3';
const PAD = '#1f3fa8';
const RUBBER = '#4e5156';
const BANNERS = ['#6b2c91', '#f0b323', '#1a3a8a', '#f0b323', '#6b2c91', '#1a3a8a'];

function court(room, f, s0, s1, t0, t1) {
  const y = room.ly(f) + 0.05, sm = (s0 + s1) / 2, tm = (t0 + t1) / 2, ls = s1 - s0 - 2, lt = t1 - t0 - 2;
  for (const t of [tm - lt / 2, tm + lt / 2]) room.box(sm, t, y, ls, 0.005, 0.06, '#1d1f22');
  for (const s of [sm - ls / 2, sm, sm + ls / 2]) room.box(s, tm, y, 0.06, 0.005, lt, '#1d1f22');
  for (let k = 0; k < 2; k++) room.box(sm, tm - lt / 4 + k * lt / 2, y + 0.001, ls - 1, 0.004, 0.05, '#f0b323');
}

function* upperGym(room, y1, top) {
  const G = [-31, 31.5, -18.6, 18.6];
  room.label(1, G, 'SRC gym');
  room.slab(1, G, { color: HONEY, y: y1 + 0.04 });
  for (const [s0, s1] of [[G[0], G[0] + 20.8], [G[0] + 20.8, G[0] + 41.6], [G[0] + 41.6, G[1]]]) {
    court(room, 1, s0 + 0.4, s1 - 0.4, G[2] + 1, G[3] - 1);
    for (const d of [-1, 1]) bake(room, 'hoop', (s0 + s1) / 2, d * (G[3] - 0.4), 1, { rot: d > 0 ? Math.PI : 0, solid: false });
    yield;
  }
  for (const t of [G[2] + 0.15, G[3] - 0.15]) room.box((G[0] + G[1]) / 2, t, y1, G[1] - G[0], 2.2, 0.12, PAD);
  for (const s of [G[0] + 0.15, G[1] - 0.15]) room.box(s, 0, y1, 0.12, 2.2, G[3] - G[2], PAD);
  for (let s = G[0] + 3; s < G[1] - 2; s += 3.4) {
    const k = Math.round((s - G[0]) / 3.4) % BANNERS.length;
    room.box(s, G[2] + 0.3, y1 + 6.4, 1.6, 3.2, 0.03, BANNERS[k]);
    room.box(s, G[2] + 0.32, y1 + 8.8, 1.0, 0.25, 0.01, '#f2efe8');
  }
  yield;
  for (let s = G[0] + 2; s < G[1]; s += 8) {
    room.box(s, 0, top - 1.4, 0.3, 1.4, G[3] - G[2], '#8d949b');
    room.box(s, 0, top - 1.45, 0.4, 0.12, G[3] - G[2], '#6f767d');
  }
  room.box((G[0] + G[1]) / 2, 0, top - 0.1, G[1] - G[0], 0.1, G[3] - G[2], '#c4cbd0');
  for (let t = G[2] + 3; t < G[3]; t += 5) room.box((G[0] + G[1]) / 2, t, top - 1.6, G[1] - G[0] - 2, 0.06, 0.18, '#f4f6ff', { mat: 'glow' });
  for (let i = 0; i < 3; i++) room.light(G[0] + 10 + i * 21, 0, 1, { color: '#ffffff', power: 0.9, range: 20 });
  bake(room, 'ballCart', G[0] + 2, G[3] - 2, 1);
  for (let i = 0; i < 4; i++) bake(room, 'benchSlat', G[0] + 6 + i * 15, G[2] + 1.2, 1);
}

override({ name: 'Student Recreation Centre' }, function* (room, entry) {
  const hall = entry.H > 12;
  room.levels = hall ? [0, 5.0] : [0];
  room.names = hall ? ['Main level', 'Upper gym'] : ['Main level'];
  yield* room.shelling({ wall: OFFWHITE, floor: RUBBER, windows: true, band: (i, hh) => (i ? [4.5, hh - 1.2] : [1.0, 3.6]) });
  yield;
  if (hall) yield* upperGym(room, room.ly(1), entry.H - 0.4);

  yield;
  room.label(0, [-31, -14, -19, 19], 'Lobby');
  floor(room, 0, '#bdb7aa');
  bake(room, 'deskCurve', -24, 0, 0, { rot: Math.PI / 2 });
  room.spot('counter', -22.4, 0, 0, { heading: -Math.PI / 2 });
  bake(room, 'directory', -30, 6, 0, { rot: Math.PI / 2 });
  bake(room, 'bottleFiller', -20, -18.5, 0);
  bake(room, 'bins', -24, -18.6, 0);
  for (let i = 0; i < 3; i++) bake(room, 'benchSlat', -28 + i * 3, 17.8, 0, { rot: Math.PI });
  for (let i = 0; i < 4; i++) bake(room, 'cubeSeat', -27 + i * 2.2, -12, 0, { color: i % 2 ? '#6b2c91' : '#f0b323' });
  bake(room, 'kiosk', -26, 10, 0, { rot: Math.PI / 2 });
  partition(room, 0, -14, -19, -14, 19, { color: OFFWHITE, doors: [[-14, -8, 2.4], [-14, 8, 2.4]] });
  if (hall) room.stairs(0, [-20, -16, 8, 18], '+t');

  yield;
  room.label(0, [-14, 14, -19, 4], 'BirdCoop Bouldering Centre');
  room.slab(0, [-14, 14, -19, 4], { color: '#26282c', y: 0.04 });
  const PLY = '#c48f55', BLUE = '#3f78a8';
  for (let i = 0; i < 9; i++) {
    const s = -12.4 + i * 3.1, yaw = (i % 3 - 1) * 0.35;
    room.box(s, -18.2 + (i % 2) * 0.3, 0, 3.2, 4.4, 0.25, i % 3 === 1 ? BLUE : PLY, { rot: yaw, solid: true });
    bake(room, 'holds', s, -17.9 + (i % 2) * 0.3, 0, { rot: yaw });
  }
  yield;
  for (const [s, t, r] of [[-13.6, -12, Math.PI / 2], [-13.6, -8, Math.PI / 2]]) {
    room.box(s, t, 0, 3.6, 4.0, 0.25, PLY, { rot: r, solid: true });
    bake(room, 'holds', s + 0.3, t, 0, { rot: r });
  }
  for (const [s, c] of [[-6, PLY], [5, BLUE]]) {
    for (const [ds, dt, w, h, r] of [[0, 0, 4.2, 3.4, 0.5], [1.3, 1.1, 3.0, 2.6, -0.7], [-1.4, 1.2, 2.6, 3.0, 1.2]]) {
      room.box(s + ds, -8 + dt, 0, w, h, 0.3, ds ? c : PLY, { rot: r, solid: true });
      bake(room, 'holds', s + ds, -7.8 + dt, 0, { rot: r });
    }
  }
  yield;
  room.box(0, -16.8, 0, 26, 0.3, 2.4, '#2a2c31');
  room.box(0, -7.6, 0, 22, 0.3, 6, '#2a2c31');
  for (let i = 0; i < 3; i++) room.light(-8 + i * 8, -10, 0, { color: '#ffffff', power: 0.7, range: 12 });
  partition(room, 0, -14, 4, 14, 4, { color: OFFWHITE, doors: [[-10, 4, 2.2], [10, 4, 2.2]] });
  room.label(0, [-14, 14, 4, 19], 'Table tennis');
  room.slab(0, [-14, 14, 4, 19], { color: '#6b2c3a', y: 0.04 });
  for (let s = -9; s < 10; s += 6) for (const t of [8, 15]) { bake(room, 'pingPong', s, t, 0); room.spot('stand', s - 2, t, 0); }
  room.light(0, 11.5, 0, { color: '#ffffff', power: 0.7, range: 12 });

  yield;
  partition(room, 0, 14, -19, 14, 19, { color: OFFWHITE, doors: [[14, 0, 2.2]] });
  partition(room, 0, 14, 0, 33, 0, { color: OFFWHITE, doors: [[18, 0, 1.8]] });
  room.label(0, [14, 33, -19, 0], 'Dance studio');
  room.slab(0, [14, 33, -19, 0], { color: '#c9a77c', y: 0.04 });
  for (let s = 15; s < 32; s += 2.1) bake(room, 'mirror', s, -19, 0);
  room.box(23.5, -17.8, 1.0, 18, 0.05, 0.08, '#b8bcc0');
  yield;
  room.label(0, [14, 39, 0, 19], 'Dojo');
  room.slab(0, [14, 33, 0, 19], { color: '#2f5f8f', y: 0.06 });
  room.box(23.5, 9.5, 0.08, 14, 0.04, 14, '#c94a3a');
  bake(room, 'matStack', 31, 17, 0, { rot: Math.PI / 2 });
  if (hall) room.lift(-30, -16);
});
