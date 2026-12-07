import * as THREE from 'three';
import { CHAN, plan, toPlan, oval, ovalHalf, telusAt, telusRing } from '../../../landmarks/chandata.js';

// The Chan Centre's plan frame for its layout files: plan metres (u, v) from the hall drum's centre (landmarks/chandata.js)
// turned into the interior's local frame, and the builders the floors share. Levels: Level 1 (the lobby, the hall's main
// floor, the Telus Studio Theatre and back of house) and Level 2 (the Crescent Road doors, the dress level, the Great
// Performers Lounge and the Royal Bank Cinema's doors).

export const L1 = 0, L2 = 1;
export const LEVELS = [CHAN.h.l1, 0];
export const H = CHAN.h;
/** How far the low roof's slab sits under the roof line (Room drops slabs at it); lights under it drop this much. */
export const ROOF = 0.06;
export { CHAN, oval, ovalHalf, telusAt, telusRing };

export const C = {
  concrete: '#b4b2a8', board: '#abaaa5', polished: '#b2b1ab', darkConc: '#7e7d79', carpet: '#b49138', fleck: '#5a4a1e',
  plum: '#3f3236', joist: '#1e1f22', ochre: '#d4a020', steel: '#434c5f', rail: '#2a2c30', maple: '#d9a45f', mapleDark: '#b98545',
  slate: '#4a4f55', purple: '#6b3f78', velour: '#7a1f45', banner: '#c9b1a5', column: '#9e9a94', gold: '#cc9c44',
  ceiling: '#2a2522', starry: '#2d3478', star: '#fff6dc', lamp: '#ffe2a8', black: '#151313', blackFloor: '#3a3836',
  telusFront: '#a8a49b', lavender: '#7a5a8c', crimson: '#a8203e', cmu: '#9e9a90', aubergine: '#4a2a35', auberCarpet: '#6e4e5c',
  screen: '#f2f2ee', curtain: '#a3121e', terracotta: '#b5653a', slatePaint: '#30303f', white: '#efeee9', grey: '#8a8c8e',
  glass: '#9fc3d6', stageFloor: '#d8a866', red: '#b5502a', tile: '#d6d6d2', door: '#c98a2e',
};

/** Whether plan point (u, v) is inside the plan ring pts. */
export function inPlan(pts, u, v) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ui, vi] = pts[i], [uj, vj] = pts[j];
    if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c;
  }
  return c;
}

/** The plan ring pts clipped to the half plane a * u + b * v <= c (Sutherland-Hodgman). */
function cutPlan(pts, a, b, c) {
  const out = [], f = ([u, v]) => a * u + b * v - c;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], fp = f(p), fq = f(q);
    if (fp <= 0) out.push(p);
    if ((fp <= 0) !== (fq <= 0)) { const k = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
  }
  return out;
}

/** Points along the superellipse [a, b, n] (grown by d) from plan angle q0 to q1 (radians from +u toward +v), k steps. */
export function arc(shape, q0, q1, k, d = 0) {
  const [a, b, n] = shape, out = [];
  for (let i = 0; i <= k; i++) {
    const q = q0 + ((q1 - q0) * i) / k, c = Math.cos(q), s = Math.sin(q);
    out.push([Math.sign(c) * (a + d) * Math.abs(c) ** (2 / n), Math.sign(s) * (b + d) * Math.abs(s) ** (2 / n)]);
  }
  return out;
}

/** The outline's finish at plan (u, v): the lobby's glass toward the grove, the Rotunda's curtain wall round the main
 *  doors and its concrete, the Telus block's black box, the Royal Bank Cinema's wing, board-formed concrete elsewhere. */
export function finish(u, v) {
  const R = CHAN.rotunda, d = Math.hypot(u - R.u, v - R.v);
  if (d < R.r + 1.5) return Math.abs(Math.atan2(v - R.v, u - R.u)) > 2.4 ? 'curtain' : 'rotunda';
  if (v < -15 && u > -33 && u < 2.5) return 'glass';
  if (inPlan(TELUS, u, v + 1.2) || inPlan(TELUS, u + 1.2, v + 1.2) || inPlan(TELUS, u - 1.2, v + 1.2)) return 'telus';
  if (inPlan(CINEMA, u - 0.6, v + 0.6) || inPlan(CINEMA, u + 0.6, v - 0.6)) return 'cinema';
  return 'concrete';
}

