import { Shift } from './shift.js';
import { DanceFloor } from './dance.js';
import { VENUES } from './venuedata.js';

const KINDS = { shift: Shift, dance: DanceFloor };

/** The venues in the rebuilt interiors, each on the spots its room's layout tags with its id. */
export function venues(ctx, ui) {
  return VENUES.map((V) => new KINDS[V.kind](ctx, ui, V));
}
