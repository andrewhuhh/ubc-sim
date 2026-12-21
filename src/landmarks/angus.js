import * as THREE from 'three';
import { baseOf, heightAt, GROUND } from '../world/terrain.js';
import { ARCH, POST, colliders } from '../world/colliders.js';
import { Acc, TRIM_ATTRS, UP, DOWN, fillRing, geometryFrom, normalOf, rng, toRing } from '../buildings/buildkit.js';
import { gisDoors } from '../buildings/doors.js';
import { skinnedMaterial } from '../buildings/materials.js';
import { SKIN } from '../buildings/materialdata.js';
import { joinRings } from '../interiors/clip.js';
import { QUALITY } from '../core/quality.js';
import { artCanvas, uploadOnce } from '../render/canvasart.js';
import { addEmitter } from '../render/emitters.js';
import { withGlass } from '../render/glass.js';
import { ANGUS, LAM, at, local, world } from './angusdata.js';

// Henry Angus Building with the David Lam Centre, on the plan in angusdata.js. Facades from photographs: Main Mall, the
// University Boulevard corner, the lane and the tower (Acton Ostry Architects' project photographs), the colonnade, the
// canopy and the sign wall as they stand today (UBC Campus + Community Planning's 2024 site pictures), and the glass
// octagon with the brick front (Wikimedia Commons, 5650669904), checked against DP13033's elevations.
const GROUP = 'landmark:angus';
const H = ANGUS.h, L = ANGUS.levels;
const C = Object.fromEntries(Object.entries({
  white: '#eceae3', frame: '#d5dadb', soffit: '#dcdad3', concrete: '#c0bcae', rough: '#a59d8c', plinth: '#b4b0a6',
  roof: '#b9bab6', louvre: '#9a958b', dark: '#2a3238', panel: '#b3c2c4', vent: '#4b4a5a', metal: '#a4abac',
  sky: '#8aaeb6', haze: '#a4c4c4', deep: '#527079', teal: '#9fcbc6', blue: '#3191c4', green: '#2c8a52', lime: '#b7cd2c', frost: '#c3d6d6', aqua: '#6fa9a6',
  brick: '#a2928a', course: '#8d7d75', bronze: '#57504c', smoke: '#2e4a55', octagon: '#3b6872', ink: '#1f2b31', block: '#c3c8c0', hedge: '#5d7a35', wood: '#a06a3f',
}).map(([k, hex]) => [k, new THREE.Color(hex)]));

const near = (p, q) => p.length === q.length && p.every((v, i) => (i % 2 ? true : q.some((w, j) => j % 2 === 0 && Math.hypot(v - w, p[i + 1] - q[j + 1]) < 0.4)));
/** Ring q with the corners it shares with ring p (within a hand's breadth) moved onto them, so the parts of a record meet. */
const snap = (q, p) => q.flatMap((v, i) => {
  if (i % 2) return [];
  const j = p.findIndex((w, n) => n % 2 === 0 && Math.hypot(v - w, q[i + 1] - p[n + 1]) < 0.15);
  return j < 0 ? [v, q[i + 1]] : [p[j], p[j + 1]];
});
const flatLocal = (p) => p.flatMap((v, i) => (i % 2 ? [] : local(v, p[i + 1])));

/**
 * Splits the two OSM records into the parts that stand at different heights: the bar's ground floor keeps its id and
 * interior, joined by the storeys over the colonnade (wings), the tower stands on its roof, and the Lam Centre's
 * brick block's upper floors stand on its ground floor, which keeps the record, beside the glass octagon OSM leaves out. Null (the generic shells
 * stay) when the data no longer has the outlines the plan was drawn on.
 */
export function prepareAngus(data, ground = heightAt, base = baseOf) {
  const b = data.buildings.find((r) => r.id === ANGUS.id && r.n === ANGUS.name), lam = data.buildings.find((r) => r.id === ANGUS.lam && !r.n);
  if (!b || !lam || !near(flatLocal(b.p), ANGUS.ring) || !near(flatLocal(lam.p), LAM.ring)) return null;
  const [main, side] = gisDoors(b) || [], [front, north] = gisDoors(lam) || [];
  if (!main || !front) return null;
  const y = ground(main.x + main.nx * 0.7, main.z + main.nz * 0.7) + GROUND;
  const outline = new Map([b, lam].map((r) => [r, r.p]));
  const part = (of, n, ring, lo, hi, o = {}) => {
    const by = base(of), r = { id: of.id * 10 + n, p: snap(world(ring), outline.get(of)), y: by, H: y + hi - by, skip: true, ...o };
    if (lo != null) r.m = y + lo - by;
    data.buildings.push(r);
    return r;
  };
  const y0 = base(b), y1 = base(lam);
  const wings = [part(b, 1, ANGUS.bay, null, H.roof, { wingOf: b }), part(b, 2, ANGUS.over, H.soffit, H.roof, { wingOf: b }), part(b, 3, ANGUS.end, H.upper, H.roof, { wingOf: b })];
  Object.assign(b, { y: y0, H: y + H.roof - y0, shell: true, seamless: true, frame: ANGUS.frame, door: y, wings, ip: joinRings(b.p, ...wings.map((w) => w.p)), lh: y + H.parapet + 3 - y0 });
  part(b, 4, ANGUS.tower, H.roof, H.tower);
  Object.assign(lam, { y: y1, H: y + LAM.h.hall - y1, lh: y + LAM.h.ridge + 3 - y1, shell: true });
  part(lam, 1, LAM.block, LAM.h.hall, LAM.h.brick);
  part(lam, 2, octagon(0), null, LAM.h.octagon);
  part(lam, 3, LAM.attic, LAM.h.brick, LAM.h.roof);
  part(lam, 4, LAM.link, LAM.h.brick, LAM.h.roof);
  return { y, main, side, front, north, ground };
}

/** The octagon's local ring, its walls set out by grow. */
function octagon(grow) {
  const { s, t, r } = LAM.octagon, R = (r + grow) / Math.cos(Math.PI / 8);
  return Array.from({ length: 8 }, (_, i) => (i + 0.5) * (Math.PI / 4)).flatMap((a) => [s + R * Math.cos(a), t + R * Math.sin(a)]);
}

/** A wall from local (s0, t0) to (s1, t1), its outside to the side (t1 - t0, s0 - s1): P(u, h, d) is u along it, h over Level 1, d out. */
function wall(y, s0, t0, s1, t1) {
  const [x0, z0] = at(s0, t0), [x1, z1] = at(s1, t1), len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, nx = uz, nz = -ux;
  return { len, ux, uz, n: [nx, 0, nz], y, P: (u, h, d) => [x0 + ux * u + nx * d, y + h, z0 + uz * u + nz * d] };
}

