import { U, W, C, CEIL, FACE } from './plan.js';

// The Moot Court Room (106, Farris Hall, 77 seats, tiered, set up as a court room): six gently curved tiered rows of
// fixed tables and chairs rising south toward the back, facing the three-part bench at the north (front) end
// (architect's furnished ground floor plan). Doors: front-left from the stair well (open), front-right and rear-right to
// corridor 119 (closed). No public photo of the room was found, so its finishes follow Ladner Hall (105) next door:
// cherry veneer walls with a wood slat back wall, a white front wall, dark-topped tables, black mesh chairs.

const CX = 42.45, CW = 46.0, R0 = 21.4, PITCH = 1.3, RISE = 0.16, N = 6, U0 = U.block + 0.25, U1 = U.court - 0.25;
const pt = (r, q) => [CX + r * Math.sin(q), CW - r * Math.cos(q)];

/** Box segments along the arc of radius r0..r1 between the side walls, each turned to the arc (yields between them). */
function* arc(P, r0, r1, y, h, color, o) {
  const qmax = Math.asin((U1 - CX - 0.25) / r1), n = 7, dq = (2 * qmax) / n, rm = (r0 + r1) / 2;
  for (let j = 0; j < n; j++) {
    const q = -qmax + (j + 0.5) * dq, [u, w] = pt(rm, q);
    P.box(u, w, y, 2 * rm * Math.sin(dq / 2) + 0.04, h, r1 - r0, color, { ...o, rot: q });
  }
  yield;
}

export function* moot(P) {
  // Walls: the stair well side (front-left door), the white front wall, the corridor 119 side and the back wall.
  P.wall(U.block, W.st1, U.block, W.court, { color: C.cherry, gaps: [[26.0, 1.8]] });
  P.wall(U.block, W.court, U.block, W.lounge, { color: C.white });
  P.wall(U.block, W.court, U.court, W.court, { color: C.white });
  P.wall(U.court, W.courtS, U.court, W.court, { color: C.cherry });
  P.wall(U.east, W.courtS, U.court, W.courtS, { color: C.cherry });
  P.wall(U.east, W.st1, U.block, W.st1, { color: C.concrete });
  for (const w of [17.2, 26.4]) {
    P.box(U.court - 0.1, w, 0, 0.05, 2.36, 1.16, C.steel, { solid: false });
    P.box(U.court - 0.13, w, 0, 0.05, 2.26, 1.0, C.cherryDark, { solid: false });
  }
  for (let k = 0; k < 9; k++) P.box((U.block + U.court) / 2, W.courtS + 0.11, 0.9 + k * 0.22, U.court - U.block - 0.3, 0.1, 0.04, C.slat, { solid: false });
  yield;

  // The bench: three tables in a row before the front wall, the judges' chairs behind them.
  for (const du of [-1.5, 0, 1.5]) {
    P.box(CX + du, 26.6, 0, 1.45, 0.72, 0.62, C.cherry, { solid: true });
    P.box(CX + du, 26.6, 0.72, 1.48, 0.04, 0.66, C.dark, { solid: false });
    P.prop('allardMeshChair', CX + du, 27.4, FACE.s);
  }
  yield;

  // The tiers (each from the floor, the last to the back wall), the curved table runs at their fronts and the chairs.
  for (let k = 1; k < N; k++) yield* arc(P, R0 + PITCH * k - 0.75, k === N - 1 ? CW - W.courtS - 0.2 : R0 + PITCH * k + 0.55, 0, RISE * k, C.carpet, { solid: true });
  for (let k = 0; k < N; k++) {
    const r = R0 + PITCH * k, y = RISE * k;
    yield* arc(P, r - 0.62, r - 0.57, y, 0.72, C.cherry, { solid: true });
    yield* arc(P, r - 0.95, r - 0.52, y + 0.72, 0.04, C.dark, { solid: false });
    const q0 = -Math.asin((U1 - CX - 0.4) / r), dq = 0.95 / r;
    for (let q = q0; q <= -q0 + 1e-6; q += dq) {
      const [u, w] = pt(r + 0.02, q);
      P.prop('allardMeshChair', u, w, Math.atan2(-Math.sin(q + Math.PI / 2), -Math.cos(q + Math.PI / 2)), { y });
    }
  }
  yield;
  for (const [u, w] of [[CX - 3.5, 24.5], [CX + 3.5, 24.5], [CX, 20.0]]) P.light(u, w, CEIL, { w: 1.2, d: 0.3, power: 0.55, range: 10 });
  P.label([U.block, U.court, W.courtS, W.court], 'Moot Court Room');
  P.spot('stand', CX, 24.6, FACE.n);
}
