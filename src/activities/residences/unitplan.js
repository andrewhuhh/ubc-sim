// Each residence unit's room as pure data, matched to UBC Student Housing's photos and room types (Totem Park single and
// connected single, Place Vanier single and shared, Orchard Commons connected single and shared, Brock Commons Tallwood
// studio) and a Wesbrook Village one-bedroom. Unit-local metres: s across the room (0 at the left wall, seen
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

/** A desk against the far wall: centre s, t, length along s. */
const deskFar = (s, t, len) => [
  [s, t, 0, len, 0.74, 0.6, C.maple, true], [s, t, 0.74, len + 0.02, 0.03, 0.62, C.mapleDark, false],
  [s - len / 2 + 0.25, t, 0.1, 0.44, 0.6, 0.58, C.mapleDark, false],
];
/** A chair at a far-wall desk, its back towards the door. */
const chairFar = (s, t) => [
  [s, t, 0, 0.5, 0.05, 0.5, C.black, false], [s, t, 0.05, 0.06, 0.38, 0.06, C.black, false], [s, t, 0.43, 0.46, 0.07, 0.46, C.black, false],
  [s, t - 0.22, 0.5, 0.44, 0.48, 0.05, C.black, false],
];
/** A desk lamp: base at s, t on a desk top. */
const deskLamp = (s, t) => [[s, t, 0.77, 0.12, 0.3, 0.12, C.black, false], [s, t, 1.07, 0.22, 0.14, 0.22, C.lamp, false]];
/** A wardrobe on the door wall, opening into the room: centre s, width along s. */
const wardrobeIn = (s, w, wood, face) => [[s, 0.33, 0, w, 2.05, 0.6, wood, true], [s, 0.64, 0.06, w - 0.06, 1.95, 0.02, face, false]];
/** A wardrobe on the right wall, opening towards -s: centre t, depth along t. */
const wardrobeRight = (W, t, d, wood, face) => [[W - 0.3, t, 0, 0.6, 2.05, d, wood, true], [W - 0.61, t, 0.06, 0.02, 1.95, d - 0.06, face, false]];
/** The semi-private washroom in the near-left corner (s 0..w, t 0..d), shut, its door on the room side. */
const washroom = (w, d, h, wall, door) => [
  [(w + 0.1) / 2, d + 0.05, 0, w + 0.1, h, 0.1, wall, true], [w + 0.05, d / 2, 0, 0.1, h, d, wall, true],
  [w + 0.11, d / 2 + 0.1, 0, 0.02, 2.05, 0.8, door, false], [w + 0.13, d / 2 + 0.4, 1.0, 0.03, 0.03, 0.12, C.steel, false],
];
/** A heater under a window centred at s on the far wall t = D. */
const heater = (s, D, w) => [[s, D - 0.06, 0.1, w, 0.22, 0.08, C.heater, false]];
/** A bike hook on the right wall at t. */
const bikeHook = (W, t) => [[W - 0.04, t, 1.75, 0.06, 0.16, 0.04, C.steel, false], [W - 0.1, t, 1.88, 0.14, 0.04, 0.04, C.steel, false]];

