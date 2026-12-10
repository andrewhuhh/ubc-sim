import { bake } from '../../kits/place.js';
import { U, C, EDGE, ROOF, SHAFT, LIFTS, ox, oy, orect, plate, brace, enclose } from './plan.js';
import { LIFT } from '../../lifts.js';

// Level 2 (rooms 2xxx), UBC general teaching and swing space, traced from UBC's room plan "UBC Life Building (790) -
// Floor 2" (OSIS, printed 10 March 2025) in its pixels (plan.js ox/oy). Classrooms and seat counts from UBC Learning
// Spaces; finishes from its 2024-25 room photos, RJC Engineers' and a March 2023 walkthrough: black speckled rubber floors,
// whitewashed plywood and aqua panels, yellow seismic braces under the exposed roof steel, a polished-concrete concourse
// (2000) on the old spine, and the open-air Level 2 courtyard (Esri imagery; "copper-patina gradient" walls, Award 2019).

/** [name, OSIS rect, doors as [x, y] plan pixels on the room's edge]. */
const ROOMS = [
  ['Lab 2408', [22, 213, 52, 340], [[213, 312]]],
  ['Classroom 2404', [213, 382, 52, 243], [[248, 243], [365, 243]]],
  ['Classroom 2402', [382, 553, 52, 243], [[405, 243], [520, 243]]],
  ['2314', [700, 795, 52, 150], [[700, 120]]],
  ['2312', [700, 775, 150, 240], [[775, 225]]],
  ['Classroom 2302', [795, 1140, 52, 243], [[830, 243], [1100, 243]]],
  ['Classroom 2214', [1205, 1385, 52, 243], [[1205, 222]]],
  ['Classroom 2212', [1192, 1385, 243, 432], [[1192, 410]]],
  ['2204', [1192, 1258, 432, 503], [[1225, 503]]],
  ['2205', [1258, 1320, 432, 503], [[1290, 503]]],
  ['2206', [1320, 1385, 432, 503], [[1340, 503]]],
  ['2206A', [1333, 1385, 503, 575], [[1333, 540]]],
  ['Classroom 2202', [1192, 1385, 575, 845], [[1192, 600], [1192, 822]]],
  ['Classroom 2109', [860, 1148, 735, 845], [[905, 845], [1148, 800]]],
  ['2101', [700, 785, 735, 845], [[740, 845]]],
  ['2104', [700, 800, 880, 1075], [[750, 880]]],
  ['2106', [800, 855, 965, 1075], [[828, 965]]],
  ['2110', [800, 855, 880, 965], [[828, 880]]],
  ['Lab 2108', [855, 1060, 880, 1075], [[905, 880], [1030, 880]]],
  ['2116', [1120, 1385, 845, 1075], [[1160, 845]]],
  ['Lab 2602', [200, 553, 880, 1075], [[232, 880], [512, 880]]],
  ['Lab 2534', [22, 195, 845, 1075], [[195, 868]]],
  ['Lab 2532', [22, 213, 680, 845], [[213, 705]]],
  ['2504', [22, 100, 340, 390], [[90, 390]]],
  ['2502', [100, 213, 340, 390], [[200, 390]]],
  ['2506', [22, 75, 390, 450], [[75, 420]]],
  ['2508', [22, 75, 450, 505], [[75, 478]]],
  ['2512', [22, 75, 505, 565], [[75, 535]]],
  ['2501', [105, 213, 420, 480], [[213, 450]]],
  ['2515', [105, 160, 480, 540], [[130, 540]]],
  ['2517', [160, 213, 480, 540], [[213, 510]]],
  ['2516', [105, 213, 560, 625], [[213, 590]]],
  ['2514', [22, 90, 565, 680], [[90, 600]]],
];
const BALLROOM = orect(875, 1148, 290, 735), CEIL_2201 = 5.0;
const COURT = orect(250, 553, 280, 847), DECK = 0.45;
const CONCOURSE = orect(553, 700, 165, 950);
const CORE = orect(700, 860, 280, 735);
const WASH = orect(735, 860, 395, 735);
/** Corridors 2100-2600 on the plan, black rubber underfoot. */
const HALLS = [orect(213, 553, 243, 280), orect(195, 250, 243, 845), orect(195, 553, 845, 880), orect(700, 1210, 845, 880), orect(1148, 1192, 243, 845), orect(795, 1205, 243, 290), orect(1060, 1120, 845, 960)];
/** Teaching rooms with a 2x2 lay-in ceiling at 3 m and LED panels (Learning Spaces photos). */
const LAYIN = ['Classroom 2404', 'Classroom 2402', 'Classroom 2302', 'Classroom 2214', 'Classroom 2212', 'Classroom 2202', 'Classroom 2109', 'Lab 2408', 'Lab 2108', 'Lab 2602', 'Lab 2534', 'Lab 2532'];
const CHAIRS = ['#2f62b0', '#2e9a93', '#7d8288', '#7a2f3c'];
const HEX = ['#f2c12e', '#d23a3a', '#2f62b0', '#7a5aa6', '#f07a2a', '#36b25a'];