/** The mesh batches and the few shapes everything here is made of. */
class Kit {
  constructor() {
    this.solid = new Acc({ ...TRIM_ATTRS, aSkin: 1 });
    this.glass = new Acc(TRIM_ATTRS);
    this.pane = new Acc(TRIM_ATTRS);
    this.fine = QUALITY.level > 0;
    this.rand = rng(9162);
  }

  face(w, c, l, r, lo, hi, d = 0, skin = null) {
    if (r - l < 0.01 || hi - lo < 0.01) return;
    this.solid.ex = [skin ? SKIN[skin] : 0];
    this.solid.quad(w.P(l, lo, d), w.P(r, lo, d), w.P(r, hi, d), w.P(l, hi, d), w.n, c);
  }

  /** A pane: lit ones glow after dark. */
  pan(w, c, l, r, lo, hi, d = 0, lit = false) {
    (lit ? this.glass : this.pane).quad(w.P(l, lo, d), w.P(r, lo, d), w.P(r, hi, d), w.P(l, hi, d), w.n, c);
  }

  flat(w, c, l, r, h, d0, d1, n = UP, skin = null) {
    this.solid.ex = [skin ? SKIN[skin] : 0];
    this.solid.quad(w.P(l, h, d0), w.P(r, h, d0), w.P(r, h, d1), w.P(l, h, d1), n, c);
  }

  /** The side of something standing out from the wall at u, facing dir along it. */
  side(w, c, u, lo, hi, d0, d1, dir, skin = null) {
    this.solid.ex = [skin ? SKIN[skin] : 0];
    this.solid.quad(w.P(u, lo, d0), w.P(u, lo, d1), w.P(u, hi, d1), w.P(u, hi, d0), [w.ux * dir, 0, w.uz * dir], c);
  }

  /** A block standing out from the wall, without its back. */
  bar(w, c, l, r, lo, hi, d0, d1, skin = null) {
    this.face(w, c, l, r, lo, hi, d1, skin);
    for (const [u, dir] of [[l, -1], [r, 1]]) this.side(w, c, u, lo, hi, d0, d1, dir, skin);
    this.flat(w, c, l, r, hi, d0, d1, UP, skin);
    this.flat(w, c, l, r, lo, d0, d1, DOWN, skin);
  }

  /** An upright fin; only its face on the lowest tier. */
  fin(w, c, u, lo, hi, width, d) {
    this.face(w, c, u - width / 2, u + width / 2, lo, hi, d);
    if (this.fine && d > 0.09) for (const dir of [-1, 1]) this.side(w, c, u + (dir * width) / 2, lo, hi, 0, d, dir);
  }

  /** A flat polygon (a flat local ring) h over Level 1. */
  plate(y, ring, h, c, n = UP, skin = null) {
    this.solid.ex = [skin ? SKIN[skin] : 0];
    fillRing(this.solid, toRing(world(ring)), [], y + h, c, n);
  }

  /** A free-standing box on local axes, solid when collide is a collider flag. */
  box(y, s0, s1, t0, t1, lo, hi, c, { skin = null, collide = null, under = false } = {}) {
    const sides = [[s0, t0, s1, t0], [s1, t0, s1, t1], [s1, t1, s0, t1], [s0, t1, s0, t0]];
    for (const q of sides) {
      const w = wall(y, ...q);
      this.face(w, c, 0, w.len, lo, hi, 0, skin);
    }
    const w = wall(y, s0, t0, s1, t0);
    this.flat(w, c, 0, s1 - s0, hi, 0, t0 - t1, UP, skin);
    if (under) this.flat(w, c, 0, s1 - s0, lo, 0, t0 - t1, DOWN, skin);
    if (collide == null) return;
    const [x, z] = at((s0 + s1) / 2, (t0 + t1) / 2);
    colliders.obb(x, z, w.ux, w.uz, (s1 - s0) / 2, (t1 - t0) / 2, y + lo, y + hi, collide, GROUP);
  }

  tint(c, k = 0.12) {
    return c.clone().multiplyScalar(1 - k / 2 + this.rand() * k);
  }
}

/** The floors a glazed wall spans, from level i to the roof. */
const rows = (i) => L.slice(i).map((lo, k, a) => [lo, a[k + 1] ?? H.roof]);

/** The white slab edge under a glazed wall, its lip out past the glass. */
function band(k, w, l, r, lo, hi, d = 0.24) {
  k.bar(w, C.white, l, r, lo, hi, 0, d);
}

/** The white roof edge over a wall, and the parapet's inside. */
function parapet(k, w, l = 0, r = w.len, d = 0.3) {
  k.bar(w, C.white, l, r, H.roof - 0.15, H.parapet, -0.3, d);
  const back = { ...w, n: w.n.map((v) => -v) };
  k.face(back, C.plinth, l, r, H.roof, H.parapet, -0.3);
}

/**
 * The blocks' curtain wall (McPhee South and North): metre-wide panes from floor to floor, clear ones in pairs between
 * blue, green and white glass, the colours running up through the floors with a few that skip one.
 */
const STRIPES = ['sky', 'haze', 'green', 'blue', 'sky', 'haze', 'blue', 'sky', 'green', 'haze', 'sky', 'blue', 'green', 'frost', 'sky', 'haze'];
function stripes(k, w, l, r, floors, shift = 0) {
  const n = Math.max(1, Math.round((r - l) / 1.12)), bay = (r - l) / n;
  for (const [f, [lo, hi]] of floors.entries()) {
    for (let i = 0; i < n; i++) {
      let key = STRIPES[(i + shift) % STRIPES.length];
      if ((i * 5 + f * 3 + shift) % 11 === 0) key = STRIPES[(i + shift + 1) % STRIPES.length];
      const clear = key === 'sky' || key === 'haze';
      k.pan(w, k.tint(C[key]), l + i * bay, l + (i + 1) * bay, lo, hi, 0, clear && (i * 3 + f * 5) % 7 < 4);
    }
    k.bar(w, C.frame, l, r, hi - 0.09, hi + 0.05, 0, 0.1);
    k.face(w, C.teal, l, r, hi - 0.5, hi - 0.09, 0.02);
  }
  for (let i = 0; i <= n; i++) k.fin(w, C.frame, l + i * bay, floors[0][0], floors.at(-1)[1], 0.06, 0.1);
}

/**
 * The Classroom Block's double skin over the colonnade: clear glass in 1.4 m bays with a tall frosted or coloured fin
 * standing behind each half, white and blue at the University Boulevard end, lime through the middle, teal to the north.
 */
