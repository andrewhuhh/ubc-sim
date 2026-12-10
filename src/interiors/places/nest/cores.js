import { LL, L1, L2, L3, L4, C, X, Y, enclose, sign } from './plan.js';
import { LIFT } from '../../lifts.js';

// The Nest's four cores (permit plans A200B-A204; AMS building directory 2022): the north core with elevators 2-4
// (4 the service car) and Exit Stair 3, the south-east core with elevator 1 and Exit Stair 1 by the south lobby, Exit
// Stair 2 behind the east washrooms and Exit Stair 4 in the north-west pod. Shafts and stairwells are closed boxes;
// the elevator doors open onto each floor's concourse, the core's wall open floor to ceiling where a lift's own front
// (Room.lift: a concrete-clad shaft with steel doors) stands in it.

/** [rect, levels it stands on, lift doors [s, t, facing] or none, label]. */
export const CORES = [
  { rect: [X(16), X(27), Y(15), Y(27)], levels: [LL, L1, L2, L3, L4], lifts: [[X(18.5), '+t'], [X(21.3), '+t'], [X(24.1), '+t']], name: 'Elevators 2-4' },
  { rect: [X(87), X(91.5), Y(28), Y(31.8)], levels: [LL, L1, L2, L3, L4], lifts: [[X(89.2), '+t']], name: 'Elevator 1' },
  { rect: [X(72.5), X(78), Y(15.5), Y(26.6)], levels: [LL, L1, L2, L3, L4], lifts: [], name: 'Exit stair 2' },
  { rect: [X(7.5), X(11), Y(47), Y(52)], levels: [LL, L1, L2, L3, L4], lifts: [], name: 'Exit stair 4' },
];

/** How far (m) a lift's landing face stands proud of its core's wall line. */
const PROUD = 0.14;

export function* cores(room) {
  for (const { rect, levels, lifts, name } of CORES) {
    const [s0, s1, t0, t1] = rect, open = lifts.map(([s, side]) => [s, side === '+t' ? t1 : t0, LIFT.w, 99]);
    for (const i of levels) {
      enclose(room, i, rect, open, { color: C.concrete });
      room.label(i, rect, name);
      if (!lifts.length) sign(room, i, s0 + 1.2, side(rect), 0, side(rect) === t1 ? 1 : -1, 1.4, C.charcoal, 2.3);
      yield;
    }
    for (const [s, dir] of lifts) room.lift(s, dir === '+t' ? t1 + PROUD : t0 - PROUD, { rot: dir === '+t' ? 0 : Math.PI, levels, clad: C.concrete });
  }
}

/** The side of a stairwell that faces the building's middle (t = 0). */
const side = ([, , t0, t1]) => (Math.abs(t0) < Math.abs(t1) ? t0 : t1);
