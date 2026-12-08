import { U, W, C, F, CEIL, rect, FACE } from './plan.js';

// The atrium street (room 100) from the East Mall doors past the lifts to stair 1, and the student lounge (124) south of
// it behind the plaza doors (architect's ground floor plan: six round columns, sixteen small tables), then Lounges 102 and
// 103 east and north of the Forum and the well of the open steel stair beside the moot court.

const PANEL = 0.06;

/** A closed door leaf (cherry, in a steel frame) on the face of a wall along w (u fixed) or along u (w fixed). */
function leaf(P, u, w, alongU, side, { width = 1.0, color = C.cherryDark } = {}) {
  const du = alongU ? width : PANEL, dw = alongU ? PANEL : width, ou = alongU ? 0 : side * 0.1, ow = alongU ? side * 0.1 : 0;
  P.box(u + ou, w + ow, 0, du + (alongU ? 0.16 : 0), 2.36, dw + (alongU ? 0 : 0.16), C.steel, { solid: false });
  P.box(u + ou * 1.3, w + ow * 1.3, 0, du, 2.26, dw, color, { solid: false });
}

export function* street(P, { west, south }) {
  // East Mall doors: an aluminium storefront on the west face with the vestibule's inner glass doors 4.3 m in.
  P.glass(0.2, W.south, 0.2, W.north, CEIL, { gaps: west ? [[west[1], 2.1]] : [] });
  P.glass(U.vest, W.south, U.vest, W.north, CEIL, { gaps: [[(W.south + W.north) / 2, 1.9]] });
  P.label([0, U.vest, W.south, W.north], 'Entrance');
  yield;

  // The street's sides: the lift core and the office corridors (closed) to the north, stair 4 and the offices to the
  // south; wood-veneer panels.
  P.wall(0.2, W.north, U.lifts, W.north, { color: C.cherry });
  P.wall(0.2, W.south, U.cafe, W.south, { color: C.cherry });
  for (const u of [6.9, 8.6]) {
    P.box(u, W.north - 0.1, 0, 1.15, 2.3, 0.05, C.steel, { solid: false });
    P.box(u, W.north - 0.09, 2.3, 1.4, 0.2, 0.05, C.dark, { solid: false });
  }
  P.box(7.75, W.north - 0.1, 1.05, 0.08, 0.14, 0.03, C.dark, { solid: false });
  leaf(P, 10.9, W.north, true, -1);
  for (const u of [2.6, 10.9, 15.6]) leaf(P, u, W.south, true, 1);
  P.label([U.vest, U.east, W.south, W.north], 'Atrium');
  for (const u of [3, 9, 15, 24]) P.light(u, (W.south + W.north) / 2, CEIL, { w: 2.4, d: 0.16, power: 0.5, range: 9 });
  yield;

  // Student lounge (124): full-height glass onto the south plaza with its doors, six round concrete columns, sixteen
  // small round tables with lime chairs.
  P.glass(U.cafe, 0.3, U.east, 0.3, CEIL, { gaps: south ? [[south[0], 2.1]] : [] });
  P.wall(U.cafe, 0.3, U.cafe, W.south, { color: C.cherry });
  P.wall(U.east, 0.3, U.east, W.south, { color: C.cherry });
  P.wall(U.east, W.south, U.east, W.st1, { color: C.concrete });
  leaf(P, U.east, 19.0, false, -1, { color: C.steel });
  for (const u of [22.8, 28.7]) for (const w of [3.5, 9.6, 16.0]) {
    const [s, t] = P.at(u, w);
    P.room.cyl(s, t, 0, 0.3, CEIL, C.concrete, { solid: true, seg: 14 });
  }
  yield;
  for (const u of [24.3, 26.0, 27.6, 29.3]) {
    for (const w of [5.0, 6.9, 9.0, 10.8]) {
      P.prop('allardCafeTable', u, w, 0, { solid: true });
      P.prop('allardCafeChair', u, w - 0.55, FACE.n);
      P.prop('allardCafeChair', u, w + 0.55, FACE.s);
    }
    yield;
  }
  for (const w of [3, 8, 13]) for (const u of [23, 27.5]) P.light(u, w, CEIL, { w: 2.4, d: 0.16, power: w === 8 ? 0.5 : 0, range: 10 });
  P.label([U.cafe, U.east, 0, W.south], 'Student lounge');
  for (const [u, w] of [[21.2, 12.5], [25.2, 2.2], [29.9, 13.8]]) P.spot('stand', u, w, FACE.n);
  yield;
}

