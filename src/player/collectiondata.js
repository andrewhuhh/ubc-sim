// Authored collections (AGA-566): pieces added one drop at a time, never generated, with ids <collection>.<slug> that
// are frozen once shipped (tools/catalog-check.mjs). Pure data: player/cosmeticdata.js appends them to CATALOG and
// PIECE and keeps them out of the box POOLS. A piece's band, cat, src and retired belong to Gameplay; base, pattern,
// gfx, c, ways, trim, fx, parts and fills to the garment builders (player/garments.js). src: 'shop' sells in the Shop
// app (economy/shopdrop.js; Campus and Street do); 'held' is in the catalog and priced but sold and dropped by nothing; 'quest'
// is granted by the server only. ways[i] is a colourway [name, c1, c2, gfx?, pattern?] picked by a fit entry's variant
// index (a fifth entry swaps the pattern for that colourway). fills lists the other slots a piece covers (a dress fills
// 'bottom'). gfx names a graphic in render/gfxdata.js GFX; a key with no
// entry there draws nothing (the varsity's letter is part of its model).
const NAVY = '#002145', GOLD = '#f2a900', WHITE = '#f4f2ec', HEATHER = '#9aa3ad', BLACK = '#1d1d1f', FOREST = '#2f5d3a', RED = '#a6192e';

/** Collections by id, in the order they shipped. */
export const COLLECTIONS = [{ id: 'campus', name: 'Campus' }, { id: 'homecoming', name: 'Homecoming' }, { id: 'street', name: 'Street' }, { id: 'eyewear', name: 'Eyewear' }, { id: 'costume', name: 'Costumes' }];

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

/** Contemporary fashion (drop 2): everyday cuts in colourways, with no campus marks. */
const S_CREAM = '#efe6d2', CAMEL = '#b98a5a', BROWN = '#5a3a28', PINK = '#e8a3b8', ROSE = '#c4577a', SAGE = '#9bb09a', BUTTER = '#f0d878', LILAC = '#b9a7d8',
  SKY = '#9cc4e4', INK = '#1f2a44', DENIM = '#4a6a92', LIGHTWASH = '#8fb0cf', S_RED = '#b3262e', OLIVE = '#6b6b3a', CHOC = '#3d2a20', METAL = '#d4af37', SILVER = '#c0c4c8';
