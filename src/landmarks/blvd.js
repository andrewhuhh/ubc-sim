import * as THREE from 'three';
import { Acc, TRIM_ATTRS, toRing, offsetRing, insetRing, fillRing, normalOf, UP, DOWN } from '../buildings/buildkit.js';
import { baseOf, heightAt } from '../world/terrain.js';
import { tiled } from '../render/far.js';
import { withGlass } from '../render/glass.js';
import { addEmitter } from '../render/emitters.js';
import { libraryMaterial } from '../buildings/materials.js';
import { readable } from '../render/paint.js';
import { pointInRing } from '../world/physics.js';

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
 * UBC Bookstore: the 1960s board-formed concrete block with OMB's 2014 glass wrap on the University Boulevard and
 * East Mall corner, a two-storey glass box whose upper floor cantilevers over the shopfront, ended by a pale concrete wall.
 */
function bookstore(b, solid, glass, y, conc, signs) {
  const o = { ...frameOf(b), y }, foot = baseOf(b) - 0.5;
  const OLD = C('#ffefdc'), OLD_D = C('#f0e0cd'), ROOF = C('#9a978f'), PALE = C('#dddad2'), FASCIA = C('#ecebe6'), SOFFIT = C('#d8d6d0'), MULL = C('#c9ced1'), DARK = C('#5b5f61');
  const CLEAR = C('#a3b8c3'), UPPER = C('#c9d8df'), H = 10.2, G = 4.0, E = 8.6, OUT = 2.4;
  const { L, W } = o, n = -W / 2, e = L / 2;
  const R0 = ring(b, 0);
  skirt(conc, R0, R0, foot, y + H, OLD, 2.4, OLD_D);
  fillRing(solid, R0, [], y + H, ROOF);
  skirt(glass, ring(b, 0.05), ring(b, 0.05), y + 6.2, y + 7.8, DARK);
  // The wraps reach just behind the old block's walls, never into it (the shop inside opens over that footprint): their
  // outer faces step in by d, their inner faces stay behind the wall.
  const tn = wallT(b, o, 0, -1) + 0.2, se = wallS(b, o, n + 1, 1) - 0.2, sw = Math.min(se, wallS(b, o, W / 2 - 8, 1) - 0.2), ts = wallT(b, o, (se + sw) / 2, 1) - 0.3;
  const local = (pts) => toRing(pts.flatMap(([s, t]) => at(o, s, t)));
  const wraps = [
    (d) => rect(o, -L / 2 + 9 + d, e + OUT - d, n - OUT + d, tn),
    (d) => local([[se, n - OUT + d], [e + OUT - d, n - OUT + d], [e + OUT - d, W / 2 - 7 - d], [sw, W / 2 - 7 - d], [sw, ts], [se, ts]]),
  ];
  for (const w of wraps) {
    const r = w(0), g = w(OUT - 0.1);
    prism(glass, g, foot, y + G, CLEAR);
    fins(solid, g, foot, y + G - 0.15, 2.8, 0.05, 0.12, MULL);
    prism(solid, w(0.3), y + G - 0.15, y + G + 0.45, SOFFIT);
    skirt(glass, r, r, y + G + 0.45, y + E - 0.5, UPPER);
    fins(solid, r, y + G + 0.45, y + E - 0.5, 1.4, 0.06, 0.08, MULL);
    prism(solid, w(-0.15), y + E - 0.5, y + E, FASCIA, ROOF);
  }
  prism(solid, rect(o, -L / 2 + 3, -L / 2 + 9, n - 0.8, wallT(b, o, -L / 2 + 6, -1) + 0.2), foot, y + E + 0.2, PALE);
  signs.push({ row: 0, o, s: -L / 2 + 6, t: n - 0.82, side: -1, y: y + 2.6, h: 0.42 });
  for (const [s, t] of [[e - 4, n - 2], [e + 2, n + 8]]) {
    const [x, z] = at(o, s, t);
    addEmitter({ x, y: y + G - 0.5, z, color: '#ffe0b0', power: 0.7, range: 9, rank: 2 });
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
  'UBC Bookstore': { top: 10.2, build: bookstore },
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
    const y = deckOf(b);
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
