import * as THREE from 'three';
import { Acc, TRIM_ATTRS, toRing, offsetRing, insetRing, fillRing, normalOf, UP, DOWN } from '../buildings/buildkit.js';
import { baseOf, heightAt, GROUND } from '../world/terrain.js';
import { tiled } from '../render/far.js';
import { withGlass } from '../render/glass.js';
import { addEmitter } from '../render/emitters.js';
import { libraryMaterial } from '../buildings/materials.js';
import { readable } from '../render/paint.js';
import { pointInRing } from '../world/physics.js';
import { joinRings } from '../interiors/clip.js';
import { colliders, ARCH } from '../world/colliders.js';
import { BOOKSTORE, at as bAt, toLocal, splitOutline, clipRing } from './bookstoredata.js';

const C = (hex) => new THREE.Color(hex);

/** Lettering on the buildings, one row of the sign atlas each: [text, colour]. */
const SIGNS = [['UBC BOOKSTORE', '#34383c'], ['ROBERT H LEE ALUMNI CENTRE', '#f4f4f0']];
const ROW = 128;

function signAtlas() {
  const cv = document.createElement('canvas');
  cv.width = 2048;
  cv.height = ROW * SIGNS.length;
  const g = cv.getContext('2d');
  g.textBaseline = 'middle';
  g.font = '500 92px "Helvetica Neue", Arial, sans-serif';
  const widths = SIGNS.map(([text, color], i) => {
    g.fillStyle = color;
    if ('letterSpacing' in g) g.letterSpacing = '6px';
    g.fillText(text, 8, ROW * i + ROW / 2, 2032);
    return Math.min(2048, g.measureText(text).width + 24) / 2048;
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { t, widths };
}

/** Where a footprint's wall crosses the line at `s` coming in from the `side` (+1 or -1) of its frame. */
function wallT(b, o, s, side) {
  for (let t = side * (o.W / 2 + 4); Math.abs(t) > 0; t -= side * 0.1) if (pointInRing(b.p, ...at(o, s, t))) return t + side * 0.1;
  return side * o.W / 2;
}

function wallS(b, o, t, side) {
  for (let s = side * (o.L / 2 + 4); Math.abs(s) > 0; s -= side * 0.1) if (pointInRing(b.p, ...at(o, s, t))) return s + side * 0.1;
  return side * o.L / 2;
}

function quadWall(acc, a0, b0, a1, b1, y0, y1, c) {
  let n = normalOf([a0[0], y0, a0[1]], [b0[0], y0, b0[1]], [b1[0], y1, b1[1]]);
  if (n[0] * (b0[1] - a0[1]) - n[2] * (b0[0] - a0[0]) < 0) n = n.map((v) => -v);
  acc.quad([a0[0], y0, a0[1]], [b0[0], y0, b0[1]], [b1[0], y1, b1[1]], [a1[0], y1, a1[1]], n, c);
}

/** Walls from `lo` (a ring at y0) to `hi` (the same ring offset, at y1), split into `rib`-wide strips of two tones. */
function skirt(acc, lo, hi, y0, y1, c, rib = 0, c2 = c) {
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  for (let i = 0; i < lo.length; i++) {
    const j = (i + 1) % lo.length, l = Math.hypot(lo[j][0] - lo[i][0], lo[j][1] - lo[i][1]);
    if (l < 0.05) continue;
    const n = rib ? Math.max(1, Math.round(l / rib)) : 1;
    for (let k = 0; k < n; k++) quadWall(acc, mix(lo[i], lo[j], k / n), mix(lo[i], lo[j], (k + 1) / n), mix(hi[i], hi[j], k / n), mix(hi[i], hi[j], (k + 1) / n), y0, y1, k % 2 ? c2 : c);
  }
}

/** A flat annulus between two rings of one footprint (soffits, ledges, roof margins). */
function ledge(acc, inner, outer, y, c, n = UP) {
  for (let i = 0; i < inner.length; i++) {
    const j = (i + 1) % inner.length;
    acc.quad([outer[i][0], y, outer[i][1]], [outer[j][0], y, outer[j][1]], [inner[j][0], y, inner[j][1]], [inner[i][0], y, inner[i][1]], n, c);
  }
}

function prism(acc, rg, y0, y1, c, cTop = c) {
  skirt(acc, rg, rg, y0, y1, c);
  fillRing(acc, rg, [], y1, cTop);
}

/** Thin vertical fins standing proud of a ring's walls, one every `every` metres. */
function fins(acc, rg, y0, y1, every, depth, width, c) {
  for (let i = 0; i < rg.length; i++) {
    const p = rg[i], q = rg[(i + 1) % rg.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < every) continue;
    const ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l, n = Math.round(l / every);
    for (let k = 1; k < n; k++) {
      const x = p[0] + (ux * l * k) / n, z = p[1] + (uz * l * k) / n;
      const a = [x - (ux * width) / 2, z - (uz * width) / 2], b = [x + (ux * width) / 2, z + (uz * width) / 2];
      const a1 = [a[0] + uz * depth, a[1] - ux * depth], b1 = [b[0] + uz * depth, b[1] - ux * depth];
      quadWall(acc, a1, b1, a1, b1, y0, y1, c);
      quadWall(acc, a, a1, a, a1, y0, y1, c);
      quadWall(acc, b1, b, b1, b, y0, y1, c);
    }
  }
}

/** The footprint's frame: its longest edge's direction, centred on its extent along and across it. */
function frameOf(b) {
  const r = toRing(b.p);
  let best = 0, a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l > best) { best = l; a = Math.atan2(q[1] - p[1], q[0] - p[0]); }
  }
  if (Math.cos(a) < 0) a += Math.PI;
  const ux = Math.cos(a), uz = Math.sin(a);
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const [x, z] of r) {
    const s = x * ux + z * uz, t = -x * uz + z * ux;
    s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
  }
  const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
  return { x: ux * sm - uz * tm, z: uz * sm + ux * tm, a, L: s1 - s0, W: t1 - t0 };
}

