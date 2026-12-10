/**
 * How world props answer a collision. Every collider shape is hard unless a source tags it with a kind from KINDS
 * (`shape.c = { kind, ... }`). Pure data and math, so `tools/collide-check.mjs` can import it.
 *
 * - hard: buildings, walls, big rocks, benches and the rest. Movers stop dead (cars keep their own bounce).
 * - sturdy: big trees, pillars, bollards, hydrants, bus shelters and utility poles. Vehicles rebound with a restitution
 *   that falls with impact speed and lose tangential speed in proportion to how head-on the hit was.
 * - breakable: lamp posts, traffic signals, signs, fences, bins and saplings. A vehicle closing faster than `snap` m/s
 *   knocks the prop over and keeps `keep` of its closing speed; slower, it rebounds like sturdy (a bike never fells a
 *   signal). On foot they are hard.
 * - soft: bushes. No solid collider; anything inside is slowed by `drag` per second.
 *
 * Each row of KINDS is the whole rule for its kind (docs/COLLISION.md has the matrix), so moving a kind between classes
 * or changing a threshold is a one-line edit.
 */
export const HARD = 'hard', STURDY = 'sturdy', BREAKABLE = 'breakable', SOFT = 'soft';

export const KINDS = {
  tree: { cls: STURDY },
  pillar: { cls: STURDY },
  bollard: { cls: STURDY },
  hydrant: { cls: STURDY },
  shelter: { cls: STURDY },
  pole: { cls: STURDY },
  lamp: { cls: BREAKABLE, snap: { car: 7, bike: 11 }, keep: 0.7, mass: 120 },
  signal: { cls: BREAKABLE, snap: { car: 10, bike: Infinity }, keep: 0.6, mass: 150 },
  sign: { cls: BREAKABLE, snap: { car: 4, bike: 6 }, keep: 0.85, mass: 30 },
  fence: { cls: BREAKABLE, snap: { car: 4, bike: 6.5 }, keep: 0.8, mass: 40 },
  bin: { cls: BREAKABLE, snap: { car: 3, bike: 5 }, keep: 0.9, mass: 20 },
  sapling: { cls: BREAKABLE, snap: { car: 5, bike: 8 }, keep: 0.75, mass: 50 },
  bush: { cls: SOFT, drag: { car: 0.6, bike: 1.5, foot: 1.2 } },
};

/** Sturdy rebound: restitution eases from `hi` at a nudge to `lo` at `ref` m/s; a head-on hit keeps 1 - `grip` of the sliding speed. */
export const BOUNCE = { hi: 0.45, lo: 0.08, ref: 18, grip: 0.4 };
/** Knocked props come back after `min`–`max` s, once they are out of the camera's view or `clear` m away. */
export const RESPAWN = { min: 60, max: 120, clear: 45, cap: 32 };

export const classOf = (kind) => (kind && KINDS[kind] ? KINDS[kind].cls : HARD);

/** Seeded respawn delay for a prop at (x, z), in s. */
export function respawnDelay(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return RESPAWN.min + (RESPAWN.max - RESPAWN.min) * (s - Math.floor(s));
}

/**
 * Response of a prop of `kind` hit by a `mover` ('car', 'bike' or 'foot') closing at `vn` m/s (> 0, into the prop)
 * and sliding at `vt` m/s along it. Returns the action and the velocity after: `vn` is the speed still into the prop
 * (negative when it rebounds), `vt` the sliding speed, `shake` a 0–1 jolt.
 */
export function respond(kind, mover, vn, vt) {
  const K = kind ? KINDS[kind] : null, cls = K ? K.cls : HARD;
  if (cls === SOFT) return { act: 'pass', vn, vt, shake: 0 };
  if (cls === HARD || mover === 'foot') return { act: 'block', vn: 0, vt, shake: 0 };
  if (cls === BREAKABLE && vn >= K.snap[mover]) return { act: 'snap', vn: vn * K.keep, vt, shake: Math.min(0.4, vn / 40) };
  const e = BOUNCE.hi + (BOUNCE.lo - BOUNCE.hi) * Math.min(1, vn / BOUNCE.ref), head = vn / (Math.hypot(vn, vt) || 1);
  return { act: 'bounce', vn: -e * vn, vt: vt * (1 - BOUNCE.grip * head), shake: Math.min(1, vn / 15) };
}

/** Velocity kept after `dt` s inside a soft prop of `kind`. */
export function softKeep(kind, mover, dt) {
  const K = KINDS[kind];
  return K?.cls === SOFT ? Math.exp(-(K.drag[mover] ?? 0) * dt) : 1;
}