const STREET = [
  // Tops
  { id: 'street.leopard-babytee', band: 1, slot: 'top', cut: 'f', name: 'Leopard Baby Tee', base: 'babytee', pattern: 'leopard',
    c: [PINK, CHOC], ways: [['Pink', PINK, CHOC], ['Snow', WHITE, HEATHER], ['Classic', CAMEL, BROWN]] },
  { id: 'street.checker-babytee', band: 1, slot: 'top', cut: 'f', name: 'Checkerboard Baby Tee', base: 'babytee', pattern: 'checker',
    c: [BLACK, WHITE], ways: [['Mono', BLACK, WHITE], ['Lilac', LILAC, WHITE], ['Sage', SAGE, S_CREAM]] },
  { id: 'street.boxy-tee', band: 0, slot: 'top', cut: 'u', name: 'Oversized Boxy Tee', base: 'boxytee', pattern: 'solid',
    c: [WHITE, WHITE], ways: [['White', WHITE, WHITE], ['Black', BLACK, BLACK], ['Grey', HEATHER, HEATHER], ['Cream', S_CREAM, S_CREAM], ['Sage', SAGE, SAGE], ['Butter', BUTTER, BUTTER], ['Sky', SKY, SKY], ['Brown', BROWN, BROWN]] },
  { id: 'street.sunset-tee', band: 1, slot: 'top', cut: 'u', name: 'Sunset Graphic Tee', base: 'tee', pattern: 'solid', gfx: 'sunset',
    c: [S_CREAM, '#d8572a'], ways: [['Cream', S_CREAM, '#d8572a'], ['Black', BLACK, '#f0a03c'], ['Sky', SKY, '#b3264f']] },
  { id: 'street.squareneck', band: 0, slot: 'top', cut: 'f', name: 'Square-neck Top', base: 'squareneck', pattern: 'ditsy',
    c: [S_CREAM, ROSE], ways: [['Rose', S_CREAM, ROSE], ['Blue', SKY, WHITE], ['Black', BLACK, BUTTER]] },
  { id: 'street.argyle-vest', band: 2, slot: 'top', cut: 'u', name: 'Argyle Knit Vest', base: 'sweatervest', pattern: 'argyle',
    c: [S_CREAM, INK], ways: [['Cream', S_CREAM, INK], ['Brown', BROWN, CAMEL], ['Sage', SAGE, S_CREAM]] },
  { id: 'street.cable-cardigan', band: 2, slot: 'top', cut: 'f', name: 'Cable-knit Cardigan', base: 'cardigan', pattern: 'cable',
    c: [S_CREAM, S_CREAM], ways: [['Oat', S_CREAM, S_CREAM], ['Butter', BUTTER, BUTTER], ['Lilac', LILAC, LILAC]] },
  { id: 'street.cropped-puffer', band: 3, slot: 'top', cut: 'f', name: 'Cropped Puffer', base: 'puffercrop', pattern: 'quilt',
    c: [BLACK, BLACK], ways: [['Black', BLACK, BLACK], ['Silver', SILVER, HEATHER], ['Baby Blue', SKY, WHITE]] },
  { id: 'street.belted-trench', band: 3, slot: 'top', cut: 'f', name: 'Belted Trench', base: 'trench', pattern: 'solid',
    c: [CAMEL, BROWN], ways: [['Camel', CAMEL, BROWN], ['Black', BLACK, BLACK], ['Olive', OLIVE, BROWN]] },
  { id: 'street.slip-dress', band: 3, slot: 'top', cut: 'f', name: 'Slip Dress', base: 'slipdress', pattern: 'sheen', fills: ['bottom'],
    c: [CHOC, CHOC], ways: [['Chocolate', CHOC, CHOC], ['Champagne', '#e6d3b0', '#e6d3b0'], ['Black', BLACK, BLACK], ['Wine', '#6a1f2e', '#6a1f2e']] },
  // Bottoms
  { id: 'street.daisy-mini', band: 2, slot: 'bottom', cut: 'f', name: 'Daisy Mini Skirt', base: 'skirt', pattern: 'daisy',
    c: [SKY, WHITE], ways: [['Blue', SKY, WHITE], ['Butter', BUTTER, WHITE], ['Black', BLACK, WHITE]] },
  { id: 'street.tennis-skirt', band: 1, slot: 'bottom', cut: 'f', name: 'Pleated Tennis Skirt', base: 'pleatskirt', pattern: 'solid',
    c: [WHITE, WHITE], ways: [['White', WHITE, WHITE], ['Navy', INK, INK], ['Grey Tartan', HEATHER, INK, null, 'tartan'], ['Red Tartan', S_RED, BLACK, null, 'tartan']] },
  { id: 'street.houndstooth-mini', band: 2, slot: 'bottom', cut: 'f', name: 'Houndstooth Mini', base: 'skirt', pattern: 'houndstooth',
    c: [BLACK, WHITE], ways: [['Mono', BLACK, WHITE], ['Camel', BROWN, CAMEL]] },
  { id: 'street.wideleg-jeans', band: 1, slot: 'bottom', cut: 'u', name: 'Wide-leg Jeans', base: 'wideleg', pattern: 'denim',
    c: [DENIM, LIGHTWASH], ways: [['Mid Wash', DENIM, LIGHTWASH], ['Light Wash', LIGHTWASH, WHITE], ['Black', BLACK, HEATHER]] },
  { id: 'street.lowrise-flares', band: 1, slot: 'bottom', cut: 'f', name: 'Low-rise Flares', base: 'flares', pattern: 'denim',
    c: [DENIM, LIGHTWASH], ways: [['Mid Wash', DENIM, LIGHTWASH], ['Dark Wash', INK, DENIM], ['Ecru', S_CREAM, S_CREAM]] },
  { id: 'street.parachute-pants', band: 1, slot: 'bottom', cut: 'u', name: 'Parachute Pants', base: 'parachute', pattern: 'ripstop',
    c: [OLIVE, OLIVE], ways: [['Olive', OLIVE, OLIVE], ['Black', BLACK, BLACK], ['Stone', '#c9c1ad', '#c9c1ad']] },
  // Shoes
  { id: 'street.platform-sneakers', band: 1, slot: 'shoes', cut: 'f', name: 'Platform Sneakers', base: 'platforms', pattern: 'solid',
    c: [WHITE, WHITE], ways: [['White', WHITE, WHITE], ['Black', BLACK, WHITE], ['Pink', PINK, WHITE]] },
  { id: 'street.mary-janes', band: 2, slot: 'shoes', cut: 'f', name: 'Patent Mary Janes', base: 'maryjanes', pattern: 'patent',
    c: [BLACK, BLACK], ways: [['Black', BLACK, BLACK], ['Cherry', S_RED, S_RED], ['Cream', S_CREAM, S_CREAM]] },
  { id: 'street.chunky-loafers', band: 1, slot: 'shoes', cut: 'u', name: 'Chunky Loafers', base: 'loafers', pattern: 'solid',
    c: [BLACK, BLACK], ways: [['Black', BLACK, BLACK], ['Brown', BROWN, BROWN]] },
  { id: 'street.knee-boots', band: 2, slot: 'shoes', cut: 'f', name: 'Knee-high Boots', base: 'kneeboots', pattern: 'solid',
    c: [BLACK, BLACK], ways: [['Black', BLACK, BLACK], ['Brown', BROWN, BROWN], ['White', WHITE, WHITE]] },
  // Bag and accessory
  { id: 'street.baguette-bag', band: 1, slot: 'bag', cut: 'f', name: 'Baguette Shoulder Bag', base: 'baguette', pattern: 'quilt',
    c: [BLACK, METAL], ways: [['Quilted Black', BLACK, METAL], ['Quilted Cream', S_CREAM, METAL], ['Croc Brown', BROWN, METAL, null, 'croc'], ['Croc Green', '#2f4a3a', METAL, null, 'croc']] },
  { id: 'street.hoops-chain', band: 2, slot: 'acc', cut: 'f', name: 'Gold Hoops & Layered Chain', base: 'hoopchain', pattern: 'metal',
    c: [METAL, METAL], ways: [['Gold', METAL, METAL], ['Silver', SILVER, SILVER]] },
].map((p) => ({ box: 'street', gfx: null, trim: null, fx: null, parts: null, fills: null, cat: 'fashion', src: 'shop', retired: false, ...p }));

