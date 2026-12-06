import * as THREE from 'three';

// The AMS Student Nest (DIALOG + B+H, 2015) in its footprint's frame: +s runs along the building from the Life Building
// (project north, true bearing ~332°) to University Blvd, +t from MacInnes Field and the bus loop across to the Knoll
// glass (project west). Plans come from the January 2012 DP/BP set on planning.ubc.ca (sheets A200B-A206 at 1:200,
// sections A500/A501), checked against B+H's 2017 as-built plans, the AMS building directory (2022) and amenities map
// (2023), and AMS, Nest Catering and Ubyssey pages to 2026. Sources and confidence per floor: the Mapper handoff dossier
// (handoffs/UBCS-301 in the captain drive).

/** Finished floors above the Level 1 doors (A500: LL 83.50, L1 87.50, L2 93.60, L3 97.90, L4 102.20; roof deck 106.50). */
export const LEVELS = [-4.0, 0, 6.1, 10.4, 14.7];
export const LL = 0, L1 = 1, L2 = 2, L3 = 3, L4 = 4;
export const NAMES = ['Lower Level', 'Level 1', 'Level 2', 'Level 3', 'Level 4'];

/** The permit set's metric grid to the frame: x metres south of grid line 1, y metres west of grid line F (fitted to
 *  the footprint: the L1 pods' 93 m and the L2 block's west face land on the OSM outline). */
export const X = (x) => (x - 51.5) * 0.947;
export const Y = (y) => -24 + (y - 11.5) * 1.03;

/** Inner faces of the outer walls on the main block (the south-west wing reaches t 27 below its Level 4 roof garden). */
export const EDGE = { n: -44.6, s: 44.6, e: -23.6, w: 23.6 };
/** The south-west wing (its own building, a storey lower; landmarks/nest.js joins it to this interior). */
export const WING = [[13.1, 45.4, -0.7, 27.4], [7.3, 13.4, 23.8, 27.1]];

/** Structural grid columns (permit set: numbered lines 3-11 at 9 m, lettered lines H-M), round board-formed concrete. */
export const GRID_S = [14.9, 23.9, 32.9, 41.9, 50.9, 59.9, 68.9, 77.9, 86.9].map(X);
export const GRID_T = [19.5, 29.2, 36.6, 43.9, 51.2].map(Y);

export const C = {
  floor: '#c9c6bf', polished: '#d3d1cb', soffit: '#ecebe6', white: '#f1f0ec', wall: '#e6e3dc', concrete: '#bdbab3',
  glulam: '#c98a4b', woodLight: '#dcb57c', woodDark: '#8f5f36', fin: '#b98048', body: '#2b2724', bowl: '#d6a35a',
  perf: '#c99a5e', steel: '#3a3d42', mustard: '#d9a21f', tread: '#8e9196', nose: '#3b3d42', glassRail: '#cfe3ea',
  red: '#cf3a2c', orange: '#e2672f', charcoal: '#3b3d42', grey: '#7d8288', slate: '#4a4f57', carpet: '#4a4c55',
  pit: '#26252b', pitFloor: '#3a3533', zinc: '#8c9196', blue: '#2f62b0', led: '#ffe7b0', sign: '#26282b',
};

export const inRect = ([s0, s1, t0, t1], s, t, pad = 0) => s > s0 - pad && s < s1 + pad && t > t0 - pad && t < t1 + pad;

/** A guard along a slab edge at height y: frameless glass with a light-wood rail, or (steel) the dark bar guard of L1. */
export function guard(room, y, s0, t0, s1, t1, { steel = false, h = 1.07 } = {}) {
  const len = Math.hypot(s1 - s0, t1 - t0);
  if (len < 0.1) return;
  const rot = Math.atan2(-(t1 - t0), s1 - s0), sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
  if (steel) {
    const es = (s1 - s0) / len, et = (t1 - t0) / len;
    for (let u = 0.15; u < len; u += 0.3) room.box(s0 + es * u, t0 + et * u, y, 0.03, h, 0.03, C.steel, { rot });
    room.box(sm, tm, y + h - 0.05, len, 0.06, 0.06, C.steel, { rot });
    room.box(sm, tm, y + h, len, 0.05, 0.09, C.woodLight, { rot });
  } else {
    room.box(sm, tm, y + 0.05, len, h - 0.1, 0.03, C.glassRail, { rot, mat: 'glass' });
    room.box(sm, tm, y + h - 0.04, len, 0.06, 0.08, C.woodLight, { rot });
  }
  room.solid(sm, tm, y, y + h + 0.05, len, 0.12, rot);
}

/** Guards round rect at height y, leaving openings [side, u0, u1]: sides 'n'/'s' run along t at s0/s1, 'e'/'w' along s at t0/t1. */
export function guardRect(room, y, [s0, s1, t0, t1], open = [], o = {}) {
  const sides = { n: [s0, t0, s0, t1], s: [s1, t0, s1, t1], e: [s0, t0, s1, t0], w: [s0, t1, s1, t1] };
  for (const [k, [a, b, c, d]] of Object.entries(sides)) {
    if (open.some((g) => g[0] === k && g[1] == null)) continue;
    const along = k === 'e' || k === 'w', lo = along ? a : b, hi = along ? c : d;
    const cuts = open.filter((g) => g[0] === k).map((g) => [g[1], g[2]]).sort((p, q) => p[0] - q[0]);
    let u = lo;
    for (const [g0, g1] of [...cuts, [hi, hi]]) {
      if (g0 > u + 0.1) along ? guard(room, y, u, b, g0, d, o) : guard(room, y, a, u, c, g0, o);
      u = Math.max(u, g1);
    }
  }
}