/** Builders in plan coordinates over a Room. Lengths along a box's w run along plan angle ang (from +u toward +v). */
export class Plan {
  constructor(room) {
    this.room = room;
    const o = room.local(...plan(0, 0)), eu = room.local(...plan(1, 0)), ev = room.local(...plan(0, 1));
    this.o = o;
    this.eu = [eu[0] - o[0], eu[1] - o[1]];
    this.ev = [ev[0] - o[0], ev[1] - o[1]];
  }

  p(u, v) {
    return [this.o[0] + this.eu[0] * u + this.ev[0] * v, this.o[1] + this.eu[1] * u + this.ev[1] * v];
  }

  /** The local rot of a box whose w runs along plan angle ang. */
  rot(ang = 0) {
    const c = Math.cos(ang), s = Math.sin(ang), ds = this.eu[0] * c + this.ev[0] * s, dt = this.eu[1] * c + this.ev[1] * s;
    return Math.atan2(-dt, ds);
  }

  ring(pts) {
    return pts.flatMap(([u, v]) => this.p(u, v));
  }

  box(u, v, y, w, h, d, color, { ang = 0, ...o } = {}) {
    const [s, t] = this.p(u, v);
    this.room.box(s, t, y, w, h, d, color, { rot: this.rot(ang), ...o });
  }

  /** A box from plan point a to b, thick across, from y0 to y1 (centred on the line, or offset across by off). */
  seg([u0, v0], [u1, v1], y0, y1, thick, color, { off = 0, ext = 0, ...o } = {}) {
    const len = Math.hypot(u1 - u0, v1 - v0);
    if (len < 0.02 || y1 - y0 < 0.01) return;
    const ang = Math.atan2(v1 - v0, u1 - u0), nu = -(v1 - v0) / len, nv = (u1 - u0) / len;
    this.box((u0 + u1) / 2 + nu * off, (v0 + v1) / 2 + nv * off, y0, len + ext, y1 - y0, thick, color, { ang, ...o });
  }

