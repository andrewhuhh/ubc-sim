// The garment graphics atlas (AGA-566): wordmarks, faculty names and small illustrations a piece names as `gfx`
// (player/collectiondata.js). Pure data and a pure painter, so tools load it in Node. The atlas is one 512 px
// single-channel mask of 16 cells (128 px each), painted from the ops below when render/wear.js is first asked for it,
// at boot: nothing is downloaded or decoded. A mask draws in the piece's second colour. All lettering is our own
// block alphabet: no crest, logo or mascot.

export const GFX_ATLAS = { size: 512, cols: 4, cell: 128 };

/** Block capitals, 5 by 7, a row per word. */
const FONT = {
  A: '01110 10001 10001 11111 10001 10001 10001',
  B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01111 10000 10000 10000 10000 10000 01111',
  D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111',
  F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01111 10000 10000 10111 10001 10001 01111',
  H: '10001 10001 10001 11111 10001 10001 10001',
  I: '11111 00100 00100 00100 00100 00100 11111',
  K: '10001 10010 10100 11000 10100 10010 10001',
  L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001',
  N: '10001 11001 10101 10101 10011 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110',
  R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110',
  T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110',
  W: '10001 10001 10001 10101 10101 11011 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100',
};

const text = (s, y, k, o = {}) => ['text', s, y, k, o];
const rect = (x, y, w, h) => ['rect', x, y, w, h];
const ring = (r0, r1) => ['ring', r0, r1];
const faculty = (name, k) => [text('UBC', 30, 5), rect(24, 72, 80, 4), text(name, 84, k)];

/**
 * Graphics by key: the cell it is painted in, where it goes on a garment (`on`: an anchor in player/garments.js) and
 * its size there in metres [w, h]. ops paint the cell in a 128 px square: text(string, top, pixel size, { arch, down }),
 * rect(x, y, w, h), ring(r0, r1) round the centre.
 */
export const GFX = {
  'ubc-wordmark': { cell: 0, on: 'chest', size: [0.26, 0.26], ops: [text('UBC', 40, 7)] },
  'arch-wordmark': { cell: 1, on: 'chest', size: [0.26, 0.26], ops: [text('UBC', 34, 7, { arch: 14 }), rect(20, 96, 88, 5)] },
  faculty: { cell: 0, on: 'chest', size: [0.26, 0.26] },
  'faculty-arts': { cell: 2, on: 'chest', size: [0.26, 0.26], ops: faculty('ARTS', 4) },
  'faculty-science': { cell: 3, on: 'chest', size: [0.26, 0.26], ops: faculty('SCIENCE', 2.6) },
  'faculty-engineering': { cell: 4, on: 'chest', size: [0.26, 0.26], ops: faculty('ENGINEERING', 1.7) },
  'faculty-commerce': { cell: 5, on: 'chest', size: [0.26, 0.26], ops: faculty('COMMERCE', 2.3) },
  'faculty-forestry': { cell: 6, on: 'chest', size: [0.26, 0.26], ops: faculty('FORESTRY', 2.3) },
  'faculty-kin': { cell: 7, on: 'chest', size: [0.26, 0.26], ops: faculty('KIN', 5) },
  'storm-wall': { cell: 8, on: 'chest', size: [0.26, 0.26], ops: [rect(34, 22, 60, 5), rect(34, 22, 5, 62), rect(89, 22, 5, 62), rect(34, 42, 60, 3), rect(34, 62, 60, 3), rect(52, 27, 3, 15), rect(72, 27, 3, 15), rect(62, 45, 3, 17), rect(46, 65, 3, 19), rect(78, 65, 3, 19), text('STORM', 92, 2.4), text('THE WALL', 111, 2)] },
  'leg-wordmark': { cell: 9, on: 'thigh', size: [0.06, 0.24], ops: [text('UBC', 6, 5, { down: true })] },
  'cap-ubc': { cell: 10, on: 'cap', size: [0.1, 0.1], ops: [text('UBC', 44, 6)] },
  'koerner-line': { cell: 11, on: 'tote', size: [0.2, 0.2], ops: [rect(14, 100, 100, 4), rect(22, 44, 84, 4), rect(22, 44, 4, 56), rect(102, 44, 4, 56), rect(40, 30, 48, 4), rect(40, 30, 4, 14), rect(84, 30, 4, 14), rect(38, 56, 3, 44), rect(54, 56, 3, 44), rect(70, 56, 3, 44), rect(86, 56, 3, 44), text('KOERNER', 110, 2)] },
  'campus-patch': { cell: 12, on: 'pack', size: [0.11, 0.11], ops: [ring(50, 58), text('UBC', 50, 5)] },
  'side-tape': { cell: 13, on: 'sleeves', size: [0.05, 0.5], ops: [rect(28, 0, 20, 128), rect(80, 0, 20, 128)] },
  'rowing-sleeve': { cell: 14, on: 'sleeve', size: [0.09, 0.09], ops: [text('ROW', 28, 5), rect(20, 76, 88, 5), rect(20, 90, 88, 5)] },
};

/** Paints the atlas: a Uint8Array of size x size mask bytes (255 is ink), rows top to bottom. */
export function gfxPixels() {
  const { size, cols, cell } = GFX_ATLAS, px = new Uint8Array(size * size);
  for (const g of Object.values(GFX)) {
    if (!g.ops) continue;
    const ox = (g.cell % cols) * cell, oy = Math.floor(g.cell / cols) * cell;
    const dot = (x, y) => { if (x >= 0 && y >= 0 && x < cell && y < cell) px[(oy + Math.floor(y)) * size + ox + Math.floor(x)] = 255; };
    const fill = (x, y, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j); };
    for (const [kind, a, b, c, d] of g.ops) {
      if (kind === 'rect') fill(a, b, c, d);
      else if (kind === 'ring') { for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) { const r = Math.hypot(x - 63.5, y - 63.5); if (r >= a && r <= b) dot(x, y); } }
      else {
        const n = a.length, adv = c * 6, o = d || {}, w = o.down ? c * 5 : n * adv - c;
        for (let i = 0; i < n; i++) {
          const rows = FONT[a[i]]?.split(' '), t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
          const x0 = o.down ? (cell - w) / 2 : (cell - w) / 2 + i * adv, y0 = o.down ? b + i * c * 8 : b + (o.arch ? o.arch * t * t : 0);
          if (rows) rows.forEach((row, ry) => [...row].forEach((bit, rx) => bit === '1' && fill(x0 + rx * c, y0 + ry * c, Math.ceil(c), Math.ceil(c))));
        }
      }
    }
  }
  return px;
}
