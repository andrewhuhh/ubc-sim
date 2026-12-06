// Rose Garden Parkade (UBC building 528, 6278 NW Marine Drive; Aitken Wreglesworth Associates, 1994): plan data for the
// underground interior (places/rosegarden.js) and its surface pieces (landmarks/rosegarden.js). Pure data and geometry
// helpers, no game imports. Sources and confidence: the dossier in the Mapper drive, handoffs/UBCS-317/.
// - Footprint: OSM way 99575357 (UBC Plant Ops 2011). The frame below follows its long walls (bearing 61.6 degrees), +s
//   runs from NW Marine Drive (north) to the Flagpole Plaza (south), +t from the Chan Centre side (east) to the west.
// - Levels: five, named Level 1 to Level 5 (UBC GIS MAX_FLOORS 5; Chan Centre directions). Level 3 is the Marine Drive
//   portal level (the elevator's starred 3 reads "MOA"), Level 5 the top, with the Chan Centre lobby, the accessible
//   stalls and the EV chargers. The Rose Garden sits on the roof of the north part and Flagpole Plaza on the south part
//   (UBC Archives), so Levels 4 and 5 stand only under the plaza: the area sum fits UBC's 23,185 m2 GBA. Floor to floor
//   2.75 m under a posted 2.03 m (6'8") clearance; heights are fitted to the game's terrain (inferred).
// - Stall grid, aisles and ramps: no plan is published; double-loaded rows on 2.6 m bays along the long axis (inferred).

import { joinRings } from '../../clip.js';

export const NAME = 'Rose Garden Parkade';
export const ID = 99575357;

/** OSM way 99575357 in world metres (x east, z south). */
export const RING = [
  -887.6, -998.8, -884.0, -1001.5, -879.9, -1003.6, -875.6, -1005.2, -871.2, -1006.2, -870.5, -1004.9, -861.5, -1009.7, -857.5, -1002.2,
  -855.3, -1003.3, -836.0, -967.6, -832.7, -961.5, -830.5, -962.7, -829.0, -959.8, -827.3, -960.8, -826.8, -960.0, -825.0, -956.6,
  -828.9, -954.5, -826.9, -950.7, -831.4, -948.3, -814.8, -917.5, -826.1, -911.5, -824.3, -908.1, -837.1, -901.3, -838.9, -904.6,
  -858.4, -894.1, -865.4, -907.1, -868.9, -905.2, -875.8, -917.9, -872.2, -919.8, -881.0, -936.0, -880.7, -936.1, -883.1, -940.5,
  -877.2, -943.6, -897.3, -980.8, -895.1, -982.0, -899.2, -989.5, -890.2, -994.3, -891.0, -995.6,
];

export const FRAME = { x: -858.575, z: -952.408, a: 1.07526, L: 110.55, W: 63.12 };

/** World height of the Level 3 floor (the Marine Drive portal, the interior's door level); heights below are relative to it. */
export const Y0 = 77.25;
export const F2F = 2.75;
export const LEVELS = [-5.5, -2.75, 0, 2.75, 5.5, 8.5];
export const NAMES = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Flagpole Plaza'];
export const L = { L1: 0, L2: 1, L3: 2, L4: 3, L5: 4, PLAZA: 5 };

/** The Rose Garden's south edge (s): the garden part (Levels 1-3, roof under the garden) north of it, the plaza part (Levels 1-5) south. */
export const SPLIT = -2.8;
/** Top of the slab over Level 3 under the garden, and of the roof over Level 5 under the plaza. */
export const LID = 2.75, ROOF = 8.25;
export const SLAB = 0.3;