/** A kitchenette run on the left wall: base cabinets, counter, sink, upper cabinets and a fridge, over t0..t1. */
const kitchenette = (t0, t1, top) => [
  [0.31, (t0 + t1) / 2, 0, 0.62, 0.9, t1 - t0, C.white, true], [0.31, (t0 + t1) / 2, 0.9, 0.64, 0.04, t1 - t0 + 0.02, top, false],
  [0.2, (t0 + t1) / 2, 1.55, 0.4, 0.7, t1 - t0, C.white, false], [0.34, (t0 + t1) / 2 + 0.3, 0.94, 0.4, 0.02, 0.5, C.steel, false],
  [0.31, t0 + 0.32, 0, 0.62, 1.8, 0.62, C.steel, true],
];
/** A partition across the room at t with a doorway centred at s of width w: wall either side, header above, an open door leaf. */
const partition = (W, H, t, s, w, wall, door) => [
  [(s - w / 2) / 2, t, 0, s - w / 2, H, 0.1, wall, true], [(s + w / 2 + W) / 2, t, 0, W - s - w / 2, H, 0.1, wall, true],
  [s, t, 2.1, w, H - 2.1, 0.1, wall, false], [s + w / 2 - 0.03, t + 0.4, 0, 0.04, 2.05, 0.78, door, false],
];
/** A small table with two chairs, centred at s, t. */
const table = (s, t, top) => [
  [s, t, 0, 0.8, 0.74, 0.8, top, true], [s - 0.6, t, 0, 0.42, 0.45, 0.42, C.black, false], [s + 0.6, t, 0, 0.42, 0.45, 0.42, C.black, false],
  [s - 0.8, t, 0.45, 0.04, 0.45, 0.4, C.black, false], [s + 0.8, t, 0.45, 0.04, 0.45, 0.4, C.black, false],
];

