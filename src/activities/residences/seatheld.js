// Whether a shared room's seat reads as taken on this client (residences/visits.js). The region answers a seat claim to
// the claimer only (VISIT in net/protocol.js), so a seat reads as taken when the room refused it to you in the last
// TAKEN.ms or another player's movement state is seated within TAKEN.r m of its spot. A seat that holds more than one
// (VISIT.seats, the bed) never reads as taken.
import { VISIT } from '../../net/protocol.js';

export const TAKEN = { ms: 10000, r: 0.3 };

/** key, (x, z) the seat's world spot, peers (net.peers values), until (ms the last refusal holds to, performance.now clock), now. */
export function seatTaken(key, x, z, peers, until = 0, now = 0) {
  if ((VISIT.seats[key] ?? 1) > 1) return false;
  if (now < until) return true;
  for (const p of peers) {
    const s = p?.state;
    if (s?.mode === 'sit' && Math.hypot(s.x - x, s.z - z) < TAKEN.r) return true;
  }
  return false;
}
