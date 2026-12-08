/** The player level other players see (server/standing.js levelsOf): its text, and when a name label carries it. */

/** A name label shows a level within `near` metres and drops it past `far`, so a player standing at the edge doesn't flicker it. */
export const LEVEL = { near: 15, far: 17 };

/** The chip text for a level ('Lv 5'), or null for none (0, unknown or not a number). */
export const levelText = (level) => (Number.isFinite(level) && level >= 1 ? 'Lv ' + Math.floor(level) : null);

/** Whether a label at distance d metres shows its level, given whether it showed it last frame. */
export const levelOnLabel = (was, d) => d < (was ? LEVEL.far : LEVEL.near);