const V = { floor: '#8a7b66', wall: '#ece5d6', oak: '#9c7148', face: '#87603b' };
const O = { floor: '#b59a78', birch: '#e0c9a6', face: '#cdb48c', door: '#d8c7a8' };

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
  hemlesem: {
    size: [2.9, 5.0, 2.6], floor: C.carpet, wall: C.wall, door: [2.35, 0.85],
    boxes: [
      ...washroom(1.4, 1.8, 2.6, C.wall, C.door),
      ...wardrobeRight(2.9, 2.2, 0.75, C.maple, C.mapleDark),
      ...bedFrame(0.52, 3.2, 1.0, 2.0, C.blanket),
      ...desk(2.59, 3.75, 1.2), ...chair(2.1, 3.85, -1), ...deskLamp(2.4, 3.3),
      [2.78, 3.75, 1.2, 0.24, 0.03, 1.1, C.mapleDark, false],
      ...glazing(1.45, 4.98, 1.6, 0.8, 1.5), ...heater(1.45, 5.0, 1.4),
      ...bikeHook(2.9, 1.2),
      [1.45, 2.9, 0, 0.8, 0.01, 1.3, '#b33f40', false],
    ],
    bed: [0.52, 2.9], locker: [2.0, 2.2, 1.8], lamp: [2.4, 3.3, 1.15],
    hooks: [[0.02, 2.7, 1.6, 1], [0.02, 3.6, 1.6, 1]],
  },
  vanier: {
    size: [2.8, 3.8, 2.5], floor: V.floor, wall: V.wall, door: [2.25, 0.85],
    boxes: [
      ...wardrobeIn(0.45, 0.85, V.oak, V.face),
      ...bedFrame(0.52, 2.65, 1.0, 2.0, '#7a2e35'),
      ...glazing(1.5, 3.78, 1.2, 0.9, 1.2), ...heater(1.5, 3.8, 1.1),
      ...desk(2.49, 2.85, 1.2), ...chair(2.0, 2.95, -1), ...deskLamp(2.45, 2.4),
      [2.78, 2.85, 1.45, 0.02, 0.6, 0.9, '#b98a55', false],
      [1.45, 1.9, 0, 0.9, 0.01, 1.2, '#4f6b52', false],
    ],
    bed: [0.52, 2.3], locker: [0.45, 0.33, 0.63], lamp: [2.45, 2.4, 1.15],
    hooks: [[0.02, 2.1, 1.6, 1], [0.02, 3.0, 1.6, 1]],
  },
  vaniershared: {
    size: [4.2, 4.4, 2.5], floor: V.floor, wall: V.wall, door: [2.1, 0.9],
    boxes: [
      ...wardrobeIn(0.5, 0.9, V.oak, V.face), ...wardrobeIn(3.7, 0.9, V.oak, V.face),
      ...bedFrame(0.52, 2.55, 1.0, 2.0, '#7a2e35'), ...bedFrame(3.68, 2.55, 1.0, 2.0, '#2e5a7a'),
      ...deskFar(1.45, 4.08, 1.0), ...chairFar(1.45, 3.5), ...deskLamp(1.15, 4.15),
      ...deskFar(2.75, 4.08, 1.0), ...chairFar(2.75, 3.5), ...deskLamp(3.05, 4.15),
      ...glazing(2.1, 4.38, 2.2, 0.95, 1.2), ...heater(2.1, 4.4, 1.8),
      [2.1, 2.3, 0, 1.4, 0.01, 1.6, '#6b5b4b', false],
    ],
    bed: [3.68, 2.2], locker: [3.7, 0.33, 0.63], lamp: [3.05, 4.15, 1.15],
    hooks: [[4.18, 2.9, 1.6, -1]],
  },
  orchard: {
    size: [3.0, 5.4, 2.6], floor: O.floor, wall: C.white, door: [2.4, 0.9],
    boxes: [
      ...washroom(1.5, 1.9, 2.6, C.white, O.door),
      ...wardrobeRight(3.0, 2.35, 0.8, O.birch, O.face),
      ...bedFrame(0.52, 3.35, 1.0, 2.0, '#2f6e6a'),
      ...desk(2.69, 3.95, 1.3), ...chair(2.2, 4.05, -1), ...deskLamp(2.45, 3.45),
      [2.88, 3.95, 1.2, 0.24, 0.03, 1.2, C.mapleDark, false],
      ...glazing(1.5, 5.38, 2.5, 0.45, 1.95), ...heater(1.5, 5.4, 1.2),
      ...bikeHook(3.0, 1.3),
    ],
    bed: [0.52, 3.0], locker: [2.1, 2.35, 1.95], lamp: [2.45, 3.45, 1.15],
    hooks: [[0.02, 2.7, 1.6, 1], [0.02, 3.5, 1.6, 1], [0.02, 4.3, 1.6, 1]],
  },
  orchardshared: {
    size: [4.0, 5.2, 2.6], floor: O.floor, wall: C.white, door: [2.3, 0.9],
    boxes: [
      ...washroom(1.5, 2.0, 2.6, C.white, O.door),
      ...wardrobeIn(3.4, 1.1, O.birch, O.face), [3.4, 0.655, 0.06, 0.02, 1.95, 0.01, C.steel, false],
      ...bedFrame(0.52, 3.2, 1.0, 2.0, '#2f6e6a'), ...bedFrame(3.48, 2.9, 1.0, 2.0, '#8a4f7d'),
      ...deskFar(1.55, 4.88, 1.0), ...chairFar(1.55, 4.3), ...deskLamp(1.25, 4.95),
      ...deskFar(2.75, 4.88, 1.0), ...chairFar(2.75, 4.3), ...deskLamp(3.05, 4.95),
      ...glazing(2.0, 5.18, 3.0, 0.45, 1.95), ...heater(2.0, 5.2, 1.0),
      ...bikeHook(4.0, 4.5),
    ],
    bed: [3.48, 2.6], locker: [3.4, 0.33, 0.63], lamp: [3.05, 4.95, 1.15],
    hooks: [[3.98, 4.3, 1.6, -1], [0.02, 4.6, 1.6, 1]],
  },
  saltwater: {
    size: [3.6, 6.4, 2.7], floor: '#a88f6c', wall: C.white, door: [3.0, 0.95],
    boxes: [
      ...kitchenette(0.2, 2.6, '#3b3f44'),
      ...wardrobeRight(3.6, 1.6, 1.1, '#d6c3a2', '#c4ad86'),
      ...bedAcross(2.55, 5.55, 2.05, 1.4, C.linen), [2.25, 5.55, 0.56, 0.4, 0.04, 1.36, '#3f6f8f', false],
      ...desk(0.31, 4.3, 1.6), ...chair(0.85, 4.4, 1), ...deskLamp(0.3, 3.75),
      ...glazing(1.8, 6.38, 2.6, 0.35, 2.1),
      [1.9, 3.6, 0, 1.6, 0.01, 1.4, '#7d8c84', false],
    ],
    bed: [2.6, 4.9], locker: [2.9, 1.6, 1.05], lamp: [0.3, 3.75, 1.15],
    hooks: [[3.58, 3.1, 1.6, -1], [3.58, 3.9, 1.6, -1], [0.02, 5.3, 1.6, 1], [0.02, 6.0, 1.6, 1]],
  },
  gage: {
    size: [3.4, 6.6, 2.5], floor: '#9b8a70', wall: C.wall, door: [2.6, 0.9],
    boxes: [
      ...kitchenette(0.2, 2.2, C.counter), ...table(1.9, 1.9, C.maple),
      ...partition(3.4, 2.5, 3.0, 2.6, 0.85, C.wall, C.door),
      ...bedFrame(0.52, 4.6, 1.0, 2.0, '#5b4a7a'),
      ...desk(3.09, 4.9, 1.2), ...chair(2.6, 5.0, -1), ...deskLamp(2.95, 4.4),
      ...wardrobeRight(3.4, 3.85, 0.7, C.maple, C.mapleDark),
      ...glazing(1.6, 6.58, 1.4, 0.85, 1.3), ...heater(1.6, 6.6, 1.2),
    ],
    bed: [0.52, 4.3], locker: [2.5, 3.85, 3.5], lamp: [2.95, 4.4, 1.15],
    hooks: [[0.02, 4.0, 1.6, 1], [0.02, 4.9, 1.6, 1], [0.02, 5.8, 1.6, 1]],
  },
  ponderosa: {
    size: [3.3, 6.2, 2.6], floor: C.carpetGrey, wall: C.white, door: [2.7, 0.9],
    boxes: [
      ...kitchenette(0.2, 2.4, C.counter),
      ...wardrobeRight(3.3, 1.5, 0.9, C.white, C.trim),
      ...bedFrame(0.52, 4.95, 1.0, 2.0, '#2f4f6e'),
      ...desk(2.99, 4.6, 1.4), ...chair(2.5, 4.7, -1), ...deskLamp(2.85, 4.05),
      ...glazing(1.65, 6.18, 2.2, 0.5, 1.9), ...heater(1.65, 6.2, 1.4),
      [1.7, 3.3, 0, 1.2, 0.01, 1.6, '#c9bfae', false],
    ],
    bed: [0.52, 4.6], locker: [2.5, 1.5, 1.05], lamp: [2.85, 4.05, 1.15],
    hooks: [[0.02, 3.0, 1.6, 1], [0.02, 3.8, 1.6, 1], [3.28, 3.2, 1.6, -1], [3.28, 3.8, 1.6, -1]],
  },
  fairview: {
    size: [3.6, 6.8, 2.5], floor: C.oak, wall: C.wall, door: [2.8, 0.9],
    boxes: [
      ...kitchenette(0.2, 2.4, C.counter), ...table(2.0, 2.0, C.oak),
      ...partition(3.6, 2.5, 3.2, 2.8, 0.85, C.wall, C.door),
      ...bedFrame(0.52, 4.9, 1.0, 2.0, '#6e5a3c'),
      ...desk(3.29, 5.2, 1.3), ...chair(2.8, 5.3, -1), ...deskLamp(3.15, 4.7),
      ...wardrobeRight(3.6, 4.15, 0.7, C.oak, '#a57b4f'),
      ...glazing(1.7, 6.78, 1.6, 0.85, 1.3), ...heater(1.7, 6.8, 1.4),
    ],
    bed: [0.52, 4.6], locker: [2.7, 4.15, 3.8], lamp: [3.15, 4.7, 1.15],
    hooks: [[0.02, 4.2, 1.6, 1], [0.02, 5.1, 1.6, 1], [0.02, 6.0, 1.6, 1]],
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
