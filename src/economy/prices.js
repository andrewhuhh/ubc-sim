import { LOOT, CONDITIONS } from '../activities/fishing/fishloot.js';
import { FABLED } from '../activities/fishing/fableddata.js';
import { CROPS, TIERS as TIERS_LABEL } from '../activities/farm/farmloot.js';
import { FUNGI } from '../activities/foraging/fungiloot.js';
import { PRODUCE } from '../activities/farm/farmproduce.js';
import { BOXES, WEAR, wearBand } from '../player/cosmeticdata.js';

export const CATEGORIES = { fish: 'Fish', shellfish: 'Shellfish', junk: 'Junk', treasure: 'Treasure', produce: 'Produce', flowers: 'Flowers', basket: 'Farm baskets', fungi: 'Mushrooms', seeds: 'Seeds', boxes: 'Boxes', trophies: 'Trophies' };

/** Categories no shop buys back on purpose: boxes are only opened. */
export const KEPT = new Set(['boxes']);

const FISH_TIER = [1.5, 4, 10, 25, 80];
const GARDEN_TIER = [22, 44, 75, 125];
const FUNGI_TIER = [3.5, 9.5, 28, 210];
const SEED_TIER = [0.1, 0.25, 1, 4];
const POINT = 0.08, SHINY = 10, DEEP = 1.4, BASKET = 1.2;
/** A Fabled's trophy mount is worth this share of its bounty (fableddata.js), by size and grade like a catch. */
const MOUNT = 0.6;
/** What landing a Fabled pays (it is released), in cents: its bounty, plus a fifth more per grade. */
export const fabledBounty = (id, g = 0) => Math.round((FABLED.find((f) => f.id === id)?.bounty ?? 0) * (1 + 0.2 * g) * 100);
/** A graded catch's condition (fishloot.js CONDITIONS: Fine, Prime, Pristine) multiplies its value. */
export const CONDITION = [1, 1.05, 1.15, 1.3];

export const OVERRIDES = {
  'catch:ubccard': 0.5, 'catch:textbook': 2, 'catch:cookie': 0.25, 'catch:compass': 3.15, 'catch:lock': 4, 'catch:boot': 0.3, 'catch:cone': 1, 'catch:can': 0.1, 'catch:kelp': 0.6,
  'catch:bottle': 15, 'catch:ironring': 60, 'catch:thunderbird': 500,
};

export const SPECIES = {
  'catch:dungeness': 1.6, 'catch:chinook': 1.3, 'catch:halibut': 1.25, 'catch:sockeye': 1.2, 'catch:dogfish': 0.6, 'catch:ratfish': 0.5, 'catch:goldfish': 0.4, 'catch:carp': 0.6, 'catch:sculpin': 0.6,
  'catch:blackmouth': 1.25, 'catch:pacificcod': 1.1, 'catch:dover': 1.1, 'catch:bluelingcod': 1.15, 'catch:hake': 0.7, 'catch:pollock': 0.8, 'catch:tidepoolsculpin': 0.6, 'catch:gunnel': 0.5, 'catch:tubesnout': 0.5, 'catch:pipefish': 0.6, 'catch:lamprey': 0.6, 'catch:hagfish': 0.4, 'catch:buffalo': 0.7, 'catch:redirishlord': 0.8,
  'produce:garlic': 1.3, 'produce:strawberries': 1.2, 'produce:pumpkin': 1.2,
  'garden:pumpkin': 1.2, 'garden:dogwood': 0.9,
  'fungi:matsutake': 1.8, 'fungi:chanterelle': 1.4, 'fungi:lion': 1.3, 'fungi:amanita': 0.5, 'fungi:turkey': 0.6, 'fungi:conk': 0.7,
};

const FARM = Object.fromEntries(Object.entries(PRODUCE).flatMap(([kind, list]) => list.map(([id, , pts]) => [id, { id, kind, pts, name: id.charAt(0).toUpperCase() + id.slice(1) }])));
const by = (list) => Object.fromEntries(list.map((it) => [it.id, it]));
const span = (v, [lo, hi], cap = 1) => (hi > lo && Number.isFinite(v) ? Math.max(0, Math.min(cap, (v - lo) / (hi - lo))) : 0.5);
const fmtKg = (kg) => (kg < 0.1 ? Math.round(kg * 1000) + ' g' : kg >= 1000 ? (kg / 1000).toFixed(1) + ' t' : kg.toFixed(1) + ' kg');

