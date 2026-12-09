// Map bounds (AGA-437), one pure registry the game, the Worker and the tools share. Rects are [x0, z0, x1, z1] in metres
// from the UBC origin (x east, z south), the layout data.bounds uses.
// CONTENT is the box tools/build_campus_data.py bakes (data.bounds): the baked rasters (vegetation, the fishing sea
// mask) decode from its min corner, so it only ever grows east and south. Nothing reads it as the play edge.
// SAFE is where the player may be. Past it a countdown of OUT.count s runs and then the player is sent back to RETURN;
// within OUT.warn m inside it, heading out, the edge is pointed out. HARD is SAFE grown by HARD_PAD on every side: the
// last-resort wall the client clamps to and past which the region drops a state. HARD_PAD leaves the fastest legal
// speed (vehicledata.js TOP_SPEED, 60 m/s) its 4 s with room to spare, so a player is sent back before reaching it.
// RETURN is the Martha Piper Fountain: the region grants a jump that lands within RETURN.r m of it, once it has had the
// player outside SAFE for OUT.count - OUT.grace s and the client asks (server/region.js back). A state past HARD by more
// than WALL.slack m is dropped and the client is sent the position the region holds, at most once per WALL.every ms.
export const CONTENT = [-2070.5, -2432.6, 2075.2, 2310];
export const SAFE = [-2370, -2732, 2075.2, 2310];
export const HARD_PAD = 400;
export const HARD = SAFE.map((v, i) => (i < 2 ? v - HARD_PAD : v + HARD_PAD));
export const OUT = { count: 4, warn: 40, grace: 0.5 };
export const RETURN = { x: -602.8, z: -474.5, r: 40 };
export const WALL = { slack: 5, every: 1000 };

/** True when (x, z) lies in rect r grown by pad m (shrunk when pad is negative). */
export function within(r, x, z, pad = 0) {
  return x >= r[0] - pad && x <= r[2] + pad && z >= r[1] - pad && z <= r[3] + pad;
}

/** How far (m) (x, z) lies outside rect r, 0 inside; negative inside, by the distance to the nearest edge, when signed. */
export function beyond(r, x, z, signed = false) {
  const dx = Math.max(r[0] - x, x - r[2]), dz = Math.max(r[1] - z, z - r[3]);
  if (dx > 0 || dz > 0) return Math.hypot(Math.max(0, dx), Math.max(0, dz));
  return signed ? Math.max(dx, dz) : 0;
}

/** Clamps p ({ x, z }) into rect r shrunk by pad m, in place; returns whether it moved. */
export function clampInto(r, p, pad = 0) {
  const x = Math.min(r[2] - pad, Math.max(r[0] + pad, p.x)), z = Math.min(r[3] - pad, Math.max(r[1] + pad, p.z));
  const moved = x !== p.x || z !== p.z;
  p.x = x;
  p.z = z;
  return moved;
}

/** True when (x, z) is where a granted return lands: within RETURN.r m of the fountain. */
export function atReturn(x, z) {
  return Math.hypot(x - RETURN.x, z - RETURN.z) <= RETURN.r;
}

/** The region's hard wall: true when a state at (x, z) lies past HARD by more than WALL.slack m. */
export function pastWall(x, z) {
  return !within(HARD, x, z, WALL.slack);
}

/** The region's record of when a player went outside SAFE: 0 inside, else the first time (ms) it saw them out. */
export function outSince(since, x, z, now) {
  return within(SAFE, x, z) ? 0 : since || now;
}

/** Whether the region grants the return to the fountain: it holds the player outside SAFE and has for long enough. */
export function mayReturn(pos, since, now) {
  return !!pos && !within(SAFE, pos.x, pos.z) && since > 0 && now - since >= (OUT.count - OUT.grace) * 1000;
}