/** Eyewear (drop 3): c[0] is the frame and c[1] the lens tint; the round and square frames have open lenses. */
const TORT = '#6a3d22', CLEAR = '#c9d6de', SMOKE = '#3a3f44', LENS_GREEN = '#2f3f36', AMBER = '#c8782a', BLUSH = '#e7c3c8', PALE = '#dfe8ec', TEAL = '#2a7f86';
const EYEWEAR = [
  // 37: the existing round mesh in a thin metal frame.
  { id: 'eyewear.round-frames', band: 0, slot: 'eyes', cut: 'u', name: 'Round Frames', base: 'roundglasses', pattern: 'metal',
    c: [METAL, PALE], ways: [['Gold', METAL, PALE], ['Silver', SILVER, PALE], ['Black', BLACK, PALE]] },
  // 38: the existing square mesh; "Clear" is the translucent-look frame (frame and bridge #c9d6de).
  { id: 'eyewear.square-frames', band: 1, slot: 'eyes', cut: 'u', name: 'Square Frames', base: 'squareglasses', pattern: 'solid',
    c: [BLACK, PALE], ways: [['Black', BLACK, PALE], ['Clear', CLEAR, PALE], ['Tortoise', TORT, PALE]] },
  // 39: upswept silhouette.
  { id: 'eyewear.cat-eye', band: 0, slot: 'eyes', cut: 'f', name: 'Cat-eye Frames', base: 'cateye', pattern: 'solid',
    c: [BLACK, SMOKE], ways: [['Black', BLACK, SMOKE], ['Tortoise', TORT, SMOKE], ['Cream', S_CREAM, SMOKE], ['Red', S_RED, SMOKE]] },
  // 40: small oval frame; the lens tints are the colourways.
  { id: 'eyewear.oval-shades', band: 1, slot: 'eyes', cut: 'u', name: 'Oval Shades', base: 'ovalshades', pattern: 'solid',
    c: [BLACK, AMBER], ways: [['Orange', BLACK, AMBER], ['Pink', WHITE, ROSE], ['Smoke', BLACK, SMOKE]] },
  // 41: teardrop metal frame, dark lens (the builder adds the glancing sheen).
  { id: 'eyewear.aviators', band: 2, slot: 'eyes', cut: 'u', name: 'Aviators', base: 'aviators', pattern: 'metal',
    c: [METAL, LENS_GREEN], ways: [['Gold', METAL, LENS_GREEN], ['Silver', SILVER, SMOKE], ['Black', BLACK, SMOKE]] },
  // 42: wraparound frame; the lens takes the piece's fx, so iris is the iridescent visor.
  { id: 'eyewear.sport-wraps', band: 2, slot: 'eyes', cut: 'u', name: 'Sport Wraps', base: 'sportwraps', pattern: 'solid', fx: 'iris',
    c: [BLACK, TEAL], ways: [['Black', BLACK, TEAL], ['White', WHITE, ROSE], ['Red', S_RED, SMOKE]] },
  // 43: novelty silhouette, Epic (contract §4: a silhouette used only at Epic and up).
  { id: 'eyewear.heart-shades', band: 3, slot: 'eyes', cut: 'f', name: 'Heart Shades', base: 'heartshades', pattern: 'solid',
    c: [PINK, ROSE], ways: [['Pink', PINK, ROSE], ['Red', S_RED, SMOKE], ['White', WHITE, BLUSH]] },
].map((p) => ({ box: 'eyewear', gfx: null, trim: null, fx: null, parts: null, fills: null, cat: 'eyewear', src: 'shop', retired: false, ...p }));

