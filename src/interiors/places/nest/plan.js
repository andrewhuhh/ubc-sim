import * as THREE from 'three';
import { POST } from '../../../world/colliders.js';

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
/** Levels 2-4 reach past Level 1 over the upper floors' overhang (OSM part 417, joined by landmarks/nest.js): rooms
 *  run out to its outer walls, north (n), east (e) and round the Ubyssey's bump at the north-east (ne). The Great Hall
 *  (its own box, Levels 2-3) starts at grid line 11 (hall) and fills the overhang south of the main block. */
export const UP = { n: -47.4, e: -25.6, ne: -27.9, se: -28.8, hall: 33.5 };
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
  pit: '#26252b', pitFloor: '#3a3533', zinc: '#8c9196', blue: '#2f62b0', led: '#ffe7b0', sign: '#1d3a6b',
  slat: '#ddd7ca', groove: '#b9b2a3', runner: '#302c2d', lounge: '#7e8086', lamp: '#fff1d6',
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
    room.box(sm, tm, y + 0.08, len, h - 0.16, 0.01, '#2b2d31', { rot, mat: 'glass' });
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
      room.box(u - sign * (d / 2 - 0.025), ct, top - 0.05, 0.06, 0.05, W - 0.02, C.nose);
    } else {
      room.box(cs, u, top - 0.06, W, 0.06, d, tread);
      room.box(cs, u - sign * (d / 2 - 0.025), top - 0.05, W - 0.02, 0.05, 0.06, C.nose);
    }
  }
  const hyp = Math.hypot(L, rise), tilt = Math.atan2(rise * sign, L), ym = (y0 + y1) / 2;
  const slab = () => new THREE.BoxGeometry(hyp, 0.3, W).rotateZ(tilt);
  if (along) room.add(slab, soffit, cs, ym - 0.2, ct);
  else room.add(() => slab().rotateY(-Math.PI / 2), soffit, cs, ym - 0.2, ct);
  // The guards' colliders step with the flight, from its underside to the rail, with no top to stand on, between posts
  // (steel, or the glass's joints). Where a floor runs under a side, its low end (under CLEAR of headroom) is closed to
  // that floor by a cheek, glass or the soffit's, and the rest is left open.
  const lo = Math.min(y0, y1), H = Math.abs(rise), floorAt = room.levels.findIndex((_, i) => Math.abs(room.ly(i) - lo) < 0.01);
  const n2 = Math.max(2, Math.ceil(H / 0.3)), low = (along ? cs : ct) - (sign * L) / 2;
  const shut = Math.min(n2, Math.ceil(((CLEAR + 0.35) / H) * n2)), glass = sides === 'glass';
  [0, 1].forEach((side) => {
    if (!guards[side] || sides === 'none') return;
    const e = side ? (along ? t1 : s1) - 0.04 : (along ? t0 : s0) + 0.04;
    const panel = () => new THREE.BoxGeometry(hyp, 1.0, 0.03).rotateZ(tilt), rail = () => new THREE.BoxGeometry(hyp, 0.06, 0.08).rotateZ(tilt);
    const put = (g, color, dy, mat, c = ym) => (along ? room.add(g, color, cs, c + dy, e, 0, mat) : room.add(() => g().rotateY(-Math.PI / 2), color, e, c + dy, ct, 0, mat));
    put(panel, glass ? C.glassRail : C.steel, 0.55, glass ? 'glass' : 'paint');
    put(rail, C.woodLight, 1.07, 'paint');
    const at = low + (sign * L * shut) / n2 / 4, floored = floorAt >= 0 && !room.holed(floorAt, along ? at : e, along ? e : at);
    const closed = floored ? shut : 0, bot = (k) => (k < closed ? lo : Math.max(lo, lo + (H * k) / n2 - 0.35));
    for (let k = 0; k <= n2; k++) {
      const u = low + (sign * L * k) / n2, y = lo + (H * k) / n2, b = k - 1 < closed ? lo : Math.max(lo, y - 0.3);
      const [ps, pt, pw, pd] = along ? [u, e, 0.03, 0.06] : [e, u, 0.06, 0.03];
      room.box(ps, pt, b, pw, y + 1.04 - b, pd, glass ? C.glassRail : C.steel, { mat: glass ? 'glass' : 'paint' });
      if (k === n2) break;
      const um = u + (sign * L) / n2 / 2;
      if (along) room.solid(um, e, bot(k), y + H / n2 + 1.1, L / n2, 0.1, 0, POST);
      else room.solid(e, um, bot(k), y + H / n2 + 1.1, 0.1, L / n2, 0, POST);
    }
    if (!closed) return;
    const x0 = (0.3 / H) * L * sign - (sign * L) / 2, x1 = (sign * L * closed) / n2 - (sign * L) / 2, top = (H * closed) / n2 - 0.3;
    if (top > 0.05) put(() => wedge([[x0, 0], [x1, 0], [x1, top]], glass ? 0.03 : 0.1), glass ? C.glassRail : soffit, 0, glass ? 'glass' : 'paint', lo);
  });
  room.ramps.push({ rect, y0, y1, dir, thick: 0.35 });
}

