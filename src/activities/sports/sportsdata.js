// Pickup sports kit: which balls lie on which OSM pitches, and the arcade feel numbers each kind of ball
// runs on. Pure data, so tools can load it in Node.

/** Per-kind feel. `roll` is the rolling deceleration (m/s²) by surface; `drag` is air drag per second. */
export const BALLS = {
  soccer: { r: 0.11, grav: 1, drag: 0.08, bounce: 0.7, roll: { turf: 1.2, grass: 1.8, court: 0.8, sand: 5 } },
};

/** Where kit lies: a pitch by OSM name, or the pitch whose centre is nearest `at` (within 15 m) when it has none. */
export const KIT = [
  { kind: 'soccer', venue: 'MacInnes Family Field' },
  { kind: 'soccer', at: [-454.4, 264.9] },
  { kind: 'soccer', venue: 'Wolfson Field' },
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

export const NUDGE = { goal: 'Goal!', ms: 1200 };