function finned(k, w, l, r, floors) {
  const n = Math.round((r - l) / 1.42), bay = (r - l) / n;
  for (const [f, [lo, hi]] of floors.entries()) {
    const top = hi - 0.5;
    for (let i = 0; i < n; i++) {
      const u = l + i * bay, v = i / n, roll = k.rand();
      const fin = v < 0.2 ? (roll < 0.6 ? C.aqua : roll < 0.8 ? C.frost : C.lime) : v < 0.72 ? (roll < 0.8 ? C.lime : roll < 0.9 ? C.frost : C.aqua) : roll < 0.7 ? C.frost : roll < 0.9 ? C.haze : C.blue;
      const lit = (i * 3 + f * 5) % 8 < 4, back = roll < 0.5 ? C.sky : C.deep;
      k.pan(w, k.tint(back), u, u + bay * 0.42, lo, top, 0, lit);
      k.pan(w, k.tint(fin), u + bay * 0.42, u + bay * 0.66, lo, top);
      k.pan(w, k.tint(k.fine ? C.deep : back), u + bay * 0.66, u + bay, lo, top, 0, lit);
      if (k.fine) k.face(w, C.haze, u + bay * 0.66, u + bay * 0.7, lo, top, 0.01);
    }
    k.pan(w, C.teal, l, r, top, hi);
    k.bar(w, C.frame, l, r, hi - 0.05, hi + 0.05, 0, 0.09);
  }
  for (let i = 0; i <= n; i++) k.fin(w, C.frame, l + i * bay, floors[0][0], floors.at(-1)[1], 0.055, 0.1);
}

/** The lane sides: floor-high panels in no strict order, teal glass, clear glass, pale metal and dark louvres. */
function lane(k, w, floors, foot) {
  const n = Math.max(1, Math.round(w.len / 1.25)), bay = w.len / n;
  k.face(w, C.plinth, 0, w.len, foot, floors[0][0], 0, 'concrete-board');
  for (const [f, [lo, hi]] of floors.entries()) {
    for (let i = 0; i < n; i++) {
      const roll = k.rand(), l = i * bay, r = l + bay;
      if (roll < 0.34) k.face(w, C.panel, l, r, lo, hi, 0, 'metal-panel');
      else if (roll < 0.42) k.face(w, C.vent, l, r, lo, hi);
      else k.pan(w, k.tint(roll < 0.7 ? C.aqua : roll < 0.86 ? C.sky : C.teal), l, r, lo, hi, 0, roll > 0.7 && (i + f) % 2 === 0);
    }
    k.face(w, C.frame, 0, w.len, hi - 0.07, hi + 0.05, 0.05);
  }
  for (let i = 1; i < n; i++) k.face(w, C.frame, i * bay - 0.025, i * bay + 0.025, floors[0][0], floors.at(-1)[1], 0.04);
}

/** Board-marked concrete with one column of windows. */
function blank(k, w, foot, hi, window = null) {
  k.face(w, C.concrete, 0, w.len, foot, hi, 0, 'concrete-board');
  if (window == null) return;
  for (const [lo, top] of rows(1)) if (top <= hi + 0.1) k.pan(w, C.smoke, window, window + 1.6, lo + 0.9, top - 0.5, 0.03, true);
}

function doorway(k, w, u, width, height, h = 0) {
  const l = u - width / 2, r = u + width / 2;
  k.pan(w, C.ink, l, r, h, h + height, 0.05);
  for (const x of width > 1.5 ? [l, u, r] : [l, r]) k.bar(w, C.white, x - 0.05, x + 0.05, h, h + height, 0, 0.11);
  for (const y of [h, h + height - 0.1]) k.face(w, C.white, l, r, y, y + 0.1, 0.1);
}

/** A glazed shopfront between piers: dark panes, a transom and slim mullions. */
function storefront(k, w, l, r, lo, hi, lit = true, c = C.smoke) {
  k.pan(w, c, l, r, lo, hi, 0.01, lit);
  const n = Math.max(1, Math.round((r - l) / 1.5));
  for (let i = 0; i <= n; i++) k.fin(w, C.frame, l + ((r - l) * i) / n, lo, hi, 0.07, 0.08);
  for (const h of [lo, Math.min(lo + 2.45, hi - 0.4), hi - 0.07]) k.face(w, C.frame, l, r, h, h + 0.07, 0.08);
}

function mainMall(k, plan) {
  const { y, main, ground } = plan, face = ANGUS.face - 0.05, w = wall(y, -43.6, face, 50.6, face), u = (s) => s + 43.6;
  const up = rows(2);
  stripes(k, w, 1.2, u(-31.2), rows(1), 2);
  k.bar(w, C.white, 0, 1.2, -0.5, H.roof, -0.2, 0.12);
  finned(k, w, u(-31.2), u(35), up);
  stripes(k, w, u(35), u(47.8), up.slice(0, 1), 5);
  stripes(k, w, u(35), w.len, up.slice(1), 5);
  k.fin(w, C.white, u(-31.2), -0.5, H.roof, 0.34, 0.2);
  parapet(k, w);
  band(k, w, u(-31.2), u(47.8), H.soffit, L[2]);
  band(k, w, u(47.8), w.len, H.upper, L[3]);
  k.face(w, C.plinth, 1.2, u(-31.2), -0.5, 0, 0.02);

  // The glazed bay beside McPhee North, flush with the storeys over it.
  k.face(w, C.white, u(-31), u(-26.8), -0.5, H.soffit, 0, 'concrete-precast');
  k.face(w, C.plinth, u(-26.8), u(-21), -0.5, 0.35, 0, 'concrete-board');
  storefront(k, w, u(-26.8), u(-21), 0.35, H.soffit - 0.25, true, C.aqua);
  k.face(w, C.white, u(-26.8), u(-21), H.soffit - 0.25, H.soffit, 0.03);
  const end = wall(y, -21, face, -21, ANGUS.wall);
  storefront(k, end, 0.3, end.len, 0.35, H.soffit, true, C.aqua);
  k.face(end, C.white, 0, 0.3, -0.5, H.soffit);
  k.face(end, C.plinth, 0.3, end.len, -0.5, 0.35);

  // The ground floor behind the colonnade: exposed-aggregate walls between runs of glass.
  const g = wall(y, -21, ANGUS.wall, 46.2, ANGUS.wall), v = (s) => s + 21, door = local(main.x, main.z)[0];
  const runs = [[-11, -8], [8.5, 11.8], [41.5, 46.2]];
  let from = -21;
  for (const [a, b] of runs) {
    storefront(k, g, v(from), v(a), 0, H.soffit - 0.2);
    k.face(g, C.dark, v(from), v(a), H.soffit - 0.2, H.soffit, 0.02);
    k.face(g, C.plinth, v(from), v(a), -0.5, 0);
    k.face(g, C.rough, v(a), v(b), -0.5, H.soffit, 0.06, 'concrete-precast');
    from = b;
  }
  doorway(k, g, v(door), 2, 2.5);
  k.plate(y, [...ANGUS.over.slice(0, 2), -21, face - 0.2, 47.8, face - 0.2, ...ANGUS.over.slice(6)], H.soffit, C.soffit, DOWN);
  for (let i = -8; i < 8; i++) {
    const s = 13.2 + i * 4.2;
    k.box(y, s - 0.26, s + 0.26, -28.9, -28.38, ground(...at(s, -28.6)) - y - 0.2, H.soffit, C.white, { collide: POST });
  }
  canopy(k, y, ground);
  planting(k, y, ground);
  for (const s of [-15, 0, 15.3, 32]) {
    const [x, z] = at(s, -26.4);
    addEmitter({ x, y: y + H.soffit - 0.25, z, color: '#ffe3bd', power: 0.6, range: 9, rank: 2 });
  }
}

