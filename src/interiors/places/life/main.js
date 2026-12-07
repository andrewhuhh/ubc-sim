import { bake } from '../../kits/place.js';
import { M, C, EDGE, col, row, plate, enclose, shopBay, listed } from './plan.js';
import { face } from '../../kits/shopbay.js';

// Main Level (rooms 1xxx). Zones from UBC Recreation's ARC access map (2026): the AMS Norm Theatre filling the north-west,
// the concourse on the H-G bay between the powered north and south doors, the wood-clad core with the lifts and
// accessible washroom 1002, the spin studio in the north-east, ST3 beside it, and the east doors. The food bays stand on
// the core's south face, west to east Starbucks, Booster Juice, Subway (OSM, a March 2023 walkthrough and the Bike
// Kitchen's directions: from the east doors "past the Subway and Starbucks") and Pacific Poke (UBC wayfinding: south-east).
// Finishes from Perkins&Will, Lost & Found and the walkthrough: polished concrete with inlaid round carpets, the exposed
// 1968 waffle slab, white fluted slat cladding, open-front bays, maple communal tables with mint and teal Navy chairs.
// The conversation pit's place (by the west door) and the office tenancies are inferred, not sourced.

const NORM = [EDGE.w, -19.5, EDGE.n, -4.5], NORM_LOBBY = [EDGE.w, -27.5, -4.5, -0.5];
const CONCOURSE = [-19.5, -9.75, -23.5, 26.5], LOBBY = [-9.75, -0.27, -8.5, 3.0];
const VEST_N = [-19.5, -9.75, EDGE.n, -23.5], VEST_S = [-19.5, -9.75, 26.5, EDGE.s];
const PIT = [-30.5, -20.5, 0.6, 9.6], WEST = [EDGE.w, -19.5, -0.5, 10.6];
const SW = [EDGE.w, -19.5, 10.6, EDGE.s], WELLNESS = [-27.5, -19.5, 10.6, 21.5];
const CORE = [-9.75, 20.0, -18.3, 12.5], WC = [2.0, 5.2, -5.4, 2.4];
const NORTH = [-0.27, EDGE.e, EDGE.n, -21.6], SPIN = [23.4, 37.3, -18.3, -4.4];
const BAYS = [['Starbucks', -9.6, 0.6], ['Booster Juice', 2.6, 8.6], ['Subway', 10.6, 19.8], ['Pacific Poke', 21.8, 27.6]];
const FRONT = 17.5, BACK = 12.5;
const SE = [31.7, EDGE.e, 24.0, EDGE.s];

const key = (n) => n.toLowerCase().replace(/[^a-z]/g, '');
const inside = ([s0, s1, t0, t1], s, t, pad = 0) => s > s0 - pad && s < s1 + pad && t > t0 - pad && t < t1 + pad;

function rug(room, s, t, r, color) {
  room.cyl(s, t, room.ly(M) + 0.004, r, 0.012, color, { seg: 32 });
}

function waffle(room, [s0, s1, t0, t1]) {
  const y = room.top(M) - 0.28;
  for (let s = s0 + 0.45; s < s1; s += 0.9) room.box(s, (t0 + t1) / 2, y, 0.16, 0.28, t1 - t0, C.waffle);
  for (let t = t0 + 0.45; t < t1; t += 0.9) room.box((s0 + s1) / 2, t, y, s1 - s0, 0.28, 0.16, C.waffle);
}

function pendants(room, [s0, s1, t0, t1], every = 4) {
  for (let t = t0 + every / 2; t < t1; t += every) room.box((s0 + s1) / 2, t, room.top(M) - 0.75, s1 - s0 - 1.5, 0.05, 0.1, '#f8fbff', { mat: 'glow' });
}

