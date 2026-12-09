// Each residence unit as pure data at its real size, after UBC Student Housing's floor plans and photos: Totem Park and
// Place Vanier singles, the connected singles (Totem həm’ləsəm’, Orchard Bartlett) with their shared washroom, the
// shared doubles, the studios (Ponderosa, Saltwater, Brock Commons Tallwood) with a kitchenette, bathroom and sleeping
// area, the whole Walter Gage six-bedroom suite (your room off its corridor, the other five shut), a Fairview Crescent
// townhouse's ground floor with your room off it, and a Wesbrook Village one-bedroom of about 55 m².
// Unit-local metres: s across (0 at the left wall, seen from the door), t into it (0 at the door wall), y up from the
// floor. A box is [s, t, y, w, h, d, colour, solid] with its base at y; colour 'wall' takes the unit's paint and null
// draws nothing (a collider only). units.js draws them in the unit's realm.
// `door` is the entrance's centre s and width; `bed` where the player wakes; `locker` where they stand at the
// wardrobe's face; `paint` and `decor` where the paint tin and the decor box stand (their boxes are added below); `lamp` the bedside light; `hooks` the display plaques [s, t, y, facing], facing +1 for a plaque on a
// wall seen looking +s, -1 looking -s, 0 on a wall seen looking +t. tools/unitplan-check.mjs keeps every box inside the
// unit and the door, bed and locker points reachable. A box may carry a ninth entry naming its part ('bed', 'mattress',
// 'desk', 'drawers', 'doors', 'cabinets', ...), which roomlook.js gives detail; colliders and decor rules ignore it. A chair's
// seat is 'seat', its back 'chairback' and its other parts 'chair', which seating.js reads to sit on it.
// The realm draws every plan ROOM_SCALE times its real size, so the rooms read roomy around the player's body: the
// plan's own numbers (and so decor rules, saved decor and the server) stay in real metres.

/** How much bigger than real the realm draws a room, walls, furniture, points and reach alike. */
export const ROOM_SCALE = 1.2;

const C = {
  wall: '#eeebe4', trim: '#d9d4ca', carpet: '#4a5260', carpetGrey: '#6d6e70', maple: '#d8b98c', mapleDark: '#c29d6b', white: '#f4f3ef',
  linen: '#f3f1ec', blanket: '#3d5f9e', throw: '#b6c4c9', pillow: '#c94d5b', steel: '#9aa0a6', black: '#2b2d31', counter: '#d7c9a8',
  glass: '#a9c6d8', frame: '#8a9096', heater: '#e4e2dc', oak: '#b88a5a', sofa: '#59646f', rug: '#c9bfae', door: '#c49a68', lamp: '#f1e6c8',
};

