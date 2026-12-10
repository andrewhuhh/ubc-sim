import { LL, L1, C, X, Y, inRect, enclose, sign, wall } from './plan.js';
import { KNOLL } from './atrium.js';
import { shopBay, listed } from '../../kits/shopbay.js';

// Lower Level (rooms LL1xx-LL6xx). The permit plan A200B with the AMS directory (2022), amenities map (2023) and the 2025
// Clubs Fair map for today's tenants: the crescent Pit under the Knoll steps along the west, the Lower Agora's food-court
// seating in the middle, the outlet row LL301-LL306 on the east wall, Grand Noodle Emporium and El Cartel at the north-west
// beside the Commons Lounge, the VOC clubroom at the north end, CiTR in the south-west and plant rooms to the south.

/** Outlet fronts face the agora (+t) along this line; their backs reach the service corridor at BACK. */
const FRONT = -8.6, BACK = -21;
/** [name key, s0, s1]: LL301 INS Market, LL302 Campus Vision, LL303 Freshslice (Aug 2024, after The Soup Market), LL304-305
 *  The Delly, LL306 BBQ.Chicken (AMS approved "next to the Delly", building out Nov 2025; its opening is not confirmed). */
const ROW = [['internationalnewsmarket', X(31), X(37.5)], ['campusvision', X(37.5), X(44.5)], ['freshslicepizza', X(44.5), X(51)], ['thedelly', X(51), X(60)], ['bbqchicken', X(60), X(65)]];
const LISTED = { thedelly: ['The Delly', 'fast_food', 'food', 'deli'], bbqchicken: ['bbq.chicken', 'restaurant', 'food', 'korean'] };
/** The Pit (LL101): its straight north wall, then the arc under the Knoll steps where they clear 2.7 m. */
export const PIT = { s0: -44.6, s1: 2, t0: 11.1, t1: 23.6, r: 92.2 };

const key = (n) => n.toLowerCase().replace(/[^a-z0-9]/g, '');

