import { override } from '../templates.js';
import { indoorShops } from '../types/shops.js';
import { LEVELS, ROOF, B, M, U, C, EDGE, COLS, col, row, ox, oy, orect, plate, enclose } from './life/plan.js';
import { lowerLevel } from './life/lower.js';
import { mainLevel } from './life/main.js';
import { level2 } from './life/level2.js';

// UBC Life Building: the as-built renewal (2017-18). Structure and circulation shared by every floor: the 1968 column
// grid, the six stair cores ST1-ST6 and the two central elevators from UBC's Level 2 room plan (OSIS, March 2025), the
// doors from UBC Recreation's 2026 ARC access map, and the real storey heights (3.96 m, roof deck 7.47 m above Main).

/** Stair cores: [rect, levels it joins, flights]. A flight is [from level, rect, rising toward]. Doors: [level, s, t, w]. */
const CORES = {
  ST1: { rect: orect(553, 700, 950, 1075), flights: [[B, [-8.0, -2.0, oy(950) + 0.35, oy(950) + 2.25], '+s'], [M, [-8.0, -2.0, oy(950) + 2.65, oy(950) + 4.55], '-s']], doors: [[B, -8.9, oy(950), 1.6], [M, -1.2, oy(950), 2.4], [U, -8.9, oy(950), 1.6]], glass: [M] },
  ST2: { rect: orect(553, 700, 52, 165), flights: [[M, [-8.0, -2.0, -31.2, -29.3], '+s']], doors: [[M, -8.9, oy(165), 1.6], [U, -1.2, oy(165), 2.4]] },
  ST3: { rect: [31.5, 40.5, oy(505), oy(570)], flights: [[B, [33.0, 38.6, oy(505) + 0.2, oy(505) + 2.0], '+s'], [M, [33.0, 38.6, oy(505) + 2.2, oy(570) - 0.15], '-s']], doors: [[B, 32.3, oy(570), 1.4], [M, 39.6, oy(570), 1.4], [U, 31.5, -1.7, 1.6]] },
  ST4: { rect: orect(1070, 1120, 960, 1075), flights: [[M, [ox(1070) + 0.3, ox(1070) + 2.2, 26.4, 32.2], '-t']], doors: [[M, ox(1070), 33.4, 1.2], [U, ox(1070) + 1.3, oy(960), 1.6]] },
  ST5: { rect: orect(1160, 1205, 52, 165), flights: [[M, [ox(1160) + 0.2, ox(1160) + 1.8, -32.2, -26.6], '-t']], doors: [[M, ox(1160) + 1.0, oy(165), 1.4], [U, ox(1205) - 0.6, oy(165), 1.2]] },
  ST6: { rect: orect(90, 210, 625, 680), flights: [[M, [-38.6, -33.0, oy(625) + 0.15, oy(625) + 1.75], '+s']], doors: [[M, ox(210), oy(625) + 2.6, 1.4], [U, ox(210), oy(625) + 1.0, 1.4]] },
};
/** The two cars (EV1, EV2) in the wood-clad central core, opening west onto the Level 2 concourse 2000. */
const SHAFT = orect(700, 735, 480, 600);
const LIFTS = [oy(510), oy(570)];

function inRect([s0, s1, t0, t1], s, t, pad = 0) {
  return s > s0 - pad && s < s1 + pad && t > t0 - pad && t < t1 + pad;
}

override({ name: 'Life Building' }, function* (room, entry) {
  room.levels = LEVELS.slice();
  room.names = ['Lower Level', 'Main Level', 'Level 2'];
  room.H = ROOF + 0.3;

  // Entrances (UBC Rec ARC map, 2026): powered doors north and south on the H-G bay, the east doors along the seating,
  // the spin studio's east door, a west door by the conversation pit, and the south-east door under ST4.
  const want = [[-13.8, EDGE.n - 0.5, 3.2], [-13.8, EDGE.s + 0.5, 3.2], [EDGE.e + 0.5, 9.5, 2.4], [EDGE.e + 0.5, 19.0, 2.4], [EDGE.e + 0.5, -14.0, 1.8], [EDGE.w - 0.5, 1.8, 2.0], [29.4, EDGE.s + 0.5, 1.8]];
  const doors = want.map(([s, t, w]) => { const [x, z] = room.at(s, t); return room.snap({ x, z, w }); }).filter((d) => d && !entry.walled?.(d));
  if (doors.length) room.doors = doors;
  yield;

  yield* room.shelling({
    wall: C.white, floor: C.concrete, ceiling: C.waffle,
    band: (i, hh, ms, mt) => (i === U ? [0.95, 2.35] : i === M && (ms > 40 || (mt > 30 && ms > 0)) ? [0.12, 3.3] : null),
  });
  yield;
  for (const [rect, y0, y1] of [[[0, 46.6, 34.6, 37.2], 0.05, 3.5], [[45.6, 48.2, -5, 24], 0.05, 3.5]]) room.cut(rect, y0, y1);
  room.slab(B, null, { color: C.rawConcrete, under: C.waffle, y: room.ly(B) + 0.01 });

  // Columns on the interior grid lines (the perimeter ones stand in the outer wall), white-painted 1968 concrete.
  const free = (i, s, t) => [...Object.values(CORES).map((c) => c.rect), SHAFT].some((r) => inRect(r, s, t, 0.6)) || (skip[i] && skip[i](s, t));
  const skip = {};
  const shops = indoorShops(entry.b);
  skip[B] = yield* lowerLevel(room, shops);
  skip[M] = yield* mainLevel(room, shops);
  skip[U] = yield* level2(room);
  for (const i of [B, M, U]) {
    for (const c of COLS.slice(1, -1)) {
      for (let r = 2; r <= 9; r++) {
        const s = col(c), t = row(r);
        if (free(i, s, t)) continue;
        room.box(s, t, room.ly(i), 0.5, room.top(i) - room.ly(i), 0.5, '#ecebe6', { solid: true });
      }
      yield;
    }
  }

  for (const [name, core] of Object.entries(CORES)) {
    const levels = [...new Set([...core.flights.flatMap(([i]) => [i, i + 1])])];
    for (const i of levels) {
      enclose(room, i, core.rect, core.doors.filter(([l]) => l === i).map(([, s, t, w]) => [s, t, w]), { color: name === 'ST1' && i < U ? C.yellow : C.white, glass: core.glass?.includes(i) });
      room.label(i, core.rect, 'Stair ' + name);
      const [d] = core.doors.filter(([l]) => l === i);
      if (d) plate(room, i, d[1] + 1.4, d[2], 0, d[2] > (core.rect[2] + core.rect[3]) / 2 ? 1 : -1, 0.3, 0.3, C.plaque, 1.6);
      yield;
    }
    for (const [i, rect, dir] of core.flights) {
      const yellow = name === 'ST1' && i === B;
      room.stairs(i, rect, dir, { color: yellow ? C.yellow : '#c9c6bf', rail: yellow ? C.yellow : C.charcoal });
      yield;
    }
  }

  // The central core: two cars behind wood-clad walls on every floor.
  for (const i of [B, M, U]) {
    enclose(room, i, SHAFT, [], { color: '#c79f6e' });
    for (const t of LIFTS) room.box(SHAFT[0] - 0.12, t, room.ly(i), 0.05, room.top(i) - room.ly(i), 2.2, '#b98d58');
    yield;
  }
  for (const t of LIFTS) room.lift(SHAFT[0] - 0.15, t, { rot: Math.PI / 2 });

});
