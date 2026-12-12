import * as THREE from 'three';
import { L2, L3, L4, C, X, Y, UP, enclose, onShell, guard, sign, wall } from './plan.js';
import { CORES } from './cores.js';
import { face } from '../../kits/shopbay.js';

// Levels 2-4 from the permit plans A202-A204, checked against the AMS building directory (2022), the AMS room-booking
// pages and the 2025 Clubs Fair map. The upper floors overhang Level 1 (the OSM part landmarks/nest.js joins as wings):
// a north strip, the east strip under the zinc cowl (the East Lounge, the club rooms' outer half, the Ubyssey's bump)
// and the Great Hall's box over the drop-off, Levels 2-3 only (A400 east elevation, A501 section 3).

/** The Great Hall (2404): grid line 11 to the box's south glass, the east wall to its west wall on the foyer (2410). */
export const HALL = [UP.hall, 75.6, -29.9, -7.6];

/**
 * A row of rooms [s0, s1, label] between t0 and t1, each with a door on the front line at t (facing the atrium). Walls
 * between neighbours are drawn once, and a side along the outer wall is left to it.
 */
function row(room, level, list, t0, t1, front, { color = C.wall } = {}) {
  const back = front === t0 ? t1 : t0, a = list[0][0], b = list.at(-1)[1];
  const line = (s0, ta, s1, tb, gaps = []) => { if (!onShell(room, level, s0, ta, s1, tb)) wall(room, level, s0, ta, s1, tb, { color, gaps }); };
  line(a, front, b, front, list.map(([s0, s1]) => [(s0 + s1) / 2 - a, 1.1]));
  line(a, back, b, back);
  for (const s of [a, ...list.map((r) => r[1])]) line(s, t0, s, t1);
  for (const [s0, s1, name] of list) if (name) room.label(level, [s0, s1, t0, t1], name);
}

function tables(room, level, list, color = C.orange) {
  for (const [s, t] of list) {
    room.prop('nestTable', s, t, level);
    room.prop('nestChair', s, t + 0.65, level, { rot: Math.PI, color, solid: false });
    room.prop('nestChair', s, t - 0.65, level, { color, solid: false });
    room.spot('seat', s, t + 0.65, level, { heading: Math.PI });
  }
}

/**
 * The east lounge under the zinc cowl, from the 2015-17 photos: curving glulam ribs on the facade, pale slat cladding
 * between them round small windows, a wood-slat ceiling, striped dark carpet and red armchairs.
 */
function* cowl(room, level, s0, s1, t0, t1) {
  const y = room.ly(level), h = room.top(level) - y, k = h * 0.55, lean = 0.45, out = t0 + 0.3;
  room.box((s0 + s1) / 2, (out + t1) / 2, y, s1 - s0, 0.012, t1 - out - 0.1, C.runner);
  for (let t = out + 0.3; t < t1 - 0.2; t += 0.45) room.box((s0 + s1) / 2, t, y + 0.012, s1 - s0 - 0.2, 0.004, 0.04, '#6b4a3c');
  for (let t = out + 0.04; t < t1 - 0.1; t += 0.16) room.box((s0 + s1) / 2, t, y + h - 0.12, s1 - s0, 0.04, 0.07, C.woodLight);
  yield;
  const ribs = [];
  for (let s = s0 + 1.4; s < s1 - 0.5; s += 4.5) ribs.push(s);
  for (const s of ribs) {
    for (const [a, b, ta, tb] of [[0, k, out + 0.2, out + 0.2 + lean], [k, h, out + 0.2 + lean, out + 0.25]]) {
      const len = Math.hypot(b - a, tb - ta), tilt = Math.atan2(tb - ta, b - a);
      room.add(() => new THREE.BoxGeometry(0.32, len + 0.1, 0.36).rotateX(tilt), C.glulam, s, y + (a + b) / 2, (ta + tb) / 2);
    }
    for (let b = 0; b < 6; b++) {
      const ya = (b * h) / 6, yb = ((b + 1) * h) / 6, at = (yy) => (yy < k ? out + 0.2 + (lean * yy) / k : out + 0.2 + lean - ((lean - 0.05) * (yy - k)) / (h - k));
      const ta = Math.min(at(ya), at(yb)), tb = Math.max(at(ya), at(yb));
      room.solid(s, (ta + tb) / 2, y + ya, y + yb, 0.32, tb - ta + 0.3);
    }
    yield;
  }
  for (let i = 0; i + 1 < ribs.length + 1; i++) {
    const a = i ? ribs[i - 1] + 0.16 : s0, b = i < ribs.length ? ribs[i] - 0.16 : s1, m = (a + b) / 2, w = b - a;
    if (w < 0.3) continue;
    const win = w > 2.4 ? [m - 0.6, m + 0.6] : null, lo = 1.5, hi = 2.3;
    const panel = (p, q, y0, y1) => q - p > 0.02 && room.box((p + q) / 2, out, y + y0, q - p, y1 - y0, 0.04, C.slat);
    if (win) {
      panel(a, win[0], 0, h); panel(win[1], b, 0, h); panel(win[0], win[1], 0, lo); panel(win[0], win[1], hi, h);
    } else panel(a, b, 0, h);
    for (let yy = 0.3; yy < h; yy += 0.3) if (!win || yy < lo || yy > hi) room.box(m, out + 0.025, y + yy, w, 0.015, 0.01, C.groove);
    if (i % 2 === 0 && w > 2) room.prop('nestArmchair', m, out + 0.75, level, { rot: Math.PI / 2, color: '#c8262b' });
    yield;
  }
}

