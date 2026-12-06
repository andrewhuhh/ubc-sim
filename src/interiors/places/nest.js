import { override } from '../templates.js';
import { registerProps } from '../interior-props.js';
import { indoorShops } from '../types/shops.js';
import { LEVELS, NAMES, LL, L1, L2, L3, L4, C, WING } from './nest/plan.js';
import { atrium } from './nest/atrium.js';
import { cores } from './nest/cores.js';
import { lowerLevel } from './nest/lower.js';
import { level1 } from './nest/level1.js';
import { upperLevels } from './nest/upper.js';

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
  nestTable: (L, { box }) => {
    box(L, 1.2, 0.04, 0.8, 0, 0.72, 0, '#3b3d42');
    box(L, 0.08, 0.72, 0.08, 0, 0, 0, '#2a2b2f');
    box(L, 0.6, 0.03, 0.5, 0, 0, 0, '#2a2b2f');
  },
}, { nestChair: [0.45, 0.45, 0], nestTable: [1.2, 0.8, 0.75], nestBooth: [1.6, 0.7, 0.9] });

override({ id: 426 }, (room, entry) => {
  entry.name = 'AMS Student Nest';
  room.levels = LEVELS.slice();
  room.names = NAMES.slice();
  for (const d of room.doors) if (Math.abs(d.t + 24) < 1.5) d.w = 4.4;

  // Levels 1-3 fill the main block and the wing; Level 4 is the main block alone, the wing's roof its garden.
  room.shell({
    wall: C.wall, floor: C.floor, ceiling: C.soffit, levels: [LL, L1, L2, L3],
    band: (i, hh, ms, mt) => (mt > 20 || i === L1 ? [0.12, Math.min(4.4, hh - 0.3)] : [0.95, Math.min(2.8, hh - 0.4)]),
  });
  room.slab(L4, null, { color: C.floor, under: C.soffit });
  for (const rect of WING) {
    room.hole(L4, rect);
    room.slab('garden', rect, { color: C.concrete, under: C.soffit, y: room.ly(L4) - 0.04 });
  }
  const main = [];
  for (let i = 0; i < entry.b.p.length; i += 2) main.push(room.local(entry.b.p[i], entry.b.p[i + 1]));
  if (main.reduce((a, [s, t], i) => { const [u, v] = main[(i + 1) % main.length]; return a + s * v - u * t; }, 0) < 0) main.reverse();
  main.forEach(([a, b], k) => {
    const [c, d] = main[(k + 1) % main.length], len = Math.hypot(c - a, d - b);
    if (len < 0.3) return;
    const ns = -(d - b) / len, nt = (c - a) / len, off = 0.25 + 0.1;
    const garden = WING.some(([s0, s1, t0, t1]) => (a + c) / 2 > s0 - 0.5 && (a + c) / 2 < s1 + 0.5 && (b + d) / 2 > t0 - 0.5 && (b + d) / 2 < t1 + 0.5);
    room.wall(L4, a + ns * off, b + nt * off, c + ns * off, d + nt * off, { color: C.wall, windows: len > 2.5 ? (garden ? [0.12, 3.6] : [0.95, 2.8]) : null });
  });
  room.cut([-45, 13.2, 23.3, 25.2], 0.1, entry.H + 0.5);

  const shops = indoorShops(entry.b);
  atrium(room);
  cores(room);
  lowerLevel(room, shops, entry.seed);
  level1(room, shops, entry.seed + 20);
  upperLevels(room);
});
