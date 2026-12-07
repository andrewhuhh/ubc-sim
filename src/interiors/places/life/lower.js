import { bake } from '../../kits/place.js';
import { B, C, EDGE, plate, enclose, shopBay } from './plan.js';

// Lower Level (rooms 00xx). The east half is UBC Recreation's ARC from its 2026 access map: the fitness centre's L in
// the north-east, the powered doors and the row of change rooms (0052 women's, 0054 universal, 0056 men's) south of it,
// the Lower Level Studio by ST3, the lifts west of the change rooms. The west half is the AMS's: club rooms off the
// north-south corridor that runs from Rec North to the Nest, Sprouts at its north end (OSM, room 0001C), the Bike
// Kitchen (room 0036) in the south-west, Get Thrifty (0014) across from the gym. The other AMS rooms' places are not
// sourced, so they stay unnamed. Finishes from the 2023 walkthrough and ARC photos: sealed raw concrete, white walls
// with blue door recesses, black rubber and yellow-edged light boxes in the gym, a maple-floored studio.

const ARC = [[2.9, 24.2, -29.2, -7.6], [24.2, 41.8, -20.7, -9.8]];
const CHANGE = [['Women\'s change room 0052', 7.2, 11.0], ['Universal change room 0054', 11.0, 16.6], ['Men\'s change room 0056', 16.6, 20.7]];
const STUDIO = [29.0, 41.8, 3.3, 19.4];
const HALL = [-15.0, -9.9, EDGE.n, EDGE.s], CROSS = [EDGE.w, -15.0, 16.0, 18.5], EAST = [-6.3, 41.8, -7.6, -4.8];
const LOBBY = [-6.3, -0.27, -7.6, 3.0];
const THRIFTY = [-6.3, 2.9, -20.0, -7.6];
const BLUE = '#1f4f9a';

const key = (n) => n.toLowerCase().replace(/[^a-z]/g, '');
const inside = ([s0, s1, t0, t1], s, t, pad = 0) => s > s0 - pad && s < s1 + pad && t > t0 - pad && t < t1 + pad;