/** The Great Hall foyer (2410) from the photos: clusters of white bubble pendants and a long patterned carpet runner. */
function foyer(room) {
  const y = room.ly(L2), top = room.top(L3);
  room.box(57, -5.9, y, 20, 0.012, 2.2, C.runner);
  for (let s = 47.5; s < 66; s += 0.9) room.box(s, -5.9, y + 0.012, 0.3, 0.004, 1.6, '#4c4746');
  for (const [s, t] of [[48, -3], [53.5, -4], [59, -5], [64.5, -6]]) {
    room.box(s, t, y + 3.4, 0.02, top - y - 3.4, 0.02, '#8a8a8a');
    [[0, 3.6], [0.35, 4.6], [-0.3, 5.5], [0.2, 6.6], [-0.2, 7.6]].forEach(([dt, yy], i) => {
      if (y + yy + 0.6 < top) room.cyl(s + (i % 2 ? 0.3 : -0.3), t + dt, y + yy, 0.28 - (i % 3) * 0.04, 0.6, C.lamp, { mat: 'glow', seg: 14 });
    });
  }
}

/**
 * The UBC Dance Club's Latin night in the Great Hall (activities/venues/venuedata.js DANCE; the club holds its socials in
 * the Nest, the Great Hall among them). Its set-up is inferred: rolling mirrors against the north wall between its two
 * doors, speakers on stands, a sign-up table by the south glass and gold tape marks on the floor. The class faces the
 * mirrors; the spots tell the venue where everyone stands.
 */
function danceClass(room) {
  const y = room.ly(L2), v = (role, s, t, ds, dt, o = {}) => room.spot('venue', s, t, L2, { heading: face(room, ds, dt), tag: { venue: 'dance', role, ...o } });
  const wallS = HALL[0], mid = -18.25;
  for (let t = -24.6; t < -11.4; t += 1.3) {
    room.box(wallS + 0.32, t, y + 0.12, 0.08, 2.1, 1.22, '#5d636b', { solid: true });
    room.box(wallS + 0.37, t, y + 0.2, 0.02, 1.94, 1.1, '#bcd3df');
    for (const dt of [-0.45, 0.45]) room.box(wallS + 0.32, t + dt, y, 0.3, 0.12, 0.08, '#2a2e34', { solid: false });
  }
  for (const t of [-26.3, -10.3]) {
    room.cyl(wallS + 0.9, t, y, 0.03, 1.25, '#2a2e34');
    room.box(wallS + 0.9, t, y + 1.25, 0.42, 0.72, 0.45, '#18191d', { solid: false });
    room.solid(wallS + 0.9, t, y, y + 1.97, 0.5, 0.5);
  }
  const mark = (s, t, k = 0.8) => {
    for (const r of [Math.PI / 4, -Math.PI / 4]) room.box(s, t, y + 0.022, k, 0.004, 0.08, C.mustard, { rot: r, solid: false });
  };
  v('coach', wallS + 4, mid, 1, 0);
  const floor = [wallS + 10.5, mid];
  mark(...floor, 0.9);
  v('floor', ...floor, -1, 0);
  for (const [s, ts] of [[wallS + 7.5, [-23, -20.5, -16, -13.5]], [floor[0], [-22.25, -14.25]], [wallS + 13.5, [-20.5, -16]]]) {
    for (const t of ts) {
      mark(s, t, 0.5);
      v('dancer', s, t, -1, 0);
    }
  }
  room.box(56, -28.4, y, 1.8, 0.76, 0.75, '#1f2a44', { solid: true });
  room.box(56, -28.01, y + 0.2, 1.7, 0.4, 0.02, '#f2a900', { solid: false });
  room.box(55.6, -28.45, y + 0.76, 0.26, 0.015, 0.34, '#fbf7ee', { solid: false });
  v('desk', 56, -29.3, 0, 1);
  v('sign', wallS + 0.3, mid, 1, 0, { y: 3.4 });
  v('area', wallS + 12, mid, 1, 0, { rect: [wallS, 60, HALL[2], HALL[3]] });
}