const bedFrame = (s, t, w, d, top) => [
  [s, t, 0, w, 0.32, d, C.maple, true, 'bed'], [s, t, 0.32, w - 0.06, 0.2, d - 0.06, C.linen, false, 'mattress'], [s, t + 0.08, 0.5, w - 0.04, 0.05, d - 0.5, top, false, 'duvet'],
  [s, t - d / 2 + 0.05, 0, w, 0.95, 0.06, C.mapleDark, true, 'headboard'], [s, t - d / 2 + 0.24, 0.52, w * 0.7, 0.14, 0.3, C.white, false, 'pillow'],
  [s - w / 4, t + d / 2 - 0.03, 0, 0.05, 0.7, 0.05, C.maple, false], [s + w / 4, t + d / 2 - 0.03, 0, 0.05, 0.7, 0.05, C.maple, false], [s, t + d / 2 - 0.03, 0.5, w, 0.12, 0.05, C.maple, false],
];
/** A bed across the room, its head against the right wall (+s): centre s, t, length along s, width along t. */
const bedAcross = (s, t, len, w, top) => [
  [s, t, 0, len, 0.32, w, C.maple, true, 'bed'], [s, t, 0.32, len - 0.06, 0.2, w - 0.06, C.linen, false, 'mattress'], [s - 0.25, t, 0.5, len - 0.5, 0.05, w - 0.04, top, false, 'duvet'],
  [s + len / 2 - 0.05, t, 0, 0.06, 0.95, w, C.mapleDark, true, 'headboard'], [s + len / 2 - 0.24, t, 0.52, 0.3, 0.14, w * 0.7, C.white, false, 'pillow'],
  [s - len / 2 + 0.03, t, 0, 0.05, 0.55, w, C.maple, false],
];
/** An office chair: seat, back on the side away from the desk (+1 back towards +s, -1 towards -s), and a pedestal. */
const chair = (s, t, back) => [
  [s, t, 0, 0.5, 0.05, 0.5, C.black, false, 'chair'], [s, t, 0.05, 0.06, 0.38, 0.06, C.black, false, 'chair'], [s, t, 0.43, 0.46, 0.07, 0.46, C.black, false, 'seat'],
  [s + back * 0.22, t, 0.5, 0.05, 0.48, 0.44, C.black, false, 'chairback'],
];
const desk = (s, t, len) => [
  [s, t, 0, 0.6, 0.74, len, C.maple, true, 'desk'], [s, t, 0.74, 0.62, 0.03, len + 0.02, C.mapleDark, false],
  [s, t - len / 2 + 0.25, 0.1, 0.58, 0.6, 0.44, C.mapleDark, false, 'drawers'],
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
  [s, t, 0, 0.5, 0.05, 0.5, C.black, false, 'chair'], [s, t, 0.05, 0.06, 0.38, 0.06, C.black, false, 'chair'], [s, t, 0.43, 0.46, 0.07, 0.46, C.black, false, 'seat'],
  [s, t - 0.22, 0.5, 0.44, 0.48, 0.05, C.black, false, 'chairback'],
];
/** A desk lamp: base at s, t on a desk top. */
const deskLamp = (s, t) => [[s, t, 0.77, 0.12, 0.3, 0.12, C.black, false], [s, t, 1.07, 0.22, 0.14, 0.22, C.lamp, false]];
/** A wardrobe on the door wall, opening into the room: centre s, width along s. */
const wardrobeIn = (s, w, wood, face) => [[s, 0.33, 0, w, 2.05, 0.6, wood, true], [s, 0.64, 0.06, w - 0.06, 1.95, 0.02, face, false, 'doors']];
/** A wardrobe on the right wall, opening towards -s: centre t, depth along t. */
const wardrobeRight = (W, t, d, wood, face) => [[W - 0.3, t, 0, 0.6, 2.05, d, wood, true], [W - 0.61, t, 0.06, 0.02, 1.95, d - 0.06, face, false, 'doors']];
/** The semi-private washroom in the near-left corner (s 0..w, t 0..d), shut, its door on the room side. */
const washroom = (w, d, h, wall, door) => [
  [(w + 0.1) / 2, d + 0.05, 0, w + 0.1, h, 0.1, wall, true], [w + 0.05, d / 2, 0, 0.1, h, d, wall, true],
  [w + 0.11, d / 2 + 0.1, 0, 0.02, 2.05, 0.8, door, false], [w + 0.13, d / 2 + 0.4, 1.0, 0.03, 0.03, 0.12, C.steel, false],
];
/** A heater under a window centred at s on the far wall t = D. */
const heater = (s, D, w) => [[s, D - 0.06, 0.1, w, 0.22, 0.08, C.heater, false, 'heater']];
/** A bike hook on the right wall at t. */
const bikeHook = (W, t) => [[W - 0.04, t, 1.75, 0.06, 0.16, 0.04, C.steel, false], [W - 0.1, t, 1.88, 0.14, 0.04, 0.04, C.steel, false]];

/** A kitchenette run on the left wall: base cabinets, counter, sink, upper cabinets and a fridge, over t0..t1. */
const kitchenette = (t0, t1, top) => [
  [0.31, (t0 + t1) / 2, 0, 0.62, 0.9, t1 - t0, C.white, true, 'cabinets'], [0.31, (t0 + t1) / 2, 0.9, 0.64, 0.04, t1 - t0 + 0.02, top, false],
  [0.2, (t0 + t1) / 2, 1.55, 0.4, 0.7, t1 - t0, C.white, false, 'uppers'], [0.34, (t0 + t1) / 2 + 0.3, 0.94, 0.4, 0.02, 0.5, C.steel, false],
  [0.31, t0 + 0.32, 0, 0.62, 1.8, 0.62, C.steel, true, 'fridge'],
];
/** A partition across the room at t with a doorway centred at s of width w: wall either side, header above, an open door leaf. */
const partition = (W, H, t, s, w, wall, door) => [
  [(s - w / 2) / 2, t, 0, s - w / 2, H, 0.1, wall, true], [(s + w / 2 + W) / 2, t, 0, W - s - w / 2, H, 0.1, wall, true],
  [s, t, 2.1, w, H - 2.1, 0.1, wall, false], [s + w / 2 - 0.03, t + 0.4, 0, 0.04, 2.05, 0.78, door, false],
];
/** A small table with two chairs, centred at s, t. */
const table = (s, t, top) => [
  [s, t, 0, 0.8, 0.74, 0.8, top, true], [s - 0.6, t, 0, 0.42, 0.45, 0.42, C.black, false, 'seat'], [s + 0.6, t, 0, 0.42, 0.45, 0.42, C.black, false, 'seat'],
  [s - 0.8, t, 0.45, 0.04, 0.45, 0.4, C.black, false, 'chairback'], [s + 0.8, t, 0.45, 0.04, 0.45, 0.4, C.black, false, 'chairback'],
];