export function* mainLevel(room, shops) {
  const y = room.ly(M), h = room.top(M) - y;
  room.label(M, [EDGE.w, EDGE.e, EDGE.n, EDGE.s], 'Main Level');

  // The Norm Theatre (AMS; FilmSoc's ~385-400 seats, rebuilt 2017-19): screen and stage to the north, its lobby and box
  // office to the south on the west passage. Seating rake and stage depth are not sourced.
  enclose(room, M, NORM, [[-19.5, -8.0, 1.8], [-19.5, -20.0, 1.8], [-38.0, -4.5, 2.0], [-31.0, -4.5, 2.0]], { color: '#2a2224' });
  room.label(M, NORM, 'Norm Theatre');
  room.slab('stage', [EDGE.w + 0.2, -19.7, EDGE.n + 0.2, -30.0], { color: '#3a2a26', under: '#2a2224', y: y + 0.9 });
  room.box((EDGE.w - 19.5) / 2, -30.0, y, -19.7 - EDGE.w - 0.4, 0.9, 0.1, '#1d1a1b', { solid: true });
  room.box((EDGE.w - 19.5) / 2, EDGE.n + 0.3, y + 1.4, 20, h - 1.7, 0.05, '#f2f3f4');
  yield;
  for (let r = 0; r < 18; r++) {
    const t = -27.0 + r * 1.05;
    if (t > -6.5) break;
    for (let s = EDGE.w + 2.2; s < -21.0; s += 0.58) {
      if (Math.abs(s + 32.6) < 0.8) continue;
      bake(room, 'seat', s, t, M, { rot: Math.PI, color: '#7a2f3c', solid: false });
    }
    yield;
  }
  room.box((NORM[0] + NORM[1]) / 2, (NORM[2] + NORM[3]) / 2, y + 0.012, NORM[1] - NORM[0], 0.01, NORM[3] - NORM[2], '#3a2a30');
  for (const s of [-40, -26]) room.light(s, -18, M, { color: '#ffd9b0', power: 0.25, range: 10, w: 0.4, d: 0.4 });
  enclose(room, M, NORM_LOBBY, [[-36.0, -0.5, 2.0]], { color: '#2a2224' });
  room.label(M, NORM_LOBBY, 'Norm Theatre lobby');
  room.box(-41.0, -2.5, y, 3.2, 1.05, 0.7, '#3a2e2a', { solid: true });
  room.spot('counter', -41.0, -1.9, M, { heading: 0 });
  yield;

  // Vestibules at the powered north and south doors (inner doors three pairs wide).
  for (const [r, t] of [[VEST_N, VEST_N[3]], [VEST_S, VEST_S[2]]]) {
    room.wall(M, r[0], t, r[1], t, { color: C.bronze, windows: [0.1, 2.9], gaps: [[2.6, 1.6], [4.9, 1.6], [7.2, 1.6]] });
    room.label(M, r, 'Entrance');
    room.box((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, y + 0.012, r[1] - r[0] - 0.4, 0.01, r[3] - r[2] - 0.4, '#3d4246');
  }

  // Concourse (32 booths at fairs), elevator lobby and the inlaid round carpets: blue with white chairs, lime, yellow.
  room.label(M, CONCOURSE, 'Concourse');
  room.label(M, LOBBY, 'Elevators');
  yield;
  waffle(room, [CONCOURSE[0], CONCOURSE[1], -23.0, 22.5]);
  pendants(room, CONCOURSE, 4.5);
  yield;
  for (const t of [-14, 0, 14]) room.light(-14.6, t, M, { power: 0.5, range: 12, w: 0.2, d: 0.2, drop: 0.7 });
  rug(room, -14.6, -12.0, 3.2, C.blue);
  rug(room, -14.6, 9.0, 2.4, C.lime);
  rug(room, -5.2, -5.0, 2.0, '#e8c21e');
  for (let k = 0; k < 6; k++) bake(room, 'navyChair', -14.6 + 2.2 * Math.cos(k), -12 + 2.2 * Math.sin(k), M, { rot: Math.atan2(-Math.cos(k), -Math.sin(k)), color: '#f4f4f2', solid: false });
  bake(room, 'roundCafe', -14.6, -12.0, M);
  for (const [s, t, c] of [[-15.6, 8.2, C.teal], [-13.6, 9.8, C.lime], [-14.0, 7.6, '#8d949b']]) bake(room, 'pouf', s, t, M, { color: c });
  bake(room, 'tubChair', -5.2, -5.0, M, { color: '#f2cc00' });
  for (const [s, t] of [[-17.8, -2.5], [-17.8, 2.5]]) bake(room, 'cubeBench', s, t, M, { rot: Math.PI / 2 });
  bake(room, 'directory', -10.4, -20.5, M, { rot: -Math.PI / 2 });
  yield;

  // The core: lifts (life-building.js), accessible universal washroom 1002, offices behind the food bays.
  enclose(room, M, [-9.75, 20.0, -18.3, -8.5], [[-3.0, -8.5, 1.0], [8.0, -18.3, 1.0], [16.0, -18.3, 1.0]], { color: C.white });
  enclose(room, M, [5.2, 20.0, -8.5, BACK], [[5.2, 6.0, 1.0], [12.0, -8.5, 1.0]], { color: C.white });
  enclose(room, M, [-9.75, 5.2, 3.0, BACK], [[-4.0, 3.0, 1.0]], { color: C.white });
  room.label(M, [-9.75, 20.0, -18.3, -8.5], 'Student services offices');
  room.label(M, [5.2, 20.0, -8.5, BACK], 'Student services offices');
  yield;
  enclose(room, M, WC, [[3.6, -5.4, 1.0]], { color: '#c79f6e' });
  room.label(M, WC, 'Washroom 1002');
  plate(room, M, 4.6, -5.4, 0, -1, 0.3, 0.3, C.plaque);

  // Food bays on the core's south face, open fronts onto the vendor hall, each fitted by the shop system.
  const byKey = new Map(shops.map((it) => [key(it.shop.n), it]));
  yield;
  for (const [k, [name, s0, s1]] of BAYS.entries()) {
    const it = byKey.get(key(name)) || listed(name, 'fast_food', 'food', 'poke');
    shopBay(room, M, [(s0 + s1) / 2, FRONT], '+t', s1 - s0, FRONT - BACK, it, { seed: 6722 + k, height: h });
    room.light((s0 + s1) / 2, FRONT + 1.5, M, { power: 0.35, range: 8, w: 1.2, d: 1.2, drop: 0.5 });
    yield;
  }
  for (const [s, t] of [[-9.8, 15.0], [0.9, 15.0]]) room.box(s, t, y + 1.4, 0.06, 1.0, 1.0, '#00704a', { mat: 'glow' });
  room.box(1.6, FRONT, y, 2.0, h, 0.3, C.slat);
  room.label(M, [-9.75, 30.0, FRONT, 22.0], 'Food court');
  for (let s = 1.1; s < 28; s += 2.4) room.box(s, FRONT + 2.6, y + h - 0.12, 1.2, 0.03, 1.2, '#f8fbff', { mat: 'glow' });
  yield;

  // Seating: long maple communal tables along the south and east glass, benches by the murals, mint and teal Navy chairs.
  const seat = (s, t, rot) => {
    bake(room, 'communal', s, t, M, { rot });
    room.spot('table', s, t, M);
    for (const d of [-0.75, 0.75]) for (const u of [-1.2, 0, 1.2]) {
      const [cs, ct] = rot ? [s + d, t + u] : [s + u, t + d];
      bake(room, 'navyChair', cs, ct, M, { rot: rot ? (d > 0 ? -Math.PI / 2 : Math.PI / 2) : (d > 0 ? Math.PI : 0), color: [C.mint, C.teal, '#f4f4f2'][Math.abs(Math.round(cs * 3 + ct)) % 3], solid: false });
    }
  };
  for (let s = 1.5; s < 22; s += 4.6) {
    for (const t of [24.5, 28.0, 31.5]) seat(s, t, 0);
    yield;
  }
  for (let t = 2.5; t < 11; t += 3.8) {
    for (const s of [24.5, 30.0, 35.5, 41.5]) if (!(s > 37 && t < 4)) seat(s, t, 0);
    yield;
  }
  for (const s of [32.0, 38.0]) for (const t of [15.0, 19.0]) seat(s, t, 0);
  yield;
  for (const s of [3.0, 8.0, 13.0, 18.0]) bake(room, 'benchBox', s, EDGE.s - 0.6, M);
  room.label(M, [-0.27, 31.7, 22.0, EDGE.s], 'Seating');
  room.label(M, [20.0, EDGE.e, 0.42, 22.0], 'Seating');
  for (const [s, t] of [[6, 28], [16, 28], [28, 6], [38, 6], [38, 17]]) room.light(s, t, M, { power: 0.4, range: 11, w: 0.6, d: 0.6, drop: 0.5 });
  waffle(room, [-0.27, 23.4, 22.0, EDGE.s]);
  pendants(room, [20.0, EDGE.e, 0.42, 22.0], 4);
  yield;

  // Murals on the solid walls: the teal food illustration and the geometric orange and teal panel by the benches.
  const MURAL = ['#1f8fb0', '#d9534f', '#f4efe4', '#f07a2a', '#2a2e33'];
  for (let k = 0; k < 24; k++) room.box(32.0 + 0.04, 24.6 + k * 0.42, y + 0.5 + (k % 4) * 0.5, 0.03, 0.6 + (k % 3) * 0.3, 0.38, MURAL[k % MURAL.length]);

  // ARC spin studio (Main Level Studio, 45 bikes): north-east, its doors off the north corridor; the east door beyond it.
  enclose(room, M, SPIN, [[25.0, -18.3, 1.6], [35.6, -18.3, 1.6]], { color: '#e8e6e0' });
  room.label(M, SPIN, 'ARC Spin Studio');
  room.box((SPIN[0] + SPIN[1]) / 2, (SPIN[2] + SPIN[3]) / 2, y + 0.012, SPIN[1] - SPIN[0] - 0.4, 0.01, SPIN[3] - SPIN[2] - 0.4, '#c49a62');
  for (let s = SPIN[0] + 0.6; s < SPIN[1] - 0.4; s += 1.1) bake(room, 'mirror', s, SPIN[2] + 0.15, M);
  yield;
  // The class faces the mirror wall and the instructor's bike on its riser in front of it; ARC Spin
  // (activities/venues/venuedata.js SPIN) marks that bike, the instructor beside it and some of the class.
  const v = (role, s, t, ds, dt, o = {}) => room.spot('venue', s, t, M, { heading: face(room, ds, dt), y: o.y ?? 0, tag: { venue: 'spin', role, ...o } });
  const lead = [(SPIN[0] + SPIN[1]) / 2, SPIN[2] + 1.35];
  room.box(lead[0], lead[1], y, 2.0, 0.18, 1.5, '#2a2c30');
  bake(room, 'spinBike', lead[0], lead[1], M, { y: 0.18, rot: Math.PI, solid: false });
  v('bike', lead[0], lead[1], 0, 1, { y: 0.18 });
  v('coach', lead[0] + 1.5, lead[1] + 0.2, -0.4, 1);
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 9; c++) {
      const s = SPIN[0] + 1.6 + c * 1.4, t = SPIN[2] + 3.0 + r * 2.2;
      bake(room, 'spinBike', s, t, M);
      if ((r + c) % 3 === 0) room.spot('stand', s, t + 0.8, M);
      else if ((r * 9 + c) % 4 === 1) v('rider', s, t + 0.15, 0, -1);
    }
    yield;
  }
  v('sign', lead[0], SPIN[2] + 0.12, 0, 1, { y: 2.55 });
  v('area', lead[0], lead[1], 0, 1, { rect: SPIN });
  room.light((SPIN[0] + SPIN[1]) / 2, -11.0, M, { color: '#d6e4ff', power: 0.4, range: 10, w: 0.8, d: 0.8 });
  yield;

  // North band: offices off the corridor from the north doors to the east (tenants by room not sourced).
  enclose(room, M, [NORTH[0], 28.8, NORTH[2], NORTH[3]], [[2.0, NORTH[3], 1.0], [10.0, NORTH[3], 1.0], [18.0, NORTH[3], 1.0], [26.0, NORTH[3], 1.0]], { color: C.white });
  enclose(room, M, [32.8, NORTH[1], NORTH[2], NORTH[3]], [[38.0, NORTH[3], 1.0]], { color: C.white });
  for (const s of [8.0, 16.0, 24.0]) room.wall(M, s, NORTH[2], s, NORTH[3], { color: C.white });
  room.label(M, NORTH, 'Student services offices');
  room.label(M, [-9.75, EDGE.e, -21.6, -18.3], 'Corridor');
  pendants(room, [-9.75, EDGE.e, -21.6, -18.3], 3);
  yield;

  // West passage: the sunken conversation pit (two steps down, oak benches on concrete risers, the glitch carpet, coloured
  // dome pendants) facing the west door, with the "how's your day going?" string wall along its raised south walkway.
  room.label(M, WEST, 'West passage');
  room.hole(M, [PIT[0] + 0.6, PIT[1] - 0.6, PIT[2] + 0.6, PIT[3]]);
  room.hole(M, [PIT[1] - 0.6, PIT[1], PIT[3] - 2.2, PIT[3]]);
  room.slab('pit', PIT, { color: '#3e6fa8', under: C.waffle, y: y - 0.38 });
  room.label(M, PIT, 'Conversation Pit');
  for (const [s0, s1, t0, t1] of [[PIT[0], PIT[1], PIT[2], PIT[2] + 0.6], [PIT[0], PIT[0] + 0.6, PIT[2], PIT[3]], [PIT[1] - 0.6, PIT[1], PIT[2], PIT[3] - 2.2]]) {
    room.box((s0 + s1) / 2, (t0 + t1) / 2, y - 0.38, s1 - s0, 0.38, t1 - t0, C.rawConcrete, { solid: true });
    room.box((s0 + s1) / 2, (t0 + t1) / 2, y, s1 - s0 + 0.04, 0.05, t1 - t0 + 0.04, C.oak);
  }
  for (let k = 0; k < 2; k++) room.box(PIT[1] - 1.1, PIT[3] - 1.1, y - 0.38 + k * 0.19, 1.4, 0.19 * (2 - k), 2.2, C.rawConcrete);
  room.ramps.push({ rect: [PIT[1] - 1.8, PIT[1] - 0.4, PIT[3] - 2.2, PIT[3]], y0: y - 0.38, y1: y, dir: '+s' });
  for (let k = 0; k < 10; k++) bake(room, 'pouf', -28.6 + (k % 5) * 1.6, 3.2 + Math.floor(k / 5) * 3.6, M, { y: -0.38, color: [C.teal, C.lime][k % 2] });
  room.cyl(-25.5, 5.0, y - 0.38, 0.6, 0.4, '#8d949b', { seg: 16, solid: true });
  for (let k = 0; k < 9; k++) {
    const s = -27.5 + (k % 3) * 1.2, t = 4.0 + Math.floor(k / 3) * 1.2;
    room.cyl(s, t, y + h - 0.9, 0.22, 0.18, k % 3 === 2 ? C.lime : '#f2d23a');
    room.box(s, t, y + h - 0.72, 0.02, 0.72, 0.02, '#202124');
  }
  room.light(-25.5, 5.0, M, { color: '#ffe6a8', power: 0.45, range: 9, w: 0.3, d: 0.3, drop: 0.8 });
  yield;
  const GRAD = ['#1e2a4a', '#2a9fc0', '#8dc63f', '#e8d21e', '#f07a2a'];
  for (let k = 0; k < 22; k++) room.box(-30.6 + k * 0.5 + 0.25, WEST[3] - 0.08, y + 0.1, 0.5, h - 0.4, 0.03, GRAD[Math.floor(k / 22 * GRAD.length)]);
  for (let c = 0; c < 12; c++) for (let r = 0; r < 7; r++) room.box(-29.6 + c * 0.75, WEST[3] - 0.11, y + 0.9 + r * 0.32, 0.04, 0.04, 0.02, '#f4f4f2');
  room.box(-25.5, WEST[3] - 0.12, y + 3.05, 5.2, 0.32, 0.05, C.teal);
  room.box(-31.8, WEST[3] - 0.1, y, 2.4, 0.05, 0.04, '#d8d8d4');
  yield;

  // South-west block: the Wellness Centre (1400; green sign on the slat column by Starbucks, aqua jambs, glazed front)
  // and student services offices off a corridor with the figure mural, ending at the big "UBC." letters.
  enclose(room, M, WELLNESS, [[-19.5, 15.0, 2.0]], { color: C.aqua, glass: true });
  room.label(M, WELLNESS, 'Wellness Centre 1400');
  room.box(-23.5, 16.0, y + 0.012, 7.6, 0.01, 10.5, '#3f7c8c');
  room.box(-19.2, 12.2, y + 2.3, 0.06, 0.45, 1.6, '#2e8b3e');
  room.box(-19.2, 12.2, y, 0.5, h, 0.5, C.slat, { solid: true });
  plate(room, M, -19.5, 17.0, 1, 0, 0.3, 0.3, C.plaque);
  bake(room, 'reception', -21.8, 14.5, M, { rot: Math.PI / 2 });
  room.spot('counter', -22.6, 14.5, M, { heading: Math.PI / 2, tag: { shirt: '#2e8b3e', pants: '#24282c' } });
  yield;
  enclose(room, M, [-27.5, -19.5, 21.5, EDGE.s], [[-19.5, 24.0, 1.8]], { color: C.white, glass: true });
  room.label(M, [-27.5, -19.5, 21.5, EDGE.s], 'Multipurpose room');
  for (let t = 13.0; t < EDGE.s - 1; t += 6) room.wall(M, EDGE.w, t, -30.5, t, { color: C.white, gaps: [[14.0, 1.0]] });
  room.wall(M, -30.5, WEST[3], -30.5, EDGE.s, { color: C.slat, windows: [0.9, 2.6], gaps: [[3.4, 1.0], [9.4, 1.0], [15.4, 1.0], [21.4, 1.0]] });
  room.label(M, [EDGE.w, -30.5, WEST[3], EDGE.s], 'Student services offices');
  room.label(M, [-30.5, -27.5, WEST[3], EDGE.s], 'Corridor');
  yield;
  const FIG = ['#f07a2a', '#e8457b', '#f2d23a', '#1f8fb0', '#36b25a', '#1d2126'];
  for (let k = 0; k < 30; k++) room.box(-27.56, 12 + k * 0.72, y + 0.6 + ((k * 7) % 5) * 0.35, 0.03, 0.9 + ((k * 3) % 4) * 0.3, 0.5, FIG[k % FIG.length]);
  for (let k = 0; k < 3; k++) room.box(-29.0, EDGE.s - 0.1, y + 1.0, 0.7, 1.4, 0.12, k === 2 ? '#1d2126' : '#a9c94a');
  rug(room, -29.0, EDGE.s - 1.8, 1.2, C.lime);
  pendants(room, [-30.5, -27.5, WEST[3], EDGE.s], 3);

  return (s, t) => inside(NORM, s, t, 0.4) || inside(PIT, s, t, 0.6) || inside(WC, s, t, 0.4) || BAYS.some(([, s0, s1]) => s > s0 - 0.3 && s < s1 + 0.3 && t > BACK - 0.3 && t < FRONT + 0.2);
}
