// The furniture catalogue for decorating a residence unit (activities/residences/decor.js), as pure data: the economy rules
// (economy/actions.js), prices (economy/prices.js DECOR), the Worker and tools all load it.
// A piece's `size` is its footprint [w, d] (m, w across, d deep) and height h; `boxes` its model, [x, z, y, w, h, d, colour] about the
// footprint's centre with its front towards -z, the way unitplan.js builds a room. `kind` is 'floor' (stands on the floor and is walked
// around), 'flat' (a rug, walked over), 'top' (sits on the desk, table or nightstand under it, else the floor), 'wall' (hangs `y` m up on
// an outer wall, its back to it) or 'bed' (bedding: a duvet over the unit's own bed). `glow` lights the room around the piece;
// `sit` is the height of a seat you can sit on, facing the piece's front (seating.js); `shelf` a flat top other pieces stand on.
// A placement may also carry `y` (the height it stands or hangs at) and `k` (its scale, SCALE); decorfit.js keeps both in bounds.

export const DECOR_PIECES = [
  {
    id: 'rug', name: 'Wool rug', kind: 'flat', size: [1.6, 1.1, 0.014],
    boxes: [[0, 0, 0, 1.6, 0.01, 1.1, '#a8493a'], [0, 0, 0.002, 1.36, 0.01, 0.86, '#d9a066'], [0, 0, 0.004, 0.9, 0.01, 0.4, '#a8493a']],
  },
  {
    id: 'runner', name: 'Striped runner', kind: 'flat', size: [0.7, 1.8, 0.014],
    boxes: [[0, 0, 0, 0.7, 0.01, 1.8, '#2f4858'], [-0.2, 0, 0.002, 0.1, 0.01, 1.8, '#e8e0cc'], [0.2, 0, 0.002, 0.1, 0.01, 1.8, '#e8e0cc']],
  },
  {
    id: 'plant', name: 'Monstera', kind: 'floor', size: [0.5, 0.5, 1.15],
    boxes: [
      [0, 0, 0, 0.34, 0.34, 0.34, '#c7643f'], [0, 0, 0.34, 0.3, 0.02, 0.3, '#4a3626'], [0, 0, 0.34, 0.04, 0.4, 0.04, '#4f6b34'],
      [-0.12, 0, 0.6, 0.26, 0.04, 0.2, '#3f7a3a'], [0.12, 0.04, 0.72, 0.26, 0.04, 0.22, '#4f8f45'], [0, -0.12, 0.86, 0.22, 0.04, 0.26, '#3f7a3a'],
      [0.02, 0.1, 1.0, 0.24, 0.04, 0.2, '#58a04c'], [-0.08, -0.02, 1.1, 0.2, 0.04, 0.18, '#4f8f45'],
    ],
  },
  {
    id: 'floorlamp', name: 'Floor lamp', kind: 'floor', size: [0.36, 0.36, 1.62], glow: 1.5,
    boxes: [[0, 0, 0, 0.32, 0.04, 0.32, '#2b2d31'], [0, 0, 0.04, 0.04, 1.28, 0.04, '#2b2d31'], [0, 0, 1.3, 0.36, 0.32, 0.36, '#f1e6c8']],
  },
  {
    id: 'bookshelf', name: 'Bookshelf', kind: 'floor', size: [0.8, 0.3, 1.5], shelf: 1,
    boxes: [
      [0, 0, 0, 0.8, 1.5, 0.02, '#b88a5a'], [-0.39, 0, 0, 0.02, 1.5, 0.3, '#b88a5a'], [0.39, 0, 0, 0.02, 1.5, 0.3, '#b88a5a'],
      ...[0, 0.5, 1.0, 1.48].map((y) => [0, 0, y, 0.78, 0.02, 0.3, '#c29d6b']),
      [-0.24, 0, 0.02, 0.24, 0.3, 0.22, '#7d3b3b'], [0.06, 0, 0.02, 0.18, 0.26, 0.22, '#2f4f6e'], [0.24, 0, 0.02, 0.12, 0.32, 0.22, '#d9a066'],
      [-0.2, 0, 0.52, 0.3, 0.28, 0.22, '#3d5f3a'], [0.18, 0, 0.52, 0.2, 0.22, 0.22, '#8c6bb1'], [-0.1, 0, 1.02, 0.4, 0.3, 0.22, '#c94d5b'],
    ],
  },
  {
    id: 'beanbag', name: 'Beanbag', kind: 'floor', size: [0.8, 0.8, 0.62], sit: 0.36,
    boxes: [[0, 0, 0, 0.8, 0.34, 0.8, '#d9a03f'], [0, 0.16, 0.34, 0.66, 0.28, 0.4, '#d9a03f'], [0, -0.12, 0.34, 0.6, 0.08, 0.4, '#c48d33']],
  },
  {
    id: 'desklamp', name: 'Desk lamp', kind: 'top', size: [0.22, 0.22, 0.42], glow: 0.8,
    boxes: [[0, 0, 0, 0.18, 0.03, 0.18, '#2b2d31'], [0, 0.04, 0.03, 0.03, 0.3, 0.03, '#2b2d31'], [0, -0.02, 0.3, 0.16, 0.12, 0.2, '#e2b13c']],
  },
  {
    id: 'poster', name: 'Band poster', kind: 'wall', y: 1.15, size: [0.6, 0.02, 0.85],
    boxes: [[0, 0, 0, 0.6, 0.85, 0.01, '#1f2a44'], [0, -0.006, 0.42, 0.44, 0.3, 0.01, '#e85d75'], [0, -0.006, 0.12, 0.44, 0.08, 0.01, '#f2d35b']],
  },
  {
    id: 'art', name: 'Framed print', kind: 'wall', y: 1.3, size: [0.7, 0.04, 0.5],
    boxes: [[0, 0, 0, 0.7, 0.5, 0.03, '#2b2d31'], [0, -0.012, 0.05, 0.6, 0.4, 0.02, '#e9e4d8'], [0, -0.02, 0.1, 0.46, 0.3, 0.02, '#5c8fa8'], [0.08, -0.024, 0.1, 0.24, 0.14, 0.02, '#3f6b4a']],
  },
  {
    id: 'fridge', name: 'Mini fridge', kind: 'floor', size: [0.5, 0.52, 0.85], shelf: 1,
    boxes: [[0, 0, 0, 0.5, 0.85, 0.52, '#e9e9e6'], [0.18, -0.27, 0.45, 0.03, 0.3, 0.03, '#9aa0a6'], [0, -0.262, 0.62, 0.5, 0.01, 0.01, '#c9c9c4']],
  },
  {
    id: 'tv', name: 'TV and stand', kind: 'floor', size: [1.2, 0.42, 1.22],
    boxes: [
      [0, 0, 0, 1.2, 0.46, 0.42, '#3b3f44'], [0, -0.212, 0.06, 1.12, 0.32, 0.01, '#2b2d31'],
      [0, 0.04, 0.46, 0.3, 0.04, 0.2, '#2b2d31'], [0, 0.04, 0.5, 0.06, 0.1, 0.06, '#2b2d31'],
      [0, 0.04, 0.58, 1.1, 0.64, 0.05, '#17191c'], [0, 0.012, 0.61, 1.02, 0.56, 0.01, '#24303d'],
    ],
  },
  {
    id: 'lights', name: 'String lights', kind: 'wall', y: 2.0, size: [1.8, 0.04, 0.12], glow: 1.2,
    boxes: [[0, 0, 0.09, 1.8, 0.01, 0.01, '#3a3a3a'], ...[-0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8].map((x, i) => [x, -0.01, 0.02 + (i % 2) * 0.02, 0.04, 0.06, 0.04, '#ffd98a'])],
  },
  {
    id: 'ledstrip', name: 'LED strip', kind: 'wall', y: 2.3, size: [1.6, 0.03, 0.04], glow: 0.9,
    boxes: [[0, 0, 0, 1.6, 0.04, 0.02, '#2b2d31'], [0, -0.012, 0.01, 1.56, 0.02, 0.01, '#ff6ad5']],
  },
  {
    id: 'gamechair', name: 'Gaming chair', kind: 'floor', size: [0.66, 0.66, 1.32], sit: 0.52,
    boxes: [
      [0, 0, 0, 0.62, 0.05, 0.62, '#2b2d31'], [0, 0, 0.05, 0.07, 0.38, 0.07, '#2b2d31'], [0, 0, 0.43, 0.54, 0.09, 0.52, '#c0392b'],
      [0, 0.26, 0.52, 0.54, 0.8, 0.1, '#c0392b'], [0, 0.25, 0.86, 0.3, 0.3, 0.11, '#2b2d31'],
      [-0.3, 0, 0.6, 0.06, 0.05, 0.4, '#2b2d31'], [0.3, 0, 0.6, 0.06, 0.05, 0.4, '#2b2d31'],
    ],
  },
  { id: 'duvetforest', name: 'Forest duvet', kind: 'bed', colors: ['#3f6b4a', '#e8e0cc'] },
  { id: 'duvetsunset', name: 'Sunset duvet', kind: 'bed', colors: ['#e07b4f', '#f2d35b'] },
  { id: 'duvetubc', name: 'Thunderbird duvet', kind: 'bed', colors: ['#002145', '#f2a900'] },
];

