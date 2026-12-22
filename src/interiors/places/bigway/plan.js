import { SLAB } from '../../room.js';

/**
 * Big Way Hot Pot UBC's place in University Village. Its street front is on building 7138, a two-storey strip under 3 m
 * deep wrapped round 7179; the real store is unit #222, upstairs. So the street door opens on a stair in the strip and
 * the store is the floor above, spreading back over 7179's ground-floor shops (landmarks/village.js lends it that space).
 * The frame's origin is the strip's north street corner: s runs south along Allison Road, t in from the street.
 */
export const ID = 7138, HOST = 7179;
export const FRAME = { x: 168.6, z: -638.1, a: 1.0892224, L: 22.45, W: 15.5 };
/** The upper floor over the door level: clear of the 3.6 m shops under it. */
export const UP = 4.2;
/** The store's outline inside 7179, sharing the strip's inner corners, and the wider ring 7179 gives up to it (their outlines overlap a little along the strip). */
export const WING = [[2.1, 2.96], [10.91, 2.66], [10.95, 3.24], [20.52, 3.05], [20.52, 15.5], [2.1, 15.5]];
export const CLAIM = [[1.6, 2.2], [20.75, 2.2], [20.75, 15.7], [1.6, 15.7]];
/** The wing's underside over the door level. */
export const SOFFIT = UP - SLAB;

const c = Math.cos(FRAME.a), n = Math.sin(FRAME.a);
export const toWorld = (ring) => ring.flatMap(([s, t]) => [FRAME.x + c * s - n * t, FRAME.z + n * s + c * t]);

/** The street door's bay, on the front line (buildings/storefronts.js plans the front: its door is the bay nearest the stair). */
export const FRONT = { s: 4.25, w: 7.5, door: 7.25, doorW: 1.5 };
/** Rects in the frame, [s0, s1, t0, t1]. */
export const R = {
  lobby: [0.4, 16.2, 0.4, 2.4],
  stair: [8.7, 15.7, 0.4, 2.4],
  strip: [0.45, 22.0, 0.45, 2.65],
  store: [2.45, 20.18, 2.65, 15.15],
  jungle: [2.45, 13.0, 11.8, 15.15],
  tile: [5.0, 14.6, 4.5, 9.9],
};
/**
 * The self-serve cooler along the south wall: its back at s, blocks of one metre from t0 up. Each block's raked decks,
 * low to high, are [height, middle out from the block's middle, depth]; the lower two hold one ingredient and the upper
 * two another (cooled).
 */
export const COOLER = { s: 20.15, t0: 3.7, blocks: 6, depth: 1.05, rake: 0.3, decks: [[0.62, 0.3, 0.44], [0.9, 0.12, 0.4], [1.24, -0.06, 0.36], [1.56, -0.18, 0.32]] };
/** Which of the ingredients block k holds on deck j. */
export const cooled = (k, j) => (j < 2 ? k + COOLER.blocks : k);
/** The order counter: its customer edge at t, the back counter with the broth pots behind it. */
export const COUNTER = { s0: 13.2, s1: 20.18, t: 10.95, depth: 0.7, h: 1.05, back: 12.95, scale: 18.3, pass: 15.2 };
/** The six broth pots on the back counter. */
export const POTS = Array.from({ length: 6 }, (_, k) => 14.4 + k * 0.92);
export const BOWLS = { s: 19.65, t: 2.95, h: 0.92 };
