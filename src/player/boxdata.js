// The box lineup: the tiers every seller sells (price and odds), and each seller's theme: its wear cap and the pool its boxes roll from (bases,
// colourways, patterns and trims for the generated pieces; authored epics, exotics and legendary outfits).
// Pure data, so the lineup changes here without touching code: player/cosmeticdata.js builds the catalog from it.
// The authored pieces are placeholders until the lineup is settled.

const ED = (slug, name, base, pattern, c1, c2, trim) => ({ slug, name, base, pattern, c: [c1, c2], trim });
const LEG = (slug, name, parts, chroma) => ({ slug, name, parts, chroma });

/**
 * What every seller sells: a box per tier, all drawing from the seller's theme pool. price in cents, and intro the
 * price of an account's first INTRO boxes of the tier, counted across every seller; rates are weights per rarity
 * band (Common to Legendary), so a 0 leaves a band out. pity is counted per tier across every theme: after epic - 1
 * opens without an Epic or better the next is at least Epic, and past soft opens without a Legendary its odds climb
 * each open until the hard-th is certain (economy/closet.js pityRates). id and name are added to the theme's.
 */
export const TIERS = [
  { key: 'cloth', id: '-cloth', name: ' Clothbox', price: 899, intro: 499, rates: [62, 25, 9, 0, 0, 0] },
  { key: 'style', id: '', name: ' Stylebox', price: 3499, intro: 1499, rates: [62, 25, 9, 3, 0.8, 0.2], pity: { epic: 15, soft: 100, hard: 150 } },
  { key: 'reserve', id: '-reserve', name: ' Reserve Stylebox', price: 7999, intro: 2499, rates: [0, 50, 30, 14, 4.5, 1.5], pity: { epic: 10, soft: 40, hard: 60 } },
];
export const INTRO = 10;

/**
 * Themes, one per shopkeeper (shop ids from activities/shops/shopdata.js; 'bookstore' is the UBC Bookstore),
 * each sold as every tier above. wearMax caps the wear roll of all its boxes. colours: [key, name, primary, secondary]. Legendary parts map a
 * slot to [base, pattern, primary, secondary, trim?]; extra lists outfit-only details the garment builder draws.
 */
