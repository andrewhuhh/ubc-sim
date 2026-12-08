import { registerProps } from '../../interior-props.js';
import { BOOKSTORE } from '../../../landmarks/bookstoredata.js';

// The UBC Bookstore's shared plan (landmarks/bookstoredata.js) as the interior uses it: levels, plan lines, the palette
// of OMB's 2014 renovation and the 1983 store, the store's fixtures as props, and stair, rail and wall builders.

export const K = BOOKSTORE;
export const H = K.h;
/** Level indices: the 1983 sales floor (EL 85.30), the 2014 entrance level (EL 86.80) and the mezzanine (EL 90.40). */
export const LOW = 0, MAIN = 1, MEZZ = 2;
export const LEVELS = [H.lower, 0, H.mezz];

/** Plan rects [s0, s1, t0, t1] (local s along University Boulevard, east positive; t south from it). */
export const P = {
  north: K.arcade.north, east: K.arcade.east, west: K.arcade.west, ring: K.t[1], wall: K.wall, block: K.block,
  /** The double-height lobby, the cafe strip west of it, the wide stair down to the old floor and stair A up. */
  lobby: [12.2, K.arcade.east, K.arcade.north, -3.6],
  cafe: [K.arcade.west, 12.2, K.arcade.north, K.wall],
  wide: [9.06, 12.2, K.wall, -3.6],
  stairA: [12.6, 20.4, -5.0, -3.6],
  fitting: [17.6, 20.4, -6.7, -5.0],
  shaft: [20.4, 22.6, -3.6, -1.6],
  core: [22.6, 27, K.arcade.core, 3.35],
  /** Stair B's hall between the cafe and the Corner Store, the stair itself, its WC, the Corner Store and the old store's
   *  back room west of it. */
  vest: [-3.7, K.arcade.west, K.t[1] - 0.1, K.wall],
  stairB: [-3.6, -2.2, -22.4, -15.6],
  wc: [-2.1, K.arcade.west, -17.1, K.wall],
  corner: [K.conv.s0, K.conv.s1, K.t[1] - 0.1, K.conv.t1],
  back: [-27, K.conv.s0, K.t[1] - 0.1, K.wall],
};

export const C = {
  concrete: '#b9b6ae', polished: '#c4c3bd', board: '#c9c3b6', white: '#f3f2ee', fir: '#c99a66', firDark: '#a87a4c',
  oak: '#d8b98a', oakDark: '#b8925f', carpet: '#7d8186', tile: '#b7b8b4', navy: '#002145', blue: '#0055b7', gold: '#f2a900',
  lime: '#b5cc2e', steel: '#8d949b', dark: '#33373b', glass: '#9fc3d6', brick: '#eeece6', plenum: '#9a978f', till: '#e9e4da',
  ceiling: '#f1efe9',
};

// AGA-418 spike: ?books=modelled keeps the per-book boxes for the before capture.
const MODELLED_BOOKS = typeof location !== 'undefined' && new URLSearchParams(location.search).get('books') === 'modelled';
const SPINES = ['#8c2f2f', '#2f4f8c', '#3f7a4a', '#c9a24a', '#6b3f7a', '#d8d2c0', '#a0522d', '#2c6e7a', '#b8473a', '#44506b', '#e7e1d3', '#1f2a44'];
const PAINTS = ['#c0392b', '#f1c40f', '#2980b9', '#27ae60', '#8e44ad', '#e67e22', '#ecf0f1', '#16a085'];
const SUPPLIES = ['#e04b3a', '#2a7ab8', '#f2c230', '#3f9a5a', '#7b4fa0', '#f07a2a', '#20262c'];

