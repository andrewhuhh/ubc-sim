import { Shift } from './shift.js';
import { DanceFloor } from './dance.js';
import { SpinClass } from './spin.js';
import { Choir } from './choir.js';
import { MerchShop } from './merch.js';
import { HotPot } from './hotpot.js';
import { VENUES } from './venuedata.js';

const KINDS = { shift: Shift, dance: DanceFloor, spin: SpinClass, choir: Choir, merch: MerchShop, hotpot: HotPot };

/** The venues in the rebuilt interiors, each on the spots its room's layout tags with its id. */
export function venues(ctx, ui) {
  return VENUES.map((V) => new KINDS[V.kind](ctx, ui, V));
}
