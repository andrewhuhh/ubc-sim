// Handling of every drivable vehicle kind, as plain data: world/vehicles.js builds the vehicles with it and the
// Region Durable Object (server/region.js) reads the top speeds for its movement checks. Pure: imports nothing.
// Mass in kg (curb weight), speeds in m/s, accelerations in m/s², steer in radians.

/**
 * Boat hulls, used through DRIVE.rowboat.boat and DRIVE.motorboat.boat (player/driving.js). The hull floats with its
 * waterline `draft` m above the keel and runs aground where the bottom is shallower; `ground` is the grounding drag in
 * m/s² (plus `groundV`·v), and land rising `beach` m above the water stops it. Water drag is `drag` = [lin, quad·v].
 * A planing hull meets an extra `hump` m/s² of drag around `plane` m/s, lifting its bow by up to `rise` rad, and runs
 * `trim` rad bow-up once on the plane; `bank` leans it into turns, and `carve` (m/s², 0 for none) caps how hard it turns at speed.
 * `bob` is the idle heave (m), pitch and roll (rad).
 */
const BOAT = {
  rowboat: { draft: 0.2, ground: 5, groundV: 1.5, beach: 0.35, drag: [0.05, 0.01], plane: 0, hump: 0, rise: 0.02, trim: 0, bank: 0.1, turn: 0.35, carve: 0, bob: [0.035, 0.025, 0.04] },
  motorboat: { draft: 0.32, ground: 6, groundV: 1.5, beach: 0.35, drag: [0.01, 0.0004], plane: 9, hump: 2.5, rise: 0.13, trim: 0.04, bank: 0.35, turn: 0.15, carve: 12, bob: [0.04, 0.02, 0.03] },
};

/**
 * Lyme scooters (DRIVE.scooter): faster than the bike on pavement, worse everywhere else. Off pavement the top speed is
 * multiplied by `rough` for the ground under the deck (world/surface.js kinds) and uphill by 1 - `climb` * grade (at
 * least `floor`); above that cap the scooter sheds `scrub` m/s². Without the sprint key it cruises at `cruise` of its top
 * speed, easing down at `ease` m/s² after a sprint. The jump key hops it at `hop` times the bike's take-off speed
 * (player/movedata.js JUMP), and it falls like the bike.
 *
 * `kick` (the scootKick action or left mouse, player/scoot.js): up to `charges` kicks are stored, refilling one every
 * `refill` s. A kick from the ground or a wall adds `pct` of the current speed (at least `min` m/s, never past `max`,
 * which stays under the region's TOP_SPEED check) and lifts the top speed to match, held for `hold` s then easing back
 * over `fade` s, with coasting drag cut to `drag` of normal meanwhile.
 *
 * `wall`: riding into a building wall faster than `enter` m/s with forward held, at least `angle` of the speed going into
 * it and facing within `face` (cosine) of the travel, rides on it: `carry` of the speed into the wall turns upward and the
 * speed along it is kept. On the wall gravity pulls `g` m/s², throttle adds `push` m/s² up to the top speed, steering
 * carves at `turn` rad/s and rolling drag is `drag` m/s². Under `min` m/s it peels off at `peel` m/s; the jump key leaps
 * off at `leap` m/s with `lift` m/s up. Reaching the roof line going up it pops onto the roof at `over` m/s plus `roll` of
 * its climb, keeping `keep` of the climb upward; coming back down to the ground `out` of the drop turns into speed away from the wall. The same wall can't be
 * ridden again for `again` s.
 *
 * `sling` (fun mode, the web sling on the scooter): a rope like the on-foot sling (player/traverse.js), zipping `zip`
 * m/s toward the anchor, reeling in at `reel` m/s down to `short` of its length (at least `min` m), pulling `pull` m/s
 * per metre of stretch up to `pullMax`; a grounded scooter lifts off at `lift` m/s. Steering turns the swing at `turn`
 * rad/s and forward pumps `pump` m/s². Letting go flings: speed times `fling` plus `fwd` m/s, and `up` m/s upward.
 */
export const SCOOT = {
  rough: { grass: 0.35, dirt: 0.45, sand: 0.2, water: 0.2 },
  climb: 4, floor: 0.2, scrub: 14, cruise: 0.7, ease: 5,
  kick: { charges: 3, refill: 2.6, pct: 0.35, min: 6, max: 48, hold: 4.5, fade: 2.5, drag: 0.3 },
  wall: { enter: 8, angle: 0.25, face: 0.7, carry: 0.9, g: 15, push: 6, turn: 2.4, drag: 0.6, min: 3, peel: 3, leap: 7, lift: 6, over: 3.5, roll: 0.35, keep: 0.75, out: 0.85, again: 0.6 },
  sling: { zip: 12, reel: 18, short: 0.6, min: 7, pull: 10, pullMax: 24, lift: 8, turn: 2.6, pump: 14, fling: 1.15, fwd: 3, up: 5 },
  hop: 0.9,
};

