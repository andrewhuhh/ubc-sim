// The baked thumbnail sheets (tools/bake-thumbs.mjs): one WebP per box theme holding every piece of its pools in every
// variant, a cell each, in the order sheetKeys lists them. Pure data, so the bake and tools/thumbs-check.mjs load it in Node.
import { POOLS } from '../../player/cosmeticdata.js';

export const SHEET = { size: 144, cols: 16, dir: 'data/thumbs/', index: 'data/thumbs/index.json' };

/** A piece's cell key in a variant (c: the chroma index, or undefined). */
export const sheetKey = (id, c) => id + ':' + (Number.isInteger(c) ? c : '');

/** A theme's cell keys, every band's pool in order, each piece once per chroma variant. */
export function sheetKeys(theme) {
  return (POOLS[theme] || []).flat().flatMap((p) => (p.chroma ? p.chroma.map((_, c) => sheetKey(p.id, c)) : [sheetKey(p.id)]));
}
