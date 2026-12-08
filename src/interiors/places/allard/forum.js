import { U, W, C, F, CEIL, FORUM, FACE } from './plan.js';

// The Franklin Lew Forum (101): three storeys of wood-veneer walls under a linear wood slat ceiling hung with white
// cylinder pendants, its north wall one glass curtain wall (clear with lime-green panels) onto the reflecting-pool
// courtyard with the glass doors out to it, the telescopic seats extended from their bay on the west side facing the
// east wall (the lettering, two 2 x 2 video walls, slat bands, the opening bay to Lounge 102), the red-brown wood strip
// floor with its dark tile strip at the east wall, and the south side open to the atrium street under the Level 2 and 3
// balconies (DSAI photos; Learning Spaces and Commons photos; architect's plan and section).

const ROWS = 9, RISE = 0.26, TREAD = 0.85, SOFFIT = 4.4;
/** The seat sections across the rows (w), six seats each, with the two aisles between them. */
const SECTIONS = [21.9, 26.36, 30.82], PITCH = 0.56;
const top = (k) => k * RISE;
const front = (k) => U.bay + (ROWS - k) * TREAD;

export function* forum(P, { court }) {
  const room = P.room;

  // North: the courtyard curtain wall across the Forum and Lounge 102's north end, transoms at each floor, green panels.
  P.glass(U.notch, W.glass, 29.65, W.glass, FORUM, { gaps: court ? [[court[0], 1.9]] : [] });
  for (const y of [F - 0.1, 2 * F - 0.1]) P.box((U.notch + 29.65) / 2, W.glass - 0.08, y, 29.65 - U.notch, 0.12, 0.08, C.mullion, { solid: false });
  for (const [u, y0, y1] of [[20.1, F, FORUM - 0.4], [22.0, 0.1, F - 0.2], [27.9, F, 2 * F - 0.2], [28.8, 0.1, CEIL]]) {
    P.box(u, W.glass - 0.1, y0, 0.75, y1 - y0, 0.03, C.green, { mat: 'glass', solid: false });
  }
  yield;

  // The seat bay's walls and the wood face of the floors over it, with Level 3's balcony guard.
  P.wall(U.bay, W.north, U.bay, W.bayN, { h: FORUM, color: C.cherry });
  P.wall(U.bay, W.bayN, U.notch, W.bayN, { h: FORUM, color: C.cherry });
  P.wall(U.notch, W.bayN, U.notch, W.glass, { h: FORUM, color: C.cherry });
  P.wall(U.bay, W.north, U.seats, W.north, { h: FORUM, color: C.cherry });
  P.box((U.bay + U.seats) / 2, (W.north + W.bayN) / 2, SOFFIT, U.seats - U.bay, 0.3, W.bayN - W.north, C.cherryDark, { solid: true });
  P.wall(U.seats, W.north, U.seats, W.bayN, { y: SOFFIT, h: FORUM - SOFFIT, color: C.cherry, windows: [2 * F - SOFFIT, 2 * F - SOFFIT + 1.05] });
  for (const w of [22.5, 26, 29.5, 33]) P.light(14.6, w, SOFFIT, { w: 0.3, d: 0.3, power: 0, range: 6 });
  yield;

  // South: open to the atrium street under the floors of Levels 2 and 3, faced in wood, with Level 3's balcony glass.
  P.wall(U.seats, W.north, U.forumE, W.north, { y: CEIL, h: FORUM - CEIL, color: C.cherry, windows: [2 * F - CEIL, 2 * F - CEIL + 1.05] });

  // East: the stage wall, wood veneer full height, the bay open to Lounge 102 and the stair beyond, the two video walls
  // either side of the lettering over it, slat bands, the dark tile strip at its foot.
  const bay = [26.0, 31.3];
  P.wall(U.forumE, W.north, U.forumE, W.glass, { h: FORUM, color: C.cherry, gaps: [[(bay[0] + bay[1]) / 2, bay[1] - bay[0]]] });
  const face = U.forumE - 0.1;
  for (const w of [23.4, 33.9]) {
    for (const [dw, y] of [[-0.62, 4.0], [0.62, 4.0], [-0.62, 4.72], [0.62, 4.72]]) P.box(face - 0.03, w + dw, y, 0.06, 0.7, 1.22, C.screen, { solid: false });
    P.box(face - 0.06, w, 4.0 - 0.06, 0.04, 1.56, 2.56, C.dark, { solid: false });
  }
  for (let k = 0; k < 15; k++) P.box(face - 0.02, 26.6 + k * 0.29, 4.35, 0.03, 0.34, 0.2, C.stone, { solid: false });
  P.box(face - 0.02, 28.65, 4.25, 0.02, 0.02, 4.4, C.stone, { solid: false });
  for (let k = 0; k < 18; k++) P.box(face - 0.02, 27.0 + k * 0.2, 3.85, 0.02, 0.12, 0.13, C.stone, { solid: false });
  for (const [w0, w1] of [[W.north, bay[0]], [bay[1], W.glass]]) {
    for (let k = 0; k < 6; k++) P.box(face - 0.02, (w0 + w1) / 2, 2.62 + k * 0.13, 0.04, 0.07, w1 - w0, C.slat, { solid: false });
  }
  P.box(U.forumE - 0.45, (W.north + W.glass) / 2, 0, 0.75, 0.01, W.glass - W.north - 0.2, C.slate, { solid: false });
  yield;

  // The telescopic seats, extended: nine rows rising west from the floor, carpeted risers, aisle half-steps, and six
  // seats a section across three sections facing the stage wall.
  for (let k = 1; k < ROWS; k++) {
    P.box((U.bay + front(k)) / 2 + 0.005, (W.north + W.bayN) / 2, 0, front(k) - U.bay - 0.01, top(k), W.bayN - W.north - 0.1, C.carpet, { solid: true });
    for (const w of [SECTIONS[1] - 0.55, SECTIONS[2] - 0.55]) P.box(front(k) + TREAD * 0.25, w, top(k - 1), TREAD * 0.5, RISE / 2, 1.0, '#8d9095', { solid: true });
    if (k % 2 === 0) yield;
  }
  for (let k = 0; k < ROWS; k++) {
    for (const w0 of SECTIONS) for (let i = 0; i < 6; i++) P.prop('allardSeat', front(k) - TREAD / 2 + 0.08, w0 + PITCH * (i + 0.5), FACE.e, { y: top(k) });
  }
  yield;

  // The slat ceiling, the pendants' clusters and the Forum's lights.
  for (let w = W.north + 0.15; w < W.glass - 0.1; w += 0.3) P.box((U.bay + U.forumE) / 2, w, FORUM - 0.1, U.forumE - U.bay, 0.08, 0.06, C.fir, { solid: false });
  for (const [u, w] of [[20.5, 25.0], [22.6, 30.2], [21.0, 34.5]]) {
    for (const [du, dw, y] of [[0, 0, 5.6], [0.35, 0.3, 6.0], [-0.3, 0.35, 5.8]]) {
      const [s, t] = P.at(u + du, w + dw);
      room.cyl(s, t, y, 0.11, 1.5, '#fffaf0', { mat: 'glow', seg: 10 });
      P.box(u + du, w + dw, y + 1.5, 0.01, FORUM - y - 1.6, 0.01, C.dark, { solid: false });
    }
    P.light(u, w, FORUM - 0.12, { w: 0.4, d: 0.4, power: 0.7, range: 14 });
  }
  yield;
  P.label([U.bay, U.forumE, W.north, W.glass], 'Franklin Lew Forum');
  for (const [u, w] of [[23.5, 25.0], [24.5, 29.0], [23.0, 33.0]]) P.spot('stand', u, w, FACE.w);
  for (const w of [24.0, 28.6, 33.2]) P.spot('stand', front(4) - 0.3, w, FACE.e, top(4));
}