  /** A wall along plan polyline pts from y0 to y1, solid below the roof; above the roof its pieces are `above` parts.
   *  open: plan rects [u0, u1, v0, v1] where no wall stands from y0 to the opening's head (door: 2.6 m). */
  *wall(pts, y0, y1, { thick = 0.3, color = C.concrete, open = [], head = 2.6, off = 0 } = {}) {
    const roof = this.room.H;
    for (let i = 0; i + 1 < pts.length; i++) {
      if (i % 8 === 7) yield;
      const a = pts[i], b = pts[i + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const gap = open.find(([u0, u1, v0, v1]) => m[0] >= u0 && m[0] <= u1 && m[1] >= v0 && m[1] <= v1);
      const lo = gap ? Math.min(y1, y0 + head) : y0, k = { off, ext: thick * 0.6 };
      if (lo < roof) this.seg(a, b, lo, Math.min(y1, roof), thick, color, { ...k, solid: !gap || lo > y0 });
      if (y1 > roof) this.seg(a, b, Math.max(lo, roof), y1, thick, color, { ...k, above: true, solid: false });
    }
  }

  slab(level, pts, o = {}) {
    this.room.slab(level, null, { ...o, poly: this.ring(pts) });
  }

  /** A flat polygon face (a carpet, a painted floor, a ceiling when down) at y, drawn only. */
  face(pts, y, color, { down = false, above = false } = {}) {
    const R = this.room, loc = pts.map(([u, v]) => this.p(u, v));
    const make = R.add(() => {
      const shape = new THREE.Shape(loc.map(([s, t]) => new THREE.Vector2(s, down ? t : -t)));
      return new THREE.ShapeGeometry(shape).rotateX(down ? Math.PI / 2 : -Math.PI / 2);
    }, color, 0, y, 0);
    if (above && make) R.free.add(make);
  }

  cyl(u, v, y, r, h, color, o = {}) {
    const [s, t] = this.p(u, v);
    const roof = this.room.H;
    if (y + h <= roof + 0.01 || o.above === false) return this.room.cyl(s, t, y, r, h, color, o);
    if (y < roof) this.room.cyl(s, t, y, r, roof - 0.03 - y, color, o);
    const make = this.room.add(() => new THREE.CylinderGeometry(r, r, y + h - Math.max(y, roof - 0.03), o.seg || 12), color, s, (y + h + Math.max(y, roof - 0.03)) / 2, t, 0, o.mat || 'paint');
    if (make) this.room.free.add(make);
  }

  /** A prop at plan (u, v); face: the plan angle its front (+z) turns to, else ang for its +x. */
  prop(kind, u, v, level, { ang = 0, face = null, y = 0, ...o } = {}) {
    const [s, t] = this.p(u, v);
    this.room.prop(kind, s, t, level, { rot: this.rot(face == null ? ang : face - Math.PI / 2), y, ...o });
  }

  label(level, u, v, name, r = 3) {
    const [s, t] = this.p(u, v);
    this.room.label(level, [s - r, s + r, t - r / 3, t + r / 3], name);
  }

  door(u, v, o = {}) {
    const [s, t] = this.p(u, v);
    return this.room.door(s, t, o);
  }

  lift(u, v, ang, levels) {
    const [s, t] = this.p(u, v);
    this.room.lift(s, t, { rot: this.rot(ang), levels });
  }

  light(u, v, level, o = {}) {
    const [s, t] = this.p(u, v);
    this.room.light(s, t, level, o);
  }

  spot(kind, u, v, level, ang = 0) {
    const [s, t] = this.p(u, v);
    this.room.spot(kind, s, t, level, { heading: -this.rot(ang) });
  }

  /** A straight stair of solid steps from plan point a (at y0) to b (at y1), w wide, with a steel guard on open sides. */
  *flight([u0, v0], [u1, v1], y0, y1, w, { color = C.darkConc, nose = C.rail, rails = [-1, 1] } = {}) {
    const len = Math.hypot(u1 - u0, v1 - v0), n = Math.max(2, Math.round((y1 - y0) / 0.18)), ang = Math.atan2(v1 - v0, u1 - u0);
    const du = (u1 - u0) / len, dv = (v1 - v0) / len, run = len / n;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) * run, top = y0 + ((y1 - y0) * (i + 1)) / n;
      this.box(u0 + du * f, v0 + dv * f, y0, run + 0.01, top - y0, w, color, { ang, solid: true });
      this.box(u0 + du * (f + run / 2 - 0.03), v0 + dv * (f + run / 2 - 0.03), top - 0.04, 0.06, 0.05, w + 0.01, nose, { ang, solid: false });
      if (i % 4 === 3) yield;
    }
    for (const side of rails) {
      yield;
      const ou = -dv * side * (w / 2 - 0.03), ov = du * side * (w / 2 - 0.03), rise = Math.atan2(y1 - y0, len);
      for (let i = 1; i < n; i += 3) {
        const f = (i + 0.5) * run, top = y0 + ((y1 - y0) * (i + 1)) / n;
        this.box(u0 + du * f + ou, v0 + dv * f + ov, top, 0.04, 0.95, 0.04, C.rail, { solid: false });
      }
      const [s0, t0] = this.p(u0 + ou, v0 + ov), [s1, t1] = this.p(u1 + ou, v1 + ov);
      const R = this.room, l = Math.hypot(len, y1 - y0);
      R.add(() => new THREE.BoxGeometry(l, 0.05, 0.06).rotateZ(rise), C.maple, (s0 + s1) / 2, (y0 + y1) / 2 + 0.95, (t0 + t1) / 2, this.rot(ang));
    }
  }
}

/** The Telus block's ring and the drum's outline as plan points, shared by the layout files. */
export const DRUM = oval(CHAN.drum, 96);
export const HOUSE = oval(CHAN.house, 96);
export const TELUS = telusRing(20);
export const ROT = CHAN.rotunda;

/** The Royal Bank Cinema's wing (the OSM outline's east block): screen end at 23-24, its back toward the plaza. */
export const CINEMA = [[28.4, 10.1], [25.7, 27.3], [35.9, 29.3], [43.9, 7.0]];

const DRUM_GRID = { 1: arc(CHAN.drum, Math.PI, 0, 48), [-1]: arc(CHAN.drum, Math.PI, Math.PI * 2, 48) };

/** The drum outline's vertices on side sign (the ones every slab along it shares) from u0 to u1, by rising u. */
export function drumRun(sign, u0, u1) {
  return DRUM_GRID[sign].filter(([u]) => u >= u0 - 1e-9 && u <= u1 + 1e-9);
}

/** The drum vertex on side sign nearest u. */
export function drumAt(sign, u) {
  return DRUM_GRID[sign].reduce((a, b) => (Math.abs(b[0] - u) < Math.abs(a[0] - u) ? b : a));
}

