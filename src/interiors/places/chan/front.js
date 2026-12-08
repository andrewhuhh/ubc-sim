import { L1, L2, H, C, CHAN, ROOF, SEAM, SEAM_E, ovalHalf, drumRun, drumAt, outline, line, voids } from './plan.js';

// The Rotunda and the Glass Lobby (keyplans Level 1 and 2, 1997; 2019 tour; chancentre.com's architecture story). The
// Rotunda is the entrance drum: polished concrete under a deep blue star ceiling, the curved maple Ticket Office and
// Coat Check along its Crescent Road side with elevator 1 beside them, rooms 201-203 over them on Level 2 and the rest
// open to below behind the two-storey window wall. Link 110 runs from it to the lobby under the Level 2 landing 210,
// which door H reaches from Crescent Road and a straight stair climbs to. The lobby wraps the hall drum's north-west
// side behind the canted glass: an ochre carpet runner between polished concrete strips, purple benches along the
// glass, the bar on the drum side under the Level 2 bridge to the dress level, Gordon Smith's Silent Woods on the drum,
// and the stair up to the bridge. Level 2 runs on from the bridge round the drum's north end to elevator 2 and the
// Telus Studio Theatre's side.

const ROT = CHAN.rotunda, FLOOR = H.l1;
const drum = (u) => ovalHalf(CHAN.drum, u);
const round = (r, q0, q1, k) => Array.from({ length: k + 1 }, (_, i) => {
  const q = q0 + ((q1 - q0) * i) / k;
  return [ROT.u + Math.cos(q) * r, ROT.v + Math.sin(q) * r];
});
const along = (pts, fn) => { for (let i = 0; i + 1 < pts.length; i++) fn(pts[i], pts[i + 1], i); };

/** The lobby glass's v at u (the outline's grove side). */
function glassAt(ring, u) {
  let best = -Infinity;
  along([...ring, ring[0]], (a, b) => {
    if ((a[0] - u) * (b[0] - u) > 0 || a[0] === b[0]) return;
    const v = a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]);
    if (v < 0 && v > best - 1e9 && (best === -Infinity || v > best)) best = v;
  });
  return best;
}

/** A guard along plan polyline pts on level y: a glass panel on steel posts under a maple rail. */
export function* guard(P, pts, y, { color = C.rail } = {}) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    P.seg(a, b, y, y + 0.98, 0.03, C.glass, { mat: 'glass', solid: true });
    P.seg(a, b, y + 0.98, y + 1.05, 0.08, C.maple, { solid: false, ext: 0.08 });
    P.box(a[0], a[1], y, 0.06, 1.0, 0.06, color, { solid: false });
    if (i % 4 === 3) yield;
  }
}

