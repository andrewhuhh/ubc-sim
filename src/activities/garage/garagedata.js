// The personal vehicles' baked thumbnail sheets (tools/bake-thumbs.mjs, drawn by garage/carshot.js): every kind the
// Marketplace sells (economy/prices.js VEHICLES) in each of its CAR_PAINTS paints, keyed 'kind:paint'.
import { VEHICLES, CAR_PAINTS } from '../../economy/prices.js';

export const CAR_THUMBS = { size: 128, cols: 10, index: 'data/thumbs/cars/index.json' };
export const CAR_THUMBS_BIG = { size: 288, cols: 10, index: 'data/thumbs/cars-288/index.json' };
/** The sheets' cells, by sheet id: one sheet, `all`. */
export const carSheets = () => ({ all: Object.keys(VEHICLES).flatMap((id) => Array.from({ length: CAR_PAINTS }, (_, p) => id + ':' + p)) });