/** The glass canopy over the cafe terrace: a white steel frame on five posts, reaching out from the slab edge. */
function canopy(k, y, ground) {
  const s0 = -9, s1 = 8.4, t0 = -32.2, t1 = ANGUS.face - 0.3, hi = 3.95, lo = 3.68;
  k.box(y, s0, s1, t0, t0 + 0.14, lo, hi, C.white, { under: true });
  for (let i = 0; i <= 12; i++) {
    const s = s0 + ((s1 - s0 - 0.12) * i) / 12;
    k.box(y, s, s + 0.12, t0 + 0.14, t1, i % 12 ? lo + 0.08 : lo, hi - 0.03, C.white, { under: true });
  }
  const w = wall(y, s0, t0, s1, t0);
  for (const [n, h] of [[UP, hi - 0.02], [DOWN, hi - 0.04]]) k.pane.quad(w.P(0, h, 0), w.P(s1 - s0, h, 0), w.P(s1 - s0, h, t0 - t1), w.P(0, h, t0 - t1), n, C.frost);
  for (let i = 0; i < 5; i++) {
    const s = s0 + 0.5 + (i * (s1 - s0 - 1)) / 4;
    k.box(y, s - 0.07, s + 0.07, t0, t0 + 0.14, ground(...at(s, t0)) - y - 0.1, lo, C.white, { collide: POST });
  }
  const [x, z] = at((s0 + s1) / 2, (t0 + t1) / 2);
  colliders.obb(x, z, w.ux, w.uz, (s1 - s0) / 2, (t1 - t0) / 2, y + lo, y + hi, ARCH, GROUP);
}

/** Clipped hedges in low concrete planters, a timber bench along the terrace's, and the sign wall before McPhee North. */
function planting(k, y, ground) {
  for (const [s0, s1, t0, t1, bench] of [[-9, 8.4, -34.1, -32.9, true], [-41, -26.8, -32.4, -31.2, false], [36.8, 46.6, -31.7, -30.3, false]]) {
    const n = Math.ceil((s1 - s0) / 6);
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, g = ground(...at((a + b) / 2, (t0 + t1) / 2)) + GROUND - y;
      k.box(y, a, b, t0, t1, g - 0.4, g + 0.45, C.plinth, { skin: 'concrete-board', collide: ARCH });
      k.box(y, a + (i ? 0 : 0.18), b - (i < n - 1 ? 0 : 0.18), t0 + 0.18, t1 - 0.18, g + 0.45, g + 1.15, k.tint(C.hedge, 0.2), { collide: POST });
      if (bench) k.box(y, a + 0.1, b - 0.1, t0 - 0.42, t0, g + 0.36, g + 0.45, C.wood, { under: true, collide: ARCH });
    }
  }
  const g = ground(...at(-35.8, -30.6)) + GROUND - y;
  k.box(y, -40.4, -31.6, -30.9, -30.45, g - 0.4, g + 1.95, C.plinth, { skin: 'concrete-board', collide: ARCH });
}

/** The University Boulevard end: each pair of storeys oversails the one below. */
function boulevard(k, plan) {
  const { y } = plan, face = ANGUS.face - 0.05;
  const top = wall(y, 50.65, face, 50.65, -4.6), mid = wall(y, 47.85, face, 47.85, -4.6), low = wall(y, 46.2, -23.6, 45.9, -4.6);
  stripes(k, top, 0, top.len, rows(3), 1);
  band(k, top, -0.2, top.len, H.upper, L[3]);
  parapet(k, top);
  stripes(k, mid, 0, mid.len, [[L[2], H.upper]], 9);
  band(k, mid, -0.2, mid.len, H.soffit, L[2]);
  k.plate(y, [47.8, face - 0.2, 50.85, face - 0.2, 50.85, -4.6, 47.8, -4.6], H.upper, C.soffit, DOWN);
  k.face(low, C.concrete, 0, low.len, -1.6, H.soffit, 0, 'concrete-board');
  for (const l of [2.6, 10.6]) {
    storefront(k, low, l, l + 5.8, 0.9, 3.1, true, C.haze);
    for (const x of [l - 0.45, l + 5.8]) k.bar(low, C.concrete, x, x + 0.45, -1.6, H.soffit, 0, 0.4, 'concrete-board');
  }
  // The back of the corner, beside the tower.
  const back = wall(y, 50.6, -4.6, 40.1, -4.6);
  k.face(back, C.concrete, 0, 2.8, H.upper, H.roof, 0, 'concrete-board');
  k.face(back, C.concrete, 2.8, 4.7, H.soffit, H.roof, 0, 'concrete-board');
  parapet(k, back);
  const rear = wall(y, 45.9, -4.6, 40.1, -3.7);
  k.face(rear, C.concrete, 0, rear.len, -1.8, H.roof, 0, 'concrete-board');
  for (const [lo, hi] of rows(2)) storefront(k, rear, 1, rear.len - 0.8, lo + 0.9, hi - 0.4, true, C.haze);
}

