export const REACH = 3, TURN = 0.6, HOLD = 0.08;
/** Default interaction radius of a candidate, another player's body capsule, the aim cone's half-angle and the extra radius the current target keeps. */
export const R = 0.4, BODY = 0.35, CONE = 0.45, STICK = 0.15;
const TIER = 10;

/** Angle in radians between the view direction and the nearest edge of a candidate's volume (a disc of radius r), 0 when the view ray hits it. */
export function aimAngle(c, from, dir, r = c.r ?? R) {
  const dx = c.x - from.x, dz = c.z - from.z, d = Math.hypot(dx, dz);
  if (d <= r) return 0;
  const along = dx * dir.x + dz * dir.z, off = Math.abs(dx * dir.z - dz * dir.x);
  return Math.max(0, Math.atan2(off, along) - Math.asin(r / d));
}

/**
 * Lower is better. Tiers, best first: an object the view ray hits (nearest surface first), a `tight` one (another
 * player) the ray hits, an object inside the aim cone, then any other object by distance and facing. A tight candidate
 * the ray misses scores Infinity, so a player beside you never takes the target.
 */
export function score(c, from, dir, stick = 0) {
  const r = (c.r ?? R) + stick, dx = c.x - from.x, dz = c.z - from.z, d = Math.hypot(dx, dz);
  const ang = aimAngle(c, from, dir, r), gap = Math.max(0, d - r) / REACH;
  if (ang === 0) return (c.tight ? TIER : 0) + gap;
  if (c.tight) return Infinity;
  if (ang <= CONE) return 2 * TIER + ang / CONE + gap * 0.5;
  const facing = d > 1e-3 ? (dx * dir.x + dz * dir.z) / d : 1;
  return 3 * TIER + d / REACH + (1 - facing) * TURN;
}

export function facing(camera, out = { x: 0, z: -1 }) {
  const e = camera.matrixWorld.elements, x = -e[8], z = -e[10], l = Math.hypot(x, z);
  if (l > 1e-4) { out.x = x / l; out.z = z / l; }
  return out;
}

export function pick(cands, from, dir, prev) {
  let best = null, bs = Infinity, kept = null, ks = Infinity;
  for (const c of cands) {
    const s = score(c, from, dir);
    if (s < bs) { bs = s; best = c; }
    if (prev != null && (c.key ?? c) === prev) { ks = score(c, from, dir, STICK); kept = c; }
  }
  return kept && ks < Infinity && ks <= bs + HOLD ? kept : best;
}