function at(o, s, t) {
  const c = Math.cos(o.a), n = Math.sin(o.a);
  return [o.x + c * s - n * t, o.z + n * s + c * t];
}

function rect(o, s0, s1, t0, t1) {
  return toRing([at(o, s0, t0), at(o, s1, t0), at(o, s1, t1), at(o, s0, t1)].flat());
}

/** The level most of a sloping footprint stands on: the median of its corners' ground. */
function deckOf(b) {
  const h = [];
  for (let i = 0; i < b.p.length; i += 2) h.push(heightAt(b.p[i], b.p[i + 1]));
  h.sort((a, c) => a - c);
  return Math.max(baseOf(b), h[h.length >> 1]);
}

/** The footprint grown by `d` metres (shrunk when negative). */
function ring(b, d) {
  const r = toRing(b.p);
  return d < 0 ? insetRing(r, -d) || r : d > 0 ? offsetRing(r, d) : r;
}

/**
 * Life Building (the 1968 Student Union Building): a low, wide Brutalist "fortress". Battered, board-formed concrete
 * walls on the ground floor, a band of smoked bronze glazing on the second floor under a deep floating roof with a
 * copper fascia, and the canted chevron pop-up over the middle.
 */
function lifeBuilding(b, solid, glass, y, conc) {
  const o = { ...frameOf(b), y }, foot = baseOf(b) - 0.5;
  const CONC = C('#e8eae9'), CONC_R = C('#d9dbda'), CONC_D = C('#c4c6c5'), SOFFIT = C('#55514c'), COPPER = C('#5c5243'), COPPER_T = C('#5f6a58'), ROOF = C('#7c796f'), MULL = C('#2e2a26'), BRONZE = C('#62584d');
  const G = 4.2, E = 8.0, T = 9.4;
  const band = ring(b, 0), eave = ring(b, 2.8), top = ring(b, 1.7), roof = ring(b, 0.9);
  skirt(conc, ring(b, 0.9), band, foot, y + G, CONC, 0.9, CONC_R);
  const lip = ring(b, 0.35);
  skirt(conc, lip, lip, y + G - 0.3, y + G + 0.3, CONC_D);
  ledge(conc, band, lip, y + G + 0.3, CONC_D);
  skirt(glass, band, band, y + G + 0.3, y + E, BRONZE);
  fins(solid, band, y + G + 0.3, y + E, 2.6, 0.12, 0.14, MULL);
  ledge(solid, band, eave, y + E, SOFFIT, DOWN);
  skirt(solid, eave, top, y + E, y + T, COPPER);
  ledge(solid, roof, top, y + T, COPPER_T);
  fillRing(solid, roof, [], y + T - 0.15, ROOF);
  skirt(solid, roof, roof, y + T - 0.15, y + T, COPPER_T);

  const L = Math.min(o.L * 0.5, 44), W = Math.min(o.W * 0.42, 30), folds = 4, rise = 6.2, sill = 1.6;
  const P = (s, t, h) => { const [x, z] = at(o, s, t); return [x, y + T + h, z]; };
  const up = (n) => (n[1] < 0 ? n.map((v) => -v) : n);
  for (let k = 0; k < folds; k++) {
    const s0 = -L / 2 + (L * k) / folds, s1 = s0 + L / folds, sm = (s0 + s1) / 2;
    for (const t of [-W / 2, W / 2]) solid.tri(P(s0, t, sill), P(s1, t, sill), P(sm, t, rise), [-Math.sin(o.a) * Math.sign(t), 0, Math.cos(o.a) * Math.sign(t)], COPPER);
    const A0 = P(s0, -W / 2, sill), A1 = P(s0, W / 2, sill), M0 = P(sm, -W / 2, rise), M1 = P(sm, W / 2, rise), B0 = P(s1, -W / 2, sill), B1 = P(s1, W / 2, sill);
    solid.quad(A0, M0, M1, A1, up(normalOf(A0, M0, M1)), COPPER_T);
    solid.quad(M0, B0, B1, M1, up(normalOf(M0, B0, B1)), COPPER_T);
  }
  const core = rect(o, -L / 2, L / 2, -W / 2, W / 2);
  skirt(glass, core, core, y + T, y + T + sill, BRONZE);
  fins(solid, core, y + T, y + T + sill, 2.2, 0.1, 0.12, MULL);

  for (const s of [-1, 1]) {
    const [x, z] = at(o, s * (o.L / 2 + 1.5), 0);
    addEmitter({ x, y: y + G - 0.6, z, color: '#ffd9a0', power: 0.8, range: 10, rank: 2 });
  }
}