/** The nine-storey office tower: white precast grids on its long sides, board-marked concrete ends, a glass top floor. */
function tower(k, plan) {
  const { y, side, ground } = plan, r = ANGUS.tower, n = 7, first = L[2], glass = 25, storey = (glass - first) / n;
  const sides = [wall(y, r[6], r[7], r[4], r[5]), wall(y, r[2], r[3], r[0], r[1])];
  // What stands out from the tower's outline over a walker's head, for a climber to meet.
  const hold = (w, l, r, lo, hi, d) => {
    const [x, , z] = w.P((l + r) / 2, 0, d / 2);
    colliders.obb(x, z, w.ux, w.uz, (r - l) / 2, d / 2, y + lo, y + hi, ARCH, GROUP);
  };
  for (const w of sides) {
    hold(w, 0, w.len, first - 0.7, glass, 0.34);
    const foot = -3.4, bays = Math.round(w.len / 1.07), bay = w.len / bays;
    k.face(w, C.plinth, 0, w.len, foot, 0.2, 0, 'concrete-board');
    storefront(k, w, 0, w.len, 0.2, first - 0.7);
    for (let i = 0; i < n; i++) {
      const lo = first + i * storey;
      for (let j = 0; j < bays; j += 5) k.pan(w, k.tint(C.deep, 0.2), j * bay, Math.min(bays, j + 5) * bay, lo, lo + storey, 0, (j / 5 + i * 2) % 3 === 0);
      band(k, w, 0, w.len, lo - 0.7, lo, 0.42);
    }
    band(k, w, 0, w.len, glass - 0.7, glass, 0.5);
    for (let j = 0; j <= bays; j++) k.fin(w, C.white, Math.min(w.len - 0.1, Math.max(0.1, j * bay)), first, glass - 0.7, 0.2, 0.34);
  }
  if (side) {
    const w = sides[0], [s, t] = local(side.x, side.z), u = Math.hypot(s - r[6], t - r[7]);
    k.bar(w, C.white, u - 0.85, u + 0.85, 0, 2.55, 0, 0.09);
    doorway(k, { ...w, P: (a, h, d) => w.P(a, h, d + 0.09) }, u, 1.2, 2.3);
  }
  const west = wall(y, r[4], r[5], r[2], r[3]), g = ground(...at(32, 29.5)) - y - 0.4;
  k.face(west, C.concrete, 0, west.len, g, glass, 0, 'concrete-board');
  for (const [l, r, d] of [[0, 6.2, 0.7], [11, west.len, 0.35]]) {
    k.bar(west, C.concrete, l, r, 3.2, glass - 0.4, 0, d, 'concrete-board');
    hold(west, l, r, 3.2, glass - 0.4, d);
  }
  for (let i = 0; i < n; i++) {
    const lo = first + i * storey;
    k.pan(west, C.ink, 9.5, 11, lo + 0.35, lo + storey, 0.02, i % 3 === 0);
    k.bar(west, C.white, 9.4, 11, lo - 0.05, lo + 0.35, 0, 0.3);
  }
  k.bar(west, C.white, 0, west.len, 2.6, 3.3, 0, 0.85);
  const mall = wall(y, r[0], r[1], r[6], r[7]);
  k.face(mall, C.concrete, 0, mall.len, H.roof, glass, 0, 'concrete-board');
  // The lift and stair shaft on the Mall side, standing out of the tower and over its roof.
  const shaft = { s0: 31.6, s1: 40.2, t0: -5.3, t1: 1.2 };
  k.box(y, shaft.s0, shaft.s1, shaft.t0, shaft.t1, H.roof, 31, C.concrete, { skin: 'concrete-board', collide: ARCH });
  // The top floor: teal glass behind fins, under a brow of louvres.
  for (const [w, lo, hi] of [[sides[0], shaft.t1 - r[7], sides[0].len], [sides[1], 0, sides[1].len], [west, 0, west.len], [mall, 0, shaft.s0 - r[0]]]) {
    const a = lo || -0.3, b = hi < w.len ? hi : hi + 0.3, bays = Math.round((hi - lo) / 1.6);
    band(k, w, a, b, glass - 0.35, glass, 0.55);
    k.pan(w, C.aqua, lo, hi, glass, H.tower, 0.1, true);
    for (let j = 0; j <= bays; j++) k.fin(w, C.teal, lo + ((hi - lo) * j) / bays, glass, H.tower, 0.09, 0.5);
    k.bar(w, C.teal, a, b, H.tower - 0.12, H.tower + 0.05, 0, 0.95);
  }
  k.plate(y, r, H.tower + 0.02, C.roof, UP, 'roof-membrane');
}

/** Every other side: the lane faces, the north block's concrete flank and the addition under its rolled metal roof. */
function backs(k, plan) {
  const { y, ground } = plan, r = ANGUS.ring, foot = (s, t) => Math.min(ground(...at(s, t)) - y, 0) - 0.5;
  const side = (i) => {
    const j = (i + 1) % (r.length / 2), [s0, t0, s1, t1] = [r[j * 2], r[j * 2 + 1], r[i * 2], r[i * 2 + 1]];
    return Object.assign(wall(y, s0, t0, s1, t1), { foot: Math.min(foot(s0, t0), foot(s1, t1)) });
  };
  for (const i of [0, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]) {
    const w = side(i), wide = w.len > 3;
    if (i === 9) blank(k, w, w.foot, H.roof, 8);
    else if (i >= 17) addition(k, w);
    else if (wide) lane(k, w, rows(1), w.foot);
    else k.face(w, C.panel, 0, w.len, w.foot, H.roof, 0, 'metal-panel');
    if (i < 17) parapet(k, w);
  }
  // The addition's roof, rolled down over its lane side.
  const [s0, s1, t1] = [-15.2, 18.2, 17.4], R = 3.2, n = k.fine ? 6 : 3, roll = (a) => [t1 - R + R * Math.sin(a), H.addition - R + R * Math.cos(a)];
  const q = (s, t, h) => { const [x, z] = at(s, t); return [x, y + h, z]; };
  k.solid.ex = [SKIN['metal-seam']];
  for (let i = 0; i < n; i++) {
    const [ta, ha] = roll((i / n) * (Math.PI / 2)), [tb, hb] = roll(((i + 1) / n) * (Math.PI / 2));
    const p = [q(s0, ta, ha), q(s1, ta, ha), q(s1, tb, hb), q(s0, tb, hb)], no = normalOf(p[0], p[1], p[2]);
    k.solid.quad(...p, no[1] < 0 ? no.map((v) => -v) : no, C.metal);
    for (const [s, dir] of [[s0, -1], [s1, 1]]) k.solid.tri(q(s, t1 - R, H.addition - R), q(s, ta, ha), q(s, tb, hb), [Math.cos(ANGUS.frame.a) * dir, 0, Math.sin(ANGUS.frame.a) * dir], C.metal);
  }
  k.plate(y, [s0, -3.9, s1, -3.9, s1, t1 - R, s0, t1 - R], H.addition, C.metal, UP, 'metal-seam');
  k.face(wall(y, s0, -3.9, s1, -3.9), C.metal, 0, s1 - s0, H.roof, H.addition, 0, 'metal-seam');
}