function* level2(room) {
  // North: the Ubyssey (2208) in the north-east bump, the Aviary climbing wall (2206) on the north wall, the north core.
  enclose(room, L2, [UP.n, X(23), UP.ne, Y(15)], [[-40, Y(15), 1.6]], { color: C.white });
  room.label(L2, [UP.n, X(23), UP.ne, Y(15)], 'The Ubyssey');
  yield;
  for (const [s, t] of [[-44, -24.5], [-40, -24.5], [-36, -24.5], [-32, -24.5]]) room.prop('nestTable', s, t, L2);
  const climb = [UP.n + 0.2, -19.6, -9];
  const climbH = room.top(L2) - room.ly(L2) - 0.1;
  room.box(climb[0], (climb[1] + climb[2]) / 2, room.ly(L2), 0.3, climbH, climb[2] - climb[1], '#d6d5cf', { solid: true });
  for (const [t, w] of [[-17.4, 2.2], [-11.6, 1.6]]) room.box(climb[0] + 0.17, t, room.ly(L2), 0.04, climbH, w, '#2a6fc0');
  for (let t = climb[1] + 1.2; t < climb[2] - 0.5; t += 2.4) room.box(climb[0] + 0.2, t, room.ly(L2), 0.02, climbH, 0.03, C.orange);
  for (let k = 0; k < 90; k++) room.box(climb[0] + 0.21, climb[1] + 0.4 + ((k * 7.3) % (climb[2] - climb[1] - 0.8)), room.ly(L2) + 0.4 + ((k * 2.9) % (climbH - 0.8)), 0.1, 0.14, 0.18, [C.red, C.mustard, '#3d8b5a', C.orange, '#e0e0e0'][k % 5]);
  room.label(L2, [UP.n, -42, -20.4, -8], 'Aviary climbing wall');
  yield;

  // East: bookable rooms 2301 (the Movement Studio) to 2314 and the washrooms, the East Lounge behind them on the façade.
  row(room, L2, [[X(29), X(40.5), '2301 Movement Studio'], [X(40.5), X(47), '2306'], [X(47), X(53), '2309'], [X(53), X(60), '2311'], [X(60), X(68), '2314'], [X(68), X(72.5) - 0.3, 'Washrooms']], -23.6, -9, -9);
  yield;
  room.label(L2, [X(29), 25.1, UP.e, -23.6], 'East Lounge');
  yield* cowl(room, L2, X(29), 25.1, UP.e, -23.6);

  // South-east: the Great Hall's servery (2401) behind its north wall.
  wall(room, L2, 25.13, -11.1, UP.hall - 0.1, -11.1, { color: C.wall, gaps: [[4, 1.6]] });
  wall(room, L2, 25.13, UP.se, 25.13, -20, { color: C.wall });
  room.label(L2, [25.1, UP.hall, UP.se, -11.1], 'Servery');
  yield;

  // The Great Hall (2404): a double-height ballroom with a varnished floor and a full bar, its foyer (2410) the glazed
  // wedge along its west side.
  const [h0, h1, h2, h3] = HALL, tall = room.top(L3) - room.ly(L2);
  room.slab('hallFloor', HALL, { color: '#b07a45', under: C.soffit, y: room.ly(L2) + 0.01 });
  wall(room, L2, h0, h2, h0, h3, { color: C.woodLight, h: tall, gaps: [[UP.se - h2 + 1.3, 1.6], [h3 - h2 - 1.05, 1.6]] });
  wall(room, L2, h0, h3, 73.75, h3, { color: C.woodLight, h: tall, gaps: [[52 - h0, 2.4], [64 - h0, 2.4]], windows: [0.1, 2.9] });
  room.box(72.6, -18, room.ly(L2), 0.8, 1.1, 7, C.woodDark, { solid: true });
  yield;
  for (let s = h0 + 3; s < 73; s += 6) for (const t of [-24, -13]) room.light(s, t, L3, { power: s < h0 + 4 && t < -20 ? 0.4 : 0, range: 12, w: 1.4, d: 1.4, color: '#ffe2b0' });
  room.label(L2, [h0, 73.7, h2, h3], 'Great Hall');
  room.label(L2, [X(91.5), 73, h3, 1], 'Great Hall foyer');
  tables(room, L2, [[50, -3.5], [56, -4.5], [62, -5.2]], C.charcoal);
  yield;
  foyer(room);
  yield;
  danceClass(room);
  yield;

  // North-west: bookable rooms 2131-2132, the Hatch Art Gallery (2126) and the Resource Groups' offices.
  row(room, L2, [[UP.n, X(15) - 4.4, '2132'], [X(15) - 4.4, X(15), '2131']], Y(31), Y(42), Y(31));
  yield;
  enclose(room, L2, [X(15), X(26), Y(31), Y(42)], [[X(26), Y(36), 2.4]], { color: C.white });
  room.label(L2, [X(15), X(26), Y(31), Y(42)], 'Hatch Art Gallery');
  for (let t = Y(32.5); t < Y(41); t += 2.6) room.box(X(15) + 0.12, t, room.ly(L2) + 1.1, 0.04, 1.2, 1.6, ['#c84a3a', '#2f62b0', '#e0b13a', '#3d8b5a'][Math.round(t) & 3]);
  wall(room, L2, X(26), Y(42), X(26), 23.6, { color: C.wall, gaps: [[3, 1.4]] });
  wall(room, L2, UP.n, Y(42), X(26), Y(42), { color: C.wall });
  room.label(L2, [UP.n, X(26), Y(42), 23.6], 'Resource Groups');
  yield;

  // South-west, in the wing: medium rooms 2514-2528 and meeting rooms 2504-2508 above Blue Chip.
  row(room, L2, [[X(68.5), X(76), '2514'], [X(76), X(84), '2515']], Y(32), Y(41), Y(32));
  row(room, L2, [[X(68.5), X(76), '2521'], [X(76), X(84), '2528']], Y(43), Y(52), Y(43));
  yield;
  row(room, L2, [[X(88), 44.6, '2504']], Y(38), Y(46), Y(38));
  row(room, L2, [[X(88), 44.6, '2506']], Y(46), Y(52), Y(46));
  row(room, L2, [[X(88), 44.6, '2508']], Y(52), Y(58), Y(52));
  room.label(L2, [-22, 13.1, 21, 23.6], 'Bridge Lounge');
  tables(room, L2, [[-18, 22.3], [-12, 22.3], [-6, 22.3], [0, 22.3], [6, 22.3]], C.charcoal);
}

