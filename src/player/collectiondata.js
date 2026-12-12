// Authored collections (AGA-566): pieces added one drop at a time, never generated, with ids <collection>.<slug> that
// are frozen once shipped (tools/catalog-check.mjs). Pure data: player/cosmeticdata.js appends them to CATALOG and
// PIECE and keeps them out of the box POOLS. A piece's band, cat, src and retired belong to Gameplay; base, pattern,
// gfx, c, ways, trim, fx, parts and fills to the garment builders (player/garments.js). src: 'shop' sells in the Shop
// app (economy/shopdrop.js; Campus does); 'held' is in the catalog and priced but sold and dropped by nothing; 'quest'
// is granted by the server only. ways[i] is a colourway
// [name, c1, c2, gfx?] picked by a fit entry's variant index. gfx names a graphic in render/gfxdata.js GFX; a key with no
// entry there draws nothing (the varsity's letter is part of its model).
const NAVY = '#002145', GOLD = '#f2a900', WHITE = '#f4f2ec', HEATHER = '#9aa3ad', BLACK = '#1d1d1f', FOREST = '#2f5d3a', RED = '#a6192e';

/** Collections by id, in the order they shipped. */
export const COLLECTIONS = [{ id: 'campus', name: 'Campus' }, { id: 'homecoming', name: 'Homecoming' }];