/** A wardrobe on the left wall, opening towards +s: centre t, depth along t. */
const wardrobeLeft = (t, d, wood, face) => [[0.3, t, 0, 0.6, 2.05, d, wood, true], [0.61, t, 0.06, 0.02, 1.95, d - 0.06, face, false, 'doors']];
/** A kitchenette run on the right wall (s = W), the mirror of kitchenette. */
const kitchenetteRight = (W, t0, t1, top) => [
  [W - 0.31, (t0 + t1) / 2, 0, 0.62, 0.9, t1 - t0, C.white, true, 'cabinets'], [W - 0.31, (t0 + t1) / 2, 0.9, 0.64, 0.04, t1 - t0 + 0.02, top, false],
  [W - 0.2, (t0 + t1) / 2, 1.55, 0.4, 0.7, t1 - t0, C.white, false, 'uppers'], [W - 0.34, (t0 + t1) / 2 + 0.3, 0.94, 0.4, 0.02, 0.5, C.steel, false],
  [W - 0.31, t0 + 0.32, 0, 0.62, 1.8, 0.62, C.steel, true, 'fridge'],
];
/** A window in a side wall at s (0 or W), centred at t, w long. */
const glazingSide = (s, t, w, sill, h) => [
  [s, t, sill, 0.04, h, w, C.glass, false], [s, t, sill - 0.04, 0.2, 0.04, w + 0.12, C.trim, false], [s, t, sill + h, 0.08, 0.06, w + 0.12, C.frame, false],
  [s, t - w / 2, sill, 0.08, h, 0.05, C.frame, false], [s, t + w / 2, sill, 0.08, h, 0.05, C.frame, false],
];
/**
 * An inner wall along s at t, from s0 to s1, with doorways `gaps` ([centre s, width] each): solid either side, a header
 * over each. 'wall' takes the unit's paint.
 */
