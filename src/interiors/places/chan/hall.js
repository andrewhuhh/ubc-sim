import { L1, L2, H, C, CHAN, ovalHalf, arc, voids } from './plan.js';
import { face } from '../../kits/shopbay.js';

// The Chan Shun Concert Hall (rooms 141-149, 241-249; seat maps 2016, technical package 2020, 2019 tour): a stadium-
// shaped room in the oval drum with its stage at the north-east end. The stage (maple, 1.07 m over the main floor) has a
// gently curved front and a half-round upstage end walled in maple, with the choral loft's four rows of cushioned benches
// behind and above it. The main floor rakes up from the stage in rows that curve round it (orchestra, then the centre
// parterre behind a maple parapet), between side aisles that climb to the rear cross aisle; the dress circle rises
// behind that, with the dress boxes as ledges along both sides, and the upper circle and upper boxes over them. Round
// concrete columns ring the room with tall velour banners between them, under a gold-leafed oval canopy hung over the
// stage front. The upper circle and boxes stand over the low roof, so they are drawn but not walked.

// Row tops over Level 2: the choral loft's four rows (the last at the corridor behind it) and the dress circle's five.
const LOFT = [-1.2, -0.8, -0.4, 0], DRESS = [-0.7, -0.35, 0, 0.3, 0.55];
const FLOOR = H.l1, STAGE = FLOOR + 1.07, ORCH = [2.5, 0], SC = [9.5, 0], SR = 8.8, UPPER = 4.7;
const house = (u) => ovalHalf(CHAN.house, u);
const block = (u) => house(u) - 3.0;
const aisle = (u) => FLOOR + 2.2 * Math.min(1, Math.max(0, -u / 17.5));
const at = ([cu, cv], r, q) => [cu - r * Math.cos(q), r * Math.sin(q)];

/** One curved row band round centre c from radius r0 to r1, its top at y, where keep(u, v) holds: solid steps from the
 *  floor, with seats on it facing c and a maple back rail behind them when seat is given. */
function* band(P, c, r0, r1, y, keep, { color = C.darkConc, seat = null, level = L1, base = FLOOR, above = false, wall = false } = {}) {
  const dq = 1 / ((r0 + r1) / 2), solid = !above;
  for (let q = -Math.PI / 2 - 0.5; q < Math.PI / 2 + 0.5; q += dq) {
    const re = wall ? Math.min(r1, reach(c, 1, q + dq / 2) - 0.02) : r1, rm = (r0 + re) / 2, m = at(c, rm, q + dq / 2);
    if (re - r0 < 0.15 || !keep(...at(c, r0, q)) || !keep(...at(c, r0, q + dq)) || (!wall && (!keep(...m) || !keep(...at(c, r1, q + dq))))) continue;
    const ang = Math.atan2(Math.cos(q + dq / 2), Math.sin(q + dq / 2)), w = 2 * rm * Math.sin(dq / 2) + 0.06;
    yield;
    P.box(m[0], m[1], base, w, y - base, re - r0 + 0.02, color, { ang, solid, above });
    if (!seat) continue;
    const back = at(c, r0 + 0.82, q + dq / 2);
    P.box(back[0], back[1], y, w - 0.02, 0.85, 0.05, C.maple, { ang, solid, above });
    for (let k = 0; k < 2; k++) {
      const qq = q + (dq * (k + 0.5)) / 2, sp = at(c, r0 + 0.5, qq);
      if (keep(...sp)) P.prop(seat, sp[0], sp[1], level, { face: Math.atan2(c[1] - sp[1], c[0] - sp[0]), y: y - P.room.ly(level), solid: false });
    }
  }
}

/** How far from c along the row direction at q (sign s: + toward the rear, - toward the stage end) the house wall is. */
function reach(c, s, q) {
  let lo = 0, hi = 40;
  for (let i = 0; i < 30; i++) {
    const r = (lo + hi) / 2, [u, v] = at(c, s * r, q);
    if (Math.abs(v) < ovalHalf(CHAN.house, u) && Math.abs(u) < CHAN.house[0]) lo = r;
    else hi = r;
  }
  return lo;
}

