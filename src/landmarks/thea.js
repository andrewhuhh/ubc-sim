import * as THREE from 'three';
import { heightAt, baseOf } from '../world/terrain.js';
import { colliders, POST, ARCH } from '../world/colliders.js';
import { tiled } from '../render/far.js';
import { libraryMaterial } from '../buildings/materials.js';

// Thea Koerner House (Thompson, Berwick & Pratt with Peter Kaffka, 1961; south wing 1971), fitted to its two OSM ways
// and Esri z20 imagery. Photos: commons.wikimedia.org/wiki/File:Thea_Koerner_House_UBC.jpg and the UBC heritage
// statement (planning.ubc.ca/sites/default/files/2019-12/HERITAGE_UBC_TheaKoernerHouseSOS.pdf). The OSM ways keep
// drawing the ground storey, so its shops and interiors stay; this module builds everything above it.
// Local frame: origin at the 1961 block's south corner, u runs east-south-east along the entrance court facade,
// v north-north-west across the block.
const O = [-979.4, -878.8], U = [0.881, -0.472], V = [-0.472, -0.881];
const RY = Math.atan2(-U[1], U[0]);
const NAME = 'Thea Koerner House', OLD_AT = [-970, -893], WING_AT = [-973, -871];
const GROUND = 3.6, MAIN_H = 4.4, WING_H = 3.8, PITCH = 0.26, CORNER = 2.5;
const MAIN = { u0: -1, u1: 34.4, v0: -2, v1: 17.8 };
const PENT = { u0: 1.6, u1: 31.6, v0: 0.8, v1: 15.2, h: 2.9, eave: 0.7 };
const LOFT = { u0: -15.5, u1: 10.5, v0: -23.5, v1: -15, h: 1.4, eave: 0.6 };
const WING_RECTS = [[-18.9, 13.7, -26.2, -12.2], [-15, 9.5, -12.3, -2.5], [2.6, 7.9, -2.5, 0]];
const UNITS = [[9, 8, 3.5, 3], [26, 12, 3, 3]];
const GROUP = 'thea';

const L = (u, v) => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
const local = (x, z) => [(x - O[0]) * U[0] + (z - O[1]) * U[1], (x - O[0]) * V[0] + (z - O[1]) * V[1]];
const mid = (p) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [(x * 2) / p.length, (z * 2) / p.length];
};

/** Claims the two OSM ways and cuts them down to the parged ground storey, measured from the entrance court. */
export function prepareThea(data) {
  const named = data.buildings.filter((b) => b.n === NAME && !b.skip);
  const pick = (at) => named.slice().sort((a, b) => Math.hypot(...mid(a.p).map((v, i) => v - at[i])) - Math.hypot(...mid(b.p).map((v, i) => v - at[i])))[0];
  const old = pick(OLD_AT), wing = pick(WING_AT);
  if (!old || !wing || old === wing) return null;
  const hs = (b) => { const h = []; for (let i = 0; i < b.p.length; i += 2) h.push(heightAt(b.p[i], b.p[i + 1])); return h; };
  const fit = (b, court) => {
    const y = baseOf(b), top = Math.max(y, court) + GROUND;
    Object.assign(b, { H: top - y, st: 'modern', c: '#dcd8cf' });
    return { b, y, top };
  };
  const o = fit(old, Math.max(...hs(old))), w = fit(wing, hs(wing).reduce((a, b) => a + b, 0) / hs(wing).length);
  old.lh = o.top - o.y + MAIN_H + PENT.h + 1.5;
  wing.lh = w.top - w.y + WING_H + 1;
  const shops = (data.shops || []).map((s) => local(s.x, s.z)).filter(([u, v]) => u > MAIN.u0 && u < MAIN.u1 && v > MAIN.v0 && v < MAIN.v1);
  return { old: o, wing: w, shops };
}

const ringEdges = (p) => {
  let area = 0;
  const n = p.length / 2, out = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
  const sgn = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], len = Math.hypot(bx - ax, bz - az);
    if (len < 0.3) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    out.push({ ax, az, len, ux, uz, nx: uz * sgn, nz: -ux * sgn });
  }
  return out;
};

