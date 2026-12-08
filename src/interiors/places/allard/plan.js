import { registerProps } from '../../interior-props.js';

// Allard Hall's shared plan as the interior uses it: the plan frame, the storeys, the palette and the furniture. Plan
// metres (u, w): u east along the south (Crescent Road side) face from the East Mall face, w north from the south face.
// Both are read off Diamond Schmitt / CEI's published ground floor plan (dsai.ca), fitted to the OSM footprint (its
// faces and the courtyard notch); Allard's own first floor plan and UBC's OSIS plan give the room numbers.
// Sources per space in the Mapper drive, handoffs/AGA-366.

/** The local (s, t) of the room frame at plan (u, w): the frame's s runs south to north reversed, t west to east reversed. */
const S0 = 33.67, T0 = 30.43;
export const at = (u, w) => [S0 - w, T0 - u];
/** A plan rect [u0, u1, w0, w1] as a local rect [s0, s1, t0, t1]. */
/** The plan (u, w) of local (s, t). */
export const uw = (s, t) => [T0 - t, S0 - s];
export const rect = (u0, u1, w0, w1) => [S0 - w1, S0 - w0, T0 - u1, T0 - u0];
/** Prop turns facing east, west, north and south in plan (props face +z). */
export const FACE = { e: Math.PI, w: 0, n: -Math.PI / 2, s: Math.PI / 2 };

/** Storeys: the section's four equal floors fitted under the shell's roof (13.0 m over the door level). */
export const F = 3.4, CEIL = F - 0.3, FORUM = 3 * F - 0.3;

/** Plan lines (u or w, metres). */
export const U = { bay: 13.0, seats: 17.2, notch: 19.25, cafe: 20.0, forumE: 26.2, east: 30.7, block: 34.7, lounge3: 34.6, court: 49.2, vest: 4.3, lifts: 13.0 };
export const W = { south: 15.9, north: 20.6, bayN: 35.8, glass: 37.95, st1: 21.8, court: 28.6, courtS: 16.0, lounge: 34.4, top3: 50.5 };

export const C = {
  cherry: '#c57b3e', cherryDark: '#a45f2c', slat: '#9c5a2c', fir: '#c98d4e', wood: '#8a4630', slate: '#4b4e52',
  polished: '#c6c5c0', carpet: '#3d4045', white: '#f0eee9', ceiling: '#eceae4', concrete: '#b7b4ac', steel: '#8f969d',
  mullion: '#b3b8bc', green: '#9fcf5a', dark: '#2a2c30', screen: '#14161a', brick: '#e8e2d2', stone: '#d9d4c7',
  seatShell: '#d8d8d3', seatPad: '#3a3c41', lime: '#a9c94a', chrome: '#b9bec2',
};

