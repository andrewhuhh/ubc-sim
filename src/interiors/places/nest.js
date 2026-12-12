import { override } from '../templates.js';
import { registerProps } from '../interior-props.js';
import { indoorShops } from '../types/shops.js';
import { joinRings } from '../clip.js';
import { ringWalls } from '../room.js';
import { LEVELS, NAMES, LL, L1, L2, L3, L4, C, WING, UP, inRect, wall } from './nest/plan.js';
import { atrium } from './nest/atrium.js';
import { cores } from './nest/cores.js';
import { lowerLevel } from './nest/lower.js';
import { level1 } from './nest/level1.js';
import { vestibule } from './nest/vestibule.js';
import { upperLevels, HALL } from './nest/upper.js';

// The AMS Student Nest (DIALOG with B+H, 2015) from the 2012 permit drawings, B+H's as-built plans and the AMS's
// directories and maps to 2026 (sources per floor in nest/plan.js and the files beside it): five storeys from the
// Lower Level to Level 4, the Agora atrium along the west glass with the Knoll steps, its stairs and the Lev Bukhman
// Theatre pod, and the south-west wing (a lower OSM part, joined to this interior) whose roof is the Level 4 garden.
// Local frame: s runs from the Life Building end to University Blvd, t from the bus loop (-24) to the Knoll glass (+24).

registerProps({
  nestChair: (L, { box }) => {
    box(L, 0.44, 0.05, 0.42, 0, 0.44, 0, '#ffffff');
    box(L, 0.44, 0.4, 0.04, 0, 0.49, -0.2, '#ffffff');
    for (const [x, z] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) box(L, 0.03, 0.44, 0.03, x, 0, z, '#3a3c40');
  },
  nestBooth: (L, { box }) => {
    box(L, 1.6, 0.42, 0.7, 0, 0, 0, '#ffffff');
    box(L, 1.6, 0.5, 0.18, 0, 0.42, -0.26, '#ffffff');
  },
  nestArmchair: (L, { box }) => {
    box(L, 0.8, 0.42, 0.78, 0, 0, 0.02, '#ffffff');
    box(L, 0.8, 0.4, 0.16, 0, 0.42, -0.31, '#ffffff');
    for (const x of [-0.33, 0.33]) box(L, 0.14, 0.22, 0.78, x, 0.42, 0.02, '#ffffff');
  },
  nestTable: (L, { box }) => {
    box(L, 1.2, 0.04, 0.8, 0, 0.72, 0, '#dcdcd8');
    box(L, 0.08, 0.72, 0.08, 0, 0, 0, '#2a2b2f');
    box(L, 0.6, 0.03, 0.5, 0, 0, 0, '#2a2b2f');
  },
}, { nestChair: [0.45, 0.45, 0], nestTable: [1.2, 0.8, 0.75], nestBooth: [1.6, 0.7, 0.9], nestArmchair: [0.8, 0.8, 0.82] }, {
  nestChair: { y: 0.49, at: [[0, 0.02]] },
  nestBooth: { y: 0.42, at: [[-0.4, 0.06], [0.4, 0.06]] },
  nestArmchair: { y: 0.42, at: [[0, 0.08]] },
  nestTable: { top: 0.76 },
});

/** The main block's ring with its south-east corner (the Great Hall's part inside grid line 11) cut out, along the
 *  hall's north and west walls to the hall's own corner on the east wall. */
function withoutHall(ring, hall) {
  const n = ring.length / 2, near = (r, s, t) => {
    let best = 0;
    for (let i = 0; i < r.length; i += 2) if (Math.hypot(r[i] - s, r[i + 1] - t) < Math.hypot(r[best] - s, r[best + 1] - t)) best = i;
    return best;
  };
  const k = near(ring, 45, -24) / 2, h = near(hall, UP.hall, -24), prev = ((k + n - 1) % n) * 2;
  const path = [[45, HALL[3]], [UP.hall, HALL[3]], [hall[h], hall[h + 1]]];
  if (Math.abs(ring[prev] - 45) > 0.5) path.reverse();
  const out = [];
  for (let i = 0; i < n; i++) i === k ? out.push(...path.flat()) : out.push(ring[i * 2], ring[i * 2 + 1]);
  return out;
}

override({ id: 426 }, function* (room, entry) {
  entry.name = 'AMS Student Nest';
  room.levels = LEVELS.slice();
  room.names = NAMES.slice();
  for (const d of room.doors) if (Math.abs(d.t + 24) < 1.5) d.w = 4.4;

  // The Lower Level and Level 1 fill the main block and the south-west wing; Levels 2-3 also the upper floors' overhang
  // (the north and east strips and the Great Hall's box, room.printAt); Level 4 is the main block and the strips, the
  // wing's roof its garden and the Great Hall's its own. Level 3 stops at the Great Hall and its foyer (double height):
  // the main block's south-east corner, inside grid line 11, goes with them.
  const band = (i, hh, ms, mt) => (mt > 20 || i === L1 ? [0.12, Math.min(4.4, hh - 0.3)] : [0.95, Math.min(2.8, hh - 0.4)]);
  yield* room.shelling({ wall: C.wall, floor: C.floor, ceiling: C.soffit, levels: [LL, L1, L2], band });
  yield;
  yield* room.shelling({ wall: C.wall, ceiling: C.soffit, levels: [L3], band, floors: false });
  yield;
  const [main, garden, strips, hall] = room.blocks;
  if (hall) {
    room.slab(L3, null, { color: C.floor, under: C.soffit, poly: joinRings(withoutHall(main.ring, hall.ring), garden.ring, strips.ring) });
    const h0 = Math.min(...hall.ring.filter((_, i) => i % 2 === 0));
    for (const r of [[45, 76, -31, 3], [h0, 45, -31, -23.85]]) room.slab('hallRoof', r, { color: C.soffit, under: C.soffit, y: room.ly(L4) });
  } else room.slab(L3, null, { color: C.floor, under: C.soffit });
  yield;
  const top = room.printAt(room.ly(L4));
  room.slab(L4, null, { color: C.floor, under: C.soffit, poly: top === room.ring ? null : top });
  if (garden) room.slab('garden', null, { color: C.concrete, under: C.soffit, y: room.ly(L4) - 0.04, poly: garden.ring });
  for (const { k, len, s0, t0, s1, t1, join } of ringWalls(top, 0.25 + 0.1)) {
    const a = top[k * 2], b = top[k * 2 + 1], c = top[(k * 2 + 2) % top.length], d = top[(k * 2 + 3) % top.length];
    const roof = WING.some((r) => inRect(r, (a + c) / 2, (b + d) / 2, 0.5)) || (a + c) / 2 > UP.hall - 0.5;
    wall(room, L4, s0, t0, s1, t1, { color: C.wall, join, windows: len > 2.5 ? (roof ? [0.12, 3.6] : [0.95, 2.8]) : null });
    yield;
  }
  room.cut([-45, 13.2, 23.3, 25.2], 0.1, entry.H + 0.5);

  const shops = indoorShops(entry.b);
  yield* atrium(room);
  yield* cores(room);
  yield* lowerLevel(room, shops, entry.seed);
  yield* level1(room, shops, entry.seed + 20);
  yield* vestibule(room);
  yield* upperLevels(room);
});