export function* lowerLevel(room, shops, seed) {
  const y = room.ly(LL), h = room.top(LL) - y, find = (k) => shops.find((it) => key(it.shop.n).startsWith(k)) || (LISTED[k] ? listed(...LISTED[k]) : null);
  room.label(LL, [-17, 15, -8, 2], 'Lower Agora');

  // The outlet row, then the washrooms, Exit Stair 2's core (cores.js), LL401 (the former Shapecut salon, vacant) and the plant rooms.
  for (const [i, [k, s0, s1]] of ROW.entries()) {
    const it = find(k);
    if (it) shopBay(room, LL, [(s0 + s1) / 2, FRONT], '+t', s1 - s0, FRONT - BACK, it, { seed: seed + i, height: 3.4 });
    yield;
  }
  enclose(room, LL, [X(65), X(72.5), BACK, FRONT], [[X(68.7), FRONT, 1.6]]);
  room.label(LL, [X(65), X(72.5), BACK, FRONT], 'Washrooms');
  enclose(room, LL, [X(78), X(86), BACK, FRONT], [], { glass: true, color: C.charcoal });
  room.label(LL, [X(78), X(86), BACK, FRONT], 'LL401');
  yield;
  enclose(room, LL, [X(86), 44.6, -23.6, FRONT], [], { color: C.concrete });
  room.label(LL, [X(86), 44.6, -23.6, FRONT], 'Mechanical');
  room.box((-34 + X(31)) / 2, (BACK - 23.6) / 2, y, X(86) - -34, h, 0.2, C.wall, { solid: true });
  yield;

  // North end: the VOC clubroom (LL201) by Grand Noodle, and the lounge and storage behind the north core.
  enclose(room, LL, [-44.6, -38, -17, -9], [[-38, -12, 1.2]]);
  room.label(LL, [-44.6, -38, -17, -9], 'VOC clubroom');
  sign(room, LL, -37.9, -12, 1, 0, 2.4, C.blue);
  enclose(room, LL, [-44.6, -34, -23.6, -17], [], { color: C.concrete });
  yield;

  // North-west: Grand Noodle Emporium (LL105, AMS pan-Asian), El Cartel (LL104, since Sept 2024), the Commons Lounge
  // and Clubs Resource Centre (LL102) between them and the Pit.
  const noodle = find('grandnoodleemporium'), cartel = find('elcartel');
  if (noodle) shopBay(room, LL, [X(10.5), (Y(31) + Y(41.5)) / 2], '+s', Y(41.5) - Y(31), X(10.5) + 44.6, noodle, { seed: seed + 10, height: 3.4 });
  yield;
  if (cartel) shopBay(room, LL, [-31, 6.7], '+s', 7, 6, cartel, { seed: seed + 11, height: 3.4 });
  yield;
  enclose(room, LL, [-30.6, -24, 3.2, 10.4], [[-24, 6.8, 1.6]], { glass: true, color: C.woodLight });
  room.label(LL, [-30.6, -24, 3.2, 10.4], 'Commons Lounge');
  for (const [s, t] of [[-28.5, 5], [-26, 5], [-28.5, 8.5], [-26, 8.5]]) room.prop('nestBooth', s, t, LL, { color: C.orange, rot: Math.PI / 2 });

  yield;
  yield* pit(room, shops.find((it) => key(it.shop.n) === 'thepit'));

  // CiTR 101.9 FM and Discorder (LL500-LL515): studios round a lounge, its glass booth facing the agora.
  const citr = [X(74), X(84), Y(35), Y(55.5)];
  enclose(room, LL, citr, [[citr[0], 6, 1.6]], { glass: true, color: C.charcoal });
  for (const [s0, s1, t0, t1] of [[citr[0] + 0.3, citr[0] + 4, 9, 13], [citr[0] + 0.3, citr[0] + 4, 14, 18]]) enclose(room, LL, [s0, s1, t0, t1], [[s1, (t0 + t1) / 2, 0.9]], { glass: true, color: C.slate });
  room.box(citr[0] + 2, 11, y, 1.6, 0.8, 0.7, C.charcoal, { solid: true });
  room.label(LL, citr, 'CiTR 101.9 FM');
  yield;
  enclose(room, LL, [X(86), 45.2, Y(36), 27.2], [], { color: C.concrete });
  room.label(LL, [X(86), 45.2, Y(36), 27.2], 'Main electrical');
  enclose(room, LL, [citr[1], X(86), citr[3], 27.2], [], { color: C.concrete });
  yield;

  // Food-court seating on the Lower Agora: grey tables with red-orange and charcoal chairs.
  const r = room.rand;
  for (let s = -15; s <= 13; s += 3.4) {
    for (let t = -6.6; t <= 1.4; t += 2.9) {
      if (t > KNOLL.ct + Math.sqrt(KNOLL.rb ** 2 - s * s) - 1.6) continue;
      if ([[-15.5, 3.0], [-6.0, 3.3], [-11.0, 9.6]].some(([a, b]) => Math.hypot(s - a, t - b) < 1.6)) continue;
      if ([X(41.9), X(50.9), X(59.9), X(32.9)].some((c) => Math.abs(s - c) < 1.3 && Math.abs(t - Y(29.2)) < 1.4)) continue;
      const rot = r() < 0.5 ? 0 : Math.PI / 2;
      room.prop('nestTable', s, t, LL, { rot });
      for (const [ds, dt, a] of [[0, 0.65, Math.PI], [0, -0.65, 0]]) {
        const [cs, ct] = rot ? [s + dt, t + ds] : [s + ds, t + dt];
        room.prop('nestChair', cs, ct, LL, { rot: a + rot + (r() - 0.5) * 0.4, color: [C.red, C.orange, C.charcoal][Math.min(2, Math.floor(r() * 2.6))], solid: false });
        if (r() < 0.3) room.spot('seat', cs, ct, LL, { heading: a + rot });
      }
    }
    yield;
  }
  for (let s = -14; s <= 12; s += 6.5) for (const t of [-6, 0]) room.light(s, t, LL, { power: (s + 14) % 13 ? 0 : 0.4, range: 10, w: 0.6, d: 0.6, color: '#fff1d6' });
}