/**
 * A straight flight from y0 up to y1 over rect, rising toward dir: grey treads with dark nosings, a soffit (mustard on
 * the feature stairs), glass or steel side guards with a wood rail, and a walkable ramp with open space under it.
 */
export function flight(room, rect, y0, y1, dir, { soffit = C.mustard, tread = C.tread, sides = 'glass', guards = [true, true] } = {}) {
  const [s0, s1, t0, t1] = rect, along = dir[1] === 's', sign = dir[0] === '+' ? 1 : -1;
  const L = along ? s1 - s0 : t1 - t0, W = along ? t1 - t0 : s1 - s0, rise = y1 - y0, n = Math.max(2, Math.round(rise / 0.18));
  const pos = (f) => (sign > 0 ? (along ? s0 : t0) + f * L : (along ? s1 : t1) - f * L);
  const cs = (s0 + s1) / 2, ct = (t0 + t1) / 2;
  for (let k = 0; k < n; k++) {
    const u = pos((k + 0.5) / n), top = y0 + ((k + 1) / n) * rise, d = L / n + 0.01;
    if (along) {
      room.box(u, ct, top - 0.06, d, 0.06, W, tread);
      room.box(u - sign * (d / 2 - 0.03), ct, top - 0.05, 0.06, 0.05, W, C.nose);
    } else {
      room.box(cs, u, top - 0.06, W, 0.06, d, tread);
      room.box(cs, u - sign * (d / 2 - 0.03), top - 0.05, W, 0.05, 0.06, C.nose);
    }
  }
  const hyp = Math.hypot(L, rise), tilt = Math.atan2(rise * sign, L), ym = (y0 + y1) / 2;
  const slab = new THREE.BoxGeometry(hyp, 0.3, W).rotateZ(tilt);
  if (along) room.add(slab, soffit, cs, ym - 0.2, ct);
  else room.add(slab.rotateY(-Math.PI / 2), soffit, cs, ym - 0.2, ct);
  [0, 1].forEach((side) => {
    if (!guards[side] || sides === 'none') return;
    const e = side ? (along ? t1 : s1) - 0.04 : (along ? t0 : s0) + 0.04;
    const panel = new THREE.BoxGeometry(hyp, 1.0, 0.03).rotateZ(tilt), rail = new THREE.BoxGeometry(hyp, 0.06, 0.08).rotateZ(tilt);
    const put = (g, color, dy, mat) => (along ? room.add(g, color, cs, ym + dy, e, 0, mat) : room.add(g.rotateY(-Math.PI / 2), color, e, ym + dy, ct, 0, mat));
    put(panel, sides === 'glass' ? C.glassRail : C.steel, 0.55, sides === 'glass' ? 'glass' : 'paint');
    put(rail, C.woodLight, 1.07, 'paint');
    if (along) room.solid(cs, e, Math.min(y0, y1), Math.max(y0, y1) + 1.1, L, 0.1);
    else room.solid(e, ct, Math.min(y0, y1), Math.max(y0, y1) + 1.1, 0.1, L);
  });
  room.ramps.push({ rect, y0, y1, dir, thick: 0.35 });
}

/** Points round a superellipse (n = 2 an ellipse, larger squarer), counter-clockwise, k of them. */
export function outline(cs, ct, a, b, n, k) {
  const out = [];
  for (let i = 0; i < k; i++) {
    const th = (i / k) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    out.push([cs + a * Math.sign(c) * Math.abs(c) ** (2 / n), ct + b * Math.sign(s) * Math.abs(s) ** (2 / n)]);
  }
  return out;
}

/** Walls round an outline from y to y + h: segments as boxes (seen from both sides), solid, skipping open(s, t). */
export function ring(room, pts, y, h, color, { thick = 0.16, open = () => false, mat = 'paint', solid = true } = {}) {
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = pts[i], [c, d] = pts[(i + 1) % pts.length], sm = (a + c) / 2, tm = (b + d) / 2;
    if (open(sm, tm)) continue;
    const len = Math.hypot(c - a, d - b) + 0.04, rot = Math.atan2(-(d - b), c - a);
    room.box(sm, tm, y, len, h, thick, color, { rot, mat });
    if (solid) room.solid(sm, tm, y, y + h, len, Math.max(thick, 0.12), rot);
  }
}

/** Walls round rect on a level with door gaps [s, t, w]; glass: a glazed band. */
export function enclose(room, level, [s0, s1, t0, t1], doors = [], { color = C.wall, glass = false, h = null, y = 0 } = {}) {
  const sides = [[s0, t0, s1, t0], [s1, t0, s1, t1], [s1, t1, s0, t1], [s0, t1, s0, t0]];
  for (const [a, b, c, d] of sides) {
    const len = Math.hypot(c - a, d - b), es = (c - a) / len, et = (d - b) / len;
    const gaps = doors.filter(([s, t]) => Math.abs((s - a) * et - (t - b) * es) < 0.3).map(([s, t, w]) => [(s - a) * es + (t - b) * et, w]);
    room.wall(level, a, b, c, d, { color, gaps, h, y, windows: glass ? [0.1, Math.min(2.9, (h ?? room.top(level) - room.ly(level)) - 0.1)] : null });
  }
}

/** A sign plate with a glowing lettering strip on a wall at (s, t), facing (ds, dt). */
export function sign(room, level, s, t, ds, dt, w, color = C.sign, y = 2.6) {
  const yy = room.ly(level) + y;
  room.box(s + ds * 0.05, t + dt * 0.05, yy, ds ? 0.04 : w, 0.42, ds ? w : 0.04, color);
  room.box(s + ds * 0.08, t + dt * 0.08, yy + 0.16, ds ? 0.02 : w - 0.3, 0.1, ds ? w - 0.3 : 0.02, '#f4efe4', { mat: 'glow' });
}