// The store's fixtures, each facing +z (turn one with toward()).
registerProps({
  /** A slatwall of Thunderbirds caps: four rows on hooks in navy, gold, white and blue, under a navy header. */
  bsCapWall: (L, { box, cyl }) => {
    box(L, 3.0, 2.3, 0.1, 0, 0, -0.13, C.oak);
    box(L, 3.0, 0.3, 0.1, 0, 2.3, -0.13, C.navy);
    box(L, 1.4, 0.12, 0.02, 0, 2.39, -0.07, C.gold);
    const caps = [C.navy, C.gold, '#f4f3ef', C.blue, C.navy, '#2b2b2e'];
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 9; k++) {
        const x = -1.32 + k * 0.33, y = 0.55 + r * 0.42, c = caps[(r * 5 + k) % caps.length];
        cyl(L, 0.1, 0.11, 0.1, x, y, 0.0, c, 10);
        box(L, 0.2, 0.015, 0.1, x, y, 0.12, c);
        box(L, 0.05, 0.03, 0.005, x, y + 0.05, 0.105, c === C.gold ? C.navy : C.gold);
        box(L, 0.01, 0.01, 0.06, x, y + 0.05, -0.08, C.steel);
      }
    }
    box(L, 3.0, 0.08, 0.3, 0, 0, 0.0, C.oakDark);
  },
  /** A white table of folded UBC toques in stacks, some with pom-poms. */
  bsToqueTable: (L, { box, cyl, blob }) => {
    box(L, 1.6, 0.05, 0.9, 0, 0.74, 0, '#f4f3ef');
    box(L, 1.5, 0.74, 0.8, 0, 0, 0, '#e8e6e0');
    const tones = [C.navy, C.gold, '#f4f3ef', C.blue, '#7a1f2e'];
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 3; j++) {
        const x = -0.6 + i * 0.3, z = -0.27 + j * 0.27, c = tones[(i + j * 2) % tones.length], n = 2 + ((i + j) % 3);
        for (let k = 0; k < n; k++) box(L, 0.22, 0.045, 0.2, x, 0.79 + k * 0.05, z, c);
        box(L, 0.22, 0.015, 0.06, x, 0.79 + n * 0.05, z + 0.05, c === C.navy ? C.gold : C.navy);
        if ((i + j) % 2 === 0) blob(L, 0.05, x, 0.84 + n * 0.05, z, c === '#f4f3ef' ? C.navy : '#f4f3ef');
      }
    }
    cyl(L, 0.1, 0.11, 0.2, 0.55, 0.79, -0.28, C.navy, 10);
    blob(L, 0.06, 0.55, 1.03, -0.28, C.gold);
  },
  /** A two-tier stand of blue-and-gold striped UBC scarves draped over its arms. */
  bsScarfStand: (L, { box }) => {
    box(L, 0.9, 0.04, 0.5, 0, 0, 0, C.dark);
    box(L, 0.05, 1.75, 0.05, 0, 0.04, 0, C.steel);
    for (const [y, w] of [[1.72, 1.2], [1.3, 1.0]]) {
      box(L, w, 0.03, 0.03, 0, y, 0, C.steel);
      const n = Math.round(w / 0.16);
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + 0.08 + (k * (w - 0.16)) / (n - 1);
        for (const [z, len] of [[-0.035, 0.72], [0.035, 0.6]]) {
          for (let b = 0; b < 6; b++) box(L, 0.13, len / 6, 0.02, x, y - (len * (b + 1)) / 6, z, b % 2 ? C.gold : C.navy);
        }
      }
    }
  },
  /** A rolling rail of UBC crest hoodies on hangers, sleeve-on (the rail runs along x). */
  bsHoodieRack: (L, { box, cyl }) => {
    for (const x of [-0.9, 0.9]) {
      box(L, 0.04, 1.6, 0.04, x, 0.08, 0, C.steel);
      box(L, 0.06, 0.03, 0.5, x, 0.07, 0, C.steel);
      for (const z of [-0.22, 0.22]) cyl(L, 0.035, 0.035, 0.07, x, 0.0, z, C.dark, 6);
    }
    box(L, 1.84, 0.03, 0.03, 0, 1.6, 0, C.steel);
    const tones = [C.navy, '#8e9196', C.navy, C.blue, C.navy, '#2b2b2e', '#8e9196', C.navy, C.blue, C.navy];
    tones.forEach((c, k) => {
      const x = -0.76 + k * 0.17;
      box(L, 0.07, 0.78, 0.52, x, 0.78, 0, c);
      box(L, 0.075, 0.12, 0.2, x, 1.46, 0, c);
      box(L, 0.08, 0.16, 0.14, x, 1.16, 0.1, c === C.navy ? C.gold : '#f4f3ef');
    });
  },
  /** A white apparel table of folded tees and crewnecks on a light-wood base. */
  bsFoldTable: (L, { box }) => {
    box(L, 1.8, 0.05, 1.0, 0, 0.8, 0, '#f4f3ef');
    box(L, 1.7, 0.8, 0.9, 0, 0, 0, C.oak);
    const tones = [C.navy, '#f4f3ef', C.blue, '#8e9196', C.gold, '#2b2b2e'];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) box(L, 0.34, 0.16, 0.32, -0.6 + i * 0.4, 0.85, -0.2 + j * 0.4, tones[(i * 2 + j) % tones.length]);
  },
  /** Light-wood wall casework with cubbies of folded apparel, 2.4 wide. */
  bsCubbies: (L, { box }) => {
    box(L, 2.4, 2.4, 0.3, 0, 0, -0.1, C.oak);
    const tones = [C.navy, '#f4f3ef', C.blue, '#8e9196', C.gold, C.navy, '#2b2b2e'];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
      const x = -0.9 + k * 0.6, y = 0.12 + r * 0.55;
      box(L, 0.54, 0.46, 0.02, x, y, 0.06, '#efe7d6');
      box(L, 0.4, 0.26, 0.12, x, y + 0.02, 0.12, tones[(r * 3 + k) % tones.length]);
    }
  },
  /** A single-sided wall bookcase of light wood, 1.2 wide and 2.1 high. */
  bsWallShelf: (L, { box, books }) => {
    box(L, 1.2, 2.1, 0.06, 0, 0, -0.17, C.oak);
    for (const x of [-0.58, 0.58]) box(L, 0.04, 2.1, 0.4, x, 0, 0, C.oak);
    for (let r = 0; r < 6; r++) {
      const y = 0.08 + r * 0.33;
      box(L, 1.12, 0.03, 0.34, 0, y, 0, C.oakDark);
      if (MODELLED_BOOKS) {
        let x = -0.55;
        for (let k = 0; x < 0.52; k++) {
          const w = 0.035 + ((k * 13 + r * 7) % 5) * 0.008, h = 0.2 + ((k * 7 + r) % 4) * 0.025;
          box(L, w - 0.004, h, 0.22, x + w / 2, y + 0.03, -0.02, SPINES[(k * 7 + r * 3) % SPINES.length]);
          x += w;
        }
      } else books(L, 1.1, 0.27, 0.22, 0, y + 0.03, -0.02, '#3a2c20', (r * 0.37) % 1);
    }
  },
  /** A metal gondola of school supplies (binders, notebooks, pens), double-sided. */
  bsSupplies: (L, { box }) => {
    box(L, 1.2, 1.5, 0.1, 0, 0.12, 0, '#c9cdd1');
    box(L, 1.2, 0.12, 0.9, 0, 0, 0, '#a9aeb3');
    for (const f of [-1, 1]) for (let r = 0; r < 4; r++) {
      const y = 0.3 + r * 0.32;
      box(L, 1.16, 0.02, 0.36, 0, y, f * 0.25, '#b9bdc1');
      for (let k = 0; k < 7; k++) box(L, 0.14, 0.22, 0.26, -0.5 + k * 0.165, y + 0.02, f * 0.24, SUPPLIES[(k + r * 2 + (f > 0 ? 3 : 0)) % 7]);
    }
  },
  /** An art-supplies gondola (Opus): paint tubes, brushes in tins and a paint-splash header, double-sided. */
  bsArt: (L, { box, cyl }) => {
    box(L, 1.2, 1.5, 0.1, 0, 0.12, 0, '#3d4144');
    box(L, 1.2, 0.12, 0.9, 0, 0, 0, '#2f3336');
    for (const f of [-1, 1]) for (let r = 0; r < 3; r++) {
      const y = 0.3 + r * 0.42;
      box(L, 1.16, 0.02, 0.36, 0, y, f * 0.25, '#55595c');
      for (let k = 0; k < 10; k++) box(L, 0.05, 0.16, 0.05, -0.5 + k * 0.11, y + 0.02, f * 0.16, PAINTS[(k + r) % 8]);
      for (let k = 0; k < 3; k++) cyl(L, 0.05, 0.05, 0.12, -0.4 + k * 0.4, y + 0.02, f * 0.34, '#9aa1a8', 8);
    }
    box(L, 1.2, 0.3, 0.02, 0, 1.62, 0.0, '#f4f3ef');
    for (let k = 0; k < 6; k++) box(L, 0.18, 0.04, 0.04, -0.5 + k * 0.2, 1.72, 0, PAINTS[k]);
  },
  /** A tech bar: a wood counter with laptops and tablets on display. */
  bsTechBar: (L, { box }) => {
    box(L, 2.4, 0.9, 0.9, 0, 0, 0, C.oak);
    box(L, 2.5, 0.04, 1.0, 0, 0.9, 0, '#f4f3ef');
    for (let k = 0; k < 4; k++) {
      const x = -0.9 + k * 0.6;
      box(L, 0.34, 0.015, 0.24, x, 0.94, 0.05, '#c7c9cc');
      box(L, 0.34, 0.22, 0.012, x, 0.95, -0.07, '#1d2024');
      box(L, 0.3, 0.18, 0.004, x, 0.97, -0.06, '#5b7fa6');
    }
  },
  /** A white cafe table with two lime-green chairs. */
  bsTable: (L, { box }) => {
    box(L, 0.8, 0.04, 0.8, 0, 0.72, 0, '#f4f3ef');
    box(L, 0.06, 0.72, 0.06, 0, 0, 0, C.steel);
    box(L, 0.5, 0.03, 0.5, 0, 0, 0, C.steel);
    for (const z of [-0.62, 0.62]) {
      box(L, 0.46, 0.05, 0.44, 0, 0.44, z, C.lime);
      box(L, 0.46, 0.42, 0.05, 0, 0.49, z + Math.sign(z) * 0.2, C.lime);
      for (const [x, dz] of [[-0.19, -0.17], [0.19, -0.17], [-0.19, 0.17], [0.19, 0.17]]) box(L, 0.03, 0.44, 0.03, x, 0, z + dz, C.steel);
    }
  },
  /** A lounge chair in lime-green upholstery (the mezzanine). */
  bsLounge: (L, { box }) => {
    box(L, 0.8, 0.4, 0.78, 0, 0.05, 0, C.lime);
    box(L, 0.8, 0.45, 0.16, 0, 0.45, -0.31, C.lime);
    for (const x of [-0.34, 0.34]) box(L, 0.12, 0.25, 0.62, x, 0.45, 0.04, '#9bb026');
    for (const [x, z] of [[-0.34, -0.3], [0.34, -0.3], [-0.34, 0.3], [0.34, 0.3]]) box(L, 0.04, 0.05, 0.04, x, 0, z, C.dark);
  },
  /** A bar stool (the cafe's window bar). */
  bsStool: (L, { box, cyl }) => {
    cyl(L, 0.18, 0.18, 0.05, 0, 0.72, 0, C.oak, 12);
    box(L, 0.04, 0.72, 0.04, 0, 0, 0, C.dark);
    cyl(L, 0.18, 0.2, 0.03, 0, 0, 0, C.dark, 12);
  },
}, {
  bsCapWall: [3.0, 0.3, 2.6], bsToqueTable: [1.6, 0.9, 0.85], bsScarfStand: [1.2, 0.5, 1.75], bsHoodieRack: [1.9, 0.56, 1.65],
  bsFoldTable: [1.8, 1.0, 0.85], bsCubbies: [2.4, 0.3, 2.4], bsWallShelf: [1.2, 0.4, 1.3], bsSupplies: [1.2, 0.9, 1.3],
  bsArt: [1.2, 0.9, 1.3], bsTechBar: [2.5, 1.0, 0.94], bsTable: [0.8, 1.7, 0.76], bsLounge: [0.8, 0.8, 0], bsStool: [0.4, 0.4, 0],
});