function* level3(room) {
  // North: the club lounge (3206) by the north core, then rows of club rooms (3301-3312) along the east side, IT (34xx).
  room.label(L3, [UP.n, X(16), UP.ne, -8], 'Club Lounge');
  for (const [s, t] of [[-42, -20], [-39, -20], [-42, -12], [-39, -12]]) room.prop('nestBooth', s, t, L3, { color: C.orange });
  const clubs = [];
  for (let s = X(30); s < X(66) - 0.5; s += 3.6) clubs.push([s, Math.min(s + 3.6, X(66)), null]);
  yield;
  row(room, L3, clubs, UP.e, -8, -8, { color: C.white });
  room.label(L3, [X(30), X(66), UP.e, -8], 'Club rooms');
  yield;
  row(room, L3, [[25.35, UP.hall - 0.1, 'AMS IT']], UP.se, -8, -8);
  // The Great Hall's foyer is open to its roof: a glass guard where Level 3 meets it.
  guard(room, room.ly(L3), 44.85, HALL[3], 44.85, 2.5);
  room.hole(L3, [45, HALL[1], HALL[3], 2.5]);
  yield;

  // North-west: SASC (3130), Health & Dental (3127), the archive (3126), Peer Support (3125), AMS Services (3107).
  row(room, L3, [[UP.n, X(18), 'SASC'], [X(18), X(22), 'Health & Dental']], Y(31), Y(37), Y(31));
  row(room, L3, [[X(9), X(22), 'AMS archive']], Y(37), Y(41), Y(41));
  row(room, L3, [[X(14), X(23), 'Peer Support']], Y(43), Y(47), Y(47));
  wall(room, L3, X(26), Y(48), X(26), 23.6, { color: C.wall, windows: [0.9, 2.6], gaps: [[2.5, 1.6]] });
  room.label(L3, [UP.n, X(26), Y(48), 23.6], 'AMS Services');
  yield;

  // South-west: the AMS main office (3500), its reception beside the south-east core, filling the wing.
  wall(room, L3, 13.4, -0.4, 13.4, 26.8, { color: C.wall, windows: [0.9, 2.6], gaps: [[6, 1.6]] });
  wall(room, L3, 13.4, -0.4, 44.6, -0.4, { color: C.wall, windows: [0.9, 2.6], gaps: [[X(75) - 13.4, 2]] });
  room.box(X(75), 1.4, room.ly(L3), 3.2, 1.05, 0.7, C.woodLight, { solid: true });
  room.spot('counter', X(75), 2.2, L3, { heading: 0, tag: { name: 'AMS Office', room: 'office', shirt: C.blue, pants: '#24282c' } });
  sign(room, L3, X(75), -0.3, 0, -1, 2.4, C.blue);
  room.label(L3, [13.4, 44.6, -0.4, 26.8], 'AMS Office');
  room.label(L3, [-22, 13.1, 21, 23.6], 'Bridge Lounge');
}

