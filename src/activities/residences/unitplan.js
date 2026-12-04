// Each residence unit's room as pure data, matched to UBC Student Housing's photos (Totem Park single, Brock Commons
// Tallwood studio) and a Wesbrook Village one-bedroom. Unit-local metres: s across the room (0 at the left wall, seen
// from the door), t into it (0 at the door wall), y up from the floor. A box is [s, t, y, w, h, d, colour, solid]
// with its base at y; the interior template (interiors/places/residences.js) places and draws them.
// `door` is the door's centre s and width; `bed` where the player wakes; `locker` the wardrobe's front; `hooks` the
// display plaques [s, t, y, facing], facing +1 for a plaque on the left wall (looking +s), -1 on the right, 0 on the far wall.

const C = {
  wall: '#eeebe4', trim: '#d9d4ca', carpet: '#4a5260', carpetGrey: '#6d6e70', maple: '#d8b98c', mapleDark: '#c29d6b', white: '#f4f3ef',
  linen: '#f3f1ec', blanket: '#3d5f9e', throw: '#b6c4c9', pillow: '#c94d5b', steel: '#9aa0a6', black: '#2b2d31', counter: '#d7c9a8',
  glass: '#a9c6d8', frame: '#8a9096', heater: '#e4e2dc', oak: '#b88a5a', sofa: '#59646f', rug: '#c9bfae', door: '#c49a68', lamp: '#f1e6c8',
};

const bedFrame = (s, t, w, d, top) => [
  [s, t, 0, w, 0.32, d, C.maple, true], [s, t, 0.32, w - 0.06, 0.2, d - 0.06, C.linen, false], [s, t + 0.08, 0.5, w - 0.04, 0.05, d - 0.5, top, false],
  [s, t - d / 2 + 0.05, 0, w, 0.95, 0.06, C.mapleDark, true], [s, t - d / 2 + 0.24, 0.52, w * 0.7, 0.14, 0.3, C.white, false],
  [s - w / 4, t + d / 2 - 0.03, 0, 0.05, 0.7, 0.05, C.maple, false], [s + w / 4, t + d / 2 - 0.03, 0, 0.05, 0.7, 0.05, C.maple, false], [s, t + d / 2 - 0.03, 0.5, w, 0.12, 0.05, C.maple, false],
];
/** A bed across the room, its head against the right wall (+s): centre s, t, length along s, width along t. */
const bedAcross = (s, t, len, w, top) => [
  [s, t, 0, len, 0.32, w, C.maple, true], [s, t, 0.32, len - 0.06, 0.2, w - 0.06, C.linen, false], [s - 0.25, t, 0.5, len - 0.5, 0.05, w - 0.04, top, false],
  [s + len / 2 - 0.05, t, 0, 0.06, 0.95, w, C.mapleDark, true], [s + len / 2 - 0.24, t, 0.52, 0.3, 0.14, w * 0.7, C.white, false],
  [s - len / 2 + 0.03, t, 0, 0.05, 0.55, w, C.maple, false],
];
/** An office chair: seat, back on the side away from the desk (+1 back towards +s, -1 towards -s), and a pedestal. */
const chair = (s, t, back) => [
  [s, t, 0, 0.5, 0.05, 0.5, C.black, false], [s, t, 0.05, 0.06, 0.38, 0.06, C.black, false], [s, t, 0.43, 0.46, 0.07, 0.46, C.black, false],
  [s + back * 0.22, t, 0.5, 0.05, 0.48, 0.44, C.black, false],
];
const desk = (s, t, len) => [
  [s, t, 0, 0.6, 0.74, len, C.maple, true], [s, t, 0.74, 0.62, 0.03, len + 0.02, C.mapleDark, false],
  [s, t - len / 2 + 0.25, 0.1, 0.58, 0.6, 0.44, C.mapleDark, false],
];
const glazing = (s, t, w, sill, h) => [
  [s, t, sill, w, h, 0.04, C.glass, false], [s, t, sill - 0.04, w + 0.12, 0.04, 0.2, C.trim, false], [s, t, sill + h, w + 0.12, 0.06, 0.08, C.frame, false],
  [s - w / 2, t, sill, 0.05, h, 0.08, C.frame, false], [s + w / 2, t, sill, 0.05, h, 0.08, C.frame, false], [s, t, sill, 0.04, h, 0.06, C.frame, false],
];