const CAMPUS = [
  { id: 'campus.wordmark-hoodie', band: 1, slot: 'top', name: 'UBC Wordmark Hoodie', base: 'hoodie', pattern: 'solid', gfx: 'ubc-wordmark',
    c: [NAVY, GOLD], ways: [['Navy', NAVY, GOLD], ['Heather', HEATHER, NAVY], ['Gold', GOLD, NAVY], ['White', WHITE, NAVY], ['Black', BLACK, GOLD]] },
  { id: 'campus.faculty-hoodie', band: 1, slot: 'top', name: 'Faculty Hoodie', base: 'hoodie', pattern: 'solid', gfx: 'faculty',
    // gfx cell per colourway: faculty name as text. Colours are ours, not official faculty colours.
    c: [NAVY, WHITE], ways: [['Arts', '#5b2a86', WHITE, 'faculty-arts'], ['Science', '#1f5fa8', WHITE, 'faculty-science'], ['Engineering', RED, WHITE, 'faculty-engineering'],
      ['Commerce', BLACK, GOLD, 'faculty-commerce'], ['Forestry', FOREST, WHITE, 'faculty-forestry'], ['Kin', '#d8572a', WHITE, 'faculty-kin']] },
  { id: 'campus.arch-crewneck', band: 2, slot: 'top', name: 'Arched Crewneck', base: 'crewneck', pattern: 'fleece', gfx: 'arch-wordmark',
    // IP hold: the 'Thunderbirds' word waits on Andrew. Until then gfx draws 'UBC' arched and the name is 'Arched Crewneck'.
    c: [NAVY, GOLD], ways: [['Navy', NAVY, GOLD], ['Heather', HEATHER, NAVY], ['Cream', '#efe6d2', NAVY]], hold: 'ip' },
  { id: 'campus.varsity', band: 3, slot: 'top', name: 'Varsity Jacket', base: 'varsity', pattern: 'solid', gfx: 'chenille-u',
    c: [NAVY, GOLD], ways: [['Blue & Gold', NAVY, GOLD], ['Gold & Blue', GOLD, NAVY], ['Black & Cream', BLACK, '#efe6d2']] },
  { id: 'campus.track-jacket', band: 2, slot: 'top', name: 'Campus Track Jacket', base: 'zip', pattern: 'sheen', gfx: 'side-tape',
    c: [NAVY, WHITE], ways: [['Navy', NAVY, WHITE], ['Black', BLACK, GOLD], ['Forest', FOREST, WHITE]] },
  { id: 'campus.rowing-halfzip', band: 2, slot: 'top', name: 'Rowing Club Half-zip', base: 'halfzip', pattern: 'fleece', gfx: 'rowing-sleeve',
    c: [NAVY, WHITE], ways: [['Navy', NAVY, WHITE], ['Grey', HEATHER, NAVY], ['Forest', FOREST, '#efe6d2']] },
  { id: 'campus.storm-tee', band: 1, slot: 'top', name: 'Storm the Wall Tee', base: 'tee', pattern: 'solid', gfx: 'storm-wall',
    c: [WHITE, NAVY], ways: [['White', WHITE, NAVY], ['Gold', GOLD, NAVY], ['Heather', HEATHER, BLACK]] },
  { id: 'campus.sweatpants', band: 0, slot: 'bottom', name: 'Campus Sweatpants', base: 'joggers', pattern: 'solid', gfx: 'leg-wordmark',
    c: [HEATHER, NAVY], ways: [['Heather', HEATHER, NAVY], ['Navy', NAVY, GOLD], ['Black', BLACK, WHITE]] },
  { id: 'campus.ball-cap', band: 0, slot: 'head', name: 'UBC Ball Cap', base: 'cap', pattern: 'solid', gfx: 'cap-ubc',
    c: [NAVY, GOLD], ways: [['Navy', NAVY, GOLD], ['White', WHITE, NAVY], ['Gold', GOLD, NAVY]] },
  { id: 'campus.pompom-beanie', band: 1, slot: 'head', name: 'Pompom Knit Beanie', base: 'pompom', pattern: 'knit',
    c: [NAVY, GOLD], ways: [['Blue & Gold', NAVY, GOLD], ['Cream', '#efe6d2', NAVY], ['Red', RED, WHITE]] },
  { id: 'campus.knit-scarf', band: 0, slot: 'acc', name: 'Knit Scarf', base: 'scarf', pattern: 'knit', trim: 'hem',
    c: [NAVY, GOLD], ways: [['Blue & Gold', NAVY, GOLD]] },
  { id: 'campus.koerner-tote', band: 0, slot: 'bag', name: 'Koerner Tote', base: 'tote', pattern: 'solid', gfx: 'koerner-line',
    c: ['#efe6d2', NAVY], ways: [['Natural', '#efe6d2', NAVY], ['Navy', NAVY, WHITE]] },
  { id: 'campus.backpack', band: 1, slot: 'bag', name: 'Campus Backpack', base: 'backpack', pattern: 'block', gfx: 'campus-patch',
    c: [NAVY, GOLD], ways: [['Navy', NAVY, GOLD], ['Grey', HEATHER, NAVY], ['Black', BLACK, GOLD]] },
  { id: 'campus.grad', band: 3, slot: 'outfit', name: 'Grad Cap & Gown', base: null, pattern: null, c: null, season: 'convocation',
    // Epic, not Legendary, so no set signature. parts follow the legacy outfit shape [base, pattern, c1, c2, trim?].
    parts: { top: ['gown', 'solid', BLACK, GOLD], bottom: ['chinos', 'solid', BLACK, BLACK], shoes: ['boots', 'solid', BLACK, BLACK], extra: ['mortarboard'] } },
  { id: 'campus.prismatic-varsity', band: 5, slot: 'top', name: 'Prismatic Varsity', base: 'varsity', pattern: 'solid', gfx: 'chenille-u',
    c: [NAVY, GOLD], fx: 'iris', src: 'box' },
].map((p) => ({ box: 'campus', trim: null, fx: null, parts: null, fills: null, gfx: null, ways: null, cut: 'u', cat: 'merch', src: 'shop', retired: false, ...p }));

const HOMECOMING = [
  { id: 'homecoming.scarf', box: 'homecoming', band: 2, slot: 'acc', name: 'Homecoming Scarf', base: 'hcscarf', pattern: 'knit',
    c: ['#f2a900', '#002145'], gfx: null, ways: null, trim: null, fx: null, parts: null, fills: null,
    cut: 'u', cat: 'merch', src: 'quest', retired: false },
];

/** Every collection piece, in shipping order. */
export const COLLECTION_PIECES = [...CAMPUS, ...HOMECOMING];

/**
 * Costumes only the cast wears: outfits a locally built avatar can name in its fit (fit.outfit: ['cast.bird']) that
 * are in no catalog, so they are never owned, sold, priced, dropped or sent over the net.
 */
export const CAST = {
  'cast.bird': { id: 'cast.bird', slot: 'outfit', name: 'Campus Bird', parts: { top: ['birdsuit', 'solid', '#1f5fa8', '#d6e6f7'], bottom: ['joggers', 'solid', '#22304a', '#22304a'], shoes: ['sneakers', 'solid', GOLD, '#22304a'], extra: ['birdhood'] } },
};