function addition(k, w) {
  const top = H.addition - 3.2, floors = rows(1).slice(0, 3);
  lane(k, w, floors, w.foot);
  k.face(w, C.metal, 0, w.len, L[4], top, 0, 'metal-seam');
  if (w.len > 30) return;
  // The flanks run up to the flat of the roof, short of where it rolls over.
  const rear = local(w.P(0, 0, 0)[0], w.P(0, 0, 0)[2])[1] > 0, [l, r] = rear ? [3.2, w.len] : [0, w.len - 3.2];
  k.face(w, C.metal, l, r, top, H.addition, 0, 'metal-seam');
}

/** The flat roof between the walls, with the louvred plant room along the Classroom Block. */
function roofs(k, { y }) {
  k.plate(y, [-43.6, -29.1, 50.6, -29.1, 50.6, -4.6, 40.1, -4.6, 40.1, -3.7, 18.3, -3.8, -15, -4, -19.4, -3.9, -19.4, 2.3, -23.1, 2.2, -23.2, 11, -31.6, 10.9, -31.7, 15, -44, 15], H.roof, C.roof, UP, 'roof-membrane');
  k.box(y, -11.9, 26.4, -21.9, -15.1, H.roof, 17, C.louvre, { skin: 'metal-seam' });
  k.box(y, -41, -34, -12, 3, H.roof, 17.4, C.louvre, { skin: 'metal-panel' });
}

/** A brick wall with punched windows three lights wide on its two upper floors, over whatever stands at its foot. */
function brick(k, w, windows, lo) {
  const top = LAM.h.brick, [a0, a1, b0, b1] = [6.05, 7.6, 9.65, 11.25], deep = 0.28;
  const put = (l, r, h0, h1, c = C.brick) => k.face(w, c, l, r, h0, h1, 0, 'brick-buff');
  put(0, w.len, lo, a0 - 0.5);
  put(0, w.len, a1, b0 - 0.5);
  put(0, w.len, b1, top);
  for (const h of [a0, b0]) put(0, w.len, h - 0.5, h, C.course);
  for (const [h0, h1] of [[a0, a1], [b0, b1]]) {
    let u = 0;
    for (const [i, [l, r]] of [...windows, [w.len, w.len]].entries()) {
      put(u, l, h0, h1);
      u = r;
      if (r - l < 0.1) continue;
      k.pan(w, k.tint(C.smoke, 0.3), l, r, h0, h1, -deep, (i + (h0 > 8)) % 3 === 0);
      if (!k.fine) continue;
      for (const [x, dir] of [[l, 1], [r, -1]]) k.side(w, C.course, x, h0, h1, -deep, 0, dir);
      k.flat(w, C.plinth, l, r, h0, -deep, 0);
      k.flat(w, C.course, l, r, h1, -deep, 0, DOWN);
      for (const x of [l + (r - l) * 0.27, l + (r - l) * 0.73]) k.face(w, C.dark, x - 0.03, x + 0.03, h0, h1, -deep + 0.03);
    }
  }
  k.bar(w, C.plinth, -0.05, w.len + 0.05, top, top + 0.16, -0.4, 0.08);
}

function lamCentre(k, plan) {
  const { y, ground, front } = plan, h = LAM.h, foot = (s, t) => Math.min(-0.3, ground(...at(s, t)) - y - 0.5);
  const bays = (len, n = Math.round(len / 3.9)) => Array.from({ length: n }, (_, i) => [(len * (i + 0.5)) / n - 1.5, (len * (i + 0.5)) / n + 1.5]);
  const head = 3.05;
  // Main Mall: brick over an arcade of wide glazed openings, two windows to an opening.
  const mall = wall(y, -89.2, -24.95, -56.8, -25), low = foot(-85, -26);
  brick(k, mall, bays(mall.len), head + 0.9);
  k.bar(mall, C.course, 0, mall.len, head, head + 0.9, 0, 0.12, 'brick-buff');
  const w4 = mall.len / 4, u = local(front.x, front.z)[0] + 89.2, sill = ground(front.x + front.nx * 0.6, front.z + front.nz * 0.6) + GROUND - y;
  for (let i = 0; i <= 4; i++) k.bar(mall, C.brick, Math.max(0, i * w4 - 0.55), Math.min(mall.len, i * w4 + 0.55), low, head, -0.6, 0.02, 'brick-buff');
  for (let i = 0; i < 4; i++) {
    storefront(k, { ...mall, P: (a, b, d) => mall.P(a, b, d - 0.5) }, i * w4 + 0.55, (i + 1) * w4 - 0.55, low, head);
    k.flat(mall, C.soffit, i * w4, (i + 1) * w4, head, -0.5, 0, DOWN);
  }
  doorway(k, { ...mall, P: (a, b, d) => mall.P(a, b, d - 0.4) }, u, 2, 2.4, sill);
  // The lane side, over glass block and the loading bay; the two short ends.
  const lane1 = wall(y, -56.9, 7.45, -89.2, 7.5), deep = foot(-70, 8.5);
  brick(k, lane1, bays(lane1.len), head);
  for (let i = 0; i < 4; i++) {
    k.face(lane1, C.brick, i * w4, (i + 1) * w4, deep, head, 0, 'brick-buff');
    k.face(lane1, i === 1 ? C.dark : C.block, i * w4 + 0.8, (i + 1) * w4 - 0.5, i === 1 ? deep : -0.6, head - 0.35, 0.03);
  }
  for (const [q, n] of [[[-56.8, -25, -56.8, -21.5], 0], [[-56.9, -4, -56.9, 7.4], 2], [[-89.2, 7.5, -89.3, 3.2], 0], [[-89.3, 3.2, -89.2, -24.95], 6]]) {
    const w = wall(y, ...q);
    brick(k, w, n ? bays(w.len, n) : [], foot(q[0], q[1]));
  }
  // The link to Henry Angus behind the octagon.
  for (const q of [[-56.8, -21.5, -43.8, -21.4], [-43.9, -3.9, -56.9, -4]]) {
    const w = wall(y, ...q);
    lane(k, w, [[0, 4.3], [4.3, 8], [8, 11.7], [11.7, h.roof]], foot(q[0], q[1]));
  }
  k.plate(y, LAM.link, h.roof, C.roof, UP, 'roof-membrane');
  metalRoof(k, y);
  library(k, plan, foot(-103, -8));
  glassOctagon(k, y);
}