/** Costumes and effect pieces (drop 4). A glowing piece lights its second colour, except where its builder says otherwise. */
const C_RED = '#c8102e', ORANGE = '#ef7d22', YELLOW = '#f2d33a', PURPLE = '#7a4fc0', CYAN = '#3ad4e0', MINT = '#9fd9c0', ACID = '#a6d36a', C_GREY = '#8a8f96', DINO = '#5d9b4a', C_GREEN = '#3c8a4a', C_BLUE = '#2f6fd6', CARDINAL = '#b8242c', TEALBIRD = '#1f8a8a', CHAR = '#2b2b30';
const COSTUMES = [
  { id: 'costume.cat-ears', src: 'shop', band: 2, slot: 'head', cut: 'f', name: 'Cat-ear Headband', base: 'catears', pattern: 'solid',
    c: [BLACK, PINK], ways: [['Black', BLACK, PINK], ['White', WHITE, PINK], ['Ginger', ORANGE, S_CREAM], ['Lilac', LILAC, WHITE]] },
  { id: 'costume.glow-halo', band: 4, slot: 'head', cut: 'u', name: 'Glow Halo', base: 'halo', pattern: 'solid', fx: 'glow',
    c: [YELLOW, WHITE], ways: [['Gold', YELLOW, WHITE], ['Ice', SKY, WHITE], ['Rose', PINK, WHITE]] },
  { id: 'costume.neon-horns', band: 4, slot: 'head', cut: 'u', name: 'Neon Horns', base: 'horns', pattern: 'solid', fx: 'glow',
    c: [C_RED, ORANGE], ways: [['Red', C_RED, ORANGE], ['Violet', PURPLE, PINK], ['Acid', ACID, YELLOW]] },
  { id: 'costume.light-wings', band: 4, slot: 'bag', cut: 'u', name: 'Light-up Wings', base: 'lightwings', pattern: 'solid', fx: 'glow',
    c: [WHITE, CYAN], ways: [['Cyan', WHITE, CYAN], ['Magenta', WHITE, ROSE], ['Gold', S_CREAM, YELLOW]] },
  { id: 'costume.vr-headset', band: 4, slot: 'eyes', cut: 'u', name: 'VR Headset', base: 'vrheadset', pattern: 'solid', fx: 'glow',
    c: [WHITE, CYAN], ways: [['White', WHITE, CYAN], ['Black', BLACK, ROSE]] },
  { id: 'costume.holo-puffer', band: 4, slot: 'top', cut: 'u', name: 'Holo Puffer', base: 'puffercrop', pattern: 'quilt', fx: 'iris',
    c: [SKY, LILAC], ways: [['Opal', SKY, LILAC], ['Mint', MINT, PINK], ['Night', INK, CYAN]] },
  { id: 'costume.raccoon-onesie', fills: ['head'], src: 'shop', band: 3, slot: 'outfit', cut: 'u', name: 'Raccoon Onesie', base: null, pattern: null, c: null,
    parts: { top: ['onesie', 'solid', C_GREY, BLACK], bottom: ['onesie', 'solid', C_GREY, BLACK], shoes: ['sneakers', 'solid', BLACK, C_GREY], extra: ['raccoonhood', 'raccoontail'] } },
  { id: 'costume.bunny-onesie', fills: ['head'], src: 'shop', band: 3, slot: 'outfit', cut: 'f', name: 'Bunny Onesie', base: null, pattern: null, c: null,
    parts: { top: ['onesie', 'solid', WHITE, PINK], bottom: ['onesie', 'solid', WHITE, PINK], shoes: ['sneakers', 'solid', WHITE, PINK], extra: ['bunnyhood', 'bunnytail'] },
    chroma: [['Snow', WHITE, PINK], ['Cocoa', BROWN, S_CREAM], ['Lilac', LILAC, WHITE]] },
  { id: 'costume.dino-day', fills: ['head'], band: 5, slot: 'outfit', cut: 'u', name: 'Dino Day', base: null, pattern: null, c: null,
    parts: { top: ['onesie', 'solid', DINO, ACID], bottom: ['onesie', 'solid', DINO, ACID], shoes: ['sneakers', 'solid', DINO, ACID], extra: ['dinohood', 'dinoarms', 'dinotail'] },
    chroma: [['Green', DINO, ACID], ['Orange', ORANGE, YELLOW], ['Blue', C_BLUE, SKY], ['Pink', PINK, WHITE], ['Prismatic', '#ffffff', '#ffffff']] },
  { id: 'costume.orbit-suit', fills: ['head'], band: 5, slot: 'outfit', cut: 'u', name: 'Orbit Suit', base: null, pattern: null, c: null,
    parts: { top: ['orbitsuit', 'solid', ORANGE, WHITE], bottom: ['onesie', 'solid', ORANGE, WHITE], shoes: ['boots', 'solid', WHITE, ORANGE], extra: ['orbithelmet', 'orbitpack'] },
    chroma: [['Orange', ORANGE, WHITE], ['Red', C_RED, WHITE], ['Blue', C_BLUE, WHITE], ['Green', C_GREEN, WHITE], ['Yellow', YELLOW, WHITE], ['Pink', PINK, WHITE], ['Purple', PURPLE, WHITE], ['Cyan', CYAN, WHITE]] },
  { id: 'costume.lab-coat-holo', band: 4, slot: 'outfit', cut: 'u', name: 'Lab Coat, Holo', base: null, pattern: null, c: null, fx: 'glow',
    parts: { top: ['longsleeve', 'pinstripe', '#f6f4ee', CYAN], bottom: ['chinos', 'solid', '#2b3a55', '#f6f4ee'], shoes: ['sneakers', 'solid', '#2b2f36', '#f6f4ee'], eyes: ['goggles', 'solid', '#cfe8f0', CYAN], extra: ['labcoat'] } },
  { id: 'costume.bird-suit', fills: ['head'], band: 5, slot: 'outfit', cut: 'u', name: 'Songbird Suit', base: null, pattern: null, c: null,
    parts: { top: ['plumesuit', 'solid', CARDINAL, S_CREAM], bottom: ['joggers', 'solid', CHAR, CHAR], shoes: ['boots', 'solid', ORANGE, CHAR], extra: ['crestedhood', 'wingcape'] },
    chroma: [['Cardinal', CARDINAL, S_CREAM], ['Kingfisher', TEALBIRD, ORANGE], ['Finch', YELLOW, CHAR], ['Raven', CHAR, PURPLE], ['Prismatic', '#ffffff', '#ffffff']] },
].map((p) => ({ box: 'costume', gfx: null, trim: null, fx: null, parts: null, fills: null, ways: null, cat: 'costume', src: 'held', retired: false, ...p }));

/** Every collection piece, in shipping order. */
export const COLLECTION_PIECES = [...CAMPUS, ...HOMECOMING, ...STREET, ...EYEWEAR, ...COSTUMES];

/**
 * Costumes only the cast wears: outfits a locally built avatar can name in its fit (fit.outfit: ['cast.bird']) that
 * are in no catalog, so they are never owned, sold, priced, dropped or sent over the net.
 */
export const CAST = {
  'cast.bird': { id: 'cast.bird', slot: 'outfit', name: 'Campus Bird', parts: { top: ['birdsuit', 'solid', '#1f5fa8', '#d6e6f7'], bottom: ['joggers', 'solid', '#22304a', '#22304a'], shoes: ['sneakers', 'solid', GOLD, '#22304a'], extra: ['birdhood'] } },
};