export function* lowerLevel(room, shops) {
  const y = room.ly(B), h = room.top(B) - y;
  room.label(B, [EDGE.w, EDGE.e, EDGE.n, EDGE.s], 'Lower Level');

  // The ARC fitness centre: cardio along the north wall, racks and the functional-training turf, selectorized machines.
  const [a, b] = ARC;
  room.wall(B, a[0], a[2], a[1], a[2], { color: C.white });
  room.wall(B, a[0], a[2], a[0], a[3], { color: C.white });
  room.wall(B, a[0], a[3], a[1], a[3], { color: C.bronze, windows: [0.1, 2.6], gaps: [[4.4, 2.2]] });
  room.wall(B, a[1], a[2], a[1], b[2], { color: C.white });
  room.wall(B, a[1], b[2], b[1], b[2], { color: C.white });
  room.wall(B, b[1], b[2], b[1], b[3], { color: C.white });
  room.wall(B, a[1], b[3], b[1], b[3], { color: C.white });
  yield;
  for (const r of ARC) room.box((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, y + 0.012, r[1] - r[0], 0.01, r[3] - r[2], C.rubber);
  room.label(B, a, 'ARC Fitness Centre');
  room.label(B, b, 'ARC Fitness Centre');
  bake(room, 'deskCurve', 6.0, -9.6, B, { rot: Math.PI });
  room.spot('counter', 6.0, -10.4, B, { heading: 0, tag: { shirt: '#002145', pants: '#24282c' } });
  for (let s = a[0] + 1.2; s < a[1] - 1; s += 1.1) bake(room, s % 3.3 < 1.1 ? 'elliptical' : 'treadmill', s, a[2] + 1.2, B);
  yield;
  for (let k = 0; k < 6; k++) {
    bake(room, 'halfRack', a[0] + 2.0 + k * 3.2, -18.0, B, { rot: Math.PI });
    room.spot('stand', a[0] + 2.0 + k * 3.2, -16.6, B);
  }
  for (const s of [a[0] + 2.0, a[0] + 5.2, a[0] + 8.4]) bake(room, 'mirror', s, a[2] + 0.15, B);
  yield;
  room.box(18.0, -13.5, y + 0.02, 10.0, 0.01, 4.5, '#3f7a4a');
  for (let k = 0; k < 6; k++) room.box(13.6 + k * 1.8, -13.5, y + 0.03, 0.06, 0.005, 4.5, '#f2efe8');
  bake(room, 'dumbbellRack', 6.0, -13.0, B);
  bake(room, 'bumperRack', 9.0, -13.0, B);
  for (let k = 0; k < 4; k++) bake(room, 'benchWhite', 5.0 + k * 1.6, -15.2, B);
  for (let k = 0; k < 7; k++) bake(room, k % 2 ? 'cableTower' : 'rower', b[0] + 1.6 + k * 2.4, b[2] + 1.2, B);
  bake(room, 'kettlebells', b[1] - 1.5, b[3] - 1.0, B);
  bake(room, 'matStack', b[1] - 3.0, b[3] - 1.0, B);
  yield;
  for (let s = a[0] + 2; s < b[1]; s += 4.5) for (let t = a[2] + 2; t < a[3]; t += 4.5) {
    if (!inside(a, s, t) && !inside(b, s, t)) continue;
    room.box(s, t, y + h - 0.12, 1.2, 0.08, 1.2, '#f8fbff', { mat: 'glow' });
    room.box(s, t, y + h - 0.13, 1.3, 0.02, 1.3, C.yellow);
  }
  for (const [s, t] of [[8, -22], [18, -22], [32, -15]]) room.light(s, t, B, { power: 0.6, range: 13, w: 0.2, d: 0.2 });
  yield;

  // The corridor past the powered ARC doors to the change rooms, studio and ST3; the change rooms; the studio.
  room.label(B, EAST, 'Corridor');
  for (const [name, s0, s1] of CHANGE) {
    enclose(room, B, [s0, s1, -4.8, 5.8], [[(s0 + s1) / 2, -4.8, 1.0]], { color: C.white });
    room.label(B, [s0, s1, -4.8, 5.8], name);
    plate(room, B, (s0 + s1) / 2 + 0.9, -4.8, 0, -1, 0.3, 0.2, C.plaque);
    for (let t = -2.5; t < 5; t += 2.4) bake(room, 'bench', (s0 + s1) / 2, t, B, { rot: Math.PI / 2 });
    yield;
  }
  enclose(room, B, [20.7, 29.0, -4.8, 9.4], [[24.0, -4.8, 1.0]], { color: C.white });
  enclose(room, B, STUDIO, [[30.5, STUDIO[2], 1.6]], { color: '#efece6' });
  room.label(B, STUDIO, 'ARC Lower Level Studio');
  yield;
  room.box((STUDIO[0] + STUDIO[1]) / 2, (STUDIO[2] + STUDIO[3]) / 2, y + 0.012, STUDIO[1] - STUDIO[0] - 0.4, 0.01, STUDIO[3] - STUDIO[2] - 0.4, '#c49a62');
  for (let t = STUDIO[2] + 1; t < STUDIO[3] - 0.5; t += 1.1) bake(room, 'mirror', STUDIO[1] - 0.15, t, B, { rot: -Math.PI / 2 });
  bake(room, 'matStack', STUDIO[0] + 1.2, STUDIO[3] - 1.2, B);
  room.light((STUDIO[0] + STUDIO[1]) / 2, (STUDIO[2] + STUDIO[3]) / 2, B, { power: 0.5, range: 10 });
  room.box(42.0, 0, y + h - 0.5, 0.1, 0.05, 30, '#f8fbff', { mat: 'glow' });
  room.label(B, [41.8, EDGE.e, EDGE.n, EDGE.s], 'Corridor');
  enclose(room, B, [26.4, EDGE.e - 4.0, EDGE.n, -23.4], [], { color: C.white });
  room.label(B, [26.4, EDGE.e - 4.0, EDGE.n, -23.4], 'Mechanical');
  yield;

  // The ARC mural at the foot of the yellow stair (ST1), on the lift lobby's south wall.
  const ARCM = ['#8fb7d6', '#1e2a4a', '#f2a900', '#f4f4f2', '#2f5f8a'];
  for (let k = 0; k < 14; k++) room.box(-9.75 + 0.3 + k * 0.6, 24.94 - 0.05, y, 0.6, h - 0.2, 0.03, ARCM[(k * 3) % ARCM.length]);

  // AMS side: the north-south corridor (to Rec North, doors not powered; to the Nest), the cross corridor, club rooms.
  room.label(B, HALL, 'Corridor');
  room.label(B, CROSS, 'Corridor');
  room.label(B, LOBBY, 'Elevators');
  for (const t of [EDGE.n + 0.05, EDGE.s - 0.05]) room.box((HALL[0] + HALL[1]) / 2, t, y, 2.4, 2.3, 0.08, BLUE);
  for (let t = -28; t < 32; t += 8) room.light((HALL[0] + HALL[1]) / 2, t, B, { power: (t + 28) % 16 ? 0 : 0.4, range: 10, w: 1.4, d: 0.2 });
  for (const [s, t] of [[-3.0, -1.0], [-3.0, 1.6]]) {
    bake(room, 'longTable', s, t, B);
    room.spot('table', s, t, B);
  }
  yield;
  enclose(room, B, THRIFTY, [[-6.3, -12.0, 1.8]], { color: BLUE });
  room.label(B, THRIFTY, 'Get Thrifty');
  yield;
  for (let s = THRIFTY[0] + 1; s < THRIFTY[1] - 0.5; s += 1.4) {
    room.box(s, (THRIFTY[2] + THRIFTY[3]) / 2, y + 1.55, 0.04, 0.04, 10.0, '#8d949b');
    for (let t = THRIFTY[2] + 0.6; t < THRIFTY[3] - 0.5; t += 0.45) room.box(s, t, y + 0.7, 0.35, 0.85, 0.06, ['#c8453a', '#3a6ea8', '#e0a23c', '#2f8f6f', '#f4f4f2'][Math.abs(Math.round(t * 7 + s)) % 5]);
  }
  yield;
  enclose(room, B, [-6.3, 2.9, EDGE.n, -20.0], [[-6.3, -24.0, 1.0]], { color: C.white });
  enclose(room, B, [-6.3, 7.2, 5.8, 22.5], [[-6.3, 9.0, 1.0], [-6.3, 18.0, 1.0]], { color: C.white });
  enclose(room, B, [7.2, 22.5, 5.8, 22.5], [[12.0, 5.8, 1.0]], { color: C.white });
  yield;

  const byKey = new Map(shops.map((it) => [key(it.shop.n), it]));
  const sprouts = byKey.get('sprouts'), kitchen = byKey.get('ubcbikekitchen');
  if (sprouts) shopBay(room, B, [HALL[0], -29.0], '+s', 8.0, 7.5, sprouts, { seed: 1, height: h });
  else enclose(room, B, [-22.5, HALL[0], EDGE.n, -25.0], [[HALL[0], -29.0, 1.0]], { color: C.white });
  yield;
  if (kitchen) shopBay(room, B, [-38.0, CROSS[3]], '-t', 12.0, 9.0, kitchen, { seed: 2, height: h });
  else enclose(room, B, [-44.0, -32.0, CROSS[3], 27.5], [[-38.0, CROSS[3], 1.6]], { color: C.white });
  yield;

  // Club rooms either side of the cross corridor and along the north-south corridor; numbers by place are unsourced.
  for (const [s0, s1, t0, t1, d] of [
    [-20.0, HALL[0], -25.0, -14.0, 'e'], [-20.0, HALL[0], -14.0, -3.0, 'e'], [-20.0, HALL[0], -3.0, 8.0, 'e'], [-20.0, HALL[0], 8.0, CROSS[2], 'e'],
    [EDGE.w, -32.0, EDGE.n, -20.0, 's'], [-32.0, -23.0, EDGE.n, -20.0, 's'], [EDGE.w, -32.0, -20.0, -2.0, 'e'], [-32.0, -20.0, -20.0, -2.0, 'w'],
    [EDGE.w, -32.0, -2.0, CROSS[2], 'e'], [-32.0, -20.0, -2.0, CROSS[2], 's'], [-26.0, HALL[0], CROSS[3], EDGE.s, 'n'], [-32.0, -26.0, CROSS[3], EDGE.s, 'n'],
  ]) {
    const dm = { e: [s1, (t0 + t1) / 2], w: [s0, (t0 + t1) / 2], s: [(s0 + s1) / 2, t1], n: [(s0 + s1) / 2, t0] }[d];
    enclose(room, B, [s0, s1, t0, t1], [[...dm, 1.0]], { color: C.white });
    room.label(B, [s0, s1, t0, t1], 'AMS club room');
    const [ds, dt] = { e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] }[d];
    room.box(dm[0] + ds * 0.12, dm[1] + dt * 0.12, y, ds ? 0.06 : 1.4, 2.4, ds ? 1.4 : 0.06, BLUE);
    yield;
  }
  for (let s = -40; s < -14; s += 8) room.light(s, (CROSS[2] + CROSS[3]) / 2, B, { power: 0, range: 8, w: 1.4, d: 0.2 });

  return (s, t) => inside(STUDIO, s, t, 0.4) || inside(LOBBY, s, t, 0.4) || inside(HALL, s, t, -0.2) || inside(CROSS, s, t, -0.2) || inside([-23.0, HALL[0], -33.5, -24.5], s, t);
}