export const THEMES = [
  {
    id: 'tidewater', name: 'Tidewater', shop: 'fish', wearMax: 1, paper: '#9fb8c2', string: '#1f4b5e',
    bases: ['windbreaker', 'hoodie', 'longsleeve', 'vest', 'cargo', 'joggers', 'gumboots', 'boots', 'bucket', 'beanie', 'sling', 'gloves'],
    patterns: ['stripe', 'block', 'ringer'], trims: ['reflect', 'piping', 'patch'],
    colours: [['kelp', 'Kelp', '#3c5a40', '#c9b99a'], ['harbour', 'Harbour', '#2f6f8f', '#f1ece2'], ['buoy', 'Buoy', '#e2572b', '#f4f2ec'], ['slate', 'Slate', '#4a545c', '#a7b3bb'], ['foam', 'Seafoam', '#9fd3c7', '#2f6f8f'], ['navy', 'Navy', '#1f2f4a', '#e9e4da'], ['brine', 'Brine', '#5d7d6a', '#e9e4da'], ['squall', 'Squall', '#7a8a99', '#1f2f4a'], ['salmon', 'Salmon', '#e88a6a', '#2f3a4a'], ['tar', 'Tar', '#1d1d1f', '#f2c230']],
    epic: [ED('oilskin', 'Oilskin Windbreaker', 'windbreaker', 'solid', '#f2c230', '#1d1d1f', 'reflect'), ED('trawler', "Trawler's Beanie", 'beanie', 'stripe', '#c8102e', '#f4f2ec', 'patch'), ED('netmender', 'Netmender Gloves', 'gloves', 'gingham', '#e2572b', '#2f6f8f', 'piping'), ED('lighthouse', 'Lighthouse Longsleeve', 'longsleeve', 'stripe', '#f4f2ec', '#c8102e', 'hem'), ED('tidepool', 'Tidepool Cargos', 'cargo', 'camo', '#2f6f8f', '#9fd3c7', 'patch'), ED('dockside', 'Dockside Boots', 'boots', 'solid', '#5b4a3a', '#c9b99a', 'hem')],
    exotic: [ED('phosphor', 'Phosphor Bucket Hat', 'bucket', 'solid', '#2bd4c4', '#0d3a40', 'glow'), ED('abalone', 'Abalone Vest', 'vest', 'solid', '#7fb8c8', '#d8b8e8', 'iris'), ED('nightline', 'Nightline Gumboots', 'gumboots', 'solid', '#1d1d1f', '#f2f2f2', 'reflect')],
    legendary: [
      LEG('deckhand', 'Deckhand', { top: ['zip', 'solid', '#2f6f8f', '#f1ece2', 'reflect'], bottom: ['cargo', 'solid', '#1d1d1f', '#2f6f8f'], shoes: ['gumboots', 'solid', '#f2c230', '#1d1d1f'], head: ['beanie', 'ringer', '#c8102e', '#f4f2ec'], acc: ['gloves', 'solid', '#e2572b', '#1d1d1f'], extra: ['rope'] }),
      LEG('souwester', "Sou'wester", { top: ['windbreaker', 'solid', '#1f6f8a', '#f1ece2', 'reflect'], bottom: ['cargo', 'solid', '#1d1d1f', '#1f6f8a'], shoes: ['gumboots', 'solid', '#f2c230', '#1d1d1f'], head: ['sunhat', 'solid', '#f2c230', '#1d1d1f'], extra: ['rope', 'lifering'] }, [['Storm', '#f2c230', '#1f6f8a'], ['Ember', '#e2572b', '#2b1d14'], ['Frost', '#dff4ff', '#7fb8c8'], ['Midnight', '#1f2f4a', '#9aa3ad'], ['Prismatic', '#ffffff', '#ffffff']]),
      LEG('oceanographer', 'Oceanographer', { top: ['windbreaker', 'solid', '#e2572b', '#1f2f4a', 'reflect'], bottom: ['cargo', 'solid', '#1f2f4a', '#e2572b'], shoes: ['gumboots', 'solid', '#1f2f4a', '#e2572b'], head: ['beanie', 'solid', '#1f2f4a', '#e2572b'], eyes: ['roundglasses', 'solid', '#1d1d1f', '#e2572b'], bag: ['sling', 'solid', '#f2c230', '#1f2f4a'] }),
    ],
  },
  {
    id: 'harvest', name: 'Harvest', shop: 'farm', wearMax: 1, paper: '#d8c08a', string: '#5f7f3a',
    bases: ['flannel', 'tee', 'overalls', 'jeans', 'chinos', 'gumboots', 'boots', 'sunhat', 'cap', 'bandana', 'tote', 'gloves'],
    patterns: ['gingham', 'plaid', 'stripe'], trims: ['patch', 'hem', 'piping'],
    colours: [['wheat', 'Wheat', '#d9b46c', '#5b4a3a'], ['beet', 'Beet', '#8a2846', '#e9e4da'], ['sprout', 'Sprout', '#7fb048', '#2f3a2a'], ['loam', 'Loam', '#5b4a3a', '#c9b99a'], ['barn', 'Barn', '#a8322a', '#f1ece2'], ['denim', 'Denim', '#3a5a80', '#c9b99a'], ['squash', 'Squash', '#e89a2a', '#3c5a40'], ['clover', 'Clover', '#3c7a4a', '#f2e8c8'], ['oat', 'Oat', '#e8dcc0', '#7a6a50'], ['plum', 'Plum', '#5a3a5a', '#d9b46c']],
    epic: [ED('scarecrow', 'Patchwork Flannel', 'flannel', 'plaid', '#a8322a', '#e8dcc0', 'patch'), ED('picker', "Berry Picker's Sun Hat", 'sunhat', 'solid', '#e8d08a', '#8a2846', 'hem'), ED('tractor', 'Tractor Cap', 'cap', 'block', '#3c7a4a', '#f2c230', 'logo'), ED('potting', 'Potting Gloves', 'gloves', 'gingham', '#7fb048', '#f4f2ec', 'piping'), ED('hayloft', 'Hayloft Overalls', 'overalls', 'solid', '#3a5a80', '#d9b46c', 'patch'), ED('mudlark', 'Mudlark Gumboots', 'gumboots', 'dots', '#3c5a40', '#f2c230', 'hem')],
    exotic: [ED('firefly', 'Firefly Bandana', 'bandana', 'dots', '#2f3a2a', '#e8ff7a', 'glow'), ED('dewdrop', 'Dewdrop Tote', 'tote', 'solid', '#c8e8c0', '#7fb8c8', 'iris'), ED('harvestmoon', 'Harvest Moon Flannel', 'flannel', 'plaid', '#e89a2a', '#1d1d1f', 'glow')],
    legendary: [
      LEG('farmhand', 'Farmhand', { top: ['flannel', 'plaid', '#a8322a', '#1d1d1f'], bottom: ['overalls', 'solid', '#3a5a80', '#d9b46c', 'patch'], shoes: ['gumboots', 'solid', '#3c5a40', '#1d1d1f'], head: ['sunhat', 'solid', '#e8d08a', '#a8322a'], acc: ['bandana', 'solid', '#a8322a', '#f4f2ec'] }),
      LEG('scarecrow', 'Scarecrow', { top: ['flannel', 'plaid', '#d9b46c', '#5b4a3a', 'patch'], bottom: ['jeans', 'solid', '#5b4a3a', '#d9b46c', 'patch'], shoes: ['boots', 'solid', '#5b4a3a', '#2b1d14'], head: ['sunhat', 'solid', '#d9b46c', '#5b4a3a'], extra: ['straw'] }, [['Straw', '#d9b46c', '#5b4a3a'], ['Pumpkin', '#e89a2a', '#2f3a2a'], ['Crow', '#1d1d1f', '#6b4fa0'], ['Moss', '#5d7d4a', '#c9b99a'], ['Prismatic', '#ffffff', '#ffffff']]),
      LEG('agronomist', 'Agronomist', { top: ['polo', 'solid', '#3c7a4a', '#f2e8c8', 'logo'], bottom: ['cargo', 'solid', '#c9b99a', '#3c7a4a'], shoes: ['gumboots', 'solid', '#3c5a40', '#1d1d1f'], head: ['bucket', 'solid', '#e8dcc0', '#3c7a4a'], bag: ['tote', 'solid', '#e8dcc0', '#3c7a4a', 'logo'], acc: ['gloves', 'solid', '#7fb048', '#2f3a2a'] }),
    ],
  },
  {
    id: 'understory', name: 'Understory', shop: 'forage', wearMax: 1, paper: '#8a9a6a', string: '#3a3328',
    bases: ['vest', 'crewneck', 'flannel', 'cargo', 'joggers', 'boots', 'hightops', 'beanie', 'bucket', 'backpack', 'scarf', 'roundglasses'],
    patterns: ['camo', 'plaid', 'tiedye'], trims: ['patch', 'piping', 'hem'],
    colours: [['moss', 'Moss', '#5d7d4a', '#e9e4da'], ['fern', 'Fern', '#3c7a4a', '#c9b99a'], ['cedar', 'Cedar', '#7a4a2a', '#e9e4da'], ['lichen', 'Lichen', '#a8b890', '#3a3328'], ['chanterelle', 'Chanterelle', '#e8a040', '#3a3328'], ['bark', 'Bark', '#4a3a2a', '#a8b890'], ['mist', 'Mist', '#c8d0c8', '#4a545c'], ['spruce', 'Spruce', '#2f4a3a', '#d9b46c'], ['amanita', 'Amanita', '#c8202a', '#f4f2ec'], ['loam', 'Loam', '#5b4a3a', '#5d7d4a']],
    epic: [ED('trailblazer', 'Trailblazer Vest', 'vest', 'block', '#e2572b', '#2f4a3a', 'reflect'), ED('mycologist', "Mycologist's Bucket", 'bucket', 'dots', '#c8202a', '#f4f2ec', 'patch'), ED('stump', 'Stump Boots', 'boots', 'solid', '#7a4a2a', '#c8202a', 'hem'), ED('canopy', 'Canopy Crewneck', 'crewneck', 'camo', '#3c7a4a', '#a8b890', 'logo'), ED('hollow', 'Hollow Log Backpack', 'backpack', 'solid', '#4a3a2a', '#e8a040', 'patch'), ED('owl', 'Owl Glasses', 'roundglasses', 'solid', '#7a4a2a', '#d9b46c', 'piping')],
    exotic: [ED('mycelium', 'Mycelium Scarf', 'scarf', 'tiedye', '#e8e0d0', '#7ae8c0', 'glow'), ED('beetle', 'Beetle Shell Backpack', 'backpack', 'solid', '#2f4a3a', '#6b4fa0', 'iris'), ED('foxfire', 'Foxfire Beanie', 'beanie', 'solid', '#2f3a2a', '#9aff7a', 'glow')],
    legendary: [
      LEG('ranger', 'Ranger', { top: ['zip', 'solid', '#5d7d4a', '#d9b46c', 'patch'], bottom: ['cargo', 'solid', '#5b4a3a', '#5d7d4a'], shoes: ['boots', 'solid', '#4a3a2a', '#c9b99a'], head: ['sunhat', 'solid', '#7a6a50', '#3c5a40'], bag: ['backpack', 'solid', '#3c5a40', '#d9b46c'] }),
      LEG('mycelium', 'Mycelium', { top: ['hoodie', 'tiedye', '#e8e0d0', '#7a4a2a'], bottom: ['joggers', 'solid', '#4a3a2a', '#e8e0d0'], shoes: ['hightops', 'solid', '#e8e0d0', '#7a4a2a'], head: ['bucket', 'dots', '#c8202a', '#f4f2ec'], extra: ['spores'] }, [['Amanita', '#c8202a', '#f4f2ec'], ['Chanterelle', '#e8a040', '#4a3a2a'], ['Inkcap', '#2f2f36', '#c8d0c8'], ['Morel', '#a8906a', '#3a3328'], ['Prismatic', '#ffffff', '#ffffff']]),
      LEG('forester', 'Forester', { acc: ['gloves', 'solid', '#4a3a2a', '#f2c230'], top: ['flannel', 'plaid', '#2f4a3a', '#1d1d1f', 'reflect'], bottom: ['cargo', 'solid', '#5b4a3a', '#2f4a3a'], shoes: ['boots', 'solid', '#4a3a2a', '#c9b99a'], extra: ['hardhat'] }),
    ],
  },
  {
    id: 'curio', name: 'Curio', shop: 'curio', wearMax: 1, paper: '#a88aa0', string: '#6b2f4a',
    bases: ['polo', 'crewneck', 'zip', 'chinos', 'skirt', 'clogs', 'sneakers', 'beret', 'roundglasses', 'squareglasses', 'messenger', 'chain'],
    patterns: ['pinstripe', 'plaid', 'dots'], trims: ['piping', 'logo', 'hem'],
    colours: [['claret', 'Claret', '#6b2f4a', '#e9e4da'], ['mustard', 'Mustard', '#c8a02a', '#2b2f36'], ['teal', 'Teal', '#24606a', '#e8d8b0'], ['ink', 'Ink', '#24334f', '#c8a02a'], ['rust', 'Rust', '#a85a2a', '#2b2f36'], ['cream', 'Cream', '#ece2c8', '#6b2f4a'], ['olive', 'Olive', '#6a6a3a', '#e9e4da'], ['brass', 'Brass', '#b08a3a', '#1d1d1f'], ['mauve', 'Mauve', '#9a7a90', '#2b2f36'], ['tobacco', 'Tobacco', '#5a3a22', '#e8d8b0']],
    epic: [ED('pawn', 'Pawnshop Blazer', 'zip', 'pinstripe', '#24334f', '#c8a02a', 'piping'), ED('monocle', 'Antiquarian Glasses', 'roundglasses', 'solid', '#b08a3a', '#1d1d1f', 'logo'), ED('gramophone', 'Gramophone Beret', 'beret', 'solid', '#6b2f4a', '#c8a02a', 'patch'), ED('ledger', 'Ledger Messenger', 'messenger', 'solid', '#5a3a22', '#b08a3a', 'piping'), ED('flea', 'Flea Market Skirt', 'skirt', 'plaid', '#24606a', '#c8a02a', 'hem'), ED('pocketwatch', 'Pocket Chain', 'chain', 'solid', '#c8a02a', '#5a3a22', 'logo')],
    exotic: [ED('gilded', 'Gilded Chain', 'chain', 'solid', '#ffd75a', '#fff4c8', 'iris'), ED('noir', 'Noir Glasses', 'squareglasses', 'solid', '#1d1d1f', '#c81e5a', 'glow'), ED('opal', 'Opal Polo', 'polo', 'solid', '#e8e8f0', '#b8d8f0', 'iris')],
    legendary: [
      LEG('pawnbroker', 'Pawnbroker', { top: ['zip', 'pinstripe', '#24334f', '#c8a02a', 'piping'], bottom: ['chinos', 'pinstripe', '#24334f', '#c8a02a'], shoes: ['clogs', 'solid', '#5a3a22', '#1d1d1f'], eyes: ['roundglasses', 'solid', '#b08a3a', '#1d1d1f'], acc: ['chain', 'solid', '#c8a02a', '#5a3a22'] }),
      LEG('dapper', 'Dapper', { top: ['zip', 'pinstripe', '#1d1d1f', '#e9e4da', 'piping'], bottom: ['chinos', 'pinstripe', '#1d1d1f', '#e9e4da'], shoes: ['clogs', 'solid', '#1d1d1f', '#5a3a22'], head: ['beret', 'solid', '#1d1d1f', '#c8a02a'], acc: ['chain', 'solid', '#c8a02a', '#1d1d1f'], extra: ['bowtie'] }, [['Tuxedo', '#1d1d1f', '#e9e4da'], ['Velvet', '#6b2f4a', '#c8a02a'], ['Ivory', '#ece2c8', '#24334f'], ['Emerald', '#24604a', '#c8a02a'], ['Prismatic', '#ffffff', '#ffffff']]),
      LEG('artsmajor', 'Arts Major', { top: ['crewneck', 'solid', '#1d1d1f', '#c8a02a'], bottom: ['chinos', 'solid', '#a85a2a', '#1d1d1f'], shoes: ['sneakers', 'solid', '#ece2c8', '#1d1d1f'], head: ['beret', 'solid', '#6b2f4a', '#c8a02a'], eyes: ['roundglasses', 'solid', '#1d1d1f', '#c8a02a'], bag: ['tote', 'solid', '#ece2c8', '#6b2f4a', 'logo'] }),
    ],
  },
  {
    id: 'tideline', name: 'Tideline', shop: 'beach', wearMax: 1, paper: '#e8d0a0', string: '#c8783a',
    bases: ['tank', 'tee', 'shorts', 'skirt', 'sandals', 'sneakers', 'sunhat', 'visor', 'sunglasses', 'fannypack', 'tote', 'chain'],
    patterns: ['tiedye', 'stripe', 'dots'], trims: ['hem', 'patch', 'logo'],
    colours: [['sand', 'Sand', '#c9b99a', '#2f6f8f'], ['sunset', 'Sunset', '#ff7a4a', '#ffd06a'], ['lagoon', 'Lagoon', '#2ab0c0', '#f4f2ec'], ['coral', 'Coral', '#ff6a6a', '#f4f2ec'], ['driftwood', 'Driftwood', '#a89a80', '#3d4a4f'], ['bonfire', 'Bonfire', '#c8402a', '#f2c230'], ['kelp', 'Kelp', '#4a6a3a', '#c9b99a'], ['shell', 'Shell', '#f4e0d0', '#c8783a'], ['dusk', 'Dusk', '#5a4a8a', '#ff9a6a'], ['tide', 'Tide', '#3d4a4f', '#9fd3c7']],
    epic: [ED('boardshort', 'Sunset Boardshorts', 'shorts', 'tiedye', '#ff7a4a', '#ff5e9a', 'hem'), ED('lifeguard', 'Lifeguard Visor', 'visor', 'solid', '#c8102e', '#f4f2ec', 'logo'), ED('beachcomber', 'Beachcomber Tote', 'tote', 'stripe', '#2ab0c0', '#f4e0d0', 'patch'), ED('bonfire', 'Bonfire Tank', 'tank', 'block', '#c8402a', '#1d1d1f', 'logo'), ED('flipflop', 'Driftwood Sandals', 'sandals', 'solid', '#a89a80', '#2ab0c0', 'hem'), ED('shades', 'Wayfarer Shades', 'sunglasses', 'solid', '#1d1d1f', '#c8783a', 'logo')],
    exotic: [ED('bioluminous', 'Bioluminous Tee', 'tee', 'solid', '#0d2a40', '#4af0ff', 'glow'), ED('pearl', 'Pearl Chain', 'chain', 'solid', '#f4f0f0', '#e8d8f0', 'iris'), ED('mirror', 'Mirror Shades', 'sunglasses', 'solid', '#c0c8d0', '#ff7ad0', 'iris')],
    legendary: [
      LEG('lifeguard', 'Lifeguard', { top: ['tank', 'solid', '#c8102e', '#f4f2ec', 'logo'], bottom: ['shorts', 'solid', '#c8102e', '#f4f2ec'], shoes: ['sandals', 'solid', '#f4f2ec', '#c8102e'], head: ['visor', 'solid', '#c8102e', '#f4f2ec'], eyes: ['sunglasses', 'solid', '#1d1d1f', '#c8102e'], extra: ['whistle'] }),
      LEG('wetsuit', 'Wetsuit', { top: ['longsleeve', 'block', '#1d1d1f', '#2ab0c0'], bottom: ['joggers', 'block', '#1d1d1f', '#2ab0c0'], shoes: ['sandals', 'solid', '#1d1d1f', '#2ab0c0'], eyes: ['goggles', 'solid', '#2ab0c0', '#1d1d1f'], extra: ['fins'] }, [['Lagoon', '#1d1d1f', '#2ab0c0'], ['Sunset', '#1d1d1f', '#ff7a4a'], ['Reef', '#2a3a8a', '#ffd06a'], ['Orca', '#1d1d1f', '#f4f2ec'], ['Prismatic', '#ffffff', '#ffffff']]),
      LEG('kinmajor', 'Kin Major', { top: ['zip', 'block', '#002145', '#f2a900', 'piping'], bottom: ['joggers', 'solid', '#002145', '#f2a900', 'piping'], shoes: ['sneakers', 'solid', '#f4f2ec', '#0055b7'], head: ['headband', 'solid', '#f2a900', '#002145'], acc: ['watch', 'solid', '#1d1d1f', '#f2a900'] }),
    ],
  },
  {
    id: 'kitchen', name: 'Kitchen', shop: 'chef', wearMax: 1, paper: '#e8e2d6', string: '#1d1f23',
    bases: ['tee', 'polo', 'longsleeve', 'chinos', 'joggers', 'clogs', 'sneakers', 'bandana', 'headband', 'cap', 'watch', 'scarf'],
    patterns: ['gingham', 'pinstripe', 'block'], trims: ['piping', 'logo', 'hem'],
    colours: [['whites', 'Whites', '#f1ece2', '#1d1f23'], ['paprika', 'Paprika', '#b8402a', '#f1ece2'], ['basil', 'Basil', '#3c6a3a', '#f1ece2'], ['saffron', 'Saffron', '#e8b02a', '#1d1f23'], ['espresso', 'Espresso', '#3a2a22', '#e8d8b0'], ['tomato', 'Tomato', '#d8302a', '#3c6a3a'], ['butter', 'Butter', '#f4e8a8', '#7a6a50'], ['charcoal', 'Charcoal', '#2f2f36', '#e8b02a'], ['mint', 'Mint', '#a8e0c0', '#2f2f36'], ['beetroot', 'Beetroot', '#8a2846', '#f1ece2']],
    epic: [ED('linecook', "Line Cook's Bandana", 'bandana', 'gingham', '#d8302a', '#f1ece2', 'hem'), ED('pastry', 'Pastry Headband', 'headband', 'solid', '#f4e8a8', '#8a2846', 'logo'), ED('sous', 'Sous Chef Longsleeve', 'longsleeve', 'solid', '#f1ece2', '#2f2f36', 'piping'), ED('dishpit', 'Dish Pit Clogs', 'clogs', 'solid', '#3c6a3a', '#1d1f23', 'hem'), ED('timer', 'Kitchen Timer Watch', 'watch', 'solid', '#d8302a', '#f1ece2', 'logo'), ED('checkered', 'Checkered Chinos', 'chinos', 'gingham', '#1d1f23', '#f1ece2', 'piping')],
    exotic: [ED('flambe', 'Flambé Scarf', 'scarf', 'tiedye', '#ff6a1a', '#ffd04a', 'glow'), ED('copper', 'Copper Pot Watch', 'watch', 'solid', '#c87a4a', '#ffd0a0', 'iris'), ED('neon', 'Neon Diner Cap', 'cap', 'solid', '#1d1f23', '#ff4ab0', 'glow')],
    legendary: [
      LEG('linecook', 'Line Cook', { top: ['longsleeve', 'solid', '#f1ece2', '#1d1f23', 'piping'], bottom: ['chinos', 'gingham', '#1d1f23', '#f1ece2'], shoes: ['clogs', 'solid', '#1d1f23', '#f1ece2'], acc: ['bandana', 'solid', '#d8302a', '#f1ece2'], extra: ['apron'] }),
      LEG('headchef', 'Head Chef', { top: ['longsleeve', 'solid', '#f1ece2', '#1d1f23', 'piping'], bottom: ['chinos', 'pinstripe', '#1d1f23', '#f1ece2'], shoes: ['clogs', 'solid', '#f1ece2', '#1d1f23'], acc: ['scarf', 'solid', '#d8302a', '#f1ece2'], extra: ['toque', 'apron'] }, [['Classic', '#f1ece2', '#d8302a'], ['Noir', '#1d1f23', '#e8b02a'], ['Saffron', '#e8b02a', '#3a2a22'], ['Basil', '#3c6a3a', '#f1ece2'], ['Prismatic', '#ffffff', '#ffffff']]),
      LEG('labcoat', 'Lab Coat', { top: ['longsleeve', 'solid', '#f6f4ee', '#0055b7'], bottom: ['chinos', 'solid', '#2b3a55', '#f6f4ee'], shoes: ['sneakers', 'solid', '#2b2f36', '#f6f4ee'], eyes: ['goggles', 'solid', '#cfe8f0', '#2b2f36'], extra: ['labcoat'] }),
    ],
  },
  {
    id: 'thunderbird', name: 'Thunderbird', shop: 'bookstore', wearMax: 0.45, paper: '#0055b7', string: '#f2a900',
    bases: ['hoodie', 'crewneck', 'zip', 'tee', 'joggers', 'shorts', 'hightops', 'sneakers', 'cap', 'beanie', 'backpack', 'scarf'],
    patterns: ['block', 'stripe', 'ringer'], trims: ['logo', 'piping', 'patch'],
    colours: [['ubcblue', 'UBC Blue', '#002145', '#f2a900'], ['gold', 'Gold', '#f2a900', '#002145'], ['sky', 'Sky', '#0055b7', '#f4f2ec'], ['heather', 'Heather', '#9aa3ad', '#002145'], ['white', 'Varsity White', '#f4f2ec', '#002145'], ['thunder', 'Thunder', '#2b2f36', '#f2a900'], ['totem', 'Totem', '#a8322a', '#f2a900'], ['rose', 'Rose Garden', '#d87a9a', '#f4f2ec'], ['forest', 'Endowment', '#2e5a3a', '#f2a900'], ['storm', 'Storm', '#4a5a7a', '#f4f2ec']],
    epic: [ED('crest', 'Crest Hoodie', 'hoodie', 'block', '#002145', '#f2a900', 'logo'), ED('frosh', 'Frosh Beanie', 'beanie', 'stripe', '#0055b7', '#f2a900', 'patch'), ED('storm', 'Storm the Wall Tee', 'tee', 'solid', '#c8102e', '#f4f2ec', 'logo'), ED('gage', 'Gage Joggers', 'joggers', 'stripe', '#002145', '#f4f2ec', 'piping'), ED('koerner', 'Koerner All-nighter Backpack', 'backpack', 'solid', '#2b2f36', '#f2a900', 'patch'), ED('aquatic', 'Aquatic Centre Shorts', 'shorts', 'block', '#0055b7', '#f2a900', 'hem')],
    exotic: [ED('aurora', 'Aurora Scarf', 'scarf', 'tiedye', '#002145', '#4affc0', 'glow'), ED('goldleaf', 'Gold Leaf Cap', 'cap', 'solid', '#f2a900', '#fff4c8', 'iris'), ED('lightning', 'Lightning High-tops', 'hightops', 'solid', '#002145', '#f2e64a', 'glow')],
    legendary: [
      LEG('mascot', 'Mascot', { top: ['hoodie', 'block', '#002145', '#f2a900', 'logo'], bottom: ['joggers', 'stripe', '#002145', '#f2a900'], shoes: ['hightops', 'solid', '#f2a900', '#002145'], head: ['beanie', 'stripe', '#0055b7', '#f2a900'], extra: ['wings'] }),
      LEG('letterman', 'Thunderbird Letterman', { top: ['zip', 'block', '#002145', '#f4f2ec', 'logo'], bottom: ['chinos', 'solid', '#2b2f36', '#f2a900'], shoes: ['sneakers', 'solid', '#f4f2ec', '#002145'], head: ['cap', 'solid', '#002145', '#f2a900'], extra: ['letter'] }, [['Blue and Gold', '#002145', '#f2a900'], ['Totem', '#a8322a', '#f2a900'], ['Thunder', '#2b2f36', '#f2e64a'], ['Rose', '#d87a9a', '#f4f2ec'], ['Prismatic', '#ffffff', '#ffffff']]),
      LEG('redjacket', 'Red Jacket', { top: ['zip', 'solid', '#c8102e', '#f4f2ec'], bottom: ['jeans', 'solid', '#2b3a55', '#c8102e'], shoes: ['boots', 'solid', '#3a2a1a', '#c9b99a'], extra: ['hardhat', 'patches'] }),
    ],
  },
];
