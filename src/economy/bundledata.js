// Shop outfits (ui/phone/shop.js, economy/shopdrop.js): looks sold together, each piece in one colourway. An outfit is
// on sale while every piece in it is, and costs OUTFIT_SHARE of what its unowned pieces cost one by one. Pure data.
export const OUTFIT_SHARE = 0.8;

export const BUNDLES = [
  { id: 'gameday', name: 'Game Day', pieces: [['campus.wordmark-hoodie', 0], ['campus.sweatpants', 1], ['campus.ball-cap', 0], ['campus.knit-scarf', 0]] },
  { id: 'rowing', name: 'Early Row', pieces: [['campus.rowing-halfzip', 0], ['campus.sweatpants', 0], ['campus.pompom-beanie', 1], ['campus.backpack', 1]] },
  { id: 'library', name: 'Koerner Night', pieces: [['campus.faculty-hoodie', 0], ['campus.sweatpants', 2], ['campus.koerner-tote', 0]] },
];

export const BUNDLE = Object.fromEntries(BUNDLES.map((b) => [b.id, b]));