export function* lounges(P) {
  const room = P.room, top = room.H - 0.6;

  // Lounge 102: a slate strip between the Forum's east wall and the stair well, open to the street.
  for (const [u, w, r] of [[27.4, 23.2, FACE.e], [29.4, 23.2, FACE.w], [27.4, 32.6, FACE.e]]) P.prop('allardLoungeChair', u, w, r, { solid: true });
  P.label([U.forumE, U.east, W.north, W.lounge], 'Lounge');
  P.light(28.4, 27.5, CEIL, { w: 1.2, d: 0.3, power: 0.5, range: 9 });
  yield;

  // Lounge 103: the strip along the courtyard glass north to its (closed) north doors, with the ramp up to the
  // classroom doors of 104 and 105 along its east wall.
  P.glass(29.85, 38.05, 29.05, W.top3, CEIL);
  P.glass(29.05, W.top3, U.lounge3, W.top3, CEIL);
  for (const u of [30.9, 32.2]) P.box(u, W.top3 - 0.08, 0, 1.1, 2.3, 0.05, C.mullion, { solid: false });
  P.wall(U.lounge3, W.lounge, U.lounge3, W.top3, { color: C.cherry });
  leaf(P, U.lounge3, 46.0, false, -1);
  room.ramp(rect(32.7, 34.45, 35.4, 44.6), 0, 0.55, '-s', { color: C.slate });
  P.box(33.6, 45.9, 0, 1.75, 0.55, 2.6, C.slate, { solid: true });
  for (let w = 35.6; w < 47; w += 1.2) P.box(32.62, w, 0, 0.05, 1.05 + 0.55 * Math.min(1, Math.max(0, (w - 35.4) / 9.2)), 0.05, C.steel, { solid: false });
  P.box(32.62, 41.3, 0, 0.04, 0.3, 11.6, C.steel, { solid: true });
  for (const [u, w] of [[30.6, 40.0], [30.6, 42.2], [31.2, 48.6]]) P.prop('allardLoungeChair', u, w, FACE.w, { solid: true });
  P.label([28.8, U.lounge3, W.lounge, W.top3], 'Lounge');
  for (const w of [37, 44]) P.light(31.2, w, CEIL, { w: 1.2, d: 0.3, power: 0.5, range: 9 });
  yield;

  // The stair well: the open steel stair rising north from the moot court's door to its Level 2 landing (the upper
  // floors beyond stay closed), glass guards round the well on Levels 2 to 4 and the skylight over it.
  const S = { u0: 33.5, u1: 34.55, w0: 27.3, w1: 32.4 }, n = 19, run = (S.w1 - S.w0) / n;
  for (let k = 0; k < n; k++) {
    const w = S.w0 + (k + 0.5) * run, y = ((k + 1) / n) * F;
    P.box((S.u0 + S.u1) / 2, w, y - 0.05, S.u1 - S.u0 - 0.12, 0.05, run + 0.02, C.dark, { solid: true });
    for (const u of [S.u0 + 0.03, S.u1 - 0.03]) P.box(u, w, y - 0.32, 0.05, 0.3, run + 0.03, C.steel, { solid: false });
    P.box(S.u0 - 0.03, w, y, 0.03, 1.0, run + 0.01, '#cfe3ea', { mat: 'glass', solid: true });
    if (k % 3 === 0) yield;
  }
  P.box(S.u0 - 0.03, (S.w0 + S.w1) / 2, F / 2 + 1.0, 0.05, 0.05, S.w1 - S.w0, C.chrome, { rot: Math.atan2(F, S.w1 - S.w0), solid: false });
  P.box((U.east + U.block) / 2, (S.w1 + W.lounge) / 2, CEIL, U.block - U.east, 0.3, W.lounge - S.w1, C.slate, { solid: true });
  P.box(U.east + 1.2, W.lounge - 0.1, F, 1.0, 2.26, 0.05, C.cherryDark, { solid: false });
  P.label([U.east, U.block, W.st1, W.lounge], 'Stair');
  yield;

  // Round the well above the ground storey: the stair core's and the moot court's walls rise to the roof; the Level 2,
  // 3 and 4 floor edges on the lounge sides carry glass guards.
  P.wall(U.block, W.st1, U.block, W.lounge, { y: CEIL, h: top - CEIL, color: C.white });
  P.wall(U.east, W.st1, U.block, W.st1, { y: CEIL, h: top - CEIL, color: C.white });
  P.wall(U.east, W.st1, U.east, W.lounge, { y: CEIL, h: top - CEIL, color: C.white });
  P.wall(U.east, W.lounge, U.block, W.lounge, { y: CEIL, h: top - CEIL, color: C.white });
  for (const y of [2 * F, 3 * F]) {
    P.box(U.east + 0.12, (W.st1 + S.w1) / 2, y - 0.3, 0.1, 0.3, S.w1 - W.st1, C.white, { solid: false });
    P.box(U.east + 0.16, (W.st1 + S.w1) / 2, y, 0.03, 1.05, S.w1 - W.st1, '#cfe3ea', { mat: 'glass', solid: false });
    P.box(U.east + 0.16, (W.st1 + S.w1) / 2, y + 1.05, 0.05, 0.05, S.w1 - W.st1, C.chrome, { solid: false });
  }
  P.box((U.east + S.u0) / 2, S.w1 + 0.03, F, S.u0 - U.east, 1.05, 0.03, '#cfe3ea', { mat: 'glass', solid: true });
  P.box((U.east + U.block) / 2, (W.st1 + W.lounge) / 2, top - 0.05, U.block - U.east - 0.8, 0.04, W.lounge - W.st1 - 1.2, '#fffaf0', { mat: 'glow', solid: false });
  P.light((U.east + U.block) / 2, 25, top, { w: 0.5, d: 0.5, power: 0.6, range: 12 });
  yield;
}