export const UNIT_PLANS = {
  totem: {
    size: [3.0, 4.2, 2.6], floor: C.carpet, wall: C.wall, door: [2.4, 0.9],
    boxes: [
      ...bedFrame(0.55, 2.7, 1.0, 2.05, C.blanket),
      [0.55, 3.55, 0.08, 0.7, 0.25, 0.6, C.mapleDark, false],
      ...glazing(1.5, 4.18, 1.3, 0.85, 1.4),
      [1.5, 4.12, 0.1, 1.2, 0.22, 0.08, C.heater, false],
      ...desk(2.69, 3.0, 1.1),
      [2.88, 3.0, 0.77, 0.24, 0.85, 1.1, C.maple, false], [2.82, 3.0, 1.2, 0.34, 0.03, 1.06, C.mapleDark, false],
      [2.35, 2.55, 0.77, 0.12, 0.3, 0.12, C.black, false], [2.35, 2.55, 1.07, 0.22, 0.14, 0.22, C.lamp, false],
      ...chair(2.2, 3.1, -1),
      [1.5, 4.14, 1.55, 1.3, 0.7, 0.03, C.white, false],
      [2.62, 1.0, 0, 0.75, 2.05, 0.62, C.maple, true], [2.62, 0.68, 0.06, 0.7, 1.95, 0.02, C.mapleDark, false],
      [1.45, 2.6, 0, 1.0, 0.01, 1.5, '#b33f40', false],
    ],
    bed: [0.55, 2.4], locker: [2.62, 1.0, 0.68], lamp: [2.35, 2.55, 1.15],
    hooks: [[0.02, 1.6, 1.55, 1], [0.02, 2.4, 1.55, 1]],
  },
  brock: {
    size: [3.4, 6.6, 2.7], floor: C.carpetGrey, wall: C.white, door: [0.8, 0.95],
    boxes: [
      [0.31, 1.6, 0, 0.62, 0.9, 2.4, C.white, true], [0.31, 1.6, 0.9, 0.64, 0.04, 2.42, C.counter, false], [0.06, 1.6, 0.94, 0.06, 0.6, 2.4, '#e7d2a8', false],
      [0.2, 1.6, 1.55, 0.4, 0.7, 2.4, C.white, false], [0.34, 2.2, 0.94, 0.4, 0.02, 0.5, C.steel, false], [0.31, 0.7, 0, 0.62, 0.85, 0.6, C.steel, false],
      [2.75, 1.25, 0, 1.3, 2.3, 0.62, C.white, true], [2.15, 1.57, 0.05, 0.02, 0.4, 0.02, C.steel, false], [2.75, 1.57, 0, 0.02, 2.3, 0.02, C.trim, false],
      ...bedAcross(2.37, 5.1, 2.05, 1.4, C.linen), [2.1, 5.1, 0.56, 0.4, 0.04, 1.36, C.throw, false],
      [3.15, 6.2, 0, 0.42, 0.55, 0.45, C.maple, false], [3.15, 6.2, 0.55, 0.12, 0.38, 0.12, C.black, false], [3.15, 6.2, 0.93, 0.3, 0.26, 0.3, C.lamp, false],
      ...desk(0.31, 4.3, 1.8), [0.16, 3.7, 0.77, 0.3, 0.55, 0.6, C.maple, false], [0.16, 3.7, 1.32, 0.32, 0.03, 0.62, C.mapleDark, false],
      ...chair(0.85, 4.5, 1),
      ...glazing(1.55, 6.58, 1.4, 0.35, 2.05),
    ],
    bed: [2.4, 4.3], locker: [2.75, 1.25, 1.56], lamp: [3.15, 6.2, 1.0],
    hooks: [[3.38, 3.0, 1.55, -1], [3.38, 3.8, 1.55, -1], [0.02, 5.4, 1.55, 1], [0.02, 6.1, 1.55, 1]],
  },
  wesbrook: {
    size: [6.0, 8.0, 2.9], floor: C.oak, wall: C.wall, door: [5.2, 1.0],
    boxes: [
      [5.4, 2.4, 0, 1.0, 0.92, 2.6, C.white, true], [5.4, 2.4, 0.92, 1.04, 0.04, 2.64, C.counter, false], [5.7, 2.4, 1.5, 0.4, 0.75, 2.6, C.white, false],
      [3.9, 2.4, 0, 0.9, 0.92, 1.8, C.black, true], [3.9, 2.4, 0.92, 1.0, 0.05, 2.0, C.counter, false],
      [3.4, 2.0, 0, 0.4, 0.75, 0.4, C.black, false], [3.4, 2.8, 0, 0.4, 0.75, 0.4, C.black, false],
      [1.6, 1.2, 0, 2.4, 2.3, 0.62, C.white, true],
      [2.6, 5.2, 0, 2.4, 0.45, 0.9, C.sofa, true], [2.6, 4.82, 0.45, 2.4, 0.4, 0.2, C.sofa, false], [1.48, 5.2, 0.45, 0.18, 0.2, 0.9, C.sofa, false], [3.72, 5.2, 0.45, 0.18, 0.2, 0.9, C.sofa, false],
      [2.6, 6.3, 0, 1.2, 0.4, 0.6, C.oak, true], [2.6, 5.9, 0, 2.6, 0.01, 1.8, C.rug, false],
      [0.4, 6.4, 0, 0.6, 1.8, 2.2, '#3d4a52', false],
      ...glazing(3.0, 7.98, 4.2, 0.1, 2.5),
      [5.0, 6.6, 0, 1.6, 0.32, 2.0, C.oak, true], [5.0, 6.6, 0.32, 1.54, 0.2, 1.94, C.linen, false], [5.0, 6.9, 0.52, 1.5, 0.05, 1.4, C.throw, false], [5.0, 5.66, 0, 1.6, 1.0, 0.06, C.oak, true],
      [4.05, 4.9, 0, 0.12, 2.9, 1.6, C.wall, true],
    ],
    bed: [5.0, 6.0], locker: [1.6, 1.2, 0.89], lamp: [0.4, 6.4, 1.9],
    hooks: [[0.02, 2.4, 1.6, 1], [0.02, 3.2, 1.6, 1], [0.02, 4.0, 1.6, 1], [0.02, 4.8, 1.6, 1], [5.98, 4.2, 1.6, -1], [5.98, 5.0, 1.6, -1], [1.2, 7.96, 2.3, 0], [4.8, 7.96, 2.3, 0]],
  },
};
