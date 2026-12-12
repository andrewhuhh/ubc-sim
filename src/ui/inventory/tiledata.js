// The inventory's baked tile sheets (tools/bake-thumbs.mjs, render/thumbsheets.js), 128 px like the grid's cards, and
// the same cells at 288 px for the detail page (fetched only when one opens).
// Clothing: one sheet per box theme and per collection (its pieces in their first colourway), every piece in every variant drawn as baked at sheet id <theme>.0 (pattern
// seed 0). Other items: one sheet per category, keyed by kind and id (a shiny catch has its own cell).
// Photos and baskets show what's on them, and tools depend on the player, so those stay live. Pure data, so the bake
// and tools/thumbsets.mjs load it in Node.
import { CATALOG, COLLECTIONS, PIECE, THEMES, listed } from '../../player/cosmeticdata.js';
import { REGISTRY, category, itemOf } from '../../economy/prices.js';
import { sheetKey, sheetKeys } from '../parcels/sheetdata.js';

export const CLOTHES = { size: 128, cols: 16, index: 'data/thumbs/clothes/index.json' };
export const ITEMS = { size: 128, cols: 16, index: 'data/thumbs/items/index.json' };
export const CLOTHES_BIG = { size: 288, cols: 16, index: 'data/thumbs/clothes-288/index.json' };
export const ITEMS_BIG = { size: 288, cols: 16, index: 'data/thumbs/items-288/index.json' };
export const LOOK_FIRST = { size: 128, cols: 16, index: 'data/thumbs/look-first/index.json' };

/** The Look closet's page size and default order: rarest first, then by name. */
export const LOOK_PAGE = 48;
export const byRarity = (a, b) => PIECE[b.id].band - PIECE[a.id].band || PIECE[a.id].name.localeCompare(PIECE[b.id].name);

/**
 * A new player's first Look closet page (nothing owned, default filters and order) as clothing cell keys. It spans every theme's sheet, so it gets one small sheet of its own (sheet id `first`).
 */
export const lookFirstKeys = () => CATALOG.filter(listed).map((p) => ({ id: p.id })).sort(byRarity).slice(0, LOOK_PAGE).map((x) => sheetKey(x.id, PIECE[x.id].chroma ? 0 : undefined));
/** Kinds with no baked cell: photos and baskets are drawn live, event awards show an icon (ui/inventory/inventory.js). */
const LIVE = new Set(['photo', 'basket', 'award']);

/** The wear the baked sheets were drawn at, kept so their catalog hash holds until the next bake. Clothes no longer wear. */
export const BAND_WEAR = [0.035];

/** A clothing piece's sheet and cell: [sheet id, key], or null. */
export function clothesTile(id, c) {
  const p = PIECE[id];
  if (p && COLLECTIONS.some((k) => k.id === p.box)) return [p.box + '.0', sheetKey(id)];
  return p && THEMES.some((t) => t.id === p.box) ? [p.box + '.0', sheetKey(id, c)] : null;
}

/** A backpack item's sheet and cell: [sheet id, key], or null for one drawn live. */
export function itemTile(e) {
  if (LIVE.has(e.k) || !itemOf(e)) return null;
  return [category(e), e.k + ':' + e.id + (e.k === 'catch' && e.shiny ? '*' : '')];
}

/** Every clothing sheet's cell keys, by sheet id (theme.0). */
export const clothesSheets = () => Object.fromEntries([...THEMES.map((t) => [t.id + '.0', sheetKeys(t.id)]), ...COLLECTIONS.map((k) => [k.id + '.0', CATALOG.filter((p) => p.box === k.id).map((p) => sheetKey(p.id))])]);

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
