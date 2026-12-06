// How fast the player moves on foot and swimming (GAIT), on the bike and through the air, as plain data: player/traverse.js and
// main.js move the player with it and the Region Durable Object (server/region.js) reads it for its movement checks.
// Pure: imports nothing. Speeds in m/s.

export const GRAVITY = 30;
/** Swing boost: full below `full` m/s, none from `zero`. */
export const BOOST = { full: 25, zero: 40 };
/** Air drag above `from` m/s. */
export const DRAG = { from: 30, k: 0.011 };
export const GAIT = {
  fun: { walk: 5.5, sprint: 14, build: 1.1, jump: 15, roll: 11, rollEnd: 7, slide: 40 / 3.6, swim: 4, stroke: 8 },
  normal: { walk: 3, sprint: 6.5, build: 0.8, jump: 9, roll: 5, rollEnd: 3.5, slide: 5, swim: 2.5, stroke: 4.5 },
};
/**
 * Inside your residence room (a realm), on foot: walking at `pace` of the mode's walk, a relaxed indoor stroll, with
 * sprint held to that same pace. Fewer than 1 only slows the player, so the server's movement checks (which allow the
 * outdoor speeds) are unaffected.
 */
export const INDOOR = { pace: 0.55 };
/**
 * Running on the ground. Sprinting reaches walking pace as quickly as walking does, then closes the rest of the gap to
 * sprint speed like a car pulling away: fast at first, tapering toward the top, with time constant `build` s (GAIT).
 * Speed above what the input asks for bleeds off at `coast` m/s² while still pushing, scaled by the surface grip over
 * `grip`. With no input the player stops on `stop` times the surface grip, and a landing with no input keeps only
 * `plant` of its ground speed. Momentum is only kept moving off within `turn` (cosine) of the current heading; a
 * sharper turn sheds it and builds again from walking pace.
 */
export const RUN = { coast: 6, stop: 1.6, plant: 0.25, grip: 14, turn: 0.7 };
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
export const BIKE = { cruise: 13, sprint: 21, boost: 1.35, downhill: 1.5, ford: 0.35, draft: 0.6, scrape: 0.5, footLean: 0.16 };
/**
 * Jumps on wheels: the bike's take-off speed (m/s, also a Lyme scooter's times vehicledata.js SCOOT.hop) and the fun-mode
 * double jump's. A jump still counts as from the ground for `coyote` s after leaving it, and gravity is `fall` times
 * stronger on the way down.
 */
export const JUMP = { bike: 11.5, double: 13.5, coyote: 0.12, fall: 1.2 };

/** Terminal fall speed, where DRAG cancels GRAVITY. */
export const TERMINAL = DRAG.from + Math.sqrt(GRAVITY / DRAG.k);
