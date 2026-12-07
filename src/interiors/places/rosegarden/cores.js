import { POST } from '../../../world/colliders.js';
import { C, wallRun, switchback, guard, words, textWidth } from './kit.js';
import { L, LEVELS, LOBBY, LIFT, LIFT_AT, NE_STAIR, KIOSK, L5_DOOR, W_CORE, W_FLOOR } from './plan.js';

// The Rose Garden Parkade's cores. The NE core by the Chan Centre (UBC GIS main accessible entrance; OSM elevator
// 14317033091): a lobby on every level with the Dover hydraulic lift (stops 1 to 6, the sixth the glass kiosk on
// Flagpole Plaza) and a switchback stair; on Level 5 the lobby is glazed to the drive aisle ("Welcome to Chan Centre",
// photo 07), holds the pay station and opens to the Chan Centre forecourt. The west exit stair (UBC GIS "Exit" at the
// foot of the 27-step stair) climbs from Level 3 to a head house on the Rose Garden. Positions are sourced; the lobby
// plan, the stair flights and the lift shaft size are inferred.

/** Every level's ceiling (the underside of the slab over it), relative to the door level. */
export const ceil = (room, i) => (i === L.L5 ? LEVELS[L.PLAZA] - 0.25 : room.ly(i + 1)) - 0.3;

/** A pay station (T2 Luke II class: a black pedestal with a lit screen, 1.7 m) at (s, t) on level i, its screen toward (fs, ft). */
export function payStation(room, i, s, t, fs, ft) {
  const y = room.ly(i), rot = Math.atan2(-fs, -ft);
  room.box(s, t, y, 0.5, 1.7, 0.4, C.pay, { rot, solid: true });
  room.box(s + fs * 0.205, t + ft * 0.205, y + 1.2, 0.3, 0.22, 0.01, '#9fd3ff', { rot, mat: 'glow' });
  room.box(s + fs * 0.205, t + ft * 0.205, y + 0.85, 0.36, 0.2, 0.01, C.steel, { rot });
}

/** A black overhead sign with white text at (s, t), its face toward (ns, nt), hung 0.35 m under the ceiling of level i. */
export function sign(room, i, s, t, ns, nt, text, { px = 0.045, bg = C.black, fg = C.white, under = 0.35, both = true } = {}) {
  const w = textWidth(text, px) + 0.3, h = px * 5 + 0.14, y = ceil(room, i) - under - h, us = nt, ut = -ns;
  room.box(s, t, y, w, h, 0.06, bg, { rot: Math.atan2(-ut, us) });
  words(room, text, s + ns * 0.038, t + nt * 0.038, y + h / 2, us, ut, px, fg);
  if (both) words(room, text, s - ns * 0.038, t - nt * 0.038, y + h / 2, -us, -ut, px, fg);
  if (under >= 0.05) for (const k of [-1, 1]) room.box(s + us * k * (w / 2 - 0.1), t + ut * k * (w / 2 - 0.1), y + h, 0.02, under, 0.02, C.rail);
}

const NORTH = LOBBY[0] + 0.33, SOUTH = LOBBY[1] + 0.1, WEST = LOBBY[3] - 0.1;

/** The core walls that meet the perimeter end on, on level i, as [s, t0, t1] (0.2 m walls along t): the perimeter's dado breaks there. */
export const crossWalls = (i) => [
  [NORTH, -27, WEST], [SOUTH, -27, WEST],
  ...(i === L.L3 ? [[W_CORE[0] + 0.1, W_CORE[2], W_CORE[3] + 0.1], [W_CORE[1] - 0.1, W_CORE[2], W_CORE[3] + 0.1]] : []),
];

