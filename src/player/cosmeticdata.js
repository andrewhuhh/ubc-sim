// The cosmetics catalog: base garments, patterns, rarity bands, wear bands and the box pools each shopkeeper
// sells. Pure data: the economy (economy/closet.js, prices.js), the Worker and tools all load it. Commons and
// uncommons are generated from each box's bases, colourways and patterns; rares from its bases and trims;
// epics, exotics and legendary outfits are authored. Ids are stable: <box>.<base>.<pattern>.<colour>[.<trim>]
// for generated pieces and <box>.<e|x|l>.<slug> for authored ones.

import { THEMES, TIERS } from './boxdata.js';

export { THEMES, TIERS };

export const SLOTS = ['top', 'bottom', 'shoes', 'head', 'eyes', 'bag', 'acc'];

export const BASES = {
  tee: ['top', 'Tee'], longsleeve: ['top', 'Longsleeve'], tank: ['top', 'Tank'], polo: ['top', 'Polo'], crewneck: ['top', 'Crewneck'],
  hoodie: ['top', 'Hoodie'], zip: ['top', 'Zip Jacket'], flannel: ['top', 'Flannel'], windbreaker: ['top', 'Windbreaker'], vest: ['top', 'Puffer Vest'],
  jeans: ['bottom', 'Jeans'], chinos: ['bottom', 'Chinos'], shorts: ['bottom', 'Shorts'], joggers: ['bottom', 'Joggers'], cargo: ['bottom', 'Cargos'], skirt: ['bottom', 'Skirt'], overalls: ['bottom', 'Overalls'],
  sneakers: ['shoes', 'Sneakers'], hightops: ['shoes', 'High-tops'], boots: ['shoes', 'Boots'], sandals: ['shoes', 'Sandals'], gumboots: ['shoes', 'Gumboots'], clogs: ['shoes', 'Clogs'],
  cap: ['head', 'Cap'], beanie: ['head', 'Beanie'], bucket: ['head', 'Bucket Hat'], sunhat: ['head', 'Sun Hat'], beret: ['head', 'Beret'], headband: ['head', 'Headband'], visor: ['head', 'Visor'],
  roundglasses: ['eyes', 'Round Glasses'], squareglasses: ['eyes', 'Square Glasses'], sunglasses: ['eyes', 'Sunglasses'], goggles: ['eyes', 'Goggles'],
  backpack: ['bag', 'Backpack'], tote: ['bag', 'Tote'], sling: ['bag', 'Sling Bag'], messenger: ['bag', 'Messenger'], fannypack: ['bag', 'Fanny Pack'],
  scarf: ['acc', 'Scarf'], bandana: ['acc', 'Bandana'], chain: ['acc', 'Chain'], watch: ['acc', 'Watch'], gloves: ['acc', 'Gloves'],
};

/** Patterns the wear shader draws (index = its id there), with the word they add to a name. */
export const PATTERNS = { solid: [0, ''], stripe: [1, 'Striped'], pinstripe: [2, 'Pinstripe'], gingham: [3, 'Gingham'], plaid: [4, 'Plaid'], block: [5, 'Colourblock'], camo: [6, 'Camo'], dots: [7, 'Polka'], tiedye: [8, 'Tie-dye'], ringer: [9, 'Ringer'] };

/** Trims: small geometry details on rares and up, with the word they add. Exotic effects (fx) are drawn by the shader. */
export const TRIMS = { piping: 'Piped', patch: 'Patched', hem: 'Contrast', logo: 'Crest', reflect: 'Reflective' };
export const FX = { reflect: 'reflective', glow: 'glow trim', iris: 'iridescent' };

/** Rarity bands, lowest first: name, colour and the chance a box rolls it. */
export const BANDS = [
  { id: 'common', name: 'Common', color: '#b8c0c8', rate: 0.62 },
  { id: 'uncommon', name: 'Uncommon', color: '#5cd65c', rate: 0.25 },
  { id: 'rare', name: 'Rare', color: '#3e9eff', rate: 0.09 },
  { id: 'epic', name: 'Epic', color: '#b065ff', rate: 0.03 },
  { id: 'exotic', name: 'Exotic', color: '#ff5ab0', rate: 0.008 },
  { id: 'legendary', name: 'Legendary', color: '#ffc21a', rate: 0.002 },
];