// The furniture, each facing +z (turn one with FACE or a heading).
registerProps({
  /** The Forum's telescopic seat: a light grey shell with a charcoal seat and back pad on a dark standard. */
  allardSeat: (L, { box }) => {
    box(L, 0.5, 0.07, 0.44, 0, 0.4, 0.02, C.seatPad);
    box(L, 0.52, 0.05, 0.46, 0, 0.36, 0.02, C.seatShell);
    box(L, 0.5, 0.48, 0.06, 0, 0.44, -0.2, C.seatPad);
    box(L, 0.52, 0.56, 0.04, 0, 0.4, -0.25, C.seatShell);
    box(L, 0.06, 0.36, 0.3, 0, 0, -0.08, C.dark);
  },
  /** A black mesh task chair on a chrome five-star base. */
  allardMeshChair: (L, { box, cyl }) => {
    box(L, 0.48, 0.07, 0.46, 0, 0.44, 0, C.dark);
    box(L, 0.46, 0.5, 0.04, 0, 0.52, -0.22, C.dark);
    cyl(L, 0.03, 0.03, 0.36, 0, 0.08, 0, C.chrome, 6);
    box(L, 0.56, 0.04, 0.06, 0, 0.04, 0, C.chrome);
    box(L, 0.06, 0.04, 0.56, 0, 0.04, 0, C.chrome);
  },
  /** The student lounge's small round table, dark top on a chrome column. */
  allardCafeTable: (L, { box, cyl }) => {
    cyl(L, 0.38, 0.38, 0.03, 0, 0.72, 0, C.dark, 14);
    cyl(L, 0.035, 0.035, 0.72, 0, 0, 0, C.chrome, 6);
    cyl(L, 0.24, 0.26, 0.03, 0, 0, 0, C.chrome, 10);
  },
  /** A lime-green shell chair on chrome legs (the student lounge's chairs). */
  allardCafeChair: (L, { box }) => {
    box(L, 0.44, 0.05, 0.42, 0, 0.44, 0.02, C.lime);
    box(L, 0.42, 0.4, 0.04, 0, 0.48, -0.2, C.lime);
    for (const [x, z] of [[-0.19, -0.17], [0.19, -0.17], [-0.19, 0.18], [0.19, 0.18]]) box(L, 0.025, 0.44, 0.025, x, 0, z, C.chrome);
  },
  /** A charcoal swivel lounge chair. */
  allardLoungeChair: (L, { box, cyl }) => {
    box(L, 0.72, 0.18, 0.7, 0, 0.3, 0, C.seatPad);
    box(L, 0.72, 0.42, 0.14, 0, 0.46, -0.28, C.seatPad);
    for (const x of [-0.33, 0.33]) box(L, 0.08, 0.2, 0.6, x, 0.48, -0.02, C.seatPad);
    cyl(L, 0.04, 0.04, 0.26, 0, 0.04, 0, C.chrome, 6);
    cyl(L, 0.3, 0.3, 0.04, 0, 0, 0, C.chrome, 12);
  },
}, { allardSeat: [0.52, 0.48, 0], allardMeshChair: [0.5, 0.5, 0], allardCafeTable: [0.76, 0.76, 0.75], allardCafeChair: [0.44, 0.44, 0], allardLoungeChair: [0.72, 0.72, 0.8] });

/** Plan-coordinate helpers bound to a room: walls, boxes, slabs, props and ceiling lights in (u, w). */
export class Plan {
  constructor(room) {
    this.room = room;
    this.at = at;
  }

  /** A wall from (u0, w0) to (u1, w1) on the ground floor; gaps [centre (u or w along it), width]. */
  wall(u0, w0, u1, w1, { gaps = [], ...o } = {}) {
    const [s0, t0] = at(u0, w0), [s1, t1] = at(u1, w1), len = Math.hypot(u1 - u0, w1 - w0);
    const along = (c) => (Math.abs(u1 - u0) > Math.abs(w1 - w0) ? (c - u0) * Math.sign(u1 - u0) : (c - w0) * Math.sign(w1 - w0));
    this.room.wall(0, s0, t0, s1, t1, { ...o, gaps: gaps.map(([c, w]) => [along(c), w]).filter(([a]) => a > -1 && a < len + 1) });
  }

  /** A box centred on plan (u, w) from y up h, du along u and dw along w (turned by rot about its centre). */
  box(u, w, y, du, h, dw, color, o = {}) {
    const [s, t] = at(u, w), { rot = 0, ...rest } = o;
    this.room.box(s, t, y, dw, h, du, color, { ...rest, rot });
  }

  /** A walkable floor over plan rect r = [u0, u1, w0, w1] (level 0), or a ceiling (index 1) at height y. */
  slab(level, r, o = {}) {
    this.room.slab(level, rect(...r), o);
  }

  prop(kind, u, w, rot = 0, o = {}) {
    const [s, t] = at(u, w);
    this.room.prop(kind, s, t, 0, { rot, solid: false, ...o });
  }

  /** A ceiling light panel at height y over (u, w): a glowing plate plus one emitter. */
  light(u, w, y, o = {}) {
    const [s, t] = at(u, w);
    this.room.light(s, t, 0, { ...o, drop: this.room.top(0) - y });
  }

  label(r, name) {
    this.room.label(0, rect(...r), name);
  }

  spot(kind, u, w, heading, y = 0) {
    const [s, t] = at(u, w);
    this.room.spot(kind, s, t, 0, { heading, y });
  }

  /** A storefront or curtain wall from (u0, w0) to (u1, w1): mullions every 1.6 m, glass from sill to head over the floor. */
  glass(u0, w0, u1, w1, h, { gaps = [], sill = 0.05 } = {}) {
    this.wall(u0, w0, u1, w1, { h, color: C.mullion, t: 0.12, windows: [sill, h - 0.15], gaps });
  }
}
