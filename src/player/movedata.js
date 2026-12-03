// How fast the player moves on foot and swimming (GAIT), on the bike and through the air, as plain data: player/traverse.js and
// main.js move the player with it and the Region Durable Object (server/region.js) reads it for its movement checks.
// Pure: imports nothing. Speeds in m/s.

export const GRAVITY = 30;
/** Swing boost: full below `full` m/s, none from `zero`. */
export const BOOST = { full: 25, zero: 40 };
/** Air drag above `from` m/s. */
export const DRAG = { from: 30, k: 0.011 };
export const GAIT = {
  fun: { walk: 5.5, sprint: 14, build: 2.2, jump: 15, roll: 11, rollEnd: 7, slide: 40 / 3.6, swim: 4, stroke: 8 },
  normal: { walk: 3, sprint: 6.5, build: 1.6, jump: 9, roll: 5, rollEnd: 3.5, slide: 5, swim: 2.5, stroke: 4.5 },
};
/**
 * Wall-running: a jump or fall that meets a wall side-on (velocity within `angle` rad of the wall, over `enter` m/s across
 * the ground) keeps `carry` of its velocity along the wall. Holding forward runs toward where the camera looks on the
 * wall, building `build` m/s² up to `cap` (shedding `over` above it), less `lift` m/s² per unit of climb. Under `min`
 * the player slips down at `slip` and lets go after `hold` s. A jump adds `boost` to the run speed, `kick` off the wall
 * and `up`. The same wall can't be run again for `again` s.
 */
export const WALLRUN = { angle: Math.PI / 4, enter: 5, carry: 0.75, build: 4, cap: 16, over: 12, lift: 12, min: 3, slip: 2, hold: 0.4, boost: 4, kick: 8, up: 9, turn: 8, press: 2, again: 0.5 };
export const SLIDE = { kick: 3, build: 3.5, window: 0.35, cap: 18, friction: 8, drag: 0.004, slope: GRAVITY, turn: 1.4, rest: 0.3, recover: 1.5, impact: 0.1 };
/**
 * Bike top speed on flat pavement, times `boost`; downhill multiplies it by up to `downhill`. Water deeper than `ford` m
 * stalls it, and it settles `draft` m under the surface. Hitting a wall keeps the speed along it, less `scrape` times the speed
 * into it.
 */
export const BIKE = { cruise: 13, sprint: 21, boost: 1.35, downhill: 1.5, ford: 0.35, draft: 0.6, scrape: 0.5 };

/** Terminal fall speed, where DRAG cancels GRAVITY. */
export const TERMINAL = DRAG.from + Math.sqrt(GRAVITY / DRAG.k);