function rng(seed) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Builds the 1961 block floating on columns over the entrance court (rough-sawn cedar screens on three sides, a window
 *  wall to the north, the set-back penthouse with its joisted roof fin) and the 1971 wing's screened upper storey and
 *  clerestory, as four vertex-coloured merges. */
export function addThea(N, { M, T, group }) {
  const stucco = libraryMaterial('stucco', { vertexColors: true });
  const wood = libraryMaterial('wood', { vertexColors: true });
  const solid = M('#ffffff', { vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const glaze = M('#ffffff', { vertexColors: true, roughness: 0.3, metalness: 0.1, emissive: new THREE.Color('#ffd49a'), emissiveIntensity: 0, side: THREE.DoubleSide });
  const paints = {
    white: [stucco, '#ebe7de'], soffit: [stucco, '#d9d5cc'], column: [stucco, '#e4e0d6'],
    wall: [solid, '#463c34'], deck: [solid, '#9d978c'], roof: [solid, '#68696a'], rail: [solid, '#d2d4d0'], unit: [solid, '#a8acab'], mullion: [solid, '#3a3e42'],
    timber: [wood, '#806856'], timber2: [wood, '#6b5747'], cap: [wood, '#8e7663'],
    glass: [glaze, '#56666e'], strip: [glaze, '#2f383d'], pane: [glaze, '#3f4c53'],
  };
  const lists = new Map([[stucco, { pos: [], col: [] }], [wood, { pos: [], col: [] }], [solid, { pos: [], col: [] }], [glaze, { pos: [], col: [] }]]);
  const tint = Object.fromEntries(Object.entries(paints).map(([k, [, c]]) => [k, new THREE.Color(c)]));
  const tri = (key, ...pts) => {
    const Ls = lists.get(paints[key][0]), c = tint[key];
    for (const q of pts) { Ls.pos.push(q[0], q[1], q[2]); Ls.col.push(c.r, c.g, c.b); }
  };
  const face = (key, out, a, b, c, d) => {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const fwd = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0;
    if (fwd) tri(key, a, b, c); else tri(key, a, c, b);
    if (d) { if (fwd) tri(key, a, c, d); else tri(key, a, d, c); }
  };
  const unit = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const cube = (key, x, y, z, ry, sx, sy, sz) => {
    const a = unit.clone().applyMatrix4(T(x, y, z, ry, 0, 0, sx, sy, sz)).attributes.position.array;
    for (let i = 0; i < a.length; i += 9) tri(key, [a[i], a[i + 1], a[i + 2]], [a[i + 3], a[i + 4], a[i + 5]], [a[i + 6], a[i + 7], a[i + 8]]);
  };
  const lcube = (key, u0, u1, v0, v1, y0, y1) => {
    const [x, z] = L((u0 + u1) / 2, (v0 + v1) / 2);
    cube(key, x, (y0 + y1) / 2, z, RY, u1 - u0, y1 - y0, v1 - v0);
  };
  const obb = (u0, u1, v0, v1, y0, y1, flags) => colliders.obb(...L((u0 + u1) / 2, (v0 + v1) / 2), U[0], U[1], (u1 - u0) / 2, (v1 - v0) / 2, y0, y1, flags, GROUP);
  const UP = [0, 1, 0], DOWN = [0, -1, 0];
  const flat = (key, out, u0, u1, v0, v1, y) => {
    const P = (u, v) => { const [x, z] = L(u, v); return [x, y, z]; };
    face(key, out, P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1));
  };
  const side = (a, b, nu, nv) => {
    const [ax, az] = L(...a), [bx, bz] = L(...b), len = Math.hypot(bx - ax, bz - az);
    return { ax, az, len, ux: (bx - ax) / len, uz: (bz - az) / len, nx: U[0] * nu + V[0] * nv, nz: U[1] * nu + V[1] * nv };
  };

  // One facade run along edge e between y0 and y1: white slab bands standing `band` proud of a dark recessed wall with
  // a glazed strip, and the rough-sawn screen (3x10s with 4x6 fillers) between them; from `glassFrom` on, the run is
  // glazed instead, for the north window wall and its mitred corners.
  const run = (e, y0, y1, { band, screen = true, glassFrom = Infinity, ext = 0, seed = 0 }) => {
    const at = (s, off, y) => [e.ax + e.ux * s + e.nx * off, y, e.az + e.uz * s + e.nz * off];
    const out = [e.nx, 0, e.nz], s0 = -ext, s1 = e.len + ext, lo = y0 + 0.55, hi = y1 - 0.55;
    const ry = -Math.atan2(e.uz, e.ux);
    face('white', out, at(s0, band, y0), at(s1, band, y0), at(s1, band, lo), at(s0, band, lo));
    face('white', out, at(s0, band, hi), at(s1, band, hi), at(s1, band, y1), at(s0, band, y1));
    face('soffit', DOWN, at(s0, 0, y0), at(s1, 0, y0), at(s1, band, y0), at(s0, band, y0));
    face('soffit', DOWN, at(s0, 0, hi), at(s1, 0, hi), at(s1, band, hi), at(s0, band, hi));
    face('white', UP, at(s0, 0, lo), at(s1, 0, lo), at(s1, band, lo), at(s0, band, lo));
    const g = Math.max(0, Math.min(glassFrom, e.len));
    if (g > 0) {
      face('wall', out, at(0, 0, lo), at(g, 0, lo), at(g, 0, hi), at(0, 0, hi));
      if (g > 0.8) face('strip', out, at(0.3, 0.02, lo + 0.75), at(g - 0.3, 0.02, lo + 0.75), at(g - 0.3, 0.02, lo + 2.2), at(0.3, 0.02, lo + 2.2));
    }
    if (g < e.len) {
      face('glass', out, at(g, 0.05, lo), at(e.len, 0.05, lo), at(e.len, 0.05, hi), at(g, 0.05, hi));
      for (let s = g; s < e.len - 0.2; s += 1.5) cube('mullion', ...at(s, 0.08, (lo + hi) / 2), ry, 0.07, hi - lo, 0.08);
      const [mx, , mz] = at((g + e.len) / 2, 0.08, 0);
      cube('mullion', mx, lo + 0.9, mz, ry, e.len - g, 0.06, 0.08);
    }
    if (!screen || g < 1) return;
    const r = rng(seed);
    for (let s = PITCH / 2, k = 0; s < g - 0.05; s += PITCH, k++) {
      const d = k % 2 ? band * 0.6 : band - 0.02, w = k % 2 ? 0.1 : 0.075;
      const key = r() < 0.5 ? 'timber' : 'timber2', s0 = s - w / 2, s1 = s + w / 2, o0 = band - d;
      face(key, out, at(s0, band, lo), at(s1, band, lo), at(s1, band, hi), at(s0, band, hi));
      face(key, [-e.ux, 0, -e.uz], at(s0, o0, lo), at(s0, band, lo), at(s0, band, hi), at(s0, o0, hi));
      face(key, [e.ux, 0, e.uz], at(s1, o0, lo), at(s1, band, lo), at(s1, band, hi), at(s1, o0, hi));
    }
    cube('cap', ...at(g / 2, band / 2, hi - 0.08), ry, g, 0.16, band);
  };

  const { old, wing, shops } = N;
  const g = old.top, t = g + MAIN_H, td = t - 0.35;
  const sides = [
    side([MAIN.u0, MAIN.v0], [MAIN.u1, MAIN.v0], 0, -1),
    side([MAIN.u1, MAIN.v0], [MAIN.u1, MAIN.v1], 1, 0),
    side([MAIN.u1, MAIN.v1], [MAIN.u0, MAIN.v1], 0, 1),
    side([MAIN.u0, MAIN.v0], [MAIN.u0, MAIN.v1], -1, 0),
  ];
  sides.forEach((e, i) => run(e, g, t, { band: 0.35, screen: i !== 2, glassFrom: i === 0 ? Infinity : i === 2 ? 0 : e.len - CORNER, seed: 401 + i }));
  flat('soffit', DOWN, MAIN.u0, MAIN.u1, MAIN.v0, MAIN.v1, g);
  flat('deck', UP, MAIN.u0 + 0.35, MAIN.u1 - 0.35, MAIN.v0 + 0.35, MAIN.v1 - 0.35, td);
  for (const e of sides) {
    const at = (s, off, y) => [e.ax + e.ux * s + e.nx * off, y, e.az + e.uz * s + e.nz * off];
    face('white', UP, at(0, 0.35, t), at(e.len, 0.35, t), at(e.len, -0.35, t), at(0, -0.35, t));
    face('white', [-e.nx, 0, -e.nz], at(0, -0.35, td), at(e.len, -0.35, td), at(e.len, -0.35, t), at(0, -0.35, t));
    const ry = -Math.atan2(e.uz, e.ux), n = Math.ceil(e.len / 1.4);
    for (let k = 0; k <= n; k++) cube('rail', ...at((k * e.len) / n, 0, t + 0.5), ry, 0.05, 1.0, 0.05);
    cube('rail', ...at(e.len / 2, 0, t + 1.0), ry, e.len, 0.06, 0.08);
    cube('rail', ...at(e.len / 2, 0, t + 0.12), ry, e.len, 0.04, 0.04);
    const [cx, , cz] = at(e.len / 2, 0, 0);
    colliders.obb(cx, cz, e.ux, e.uz, e.len / 2, 0.1, t, t + 1.05, POST, GROUP);
  }
  obb(MAIN.u0, MAIN.u1, MAIN.v0, MAIN.v1, g, td, ARCH);

  const cols = [];
  for (const [v, south] of [[MAIN.v0 + 0.45, true], [MAIN.v1 - 0.45, false]]) {
    for (let k = 0; k <= 5; k++) {
      const u = MAIN.u0 + 0.45 + (k * (MAIN.u1 - MAIN.u0 - 0.9)) / 5;
      if (shops.some(([su, sv]) => sv < 8.4 === south && Math.abs(su - u) < 3.2)) continue;
      cols.push([u, v]);
    }
  }
  for (let k = 1; k < 3; k++) cols.push([MAIN.u1 - 0.45, MAIN.v0 + (k * (MAIN.v1 - MAIN.v0)) / 3]);
  for (const [u, v] of cols) {
    const [x, z] = L(u, v), y0 = heightAt(x, z) - 0.2;
    cube('column', x, (y0 + g) / 2, z, RY, 0.3, g - y0, 0.3);
    colliders.obb(x, z, U[0], U[1], 0.15, 0.15, y0, g, POST, GROUP);
  }

  const ph = td + PENT.h;
  [
    side([PENT.u0, PENT.v0], [PENT.u1, PENT.v0], 0, -1),
    side([PENT.u1, PENT.v0], [PENT.u1, PENT.v1], 1, 0),
    side([PENT.u1, PENT.v1], [PENT.u0, PENT.v1], 0, 1),
    side([PENT.u0, PENT.v0], [PENT.u0, PENT.v1], -1, 0),
  ].forEach((e, i) => {
    const at = (s, off, y) => [e.ax + e.ux * s + e.nx * off, y, e.az + e.uz * s + e.nz * off], out = [e.nx, 0, e.nz];
    face('white', out, at(0, 0, td), at(e.len, 0, td), at(e.len, 0, ph), at(0, 0, ph));
    const bay = 3, n = Math.floor(e.len / bay), wide = i === 2;
    for (let k = 0; k < n; k++) {
      const c = (e.len - n * bay) / 2 + bay * (k + 0.5), door = !wide && k % 3 === 1;
      const w = wide ? 2.3 : door ? 1.0 : 1.5, y0 = door ? td : td + 0.9, y1 = td + 2.2;
      face('pane', out, at(c - w / 2, 0.03, y0), at(c + w / 2, 0.03, y0), at(c + w / 2, 0.03, y1), at(c - w / 2, 0.03, y1));
    }
  });
  const E = PENT.eave, rt = ph + 0.3;
  lcube('white', PENT.u0 - E, PENT.u1 + E, PENT.v0 - E, PENT.v1 + E, ph, rt);
  flat('roof', UP, PENT.u0 - E + 0.15, PENT.u1 + E - 0.15, PENT.v0 - E + 0.15, PENT.v1 + E - 0.15, rt + 0.01);
  for (let u = PENT.u0 - E + 0.3; u < PENT.u1 + E; u += 0.9) {
    lcube('white', u - 0.05, u + 0.05, PENT.v0 - E - 1.1, PENT.v0 - E, ph + 0.05, rt - 0.05);
    lcube('white', u - 0.05, u + 0.05, PENT.v1 + E, PENT.v1 + E + 1.1, ph + 0.05, rt - 0.05);
  }
  obb(PENT.u0 - E, PENT.u1 + E, PENT.v0 - E, PENT.v1 + E, td, rt, ARCH);
  for (const [u, v, a, b] of UNITS) {
    lcube('unit', u - a / 2, u + a / 2, v - b / 2, v + b / 2, rt, rt + 1.2);
    obb(u - a / 2, u + a / 2, v - b / 2, v + b / 2, rt, rt + 1.2, ARCH);
  }

  const wg = wing.top, wt = wg + WING_H;
  const inOld = (x, z) => { const [u, v] = local(x, z); return u > MAIN.u0 && u < MAIN.u1 && v > MAIN.v0 && v < MAIN.v1; };
  for (const e of ringEdges(wing.b.p)) {
    const cx = e.ax + (e.ux * e.len) / 2, cz = e.az + (e.uz * e.len) / 2;
    if (inOld(cx + e.nx * 0.6, cz + e.nz * 0.6)) continue;
    run(e, wg, wt, { band: 0.3, screen: e.len > 2.5, ext: 0.3, seed: Math.round(e.ax * 7 + e.az * 13) });
    const at = (s, off) => [e.ax + e.ux * s + e.nx * off, wt, e.az + e.uz * s + e.nz * off];
    face('white', UP, at(-0.3, 0.3), at(e.len + 0.3, 0.3), at(e.len + 0.3, 0), at(-0.3, 0));
  }
  const pts = [];
  for (let i = 0; i < wing.b.p.length; i += 2) pts.push(new THREE.Vector2(wing.b.p[i], wing.b.p[i + 1]));
  for (const tr of THREE.ShapeUtils.triangulateShape(pts, [])) {
    face('deck', UP, ...tr.map((k) => [pts[k].x, wt - 0.02, pts[k].y]));
    face('soffit', DOWN, ...tr.map((k) => [pts[k].x, wg, pts[k].y]));
  }
  for (const [u0, u1, v0, v1] of WING_RECTS) obb(u0, u1, v0, v1, wg, wt, ARCH);

  const lt = wt + LOFT.h, F = LOFT.eave;
  lcube('pane', LOFT.u0, LOFT.u1, LOFT.v0, LOFT.v1, wt, lt);
  for (let u = LOFT.u0; u <= LOFT.u1 + 0.01; u += 2.6) {
    lcube('white', u - 0.12, u + 0.12, LOFT.v0 - 0.02, LOFT.v0 + 0.22, wt, lt);
    lcube('white', u - 0.12, u + 0.12, LOFT.v1 - 0.22, LOFT.v1 + 0.02, wt, lt);
  }
  lcube('white', LOFT.u0 - F, LOFT.u1 + F, LOFT.v0 - F, LOFT.v1 + F, lt, lt + 0.3);
  flat('roof', UP, LOFT.u0 - F + 0.15, LOFT.u1 + F - 0.15, LOFT.v0 - F + 0.15, LOFT.v1 + F - 0.15, lt + 0.31);
  for (let u = LOFT.u0 - F + 0.3; u < LOFT.u1 + F; u += 0.9) {
    lcube('white', u - 0.05, u + 0.05, LOFT.v0 - F - 0.9, LOFT.v0 - F, lt + 0.05, lt + 0.25);
    lcube('white', u - 0.05, u + 0.05, LOFT.v1 + F, LOFT.v1 + F + 0.9, lt + 0.05, lt + 0.25);
  }
  obb(LOFT.u0 - F, LOFT.u1 + F, LOFT.v0 - F, LOFT.v1 + F, wt, lt + 0.3, ARCH);

  const meshes = [];
  for (const [mat, { pos, col }] of lists) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    for (const m of tiled(group, geo, mat)) { m.castShadow = true; m.receiveShadow = true; meshes.push(m); }
  }
  return { meshes, setGlow(v) { glaze.emissiveIntensity = v * 0.6; } };
}