/**
 * UBC Bookstore: the 1983 board-formed concrete store (the office block over its south part) with OMB's 2014 glass box
 * along University Boulevard and down East Mall to the white-brick lift block. The box's upper floor, the mezzanine,
 * cantilevers 3.2 m over the set-back shopfront as the arcade's canopy; the Corner Store's white-brick box ends it at
 * the west. Drawn on the plan in bookstoredata.js (prepareBookstore splits the record into the ground block, the
 * overhang and the office block's upper storeys).
 */
function bookstore(b, solid, glass, y, conc, signs) {
  const K = BOOKSTORE, h = K.h, A = K.arcade, foot = baseOf(b) - 0.5, o = { ...K.frame, y };
  const OLD = C('#e9e3d8'), OLD_D = C('#ddd6ca'), ROOF = C('#9a978f'), BRICK = C('#f1efe9'), BRICK_D = C('#e4e1d9'), FASCIA = C('#ecebe6');
  const FIR = C('#c99a66'), MULL = C('#d9dcdc'), DARK = C('#4c5254'), CLEAR = C('#a3b8c3'), FRIT = C('#d3dfe4');
  const W = (s, t) => bAt(s, t), near = (v, w) => Math.abs(v - w) < 0.15;
  const world = (r) => toRing(r.flatMap((v, i) => (i % 2 ? [] : W(v, r[i + 1]))), true);
  const loc = (p) => { const out = []; for (let i = 0; i < p.length; i += 2) out.push(...toLocal(p[i], p[i + 1])); return out; };
  const main = world(loc(b.p)), wing = world(loc(b.wings[0].p)), top = world(clipRing(loc(b.outline), 't', K.block, 1));
  // Each outline edge split where the plan changes finish, then drawn by what lies at its middle.
  const BS = [K.conv.s0, K.conv.s1], BT = [K.block];
  const edges = (rg, fn) => {
    for (let i = 0; i < rg.length; i++) {
      const a = rg[i], c = rg[(i + 1) % rg.length], [s0, t0] = toLocal(...a), [s1, t1] = toLocal(...c), cuts = [0, 1];
      for (const v of BS) if ((s0 - v) * (s1 - v) < 0) cuts.push((v - s0) / (s1 - s0));
      for (const v of BT) if ((t0 - v) * (t1 - v) < 0) cuts.push((v - t0) / (t1 - t0));
      cuts.sort((p, q) => p - q);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const f0 = cuts[k], f1 = cuts[k + 1];
        if (f1 - f0 < 1e-3) continue;
        const p = [a[0] + (c[0] - a[0]) * f0, a[1] + (c[1] - a[1]) * f0], q = [a[0] + (c[0] - a[0]) * f1, a[1] + (c[1] - a[1]) * f1];
        fn(p, q, toLocal((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), [s1 - s0, t1 - t0]);
      }
    }
  };
  const wall = (acc, p, q, y0, y1, c) => quadWall(acc, p, q, p, q, y0, y1, c);

  // The ground block: set-back shopfront glass under the canopy, the Corner Store's storefront under white brick, the
  // white-brick stair and lift blocks, and the 1983 concrete with the office windows over the old store.
  edges(main, (p, q, [s, t], [ds, dt]) => {
    const along = Math.abs(ds) > Math.abs(dt);
    if ((along && near(t, A.north) && s > A.west) || (!along && near(s, A.east) && t < A.core)) {
      wall(glass, p, q, foot, y + h.soffit, CLEAR);
      finRun(solid, p, q, foot, y + h.soffit, 1.6, 0.06, 0.1, MULL);
      wall(solid, p, q, foot, y + 0.12, DARK);
      return;
    }
    if ((!along && near(s, A.west) && t < A.north) || (along && near(t, A.core) && s > A.east)) return run(solid, p, q, foot, y + h.soffit, BRICK);
    if (along && t < K.conv.t1 && s < A.west && s > K.conv.s0) {
      if (s < K.conv.s1) {
        wall(glass, p, q, foot, y + h.conv + 2.6, CLEAR);
        finRun(solid, p, q, foot, y + h.conv + 2.6, 1.5, 0.06, 0.1, MULL);
        return run(solid, p, q, y + h.conv + 2.6, y + h.roof, BRICK, 1.2, BRICK_D);
      }
      return run(solid, p, q, foot, y + h.roof, BRICK, 1.2, BRICK_D);
    }
    if (s > A.east && t > A.core - 0.1 && t < 4.5) return run(solid, p, q, foot, y + h.roof, BRICK, 1.2, BRICK_D);
    run(conc, p, q, foot, y + h.roof, OLD, 2.4, OLD_D);
    if (t > K.block) wall(glass, ...out(p, q, 0.05), y + 3.0, y + 4.4, DARK);
  });
  fillRing(solid, main, [], y + h.roof, ROOF);

  // The overhang: fritted glass from the mezzanine's floor edge to the fascia on its outer faces, a fir soffit under it.
  edges(wing, (p, q, [s, t], [ds, dt]) => {
    const along = Math.abs(ds) > Math.abs(dt);
    if (!((along && t < A.north - 0.5) || (!along && s > A.east + 0.5))) return;
    wall(solid, p, q, y + h.soffit, y + h.mezz + 0.15, FASCIA);
    wall(glass, p, q, y + h.mezz + 0.15, y + h.glass, FRIT);
    finRun(solid, p, q, y + h.mezz + 0.15, y + h.glass, 1.4, 0.06, 0.08, MULL);
    wall(solid, p, q, y + h.glass, y + h.roof, FASCIA);
  });
  fillRing(solid, wing, [], y + h.soffit - 0.03, FIR, DOWN);
  fillRing(solid, wing, [], y + h.roof, ROOF);

  // The office block's upper storeys over the old store.
  skirt(conc, top, top, y + h.roof, y + h.block, OLD, 2.4, OLD_D);
  skirt(glass, offsetRing(top, 0.05), offsetRing(top, 0.05), y + 7.7, y + 9.2, DARK);
  fillRing(solid, top, [], y + h.block, ROOF);

  signs.push({ row: 0, o, s: (K.conv.s0 + K.conv.s1) / 2, t: K.t[1] - 0.04, side: -1, y: y + h.conv + 3.6, h: 0.5 });
  for (const [s, t] of [[A.east + 1.6, K.main.t], [18, A.north - 1.6], [6, A.north - 1.6]]) {
    const [x, z] = W(s, t);
    addEmitter({ x, y: y + h.soffit - 0.3, z, color: '#ffe0b0', power: 0.7, range: 9, rank: 2 });
  }
}