/** Where the lobby's Level 2 meets back of house's: from the drum to the Telus block's south corner. */
export const SEAM = [drumAt(-1, 20), telusAt(CHAN.telus.d[1], CHAN.telus.n[1])];
/** And on the Crescent Road side, from the drum out past the outline's corner at the Royal Bank Plaza. */
export const SEAM_E = [drumAt(1, 20), [21.2, 14]];

/** Plan points from a to b about step apart (so a wall's openings can fall on its pieces). */
export function line(a, b, step = 0.5) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
}

/** Declare level open (Room.void) over the local cells, cell metres square and merged in runs along s, whose corners
 *  and centre all pass open(u, v) in plan: a double-height space, a stairwell, the concert hall's volume. */
export function* voids(P, level, open, cell = 0.5) {
  const R = P.room, r = R.ring, ss = r.filter((_, i) => i % 2 === 0), ts = r.filter((_, i) => i % 2 === 1);
  const uv = (s, t) => toPlan(...R.at(s, t)), ok = (s, t) => open(...uv(s, t));
  const s0 = Math.floor(Math.min(...ss)), s1 = Math.max(...ss), t0 = Math.floor(Math.min(...ts)), t1 = Math.max(...ts);
  const cols = [];
  for (let s = s0; s < s1 + cell; s += cell) cols.push(s);
  const n = cols.length;
  cols.push(cols[n - 1] + cell);
  let lo = [], hi = [];
  const corner = (row, i, t) => row[i] ?? (row[i] = ok(cols[i], t));
  for (let t = t0; t < t1; t += cell) {
    let run = null;
    for (let i = 0; i < n; i++) {
      const s = cols[i], yes = s < s1 && corner(lo, i, t) && corner(lo, i + 1, t) && corner(hi, i, t + cell) && corner(hi, i + 1, t + cell) && ok(s + cell / 2, t + cell / 2);
      if (yes && run) run[1] = s + cell;
      else if (yes) run = [s, s + cell, t, t + cell];
      else if (run) { R.void(level, run); run = null; }
    }
    [lo, hi] = [hi, []];
    yield;
  }
}

/** The footprint as plan points (from the room's ring). */
export function outline(P) {
  const out = [], r = P.room.ring;
  for (let i = 0; i < r.length; i += 2) out.push(toPlan(...P.room.at(r[i], r[i + 1])));
  return out;
}

/** The plan polygon pts (cut along v = 0 on the drum's side sign) with the drum's half replacing its chord. */
function minusDrum(pts, sign) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (Math.abs(a[1]) > 1e-6 || Math.abs(b[1]) > 1e-6 || Math.min(a[0], b[0]) > -CHAN.drum[0] || Math.max(a[0], b[0]) < CHAN.drum[0]) continue;
    let half = arc(CHAN.drum, Math.PI, sign > 0 ? 0 : Math.PI * 2, 48);
    if (a[0] > b[0]) half = half.reverse();
    return [...pts.slice(0, i + 1), ...half, ...pts.slice(i + 1)];
  }
  return pts;
}

/** The low roof's pieces round the drum as [plan polygon, ceiling colour]: the Rotunda's foyer under its star ceiling
 *  and its rooms, then each side of the drum (the Crescent Road side's ochre soffits, the lobby's plum deck). */
export function roofs(P) {
  const ring = outline(P), cut = -38.9, rot = cutPlan(ring, 1, 0, cut), rest = cutPlan(ring, -1, 0, -cut);
  const se = minusDrum(cutPlan(rest, 0, -1, 0), 1), east = cutPlan(se, -1, 0, -25), [a, b] = [CINEMA[0], CINEMA[3]];
  const nu = b[1] - a[1], nv = a[0] - b[0], k = nu * a[0] + nv * a[1], side = nu * CINEMA[1][0] + nv * CINEMA[1][1] > k ? 1 : -1;
  return [
    [cutPlan(rot, 0, 1, 1.5), C.starry],
    [cutPlan(rot, 0, -1, -1.5), C.ochre],
    [cutPlan(se, 1, 0, 25), C.ochre],
    [cutPlan(east, side * nu, side * nv, side * k), C.plum],
    [cutPlan(east, -side * nu, -side * nv, -side * k), C.ceiling],
    [minusDrum(cutPlan(rest, 0, 1, 0), -1), C.plum],
  ];
}
