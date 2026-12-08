import { registerKit, box, cyl } from '../../kits/parts.js';

// Buchanan Building Block A (1866 Main Mall; Thompson Berwick & Pratt 1958, renewed by Busby Perkins+Will 2010): the
// plan frame, the slice's plan lines and its palette. Plan lines are in the block frame of BPW's 2009 tender plan (sheet
// A100's structural grid, registered to the OSM outline) and UBC Learning Spaces' published floor plans; colours are
// read off the 2011 Learning Spaces 360s and Commons photos. Sources per space in the Mapper drive, handoffs/UBCS-393.

export const ID = 4888;

/** Game (x, z) of block-frame (U, V): U along the block toward SSE from grid row 1, V toward the courtyard (ENE) from
 *  grid line A, the Main Mall face. */
export const uv = (U, V) => [-784.63 + 0.4788 * U + 0.8779 * V, -893.97 + 0.8779 * U - 0.4788 * V];

/** Level 2 plan lines (U, V): A201's front wall on corridor A220, the corridor's far wall (A202, A203 and the link's
 *  rooms), the slice's NNW end where A220 turns into A240, the link's SSE end at Block B and A201's end wall. */
export const U = { end: 12.7, a201: 37.1, b: 56.1 };
export const V = { main: 0, front: 12.3, far: 18.2 };

/** A201 in its own frame: x along the front wall from its NNW end (U - 12.7), d from the front wall toward Main Mall
 *  (12.3 - V). The rear vestibules A201B and A201A, the chamfered corners (A201C, shaft SH4A) and the three riser lines,
 *  each a polyline of [x, d], as the 2025 Learning Spaces plan draws them. */
export const HALL = {
  w: 24.4, d: 12.3,
  vestB: [0, 4.67, 0, 2.47], vestA: [19.67, 24.2, 0, 2.47],
  doorB: 1.7, doorA: 21.6,
  chamferC: [[4.67, 2.47], [0, 6.28]], chamferSH: [[22.2, 2.47], [24.1, 4.2]],
  risers: [
    [[4.67, 2.47], [9.33, 5.72], [15.0, 5.72], [19.67, 2.47]],
    [[2.67, 4.6], [8.0, 8.07], [16.2, 8.07], [21.2, 5.27]],
    [[0.11, 6.17], [7.56, 10.65], [16.9, 10.65], [24.3, 6.4]],
  ],
  /** Tier tops over the front floor (riser heights are not published; low tiers, as the 360 shows). */
  tiers: [0.3, 0.6, 0.9],
};

/** Ceiling heights over the door level (inferred: the pavilion's soffit from the entrance photos, the hall from its 360). */
export const CEIL = { lobby: 3.0, corridor: 3.4, hall: 4.3, vest: 2.6 };

export const C = {
  terrazzo: '#d9d6cf', band: '#4a4a4a', white: '#f2f1ec', red: '#8b2a24', maple: '#d9b98a', mapleSlat: '#cf9f62',
  ceiling: '#eceae4', plenum: '#9a9a96', hallCeiling: '#d8d0c2', charcoal: '#3a3c40', carpet: '#34363b', orange: '#c4502f',
  chalk: '#576067', alu: '#b9bcbe', fascia: '#3b3a3f', seat: '#5e6168', tablet: '#2e2e30', glowSky: '#e4eef2',
  lilac: '#c9b6e6', door: '#c9c6bf', rug: '#3d3a3c', sofaBlack: '#2a2a2d', sofaBlue: '#8fa3a6', exit: '#d8332a',
};

// A201's grey swivel tablet-arm chair on a black pedestal (2010 renewal: seats that turn 180 degrees), facing +z.
registerKit({
  tabletChair: {
    foot: [0.56, 0.56, 0],
    build: (L) => {
      cyl(L, 0.05, 0.05, 0.4, 0, 0, 0, '#1f2023', 8);
      cyl(L, 0.2, 0.2, 0.03, 0, 0, 0, '#1f2023', 10);
      box(L, 0.5, 0.09, 0.46, 0, 0.4, 0, C.seat);
      box(L, 0.5, 0.48, 0.08, 0, 0.5, -0.22, C.seat);
      box(L, 0.04, 0.05, 0.36, 0.27, 0.62, -0.02, '#1f2023');
      box(L, 0.38, 0.02, 0.32, 0.2, 0.71, 0.16, C.maple);
      box(L, 0.35, 0.02, 0.29, 0.2, 0.725, 0.16, C.tablet);
    },
  },
});