/** One wall from p to q (its face to the right, outward on a ring from toRing), in `rib`-wide strips of two tones. */
function run(acc, p, q, y0, y1, c, rib = 0, c2 = c) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = rib ? Math.max(1, Math.round(l / rib)) : 1;
  const mix = (k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  for (let k = 0; k < n; k++) quadWall(acc, mix(k / n), mix((k + 1) / n), mix(k / n), mix((k + 1) / n), y0, y1, k % 2 ? c2 : c);
}

/** The pair p, q moved d metres to the right of p -> q (outward on a ring from toRing). */
function out(p, q, d) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l;
  return [[p[0] + nx * d, p[1] + nz * d], [q[0] + nx * d, q[1] + nz * d]];
}

/** Mullion fins along one wall from p to q, one every `every` metres (see fins). */
function finRun(acc, p, q, y0, y1, every, depth, width, c) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (l < every) return;
  const ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l, n = Math.round(l / every);
  for (let k = 1; k < n; k++) {
    const x = p[0] + (ux * l * k) / n, z = p[1] + (uz * l * k) / n;
    const a = [x - (ux * width) / 2, z - (uz * width) / 2], b = [x + (ux * width) / 2, z + (uz * width) / 2];
    const a1 = [a[0] + uz * depth, a[1] - ux * depth], b1 = [b[0] + uz * depth, b[1] - ux * depth];
    quadWall(acc, a1, b1, a1, b1, y0, y1, c);
    quadWall(acc, a, a1, a, a1, y0, y1, c);
    quadWall(acc, b1, b, b1, b, y0, y1, c);
  }
}