/** The prop rotation that turns a +z-facing prop to face direction (ds, dt). */
export const toward = (ds, dt) => Math.atan2(ds, dt);

/**
 * A straight stair of solid steps over rect from y0 to y1 (over the door level), rising toward dir: each step a block
 * down to the lower floor, a dark nosing, and a white picket guard (solid) on the open long sides. wood(k, n) picks the
 * wood-topped steps (the wide stair's bleacher seats).
 */
export function flight(room, rect, y0, y1, dir, { tread = C.polished, nose = C.dark, guards = [true, true], wood = null } = {}) {
  const [s0, s1, t0, t1] = rect, along = dir[1] === 's', sign = dir[0] === '+' ? 1 : -1;
  const L = along ? s1 - s0 : t1 - t0, W = along ? t1 - t0 : s1 - s0, n = Math.max(2, Math.round(Math.abs(y1 - y0) / 0.17));
  const base = Math.min(y0, y1), run = L / n, start = sign > 0 ? (along ? s0 : t0) : (along ? s1 : t1);
  const at = (u, w, y, du, h, dw, color, o) => (along ? room.box(u, w, y, du, h, dw, color, o) : room.box(w, u, y, dw, h, du, color, o));
  const mid = along ? (t0 + t1) / 2 : (s0 + s1) / 2;
  for (let k = 0; k < n; k++) {
    const u = start + sign * (k + 0.5) * run, top = y0 + ((k + 1) / n) * (y1 - y0);
    at(u, mid, base, run + 0.002, Math.max(0.05, top - base), W, wood && wood(k, n) ? C.oak : tread, { solid: true });
    at(u - sign * (run / 2 - 0.03), mid, top - 0.02, 0.06, 0.03, W - 0.02, nose, { solid: false });
  }
  [0, 1].forEach((side) => {
    if (!guards[side]) return;
    const e = side ? (along ? t1 : s1) + 0.03 : (along ? t0 : s0) - 0.03;
    for (let k = 0; k < n; k++) {
      const u = start + sign * (k + 0.5) * run, top = y0 + ((k + 1) / n) * (y1 - y0);
      at(u, e, top, run + 0.002, 1.05, 0.04, C.white, { solid: true });
    }
  });
}

