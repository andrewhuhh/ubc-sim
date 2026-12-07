import { override } from '../templates.js';
import { toPlan } from '../../landmarks/chandata.js';
import { Plan, L1, L2, LEVELS, C, ROOF, finish, roofs } from './chan/plan.js';
import { front } from './chan/front.js';
import { hall } from './chan/hall.js';
import { back } from './chan/back.js';
import './chan/props.js';

// Chan Centre for the Performing Arts, laid out from UBC Campus + Community Planning's 1997 Level 1 and Level 2 keyplans
// (registered on the OSM footprint), the Chan Centre's technical package and seat maps, and its 2019 virtual tour
// (sources per space in the Mapper drive, handoffs/UBCS-316). The plan frame and heights are landmarks/chandata.js: the
// Rotunda (box office) at the south-west end, the glass lobby along the hall drum's north-west side facing the grove,
// the Chan Shun Concert Hall in the drum with its stage at the north-east end, the Telus Studio Theatre to the north,
// back of house and the Great Performers Lounge to the north-east, the Royal Bank Cinema's wing to the east.

override({ id: 7955 }, function* (room) {
  room.levels = LEVELS.slice();
  room.names = ['Level 1', 'Level 2'];
  const P = new Plan(room), toLocal = (s, t) => toPlan(...room.at(s, t));

  // Entrances (keyplan door letters): the main doors B and B1 in the Rotunda's curtain wall and C to the grove patio on
  // Level 1; H at Crescent Road grade on Level 2; the lobby's north doors D to the grove; M and L, the Crescent Road
  // admin doors, and K, the Royal Bank Plaza's cinema entrance, on Level 2; the stage door G and the loading dock F.
  room.doors = [];
  P.door(-52.0, -2.6, { level: L1 });
  P.door(-50.2, -5.1, { level: L1, w: 1.8 });
  P.door(-35.6, -7.4, { level: L1 });
  P.door(-34.9, 7.4);
  P.door(-0.1, -28.5, { level: L1, w: 2.6 });
  P.door(-4.0, 18.6);
  P.door(8.2, 18.6);
  P.door(26.4, 9.2);
  P.door(38.0, -4.8, { level: L1 });
  P.door(38.0, -19.5, { level: L1, w: 3.2, h: 2.8 });
  yield;

  // The outline's inside: walls in each face's finish, glazed where the outside is glass, door gaps on each level.
  const r = room.ring, n = r.length / 2;
  for (let k = 0; k < n; k++) {
    const a = k * 2, b = ((k + 1) % n) * 2, len = Math.hypot(r[b] - r[a], r[b + 1] - r[a + 1]);
    if (len < 0.3) continue;
    yield;
    const es = (r[b] - r[a]) / len, et = (r[b + 1] - r[a + 1]) / len, ns = -et * 0.25, nt = es * 0.25;
    const [u, v] = toLocal((r[a] + r[b]) / 2, (r[a + 1] + r[b + 1]) / 2), face = finish(u, v);
    const gaps = (level) => room.doors.filter((d) => d.edge === k && (d.level ?? L2) === level).map((d) => [d.u, d.w + 0.1]);
    const line = [r[a] + ns, r[a + 1] + nt, r[b] + ns, r[b + 1] + nt];
    if (face === 'glass' || face === 'curtain') {
      room.wall(L1, ...line, { h: room.H - LEVELS[0], color: C.steel, windows: [0, face === 'glass' ? 6.0 : 7.0], gaps: gaps(L1) });
      continue;
    }
    const color = face === 'telus' ? C.black : face === 'rotunda' ? C.concrete : face === 'cinema' ? C.aubergine : C.board;
    room.wall(L1, ...line, { h: -LEVELS[0], color, gaps: gaps(L1) });
    room.wall(L2, ...line, { h: room.H, color, gaps: gaps(L2) });
  }

  // Level 1's floor runs under the whole outline; the low roof's ceiling stops at the hall drum, which rises past it.
  // Under it: the Rotunda's star ceiling, the lobby's plum deck, the ochre soffits of the Crescent Road side.
  room.slab(L1, null, { color: C.polished, under: C.polished });
  yield;
  for (const [poly, under] of roofs(P)) {
    room.slab(LEVELS.length, null, { poly: P.ring(poly), y: room.H - ROOF, color: C.concrete, under });
    yield;
  }

  yield* front(P);
  yield* hall(P);
  yield* back(P);
});