/** The Lam Centre's bronze roof: a set-back storey, a shallow pyramid and two barrel vaults crossing it with arched windows. */
function metalRoof(k, y) {
  const h = LAM.h, c = [-70, -8.8], base = h.roof, seam = 'metal-seam', q = (s, t, a) => { const [x, z] = at(s, t); return [x, y + a, z]; };
  k.plate(y, LAM.block, h.brick, C.roof, UP, 'roof-membrane');
  k.box(y, -84.8, -57.2, -23.6, 6, h.brick, base + 0.02, C.bronze, { skin: seam });
  const half = 11.9, out = 9.8, wide = 5.7, sill = 1.1, rise = 3.7, R = (wide * wide + rise * rise) / (2 * rise), n = k.fine ? 10 : 6;
  k.solid.ex = [SKIN[seam]];
  const corners = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([s, t]) => q(c[0] + s, c[1] + t, base)), apex = q(...c, h.ridge);
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    let no = normalOf(a, b, apex);
    if (no[1] < 0) no = no.map((v) => -v);
    k.solid.tri(a, b, apex, no, C.bronze);
  }
  const arc = Array.from({ length: n + 1 }, (_, i) => {
    const x = -wide + (2 * wide * i) / n;
    return [x, base + sill + Math.sqrt(R * R - x * x) - (R - rise)];
  });
  for (const [ds, dt] of [[1, 0], [0, 1]]) {
    const p = (along, x, a) => q(c[0] + ds * along + dt * x, c[1] + dt * along + ds * x, a);
    for (let i = 0; i < n; i++) {
      const [x0, a0] = arc[i], [x1, a1] = arc[i + 1], v = [p(-out, x0, a0), p(out, x0, a0), p(out, x1, a1), p(-out, x1, a1)];
      let no = normalOf(v[0], v[1], v[2]);
      if (no[1] < 0) no = no.map((e) => -e);
      k.solid.quad(...v, no, C.bronze);
    }
    for (const e of [-1, 1]) {
      const [a, b] = [q(c[0], c[1], 0), q(c[0] + ds * e, c[1] + dt * e, 0)], no = [b[0] - a[0], 0, b[2] - a[2]];
      k.solid.quad(p(e * out, -wide, base), p(e * out, wide, base), p(e * out, wide, base + sill), p(e * out, -wide, base + sill), no, C.bronze);
      for (let i = 0; i < n; i++) {
        const [x0, a0] = arc[i], [x1, a1] = arc[i + 1], m = 0.9, z = base + sill;
        k.solid.quad(p(e * out, x0, z), p(e * out, x1, z), p(e * out, x1, a1), p(e * out, x0, a0), no, C.plinth);
        const f = (x, v) => p(e * (out + 0.03), x * m, z + 0.15 + (v - z) * 0.86);
        k.glass.quad(f(x0, z), f(x1, z), f(x1, a1), f(x0, a0), no, C.smoke);
      }
    }
  }
}

/** The library's round north end: glass and glass block under a flared metal roof with a glazed crown. */
function library(k, { y, north, ground }, foot) {
  const h = LAM.h, r = LAM.library, n = r.length / 2, axis = -8.8, q = (s, t, a) => { const [x, z] = at(s, t); return [x, y + a, z]; };
  const pull = (i, f) => { const s = r[i * 2], t = r[i * 2 + 1], cs = Math.max(-98, Math.min(-89.2, s)); return [cs + (s - cs) * f, axis + (t - axis) * f]; };
  for (let i = 0; i + 1 < n; i++) {
    const a = [r[i * 2], r[i * 2 + 1]], b = [r[i * 2 + 2], r[i * 2 + 3]], w = wall(y, b[0], b[1], a[0], a[1]);
    k.face(w, C.plinth, 0, w.len, foot, -0.2, 0, 'concrete-board');
    const door = north && local(north.x, north.z), u = door && ((door[0] - b[0]) * (a[0] - b[0]) + (door[1] - b[1]) * (a[1] - b[1])) / w.len;
    if (door && u > 0.6 && u < w.len - 0.6 && Math.hypot(b[0] + ((a[0] - b[0]) * u) / w.len - door[0], b[1] + ((a[1] - b[1]) * u) / w.len - door[1]) < 0.6) {
      doorway(k, w, u, 1.2, 2.3, ground(north.x + north.nx * 0.7, north.z + north.nz * 0.7) + GROUND - y);
    }
    if (a[1] + b[1] < -24) storefront(k, w, 0, w.len, -0.2, h.eave - 0.45, true);
    else {
      k.face(w, C.block, 0, w.len, -0.2, h.eave - 0.45);
      if (k.fine) for (let u = 0.6; u < w.len; u += 0.6) k.face(w, C.frame, u - 0.015, u + 0.015, -0.2, h.eave - 0.45, 0.015);
    }
    const tiers = [[1.06, h.eave - 0.45, h.eave], [1.06, h.eave, h.eave], [0.56, 0, 5.75], [0.3, 0, 7.6]];
    const [e0, e1] = [pull(i, 1.06), pull(i + 1, 1.06)], fascia = wall(y, e1[0], e1[1], e0[0], e0[1]);
    k.face(fascia, C.bronze, 0, fascia.len, h.eave - 0.45, h.eave + 0.05);
    for (let j = 1; j + 1 < tiers.length; j++) {
      const [f0, , a0] = tiers[j], [f1, , a1] = tiers[j + 1], p = [q(...pull(i, f0), a0), q(...pull(i + 1, f0), a0), q(...pull(i + 1, f1), a1), q(...pull(i, f1), a1)];
      let no = normalOf(p[0], p[1], p[2]);
      if (no[1] < 0) no = no.map((v) => -v);
      if (j === 2) k.glass.quad(...p, no, C.aqua);
      else {
        k.solid.ex = [SKIN['metal-seam']];
        k.solid.quad(...p, no, C.bronze);
      }
    }
  }
  k.plate(y, Array.from({ length: n }, (_, i) => pull(i, 1.06)).flat(), h.eave - 0.45, C.soffit, DOWN);
  k.plate(y, Array.from({ length: n }, (_, i) => pull(i, 0.3)).flat(), 7.6, C.bronze, UP, 'metal-seam');
}

/** The octagon's faces that carry the school's name: toward the north end of the Mall and straight across it. */
const SIGNED = [4, 5];