export const REGISTRY = {
  catch: { list: LOOT.filter((it) => !it.release), cat: (it) => ({ fish: 'fish', junk: 'junk', treasure: 'treasure' })[it.kind] || 'shellfish', base: (it) => (it.kind === 'junk' ? 0.25 : FISH_TIER[it.tier] * (it.deep ? DEEP : 1)), size: (it, e) => (it.kind === 'fish' || it.kind === 'crab' ? 0.7 + 0.8 * span(e.kg, it.kg) : 1) * (e.shiny ? SHINY : 1) * (CONDITION[e.q] ?? 1), detail: (it, e) => [e.kg ? fmtKg(e.kg) : '', CONDITIONS[e.q], e.shiny ? '✦ shiny' : ''].filter(Boolean).join(' · ') },
  produce: { list: Object.values(FARM), cat: (it) => (it.kind === 'flowers' ? 'flowers' : 'produce'), base: (it) => it.pts * POINT, size: () => 1, detail: () => 'UBC Farm' },
  basket: { list: [{ id: 'farm', name: 'UBC Farm basket' }], cat: () => 'basket', base: () => 1, size: (it, e) => BASKET * (1 + 0.04 * (new Set(e.items).size - 1)) * (e.items || []).reduce((s, id) => s + (FARM[id] ? price({ k: 'produce', id }) : 0), 0) / 100, detail: (it, e) => (e.items?.length || 0) + ' items' },
  garden: { list: CROPS, cat: (it) => (it.category === 'Flowers' ? 'flowers' : 'produce'), base: (it) => GARDEN_TIER[it.tier], size: (it, e) => 0.7 + 0.8 * span(e.v, it.range), detail: (it, e) => (Number.isFinite(e.v) ? (it.unit === 'cm' ? e.v.toFixed(1) + ' cm' : fmtKg(e.v)) : '') },
  seed: { list: CROPS.map((it) => ({ ...it, name: it.name + ' seed' })), cat: () => 'seeds', base: (it) => SEED_TIER[it.tier], size: () => 1, detail: (it) => TIERS_LABEL[it.tier] + ' packet' },
  box: { list: BOXES, cat: () => 'boxes', base: (it) => it.price / 100, size: () => 1, detail: () => 'Open in Parcels' },
  trophy: { list: FABLED.map((f) => ({ id: f.id, name: f.trophy, kg: f.kg, bounty: f.bounty })), cat: () => 'trophies', base: (it) => it.bounty * MOUNT, size: (it, e) => (0.8 + 0.4 * span(e.kg, it.kg)) * (CONDITION[e.q] ?? 1), detail: (it, e) => [e.kg ? fmtKg(e.kg) : '', CONDITIONS[e.q]].filter(Boolean).join(' · ') },
  fungi: { list: FUNGI, cat: () => 'fungi', base: (it) => FUNGI_TIER[it.tier], size: (it, e) => 0.7 + 0.8 * span(e.kg, it.kg, 1.25), detail: (it, e) => (e.kg ? fmtKg(e.kg) : '') },
};
const BY = Object.fromEntries(Object.entries(REGISTRY).map(([k, r]) => [k, by(r.list)]));

export const itemOf = (e) => BY[e.k]?.[e.id] || null;
export const sellable = (e) => !!itemOf(e);
export const category = (e) => REGISTRY[e.k].cat(itemOf(e));
export const nameOf = (e) => itemOf(e)?.name || e.id;
export const detailOf = (e) => REGISTRY[e.k].detail(itemOf(e), e);
/** A graded catch's condition name (Fine, Prime, Pristine), or ''. */
export const conditionOf = (e) => ((e.k === 'catch' || e.k === 'trophy') && CONDITIONS[e.q]) || '';
export const baseOf = (k, id) => (OVERRIDES[k + ':' + id] ?? REGISTRY[k].base(BY[k][id])) * (SPECIES[k + ':' + id] ?? 1);

export function price(e) {
  const it = itemOf(e);
  if (!it) return 0;
  return Math.max(1, Math.round(baseOf(e.k, e.id) * REGISTRY[e.k].size(it, e) * 100));
}

/**
 * What every shopkeeper pays for a cosmetic piece (economy/closet.js), in cents: by band, wear, and chromatic. One
 * rate everywhere, with no shop, time, weather or glut modifier. A box's expected resale stays far below its price.
 */
export const PIECE_BAND = [1, 3, 10, 35, 120, 500];
export const piecePrice = (p, w, c) => Math.max(1, Math.round(PIECE_BAND[p.band] * WEAR[wearBand(w)].mult * (p.chroma && Number.isInteger(c) ? 1.5 : 1) * 100));
