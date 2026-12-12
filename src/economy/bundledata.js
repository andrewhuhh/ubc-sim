// Shop outfits (ui/phone/shop.js, economy/shopdrop.js): looks sold together, each piece in one colourway. An outfit is
// on sale while every piece in it is, and costs OUTFIT_SHARE of what its unowned pieces cost one by one. Pure data.
export const OUTFIT_SHARE = 0.8;

export const BUNDLES = [
  { id: 'gameday', name: 'Game Day', pieces: [['campus.wordmark-hoodie', 0], ['campus.sweatpants', 1], ['campus.ball-cap', 0], ['campus.knit-scarf', 0]] },
  { id: 'rowing', name: 'Early Row', pieces: [['campus.rowing-halfzip', 0], ['campus.sweatpants', 0], ['campus.pompom-beanie', 1], ['campus.backpack', 1]] },
  { id: 'library', name: 'Koerner Night', pieces: [['campus.faculty-hoodie', 0], ['campus.sweatpants', 2], ['campus.koerner-tote', 0]] },
  { id: 'y2k', name: 'Y2K Errand', pieces: [['street.leopard-babytee', 0], ['street.lowrise-flares', 0], ['street.platform-sneakers', 0], ['street.baguette-bag', 0]] },
  { id: 'library-girl', name: 'Library Girl', pieces: [['street.cable-cardigan', 0], ['street.tennis-skirt', 2], ['street.mary-janes', 0], ['street.hoops-chain', 0]] },
  { id: 'downtown', name: 'Downtown', pieces: [['street.belted-trench', 1], ['street.wideleg-jeans', 2], ['street.chunky-loafers', 0], ['street.baguette-bag', 1]] },
];

export const BUNDLE = Object.fromEntries(BUNDLES.map((b) => [b.id, b]));