function* level4(room) {
  // North-east: the GSS Loft (4202); the Michael Kingsmill Forum (4301) and club rooms (4302-4308) along the east.
  enclose(room, L4, [UP.n, X(16), UP.ne, -8], [[X(12), -8, 1.6]], { glass: true, color: C.woodLight });
  room.label(L4, [UP.n, X(16), UP.ne, -8], 'GSS Loft');
  yield;
  enclose(room, L4, [X(28), X(40), UP.e, -8], [[X(34), -8, 2]], { color: C.woodDark });
  room.box((X(28) + X(40)) / 2, -22.6, room.ly(L4), 7, 0.3, 1.6, C.woodDark, { solid: true });
  for (let k = 0; k < 6; k++) for (let s = X(28) + 1.2; s < X(40) - 1; s += 0.7) room.prop('nestChair', s, -19.6 + k * 1.6, L4, { rot: Math.PI, color: C.red, solid: false });
  room.label(L4, [X(28), X(40), UP.e, -8], 'Michael Kingsmill Forum');
  yield;
  const clubs = [];
  for (let s = X(43); s < X(66) - 0.5; s += 4.1) clubs.push([s, Math.min(s + 4.1, X(66)), null]);
  row(room, L4, clubs, UP.e, -8, -8, { color: C.white });
  room.label(L4, [X(43), X(66), UP.e, -8], 'Club rooms');
  yield;

  // South-east: the former Osprey childminding space (4406), an AMS bookable room since 2025, then the Great Hall's roof.
  enclose(room, L4, [X(80), UP.hall, UP.se, -7.5], [[X(80), -14, 1.6]], { color: C.white });
  room.label(L4, [X(80), UP.hall, UP.se, -7.5], 'Bookable room 4406');
  wall(room, L4, UP.hall, -7.5, 44.6, -7.5, { color: C.wall });
  yield;

  // North-west: the Gallery Patio & Lounge (4101, the former Perch) with its bar, then the patio along the west glass.
  enclose(room, L4, [UP.n, X(25), Y(28), Y(52)], [[X(25), Y(36), 2.4], [X(18), Y(52), 2.4], ...CORES[0].lifts.map(([s]) => [s, Y(28), 1.6])], { glass: true, color: C.woodDark });
  room.box(X(15), Y(31), room.ly(L4), 7, 1.1, 0.8, C.woodDark, { solid: true });
  room.spot('counter', X(15), Y(30.2), L4, { heading: Math.PI, tag: { name: 'The Gallery', room: 'pub', shirt: C.pit, pants: '#24282c' } });
  tables(room, L4, [[-40, 2], [-35, 2], [-30, 2], [-40, 7], [-35, 7], [-30, 7], [-35, 11]]);
  room.label(L4, [UP.n, X(25), Y(28), Y(52)], 'The Gallery');
  room.label(L4, [UP.n, X(25), Y(52), 24], 'Gallery Patio');
}

export function* upperLevels(room) {
  yield* level2(room);
  yield* level3(room);
  yield* level4(room);
}