/**
 * A print of one of your own poster designs (server/posters.js), hung like any wall piece: a frame from these boxes and the
 * poster's image on its face (units.js). Never in the shop: only the server adds one (server/prints.js), naming its
 * poster by id (`poster` on the home.decor entry). The marketplace's bought prints take the same shape.
 */
export const PRINT_PIECE = {
  id: 'print', name: 'Poster print', kind: 'wall', y: 1.2, size: [0.64, 0.03, 0.84], print: 1,
  boxes: [[0, 0.005, 0, 0.64, 0.84, 0.02, '#2b2d31']],
};
/** Prints: the most an account keeps (packed or out) and the most out in one room, so a room holds at most `out` poster textures. */
export const PRINT = { own: 6, out: 4 };

export const DECOR_PIECE = Object.fromEntries([...DECOR_PIECES, PRINT_PIECE].map((p) => [p.id, p]));

/** The grid (m) the aim snaps a piece's centre to, and the finer step (m) it pans by and the rules accept. */
export const GRID = 0.25, FINE = 0.05;
/** How far a piece scales from its size: smallest, largest and step. */
export const SCALE = { min: 0.5, max: 1.5, step: 0.05 };
/** The most pieces in one stack (the one on the floor counts), and the lowest a wall piece hangs (m, its bottom). */
export const STACK = 3, WALL_LOW = 0.2;
/** Floor area (m², shared by `share` residents, homedata.js) per piece a unit holds out, and the fewest and most any unit holds. */
export const DECOR_AREA = 2.3, DECOR_MIN = 6, DECOR_MAX = 24;
/** The most pieces an account owns, placed or packed away. */
export const DECOR_OWN = 40;

/** The baked thumbnail sheets (tools/bake-thumbs.mjs, activities/residences/decorshot.js): every piece once, in catalogue order, as phone list cells and at detail size. */
export const DECOR_THUMBS = { size: 128, cols: 16, index: 'data/thumbs/decor/index.json' };
export const DECOR_THUMBS_BIG = { size: 288, cols: 16, index: 'data/thumbs/decor-288/index.json' };
/** The sheets' cells, by sheet id: one sheet, `all`. */
export const decorSheets = () => ({ all: DECOR_PIECES.map((p) => p.id) });
