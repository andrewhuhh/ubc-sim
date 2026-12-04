// Pickup sports kit: which balls lie on which OSM pitches, and the arcade feel numbers each kind of ball
// runs on. Pure data, so tools can load it in Node.

/** Per-kind feel. `roll` is the rolling deceleration (m/s²) by surface; `drag` is air drag per second. */
export const BALLS = {
  soccer: { r: 0.11, grav: 1, drag: 0.08, bounce: 0.7, roll: { turf: 1.2, grass: 1.8, court: 0.8, sand: 5 } },
  basketball: { r: 0.12, grav: 1, drag: 0.05, bounce: 0.78, roll: { turf: 2, grass: 2, court: 0.9, sand: 5 }, hold: true },
};

/** Where kit lies: a pitch by OSM name, or the pitch whose centre is nearest `at` (within 15 m) when it has none. */
export const KIT = [
  { kind: 'soccer', venue: 'MacInnes Family Field' },
  { kind: 'soccer', at: [-454.4, 264.9] },
  { kind: 'soccer', venue: 'UBC South Turf' },
  { kind: 'basketball', venue: 'Nest Outdoor Basketball Court' },
  { kind: 'basketball', at: [-508.7, 292.7] },
];

/** OSM surface tags to the roll table; anything else rolls like grass. */
export const SURFACE = { artificial_turf: 'turf', grass: 'grass', asphalt: 'court', concrete: 'court', sand: 'sand' };

export const SIM = {
  /** Above this speed a step splits in two, so a hard shot can't pass through a post. */
  substep: 20,
  maxSpeed: 35,
  /** Slower than this for `sleepAfter` seconds while rolling, a ball sleeps. */
  sleepSpeed: 0.15,
  sleepAfter: 0.5,
  /** A landing slower than this (m/s, vertical) stops bouncing and rolls. */
  rollBelow: 1.2,
  /** Horizontal speed kept on each bounce. */
  skid: 0.92,
  /** Speed a ball keeps on entering a goal net, and the bounce off its back and sides. */
  net: 0.15,
  netBounce: 0.1,
};

export const KICK = {
  /** Reach from the player's feet to the ball. */
  reach: 1.6,
  /** A ball this far above the ground is out of a kick's reach. */
  high: 0.6,
  pass: 12,
  full: 28,
  charge: 0.6,
  /** Loft in degrees: the camera's elevation plus `loftAt`, clamped, so the default view kicks low and looking up lofts it. */
  loftAt: 20,
  loftMin: 4,
  loftMax: 35,
  /** Running speed adds up to this share, reached at `runAt` m/s. */
  run: 0.2,
  runAt: 8,
  /** Assist: a kick that misses a goal mouth within `range` m by under `cone` degrees turns onto the point `inset` m inside its nearer post. */
  cone: 12,
  range: 35,
  inset: 0.5,
};

export const SHOOT = {
  /** Soft aim: a hoop within `cone` degrees across and `tilt` degrees up or down of the view's centre and `range` m of the ball is the shot's target. A made shot drops in at `entry` degrees. */
  range: 10,
  cone: 12,
  tilt: 30,
  entry: 50,
  /** Hold to power: the meter fills in `fill` s and runs back down. Its mark sits at `mark[0]` under the rim and `mark[1]` at `range`, `tol` either side of it (wide close in, narrow far out). */
  fill: 0.9,
  mark: [0.4, 0.85],
  tol: [0.26, 0.07],
  /** Make chance: `best` within `free` half-widths of the mark, falling to none at `edge` half-widths. */
  best: 0.97,
  free: 0.4,
  edge: 1.6,
  /** A make lands within `scatter` m across the rim's centre. A miss near the mark catches the front or a side of the rim `rim` m off centre; one past `edge` lands `short` m short, or long `back` m behind the centre and `rim` m to a side, up to `miss` m further the further off it was and the further out. */
  scatter: 0.08,
  rim: 0.3,
  back: 0.15,
  short: 0.5,
  miss: 1.2,
  /** A throw with no hoop in aim: speed from an empty to a full meter, and loft from the camera elevation plus `loftAt`. */
  throw: 6,
  full: 14,
  loftAt: 30,
  loftMin: 10,
  loftMax: 70,
};

export const HOOP = {
  /** Rim tube radius and the bounce off it and the backboard. */
  tube: 0.015,
  rim: 0.5,
  board: 0.6,
};

/** Holding a ball (E): where it sits in front of the chest, and how soon after a throw the same player can pick it up. */
export const HOLD = { reach: 2, regrab: 0.6 };

/** Bouncing a held ball on the court: bounces per second standing (`still`), at a walk and at `fastAt` m/s, the walking speed, how far ahead of the hand it lands when moving, and how long a picked-up ball stays in both hands first. */
export const BOUNCE = { still: 1.1, rate: 1.6, fast: 2.6, fastAt: 7, minSpeed: 0.8, ahead: 0.25, gather: 0.4 };

/**
 * Contesting a ball, for any number of players. A player without the ball who runs into the holder within `reach` m tries a
 * steal; one who jumps with a ball in flight within `block` m of their raised hands tries to block or catch it. The ball's
 * owner rolls each try in the order they arrive (`steal`, or `still` against a holder standing still; `catch`, else
 * `deflect`), so the first contact to land wins. Each player waits `cooldown` s between tries; a new holder is safe for
 * `grace` s; a player's own shot can't be contested by them for `own` s.
 */
export const CONTEST = { reach: 0.9, minSpeed: 1.2, steal: 0.45, still: 0.3, block: 0.8, hands: 2.1, catch: 0.35, deflect: 0.45, cooldown: 1.2, grace: 0.8, own: 0.6, knock: 5 };

export const DRIBBLE = {
  /** Player body radius for ball contact, and the height of the legs a rolling ball meets. */
  body: 0.35,
  legs: 0.9,
  carry: 1.15,
  pop: 0.9,
  /** A ball touched off-centre is steered back in front of the runner over this many seconds. */
  steer: 1,
  /** Below this speed the player only nudges the ball aside. */
  minSpeed: 0.6,
};

export const HEADER = {
  /** Ball centre within this of the player's head while airborne. */
  reach: 0.6,
  head: 1.65,
  keep: 0.7,
  min: 6,
  /** Upward share of a header's direction. */
  lift: 0.25,
};

export const RESET = {
  /** Seconds a ball sits in the net before it fades home, and the fade itself. */
  goal: 1.5,
  fade: 0.5,
  /** Resting outside the pitch plus `margin` for `out` seconds. */
  margin: 5,
  out: 10,
  /** Resting away from home for `idle` seconds with nobody within `alone` m. */
  idle: 180,
  alone: 15,
  /** Farther than this from its pitch, a ball fades home at once. */
  lost: 80,
  /** A ball carried or dribbled farther than this off its pitch goes home once it stops. */
  leash: 25,
};

export const NET = {
  /** Owner sends per second while a ball moves. */
  rate: 12,
  /** Blend toward a new remote state over this many seconds; snap past `snap` m. */
  blend: 0.12,
  snap: 3,
  /** Receivers drop states faster than this. */
  maxSpeed: 40,
  /** Players within this see a goal nudge. */
  near: 60,
  /** When a ball's owner leaves, a player within this adopts it. */
  adopt: 40,
  /** Balls farther than this from the player aren't simulated or drawn. */
  range: 220,
};

/** The nudge text and its time on screen; a shooter whose shot drops within `cheer` s of the release celebrates. */
export const NUDGE = { goal: 'Goal!', basket: 'Bucket!', ms: 1200, cheer: 4 };