/** The Pit (LL101): a crescent pub under the Knoll steps with the main bar, stage and satellite bar on its west wall. */
function* pit(room, it) {
  const P = PIT, y = room.ly(LL), K = KNOLL, arc = (s) => K.ct + Math.sqrt(P.r * P.r - s * s);
  room.slab(LL, [P.s0, P.s1, P.t0, P.t1], { color: C.pitFloor, under: C.pit, y: y + 0.01 });
  wall(room, LL, -37.8, P.t0, -18, P.t0, { color: C.pit, gaps: [[2.4, 3.0]] });
  wall(room, LL, -18, P.t0, K.s0, arc(K.s0), { color: C.pit, gaps: [[2.0, 3.0]] });
  const under = ((P.r - K.rb) / (K.rt - K.rb)) * (room.ly(L1) - y) - 0.5;
  yield;
  for (let s = K.s0; s < K.s1 - 0.01; s += 2) wall(room, LL, s, arc(s), s + 2, arc(s + 2), { color: s + 1 < P.s1 ? C.pit : C.concrete, h: under });
  yield;
  const lift = room.ly(L1) - y, tierAt = (t) => ((Math.hypot(P.s1 - K.cs, t - K.ct) - K.rb) / (K.rt - K.rb)) * lift - 0.45;
  let t = arc(P.s1);
  for (const end = K.ct + Math.sqrt(K.rt * K.rt - P.s1 * P.s1); t < end && t < P.t1; t += 1) wall(room, LL, P.s1, t, P.s1, Math.min(P.t1, t + 1), { color: C.pit, h: tierAt(t) });
  wall(room, LL, P.s1, t, P.s1, P.t1, { color: C.pit });
  yield;
  const bar = [X(24.5), X(34.5)], sat = [X(45.5), X(50)];
  room.box((bar[0] + bar[1]) / 2, 21.4, y, bar[1] - bar[0], 1.1, 0.8, '#5a3a2a', { solid: true });
  room.box((bar[0] + bar[1]) / 2, 23.4, y + 1.0, bar[1] - bar[0], 2.0, 0.08, '#3b8fd1', { mat: 'glow' });
  room.box((sat[0] + sat[1]) / 2, 21.6, y, sat[1] - sat[0], 1.1, 0.7, '#5a3a2a', { solid: true });
  room.slab('pitStage', [X(34.5), X(40.5), 20.3, 23.6], { color: '#2f2b29', under: C.pit, y: y + 0.6 });
  room.box((X(34.5) + X(40.5)) / 2, 20.3, y, X(40.5) - X(34.5), 0.6, 0.08, '#1d1a1b', { solid: true });
  if (it) room.spot('counter', (bar[0] + bar[1]) / 2, 22.4, LL, { heading: 0, tag: { shirt: it.look.fascia, pants: '#24282c', name: it.shop.n, room: 'pub' } });
  for (let k = 0; k < 4; k++) room.light(-38 + k * 9, 17, LL, { power: 0.25, color: '#ff9a5a', range: 8, w: 0.4, d: 0.4 });
  for (const [s, t] of [[-42, 15], [-42, 19], [-30, 21], [-27.5, 21]]) room.prop('nestBooth', s, t, LL, { color: C.red, rot: Math.PI });
  room.box(-13.4, 10.6, y, 1.2, 2.1, 0.9, C.charcoal, { solid: true });
  room.label(LL, [P.s0, P.s1, P.t0, P.t1], 'The Pit');
}
