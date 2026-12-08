// Fishing from a boat: where a boat may fish and which coast zone its casts belong to. Pure, like the registries,
// so the Worker checks a boat cast with the same answers the game gives (economy/actions.js).
import { SEA } from './fishsea.js';
import { FRENZY_AT, BREACH_AT } from './fishwater.js';
import { ZONES } from './fishzones.js';

/**
 * A boat fishes while it drifts slower than `drift` m/s. The server takes a boat cast thrown from the sea (within one
 * mask cell), in the nearest coast zone, within `near` m of where the region last placed the player in a vehicle (or on
 * a charter's deck, grown by `deck` m: world/charterdata.js charterAt at that moment), no more than `fresh` ms ago. Any
 * cast thrown more than `reach` m from where the region last placed the player is refused.
 */
export const BOAT_FISH = { drift: 1.2, near: 15, fresh: 10000, reach: 40, deck: 2 };

const ROWS = SEA.rows.map((runs) => {
  const out = [];
  for (let i = 0, x = 0; i < runs.length; x += runs[i++]) if (i % 2) out.push([x, x + runs[i]]);
  return out;
});
const cellSea = (i, j) => j >= 0 && j < ROWS.length && ROWS[j].some(([a, b]) => i >= a && i < b);

/** True when (x, z) is on the sea, or within one mask cell of it. */
export function seaAt(x, z) {
  const i = Math.floor((x - SEA.x0) / SEA.cell), j = Math.floor((z - SEA.z0) / SEA.cell);
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (cellSea(i + di, j + dj)) return true;
  return false;
}

const POINTS = [...Object.entries(BREACH_AT), ...Object.entries(FRENZY_AT)]
  .filter(([id]) => ZONES[id] && !ZONES[id].fresh)
  .flatMap(([id, pts]) => pts.map(([x, z]) => [x, z, id]));

/** The coast zone a cast from a boat at (x, z) belongs to: the one with the nearest frenzy or breach point. */
export function offshoreZone(x, z) {
  let best = null, bd = Infinity;
  for (const [px, pz, id] of POINTS) {
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) {
      bd = d;
      best = id;
    }
  }
  return best;
}

/**
 * How far (m) the boat at (x, z) is from the coast: the distance to the nearest land cell of the sea mask, looked for
 * out to `max` m (max when none is that close). Past the mask's edge counts as open sea.
 */
export function coastDist(x, z, max = 500) {
  const i0 = Math.floor((x - SEA.x0) / SEA.cell), j0 = Math.floor((z - SEA.z0) / SEA.cell), R = Math.ceil(max / SEA.cell);
  const land = (i, j) => i >= 0 && i < SEA.w && j >= 0 && j < ROWS.length && !cellSea(i, j);
  let best = max;
  for (let r = 0; r <= R && r * SEA.cell < best; r++) {
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !land(i0 + di, j0 + dj)) continue;
      best = Math.min(best, Math.max(0, Math.hypot(di, dj) - 0.5) * SEA.cell);
    }
  }
  return best;
}
