import { WATER_LEVEL } from '../world/terrain.js';

/**
 * Diving under the sea (player/dive.js, behind core/flags.js DIVE_OPEN). `line` is the surface swimmer's feet
 * (player/traverse.js SWIM.y); a dive starts on the crouch action while swimming at sea and lasts until the feet come back
 * within `surface` m of that line. Vertical speeds in m/s: `sink` while crouch is held, `rise` while jump is held (under
 * SWIM.hop / 2, so a rising diver settles at the surface instead of leaping out), `float` with neither; `ease` is the rate
 * (1/s) the vertical speed eases to them. Under a ceiling that keeps the diver from the surface, the swimmer is steered at
 * `escape` m/s toward the nearest open water found on rings `reach` m out, looked for again every `relook` s.
 * `gap` is the room a rising diver keeps under a ceiling. `cam` is the camera's surface hold (player/camera.js): a swimmer's
 * view is held `over` m above the waterline; diving lets go of that hold at `hold` (1/s) and takes it back as smoothly once the
 * dive ends, so the lens passes through the surface (render/underwater.js draws the split) instead of jumping across it. While the
 * head is `deep` m (from, to) under, a third-person camera is eased down to `under` m below the waterline, so it never looks at
 * the diver through the sea's surface from above.
 */
export const DIVE = { line: WATER_LEVEL - 1.1, surface: 0.06, sink: 2.2, rise: 2.6, float: 0.9, ease: 5, escape: 1.6, reach: [1.5, 3, 5, 8, 12], relook: 0.3, gap: 0.02, cam: { over: 0.15, hold: 4, deep: [0.3, 1.3], under: 0.3 } };

/** The avatar's dive pose weight for a swimmer whose feet are at y: 0 at the surface, 1 from 0.8 m under it. */
export function diveWeight(y) {
  const t = Math.min(1, Math.max(0, (DIVE.line - 0.15 - y) / 0.65));
  return t * t * (3 - 2 * t);
}

/** The camera's surface hold w eased toward 0 while diving and back to 1 after, at DIVE.cam.hold; exactly 0 or 1 once there. */
export function easeHold(w, diving, dt) {
  const to = diving ? 0 : 1;
  w += (to - w) * (1 - Math.exp(-DIVE.cam.hold * dt));
  return Math.abs(to - w) < 1e-3 ? to : w;
}

/**
 * A third-person camera height y, at least min, under surface hold w: with w 1 it is at least DIVE.cam.over above the waterline
 * (a swimmer's view, unchanged), with w 0 it is free, except that a head at headY deeper than DIVE.cam.deep eases it under the surface.
 */
export function seaCamY(y, min, w, headY) {
  const held = Math.max(y, min, WATER_LEVEL + DIVE.cam.over);
  if (w >= 1) return held;
  const [a, b] = DIVE.cam.deep, t = Math.min(1, Math.max(0, (WATER_LEVEL - headY - a) / (b - a))), top = WATER_LEVEL - DIVE.cam.under;
  let free = Math.max(y, min);
  if (free > top) free = Math.max(min, free + (top - free) * t * t * (3 - 2 * t));
  return free + (held - free) * w;
}
