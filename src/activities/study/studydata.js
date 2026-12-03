// The study reward: a fixed set of boxes per session length, each from a random seller's theme (player/boxdata.js).
// Pure, so the Worker (server/study.js) and the checks load it as is.
import { TIERS, THEMES } from '../../player/boxdata.js';

/** The box tiers (TIERS keys) a finished session earns, by its length in minutes (STUDY.mins in net/protocol.js). */
export const REWARD = { 25: ['style', 'style'], 50: ['reserve', 'style'] };

/** The box ids (BOX keys in player/cosmeticdata.js) a finished session of `mins` earns, each in a random theme. */
export function rewardBoxes(mins, rand) {
  return REWARD[mins].map((key) => THEMES[Math.floor(rand() * THEMES.length)].id + TIERS.find((t) => t.key === key).id);
}