const rr = ([x0, x1, y0, y1]) => orect(x0, x1, y0, y1);
const inside = ([s0, s1, t0, t1], s, t) => s > s0 && s < s1 && t > t0 && t < t1;

/** Rows of fixed tables facing the front wall, chairs behind: [s0, s1, t0, t1] room, front side '-s' | '+s' | '-t' | '+t'. */
function* rows(room, [s0, s1, t0, t1], front, gap, colors, seed = 0) {
  const along = front[1] === 's', sg = front[0] === '-' ? 1 : -1, f0 = front[0] === '-' ? (along ? s0 : t0) : (along ? s1 : t1);
  const depth = along ? s1 - s0 : t1 - t0, w0 = along ? t0 : s0, w1 = along ? t1 : s1, n = Math.floor((depth - 3.2) / gap);
  const face = along ? Math.atan2(-sg, 0) : Math.atan2(0, -sg);
  for (let k = 0; k < n; k++) {
    const d = f0 + sg * (3.0 + k * gap);
    for (let w = w0 + 1.4; w < w1 - 1.2; w += 1.9) {
      const [s, t] = along ? [d, w] : [w, d];
      bake(room, 'classTable', s, t, U, { rot: along ? Math.PI / 2 : 0 });
      for (const o of [-0.45, 0.45]) {
        const [cs, ct] = along ? [d + sg * 0.6, w + o] : [w + o, d + sg * 0.6];
        bake(room, 'stackChair', cs, ct, U, { rot: face, color: colors[(k + seed + Math.round(w)) % colors.length], solid: false });
      }
    }
    yield;
  }
}

