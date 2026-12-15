import { MASTERY_OPEN } from '../../core/flags.js';
import { request } from '../../net/ledger.js';

let rank = 0;
export const drawRank = () => rank;
export const masteryRequest = MASTERY_OPEN ? async (op, view) => {
  const result = await request({ t: 'mastery', rod: 'predator', op, rank: view?.rank, resetAt: view?.resetAt });
  rank = result.mastery?.rank ?? 0;
  return result;
} : null;