/** Headroom (m) under a flight below which its sides are closed to the floor. */
const CLEAR = 2.2;

/** A triangle in the x-y plane, thick along z, as a prism. */
function wedge(pts, thick) {
  const a = pts.slice();
  if ((a[1][0] - a[0][0]) * (a[2][1] - a[0][1]) - (a[1][1] - a[0][1]) * (a[2][0] - a[0][0]) < 0) a.reverse();
  const f = a.map(([x, y]) => [x, y, thick / 2]), b = a.map(([x, y]) => [x, y, -thick / 2]), pos = [];
  pos.push(...f[0], ...f[1], ...f[2], ...b[0], ...b[2], ...b[1]);
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    pos.push(...f[i], ...b[i], ...b[j], ...f[i], ...b[j], ...f[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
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

/** Whether a wall from (s0, t0) to (s1, t1) runs along the level's outer wall (parallel, within 0.8 m), which then stands in for it. */
export function onShell(room, level, s0, t0, s1, t1) {
  const r = room.printAt(room.ly(level)), len = Math.hypot(s1 - s0, t1 - t0);
  for (let i = 0; i < r.length; i += 2) {
    const as = r[i], at = r[i + 1], bs = r[(i + 2) % r.length], bt = r[(i + 3) % r.length], l = Math.hypot(bs - as, bt - at);
    if (l < 0.5 || Math.abs(((bs - as) * (t1 - t0) - (bt - at) * (s1 - s0)) / (l * len)) > 0.05) continue;
    const off = (s, t) => Math.abs(((s - as) * (bt - at) - (t - at) * (bs - as)) / l), u = (s, t) => ((s - as) * (bs - as) + (t - at) * (bt - at)) / l;
    if (off(s0, t0) < 0.8 && off(s1, t1) < 0.8 && Math.max(u(s0, t0), u(s1, t1)) > 0.5 && Math.min(u(s0, t0), u(s1, t1)) < l - 0.5) return true;
  }
  return false;
}

const drawn = new WeakMap();

/**
 * room.wall, but a stretch an earlier wall on the same line already covers (over at least this height) is left to it, so
 * rooms sharing a wall draw it once; a wall that only partly overlaps an earlier one in height is drawn a hair thicker.
 */
export function wall(room, level, s0, t0, s1, t1, opts = {}) {
  const len = Math.hypot(s1 - s0, t1 - t0);
  if (len < 0.05) return;
  const flip = s1 - s0 < -1e-6 || (Math.abs(s1 - s0) <= 1e-6 && t1 < t0), es = (flip ? -1 : 1) * (s1 - s0) / len, et = (flip ? -1 : 1) * (t1 - t0) / len;
  const off = -s0 * et + t0 * es, u = (s, t) => s * es + t * et, ua = Math.min(u(s0, t0), u(s1, t1)), ub = ua + len;
  const y0 = room.ly(level) + (opts.y ?? 0), y1 = room.ly(level) + (opts.h != null ? (opts.y ?? 0) + opts.h : room.top(level) - room.ly(level));
  const list = drawn.get(room) ?? drawn.set(room, []).get(room);
  const same = list.filter((w) => Math.abs(w.es - es) < 1e-3 && Math.abs(w.et - et) < 1e-3 && Math.abs(w.off - off) < 0.03 && w.ub > ua && w.ua < ub);
  const cover = same.filter((w) => w.y0 <= y0 + 0.01 && w.y1 >= y1 - 0.01).map((w) => [w.ua, w.ub]).sort((a, b) => a[0] - b[0]);
  const thick = 0.2 + 0.02 * same.filter((w) => !(w.y0 <= y0 + 0.01 && w.y1 >= y1 - 0.01) && w.y1 > y0 && w.y0 < y1).length;
  list.push({ es, et, off, ua, ub, y0, y1 });
  const free = [];
  let at = ua;
  for (const [a, b] of cover) {
    if (a > at) free.push([at, Math.min(a, ub)]);
    at = Math.max(at, b);
  }
  if (at < ub) free.push([at, ub]);
  for (const [a, b] of free) {
    const p = a > ua + 1e-6 ? a + 0.1 : a, q = b < ub - 1e-6 ? b - 0.1 : b;
    if (q - p < 0.05) continue;
    const from = flip ? ub - q : p - ua, to = flip ? ub - p : q - ua;
    const ds = (s1 - s0) / len, dt = (t1 - t0) / len;
    const gaps = (opts.gaps ?? []).filter(([g, w]) => g + w / 2 > from && g - w / 2 < to).map(([g, w, head]) => [g - from, w, head]);
    const join = opts.join && [from < 1e-6 ? opts.join[0] : null, to > len - 1e-6 ? opts.join[1] : null];
    room.wall(level, s0 + ds * from, t0 + dt * from, s0 + ds * to, t0 + dt * to, { ...opts, gaps, join, t: opts.t ?? thick });
  }
}

/** Walls round rect on a level with door gaps [s, t, w, head?], leaving sides along the outer wall to it; glass: a glazed band. */
export function enclose(room, level, [s0, s1, t0, t1], doors = [], { color = C.wall, glass = false, h = null, y = 0 } = {}) {
  const sides = [[s0, t0, s1, t0], [s1, t0, s1, t1], [s1, t1, s0, t1], [s0, t1, s0, t0]];
  for (const [a, b, c, d] of sides) {
    if (onShell(room, level, a, b, c, d)) continue;
    const len = Math.hypot(c - a, d - b), es = (c - a) / len, et = (d - b) / len;
    const gaps = doors.filter(([s, t]) => Math.abs((s - a) * et - (t - b) * es) < 0.3).map(([s, t, w, head]) => [(s - a) * es + (t - b) * et, w, head]);
    wall(room, level, a, b, c, d, { color, gaps, h, y, windows: glass ? [0.1, Math.min(2.9, (h ?? room.top(level) - room.ly(level)) - 0.1)] : null });
  }
}

/** A sign plate with a glowing lettering strip on a wall at (s, t), facing (ds, dt). */
export function sign(room, level, s, t, ds, dt, w, color = C.sign, y = 2.6) {
  const yy = room.ly(level) + y;
  room.box(s + ds * 0.05, t + dt * 0.05, yy, ds ? 0.04 : w, 0.42, ds ? w : 0.04, color);
  room.box(s + ds * 0.08, t + dt * 0.08, yy + 0.16, ds ? 0.02 : w - 0.3, 0.1, ds ? w - 0.3 : 0.02, '#f4efe4', { mat: 'glow' });
}