/** Wear bands: the top of each range, the patchwork score of a cloth in it and its price multiplier. */
export const WEAR = [
  { name: 'Pristine', max: 0.07, score: 0.75, mult: 1.15 },
  { name: 'Lightly worn', max: 0.15, score: 0.65, mult: 1 },
  { name: 'Worn', max: 0.38, score: 0.5, mult: 0.85 },
  { name: 'Well-worn', max: 0.45, score: 0.4, mult: 0.7 },
  { name: 'Battle-scarred', max: 1, score: 0.25, mult: 0.55 },
];
export const wearBand = (w) => WEAR.findIndex((b) => w <= b.max);

/** Chromatic legendaries come in five colourways with these weights (the last is the rare Prismatic one). */
export const CHROMA_WEIGHTS = [40, 25, 20, 12, 3];

const words = (...w) => w.filter(Boolean).join(' ');

function generate(box) {
  const out = [];
  const piece = (band, slot, id, name, base, pattern, c, trim, extra = {}) => out.push({ id, box: box.id, band, slot, name, base, pattern, c, trim: trim || null, ...extra });
  box.bases.forEach((b) => box.colours.forEach(([k, n, c1, c2]) => piece(0, BASES[b][0], box.id + '.' + b + '.solid.' + k, words(n, BASES[b][1]), b, 'solid', [c1, c2])));
  box.bases.forEach((b, i) => box.patterns.forEach((p, j) => {
    for (let m = 0; m < 3; m++) {
      const [k, n, c1, c2] = box.colours[(i + j * 3 + m * 4) % 10];
      piece(1, BASES[b][0], box.id + '.' + b + '.' + p + '.' + k, words(n, PATTERNS[p][1], BASES[b][1]), b, p, [c1, c2]);
    }
  }));
  for (let r = 0; r < 16; r++) {
    const b = box.bases[r % 12], p = box.patterns[r % 3], t = box.trims[Math.floor(r / 12)], [k, n, c1, c2] = box.colours[(r * 7) % 10];
    piece(2, BASES[b][0], box.id + '.' + b + '.' + p + '.' + k + '.' + t, words(TRIMS[t], n, PATTERNS[p][1], BASES[b][1]), b, p, [c1, c2], t);
  }
  for (const e of box.epic) piece(3, BASES[e.base][0], box.id + '.e.' + e.slug, e.name, e.base, e.pattern, e.c, e.trim);
  for (const e of box.exotic) piece(4, BASES[e.base][0], box.id + '.x.' + e.slug, e.name, e.base, e.pattern, e.c, e.trim in TRIMS ? e.trim : null, { fx: e.trim in FX ? e.trim : null });
  for (const l of box.legendary) piece(5, 'outfit', box.id + '.l.' + l.slug, l.name, null, null, null, null, { parts: l.parts, ...(l.chroma ? { chroma: l.chroma } : {}) });
  return out;
}

/** Every piece, and the pieces of each box by band. */
export const CATALOG = THEMES.flatMap(generate);
export const PIECE = Object.fromEntries(CATALOG.map((p) => [p.id, p]));
/** Pieces of each theme by band (a piece's box is its theme). */
export const POOLS = Object.fromEntries(THEMES.map((t) => [t.id, BANDS.map((_, i) => CATALOG.filter((p) => p.box === t.id && p.band === i))]));
/** Every box on sale: each theme in each tier. */
export const BOXES = THEMES.flatMap((t) => TIERS.map((k) => ({ id: t.id + k.id, name: t.name + k.name, theme: t.id, tier: k.key, shop: t.shop, price: k.price, rates: k.rates, wearMax: t.wearMax, paper: t.paper, string: t.string })));
export const BOX = Object.fromEntries(BOXES.map((b) => [b.id, b]));
export const BY_BAND = BANDS.map((_, i) => CATALOG.filter((p) => p.band === i));

/** A piece's name with its chromatic variant, when it has one. */
export const pieceName = (p, c) => (p.chroma && Number.isInteger(c) ? p.name + ' · ' + p.chroma[c][0] : p.name);