export const DRIVE = {
  compact: { mass: 1250, top: 40, acc: 9.6, brake: 12.5, steer: 0.66, v0: 11.1, grip: 9.5, bounce: 0.25 },
  sedan: { mass: 1500, top: 44, acc: 9, brake: 12, steer: 0.6, v0: 10.4, grip: 9, bounce: 0.2 },
  suv: { mass: 2050, top: 42, acc: 7.9, brake: 11, steer: 0.56, v0: 9.8, grip: 8.5, bounce: 0.15, ford: 0.5 },
  pickup: { mass: 2300, top: 40, acc: 7.5, brake: 10.5, steer: 0.5, v0: 9.1, grip: 8, bounce: 0.12, engine: [36, 6.5], ford: 0.5 },
  minivan: { mass: 2000, top: 36, acc: 6.3, brake: 10, steer: 0.55, v0: 9.1, grip: 8.5, bounce: 0.14 },
  ev: { mass: 1850, top: 52, acc: 12.5, brake: 13, steer: 0.62, v0: 12, grip: 10, bounce: 0.2, engine: [95, 11], geared: false },
  coupe: { mass: 1450, top: 60, acc: 14.2, brake: 15, steer: 0.62, v0: 13.7, grip: 11, bounce: 0.3, engine: [55, 9], horn: [440, 554] },
  boxtruck: { mass: 7500, top: 30, acc: 4.7, brake: 8, steer: 0.5, v0: 7.8, grip: 7.5, bounce: 0.06, engine: [32, 5.5], horn: [311, 392], label: 'Drive truck', ford: 0.7 },
  minibus: { mass: 4500, top: 34, acc: 6.3, brake: 9, steer: 0.62, v0: 9.1, grip: 8, bounce: 0.08, engine: [34, 6], label: 'Drive shuttle', ford: 0.7 },
  bus: { mass: 13000, top: 30, acc: 4.5, brake: 7, steer: 0.55, v0: 7.8, grip: 7, bounce: 0.05, ford: 0.8 },
  articulated: { mass: 19000, top: 26, acc: 3.4, brake: 6, steer: 0.45, v0: 7.2, grip: 6.5, bounce: 0.03, ford: 0.8 },
  motorcycle: { mass: 230, top: 48, acc: 12.5, brake: 13, steer: 0.5, v0: 12, grip: 10.5, bounce: 0.3, rev: 2, engine: [62, 10], horn: [523], label: 'Ride', lean: 0.75, kickstand: 0.12, footLean: 0.12, eject: 7, ford: 0.35 },
  scooter: { mass: 28, top: 32, acc: 9, brake: 9, steer: 0.7, v0: 7, grip: 10, bounce: 0.3, rev: 1.5, engine: [190, 6], geared: false, horn: [1320], label: 'Ride Lyme', lean: 0.3, kickstand: 0.1, dock: true, ford: 0.2, scoot: SCOOT },
  rowboat: { mass: 140, top: 5.2, acc: 2.6, brake: 2.6, steer: 0.75, v0: 0.6, grip: 2.2, bounce: 0.2, rev: 1.4, revAcc: 0.9, geared: false, label: 'Row', boat: BOAT.rowboat },
  motorboat: { mass: 520, top: 45, acc: 12, brake: 6, steer: 0.85, v0: 3.5, grip: 2, bounce: 0.25, rev: 2.5, revAcc: 1.8, engine: [70, 7], geared: false, horn: [349, 440], label: 'Drive boat', boat: BOAT.motorboat },
};

/**
 * Vehicles in water (player/wading.js). Water shallower than a kind's `ford` (m, default here) slows it with drag
 * `lin + quad·v` per second, scaled by depth / ford; deeper water stalls it (`stall + stallQuad·v`) and it settles
 * `sink`·height below the surface. Left empty there for `respawn` s, it sinks over `sinkTime` s and returns to its
 * parking spot.
 */
/** An empty boat left more than `range` m from its mooring for `idle` s returns there (player/driving.js). */
export const DRIFT = { range: 30, idle: 60 };

export const WADING = { ford: 0.4, lin: 0.5, quad: 0.03, stall: 1.2, stallQuad: 0.12, sink: 0.5, respawn: 30, sinkTime: 2.5 };

/** Vehicle paints by name, as hex colours (world/vehicles.js draws them; the Marketplace shows them as swatches). */
export const PAINT = { white: '#e9ecee', silver: '#a9b0b6', black: '#24272b', navy: '#2c3f66', red: '#8e2a2a', slate: '#5d6b74', beige: '#c9c2b0', teal: '#2f7d7a', forest: '#3b4a3a', lyme: '#4fc232', rosso: '#c0261f', yellow: '#e2ad1f', blue: '#1f5fbf', cream: '#f2f0e8' };

/** The paints each kind comes in, by name, in order: parked cars pick among them, and a bought car is one of the first prices.js CAR_PAINTS. */
export const PAINTS = {
  compact: ['white', 'silver', 'red', 'blue', 'teal'],
  sedan: ['white', 'silver', 'black', 'navy', 'red', 'slate', 'beige'],
  suv: ['black', 'silver', 'navy', 'white', 'forest'],
  pickup: ['white', 'red', 'black', 'beige', 'navy'],
  minivan: ['silver', 'white', 'navy', 'beige', 'slate'],
  coupe: ['rosso', 'yellow', 'blue', 'black', 'white'],
  boxtruck: ['white', 'yellow', 'navy'],
  minibus: ['white'],
  bus: ['white'],
  articulated: ['white'],
  motorcycle: ['black', 'rosso', 'blue', 'silver', 'yellow'],
  scooter: ['lyme'],
  rowboat: ['white', 'teal', 'red', 'forest', 'navy'],
  motorboat: ['navy', 'red', 'teal', 'black'],
  ev: ['white', 'black', 'silver', 'blue', 'rosso'],
  rideshare: ['black', 'white', 'silver', 'slate', 'navy'],
};

/** The fastest any vehicle drives, in m/s. */
export const TOP_SPEED = Math.max(...Object.values(DRIVE).map((d) => d.top));
