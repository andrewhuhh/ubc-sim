export const REACH = 3, TURN = 0.6, HOLD = 0.08;

export function score(c, from, dir) {
  const dx = c.x - from.x, dz = c.z - from.z, d = Math.hypot(dx, dz);
  const facing = d > 1e-3 ? (dx * dir.x + dz * dir.z) / d : 1;
  return d / REACH + (1 - facing) * TURN;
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
    if (prev != null && (c.key ?? c) === prev) { ks = s; kept = c; }
  }
  return kept && ks <= bs + HOLD ? kept : best;
}