export function* level2(room) {
  const y = room.ly(U), h = room.top(U) - y;
  room.label(U, [EDGE.w, EDGE.e, EDGE.n, EDGE.s], 'Level 2');

  // Floors: rubber in the halls and rooms, polished concrete on the concourse, charcoal carpet in 2201 and 2109.
  room.box(0, 0, y + 0.012, EDGE.e - EDGE.w, 0.012, EDGE.s - EDGE.n, C.rubber);
  for (const [s0, s1, t0, t1, c] of [[...CONCOURSE, C.concrete], [...BALLROOM, C.carpet], [...rr([860, 1148, 735, 845]), '#6c6f75'], [...WASH, '#d9d6cf']]) room.box((s0 + s1) / 2, (t0 + t1) / 2, y + 0.026, s1 - s0, 0.01, t1 - t0, c);

  // Rooms off the corridors.
  for (const [name, r, doors] of ROOMS) {
    const rect = rr(r);
    enclose(room, U, rect, doors.map(([x, yy]) => [ox(x), oy(yy), name.startsWith('Classroom 2302') || name.startsWith('Classroom 22') ? 1.8 : 1.0]), { color: C.white });
    room.label(U, rect, name);
    const [s0, s1, t0, t1] = rect, [dx, dy] = doors[0], ds = Math.abs(ox(dx) - s0) < 0.3 ? -1 : Math.abs(ox(dx) - s1) < 0.3 ? 1 : 0, dt = ds ? 0 : Math.abs(oy(dy) - t0) < 0.3 ? -1 : 1;
    const num = name.replace(/\D+/g, '').slice(0, 4);
    if (num) plate(room, U, ox(dx) + (ds ? 0 : 1.0), oy(dy) + (ds ? 1.0 : 0), ds, dt, 0.28, 0.2, C.plaque, 1.45);
    if (LAYIN.includes(name)) {
      room.box((s0 + s1) / 2, (t0 + t1) / 2, y + 3.0, s1 - s0 - 0.2, 0.04, t1 - t0 - 0.2, '#f6f6f2');
      for (let s = s0 + 1.8; s < s1 - 1; s += 3.6) for (let t = t0 + 1.8; t < t1 - 1; t += 3.6) room.box(s, t, y + 2.97, 0.6, 0.03, 0.6, '#f8fbff', { mat: 'glow' });
      room.light((s0 + s1) / 2, (t0 + t1) / 2, U, { power: 0.45, range: 10, w: 0.6, d: 0.6, drop: h - 3.0 });
    }
    yield;
  }

  // Teaching rooms: rows of fixed or moveable tables facing the front, 2404's hexagonal groups (Learning Spaces layouts).
  yield* rows(room, rr([795, 1140, 52, 243]), '-s', 1.5, CHAIRS);
  yield* rows(room, rr([1205, 1385, 52, 243]), '+t', 1.5, CHAIRS, 1);
  yield* rows(room, rr([1192, 1385, 243, 432]), '-t', 1.5, CHAIRS, 2);
  yield* rows(room, rr([1192, 1385, 575, 845]), '+t', 1.5, CHAIRS, 3);
  yield* rows(room, rr([860, 1148, 735, 845]), '-s', 1.6, ['#6c6f75']);
  yield* rows(room, rr([382, 553, 52, 243]), '-s', 1.5, CHAIRS, 1);
  for (const [s, t] of [[-29.4, -30.4], [-26.2, -30.4], [-23.0, -30.4], [-29.4, -25.2], [-26.2, -25.2], [-23.0, -25.2]]) {
    bake(room, 'roundTable', s, t, U);
    for (let k = 0; k < 6; k++) bake(room, 'stackChair', s + 1.0 * Math.cos(k * 1.047), t + 1.0 * Math.sin(k * 1.047), U, { rot: Math.atan2(-Math.cos(k * 1.047), -Math.sin(k * 1.047)), color: HEX[k], solid: false });
    yield;
  }
  for (const [rect, along] of [[rr([22, 213, 52, 340]), true], [rr([855, 1060, 880, 1075]), false], [rr([200, 553, 880, 1075]), false], [rr([22, 195, 845, 1075]), true], [rr([22, 213, 680, 845]), true]]) {
    const [s0, s1, t0, t1] = rect;
    for (let s = s0 + 2; s < s1 - 1.5; s += along ? 3.2 : 4.2) for (let t = t0 + 2.2; t < t1 - 1.5; t += along ? 4.2 : 3.2) {
      bake(room, 'studyTable', s, t, U, { rot: along ? Math.PI / 2 : 0 });
      room.spot('table', s, t, U);
    }
    yield;
  }

  // LIFE 2201, the 1968 ballroom: 294 seats on a flat floor, tables tiered in paired rows in five blocks facing the
  // lectern and four screens on the west wall, under the raised centre roof (Learning Spaces layout and photos).
  const [b0, b1, c0, c1] = BALLROOM;
  enclose(room, U, BALLROOM, [[ox(913), c0, 1.8], [ox(1075), c0, 1.8], [b1, oy(470), 1.8], [b1, oy(680), 1.8]], { color: C.wallBlue, h: CEIL_2201 });
  room.label(U, BALLROOM, 'Classroom 2201');
  room.hole(3, BALLROOM);
  yield;
  room.box((b0 + b1) / 2, (c0 + c1) / 2, y + CEIL_2201, b1 - b0, 0.05, c1 - c0, '#f4f4f0');
  for (const side of [c0 + 0.12, c1 - 0.12]) room.box((b0 + b1) / 2, side, y + 2.6, b1 - b0 - 0.4, CEIL_2201 - 2.8, 0.04, C.panel);
  room.box(b1 - 0.12, (c0 + c1) / 2, y + 2.6, 0.04, CEIL_2201 - 2.8, c1 - c0 - 0.4, C.panel);
  for (let t = c0 + 3; t < c1 - 1; t += 3.6) room.box((b0 + b1) / 2, t, y + CEIL_2201 - 0.03, b1 - b0 - 1, 0.04, 0.12, '#f8fbff', { mat: 'glow' });
  for (const t of [c0 + 5.5, c0 + 11, c1 - 11, c1 - 5.5]) room.box(b0 + 0.15, t, y + 1.6, 0.05, 2.0, 3.4, '#f1f3f4');
  bake(room, 'lectern', b0 + 2.0, (c0 + c1) / 2, U, { rot: Math.PI / 2 });
  room.spot('stand', b0 + 1.4, (c0 + c1) / 2, U, { heading: Math.PI / 2 });
  yield;
  const blocks = 5, bw = (c1 - c0 - 2.4) / blocks;
  for (let k = 0; k < blocks; k++) {
    const tm = c0 + 1.2 + bw * (k + 0.5);
    for (let r = 0; r < 11; r++) {
      const s = b0 + 4.2 + r * 1.2;
      if (s > b1 - 1.2) break;
      for (const o of [-1, 1]) bake(room, 'classTable', s, tm + o * 0.95, U, { rot: Math.PI / 2 });
      for (let c = -2; c <= 2; c++) bake(room, 'stackChair', s + 0.55, tm + c * 0.78, U, { rot: -Math.PI / 2, color: '#2f62b0', solid: false });
    }
    yield;
  }
  for (const t of [c0 + 6, (c0 + c1) / 2, c1 - 6]) room.light((b0 + b1) / 2, t, U, { power: 0.5, range: 14, w: 0.3, d: 0.3, drop: h - CEIL_2201 - 0.05 });

  // The central core: lifts (life-building.js), the multi-stall and all-gender washrooms 2004/2005/2007, service rooms.
  enclose(room, U, CORE, [[ox(700), oy(390), 1.2], [ox(700), oy(612), 1.4], ...LIFTS.map((t) => [SHAFT[0], t, LIFT.w, 99])], { color: '#c79f6e' });
  room.label(U, CORE, 'Services');
  yield;
  enclose(room, U, WASH, [[ox(735), oy(620), 1.2], [ox(735), oy(410), 1.2]], { color: '#f2f1ec' });
  room.label(U, WASH, 'Washrooms');
  for (let t = oy(420); t < oy(720); t += 1.5) room.box(ox(845), t, y, 0.6, 2.0, 0.05, '#c9ccd0');
  for (let t = oy(560); t < oy(720); t += 1.2) room.box(ox(760), t, y + 0.8, 0.5, 0.15, 0.45, '#ffffff');
  yield;

  // Concourse 2000: the old spine, polished concrete, linear LEDs, the hanging directional sign and the glazed wall
  // with doors up to the courtyard: raised platforms with three steps and a ramp at its north and south ends.
  const [k0, k1, q0, q1] = CONCOURSE;
  room.label(U, CONCOURSE, 'Concourse 2000');
  for (let t = q0 + 2; t < q1 - 1; t += 3.6) room.box((k0 + k1) / 2 + 2, t, y + h - 0.4, 6.5, 0.05, 0.12, '#f8fbff', { mat: 'glow' });
  for (const t of [q0 + 10, (q0 + q1) / 2 + 6, q1 - 10]) room.light((k0 + k1) / 2, t, U, { power: 0.55, range: 13, w: 0.2, d: 0.2, drop: 0.4 });
  room.box(-4.5, -12.0, y + 2.7, 1.8, 0.5, 0.05, '#1d1f22');
  for (const c of [-2.6, 2.6]) room.box(-4.5 + c * 0.25, -12.0, y + 3.2, 0.02, h - 3.2, 0.02, '#1d1f22');
  for (let i = 0; i < 6; i++) bake(room, 'benchSlat', -2.4, -10 + i * 4.5, U, { rot: Math.PI / 2 });
  yield;

  const [w0, w1, z0, z1] = COURT, P = [[oy(285), oy(350)], [oy(785), oy(847)]];
  room.wall(U, w1, z0, w1, z1, { color: C.bronze, windows: [0.1, 3.2], gaps: P.map(([a, b]) => [(a + b) / 2 - z0, 1.8]) });
  for (const [a, b] of P) {
    room.slab('platform', [w1 + 0.1, w1 + 3.0, a, b], { color: '#4a4d52', under: C.concrete, y: y + DECK });
    const mid = (a + b) / 2;
    room.ramp([w1 + 3.0, w1 + 6.5, a, mid - 0.2], y, y + DECK, '-s', { color: '#4a4d52', thick: 0.1 });
    for (let k = 0; k < 3; k++) room.box(w1 + 3.15 + k * 0.3, (mid + b) / 2 + 0.1, y, 0.3, DECK * (3 - k) / 3, b - mid - 0.2, '#4a4d52');
    room.ramps.push({ rect: [w1 + 3.0, w1 + 4.0, mid + 0.1, b], y0: y, y1: y + DECK, dir: '-s' });
    for (const t of [a, b, mid - 0.1]) room.box(w1 + 3.3, t, y + DECK, 6.4, 0.06, 0.06, C.oak);
    yield;
  }

  // The Level 2 courtyard, open to the sky over the Main roof: a deck three steps up, planting and gravel either side of
  // a diagonal path (Esri imagery), its walls in the copper-patina gradient.
  room.slab('court', COURT, { color: '#8c8b84', under: C.waffle, y: y + DECK });
  room.hole(3, COURT);
  room.cut([w0 + 0.3, w1 - 0.3, z0 + 0.3, z1 - 0.3], ROOF - 0.6, ROOF + 12);
  room.label(U, COURT, 'Level 2 courtyard');
  const bands = [C.copperLo, '#6f6a4f', C.copper, '#6f9a84', C.copperHi];
  for (const [a, b, c, d] of [[w0, z0, w1, z0], [w0, z1, w1, z1], [w0, z0, w0, z1]]) {
    room.wall(U, a, b, c, d, { color: C.copper, gaps: a === c ? [[oy(660) - z0, 1.8]] : [] });
    const len = Math.hypot(c - a, d - b), n = Math.ceil(len / 0.9);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, s = a + (c - a) * u + (b === d ? 0 : 0.12), t = b + (d - b) * u + (b === d ? (b === z0 ? 0.12 : -0.12) : 0);
      room.box(s, t, y + DECK, b === d ? len / n : 0.03, ROOF - 3.96 - DECK + 0.5, b === d ? 0.03 : len / n, bands[Math.floor(u * bands.length * 0.999)]);
    }
    yield;
  }
  const beds = [[w0 + 1, -19, z0 + 1, -5], [-24, w1 - 1, 3, z1 - 1], [w0 + 1, -22, 6, z1 - 1], [-16, w1 - 1, z0 + 1, -9]];
  for (const [s0, s1, t0, t1] of beds) {
    room.box((s0 + s1) / 2, (t0 + t1) / 2, y + DECK, s1 - s0, 0.25, t1 - t0, '#6e6a5e', { solid: true });
    room.box((s0 + s1) / 2, (t0 + t1) / 2, y + DECK + 0.25, s1 - s0 - 0.2, 0.05, t1 - t0 - 0.2, '#4f6b3a');
    for (let s = s0 + 1; s < s1 - 0.5; s += 2.2) for (let t = t0 + 1; t < t1 - 0.5; t += 2.4) room.cyl(s, t, y + DECK + 0.3, 0.45 + ((s * 7 + t * 3) % 1 + 1) % 1 * 0.3, 0.6, '#5d7f45', { seg: 7 });
    yield;
  }
  for (const [s, t] of [[-20, -9], [-14, 2], [-24, 12]]) bake(room, 'benchSlat', s, t, U, { y: DECK, rot: 0.6 });

  // Hall finishes: whitewashed plywood and aqua wainscot with charcoal tackboards; yellow braces along 2300 and 2400 and
  // in the window bays of 2202 and 2214; white roof joists over the halls; black hanging signs; linear LEDs.
  for (const [s0, s1, t0, t1] of HALLS) {
    const along = s1 - s0 > t1 - t0;
    for (let u = (along ? s0 : t0) + 1.5; u < (along ? s1 : t1) - 0.5; u += 3) {
      const [s, t] = along ? [u, (t0 + t1) / 2] : [(s0 + s1) / 2, u];
      room.box(s, t, y + h - 0.35, along ? 0.12 : s1 - s0, 0.3, along ? t1 - t0 : 0.12, '#f4f4f2');
      if (Math.round(u) % 6 < 3) room.box(s, t, y + h - 0.6, along ? 1.4 : 0.1, 0.04, along ? 0.1 : 1.4, '#f8fbff', { mat: 'glow' });
    }
    room.light((s0 + s1) / 2, (t0 + t1) / 2, U, { power: 0.3, range: 9, w: 0.1, d: 0.1, drop: 0.6 });
    yield;
  }
  for (const [s0, t0, s1, t1] of [[ox(330), oy(278), ox(330) + 3, oy(278)], [ox(470), oy(278), ox(470) + 3, oy(278)], [ox(900), oy(288), ox(900) + 3, oy(288)], [ox(1020), oy(288), ox(1020) + 3, oy(288)]]) {
    brace(room, U, s0, t0, s1, t1, 0, h - 0.4);
    room.box(s0, t0, y, 0.5, 0.04, 0.4, C.brace);
  }
  for (const [s, t0, t1] of [[EDGE.e - 0.4, oy(620), oy(700)], [EDGE.e - 0.4, oy(90), oy(170)]]) {
    brace(room, U, s, t0, s, (t0 + t1) / 2, 0.9, 2.35);
    brace(room, U, s, t1, s, (t0 + t1) / 2, 0.9, 2.35);
  }
  for (const [s0, s1, t] of [[ox(560), ox(700), oy(700)], [ox(1150), ox(1190), oy(500)]]) room.box((s0 + s1) / 2, t, y + 1.0, 0.04, 0.9, 2.4, C.aqua);
  room.box(ox(1170), oy(380), y + 1.05, 0.04, 1.0, 3.0, C.aqua);
  room.box(ox(1172), oy(380), y + 1.2, 0.04, 0.8, 2.4, C.charcoal);
  room.box(ox(240), oy(560), y, 0.04, h, 6.0, C.ply);

  return (s, t) => inside(BALLROOM, s, t) || inside(COURT, s, t) || inside(CORE, s, t);
}
