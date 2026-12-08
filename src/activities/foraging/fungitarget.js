// Which mushroom cluster E harvests: the clusters in reach become candidates of the faced pick (core/interact.js), so
// the one the camera faces wins, with its hold margin against flicker, and the winner's outline (render/highlight.js)
// is drawn on that cluster alone (fungimodel.js clusterProxy). No three.js here, so tools/interact-check.mjs runs it.
/** How far a cluster can be harvested from: across the ground and up or down. */
export const REACH = 2.2, RISE = 2;
/** How much of the sight line from the chest to a cluster must be clear; the last stretch may touch its trunk or ground. */
export const CLEAR = 0.85;

/** A cluster's meshes as [geometry, world matrix, colour] parts, from its built and placed root. */
export function clusterParts(root) {
  const parts = [];
  root.traverse((o) => { if (o.isMesh) parts.push([o.geometry, o.matrixWorld.clone(), o.material.color]); });
  return parts;
}

/** The radius of a cluster's footprint around its spawn point, for the faced pick's disc. */
export function radiusOf(spawn) {
  let r = 0.2;
  for (const [, m] of spawn.parts) r = Math.max(r, Math.hypot(m.elements[12] - spawn.x, m.elements[14] - spawn.z) + 0.08);
  return Math.min(r, 0.6);
}

/** The clusters a player at `pos` can reach, leaving out any `blocked(spawn)` says sits behind a wall. */
export function inReach(spawns, pos, blocked = () => false) {
  const out = [];
  for (const s of spawns) {
    if (Math.hypot(s.x - pos.x, s.z - pos.z) < REACH && Math.abs(s.y0 - pos.y) < RISE && !blocked(s)) out.push(s);
  }
  return out;
}

/** The faced pick's candidates for the clusters in reach, keyed by the spawn so the pick holds it: `harvest(spawn)` is E and `outline(spawn)` the object to highlight. */
export const candidates = (list, hint, harvest, outline) => list.map((spawn) => ({
  key: spawn, x: spawn.x, z: spawn.z, r: spawn.r ??= radiusOf(spawn),
  prompt: hint + ' Harvest ' + spawn.spec.name, act: () => harvest(spawn), hl: { object: outline(spawn) },
}));
