// A backpack item as a model, for its inventory tile, the hands, shop counters and the residence locker: a fungus
// cluster, a parcel, or the carried shape (carry/carrymodels.js). Shared with the tile bake (tools/bake-thumbs.mjs).
import { heldModel } from '../../activities/carry/carrymodels.js';
import { fungiBagModel } from '../../activities/foraging/fungimodel.js';
import { BOX } from '../../player/cosmeticdata.js';
import { makeParcel } from '../parcels/parcelmodels.js';

/** The inventory tile view of an item, and of a photo card (face on). */
export const ITEM_VIEW = { yaw: 0.6, elev: 0.5, pad: 1.05 };
export const PHOTO_VIEW = { yaw: 0, elev: 0.05, pad: 1.05 };

/** e: a backpack entry; fishModels: the fishing LootModels. */
export function bagItemModel(e, fishModels) {
  return (e.k === 'fungi' && fungiBagModel(e.id)) || (e.k === 'box' && BOX[e.id] && makeParcel(e.id).group) || heldModel(e, fishModels).object;
}