/**
 * The Bookstore's record split on its plan (bookstoredata.js): the ground block keeps the id, the canopy over the arcade
 * becomes its wing (an overhang from the soffit up, so the arcade under it is outside), and the office block's storeys
 * over the glass box's roof stand on it. Sets the door level, the Main Level at the East Mall entry. Returns it.
 */
function prepareBookstore(b, data) {
  const K = BOOKSTORE, h = K.h, base = baseOf(b), outline = b.p.slice();
  const world = (r) => r.flatMap((v, i) => (i % 2 ? [] : bAt(v, r[i + 1])));
  const [mx, mz] = bAt(K.arcade.east + 1.6, K.main.t), door = heightAt(mx, mz) + GROUND;
  const { main, wing } = splitOutline(b.p), local = [];
  for (let i = 0; i < outline.length; i += 2) local.push(...toLocal(outline[i], outline[i + 1]));
  const w = { p: world(wing), id: b.id * 10 + 1, y: base, H: door + h.roof - base, m: door + h.soffit - base, l: 1, skip: true, wingOf: b };
  const top = { p: world(clipRing(local, 't', K.block, 1)), id: b.id * 10 + 2, y: base, H: door + h.block - base, m: door + h.roof - base, l: 2, skip: true };
  Object.assign(b, { p: world(main), y: base, frame: K.frame, door, outline, wings: [w], lh: door + h.block - base + 2 });
  b.ip = joinRings(b.p, w.p);
  data.buildings.push(w, top);
  return door;
}