export function* front(P) {
  const R = P.room, ring = outline(P), ceil = R.top(L2) - ROOF;

  // The Rotunda, Level 1: mats at the main doors; the Ticket Office and Coat Check, one curved maple wall on the
  // Crescent Road side with their counters in it, closing off rooms 100A-104 behind; elevator 1 by link 110.
  P.box(-50.4, -3.1, FLOOR, 3.2, 0.02, 2.0, '#3d3f42', { ang: 0.98, solid: false });
  const q0 = Math.PI * 0.36, q1 = Math.PI * 0.94, rr = 5.6, office = round(rr, q0, q1, 16);
  const counters = [[0.42, 0.56, 'TICKET OFFICE'], [0.7, 0.8, 'COATS']];
  for (let i = 0; i + 1 < office.length; i++) {
    if (i % 4 === 3) yield;
    const a = office[i], b = office[i + 1];
    const q = (q0 + ((q1 - q0) * (i + 0.5)) / 16) / Math.PI, win = counters.find(([lo, hi]) => q > lo && q < hi);
    if (!win) {
      P.seg(a, b, FLOOR, -0.3, 0.3, C.maple, { solid: true, ext: 0.12 });
      P.seg(a, b, FLOOR + 2.35, FLOOR + 2.65, 0.32, '#8c9196', { solid: false, ext: 0.12 });
      continue;
    }
    P.seg(a, b, FLOOR, FLOOR + 1.1, 0.3, C.maple, { solid: true, ext: 0.12 });
    P.seg(a, b, FLOOR + 1.1, FLOOR + 1.15, 0.5, C.mapleDark, { solid: false, ext: 0.12 });
    P.seg(a, b, FLOOR + 2.35, -0.3, 0.3, C.maple, { solid: true, ext: 0.12 });
    P.seg(a, b, FLOOR + 2.35, FLOOR + 2.65, 0.32, '#8c9196', { solid: false, ext: 0.12 });
    if (win[2] === 'TICKET OFFICE') P.seg(a, b, FLOOR + 1.15, FLOOR + 2.35, 0.02, C.glass, { mat: 'glass', solid: true, off: 0.1 });
  }
  yield;
  for (const q of [q0, q1]) {
    const a = round(rr, q, q, 1)[0], b = round(8.8, q, q, 1)[0];
    P.seg(a, b, FLOOR, -0.3, 0.2, C.concrete, { solid: true });
  }
  for (const [lo, hi, name] of counters) {
    const [u, v] = round(rr + 0.8, Math.PI * (lo + hi) / 2, Math.PI * (lo + hi) / 2, 1)[0];
    P.label(L1, u, v, name === 'COATS' ? 'Coat Check' : 'Ticket Office', 1.6);
  }
  P.lift(-36.6, 2.6, 0, [L1, L2]);
  P.label(L1, ROT.u, ROT.v - 2.5, 'Rotunda', 3);
  yield;

  // The star ceiling: pin lights scattered over the foyer's deep blue disc.
  for (let i = 0; i < 38; i++) {
    const q = i * 2.39996, r = 7.6 * Math.sqrt((i + 0.5) / 38), u = ROT.u + Math.cos(q) * r, v = ROT.v + Math.sin(q) * r * 0.98;
    if (v > 1.3 || u > -39.2) continue;
    P.box(u, v, ceil - 0.03, 0.07, 0.03, 0.07, C.star, { mat: 'glow', solid: false });
  }
  for (const [u, v] of [[-46, -3.5], [-41.5, -4]]) P.light(u, v, L2, { power: 0.5, range: 10, w: 0.3, d: 0.3, drop: ROOF });
  yield;

  // Level 2 over the Rotunda's Crescent Road side and link 110: rooms 201-203 off a walk along the open foyer, the
  // landing 210 inside door H, and the corridor along the drum's Crescent Road side (243) to doors M and L.
  const sw = [[-54, 1.5], [-40, 1.5], [-40, -1.5], [-32.4, -1.5], [-32.4, -3.2], [-30.4, -3.2], [-30.4, -1.5], [-25.5, -1.5]];
  sw.push(...drumRun(1, -26, SEAM_E[0][0]), SEAM_E[1], [10, 26], [-30, 16], [-40, 14], [-54, 8]);
  P.slab(L2, sw, { color: C.polished, under: C.ochre });
  yield;
  yield* guard(P, [[-51.9, 1.5], [-40, 1.5], [-40, -1.5], [-32.4, -1.5]], 0);
  yield* guard(P, [[-30.4, -3.2], [-30.4, -1.5], [-25.6, -1.5]], 0);
  yield* P.flight([-38.0, -2.35], [-32.4, -2.35], FLOOR, 0, 1.5, { color: C.darkConc });
  P.label(L2, -34, 2.5, '210', 2);

  // Rooms 201-203: a board-formed wall along the walk with their doors, and walls between them.
  yield* P.wall(line([-52.6, 3.4], [-38.8, 3.4]), 0, ceil, { color: C.board, open: [[-49.6, -47.6, 2, 5], [-45.4, -43.4, 2, 5], [-41.4, -39.6, 2, 5]], head: 2.2 });
  for (const u of [-46.6, -42.4]) yield* P.wall([[u, 3.4], [u, 9.4]], 0, ceil, { color: C.board });
  for (const [u, n] of [[-49.4, '202'], [-44.5, '203'], [-40.6, '201']]) P.label(L2, u, 5.6, n, 1.2);
  yield;

  // The Glass Lobby, Level 1: concrete strips along the drum and the glass, the ochre carpet runner between them.
  const run = [];
  for (let u = -27; u <= 0.6; u += 1.4) {
    const g = glassAt(ring, u);
    if (g === -Infinity) continue;
    const v0 = -(drum(u) + 2.8), v1 = g + 1.4;
    if (v0 - v1 > 1.5) run.push([u, v0, v1]);
  }
  along(run, (a, b) => {
    const m = [(a[0] + b[0]) / 2, (a[1] + a[2] + b[1] + b[2]) / 4], w = ((a[1] - a[2]) + (b[1] - b[2])) / 2;
    const ang = Math.atan2((b[1] + b[2]) / 2 - (a[1] + a[2]) / 2, b[0] - a[0]);
    P.box(m[0], m[1], FLOOR, Math.hypot(b[0] - a[0], ((b[1] + b[2]) - (a[1] + a[2])) / 2) + 0.05, 0.02, w, C.carpet, { ang, solid: false });
  });
  for (let u = -24; u <= -2; u += 5.5) {
    const g = glassAt(ring, u), g2 = glassAt(ring, u + 1);
    P.prop('lobbyBench', u, g + 0.9, L1, { face: Math.atan2(1, g - g2) });
  }
  P.label(L1, -14, -19, 'Glass Lobby', 4);
  yield;

  // The bar on the drum side under the bridge: slate fronts with maple strips, a maple back wall, round concrete
  // columns carrying the bridge's edge.
  const bar = [-9.6, -5.0], bv = (u) => -(drum(u) + 1.3);
  P.seg([bar[0], bv(bar[0])], [bar[1], bv(bar[1])], FLOOR, FLOOR + 1.08, 0.6, C.slate, { solid: true });
  P.seg([bar[0], bv(bar[0])], [bar[1], bv(bar[1])], FLOOR + 1.08, FLOOR + 1.13, 0.7, '#2a2a2c', { solid: false });
  P.seg([bar[0], bv(bar[0]) - 0.31], [bar[1], bv(bar[1]) - 0.31], FLOOR + 0.4, FLOOR + 0.48, 0.02, C.maple, { solid: false });
  P.seg([bar[0] - 0.4, -(drum(bar[0] - 0.4) + 0.06)], [bar[1] + 0.4, -(drum(bar[1] + 0.4) + 0.06)], FLOOR + 0.9, FLOOR + 2.8, 0.08, C.maple, { solid: false });
  P.seg([bar[0] - 0.4, -(drum(bar[0] - 0.4) + 0.3)], [bar[1] + 0.4, -(drum(bar[1] + 0.4) + 0.3)], FLOOR, FLOOR + 0.9, 0.5, C.maple, { solid: true });
  P.label(L1, -7.3, bv(-7.3) - 1.6, 'Bar', 1.5);
  for (const u of [-12.2, -2.4]) P.cyl(u, -(drum(u) + 2.1), FLOOR, 0.45, -0.3 - FLOOR, '#b7b5ae', { solid: true, seg: 16 });
  yield;

  // Silent Woods: Gordon Smith's black-and-white forest panels on the drum by the lobby's entrance.
  for (let k = 0; k < 4; k++) {
    const u0 = -24.8 + k * 1.15, u1 = u0 + 1.1, a = [u0, -(drum(u0) + 0.0)], b = [u1, -(drum(u1) + 0.0)];
    P.seg(a, b, FLOOR + 2.9, FLOOR + 6.9, 0.16, '#e9e7e1', { solid: false });
    for (let j = 0; j < 3; j++) {
      const f = (j + 0.5) / 3, m = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - 0.09];
      P.box(m[0], m[1], FLOOR + 3.1 + ((k * 3 + j) % 4) * 0.25, 0.08, 2.6 + (j % 2) * 0.6, 0.02, '#1c1c1c', { ang: Math.atan2(b[1] - a[1], b[0] - a[0]), solid: false });
    }
  }
  yield;

  // Level 2: the bridge along the drum from the lobby stair to the dress-level doors, running on round the drum's north
  // end past elevator 2 to the Telus block's side; open to the lobby along its edge.
  const b0 = drumAt(-1, -15.2), north = drumRun(-1, b0[0], SEAM[0][0]);
  const edge = [];
  for (let u = -2.5; u >= b0[0] - 1e-6; u -= 1.25) edge.push([u, -(drum(u) + 2.6)]);
  if (edge[edge.length - 1][0] > b0[0] + 1e-6) edge.push([b0[0], -(drum(b0[0]) + 2.6)]);
  const tel = [SEAM[1], [7.6, -23.0], [3.2, -23.4], [-2.5, -(drum(-2.5) + 2.6)]];
  P.slab(L2, [...north, ...tel, ...edge.slice(1)], { color: C.polished, under: C.ochre });
  yield;
  yield* guard(P, [[3.2, -23.4], ...edge], 0);
  const f0 = -21.0, fa = [f0, -(drum(f0) + 1.5)], fb = [b0[0], -(drum(b0[0]) + 1.5)];
  yield* P.flight(fa, fb, FLOOR, 0, 1.5, { color: C.darkConc });
  P.seg([b0[0], -(drum(b0[0]) + 2.25)], [b0[0], -(drum(b0[0]) + 2.6)], 0, 1.05, 0.06, C.rail, { solid: true });
  P.lift(7.5, -16.6, 0, [L1, L2]);
  P.label(L2, 0, -17.5, '230', 2);
  P.label(L2, 12, -17.5, '250', 2);
  yield;

  // Light: the lobby's downlights in the deck, the bridge's soffit lights, the link's.
  for (let u = -24; u <= 0; u += 4.5) {
    const g = glassAt(ring, u);
    if (g !== -Infinity) P.light(u, (g - drum(u) - 2.6) / 2, L2, { power: 0.45, range: 9, w: 0.3, d: 0.3, drop: ROOF });
  }
  for (let u = -12; u <= -2; u += 4) P.light(u, -(drum(u) + 1.3), L1, { power: 0.3, range: 6, w: 0.25, d: 0.25 });
  for (const [u, v] of [[-34, -4.5], [-29, 4], [-10, 15.4], [6, 16.6], [4, -19.5], [14, -15.5]]) P.light(u, v, L2, { power: 0.35, range: 7, w: 0.6, d: 0.6, drop: ROOF });
  P.light(-34, 0.5, L1, { power: 0.35, range: 7, w: 0.6, d: 0.6 });
  yield;

  // Open to below at Level 2: the Rotunda's foyer, link 110 with its stair, the lobby beyond the bridge.
  const v2 = (u) => (u < -2.5 ? -(drum(u) + 2.6) : u < 3.2 ? -17.6 - ((u + 2.5) * 5.8) / 5.7 : -23.4 + ((u - 3.2) * 0.4) / 4.4);
  yield* voids(P, L2, (u, v) => {
    if (u < -40) return v < 1.45;
    if (u < -25.4) return v < -1.55 && !(u > -32.45 && u < -30.35 && v > -3.25) && (u < -26 || -v > drum(u) + 0.35);
    if (v > 0 || -v < drum(u) + 0.35) return false;
    return u < b0[0] - 0.05 || (u < 7.6 && v < v2(u) - 0.05);
  }, 0.25);
}
