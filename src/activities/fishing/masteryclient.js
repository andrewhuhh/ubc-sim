import { MASTERY_OPEN } from '../../core/flags.js';
import { request } from '../../net/ledger.js';

export const masteryRequest = MASTERY_OPEN ? (op, view) =>
  request({ t: 'mastery', rod: 'predator', op, path: view?.path, rank: view?.rank, resetAt: view?.resetAt }) : null;
