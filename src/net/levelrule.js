/** The player level other players see (server/standing.js levelsOf): its text, the chip a name leads with, and when a name label carries it. */
import { STAFF } from './protocol.js';

/** A name label shows a level within `near` metres and drops it past `far`, so a player standing at the edge doesn't flicker it. */
export const LEVEL = { near: 15, far: 17 };

/** The visible level cosmetic parcels unlock at (buying, opening and the Parcels shelf); server/econ.js reads levelsOf against it. */
export const PARCEL_LEVEL = 1;

/** Whether a visible level (levelsOf, `net.level`; 0 when none is shown yet) opens cosmetic parcels. */
export const parcelsOpen = (level) => Number.isFinite(level) && level >= PARCEL_LEVEL;

/** The chip text for a level ('Lv 5'), or null for none (0, unknown or not a number). */
export const levelText = (level) => (Number.isFinite(level) && level >= 1 ? 'Lv ' + Math.floor(level) : null);

/** Whether a label at distance d metres shows its level, given whether it showed it last frame. */
export const levelOnLabel = (was, d) => d < (was ? LEVEL.far : LEVEL.near);

/** The one chip a name leads with in chat and on its label: a staff role's badge ('Dev', 'Mod', 'Helper'), else the level, else null. */
export function leadChip(level, role) {
  if (role && Object.hasOwn(STAFF.badge, role)) return { text: STAFF.badge[role], staff: true };
  const text = levelText(level);
  return text ? { text, staff: false } : null;
}
