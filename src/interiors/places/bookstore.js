import { override } from '../templates.js';
import { indoorShops } from '../types/shops.js';
import { SLAB, ringWalls } from '../room.js';
import { K, H, P, C, LOW, MAIN, MEZZ, LEVELS } from './bookstore/plan.js';
import { mainLevel } from './bookstore/main.js';
import { lowerLevel } from './bookstore/lower.js';
import { mezzanine } from './bookstore/mezz.js';

// UBC Bookstore, 6200 University Boulevard: the 1983 store (Zoltan Kiss) half a level below grade, and OMB's 2014
// addition along University Boulevard and down East Mall: the double-height lobby of UBC apparel, the Starbucks and the
// Corner Store behind the set-back shopfront, the wide stair down to the old sales floor and the mezzanine over the
// arcade. Laid out from OMB's 2012 development permit set and as-built plans (landmarks/bookstoredata.js; sources per
// space in the Mapper drive, handoffs/UBCS-327/bookstore).

override({ id: K.id }, function* (room, entry) {
  room.levels = LEVELS.slice();
  room.names = ['Lower Level', 'Main Level', 'Mezzanine'];

  // Entrances (A002, A101, OMB as-built): the main entry's two pairs of doors on East Mall, the lobby and Starbucks
  // doors on University Boulevard under the canopy, the door by stair B, and the Corner Store's doors half a flight up.
  room.doors = [];
  const door = (s, t, w, up = 0) => {
    const d = room.door(s, t, { w, level: MAIN });
    if (d) d.y += up;
    return d;
  };
  door(P.east, K.main.t, K.main.w);
  door(18.3, P.north, 1.8);
  door(11.3, P.north, 1.8);
  door(-1.6, P.ring, 1.0);
  door(-7.6, P.ring, 1.8, H.conv);

  yield;
  yield* perimeter(room);
  yield;

  // Floors: the old store's sales floor, the entrance level's lobby, cafe and stair B hall, the Corner Store and its back
  // room half a flight up, and the mezzanine over the arcade; the stair B and stair A landings join it.
  room.slab(LOW, [-27, P.wide[0], P.wall, 24.5], { color: C.polished });
  room.slab(LOW, [P.wide[0], 27, P.shaft[2], 24.5], { color: C.polished });
  room.slab(MAIN, [P.lobby[0], P.east + 0.03, P.north - 0.03, P.lobby[3]], { color: C.polished, under: C.concrete });
  room.slab(MAIN, [P.cafe[0], P.cafe[1], P.north - 0.03, P.cafe[3]], { color: C.polished, under: C.concrete });
  room.slab(MAIN, [P.vest[0], P.vest[1], P.north, P.vest[3]], { color: C.polished, under: C.concrete });
  room.slab(MAIN, [P.vest[0], P.vest[1] + 0.03, P.vest[2], P.north], { color: C.polished, under: C.concrete });
  room.slab(MAIN, [-27, P.corner[1], P.vest[2], P.wall], { color: C.tile, under: C.concrete, y: H.conv });
  room.slab(MEZZ, [P.west, 27, P.vest[2], P.north], { color: C.polished, under: C.fir });
  room.slab(MEZZ, [P.east, 27, P.north, K.arcade.core + 0.05], { color: C.polished, under: C.fir });
  room.slab(MEZZ, [20.4, P.east, -7.0, P.shaft[2]], { color: C.polished, under: C.fir });
  room.slab(MEZZ, [P.vest[0], P.west, P.vest[2], P.stairB[2]], { color: C.polished, under: C.fir });
  room.hole(MEZZ, [P.stairA[0], P.stairA[1] - 0.4, P.stairA[2], P.stairA[3]]);

  yield;
  // Ceilings: the glass box's nail-laminated fir roof deck, the old north bay's ceiling (open to the stair, the cash
  // and apparel strip), the offices' floor over the rest of the old store, and the Corner Store's under the penthouse.
  const top = room.H - SLAB + 0.02;
  room.slab(3, null, { color: C.plenum, under: C.fir, y: top, poly: room.printAt(room.H - SLAB, 0) });
  room.slab(3, [-27, P.lobby[0], P.wall, P.block], { color: C.plenum, under: C.fir, y: 4.5 });
  room.slab(3, [-27, 27, P.block, 24.5], { color: C.plenum, under: C.ceiling, y: 2.3 });
  room.slab(3, [P.lobby[0], 27, P.shaft[2], P.block], { color: C.plenum, under: C.ceiling, y: 2.3 });
  room.slab(3, [-27, P.vest[0], P.vest[2], P.wall], { color: C.plenum, under: C.ceiling, y: H.conv + 3.2 });

  yield;
  yield* mainLevel(room, indoorShops(entry.b), entry.seed);
  yield;
  yield* lowerLevel(room);
  yield;
  yield* mezzanine(room);
});

