// Fishing from a boat: where a boat may fish and which coast zone its casts belong to. Pure, like the registries,
// so the Worker checks a boat cast with the same answers the game gives (economy/actions.js).
import { SEA } from './fishsea.js';
import { FRENZY_AT, BREACH_AT } from './fishwater.js';
import { ZONES } from './fishzones.js';
import { noCommons } from './fishloot.js';

/**
 * A boat fishes while it drifts slower than `drift` m/s. The server takes a boat cast thrown from the sea (within one
 * mask cell), in the nearest coast zone, within `near` m of where the region last placed the player in a vehicle (or on
 * a charter's deck, grown by `deck` m: the region's `deck` for that place, by its hull records, or world/charterdata.js charterAt at that moment), no more than `fresh` ms ago. Any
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

/**
 * How far (m) a salt cast may be thrown from the nearest sea cell of the mask: the shore's reach inland (fishing/coast.js
 * SHORE, at most 36 m from a sea cell's middle on today's terrain) with a margin, and how much nearer (m) another coast
 * zone's frenzy or breach point may lie than the claimed zone's (25.6 m at most along today's shore).
 */
/** Deep sea: open water at least `off` m from the coast (coastDist), the Bluewater rod's line. No junk bites there, and the grapnel finds no bottom. `note` is the heads-up on the way in. */
export const DEEP_SEA = { off: 250, note: 'Deep sea · no junk out here' };

/** True when (x, z) is in the deep sea. */
export const deepSea = (x, z) => seaAt(x, z) && coastDist(x, z, DEEP_SEA.off) >= DEEP_SEA.off;

/** Perfect casts on a specialty rod that toast "no Commons" (fishloot.js noCommons) before it goes quiet. */
export const NO_COMMON_TOASTS = 3;

/**
 * Whether a cast's line (`tags`, on `rod`) toasts "no Commons": only from shore, never from a boat (its deck too) or
 * from the deep sea (`from`, [x, z]), and only while `seen` such toasts are under NO_COMMON_TOASTS.
 */
export const commonsToast = (rod, tags, boat, from, seen) => noCommons(rod, tags) && !boat && !(from && deepSea(...from)) && seen < NO_COMMON_TOASTS;

export const SALT_CAST = { inland: 44, slack: 40 };

/** The distance (m) from (x, z) to the middle of the nearest sea cell of the mask, looked for out to `max` m (Infinity when none is that close). */
export function seaDist(x, z, max = SALT_CAST.inland) {
  const i0 = Math.floor((x - SEA.x0) / SEA.cell), j0 = Math.floor((z - SEA.z0) / SEA.cell), R = Math.ceil(max / SEA.cell) + 1;
  let best = Infinity;
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
    if (!cellSea(i0 + di, j0 + dj)) continue;
    best = Math.min(best, Math.hypot(SEA.x0 + (i0 + di + 0.5) * SEA.cell - x, SEA.z0 + (j0 + dj + 0.5) * SEA.cell - z));
  }
  return best <= max ? best : Infinity;
}

/**
 * True when a cast into the coast zone `zone` may be thrown from (x, z): from the sea or a shore within SALT_CAST.inland
 * of it, with the zone's nearest frenzy or breach point no more than SALT_CAST.slack m further than any zone's, so a
 * cast can't come from far inland or claim a coast zone across the campus.
 */
export function saltCastFrom(x, z, zone) {
  if (seaDist(x, z) > SALT_CAST.inland) return false;
  let all = Infinity, mine = Infinity;
  for (const [px, pz, id] of POINTS) {
    const d = Math.hypot(px - x, pz - z);
    if (d < all) all = d;
    if (id === zone && d < mine) mine = d;
  }
  return mine - all <= SALT_CAST.slack;
}

/** The boat fishing stands in: the vehicle being driven when it is a boat, else the charter `deck` ({ speed }, charters.js, moving or at anchor) underfoot, or null. */
export const boatOf = (driving, deck) => (driving?.it?.T.spec.boat ? driving : deck || null);

/**
 * Why a rod can't come out or change hands now, or '': not with a line out (`line`), from a boat only while it drifts
 * under BOAT_FISH.drift (`boat`, its `speed` m/s), as on foot otherwise, never from another vehicle, the bike or a swim.
 */
export function rodWhy({ line = false, boat = false, speed = 0, driving = false, riding = false, swimming = false }) {
  if (line) return 'Reel in first';
  if (boat) return Math.abs(speed) <= BOAT_FISH.drift ? '' : 'Slow down to fish';
  return driving ? 'Get out of the vehicle to fish' : riding ? 'Get off the bike to fish' : swimming ? 'Get out of the water to fish' : '';
}