export function* cores(room) {
  const [ss0, ss1, st0, st1] = NE_STAIR;
  // Lobby walls on every parking level: its north and south walls to the east wall, its west wall on the aisle with a
  // door (glazed on Level 5, with the blue fascia and the Chan Centre sign over it).
  const north = NORTH, south = SOUTH, west = WEST, door = 6.6;
  for (let i = L.L1; i <= L.L5; i++) {
    yield;
    const top = ceil(room, i) - room.ly(i), end = i === L.L5 ? west - 0.15 : west - 0.1;
    wallRun(room, i, north, -26.75, north, end, { y1: top, sides: [1, -1], trim: [0.105, i === L.L5 ? -0.1 : 0] });
    wallRun(room, i, south, -26.75, south, end, { y1: top, sides: [1, -1], trim: [0.105, i === L.L5 ? -0.1 : 0] });
    if (i === L.L5) {
      // Aluminium storefront: glass between mullions, double doors, the blue fascia band and the black sign on it.
      const len = south - north + 0.2, a = door - north + 0.1;
      for (const [u0, u1] of [[0, a - 0.95], [a + 0.95, len]]) {
        const um = (u0 + u1) / 2;
        const g0 = Math.max(u0, 0.2), g1 = Math.min(u1, len - 0.2);
        room.box(north - 0.1 + (g0 + g1) / 2, west, room.ly(i), g1 - g0, top - 0.45, 0.04, C.glass, { mat: 'glass', solid: true });
        for (let u = u0; u <= u1 + 0.01; u += Math.max(1, (u1 - u0) / Math.round((u1 - u0) / 1.5))) room.box(north - 0.1 + u, west, room.ly(i), 0.06, top - 0.45, 0.1, C.frame);
      }
      room.box(door, west, room.ly(i) + 2.3, 1.9, top - 0.45 - 2.3, 0.1, C.frame, { solid: true });
      room.box((north + south) / 2, west + 0.025, room.ly(i) + top - 0.45, len, 0.45, 0.15, C.fascia, { solid: true });
      sign(room, i, door + 0.4, west + 0.13, 0, 1, 'WELCOME TO CHAN CENTRE', { under: 0, both: false, px: 0.05 });
      payStation(room, i, 5.4, -23.0, 0, -1);
      room.cyl(5.4, -22.2, room.ly(i), 0.08, 1.0, C.bollard, { solid: true });
    } else {
      wallRun(room, i, north - 0.1, west, south + 0.1, west, { y1: top, gaps: [[door - north + 0.1, 1.6, 2.2]], sides: [1, -1], trim: [[-0.005, -0.005], [0.195, 0.195]] });
      sign(room, i, door, west - 0.4, 0, 1, 'EXIT', { both: false });
    }
  }
  // The lift: a stainless-doored shaft in the lobby's east bay, a stop on every level and in the plaza kiosk. Below the
  // plaza its front and side walls run into the perimeter walls behind it (LIFT's far edges sit 2.5 cm inside them).
  const [ls, ls1, lt0, lt1b] = LIFT, levels = [L.L1, L.L2, L.L3, L.L4, L.L5, L.PLAZA];
  for (const i of levels) {
    yield;
    const y = room.ly(i), top = i === L.PLAZA ? 2.2 : ceil(room, i) - y;
    if (i === L.PLAZA) room.box((ls + ls1) / 2, (lt0 + lt1b) / 2, y, ls1 - ls, top, lt1b - lt0, C.core, { solid: true });
    else {
      const core = { y1: top, color: C.core, finish: null };
      wallRun(room, i, ls + 0.1, lt1b - 0.1, ls + 0.1, lt0 + 0.1, core);
      wallRun(room, i, ls + 0.3, lt1b - 0.1, ls1 - 0.1, lt1b - 0.1, core);
      room.solid((ls + ls1) / 2 + 0.1, (lt0 + lt1b) / 2 - 0.1, y, y + top, ls1 - ls - 0.2, lt1b - lt0 - 0.2, 0, POST);
    }
    room.box(ls - 0.02, (lt0 + lt1b) / 2, y, 0.04, 2.1, 1.1, C.steel);
    room.box(ls - 0.025, (lt0 + lt1b) / 2, y + 2.1, 0.05, 0.08, 1.3, C.frame);
    room.box(ls - 0.015, lt1b - 0.18, y + 1.1, 0.03, 0.18, 0.1, C.black);
  }
  room.lifts.push({ s: LIFT_AT[0], t: LIFT_AT[1], levels });
  // The kiosk's floor, a step over the plaza inside the glass (the landmark draws the glass, the posts and the roof).
  room.slab(L.PLAZA, [KIOSK[0] + 0.2, KIOSK[1] - 0.2, KIOSK[2] + 0.2, KIOSK[3] - 0.2], { color: C.concrete, under: C.concrete });

  // The NE stair: a switchback from each level to the next, rising toward +s, the first flight on the east side.
  for (let i = L.L1; i < L.L5; i++) {
    yield;
    const open = switchback(room, NE_STAIR, room.ly(i), room.ly(i + 1), '+s', 'lo', [1.4, 1.61], { key: 'ne-landing-' + i, cap: i === L.L4 ? 1.05 : 0 });
    room.hole(i + 1, open);
  }
  // On Level 5 the stair ends: a guard where the up flight would start.
  guard(room, ss0 + 1.4 + 0.05, (st0 + (st0 + st1) / 2) / 2, room.ly(L.L5), 0.1, 1.05, (st1 - st0) / 2 - 0.1, C.rail);

  yield;
  // The Level 5 doors to the Chan Centre forecourt.
  room.door(L5_DOOR.s, L5_DOOR.t, { w: L5_DOOR.w, h: L5_DOOR.h, level: L.L5, frame: false, steps: false });
  sign(room, L.L5, L5_DOOR.s, L5_DOOR.t + 0.6, 0, 1, 'EXIT', { both: false });

  // The west exit stair: from Level 3 up to the head house on the garden (W_FLOOR), in a concrete shaft through the lid.
  const [w0, w1, wt0, wt1] = W_CORE, inner = [w0 + 0.2, w1 - 0.2, wt0 + 0.2, 20.15];
  const L3 = L.L3, top = W_FLOOR, entry = w1 - 0.7, core = { y1: top, color: C.core, finish: null };
  wallRun(room, L3, w0 + 0.1, wt0 + 0.1, w1 - 0.1, wt0 + 0.1, { ...core, gaps: [[entry - w0 - 0.1, 1.0, 2.2]], finish: { color: C.dado, top: 1.2 }, sides: [-1], trim: [-0.1, -0.1] });
  wallRun(room, L3, w0 + 0.1, wt0 + 0.1, w0 + 0.1, wt1, core);
  wallRun(room, L3, w1 - 0.1, wt0 + 0.1, w1 - 0.1, wt1, core);
  wallRun(room, L3, w0 + 0.2, (inner[3] + wt1) / 2, w1 - 0.2, (inner[3] + wt1) / 2, { ...core, thick: wt1 - inner[3] });
  yield;
  const open = switchback(room, inner, 0, top, '-s', 'lo', [1.1, 1.15], { key: 'w-landing', cap: 1.05 });
  room.hole(L.L4, open);
  room.slab('w-top', [open[1], inner[1], inner[2], inner[3]], { color: C.stair, under: C.ceiling, y: top });
  room.hole(L.L4, [open[1], inner[1], inner[2], inner[3]]);
  // A guard at the head of the stairwell, over the up flight.
  guard(room, open[1] - 0.05, (inner[2] + (inner[2] + inner[3]) / 2 - 0.1) / 2, top, 0.1, 1.05, (inner[3] - inner[2]) / 2 - 0.1, C.rail);
  sign(room, L3, entry, wt0 - 0.3, 0, -1, 'EXIT', { both: false });
}
