// A race's starting grid, pure so the Race object (server/race.js), which hands out the slots, and the game can share
// it: rows of evenly spaced slots behind the start line, facing the first checkpoint. The line is the course's `grid`
// ([x, z, heading in degrees]) when it has one, else the start gate facing the next gate. Spacing is by what the
// course races in; more entrants than a row holds fill extra rows further back, each row centred on the line. A relay
// (Storm the Wall) has no grid: its racers start where their legs do.
import { COURSES } from './coursedata.js';

/** Per kind: metres between slots across a row, between rows, from the line to the first row, and slots per row. */
export const GRID = {
  car: { across: 4.5, back: 9, lead: 8, row: 2 },
  bike: { across: 2.5, back: 4, lead: 3, row: 3 },
  foot: { across: 1.8, back: 2.4, lead: 2, row: 4 },
};
GRID.parkour = GRID.foot;

/** How far (m) a racer may stray from their slot during the countdown before the Race object ignores their positions. */
export const HOLD = 3;

/** Whether x, z is on slot, within HOLD. */
export const onSlot = (slot, x, z) => Math.hypot(x - slot[0], z - slot[1]) <= HOLD;

/** The start line of course def: its centre and the heading (radians, forward is sin/cos) to the first checkpoint. */
export function startLine(def) {
  if (def.grid) return { x: def.grid[0], z: def.grid[1], heading: (def.grid[2] * Math.PI) / 180 };
  const p = (g) => (Array.isArray(g) ? { x: g[0], z: g[1] } : g), a = p(def.gates[0]), b = p(def.gates[1]);
  return { x: a.x, z: a.z, heading: Math.atan2(b.x - a.x, b.z - a.z) };
}

/** The first n slots of course id's grid as [x, z, heading], front row first; [] for an unknown course or one without a grid. */
export function gridSlots(id, n) {
  const def = COURSES.find((c) => c.id === id);
  const G = def && GRID[def.kind];
  if (!G || !(n > 0)) return [];
  const { x, z, heading } = startLine(def);
  const fx = Math.sin(heading), fz = Math.cos(heading), rx = fz, rz = -fx, r1 = (v) => Math.round(v * 10) / 10;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / G.row), inRow = Math.min(G.row, n - row * G.row), across = (i % G.row - (inRow - 1) / 2) * G.across, back = G.lead + row * G.back;
    return [r1(x - fx * back + rx * across), r1(z - fz * back + rz * across), Math.round(heading * 1000) / 1000];
  });
}
