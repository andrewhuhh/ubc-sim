// Campus material library: the wall skins every building and builder can share, the materials that pair a
// skin with a window rhythm and a colour, and per-building picks from photos. Pure data; see
// docs/MATERIALS.md for how to use it.

// Texture-array layers, in layer order (layer = index). tile is the metres one repeat covers, ref the sRGB
// colour the baked layer is normalised to, so a wall colour of ref shows the texture as designed and any
// other colour tints it.
export const SKINS = [
  { id: 'brick-red', tile: [2.4, 2.4], ref: '#9a5a44' },
  { id: 'brick-buff', tile: [2.4, 2.4], ref: '#c4ad88' },
  { id: 'concrete-board', tile: [4.8, 4.8], ref: '#b3afa6' },
  { id: 'concrete-precast', tile: [4.8, 4.8], ref: '#c8c3b7' },
  { id: 'stucco', tile: [4.0, 4.0], ref: '#ddd6c6' },
  { id: 'stone', tile: [3.6, 3.6], ref: '#b8b1a1' },
  { id: 'terracotta', tile: [3.6, 3.6], ref: '#b8674b' },
  { id: 'metal-panel', tile: [4.8, 4.8], ref: '#b9bcbd' },
  { id: 'metal-seam', tile: [3.6, 3.6], ref: '#8d9395' },
  { id: 'wood', tile: [2.4, 2.4], ref: '#a77a50' },
  { id: 'fibre-cement', tile: [4.8, 4.8], ref: '#a9aaa5' },
  { id: 'pavers', tile: [3.6, 3.6], ref: '#c3bfb6' },
  { id: 'roof-gravel', tile: [3.6, 3.6], ref: '#9c9a94' },
  { id: 'roof-membrane', tile: [6.0, 6.0], ref: '#c4c6c3' },
  { id: 'roof-green', tile: [4.0, 4.0], ref: '#71864c' },
];

export const SKIN = Object.fromEntries(SKINS.map((s, i) => [s.id, i + 1]));

// A facade's skin rides in its flag (aSeed.y) above the FLAG bits: flag + SKIN[id] * SKIN_STEP.
export const SKIN_STEP = 16;

// A material is a skin plus the facade style that draws its windows (punched: standard, ribbon: modern,
// curtain: glass, gothic, timber) and its default wall colour.
export const MATERIALS = {
  'brick-red': { skin: 'brick-red', style: 'standard', color: '#9a5a44' },
  'brick-buff': { skin: 'brick-buff', style: 'standard', color: '#c4ad88' },
  'concrete-board': { skin: 'concrete-board', style: 'modern', color: '#b3afa6' },
  'concrete-precast': { skin: 'concrete-precast', style: 'modern', color: '#c8c3b7' },
  stucco: { skin: 'stucco', style: 'standard', color: '#ddd6c6' },
  stone: { skin: 'stone', style: 'gothic', color: '#b8b1a1' },
  curtain: { skin: null, style: 'glass', color: '#dfe3e4' },
  terracotta: { skin: 'terracotta', style: 'modern', color: '#b8674b' },
  'metal-panel': { skin: 'metal-panel', style: 'modern', color: '#b9bcbd' },
  'metal-seam': { skin: 'metal-seam', style: 'modern', color: '#8d9395' },
  wood: { skin: 'wood', style: 'timber', color: '#a77a50' },
  'fibre-cement': { skin: 'fibre-cement', style: 'standard', color: '#a9aaa5' },
  pavers: { skin: 'pavers', style: 'standard', color: '#c3bfb6' },
};

// Flat roofs: a skin and colour each. Pitched roofs keep the shingle material.
export const ROOFS = {
  gravel: { skin: 'roof-gravel', color: '#9c9a94' },
  membrane: { skin: 'roof-membrane', color: '#c4c6c3' },
  green: { skin: 'roof-green', color: '#71864c' },
  metal: { skin: 'metal-seam', color: '#8d9395' },
};

// Flat roof a building gets when its FACADES row names none, by facade style: [roof, weight] by building seed.
export const ROOF_DEFAULTS = {
  standard: [['gravel', 5], ['membrane', 4], ['green', 1]],
  modern: [['gravel', 4], ['membrane', 5], ['green', 1]],
  glass: [['membrane', 7], ['green', 3]],
  gothic: [['membrane', 1]],
  timber: [['membrane', 3], ['green', 2]],
};

