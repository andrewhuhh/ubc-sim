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
  // Photo-checked. Wikimedia Commons files (commons.wikimedia.org/wiki/File:<name>) unless noted:
  // Buchanan_Tower_(UBC-Aug._2009).jpg, Buchanan_Building_A,UBC_-_panoramio.jpg, Hennings_Building_UBC.jpg,
  // Henry_Angus_Building_-_University_of_British_Columbia_Vancouver_-_DSC07663.jpg,
  // Geography_Building_UBC.jpg, Mathematics_Building_UBC_02.jpg, Old_Administration_Building.jpg, War_Memorial_Gym_(UBC-2009).jpg,
  // UBC_Student_Recreation_Ctr_2009.jpg, ICICS_CS_UBC.jpg, Frank_Forward_Building_UBC.jpg, Koerner_library_ubc_01.jpg,
  // Forest_Sciences_Centre_(UBC)_-_panoramio.jpg,
  // UBC_Law_at_Allard_Hall.JPG, Museum_of_Anthropology_UBC_01.jpg, Chan_centre_performing_arts_ubc_tessler.jpg,
  // Marine_Drive_Residence_UBC.JPG, Gage_UBC_02.jpg, Belkin_Art_Gallery.jpg, CK_Choi_Building_01.jpg,
  // Brock_Commons_Tallwood_House,_UBC_-_corner_view_from_the_street.jpg, Vanier_Residence_UBC.jpg,
  // Green_College_UBC,_Graham_House_and_A_building.JPG, UBCThunderbirdArena.JPG, KennyBuildingFromBioSci.JPG,
  // Wesbrook_Building_-_University_of_British_Columbia_Vancouver_-_DSC09309.jpg, Frederic_Lasserre_Building_-_..._DSC09297.jpg,
  // Beaty_Biodiversity_Centre.jpg,
  // Totem_Park_Residence_-_University_of_British_Columbia_Vancouver_-_DSC07672.jpg, UBC_Chemistry_Building_01.jpg;
  // Hebb and Music from UBC Archives architecture pages. Mixed footprints take the larger street-facing share.
  { re: /^Buchanan Tower$/, mat: 'concrete-board', color: '#a8a69f', windows: 'punched' },
  { re: /^Buchanan Building Block [A-E]$/, mat: 'concrete-precast', color: '#b0aea6' },
  { re: /^Museum of Anthropology$/, mat: 'concrete-board', color: '#b0ada5', windows: 'punched' },
  { re: /^Brock Commons/, mat: 'wood', color: '#d2a66e', windows: 'punched' },
  { re: /^Henry Angus Building$/, mat: 'curtain' },
  { re: /^Hebb (Building|Theater)$/, mat: 'brick-buff', color: '#bba98c' },
  { re: /^Hennings Building$/, mat: 'stucco', color: '#d9cfae', windows: 'punched' },
  { re: /^(Geography Building|Mathematics Building)$/, mat: 'stucco', color: '#d0ccbf' },
  { re: /^Old Administration Building$/, mat: 'stucco', color: '#d8d5cc', windows: 'punched' },
  { re: /^War Memorial Gym$/, mat: 'concrete-precast', color: '#dcdcd6' },
  { re: /^Student Recreation Centre$/, mat: 'curtain' },
  { re: /^Institute For Computing, Information And Cognitive Systems/, mat: 'metal-panel', color: '#8f9cab', windows: 'ribbon' },
  { re: /^Frank Forward Building/, mat: 'brick-red', color: '#87594a' },
  { re: /^Music Building$/, mat: 'brick-red', color: '#86604c' },
  { re: /^Friedman Building$/, mat: 'concrete-precast' },
  { re: /^Ladner Clock Tower$/, mat: 'concrete-board' },
  { re: /^Carey Centre$/, mat: 'wood', windows: 'ribbon' },
  { re: /^Allard School of Law$/, mat: 'fibre-cement', color: '#e2e0da', windows: 'ribbon' },
  { re: /^Chemistry Building$/, mat: 'stone', color: '#bab8b1' },
  { re: /^Vancouver School of Economics$/, mat: 'stone', color: '#cfcfca' }, // Iona Building: commons.wikimedia.org/wiki/Category:Iona_Building
  { re: /^Irving K\. Barber Learning Centre$/, mat: 'curtain' },
  { re: /^Walter C\. Koerner Library$/, mat: 'curtain' },
  { re: /^Chan Centre/, mat: 'concrete-board', color: '#c6c5c0' },
  { re: /^(Earth Sciences Building|Pharmaceutical Sciences|Life Sciences Centre|Djavad Mowafaghian|Hugh Dempster|Abdul Ladha|UBC Aquatic Centre|Robert H\. Lee Alumni)/, mat: 'curtain' },
  { re: /^Beaty Biodiversity/, mat: 'metal-panel', color: '#8d9094', windows: 'ribbon' },
  { re: /^Forest Sciences Centre$/, mat: 'stone', color: '#b5aa96', windows: 'punched' },
  { re: /^Life Building$/, mat: 'concrete-precast', color: '#c9c5bb' },
  { re: /^(Robson|Kootenay|Tweedsmuir|Sherwood Lett|Okanagan|Hamber|Margaret MacKenzie|Dorothy Mawdsley|Phyllis Ross|Cariboo|Mackenzie|Korea|Tec De Monterrey) House|^Place Vanier|^Shrum Commons/i, mat: 'brick-buff', color: '#c39a6c' },
  { re: /^Totem Park|^(Kwakiutl|Dene|Nootka|Shuswap|Haida|Salish) House$|^Coquihalla Common Block$/, mat: 'brick-buff', color: '#c69b65', windows: 'ribbon' },
  { re: /^Marine Drive/, mat: 'fibre-cement', color: '#d09a68', windows: 'ribbon' },
  { re: /^(Walter Gage Residence|Gage Apartments)$/, mat: 'concrete-precast', color: '#9a958a', windows: 'punched' },
  { re: /^Green College/, mat: 'stucco', color: '#8a847b', windows: 'timber' },
  { re: /^C\.K\. Choi/, mat: 'brick-red', color: '#9b5348' },
  { re: /^Morris and Helen Belkin/, mat: 'brick-buff', color: '#c3c9d0' },
  { re: /^Doug Mitchell Thunderbird|^Thunderbird Arena$/, mat: 'concrete-precast', color: '#b9ad98' },
  { re: /^Douglas T\. Kenny Building$/, mat: 'concrete-precast', color: '#8f8775', windows: 'ribbon' },
  { re: /^(Wesbrook Building|Frederic Lasserre Building)$/, mat: 'concrete-precast', color: '#ddd9cd' },
  { re: /^First Nations Longhouse$/, mat: 'wood', color: '#8e6f50' },
  { re: /^Brimacombe Building$/, mat: 'brick-buff' },
  { re: /^Indian Residential School History/, mat: 'concrete-board' },
  // Not yet photo-checked: 1920s semi-permanent stucco, 1960s-70s precast and buff brick by era.
  { re: /^(Old Auditorium|Math Annex|Brock Hall|Stores Road Annex|Dorothy Somerset Studios|Public Safety Building)$/, mat: 'stucco' },
  { re: /^(Gordon B\. Shrum Building|Gordon Shrum Common Block|Medical Sciences Block C|Chemistry Physics Building|Biomedical Research Centre|Koerner Pavilion|Leon & Thea Koerner University Centre)$/, mat: 'concrete-precast' },
  { re: /^(MacLeod Building|Neville Scarfe Building|Education Library|Civil And Mechanical Engineering Building|Anthropology And Sociology Building|Frederic Wood Theatre)/, mat: 'brick-buff' },
  { re: /^(Fairview Crescent|Exchange Residence|Tapestry at Wesbrook|Ultima|Pathways|Vista Point)/, mat: 'fibre-cement' },
  { re: /^(Engineering Student Centre|Wayne & William White|Donald Rix Building|Sing Tao Building|Binning Tower)/, mat: 'curtain' },
  { re: /^(Civil And Mechanical Structures Lab|Aquatic Ecosystems Research|Gerald McGavin UBC Rugby|Purdy Pavilion)|TRIUMF|^Trailer/, mat: 'metal-panel' },
  { re: /Parkade/, mat: 'concrete-precast' },
];