const wallS = (H, t, s0, s1, gaps = []) => {
  const out = [];
  let a = s0;
  for (const [c, w] of [...gaps].sort((x, y) => x[0] - y[0])) {
    if (c - w / 2 > a) out.push([(a + c - w / 2) / 2, t, 0, c - w / 2 - a, H, 0.1, 'wall', true]);
    out.push([c, t, 2.1, w, H - 2.1, 0.1, 'wall', false]);
    a = c + w / 2;
  }
  if (s1 > a) out.push([(a + s1) / 2, t, 0, s1 - a, H, 0.1, 'wall', true]);
  return out;
};
/** An inner wall along t at s, from t0 to t1, with doorways `gaps` ([centre t, width] each). */
const wallT = (H, s, t0, t1, gaps = []) => wallS(H, 0, t0, t1, gaps).map(([c, , y, w, h, , col, solid]) => [s, c, y, 0.1, h, w, col, solid]);
/** A shut door leaf in a wall along t at s, centred at t (a closed bedroom off a corridor), on the side `side` (+1 towards +s). */
const shutT = (s, t, w, side) => [[s + side * 0.06, t, 0, 0.03, 2.05, w - 0.04, C.door, false], [s + side * 0.08, t + w / 2 - 0.12, 1.0, 0.04, 0.03, 0.12, C.steel, false]];
/** A shut door leaf in a wall along s at t, centred at s, on the side `side` (+1 towards +t). */
const shutS = (s, t, w, side) => [[s, t + side * 0.06, 0, w - 0.04, 2.05, 0.03, C.door, false], [s + w / 2 - 0.12, t + side * 0.08, 1.0, 0.12, 0.03, 0.04, C.steel, false]];
/** A door leaf standing open against the wall, hinged at (s, t) and lying along +s or -s (`dir`) or along t (`along`). */
const openLeaf = (s, t, w, dir, along = false) => [along ? [s, t + dir * w / 2, 0, 0.04, 2.05, w - 0.04, C.door, false] : [s + dir * w / 2, t, 0, w - 0.04, 2.05, 0.04, C.door, false]];
/** A collider with no mesh: a stair's solid volume behind its drawn steps. */
const solid = (s, t, y, w, h, d) => [[s, t, y, w, h, d, null, true]];
/** A stair along t rising away from the door: `n` treads from t0, at s, w wide; drawn only, the block behind is solid(). */
const stair = (s, t0, w, n, rise, run) => Array.from({ length: n }, (_, i) => [s, t0 + run * (i + 0.5), 0, w, rise * (i + 1), run, i % 2 ? C.oak : C.mapleDark, false]);
/** A bathroom's fittings in its own walls (s0..s1, t0..t1): a shower in the (s0, t0) corner, a toilet on the s0 wall, a vanity and mirror on the t1 wall. */
const bath = (s0, s1, t0, t1, flip = false) => {
  const sx = (v) => (flip ? s0 + s1 - v : v), f = flip ? -1 : 1;
  return [
    [sx(s0 + 0.45), t0 + 0.45, 0, 0.9, 0.06, 0.9, C.white, false], [sx(s0 + 0.9), t0 + 0.45, 0, 0.02, 2.0, 0.9, C.glass, false], [sx(s0 + 0.08), t0 + 0.45, 1.9, 0.06, 0.06, 0.2, C.steel, false],
    [sx(s0 + 0.32), t0 + 1.3, 0, 0.6, 0.42, 0.4, C.white, true], [sx(s0 + 0.08), t0 + 1.3, 0.42, 0.16, 0.38, 0.42, C.white, false],
    [sx(s1 - 0.45), t1 - 0.25, 0, 0.6, 0.85, 0.45, C.white, true], [sx(s1 - 0.45), t1 - 0.32, 0.86, 0.4, 0.03, 0.3, C.steel, false], [sx(s1 - 0.45), t1 - 0.03, 1.1, 0.5, 0.7, 0.02, C.glass, false],
    [sx(s0 + 0.03), t0 + 1.3, 1.1, 0.02 * f, 0.02, 0.3, C.steel, false],
  ];
};
/** A sofa facing +t (its back on the near side): centre s, t, length along s. */
const sofa = (s, t, len) => [
  [s, t, 0, len, 0.45, 0.9, C.sofa, true, 'sofa'], [s, t - 0.35, 0.45, len, 0.4, 0.2, C.sofa, false, 'cushion'],
  [s - len / 2 + 0.09, t, 0.45, 0.18, 0.2, 0.9, C.sofa, false, 'cushion'], [s + len / 2 - 0.09, t, 0.45, 0.18, 0.2, 0.9, C.sofa, false, 'cushion'],
];
/** A sofa against the right wall, facing -s: centre t, length along t. */
const sofaRight = (W, t, len) => [
  [W - 0.47, t, 0, 0.9, 0.45, len, C.sofa, true, 'sofa'], [W - 0.12, t, 0.45, 0.2, 0.4, len, C.sofa, false, 'cushion'],
  [W - 0.47, t - len / 2 + 0.09, 0.45, 0.9, 0.2, 0.18, C.sofa, false, 'cushion'], [W - 0.47, t + len / 2 - 0.09, 0.45, 0.9, 0.2, 0.18, C.sofa, false, 'cushion'],
];
/** A low coffee table and a rug under it. */
const lounge = (s, t, w, d) => [[s, t, 0, w, 0.4, d, C.oak, true], [s, t, 0, w + 1.0, 0.01, d + 1.2, C.rug, false]];
/** A television on a stand against the left wall at t. */
const tv = (t) => [[0.25, t, 0, 0.45, 0.5, 1.4, C.oak, true], [0.08, t, 0.62, 0.05, 0.68, 1.15, C.black, false]];

const V = { floor: '#8a7b66', wall: '#ece5d6', oak: '#9c7148', face: '#87603b' };
const O = { floor: '#b59a78', birch: '#e0c9a6', face: '#cdb48c', door: '#d8c7a8' };