export const WINDOWS = { punched: 'standard', ribbon: 'modern', curtain: 'glass', gothic: 'gothic', timber: 'timber' };

// OSM building:material values.
export const MATERIAL_TAGS = {
  brick: 'brick-red', concrete: 'concrete-precast', glass: 'curtain', wood: 'wood', timber_framing: 'wood',
  stone: 'stone', sandstone: 'stone', granite: 'stone', plaster: 'stucco', metal: 'metal-panel', steel: 'metal-panel',
  aluminium: 'metal-panel', metal_plates: 'metal-panel', tiles: 'terracotta', cement_block: 'concrete-precast', panel: 'fibre-cement',
};

// What a building gets when nothing names it, by facade style: [material, weight] drawn with the building's seed.
export const STYLE_DEFAULTS = {
  standard: [['concrete-precast', 4], ['stucco', 3], ['brick-buff', 2], ['brick-red', 1]],
  modern: [['concrete-precast', 5], ['concrete-board', 3], ['metal-panel', 2]],
  glass: [['curtain', 1]],
  gothic: [['stone', 1]],
  timber: [['wood', 1]],
};

// Ground: the OSM surface of a path or road to the ground it draws. Each value is a keyed ground colour the
// ground shader recognises (render/paint.js uSurfCol): gravel and dirt use the paving texture's channels, sett
// the plaza setts, and pavers, boards and granite sample the skin of the same name below.
export const GROUND_KEYS = { gravel: '#a99a80', dirt: '#ab987e', sett: '#d4cec3', pavers: '#c3bfb6', boards: '#a77a50', granite: '#b8b1a1' };
export const GROUND_SKINS = { pavers: 'pavers', boards: 'wood', granite: 'stone' };
export const PATH_SURFACES = {
  paving_stones: 'pavers', sett: 'sett', unhewn_cobblestone: 'sett', cobblestone: 'sett', stone: 'granite', stepping_stones: 'granite',
  gravel: 'gravel', fine_gravel: 'gravel', pebblestone: 'gravel', compacted: 'gravel',
  dirt: 'dirt', ground: 'dirt', earth: 'dirt', unpaved: 'dirt', woodchips: 'dirt', sand: 'dirt', rock: 'dirt',
  wood: 'boards',
};

