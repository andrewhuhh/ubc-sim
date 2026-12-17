import { WATER_LEVEL } from '../world/terrain.js';

/**
 * Diving under the sea (player/dive.js, behind core/flags.js DIVE_OPEN). `line` is the surface swimmer's feet
 * (player/traverse.js SWIM.y); a dive starts on the crouch action while swimming at sea and lasts until the feet come back
 * within `surface` m of that line. Vertical speeds in m/s: `sink` while crouch is held, `rise` while jump is held (under
 * SWIM.hop / 2, so a rising diver settles at the surface instead of leaping out), `float` with neither; `ease` is the rate
 * (1/s) the vertical speed eases to them. Under a ceiling that keeps the diver from the surface, the swimmer is steered at
 * `escape` m/s toward the nearest open water found on rings `reach` m out, looked for again every `relook` s.
 * `gap` is the room a rising diver keeps under a ceiling. `band` keeps a following camera that far off the waterline, so the lens is never cut by the sea's surface.
 */
export const DIVE = { line: WATER_LEVEL - 1.1, surface: 0.06, sink: 2.2, rise: 2.6, float: 0.9, ease: 5, escape: 1.6, reach: [1.5, 3, 5, 8, 12], relook: 0.3, band: 0.12, gap: 0.02 };

/** The avatar's dive pose weight for a swimmer whose feet are at y: 0 at the surface, 1 from 0.8 m under it. */
export function diveWeight(y) {
  const t = Math.min(1, Math.max(0, (DIVE.line - 0.15 - y) / 0.65));
  return t * t * (3 - 2 * t);
}

/** A camera height y, at least min, kept DIVE.band off the waterline on the side it is already on (above when below has no room). */
export function offLine(y, min = -Infinity) {
  y = Math.max(y, min);
  if (Math.abs(y - WATER_LEVEL) >= DIVE.band) return y;
  return y < WATER_LEVEL && WATER_LEVEL - DIVE.band >= min ? WATER_LEVEL - DIVE.band : WATER_LEVEL + DIVE.band;
}