/**
 * The outline's inside, edge by edge (the ground block's outline; the overhang above the soffit is the mezzanine's):
 * the set-back shopfront glass under the canopy, the stair B hall and the Corner Store's walls on the entrance level,
 * the old store's board-formed walls from its sales floor to the roof. The lift block (P.core) is solid.
 */
function* perimeter(room) {
  const r = room.printAt(0), n = r.length / 2, IN = 0.35;
  const gaps = (a, b, c, d) => {
    const len = Math.hypot(c - a, d - b), es = (c - a) / len, et = (d - b) / len;
    return room.doors.filter((g) => Math.abs((g.s - a) * et - (g.t - b) * es) < 0.6).map((g) => [(g.s - a) * es + (g.t - b) * et, g.w + 0.1]).filter(([u]) => u > -0.5 && u < len + 0.5);
  };
  for (const { k, len, s0: ws, t0: wt, s1: we, t1: wf, shift, join } of ringWalls(r, IN)) {
    const a = [r[k * 2], r[k * 2 + 1]], b = [r[((k + 1) % n) * 2], r[((k + 1) % n) * 2 + 1]];
    const es = (b[0] - a[0]) / len, et = (b[1] - a[1]) / len, ns = -et, nt = es, end = shift + Math.hypot(we - ws, wf - wt);
    // The edge split where the plan changes behind it: at the stair B hall, the Corner Store and the old north wall; its
    // first and last pieces meet the next edges' walls on the corners.
    const at = [];
    for (const v of [P.vest[0], P.corner[0]]) if ((a[0] - v) * (b[0] - v) < 0) at.push((v - a[0]) / es);
    if ((a[1] - P.wall) * (b[1] - P.wall) < 0) at.push((P.wall - a[1]) / et);
    const cuts = [shift, ...at.filter((u) => u > shift && u < end).sort((p, q) => p - q), end];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const u0 = cuts[i], u1 = cuts[i + 1], ends = join && [i === 0 ? join[0] : null, i + 2 === cuts.length ? join[1] : null];
      if (u1 - u0 < 0.05) continue;
      const s0 = a[0] + es * u0 + ns * IN, t0 = a[1] + et * u0 + nt * IN, s1 = a[0] + es * u1 + ns * IN, t1 = a[1] + et * u1 + nt * IN;
      const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2, along = Math.abs(es) > Math.abs(et), g = gaps(s0, t0, s1, t1);
      if (sm > P.core[0] - 0.3 && tm > P.core[2] - 0.3 && tm < P.core[3] + 0.3) continue;
      if ((along && tm < P.north + 0.6 && tm > P.north - 0.6) || (!along && sm > P.east - 0.6 && tm < K.arcade.core)) {
        room.wall(MAIN, s0, t0, s1, t1, { join: ends, h: H.soffit + 0.05, color: C.white, windows: [0.06, H.soffit - 0.12], gaps: g, t: 0.12, doors: false });
      } else if (!along && tm < P.north) {
        room.wall(MAIN, s0, t0, s1, t1, { join: ends, h: H.soffit + 0.05, color: C.brick });
      } else if (tm < P.wall && sm > P.vest[0]) {
        room.wall(MAIN, s0, t0, s1, t1, { join: ends, h: room.H - SLAB, color: C.brick, gaps: g, doors: false });
      } else if (tm < P.wall && sm > P.corner[0] && along) {
        room.wall(MAIN, s0, t0, s1, t1, { join: ends, h: H.conv, color: C.brick });
        room.wall(MAIN, s0, t0, s1, t1, { join: ends, y: H.conv, h: room.H - SLAB - H.conv, color: C.brick, windows: [0.25, 2.6], gaps: g, doors: false });
      } else if (tm < P.wall) {
        room.wall(MAIN, s0, t0, s1, t1, { join: ends, y: H.conv, h: room.H - SLAB - H.conv, color: C.board });
      } else {
        room.wall(LOW, s0, t0, s1, t1, { join: ends, h: room.H - SLAB - H.lower, color: C.board, gaps: g, doors: false });
      }
    }
    yield;
  }
}