/**
 * Solid from a footprint's walls out to `out` (the same ring grown), from y0 up to top([x, z]) (a plane: flat or the slope
 * of a roof): an upper storey or eave that oversails the walls below, which physics' footprint doesn't hold.
 */
function overhang(rg, out, y0, top, group) {
  for (let i = 0; i < rg.length; i++) {
    const j = (i + 1) % rg.length, a = rg[i], l = Math.hypot(rg[j][0] - a[0], rg[j][1] - a[1]);
    if (l < 0.05) continue;
    const ux = (rg[j][0] - a[0]) / l, uz = (rg[j][1] - a[1]) / l;
    const s = [rg[j], out[i], out[j]].map(([x, z]) => (x - a[0]) * ux + (z - a[1]) * uz), s0 = Math.min(0, ...s), s1 = Math.max(0, ...s);
    const t = (out[i][1] - a[1]) * ux - (out[i][0] - a[0]) * uz, m = (s0 + s1) / 2;
    const cx = a[0] + ux * m - (uz * t) / 2, cz = a[1] + uz * m + (ux * t) / 2, h = top([cx, cz]);
    colliders.roof(cx, cz, ux, uz, (s1 - s0) / 2, Math.abs(t) / 2, y0, [top([cx + ux, cz + uz]) - h, top([cx - uz, cz + ux]) - h, h], group);
  }
}

/**
 * Robert H. Lee Alumni Centre (KPMB with hcma, 2015): a three-storey pavilion of fritted white glass and fine vertical
 * fins over a clear-glass ground floor, a roof that lifts toward the east, and a white block in one corner.
 */
function alumni(b, solid, glass, y, conc, signs) {
  const o = { ...frameOf(b), y }, foot = baseOf(b) - 0.5;
  const FRIT = C('#eef2f3'), CLEAR = C('#9fb6c2'), FIN = C('#ffffff'), COL = C('#2c3a3a'), WHITE = C('#efeee8'), ROOF = C('#a3a6a6'), FASCIA = C('#f4f3ee'), SOFFIT = C('#d6d8d8');
  const G = 4.2, H = 11.4, rise = 2.2, low = ring(b, 0), up = ring(b, 1.0), edge = ring(b, 1.9);
  prism(glass, low, foot, y + G, CLEAR);
  fins(solid, low, foot, y + G, 4.5, 0.3, 0.3, COL);
  ledge(solid, low, up, y + G, SOFFIT, DOWN);
  skirt(glass, up, up, y + G, y + H, FRIT);
  fins(solid, up, y + G, y + H, 0.9, 0.22, 0.07, FIN);
  for (const h of [G + 3.6, G + 7.1]) skirt(solid, ring(b, 1.05), ring(b, 1.05), y + h - 0.12, y + h + 0.12, FIN);
  const lift = ([x, z]) => y + H + 0.5 + rise * (0.5 + ((x - o.x) * Math.cos(o.a) + (z - o.z) * Math.sin(o.a)) / o.L);
  ledge(solid, up, edge, y + H, SOFFIT, DOWN);
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i], c = edge[(i + 1) % edge.length];
    let nrm = normalOf([a[0], y + H, a[1]], [c[0], y + H, c[1]], [c[0], lift(c), c[1]]);
    if (nrm[0] * (c[1] - a[1]) - nrm[2] * (c[0] - a[0]) < 0) nrm = nrm.map((v) => -v);
    solid.quad([a[0], y + H, a[1]], [c[0], y + H, c[1]], [c[0], lift(c), c[1]], [a[0], lift(a), a[1]], nrm, FASCIA);
  }
  overhang(low, ring(b, 1.22), y + G, () => y + H, 'landmark:alumni');
  overhang(low, edge, y + H, lift, 'landmark:alumni');
  const tops = edge.map((q) => [q[0], lift(q), q[1]]);
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(edge.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
    let nrm = normalOf(tops[i], tops[j], tops[k]);
    if (nrm[1] < 0) nrm = nrm.map((v) => -v);
    solid.tri(tops[i], tops[j], tops[k], nrm, ROOF);
  }
  prism(solid, rect(o, o.L / 2 - 16, o.L / 2 - 0.4, -o.W / 2 + 0.4, -o.W / 2 + 13), foot, y + H + rise + 1.2, WHITE, ROOF);
  signs.push({ row: 1, o, s: -o.L / 3, t: wallT(b, o, -o.L / 3, 1) + 0.04, side: 1, y: y + G - 0.5, h: 0.42 });
  const [ex, ez] = at(o, -o.L / 6, o.W / 2 + 2);
  addEmitter({ x: ex, y: y + G - 0.5, z: ez, color: '#ffe2b8', power: 0.8, range: 10, rank: 2 });
}

