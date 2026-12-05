// The inventory's baked tile sheets (tools/bake-thumbs.mjs, render/thumbsheets.js), 128 px like the grid's cards, and
// the same cells at 288 px for the detail page (fetched only when one opens).
// Clothing: one sheet per box theme and wear band, every piece in every variant drawn at the band's middle wear
// (pattern seed 0). Other items: one sheet per category, keyed by kind and id (a shiny catch has its own cell).
// Photos and baskets show what's on them, and tools depend on the player, so those stay live. Pure data, so the bake
// and tools/thumbs-check.mjs load it in Node.
import { PIECE, THEMES, WEAR, wearBand } from '../../player/cosmeticdata.js';
import { REGISTRY, category, itemOf } from '../../economy/prices.js';
import { sheetKey, sheetKeys } from '../parcels/sheetdata.js';

export const CLOTHES = { size: 128, cols: 16, index: 'data/thumbs/clothes/index.json' };
export const ITEMS = { size: 128, cols: 16, index: 'data/thumbs/items/index.json' };
export const CLOTHES_BIG = { size: 288, cols: 16, index: 'data/thumbs/clothes-288/index.json' };
export const ITEMS_BIG = { size: 288, cols: 16, index: 'data/thumbs/items-288/index.json' };
const LIVE = new Set(['photo', 'basket']);

/** The wear each band's tiles are drawn at: the middle of the band. */
export const BAND_WEAR = WEAR.map((b, i) => +(((i ? WEAR[i - 1].max : 0) + b.max) / 2).toFixed(3));

/** A clothing copy's sheet and cell: [sheet id, key], or null. */
export function clothesTile(id, c, w) {
  const p = PIECE[id];
  return p && THEMES.some((t) => t.id === p.box) ? [p.box + '.' + wearBand(w ?? 0), sheetKey(id, c)] : null;
}

/** A backpack item's sheet and cell: [sheet id, key], or null for one drawn live. */
export function itemTile(e) {
  if (LIVE.has(e.k) || !itemOf(e)) return null;
  return [category(e), e.k + ':' + e.id + (e.k === 'catch' && e.shiny ? '*' : '')];
}

/** Every clothing sheet's cell keys, by sheet id (theme.band). */
export const clothesSheets = () => Object.fromEntries(THEMES.flatMap((t) => WEAR.map((_, b) => [t.id + '.' + b, sheetKeys(t.id)])));

/** Every item sheet's cell keys, by category. */
export function itemSheets() {
  const out = {};
  for (const [k, r] of Object.entries(REGISTRY)) {
    if (LIVE.has(k)) continue;
    for (const it of r.list) for (const shiny of k === 'catch' ? [false, true] : [false]) {
      const [sheet, key] = itemTile({ k, id: it.id, shiny });
      (out[sheet] ??= []).push(key);
    }
  }
  return out;
}