/** NE core (UBC GIS MainAccessible entrance and OSM elevator 14317033091, by the Chan Centre doors): the lobby on every level, the lift and the stair. */
export const LOBBY = [4.32, 14.2, -31.5, -21.4];
/** The lift shaft (Dover hydraulic, stops 1 to 6), its doors on the shaft's -s face, and where a rider stands to call it. */
export const LIFT = [10.0, 11.84, -31.115, -29.02];
export const LIFT_AT = [9.2, -30.1];
/** The NE stair: a switchback between every level, its flights along s (inferred; only its position is sourced). */
export const NE_STAIR = [8.8, 14.05, -26.6, -21.55];
/** The Level 5 lobby's glazed doors to the Chan Centre forecourt ("Welcome to Chan Centre", photo 07; position inferred). */
export const L5_DOOR = { s: 5.95, t: -29.55, w: 1.8, h: 2.3 };
/** The glass lift kiosk on Flagpole Plaza (elevator stop 6), its floor 0.15 m over the plaza. */
export const KIOSK = [7.6, 12.2, -31.4, -27.9];
export const KIOSK_TOP = 11.2;
/** The exit stair at the Rose Garden's west side (UBC GIS "Exit" at the foot of the 27-step stair), its head house on the garden. */
export const W_CORE = [-23.2, -17.3, 17.3, 20.57];
export const W_FLOOR = 4.85, W_TOP = 8.2;
/** The head house's door, on its +s face, onto the foot of the 27-step stair. */
export const W_DOOR = { t: 18.8, w: 1.0 };

/** Marine Drive portal lanes along t (viewer's left to right from the street: 3 exit lanes, the old cashier booth, 2 entry lanes, the pedestrian walk). */
export const PORTAL = { exit: [-14.4, -5.7], booth: [-5.7, -1.5], entry: [-1.5, 4.4], walk: [4.4, 7.9], h: 2.2 };
/** Pedestrian doors (UBC GIS secondary entrances) at both ends of the Marine Drive face, on Level 3. */
export const PED = [{ s: -51.8, t: -19.2, w: 1.8 }, { s: -51.9, t: 11.7, w: 1.8 }];

/** Surface decks over the slabs where the game's terrain dips under them: the Marine Drive lookout (north) and the plaza step. */
export const DECKS = [
  { name: 'lookout', rect: [-60, -39, -40, 40], y: 3.95 },
  { name: 'plaza', rect: [SPLIT, 6, -40, 40], y: 8.35 },
  { name: 'plaza', rect: [6, 16.5, -40, -15], y: 8.35 },
];
/** The forecourt along the Marine Drive face at Level 3, dug into the bank the terrain smooths over it. */
export const APRON = [-57.6, -51.5, -24.7, 16.9];

const C = Math.cos(FRAME.a), N = Math.sin(FRAME.a);
export const toWorld = (s, t) => [FRAME.x + C * s - N * t, FRAME.z + N * s + C * t];
export const toLocal = (x, z) => {
  const dx = x - FRAME.x, dz = z - FRAME.z;
  return [dx * C + dz * N, -dx * N + dz * C];
};

/** OSM's ring in the frame. */
function osmRing() {
  const out = [];
  for (let i = 0; i < RING.length; i += 2) out.push(...toLocal(RING[i], RING[i + 1]));
  return out;
}

/** The footprint in the frame (OSM's less the NOTCHES), counter-clockwise. */
export function localRing() {
  const p = parts();
  return joinRings(...p.lid, ...p.south);
}

function clipHalf(r, keep, cut) {
  const out = [], n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const a = [r[i * 2], r[i * 2 + 1]], b = [r[((i + 1) % n) * 2], r[((i + 1) % n) * 2 + 1]], ia = keep(a), ib = keep(b);
    if (ia) out.push(...a);
    if (ia !== ib) out.push(...cut(a, b));
  }
  return out;
}

