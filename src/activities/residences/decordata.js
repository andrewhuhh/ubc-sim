// The furniture catalogue for decorating a residence unit (activities/residences/decor.js), as pure data: the economy rules
// (economy/actions.js), prices (economy/prices.js DECOR), the Worker and tools all load it.
// A piece's `store: 'market'` means only the Marketplace sells it (economy/prices.js MARKET_DECOR). A piece's `size` is its footprint [w, d] (m, w across, d deep) and height h; `boxes` its model, [x, z, y, w, h, d, colour] about the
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
  ...[
    {
      id: 'pennant', name: 'Thunderbird pennant', kind: 'wall', y: 1.5, size: [0.8, 0.02, 0.3],
      boxes: [[-0.3, 0, 0, 0.2, 0.3, 0.01, '#002145'], [-0.1, 0, 0.035, 0.2, 0.23, 0.01, '#002145'], [0.1, 0, 0.07, 0.2, 0.16, 0.01, '#002145'], [0.3, 0, 0.11, 0.2, 0.08, 0.01, '#002145'], [-0.06, -0.006, 0.12, 0.5, 0.05, 0.01, '#f2a900']],
    },
    {
      id: 'cactus', name: 'Cactus trio', kind: 'top', size: [0.36, 0.14, 0.32],
      boxes: [[0, 0, 0, 0.36, 0.1, 0.14, '#c7643f'], [-0.11, 0, 0.1, 0.06, 0.16, 0.06, '#4f8f45'], [0, 0, 0.1, 0.07, 0.22, 0.07, '#3f7a3a'], [0.11, 0, 0.1, 0.06, 0.12, 0.06, '#58a04c'], [0.035, 0, 0.2, 0.05, 0.03, 0.04, '#3f7a3a']],
    },
    {
      id: 'lavalamp', name: 'Lava lamp', kind: 'top', size: [0.14, 0.14, 0.42], glow: 0.6,
      boxes: [[0, 0, 0, 0.14, 0.12, 0.14, '#8d9398'], [0, 0, 0.12, 0.1, 0.24, 0.1, '#e0533c'], [0, 0, 0.18, 0.05, 0.08, 0.05, '#f2d35b'], [0, 0, 0.36, 0.07, 0.06, 0.07, '#8d9398']],
    },
    {
      id: 'lantern', name: 'Paper lantern', kind: 'floor', size: [0.45, 0.45, 1.5], glow: 1,
      boxes: [[0, 0, 0, 0.3, 0.03, 0.3, '#2b2d31'], [0, 0, 0.03, 0.03, 1.02, 0.03, '#2b2d31'], [0, 0, 1.05, 0.45, 0.45, 0.45, '#f4ecd8'], [0, 0, 1.03, 0.36, 0.02, 0.36, '#d9cdb0']],
    },
    {
      id: 'terrarium', name: 'Terrarium', kind: 'top', size: [0.3, 0.3, 0.32],
      boxes: [[0, 0, 0, 0.3, 0.06, 0.3, '#6b4a2f'], [-0.06, 0.04, 0.06, 0.08, 0.1, 0.08, '#4f8f45'], [0.07, -0.03, 0.06, 0.06, 0.16, 0.06, '#3f7a3a'], ...[[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]].map(([x, z]) => [x, z, 0.06, 0.02, 0.24, 0.02, '#c9a24a']), [0, 0, 0.3, 0.3, 0.02, 0.3, '#c9a24a'], [0, 0.14, 0.06, 0.26, 0.24, 0.01, '#cfe3e0']],
    },
    {
      id: 'fig', name: 'Fiddle-leaf fig', kind: 'floor', size: [0.5, 0.5, 1.6],
      boxes: [
        [0, 0, 0, 0.36, 0.36, 0.36, '#e8e0cc'], [0, 0, 0.36, 0.04, 0.7, 0.04, '#6b4a2f'],
        [-0.12, 0, 0.8, 0.22, 0.2, 0.05, '#3f7a3a'], [0.12, 0.04, 0.95, 0.22, 0.2, 0.05, '#4f8f45'], [-0.06, -0.08, 1.1, 0.2, 0.22, 0.05, '#3f7a3a'],
        [0.1, 0.06, 1.25, 0.2, 0.2, 0.05, '#58a04c'], [0, 0, 1.4, 0.2, 0.2, 0.05, '#4f8f45'],
      ],
    },
    {
      id: 'barstools', name: 'Bar stools', kind: 'floor', size: [0.9, 0.4, 0.75],
      boxes: [-0.25, 0.25].flatMap((x) => [[x, 0, 0, 0.3, 0.03, 0.3, '#2b2d31'], [x, 0, 0.03, 0.04, 0.64, 0.04, '#8d9398'], [x, 0, 0.3, 0.26, 0.02, 0.26, '#8d9398'], [x, 0, 0.67, 0.36, 0.08, 0.36, '#c0392b']]),
    },
    {
      id: 'trunk', name: 'Vintage trunk', kind: 'floor', size: [0.9, 0.5, 0.5],
      boxes: [[0, 0, 0, 0.9, 0.46, 0.5, '#7a4a2a'], [0, 0, 0.46, 0.86, 0.04, 0.46, '#6b3f22'], [-0.3, -0.252, 0, 0.05, 0.5, 0.01, '#c9a24a'], [0.3, -0.252, 0, 0.05, 0.5, 0.01, '#c9a24a'], [0, -0.256, 0.36, 0.08, 0.08, 0.01, '#c9a24a']],
    },
    {
      id: 'ladder', name: 'Ladder bookcase', kind: 'floor', size: [0.6, 0.35, 1.8],
      boxes: [
        [-0.28, 0.06, 0, 0.04, 1.8, 0.04, '#c29d6b'], [0.28, 0.06, 0, 0.04, 1.8, 0.04, '#c29d6b'],
        ...[[0.04, 0.34], [0.5, 0.27], [0.95, 0.2], [1.4, 0.14]].map(([y, d]) => [0, 0.17 - d / 2, y, 0.56, 0.02, d, '#c29d6b']),
        [-0.12, -0.04, 0.06, 0.2, 0.24, 0.2, '#2f4f6e'], [0.14, 0.02, 0.52, 0.16, 0.2, 0.16, '#7d3b3b'], [0, 0.06, 0.97, 0.12, 0.18, 0.12, '#58a04c'],
      ],
    },
    {
      id: 'skaterack', name: 'Skateboard rack', kind: 'wall', y: 1, size: [0.9, 0.08, 0.6],
      boxes: [[0, 0, 0, 0.9, 0.6, 0.02, '#8a6a46'], [0, -0.03, 0.42, 0.84, 0.02, 0.06, '#e85d75'], [0, -0.03, 0.12, 0.84, 0.02, 0.06, '#2f6f8f'], ...[-0.28, 0.28].flatMap((x) => [[x, -0.05, 0.38, 0.06, 0.04, 0.04, '#e8e0cc'], [x, -0.05, 0.08, 0.06, 0.04, 0.04, '#e8e0cc']])],
    },
    {
      id: 'canopy', name: 'Fairy-light canopy', kind: 'wall', y: 1.7, size: [2, 0.04, 0.6], glow: 1.4,
      boxes: [
        ...[0, 1, 2, 3].map((i) => [0, 0, 0.58 - i * 0.18, 2, 0.01, 0.01, '#3a3a3a']),
        ...Array.from({ length: 28 }, (_, i) => [-0.93 + (i % 7) * 0.31, -0.01, 0.53 - Math.floor(i / 7) * 0.18, 0.04, 0.05, 0.04, '#fff0b8']),
      ],
    },
    {
      id: 'sunsetprint', name: 'Wreck Beach sunset print', kind: 'wall', y: 1.3, size: [0.8, 0.03, 0.55],
      boxes: [[0, 0, 0, 0.8, 0.55, 0.02, '#e8e0cc'], [0, -0.012, 0.28, 0.7, 0.21, 0.01, '#f08a4b'], [0, -0.012, 0.18, 0.7, 0.1, 0.01, '#f2d35b'], [0, -0.012, 0.05, 0.7, 0.13, 0.01, '#2f5f7a'], [0, -0.016, 0.2, 0.14, 0.07, 0.01, '#fff2c0']],
    },
    {
      id: 'clockprint', name: 'Clock Tower print', kind: 'wall', y: 1.25, size: [0.5, 0.03, 0.7],
      boxes: [[0, 0, 0, 0.5, 0.7, 0.02, '#2b2d31'], [0, -0.012, 0.04, 0.44, 0.62, 0.01, '#9cc3d5'], [0, -0.016, 0.04, 0.1, 0.5, 0.01, '#b8b3a6'], [0, -0.02, 0.4, 0.06, 0.06, 0.01, '#f4ecd8'], [0, -0.016, 0.04, 0.44, 0.08, 0.01, '#4f8f45']],
    },
    {
      id: 'papasan', name: 'Papasan chair', kind: 'floor', size: [1, 1, 0.85],
      boxes: [[0, 0, 0, 0.5, 0.2, 0.5, '#a9744a'], [0, 0, 0.2, 1, 0.12, 1, '#a9744a'], [0, 0.04, 0.3, 0.88, 0.12, 0.88, '#e0c9a0'], [0, 0.42, 0.32, 0.9, 0.5, 0.12, '#a9744a'], [0, 0.34, 0.4, 0.8, 0.4, 0.1, '#e0c9a0']],
    },
    {
      id: 'opensign', name: 'Neon "Open" sign', kind: 'wall', y: 1.5, size: [0.7, 0.04, 0.3], glow: 1.2,
      boxes: [[0, 0, 0, 0.7, 0.3, 0.02, '#1a1c20'], [0, -0.015, 0.03, 0.64, 0.02, 0.01, '#3fb6e0'], [0, -0.015, 0.25, 0.64, 0.02, 0.01, '#3fb6e0'], ...[-0.22, -0.07, 0.07, 0.22].map((x) => [x, -0.02, 0.08, 0.1, 0.14, 0.01, '#ff4f6a'])],
    },
    {
      id: 'shagrug', name: 'Shag rug', kind: 'flat', size: [2, 1.4, 0.03],
      boxes: [[0, 0, 0, 2, 0.02, 1.4, '#e9dcc6'], ...[-0.6, 0, 0.6].map((x) => [x, 0, 0.004, 0.5, 0.02, 1.2, '#dccbb0'])],
    },
    {
      id: 'recordwall', name: 'Record wall', kind: 'wall', y: 1.2, size: [1.2, 0.03, 0.6],
      boxes: ['#e85d75', '#2f4858', '#f2d35b', '#5c8fa8', '#1f2a44', '#d9a066', '#3f7a3a', '#8c6bb1'].map((c, i) => [-0.45 + (i % 4) * 0.3, -0.01, (i < 4 ? 0.31 : 0.01), 0.28, 0.28, 0.01, c]),
    },
    {
      id: 'hammock', name: 'Hammock chair', kind: 'floor', size: [0.8, 0.8, 1.9],
      boxes: [
        [0, 0, 0, 0.8, 0.04, 0.8, '#2b2d31'], [0, 0.36, 0.04, 0.05, 1.8, 0.05, '#2b2d31'], [0, 0.18, 1.84, 0.05, 0.05, 0.4, '#2b2d31'],
        [0, 0, 1.2, 0.02, 0.64, 0.02, '#c9b38a'], [0, 0, 0.45, 0.62, 0.12, 0.62, '#e0c9a0'], [0, 0.26, 0.55, 0.62, 0.55, 0.1, '#e0c9a0'], [0, 0, 0.56, 0.5, 0.08, 0.5, '#5c8fa8'],
      ],
    },
    {
      id: 'arclamp', name: 'Arc floor lamp', kind: 'floor', size: [1.2, 0.4, 1.9], glow: 1.6,
      boxes: [[-0.45, 0, 0, 0.3, 0.1, 0.3, '#e9e9e6'], [-0.45, 0, 0.1, 0.03, 1.5, 0.03, '#b8b3a6'], [-0.2, 0, 1.6, 0.5, 0.03, 0.03, '#b8b3a6'], [0.08, 0, 1.6, 0.1, 0.03, 0.03, '#b8b3a6'], [0.3, 0, 1.4, 0.36, 0.2, 0.36, '#e9e9e6']],
    },
    {
      id: 'espresso', name: 'Espresso machine', kind: 'top', size: [0.3, 0.3, 0.36],
      boxes: [[0, 0, 0, 0.3, 0.06, 0.3, '#2b2d31'], [0, 0.06, 0.06, 0.3, 0.3, 0.18, '#b8b3a6'], [0, -0.06, 0.2, 0.1, 0.04, 0.1, '#2b2d31'], [0, -0.06, 0.06, 0.07, 0.07, 0.07, '#e8e0cc']],
    },
    {
      id: 'drafting', name: 'Drafting table', kind: 'floor', size: [1, 0.7, 0.95],
      boxes: [[-0.45, 0, 0, 0.05, 0.8, 0.6, '#b88a5a'], [0.45, 0, 0, 0.05, 0.8, 0.6, '#b88a5a'], [0, 0, 0.2, 0.86, 0.04, 0.05, '#b88a5a'], [0, 0, 0.8, 1, 0.15, 0.7, '#e9e4d8'], [0.1, -0.04, 0.95, 0.42, 0.005, 0.3, '#ffffff']],
    },
    {
      id: 'futon', name: 'Futon', kind: 'floor', size: [1.9, 0.9, 0.8],
      boxes: [[0, 0, 0, 1.9, 0.22, 0.9, '#6b4a2f'], [0, -0.04, 0.22, 1.8, 0.16, 0.8, '#2f4858'], [0, 0.36, 0.22, 1.8, 0.58, 0.18, '#2f4858'], [-0.6, 0.2, 0.38, 0.4, 0.3, 0.12, '#f2a900']],
    },
    {
      id: 'retrofridge', name: 'Retro mini fridge', kind: 'floor', size: [0.55, 0.55, 0.9],
      boxes: [[0, 0, 0, 0.55, 0.9, 0.55, '#9fd6c4'], [0, -0.28, 0.62, 0.55, 0.01, 0.01, '#7fb8a6'], [0.2, -0.29, 0.66, 0.04, 0.16, 0.03, '#d9dcdf'], [0, -0.285, 0.78, 0.18, 0.05, 0.01, '#e8e0cc']],
    },
    {
      id: 'surfboard', name: 'Surfboard', kind: 'wall', y: 0.3, size: [0.5, 0.08, 1.9],
      boxes: [[0, -0.02, 0.1, 0.34, 1.7, 0.05, '#f4ecd8'], [0, -0.02, 0, 0.2, 0.1, 0.05, '#f4ecd8'], [0, -0.02, 1.8, 0.16, 0.1, 0.05, '#f4ecd8'], [0, -0.05, 0.1, 0.04, 1.7, 0.01, '#3fb6e0'], [0, -0.05, 0.9, 0.34, 0.06, 0.01, '#e85d75']],
    },
    {
      id: 'console', name: 'Record console', kind: 'floor', size: [1.2, 0.45, 0.75],
      boxes: [
        ...[-0.5, 0.5].map((x) => [x, 0, 0, 0.05, 0.2, 0.05, '#2b2d31']), [0, 0, 0.2, 1.2, 0.45, 0.45, '#8a5a34'],
        [-0.3, -0.226, 0.26, 0.5, 0.33, 0.01, '#6b4a2f'], [0.3, -0.226, 0.26, 0.5, 0.33, 0.01, '#3a3a3a'],
        [0.25, 0, 0.65, 0.4, 0.04, 0.36, '#2b2d31'], [0.25, 0, 0.69, 0.3, 0.01, 0.3, '#111111'], [0.25, 0, 0.7, 0.1, 0.01, 0.1, '#e85d75'],
      ],
    },
    {
      id: 'neonbird', name: 'Neon Thunderbird', kind: 'wall', y: 1.4, size: [0.9, 0.04, 0.7], glow: 1.4,
      boxes: [
        [0, 0, 0, 0.9, 0.7, 0.02, '#1a1c20'], [0, -0.02, 0.15, 0.08, 0.45, 0.01, '#f2a900'], [0, -0.02, 0.5, 0.16, 0.1, 0.01, '#f2a900'],
        [-0.22, -0.02, 0.4, 0.34, 0.05, 0.01, '#3fb6e0'], [0.22, -0.02, 0.4, 0.34, 0.05, 0.01, '#3fb6e0'], [-0.33, -0.02, 0.28, 0.12, 0.12, 0.01, '#3fb6e0'], [0.33, -0.02, 0.28, 0.12, 0.12, 0.01, '#3fb6e0'],
      ],
    },
    {
      id: 'chesterfield', name: 'Chesterfield sofa', kind: 'floor', size: [2, 0.9, 0.8],
      boxes: [[0, 0, 0, 2, 0.1, 0.9, '#2b2d31'], [0, -0.04, 0.1, 1.7, 0.32, 0.8, '#7d2f2f'], [0, 0.36, 0.1, 2, 0.7, 0.18, '#6b2626'], [-0.92, 0, 0.1, 0.16, 0.62, 0.9, '#6b2626'], [0.92, 0, 0.1, 0.16, 0.62, 0.9, '#6b2626']],
    },
    {
      id: 'aquarium', name: 'Aquarium', kind: 'floor', size: [1, 0.4, 1.25], glow: 0.8,
      boxes: [
        [0, 0, 0, 1, 0.7, 0.4, '#2b2d31'], [0, 0, 0.7, 1, 0.04, 0.4, '#1a1c20'], [0, 0, 0.74, 0.96, 0.46, 0.36, '#5fb3d0'], [0, 0, 0.74, 0.96, 0.06, 0.36, '#d9c79a'],
        [-0.2, -0.05, 0.92, 0.1, 0.05, 0.02, '#f08a4b'], [0.18, 0.02, 1.02, 0.08, 0.04, 0.02, '#f2d35b'], [0.3, 0.05, 0.8, 0.05, 0.3, 0.05, '#3f7a3a'], [0, 0, 1.2, 1, 0.05, 0.4, '#1a1c20'],
      ],
    },
    {
      id: 'piano', name: 'Electric piano', kind: 'floor', size: [1.35, 0.4, 0.9],
      boxes: [[-0.6, 0, 0, 0.05, 0.72, 0.36, '#1a1c20'], [0.6, 0, 0, 0.05, 0.72, 0.36, '#1a1c20'], [0, 0.05, 0.72, 1.35, 0.12, 0.3, '#1a1c20'], [0, -0.12, 0.76, 1.25, 0.03, 0.14, '#f4f4f0'], ...Array.from({ length: 12 }, (_, i) => [-0.55 + i * 0.1, -0.1, 0.79, 0.04, 0.02, 0.08, '#111111']), [0, 0.18, 0.84, 1.35, 0.06, 0.04, '#1a1c20']],
    },
    {
      id: 'eggchair', name: 'Egg chair', kind: 'floor', size: [0.9, 0.9, 1.3],
      boxes: [[0, 0, 0, 0.5, 0.04, 0.5, '#b8b3a6'], [0, 0, 0.04, 0.06, 0.3, 0.06, '#b8b3a6'], [0, 0.06, 0.34, 0.86, 0.14, 0.78, '#e9e9e6'], [0, 0.38, 0.48, 0.86, 0.76, 0.1, '#e9e9e6'], [-0.4, 0.14, 0.48, 0.06, 0.7, 0.5, '#e9e9e6'], [0.4, 0.14, 0.48, 0.06, 0.7, 0.5, '#e9e9e6'], [0, 0.2, 1.18, 0.86, 0.06, 0.4, '#e9e9e6'], [0, 0.04, 0.48, 0.7, 0.1, 0.6, '#d65f3c'], [0, 0.3, 0.58, 0.7, 0.56, 0.1, '#d65f3c']],
    },
    {
      id: 'pcdesk', name: 'Gaming PC desk', kind: 'floor', size: [1.4, 0.7, 1.25],
      boxes: [
        [-0.66, 0, 0, 0.06, 0.74, 0.66, '#2b2d31'], [0.66, 0, 0, 0.06, 0.74, 0.66, '#2b2d31'], [0, 0, 0.72, 1.4, 0.04, 0.7, '#2b2d31'],
        [-0.2, 0.18, 0.76, 0.6, 0.36, 0.04, '#17191c'], [-0.2, 0.17, 0.8, 0.56, 0.3, 0.01, '#3f5fd0'], [0.3, 0.18, 0.76, 0.4, 0.28, 0.04, '#17191c'],
        [0.5, 0.05, 0.76, 0.2, 0.46, 0.44, '#1a1c20'], [0.5, -0.17, 0.8, 0.02, 0.38, 0.01, '#d04fe0'], [-0.15, -0.15, 0.76, 0.5, 0.02, 0.16, '#3a3d40'],
      ],
    },
    {
      id: 'arcade', name: 'Arcade cabinet', kind: 'floor', size: [0.7, 0.8, 1.8], glow: 0.8,
      boxes: [
        [0, 0.1, 0, 0.7, 1.8, 0.6, '#2a3a8c'], [0, -0.25, 0, 0.66, 0.9, 0.12, '#2a3a8c'], [0, -0.28, 0.9, 0.66, 0.06, 0.24, '#1a1c20'],
        [-0.12, -0.32, 0.96, 0.04, 0.06, 0.04, '#e0533c'], [0.08, -0.32, 0.96, 0.05, 0.02, 0.05, '#f2d35b'], [0.18, -0.32, 0.96, 0.05, 0.02, 0.05, '#3fb6e0'],
        [0, -0.205, 1.02, 0.56, 0.44, 0.01, '#1f8a5a'], [0, -0.205, 1.58, 0.6, 0.16, 0.01, '#f2a900'],
      ],
    },
  ].map((p) => ({ ...p, store: 'market' })),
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