/** A white picket guard with a wood cap along a straight edge on level i (the mezzanine's and the stair well's rails). */
export function pickets(room, level, s0, t0, s1, t1) {
  const y = room.ly(level), len = Math.hypot(s1 - s0, t1 - t0), es = (s1 - s0) / len, et = (t1 - t0) / len, rot = Math.atan2(-et, es);
  const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
  room.box(sm, tm, y + 1.02, len, 0.05, 0.08, C.oak, { rot, solid: false });
  room.box(sm, tm, y, len, 0.06, 0.06, C.white, { rot, solid: false });
  for (let u = 0.1; u < len - 0.05; u += 0.12) room.box(s0 + es * u, t0 + et * u, y + 0.06, 0.025, 0.96, 0.025, C.white, { rot, solid: false });
  room.solid(sm, tm, y, y + 1.07, len, 0.1, rot);
}

/** Walls round rect on level i from y (over the level) up h, door gaps [s, t, w] on any side; sides picks which. */
export function enclose(room, level, [s0, s1, t0, t1], doors = [], { color = C.white, h = 2.6, y = 0, sides = [1, 1, 1, 1], t: thick = 0.15 } = {}) {
  const list = [[s0, t0, s1, t0], [s1, t0, s1, t1], [s1, t1, s0, t1], [s0, t1, s0, t0]];
  list.forEach(([a, b, c, d], i) => {
    if (!sides[i]) return;
    const len = Math.hypot(c - a, d - b), es = (c - a) / len, et = (d - b) / len;
    const gaps = doors.filter(([s, t]) => Math.abs((s - a) * et - (t - b) * es) < 0.3).map(([s, t, w]) => [(s - a) * es + (t - b) * et, w]);
    room.wall(level, a, b, c, d, { color, gaps, h, y, t: thick });
  });
}

/** Linear LED slots (glow) set in a ceiling at height y over the door level, one every `every` metres across rect. */
export function slots(room, [s0, s1, t0, t1], y, every = 2.4) {
  for (let s = s0 + every / 2; s < s1 - 0.3; s += every) room.box(s, (t0 + t1) / 2, y - 0.015, 0.08, 0.015, t1 - t0 - 0.4, '#fff6e0', { mat: 'glow' });
}

/** A hanging department sign: a white plaque in a light-wood frame with its coloured band, hung from the ceiling. */
export function deptSign(room, level, s, t, y, w, band, rot = 0, drop = 0.8) {
  const y0 = room.ly(level) + y;
  room.box(s, t, y0, w, 0.42, 0.06, C.oak, { rot, solid: false });
  room.box(s, t, y0 + 0.04, w - 0.08, 0.34, 0.08, '#f7f6f2', { rot, solid: false });
  room.box(s, t, y0 + 0.06, w - 0.08, 0.07, 0.09, band, { rot, solid: false });
  room.box(s, t, y0 + 0.42, 0.02, drop, 0.02, C.steel, { rot, solid: false });
}