/** A local ring clipped to the rect [s0, s1, t0, t1]. */
export function clipRect(r, [s0, s1, t0, t1]) {
  const at = (k, v) => (a, b) => { const f = (v - a[k]) / (b[k] - a[k]); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  r = clipHalf(r, (p) => p[0] >= s0, at(0, s0));
  r = clipHalf(r, (p) => p[0] <= s1, at(0, s1));
  r = clipHalf(r, (p) => p[1] >= t0, at(1, t0));
  return clipHalf(r, (p) => p[1] <= t1, at(1, t1));
}

const rectRing = ([s0, s1, t0, t1]) => [s0, t0, s1, t0, s1, t1, s0, t1];
const world = (r) => {
  const out = [];
  for (let i = 0; i < r.length; i += 2) out.push(...toWorld(r[i], r[i + 1]).map((v) => Math.round(v * 1000) / 1000));
  return out;
};

/**
 * Where OSM's steps cross the footprint (the game draws them on its terrain): the 27-step stair from the garden to the
 * plaza along the west side and the stair down the garden's east side reach over the plaza part's corners, and the steps
 * from Marine Drive up to the garden's west end run along the footprint's west edge by the forecourt. The parkade stands
 * under the first two only to the garden's lid, and leaves the third out (OSM's footprint overlaps those steps by a
 * metre).
 */
export const NOTCHES = { west: [SPLIT, 0, 16.9, 99], east: [SPLIT, -0.2, -99, -25], forecourt: [-99, -43.4, 16.9, 99] };

/**
 * The parts in local metres, as rects of OSM's ring that tile it: the garden part under the lid (with the two notches
 * over the plaza part's corners), the plaza part, and the two shafts that rise through the roof.
 */
export function parts() {
  const r = osmRing(), { west, east, forecourt } = NOTCHES, ok = (q) => q.length >= 6;
  return {
    lid: [
      clipRect(r, [-99, SPLIT, -99, forecourt[2]]), clipRect(r, [forecourt[1], SPLIT, forecourt[2], 99]),
      clipRect(r, west), clipRect(r, east),
    ].filter(ok),
    south: [
      clipRect(r, [SPLIT, east[1], east[3], west[2]]), clipRect(r, [east[1], west[1], -99, west[2]]), clipRect(r, [west[1], 99, -99, 99]),
    ].filter(ok),
    kiosk: rectRing(KIOSK),
    head: rectRing(W_CORE),
  };
}

/** The garden part's or the plaza part's ring (joined), in local metres. */
export const partRing = (name) => joinRings(...parts()[name]);

/**
 * The underground record (data.under) the interior opens from: the footprint, its frame and door level, and its parts
 * (Room.blocks), each standing from lo to hi above the door level; a shaft only from its parent's roof up.
 */
export function record() {
  const p = parts(), base = Y0 + LEVELS[0] - SLAB;
  return {
    id: ID, n: NAME, k: 'parking', p: world(localRing()), y: base, H: Y0 + KIOSK_TOP - base, door: Y0, under: true, frame: { ...FRAME }, levels: LEVELS.slice(),
    blocks: [
      ...p.lid.map((q) => ({ p: world(q), lo: -Infinity, hi: LID })),
      ...p.south.map((q) => ({ p: world(q), lo: -Infinity, hi: ROOF })),
      { p: world(p.kiosk), lo: ROOF, hi: KIOSK_TOP, shaft: true },
      // Its top a little under the head house's roof (landmarks/rosegarden.js), which then stays outside it.
      { p: world(p.head), lo: LID, hi: W_TOP - 0.1, shaft: true },
    ],
    aprons: [{ p: world(rectRing(APRON)), lo: -0.05, hi: 20 }],
  };
}

/** The surface deck's top (world) at (x, z), or -Infinity off the decks. */
export function deckAt(x, z) {
  const [s, t] = toLocal(x, z);
  let y = -Infinity;
  for (const d of DECKS) if (s >= d.rect[0] && s <= d.rect[1] && t >= d.rect[2] && t <= d.rect[3] && inLocal(s, t)) y = Math.max(y, Y0 + d.y);
  return y;
}

let LR = null;
function inLocal(s, t) {
  LR ||= localRing();
  let c = false;
  for (let i = 0, j = LR.length - 2; i < LR.length; j = i, i += 2) {
    if ((LR[i + 1] > t) !== (LR[j + 1] > t) && s < ((LR[j] - LR[i]) * (t - LR[i + 1])) / (LR[j + 1] - LR[i + 1]) + LR[i]) c = !c;
  }
  return c;
}
