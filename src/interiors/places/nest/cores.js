import { LL, L1, L2, L3, L4, C, X, Y, enclose, sign } from './plan.js';

// The Nest's four cores (permit plans A200B-A204; AMS building directory 2022): the north core with elevators 2-4
// (4 the service car) and Exit Stair 3, the south-east core with elevator 1 and Exit Stair 1 by the south lobby, Exit
// Stair 2 behind the east washrooms and Exit Stair 4 in the north-west pod. Shafts and stairwells are closed boxes;
// the elevator doors open onto each floor's concourse.

/** [rect, levels it stands on, lift doors [s, t, facing] or none, label]. */
export const CORES = [
  // The north core's Level 2 floor is the dance club's hall (venuedata DANCE), so it stands on the other floors.
  { rect: [X(16), X(27), Y(15), Y(27)], levels: [LL, L1, L3, L4], lifts: [[X(18.5), '+t'], [X(21.3), '+t'], [X(24.1), '+t']], name: 'Elevators 2-4' },
  { rect: [X(87), X(91.5), Y(28), Y(31.8)], levels: [LL, L1, L2, L3, L4], lifts: [[X(89.2), '+t']], name: 'Elevator 1' },
  // Exit Stair 2's Level 1 bay is Blue Chip Cookies' counter shift (venuedata BLUECHIP).
  { rect: [X(72.5), X(78), Y(15.5), Y(26.6)], levels: [LL, L2, L3, L4], lifts: [], name: 'Exit stair 2' },
  { rect: [X(7.5), X(11), Y(47), Y(52)], levels: [LL, L1, L2, L3, L4], lifts: [], name: 'Exit stair 4' },
];

export function cores(room) {
  for (const { rect, levels, lifts, name } of CORES) {
    const [s0, s1, t0, t1] = rect;
    for (const i of levels) {
      enclose(room, i, rect, [], { color: C.concrete });
      room.label(i, rect, name);
      for (const [s, side] of lifts) {
        const t = side === '+t' ? t1 : t0;
        room.box(s, t, room.ly(i), 1.9, 2.6, 0.06, C.zinc);
      }
      if (!lifts.length) sign(room, i, s0 + 1.2, side(rect), 0, side(rect) === t1 ? 1 : -1, 1.4, C.charcoal, 2.3);
    }
    for (const [s, dir] of lifts) room.lift(s, dir === '+t' ? t1 + 0.12 : t0 - 0.12, { levels });
  }
}

/** The side of a stairwell that faces the building's middle (t = 0). */
const side = ([, , t0, t1]) => (Math.abs(t0) < Math.abs(t1) ? t0 : t1);