// Per-building picks, first match wins: { re } tests the OSM name, { id } the OSM id. mat is a MATERIALS key;
// color (sRGB hex) and windows (a WINDOWS key) override the material's own; roof picks a ROOFS key.
export const FACADES = [
  // Photo-checked (UBC Archives architecture pages, architects, Wikimedia Commons). Colours from:
  // Brock Commons commons.wikimedia.org/wiki/File:Brock_Commons_Tallwood_House,_UBC_-_corner_view_from_the_street.jpg
  // Chan Centre commons.wikimedia.org/wiki/File:Chan_centre_performing_arts_ubc_tessler.jpg
  // Chemistry commons.wikimedia.org/wiki/File:UBC_Chemistry_Building_01.jpg, Hennings wiki.ubc.ca/Hennings_Building
  { re: /^Buchanan Building Block A$/, mat: 'concrete-precast', color: '#b4b1a8' },
  { re: /^Buchanan (Building Block [B-E]|Tower)$/, mat: 'concrete-board', color: '#aaa79f', windows: 'punched' },
  { re: /^Museum of Anthropology$/, mat: 'concrete-board', color: '#b0ada5' },
  { re: /^Brock Commons/, mat: 'fibre-cement', color: '#c4ae92', windows: 'punched' },
  { re: /^Henry Angus Building$/, mat: 'concrete-precast', color: '#b6b3ab' },
  { re: /^Hebb (Building|Theater)$/, mat: 'brick-buff', color: '#bba98c' },
  { re: /^Hennings Building$/, mat: 'concrete-precast', color: '#c5c4be' },
  { re: /^Music Building$/, mat: 'brick-red', color: '#86604c' },
  { re: /^Friedman Building$/, mat: 'concrete-precast' },
  { re: /^Ladner Clock Tower$/, mat: 'concrete-board' },
  { re: /^Carey Centre$/, mat: 'wood', windows: 'ribbon' },
  { re: /^Allard School of Law$/, mat: 'curtain' },
  { re: /^Chemistry Building$/, mat: 'stone', color: '#bab8b1' },
  { re: /^Vancouver School of Economics$/, mat: 'stone', color: '#cfcfca' }, // Iona Building: commons.wikimedia.org/wiki/Category:Iona_Building
  { re: /^Irving K\. Barber Learning Centre$/, mat: 'curtain' },
  { re: /^Walter C\. Koerner Library$/, mat: 'stone', color: '#8f8b84', windows: 'ribbon' }, // granite podium: commons.wikimedia.org/wiki/File:Koerner_library_(UBC-2009).jpg
  { re: /^Chan Centre/, mat: 'concrete-board', color: '#c6c5c0' },
  { re: /^(Beaty Biodiversity|Earth Sciences Building|Pharmaceutical Sciences|Life Sciences Centre|Djavad Mowafaghian|Hugh Dempster|Abdul Ladha|UBC Aquatic Centre|Robert H\. Lee Alumni)/, mat: 'curtain' },
  { re: /^Forest Sciences Centre$/, mat: 'brick-red', color: '#9a6550' },
  { re: /^Life Building$/, mat: 'concrete-precast', color: '#c9c5bb' },
  { re: /^(Robson|Kootenay|Tweedsmuir|Sherwood Lett|Okanagan|Hamber|Margaret MacKenzie|Dorothy Mawdsley|Phyllis Ross|Cariboo|Mackenzie|Korea|Tec De Monterrey) House|^Place Vanier|^Shrum Commons/i, mat: 'brick-red', color: '#9c624f' },
  { re: /^First Nations Longhouse$/, mat: 'wood', color: '#8e6f50' },
  { re: /^Doug Mitchell Thunderbird|^Thunderbird Arena$/, mat: 'metal-panel' },
  { re: /^Douglas T\. Kenny Building$|^Brimacombe Building$/, mat: 'brick-buff' },
  { re: /^Morris and Helen Belkin/, mat: 'concrete-precast' },
  { re: /^Indian Residential School History/, mat: 'concrete-board' },
  // From memory of the buildings, to photo-check: semi-permanent 1920s stucco, 1960s-70s precast and buff brick.
  { re: /^(Old Auditorium|Math Annex|Mathematics Building|Geography Building|Brock Hall|Stores Road Annex|Dorothy Somerset Studios|Public Safety Building)$/, mat: 'stucco' },
  { re: /^(Walter Gage Residence|Gage Apartments|Gordon B\. Shrum Building|Gordon Shrum Common Block|Medical Sciences Block C|Chemistry Physics Building|Biomedical Research Centre|Koerner Pavilion|Leon & Thea Koerner University Centre|War Memorial Gym)$/, mat: 'concrete-precast' },
  { re: /^(MacLeod Building|Neville Scarfe Building|Education Library|Civil And Mechanical Engineering Building|Anthropology And Sociology Building|Frank Forward Building|Frederic Wood Theatre)/, mat: 'brick-buff' },
  { re: /^Totem Park/, mat: 'brick-red', color: '#8f6a52' },
  { re: /^Marine Drive/, mat: 'concrete-precast', windows: 'punched' },
  { re: /^(Fairview Crescent|Exchange Residence|Tapestry at Wesbrook|Ultima|Pathways|Vista Point)/, mat: 'fibre-cement' },
  { re: /^(Engineering Student Centre|Wayne & William White|Donald Rix Building|Sing Tao Building|Binning Tower)/, mat: 'curtain' },
  { re: /^(Civil And Mechanical Structures Lab|Aquatic Ecosystems Research|Gerald McGavin UBC Rugby|Purdy Pavilion)|TRIUMF|^Trailer/, mat: 'metal-panel' },
  { re: /Parkade/, mat: 'concrete-precast' },
  // Photo-checked: commons.wikimedia.org/wiki/File:Old_Administration_Building.jpg
  { re: /^Old Administration Building$/, mat: 'stucco', color: '#d8d5cc', windows: 'punched' },
];