/** The glass octagon at the hinge of the two buildings: dark frames, blue-green glass and a louvred lantern on a cap roof. */
function glassOctagon(k, y) {
  const top = LAM.h.octagon, lines = [0.25, 2.35, 2.95, 6.3, 9.8, 13.4, 17, top], ring = octagon(0.05), { s, t } = LAM.octagon;
  const q = (a, b, h) => { const [x, z] = at(a, b); return [x, y + h, z]; };
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, a = [ring[i * 2], ring[i * 2 + 1]], b = [ring[j * 2], ring[j * 2 + 1]], w = wall(y, a[0], a[1], b[0], b[1]);
    const hidden = (a[1] + b[1]) / 2 > t + 3, sign = SIGNED.includes(i), from = hidden ? 4 : 0;
    k.bar(w, C.plinth, 0, w.len, -0.9, 0.25, 0, 0.18);
    for (let f = from; f + 1 < lines.length; f++) {
      if (f === 1) { k.face(w, C.dark, 0, w.len, lines[1], lines[2], 0.04); continue; }
      for (let p = 0; p < 3; p++) k.pan(w, k.tint(C.octagon, 0.3), (w.len * p) / 3, (w.len * (p + 1)) / 3, lines[f], lines[f + 1], 0, !(sign && (f === 2 || f === 3)) && (i * 5 + p * 2 + f * 3) % 7 < 3);
      k.face(w, C.dark, 0, w.len, lines[f + 1] - 0.06, lines[f + 1] + 0.06, 0.06);
    }
    for (const x of [w.len / 3, (w.len * 2) / 3]) k.face(w, C.dark, x - 0.04, x + 0.04, 0.25, top, 0.06);
    k.bar(w, C.dark, 0, 0.16, 0.25, top, 0, 0.12);
    k.bar(w, C.dark, w.len - 0.16, w.len, 0.25, top, 0, 0.12);
    k.bar(w, C.dark, -0.06, w.len + 0.06, top - 0.18, top + 0.12, -0.2, 0.16);
    const m = 0.42, i0 = [s + (a[0] - s) * m, t + (a[1] - t) * m], i1 = [s + (b[0] - s) * m, t + (b[1] - t) * m];
    const roof = (p0, p1, p2, p3) => {
      let no = normalOf(p0, p1, p2);
      if (no[1] < 0) no = no.map((v) => -v);
      k.solid.ex = [SKIN['metal-seam']];
      if (p3) k.solid.quad(p0, p1, p2, p3, no, C.bronze);
      else k.solid.tri(p0, p1, p2, no, C.bronze);
    };
    roof(q(...a, top + 0.1), q(...b, top + 0.1), q(...i1, 22), q(...i0, 22));
    const cap = wall(y, i0[0], i0[1], i1[0], i1[1]);
    k.face(cap, C.dark, 0, cap.len, 21.9, 23.5);
    if (k.fine) for (let h = 22.2; h < 23.3; h += 0.35) k.face(cap, C.bronze, 0, cap.len, h, h + 0.12, 0.05);
    k.bar(cap, C.bronze, -0.05, cap.len + 0.05, 23.45, 23.6, 0, 0.15);
    roof(q(...i0, 23.6), q(...i1, 23.6), q(s, t, 25.4));
  }
}

/** The lettering, in one small atlas: [s0, t0, s1, t1 of the wall, u of its middle, height over Level 1, width, atlas row]. */
function signs(k, plan, group, M) {
  const { y, ground } = plan, { cv, g } = artCanvas(1024, 384);
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = '600 104px "Helvetica Neue", Arial, sans-serif';
  g.fillText('SAUDER', 12, 60, 480);
  g.font = '500 44px "Helvetica Neue", Arial, sans-serif';
  g.fillText('School of Business', 12, 138, 480);
  g.font = '500 40px "Helvetica Neue", Arial, sans-serif';
  g.fillText('ROBERT H. LEE', 528, 60, 480);
  g.fillText('GRADUATE SCHOOL', 528, 110, 480);
  g.fillStyle = '#f1f1ec';
  g.fillRect(0, 192, 1024, 192);
  g.fillStyle = '#1c2c4c';
  g.font = '700 74px "Helvetica Neue", Arial, sans-serif';
  g.fillText('UBC SAUDER', 30, 262, 500);
  g.font = '500 32px "Helvetica Neue", Arial, sans-serif';
  g.fillText('SCHOOL OF BUSINESS', 32, 326, 500);
  g.fillRect(566, 226, 4, 124);
  g.font = '600 42px "Helvetica Neue", Arial, sans-serif';
  g.fillText('ROBERT H. LEE', 600, 262, 400);
  g.fillText('GRADUATE SCHOOL', 600, 314, 400);
  const map = uploadOnce(new THREE.CanvasTexture(cv));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const pos = [], nor = [], uv = [];
  // Letters read left to right from outside, which is against the way a wall runs.
  const put = (w, u, d, lo, width, [u0, u1, v0, v1]) => {
    const hi = lo + (width * (v1 - v0) * 384) / ((u1 - u0) * 1024), a = [w.P(u + width / 2, lo, d), w.P(u - width / 2, lo, d), w.P(u - width / 2, hi, d), w.P(u + width / 2, hi, d)], t = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...a[i]); nor.push(...w.n); uv.push(...t[i]); }
  };
  const ring = octagon(0.05), face = (i) => wall(y, ring[i * 2], ring[i * 2 + 1], ring[i * 2 + 2], ring[i * 2 + 3]);
  for (const i of SIGNED) {
    const w = face(i);
    put(w, w.len / 2, 0.1, 6.9, 3.5, [0, 0.5, 0.5, 1]);
    put(w, w.len / 2, 0.1, 5.2, 3.5, [0.5, 1, 0.5, 1]);
  }
  const w = wall(y, -40.4, -30.9, -31.6, -30.9);
  put(w, w.len / 2, 0.02, ground(...at(-35.8, -30.6)) + GROUND - y + 0.75, 5.9, [0, 1, 0, 0.5]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  group.add(new THREE.Mesh(geo, M('#ffffff', { map, alphaTest: 0.4, roughness: 0.6 })));
}

export function addAngus(plan, { group, M }) {
  const k = new Kit();
  mainMall(k, plan);
  boulevard(k, plan);
  tower(k, plan);
  backs(k, plan);
  roofs(k, plan);
  lamCentre(k, plan);
  const o = { vertexColors: true, roughness: 0.24, metalness: 0.05 };
  const lit = withGlass(M('#ffffff', { ...o, emissive: '#ffd9a4', emissiveIntensity: 0 }), 0.42), pane = withGlass(M('#ffffff', o), 0.42);
  for (const [acc, mat] of [[k.solid, skinnedMaterial()], [k.glass, lit], [k.pane, pane]]) {
    const mesh = new THREE.Mesh(geometryFrom(acc.spec, [acc.arrays()]), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  signs(k, plan, group, M);
  return { setGlow(v) { lit.emissiveIntensity = v * 0.5; } };
}