const SHELLS = {
  'Life Building': { top: 9.4, build: lifeBuilding },
  'UBC Bookstore': { top: BOOKSTORE.h.roof, build: bookstore, prepare: prepareBookstore },
  'Robert H. Lee Alumni Centre': { top: 12.5, build: alumni },
};

/**
 * Marks the boulevard buildings this module models. The generic extruder and storefronts leave a `shell` building
 * alone, while its record (physics, interiors, labels) stays, with its height set to the modelled roof.
 */
export function prepareBlvd(data) {
  const list = [];
  for (const b of data.buildings) {
    const spec = SHELLS[b.n];
    if (!spec) continue;
    const y = spec.prepare ? spec.prepare(b, data) : deckOf(b);
    Object.assign(b, { shell: true, H: y - baseOf(b) + spec.top });
    list.push({ b, y, build: spec.build });
  }
  return list;
}

export function addBlvd({ list, group, paint }) {
  const solid = new Acc(TRIM_ATTRS), glass = new Acc(TRIM_ATTRS), conc = new Acc(TRIM_ATTRS), signs = [], objects = [];
  for (const { b, y, build } of list) build(b, solid, glass, y, conc, signs);
  const mesh = (acc, mat) => {
    const a = acc.arrays();
    if (!a.position.length) return;
    const geo = new THREE.BufferGeometry();
    for (const [k, n] of Object.entries(TRIM_ATTRS)) geo.setAttribute(k, new THREE.Float32BufferAttribute(a[k], n));
    for (const m of tiled(group, geo, mat)) {
      m.castShadow = m.receiveShadow = true;
      objects.push(m);
    }
  };
  mesh(solid, paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })));
  mesh(conc, libraryMaterial('concrete-board', { vertexColors: true }));
  const glassMat = withGlass(paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1, emissive: new THREE.Color('#ffd6a0'), emissiveIntensity: 0 })), 0.5);
  mesh(glass, glassMat);
  if (signs.length) {
    const { t, widths } = signAtlas(), pos = [], nrm = [], uv = [];
    for (const { row, o, s, t: tt, side, y, h } of signs) {
      const w = (widths[row] * 2048 * h) / (ROW * 0.72), v0 = 1 - (row + 1) / SIGNS.length, v1 = 1 - row / SIGNS.length;
      const ends = [at(o, s - (side * w) / 2, tt), at(o, s + (side * w) / 2, tt)], n = [-Math.sin(o.a) * side, 0, Math.cos(o.a) * side];
      const hh = h / 0.72 / 2, q = [[ends[0], y - hh, 0, v0], [ends[1], y - hh, widths[row], v0], [ends[1], y + hh, widths[row], v1], [ends[0], y + hh, 0, v1]];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [[x, z], yy, u, v] = q[k];
        pos.push(x, yy, z);
        nrm.push(...n);
        uv.push(u, v);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, readable(paint(new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.4, roughness: 0.6, side: THREE.DoubleSide }), { snow: false }), 0.3));
    group.add(m);
    objects.push(m);
  }
  return { objects, setGlow(v) { glassMat.emissiveIntensity = v * 0.22; } };
}