/** A parapet along a row band's front edge: concrete with a maple slat band and warm sconces. */
function* parapet(P, c, r, y, keep, h = 0.9, { above = false } = {}) {
  const dq = 1.2 / r;
  for (let q = -Math.PI / 2 - 0.5; q < Math.PI / 2 + 0.5; q += dq) {
    const m = at(c, r, q + dq / 2);
    if (!keep(...m)) continue;
    yield;
    const ang = Math.atan2(Math.cos(q + dq / 2), Math.sin(q + dq / 2)), w = 2 * r * Math.sin(dq / 2) + 0.04;
    P.box(m[0], m[1], y, w, h, 0.18, '#c7c7c1', { ang, solid: !above, above });
    P.box(m[0], m[1], y + h * 0.45, w, h * 0.3, 0.22, C.maple, { ang, solid: false, above });
    const s = at(c, r - 0.11, q + dq / 2);
    P.box(s[0], s[1], y + h - 0.22, 0.12, 0.12, 0.04, C.lamp, { ang, mat: 'glow', solid: false, above });
  }
}

export function* hall(P) {
  const R = P.room, top = R.H, HOUSE = [...arc(CHAN.house, 0, Math.PI * 2, 96)];
  const inHouse = (u, v, m = 0.2) => Math.abs(v) < house(u) - m && Math.abs(u) < CHAN.house[0] - m;

  // The drum ring's corridors: Level 1 all round (with the crossover behind the stage), Level 2 the dress-level
  // corridors (242 at the rear, 241 and 243 along the sides, 244 behind the choral loft).
  for (const [q0, q1] of [[0, Math.PI], [Math.PI, Math.PI * 2]]) {
    const ring = [...arc(CHAN.drum, q0, q1, 48), ...arc(CHAN.house, q1, q0, 48)];
    P.slab(L2, ring, { color: C.polished, under: C.ochre });
    yield;
  }

  // The drum's inner wall toward the lobby, the link and back of house: board-formed concrete, with the hall's doors.
  const DOORS_L1 = [[-23.5, -21.5, -20, -5], [-5, -3, -20, -5], [-27, -24, -1.2, 1.2], [24, 27, -1.2, 1.2]];
  const DOORS_L2 = [[-27, -24, -1.2, 1.2], [-13, -11, -20, -5], [-8, -6, -20, -5], [-3, -1, 5, 20], [9, 11, 5, 20], [17, 19, 5, 20], [24, 27, -1.2, 1.2]];
  const DRUM = [...arc(CHAN.drum, 0, Math.PI * 2, 120)];
  yield* P.wall(DRUM, FLOOR, -0.3, { color: C.board, open: DOORS_L1, off: 0.2 });
  yield* P.wall(DRUM, -0.32, top, { color: C.board, open: DOORS_L2, off: 0.2, head: 2.92 });

  // The house wall: maple to the dress level, grey concrete above to the ceiling; doors at the front sides (Level 1),
  // to the dress circle and boxes and behind the choral loft (Level 2).
  const HOUSE_L1 = [[0, 2.5, -14, -9], [0, 2.5, 9, 14]];
  const HOUSE_L2 = [[-22, -20, -6, -3], [-22, -20, 3, 6], [-7, -5, -14, -9], [-7, -5, 9, 14], [20, 23, -1.2, 1.2]];
  yield* P.wall(HOUSE, FLOOR, -0.3, { color: C.maple, open: HOUSE_L1, off: -0.15 });
  yield* P.wall(HOUSE, -0.32, H.ceiling, { color: C.board, open: HOUSE_L2, off: -0.15, head: 2.92 });
  P.face(HOUSE, H.ceiling, C.ceiling, { down: true, above: true });
  yield;

  // Columns round the room, and the velour banners between them from over the dress level to near the ceiling.
  const cols = arc(CHAN.house, 0, Math.PI * 2, 22, -0.55).slice(0, 22);
  for (let i = 0; i < cols.length; i++) {
    const [u, v] = cols[i];
    if (u > 4 && Math.abs(v) < 11) continue;
    yield;
    P.cyl(u, v, FLOOR, 0.3, H.ceiling - FLOOR, C.column, { solid: true, seg: 14 });
    const [u2, v2] = cols[(i + 1) % cols.length];
    if (u > 4 && u2 > 4) continue;
    const a = [u + (u2 - u) * 0.12, v + (v2 - v) * 0.12], b = [u + (u2 - u) * 0.88, v + (v2 - v) * 0.88];
    P.seg(a, b, top + 0.2, H.ceiling - 1.5, 0.05, C.banner, { off: -0.3, above: true });
  }
  yield;

  // The stage: maple, its front a gentle curve, stepping out to the house wall at the sides (the doors to the wings),
  // its upstage half round walled in maple up to the choral loft's front row.
  const stage = [[0.5, 8.8], [0.15, 4.5], [0, 0], [0.15, -4.5], [0.5, -8.8], [3, -8.8], [3, -12.3], [11, -11.9]];
  for (let i = 0; i <= 20; i++) stage.push(at(SC, -SR, Math.PI * 0.44 - (i / 20) * Math.PI * 0.88));
  stage.push([11, 11.9], [3, 12.3], [3, 8.8]);
  P.slab(L1, stage, { y: STAGE, color: C.stageFloor, under: C.black });
  yield;
  for (let i = 0; i < stage.length; i++) {
    const a = stage[i], b = stage[(i + 1) % stage.length];
    if (a[0] > 3.1 && b[0] > 3.1 && Math.abs(a[1]) < 11.5) continue;
    P.seg(a, b, FLOOR, STAGE - 0.01, 0.12, C.maple, { off: 0.06, solid: true });
    if (i % 6 === 5) yield;
  }
  yield;
  for (let i = 0; i < 24; i++) {
    const q0 = -Math.PI * 0.44 + (i / 24) * Math.PI * 0.88, q1 = q0 + (Math.PI * 0.88) / 24;
    P.seg(at(SC, -SR - 0.1, q0), at(SC, -SR - 0.1, q1), STAGE, -0.1, 0.18, i % 2 ? C.maple : C.mapleDark, { solid: true, ext: 0.05 });
    if (i % 6 === 5) yield;
  }
  for (const side of [-1, 1]) {
    yield* P.flight([-0.2, side * 10.6], [1.8, side * 10.6], FLOOR, STAGE, 1.2, { color: C.maple, rails: [] });
    P.box(2.4, side * 10.6, FLOOR, 1.2, STAGE - FLOOR, 1.2, C.maple, { solid: true });
  }
  R.label(L1, (() => { const [s, t] = P.p(9, 0); return [s - 4, s + 4, t - 1, t + 1]; })(), 'Stage');
  yield;

  // A rehearsal set-up: the conductor's podium and stand downstage facing the loft. UBC Choirs
  // (activities/venues/venuedata.js CHOIR) marks the podium, the director beside it, singers on the loft, the banner over
  // the loft's top row and the stage as the room the rehearsal is heard in.
  const mark = (role, [u, v], [du, dv], y, o = {}) => {
    const [s, t] = P.p(u, v);
    P.room.spot('venue', s, t, L1, { heading: face(P.room, P.eu[0] * du + P.ev[0] * dv, P.eu[1] * du + P.ev[1] * dv), y, tag: { venue: 'choir', role, ...o } });
  };
  const POD = [3.4, 0], lift = STAGE - FLOOR + 0.2;
  P.box(POD[0], POD[1], STAGE, 0.9, 0.2, 0.9, C.mapleDark, { solid: true });
  P.box(POD[0] + 0.6, POD[1], STAGE + 0.2, 0.04, 0.95, 0.04, C.black);
  P.box(POD[0] + 0.6, POD[1], STAGE + 1.15, 0.36, 0.03, 0.5, C.black, { ang: Math.PI / 2 });
  mark('podium', POD, [1, 0], lift);
  mark('coach', [POD[0] + 0.6, -1.7], [1, 0.4], STAGE - FLOOR);
  mark('sign', at(SC, -12.7, 0), [-1, 0], LOFT[3] + 2.6 - (STAGE + 0.2));
  const box = [[-2, -12.5], [-2, 12.5], [22.5, -12.5], [22.5, 12.5]].map(([u, v]) => P.p(u, v));
  mark('area', POD, [1, 0], lift, { rect: [Math.min(...box.map((p) => p[0])), Math.max(...box.map((p) => p[0])), Math.min(...box.map((p) => p[1])), Math.max(...box.map((p) => p[1]))] });
  yield;

  // The choral loft: four curved rows of plum-cushioned benches behind the stage, reached from corridor 244.
  const loft = (u, v) => Math.abs(v) < house(u) - 0.3 && u < CHAN.house[0] - 0.3;
  for (let j = 0; j < LOFT.length; j++) {
    const y = LOFT[j], r0 = SR + 0.3 + j * 0.68;
    const dq = 1 / (r0 + 0.34);
    for (let q = -1.36; q < 1.36; q += dq) {
      const r1 = Math.min(j === 3 ? 13 : r0 + 0.68, reach(SC, -1, q + dq / 2) - 0.02), m = at(SC, -(r0 + r1) / 2, q + dq / 2);
      if (r1 - r0 < 0.15 || !loft(...at(SC, -r0, q)) || !loft(...at(SC, -r0, q + dq))) continue;
      yield;
      const ang = Math.atan2(Math.cos(q + dq / 2), Math.sin(q + dq / 2));
      P.box(m[0], m[1], FLOOR, 2 * ((r0 + r1) / 2) * Math.sin(dq / 2) + 0.06, y - FLOOR, r1 - r0 + (j === 3 ? 0 : 0.02), C.darkConc, { ang, solid: true });
      if ((Math.round(q / dq) & 1) === 0) {
        const b = at(SC, -(r0 + 0.3), q + dq / 2);
        P.prop('chanBench', b[0], b[1], L1, { face: Math.atan2(-b[1], SC[0] - b[0]), y: y - FLOOR });
        if (j < 3 && (Math.round(q / dq) + j * 2) % 6 === 0) {
          const m = at(SC, -(r0 + 0.58), q + dq / 2);
          mark('singer', m, [SC[0] - m[0], -m[1]], y - FLOOR);
        }
      }
    }
  }

  // The main floor: orchestra rows A-N rising 0.14 m a row round the stage, then the centre parterre behind its maple
  // parapet, a rear cross aisle, and the side aisles climbing along the house walls to it.
  const seating = (u, v) => u < 0.2 && Math.abs(v) < block(u) && inHouse(u, v, 0.4);
  for (let k = 1; k <= 10; k++) yield* band(P, ORCH, 4.5 + (k - 0.5) * 0.92, 4.5 + (k + 0.5) * 0.92, FLOOR + 0.14 * k, seating, { seat: 'chanSeat' });
  yield* parapet(P, ORCH, 14.6, FLOOR + 1.4, seating, 0.8);
  for (let k = 0; k < 4; k++) yield* band(P, ORCH, 14.7 + k * 0.92, 15.62 + k * 0.92, FLOOR + 1.5 + k * 0.2, seating, { seat: 'chanSeat' });
  yield* band(P, ORCH, 18.38, 19.6, FLOOR + 2.2, (u, v) => inHouse(u, v, 0.15));
  for (let u = 0.5; u > -19; u -= 1) {
    for (const side of [-1, 1]) {
      const m = u - 0.5, v0 = block(m), v1 = house(m) - 0.15, y = aisle(m);
      if (Math.hypot(ORCH[0] - m, (v0 + v1) / 2) > 19.6 || v1 - v0 < 0.4 || y <= FLOOR + 0.01) continue;
      P.box(m, side * (v0 + v1) / 2, FLOOR, 1.02, y - FLOOR, v1 - v0 + 0.1, C.darkConc, { solid: true });
    }
    yield;
  }
  const rowY = (r) => (r < 4.96 ? FLOOR : r < 14.6 ? FLOOR + 0.14 * Math.min(10, Math.round((r - 4.5) / 0.92)) : r < 18.38 ? FLOOR + 1.5 + 0.2 * Math.min(3, Math.floor((r - 14.7) / 0.92)) : FLOOR + 2.2);
  for (const side of [-1, 1]) {
    for (let u = 0; u > -18; u -= 1) {
      const a = [u, side * block(u)], b = [u - 1, side * block(u - 1)], r = Math.hypot(ORCH[0] - u + 0.5, (a[1] + b[1]) / 2);
      if (r > 18.3) break;
      P.seg(a, b, FLOOR, Math.max(aisle(u - 0.5), rowY(r)) + 0.9, 0.16, C.maple, { solid: true, ext: 0.05 });
      if (u % 4 === 0) yield;
    }
  }
  R.label(L1, (() => { const [s, t] = P.p(-8, 0); return [s - 5, s + 5, t - 1, t + 1]; })(), 'Chan Shun Concert Hall');

  // The dress circle behind and over the cross aisle, entered from corridor 242 at its back row (Level 2).
  const dress = (u, v) => inHouse(u, v, 0.2) && u < -12;
  yield* parapet(P, ORCH, 19.7, DRESS[0] - 0.25, dress, 1.0);
  for (let k = 0; k < 5; k++) yield* band(P, ORCH, 19.9 + k * 0.92, k === 4 ? 25 : 20.82 + k * 0.92, DRESS[k], dress, { seat: k < 4 ? 'chanSeat' : null, level: L2, wall: k === 4 });

  // The dress boxes: ledges along both side walls at Level 2 with loose maple chairs.
  for (const side of [-1, 1]) {
    const ledge = [];
    for (let u = -12; u <= 0.01; u += 1) ledge.push([u, side * (house(u) + 0.05)]);
    for (let u = 0; u >= -12; u -= 1) ledge.push([u, side * (house(u) - 1.7)]);
    P.slab('boxes', side > 0 ? ledge : ledge.reverse(), { y: 0.5, color: C.polished, under: C.maple });
    for (let u = -12; u < 0; u += 1) {
      yield;
      const a = [u, side * (house(u) - 1.7)], b = [u + 1, side * (house(u + 1) - 1.7)];
      P.seg(a, b, 0.5, 1.5, 0.14, '#c7c7c1', { solid: true, ext: 0.04 });
      P.seg(a, b, 0.9, 1.2, 0.18, C.maple, { solid: false });
      if (u % 2 === 0) P.prop('chanChair', u + 0.5, side * (house(u + 0.5) - 1.0), L2, { face: Math.atan2(-side, 0.35), y: 0.5 });
    }
  }

  // Over the low roof: the upper circle and the upper boxes, drawn only.
  const upper = (u, v) => inHouse(u, v, 0.2) && u < -14.5;
  yield* parapet(P, ORCH, 20.2, UPPER - 0.1, upper, 1.0, { above: true });
  for (let k = 0; k < 4; k++) yield* band(P, ORCH, 20.4 + k * 0.92, k === 3 ? 25 : 21.32 + k * 0.92, UPPER + 0.3 * k, upper, { seat: 'chanSeat', level: L2, base: top + 0.05, above: true });
  for (const side of [-1, 1]) {
    for (let u = -14; u < 4; u += 1) {
      yield;
      const a = [u, side * (house(u) - 1.4)], b = [u + 1, side * (house(u + 1) - 1.4)], m = [u + 0.5, side * (house(u + 0.5) - 0.75)];
      P.box(m[0], m[1], UPPER - 0.25, 1.05, 0.25, 1.3, '#c7c7c1', { above: true, solid: false, ang: Math.atan2(b[1] - a[1], 1) });
      P.seg(a, b, UPPER, UPPER + 0.95, 0.14, '#c7c7c1', { above: true, solid: false, ext: 0.04 });
      P.seg(a, b, UPPER + 0.4, UPPER + 0.7, 0.18, C.maple, { above: true, solid: false });
      if (u % 2 === 0) P.prop('chanChair', m[0], m[1], L2, { face: Math.atan2(-side, 0.35), y: UPPER, solid: false });
    }
  }

  // The canopy: a gold-leafed oval disc hung over the stage front, rings of lamps and a ring chandelier under it, ribs
  // radiating to its dark steel rim; cables to the ceiling.
  const CAN = { u: 4.5, a: 7.6, b: 6.1, y: 9.8 }, rim = arc([CAN.a, CAN.b, 2], 0, Math.PI * 2, 40).map(([u, v]) => [u + CAN.u, v]);
  P.face(rim, CAN.y, C.gold, { down: true, above: true });
  P.face(rim, CAN.y + 0.6, '#2a2a2c', { above: true });
  yield;
  for (let i = 0; i < 40; i++) {
    P.seg(rim[i], rim[i + 1], CAN.y, CAN.y + 0.6, 0.12, '#2a2a2c', { above: true, solid: false, ext: 0.1 });
    if (i % 8 === 7) yield;
  }
  for (const [f, n] of [[0.48, 20], [0.8, 32]]) {
    for (let i = 0; i < n; i++) {
      const q = (i / n) * Math.PI * 2;
      P.box(CAN.u + Math.cos(q) * CAN.a * f, Math.sin(q) * CAN.b * f, CAN.y - 0.12, 0.16, 0.12, 0.16, C.lamp, { mat: 'glow', above: true, solid: false });
      if (i % 8 === 7) yield;
    }
    yield;
  }
  for (let i = 0; i < 24; i++) {
    const q = (i / 24) * Math.PI * 2, a = [CAN.u + Math.cos(q) * CAN.a * 0.2, Math.sin(q) * CAN.b * 0.2], b = [CAN.u + Math.cos(q) * CAN.a * 0.96, Math.sin(q) * CAN.b * 0.96];
    P.seg(a, b, CAN.y - 0.08, CAN.y, 0.08, '#a57a30', { above: true, solid: false });
    if (i % 8 === 7) yield;
  }
  for (let i = 0; i < 14; i++) {
    const q = (i / 14) * Math.PI * 2;
    P.box(CAN.u + Math.cos(q) * 1.3, Math.sin(q) * 1.3, CAN.y - 1.0, 0.14, 0.9, 0.14, C.lamp, { mat: 'glow', above: true, solid: false });
  }
  yield;
  for (const [du, dv] of [[-5, -3.5], [-5, 3.5], [5, -3.5], [5, 3.5], [0, 5], [0, -5]]) P.box(CAN.u + du, dv, CAN.y + 0.6, 0.04, H.ceiling - CAN.y - 0.6, 0.04, '#d0d2d4', { above: true, solid: false });
  yield;

  // Light: warm pools over the stage and the rows (emitters under the low roof), the lobby-side corridors' ceiling lights.
  for (const [u, v] of [[6, 0], [12, 0], [-4, -5], [-4, 5], [-12, 0], [-17, -6], [-17, 6]]) P.light(u, v, L2, { power: 0.8, range: 14, w: 0.05, d: 0.05 });
  for (const [u, v] of arc(CHAN.drum, 0, Math.PI * 2, 12, -1.6).slice(0, 12)) P.light(u, v, L1, { power: 0.35, range: 6, w: 0.6, d: 0.6 });
  for (const [u, v] of [[-8, 0], [-3, -5], [-3, 5], [5, -9]]) P.spot('seat', u, v, L1);
  yield;

  // The room's volume is open at Level 2 (its floor is the rows below), but for the dress boxes' ledges, the dress
  // circle's top rows and the choral loft's.
  yield* voids(P, L2, (u, v) => inHouse(u, v, 0.02) && Math.abs(Math.hypot(u - ORCH[0], v) - 22.2) > 0.48 && !(Math.hypot(u - SC[0], v) > 11.12 && Math.abs(Math.atan2(-v, u - SC[0])) < 1.38)
    && !(u > -12.6 && u < 0.6 && Math.abs(v) > house(u) - 1.8), 0.25);
}
