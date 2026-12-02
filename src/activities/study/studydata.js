// The study reward: a box from a random seller's theme (player/boxdata.js), a Stylebox three times in four and a
// Reserve Stylebox otherwise. Pure, so the Worker (server/study.js) and the checks load it as is.
import { TIERS, THEMES } from '../../player/boxdata.js';

/** Chance of each tier, by TIERS key. */
export const REWARD = { style: 0.75, reserve: 0.25 };

/** Rolls the box id (a BOX key in player/cosmeticdata.js) a finished session earns. */
export function rewardBox(rand) {
  const key = rand() < REWARD.style ? 'style' : 'reserve', tier = TIERS.find((t) => t.key === key);
  return THEMES[Math.floor(rand() * THEMES.length)].id + tier.id;
}