export const UNIT_PLANS = {
  totem: {
    size: [3.1, 4.4, 2.6], floor: C.carpet, wall: C.wall, door: [0.6, 0.9],
    boxes: [
      ...wardrobeRight(3.1, 0.8, 1.0, C.maple, C.mapleDark),
      ...bedFrame(0.55, 3.3, 1.0, 2.05, C.blanket), [0.55, 2.0, 0, 0.6, 0.55, 0.45, C.mapleDark, false],
      ...glazing(1.55, 4.38, 1.3, 0.85, 1.4), ...heater(1.55, 4.4, 1.2),
      ...desk(2.79, 2.9, 1.2), [2.98, 2.9, 0.77, 0.24, 0.85, 1.2, C.maple, false], [2.92, 2.9, 1.2, 0.34, 0.03, 1.16, C.mapleDark, false],
      ...deskLamp(2.6, 2.45), ...chair(2.3, 3.0, -1),
      [1.6, 2.6, 0, 1.0, 0.01, 1.5, '#b33f40', false],
    ],
    bed: [0.55, 3.2], locker: [2.1, 0.8], paint: [2.9, 1.95], decor: [2.9, 3.8], lamp: [2.6, 2.45, 1.15],
    hooks: [[0.02, 1.1, 1.55, 1], [0.02, 1.8, 1.55, 1]],
  },
  hemlesem: {
    size: [3.2, 6.0, 2.6], floor: C.carpet, wall: C.wall, door: [2.5, 0.85],
    boxes: [
      ...wallS(2.6, 2.05, 0, 1.85), ...wallT(2.6, 1.8, 0, 2.0, [[1.15, 0.8]]), ...openLeaf(1.8, 0.75, 0.8, -1), ...shutT(0, 1.0, 0.8, 1),
      ...bath(0, 1.75, 0, 2.0),
      ...wardrobeRight(3.2, 2.5, 0.9, C.maple, C.mapleDark),
      ...bedFrame(0.52, 4.0, 1.0, 2.0, C.blanket),
      ...desk(2.89, 4.6, 1.2), ...chair(2.4, 4.7, -1), ...deskLamp(2.75, 4.15),
      [2.98, 4.6, 1.2, 0.24, 0.03, 1.1, C.mapleDark, false],
      ...glazing(1.6, 5.98, 1.6, 0.8, 1.5), ...heater(1.6, 6.0, 1.4),
      ...bikeHook(3.2, 1.3),
      [1.6, 3.9, 0, 0.8, 0.01, 1.3, '#b33f40', false],
    ],
    bed: [0.52, 3.9], locker: [2.2, 2.5], paint: [3, 3.65], decor: [3, 5.55], lamp: [2.75, 4.15, 1.15],
    hooks: [[0.02, 3.6, 1.6, 1], [0.02, 4.5, 1.6, 1]],
  },
  vanier: {
    size: [3.0, 4.2, 2.5], floor: V.floor, wall: V.wall, door: [2.4, 0.85],
    boxes: [
      ...wardrobeLeft(0.9, 1.0, V.oak, V.face),
      ...bedFrame(0.52, 3.15, 1.0, 2.0, '#7a2e35'),
      ...glazing(1.5, 4.18, 1.2, 0.9, 1.2), ...heater(1.5, 4.2, 1.1),
      ...desk(2.69, 3.1, 1.2), ...chair(2.2, 3.2, -1), ...deskLamp(2.6, 2.7),
      [2.98, 3.1, 1.45, 0.02, 0.6, 0.9, '#b98a55', false],
      [1.5, 2.3, 0, 0.9, 0.01, 1.2, '#4f6b52', false],
    ],
    bed: [0.52, 3.0], locker: [1.0, 0.9], paint: [2.8, 1.7], decor: [2.55, 4], lamp: [2.6, 2.7, 1.15],
    hooks: [[0.02, 1.85, 1.6, 1], [2.98, 1.6, 1.6, -1]],
  },
  vaniershared: {
    size: [4.2, 5.0, 2.5], floor: V.floor, wall: V.wall, door: [2.1, 0.9],
    boxes: [
      ...wardrobeIn(0.5, 0.9, V.oak, V.face), ...wardrobeIn(3.7, 0.9, V.oak, V.face),
      ...bedFrame(0.52, 2.95, 1.0, 2.0, '#7a2e35'), ...bedFrame(3.68, 2.95, 1.0, 2.0, '#2e5a7a'),
      ...deskFar(1.45, 4.68, 1.0), ...chairFar(1.45, 4.1), ...deskLamp(1.15, 4.75),
      ...deskFar(2.75, 4.68, 1.0), ...chairFar(2.75, 4.1), ...deskLamp(3.05, 4.75),
      ...glazing(2.1, 4.98, 2.2, 0.95, 1.2), ...heater(2.1, 5.0, 1.8),
      [2.1, 2.6, 0, 1.4, 0.01, 1.6, '#6b5b4b', false],
    ],
    bed: [3.68, 2.6], locker: [3.7, 1.05], paint: [0.2, 0.85], decor: [0.2, 4.2], lamp: [3.05, 4.75, 1.15],
    hooks: [[4.18, 1.4, 1.6, -1]],
  },
  orchard: {
    size: [3.2, 6.4, 2.6], floor: O.floor, wall: C.white, door: [2.5, 0.9],
    boxes: [
      ...wallS(2.6, 2.05, 0, 1.85), ...wallT(2.6, 1.8, 0, 2.0, [[1.15, 0.8]]), ...openLeaf(1.8, 0.75, 0.8, -1), ...shutT(0, 1.0, 0.8, 1),
      ...bath(0, 1.75, 0, 2.0),
      ...wardrobeRight(3.2, 2.55, 0.8, O.birch, O.face),
      ...bedFrame(0.52, 4.2, 1.0, 2.0, '#2f6e6a'),
      ...desk(2.89, 4.85, 1.3), ...chair(2.4, 4.95, -1), ...deskLamp(2.7, 4.35),
      [2.98, 4.85, 1.2, 0.24, 0.03, 1.2, C.mapleDark, false],
      ...glazing(1.6, 6.38, 2.5, 0.45, 1.95), ...heater(1.6, 6.4, 1.2),
      ...bikeHook(3.2, 1.4),
    ],
    bed: [0.52, 4.1], locker: [2.2, 2.55], paint: [0.75, 2.3], decor: [3, 3.75], lamp: [2.7, 4.35, 1.15],
    hooks: [[0.02, 3.1, 1.6, 1], [0.02, 3.9, 1.6, 1], [0.02, 4.7, 1.6, 1]],
  },
  orchardshared: {
    size: [4.2, 6.6, 2.6], floor: O.floor, wall: C.white, door: [2.7, 0.9],
    boxes: [
      ...wallS(2.6, 2.05, 0, 1.85), ...wallT(2.6, 1.8, 0, 2.0, [[1.15, 0.8]]), ...openLeaf(1.8, 0.75, 0.8, -1), ...shutT(0, 1.0, 0.8, 1),
      ...bath(0, 1.75, 0, 2.0),
      ...wardrobeIn(3.68, 0.95, O.birch, O.face),
      ...bedFrame(0.52, 3.35, 1.0, 2.0, '#2f6e6a'), ...bedFrame(3.68, 3.15, 1.0, 2.0, '#8a4f7d'),
      ...deskFar(1.55, 6.28, 1.0), ...chairFar(1.55, 5.7), ...deskLamp(1.25, 6.35),
      ...deskFar(2.75, 6.28, 1.0), ...chairFar(2.75, 5.7), ...deskLamp(3.05, 6.35),
      ...glazing(2.1, 6.58, 3.0, 0.45, 1.95), ...heater(2.1, 6.6, 1.0),
      ...bikeHook(4.2, 5.2),
    ],
    bed: [3.68, 2.85], locker: [3.68, 1.05], paint: [2.05, 1.7], decor: [0.2, 4.7], lamp: [3.05, 6.35, 1.15],
    hooks: [[4.18, 4.5, 1.6, -1], [0.02, 4.9, 1.6, 1]],
  },
  gage: {
    size: [8.4, 12.0, 2.5], floor: '#9b8a70', wall: C.wall, door: [1.2, 0.9],
    boxes: [
      ...kitchenette(1.5, 4.3, C.counter), ...table(2.7, 3.0, C.maple),
      ...sofaRight(8.4, 2.4, 2.4), ...lounge(6.6, 2.4, 0.6, 1.2), ...glazingSide(8.38, 2.4, 2.0, 0.9, 1.3),
      ...glazing(5.0, 0.02, 1.6, 0.9, 1.3),
      ...wallS(2.5, 4.6, 0, 8.4, [[4.2, 1.2]]),
      ...wallT(2.5, 3.6, 4.6, 12.0, [[5.85, 0.85]]), ...wallT(2.5, 4.8, 4.6, 12.0), ...wallS(2.5, 7.1, 0, 3.6),
      ...openLeaf(3.6, 6.275, 0.85, -1),
      ...shutT(3.6, 8.35, 0.85, 1), ...shutT(3.6, 10.8, 0.85, 1),
      ...shutT(4.8, 5.85, 0.85, -1), ...shutT(4.8, 8.35, 0.85, -1), ...shutT(4.8, 10.8, 0.85, -1),
      ...glazing(4.2, 11.98, 0.9, 0.9, 1.3),
      ...bedFrame(0.52, 5.67, 1.0, 2.0, '#5b4a7a'),
      [2.1, 4.95, 0, 1.0, 2.05, 0.6, C.maple, true], [2.1, 5.26, 0.06, 0.94, 1.95, 0.02, C.mapleDark, false, 'doors'],
      ...deskFar(1.9, 6.78, 1.1), ...chairFar(1.9, 6.2), ...deskLamp(2.2, 6.85),
      ...glazingSide(0.02, 5.85, 1.2, 0.9, 1.2),
    ],
    bed: [0.52, 5.8], locker: [2.1, 5.65], paint: [3.25, 4.85], decor: [3.35, 6.52], lamp: [2.2, 6.85, 1.15],
    hooks: [[0.02, 6.85, 1.6, 1], [0.8, 7.03, 1.6, 0], [3.1, 7.03, 1.6, 0]],
  },
  fairview: {
    size: [5.6, 9.0, 2.5], floor: C.oak, wall: C.wall, door: [1.0, 0.9],
    boxes: [
      ...stair(5.1, 0.3, 1.0, 12, 0.2, 0.27), ...solid(5.1, 1.92, 0, 1.0, 2.5, 3.24), [4.58, 1.92, 0.9, 0.04, 0.04, 3.24, C.mapleDark, false],
      ...kitchenette(1.4, 4.2, C.counter), ...table(2.6, 2.5, C.oak),
      ...sofaRight(5.6, 5.2, 2.2), ...lounge(4.0, 5.2, 0.6, 1.1), ...tv(5.2), ...glazingSide(5.58, 5.2, 1.6, 0.9, 1.3),
      ...wallS(2.5, 6.6, 0, 5.6, [[1.6, 0.85]]), ...wallT(2.5, 3.4, 6.6, 9.0), ...openLeaf(2.025, 6.6, 0.85, 1, true), ...shutS(4.5, 6.6, 0.85, -1),
      ...bedFrame(0.52, 7.72, 1.0, 2.0, '#6e5a3c'),
      [2.7, 6.95, 0, 1.0, 2.05, 0.6, C.oak, true], [2.7, 7.26, 0.06, 0.94, 1.95, 0.02, '#a57b4f', false, 'doors'],
      ...desk(3.04, 8.45, 0.9), ...chair(2.55, 8.5, -1), ...deskLamp(2.95, 8.15),
      ...glazing(1.7, 8.98, 1.4, 0.85, 1.3),
    ],
    bed: [0.52, 7.9], locker: [2.7, 7.64], paint: [0.2, 6.15], decor: [2.17, 6.35], lamp: [2.95, 8.15, 1.15],
    hooks: [[0.02, 7.3, 1.6, 1], [0.02, 8.2, 1.6, 1], [2.9, 8.98, 1.6, 0]],
  },
  ponderosa: {
    size: [4.6, 7.8, 2.6], floor: C.carpetGrey, wall: C.white, door: [3.6, 0.9],
    boxes: [
      ...wallS(2.6, 2.35, 0, 1.85), ...wallT(2.6, 1.8, 0, 2.3, [[1.45, 0.8]]), ...openLeaf(1.8, 1.05, 0.8, -1),
      ...bath(0, 1.75, 0, 2.3),
      ...kitchenetteRight(4.6, 1.3, 3.7, C.counter),
      [0.9, 2.71, 0, 1.4, 2.3, 0.62, C.white, true], [0.9, 3.03, 0.06, 1.34, 2.2, 0.02, C.trim, false, 'doors'],
      ...bedFrame(0.75, 6.75, 1.4, 2.05, '#2f4f6e'), [1.75, 7.5, 0, 0.42, 0.55, 0.45, C.maple, false],
      ...desk(4.29, 5.6, 1.4), ...chair(3.8, 5.7, -1), ...deskLamp(4.15, 5.1),
      ...table(2.5, 4.2, C.maple),
      ...glazing(2.6, 7.78, 2.6, 0.5, 1.9), ...heater(2.6, 7.8, 1.4),
      [2.0, 5.6, 0, 1.4, 0.01, 1.8, '#c9bfae', false],
    ],
    bed: [0.75, 6.6], locker: [0.9, 3.42], paint: [2.05, 0.9], decor: [2.05, 2.3], lamp: [4.15, 5.1, 1.15],
    hooks: [[0.02, 4.0, 1.6, 1], [0.02, 4.8, 1.6, 1], [4.58, 4.6, 1.6, -1], [4.58, 6.7, 1.6, -1]],
  },
  saltwater: {
    size: [4.8, 8.0, 2.7], floor: '#a88f6c', wall: C.white, door: [3.9, 0.95],
    boxes: [
      ...wallS(2.7, 2.45, 0, 1.95), ...wallT(2.7, 1.9, 0, 2.4, [[1.5, 0.8]]), ...openLeaf(1.9, 1.1, 0.8, -1),
      ...bath(0, 1.85, 0, 2.4),
      ...kitchenetteRight(4.8, 1.4, 3.9, '#3b3f44'),
      [0.95, 2.81, 0, 1.4, 2.3, 0.62, '#d6c3a2', true], [0.95, 3.13, 0.06, 1.34, 2.2, 0.02, '#c4ad86', false, 'doors'],
      ...bedAcross(3.7, 7.0, 2.05, 1.4, C.linen), [3.4, 7.0, 0.56, 0.4, 0.04, 1.36, '#3f6f8f', false],
      ...desk(0.31, 5.4, 1.6), ...chair(0.85, 5.5, 1), ...deskLamp(0.3, 4.8),
      ...glazing(2.4, 7.98, 2.8, 0.35, 2.1),
      [2.6, 5.0, 0, 1.6, 0.01, 1.4, '#7d8c84', false],
    ],
    bed: [3.8, 7.0], locker: [0.95, 3.52], paint: [2.15, 0.4], decor: [2.15, 1.9], lamp: [0.3, 4.8, 1.15],
    hooks: [[4.78, 4.6, 1.6, -1], [4.78, 5.4, 1.6, -1], [0.02, 6.6, 1.6, 1], [0.02, 7.4, 1.6, 1]],
  },
  brock: {
    size: [4.6, 7.6, 2.7], floor: C.carpetGrey, wall: C.white, door: [0.9, 0.95],
    boxes: [
      ...wallS(2.7, 2.35, 2.75, 4.6), ...wallT(2.7, 2.8, 0, 2.3, [[1.45, 0.8]]), ...openLeaf(2.8, 1.05, 0.8, 1),
      ...bath(2.85, 4.6, 0, 2.3, true),
      ...kitchenette(1.2, 3.6, C.counter), [0.06, 2.4, 0.94, 0.06, 0.6, 2.4, '#e7d2a8', false],
      [3.75, 2.71, 0, 1.4, 2.3, 0.62, C.white, true], [3.75, 3.03, 0.06, 1.34, 2.2, 0.02, C.trim, false, 'doors'],
      ...table(2.2, 4.3, C.maple),
      ...bedAcross(3.55, 6.5, 2.05, 1.4, C.linen), [3.25, 6.5, 0.56, 0.4, 0.04, 1.36, C.throw, false],
      [4.35, 5.5, 0, 0.42, 0.55, 0.45, C.maple, false], [4.35, 5.5, 0.55, 0.12, 0.38, 0.12, C.black, false], [4.35, 5.5, 0.93, 0.3, 0.26, 0.3, C.lamp, false],
      ...desk(0.31, 5.6, 1.6), ...chair(0.85, 5.7, 1), ...deskLamp(0.3, 5.0),
      ...glazing(2.3, 7.58, 2.4, 0.35, 2.05),
    ],
    bed: [3.6, 6.5], locker: [3.75, 3.42], paint: [2.55, 0.7], decor: [2.55, 2.1], lamp: [4.35, 5.5, 1.0],
    hooks: [[4.58, 4.1, 1.55, -1], [4.58, 4.9, 1.55, -1], [0.02, 4.1, 1.55, 1], [0.02, 6.9, 1.55, 1]],
  },
  wesbrook: {
    size: [6.6, 8.4, 2.9], floor: C.oak, wall: C.wall, door: [5.6, 1.0],
    boxes: [
      ...wallS(2.9, 2.45, 0, 2.25), ...wallT(2.9, 2.2, 0, 2.4, [[1.55, 0.85]]), ...openLeaf(2.2, 1.125, 0.85, -1),
      ...bath(0, 2.15, 0, 2.4),
      ...kitchenetteRight(6.6, 1.6, 4.4, C.counter),
      [4.3, 3.0, 0, 0.9, 0.92, 1.8, C.black, true], [4.3, 3.0, 0.92, 1.0, 0.05, 2.0, C.counter, false],
      [3.6, 2.6, 0, 0.4, 0.75, 0.4, C.black, false, 'seat'], [3.6, 3.4, 0, 0.4, 0.75, 0.4, C.black, false, 'seat'],
      [1.1, 2.81, 0, 1.8, 2.3, 0.62, C.white, true], [1.1, 3.13, 0.06, 1.74, 2.2, 0.02, C.trim, false, 'doors'],
      ...sofa(1.9, 5.6, 2.4), ...lounge(1.9, 6.8, 1.2, 0.6),
      [0.4, 7.9, 0, 0.3, 1.8, 0.3, '#3d4a52', false],
      ...glazing(1.9, 8.38, 3.2, 0.1, 2.5),
      ...wallS(2.9, 5.2, 3.8, 6.6, [[4.5, 0.9]]), ...wallT(2.9, 3.8, 5.2, 8.4), ...openLeaf(4.95, 5.2, 0.9, 1, true),
      ...bedFrame(4.95, 7.3, 1.6, 2.05, C.throw), [6.25, 6.6, 0, 0.45, 0.55, 0.42, C.oak, false],
      ...glazing(5.2, 8.38, 2.0, 0.6, 1.8),
    ],
    bed: [4.95, 7.2], locker: [1.1, 3.52], paint: [3.8, 0.2], decor: [2.45, 0.6], lamp: [0.4, 7.9, 1.9],
    hooks: [[0.02, 3.8, 1.6, 1], [0.02, 4.6, 1.6, 1], [0.02, 5.4, 1.6, 1], [0.02, 6.2, 1.6, 1], [0.02, 7.0, 1.6, 1], [3.73, 6.0, 1.6, -1], [3.73, 6.8, 1.6, -1], [3.73, 7.6, 1.6, -1]],
  },
};

/** The paint tin (its lid in the wall's paint) and the decor box the plans' `paint` and `decor` points stand for. */
const paintTin = ([s, t]) => [[s, t, 0, 0.3, 0.32, 0.3, '#8d949b', true, 'tin'], [s, t, 0.32, 0.31, 0.03, 0.31, 'wall', false, 'lid']];
const decorBox = ([s, t]) => [[s, t, 0, 0.4, 0.38, 0.4, '#b58a5a', true, 'carton'], [s, t, 0.38, 0.4, 0.006, 0.07, '#d9cfb4', false, 'carton']];
for (const P of Object.values(UNIT_PLANS)) P.boxes.push(...paintTin(P.paint), ...decorBox(P.decor));
