// Vehicle lights: what has them, where the lamps sit, and the driver's switch. Automatic (on after dark) until the
// player toggles them; the choice lasts for the ride and the next vehicle or bike ride starts on automatic again.
// Pure data and state (no three.js), so tools/vehiclelights-check.mjs imports it as is. The drawing lives in
// player/flashlight.js: the pooled headlight spot, lamp glows and the remote beams.

/** The sky's darkness (0 day, 1 night) past which automatic lights come on: the old headlight threshold. */
export const AUTO_DARK = 0.35;

/**
 * Where the lamps sit, per class: the head lamps' height over the vehicle's base, the tail lamps' (`ty`), how far in
 * from the side a pair sits (`inset`; none for one lamp on the centre line) and, for the two-wheelers, the lamps'
 * own positions along the body (`front`, `rear`; otherwise the body's ends). `size` scales the glow.
 */
export const LAMPS = {
  car: { y: 0.62, ty: 0.7, inset: 0.3, size: 1 },
  bus: { y: 0.78, ty: 0.86, inset: 0.38, size: 1 },
  moto: { y: 0.84, ty: 0.76, front: 0.64, rear: -0.98, size: 0.5 },
  scooter: { y: 0.94, ty: 0.24, front: 0.36, rear: -0.53, size: 0.35 },
  boat: { y: 0.9, ty: 0.9, size: 0.6 },
};

/** Kinds of a lit class that carry no lights. */
export const UNLIT = new Set(['rowboat']);

/** The player's bike lamp and rear light, in the bike's own frame (player/avatar.js makeBike: head tube and saddle). */
export const BIKE_LAMPS = { front: 0.45, rear: -0.42, half: 0, y: 0.86, ty: 0.72, size: 0.4 };

/** A vehicle kind's lamps in its own frame ({ front, rear, half, y, ty, size }), or null for one without lights. */
export function lampsOf(T) {
  const L = T && !UNLIT.has(T.kind) && LAMPS[T.cls];
  if (!L) return null;
  return { front: L.front ?? T.z1, rear: L.rear ?? T.z0, half: L.inset == null ? 0 : T.W / 2 - L.inset, y: L.y, ty: L.ty, size: L.size };
}

/** Whether the local player's lights are theirs to switch: the driver's seat of a lit vehicle, or riding the bike. */
export const controls = ({ driving, seat = 0, T, riding }) => !!riding || (!!driving && !seat && !!lampsOf(T));

/**
 * The light bit other players see in the presence state (net.js packs it): the hand flashlight on foot, the lights
 * when they're yours to switch, and nothing from a passenger seat (the driver's bit draws the car).
 */
export const sharedLight = ({ torch, lit, mine, driving }) => (driving ? !!(mine && lit) : !!(torch || (mine && lit)));

/** A vehicle's base ({ x, y, z, a }) from a rider's seated state (x, y, z, heading) and the seat's offset `at` in the vehicle's frame. */
export function baseOf(s, at, out = {}) {
  const c = Math.cos(s.heading), n = Math.sin(s.heading);
  out.x = s.x - (at.x * c + at.z * n);
  out.y = s.y - at.y;
  out.z = s.z - (-at.x * n + at.z * c);
  out.a = s.heading;
  return out;
}

/** A vehicle's base ({ x, y, z, a }) from the matrix it is drawn with this frame (world/vehicles.js `it.drawn`: after render interpolation and remote cars move), so its lights neither lead nor lag the body. */
export function drawnBase(m, out = {}) {
  const e = m.elements;
  out.x = e[12];
  out.y = e[13];
  out.z = e[14];
  out.a = Math.atan2(e[8], e[10]);
  return out;
}

/** The bike as a ride for the lights: its drawn mesh's position and heading. */
export const bikeRide = (mesh, heading) => ({ key: 'bike', bike: true, mine: true, x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, a: heading, lamps: BIKE_LAMPS });

export class LightSwitch {
  constructor() {
    this.mode = 'auto';
    this.key = null;
  }

  /** What the player is in this frame (a vehicle, 'bike' or null): a different ride starts on automatic. */
  ride(key) {
    if (key === this.key) return;
    this.key = key;
    this.mode = 'auto';
  }

  lit(dark) {
    return this.mode === 'auto' ? dark > AUTO_DARK : this.mode === 'on';
  }

  /** Flips the lights from what they show now; returns whether they are on. */
  toggle(dark) {
    this.mode = this.lit(dark) ? 'off' : 'on';
    return this.mode === 'on';
  }
}
