import * as THREE from 'three';
import { baseOf } from '../world/terrain.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { tiled } from '../render/far.js';
import { libraryMaterial } from '../buildings/materials.js';

// UBC Student Recreation Centre (Henriquez Partners / IBI Group, 1995), fitted to the OSM footprint and Esri z20 imagery,
// heights read from Commons photos (UBC_Student_Recreation_Ctr_2009.jpg, SRC-at-UBC.jpg). The OSM record stays the
// two-storey podium (glazed base, curved concrete wing to the south-west); this adds the upper triple-court gym hall on
// top of it: brick band, clerestory glazing, concrete piers, the bow-truss barrel roof and the stair tower at the north-east
// end. Local frame: origin at the footprint's west corner, u runs east-north-east along the Student Union Blvd facade,
// v south-south-east across the hall.
const O = [-360.3, -865.3], U = [0.872, -0.49], V = [0.49, 0.872];
const HALL = { u0: 5, u1: 59.5, v0: 0.06, v1: 31.5 };
const BASE = 7.5, EAVE = 14.6, RISE = 4.2, EDGE = 0.35, EAVES = 1.4, GABLE = 2.6, BAY = 5.45;
const BRICK = { nw: 11.4, se: 13.2 };
const TOWER = { u0: 57.5, u1: 61.5, v0: 27, v1: 37, hi: 18.6, lo: 15.2 };
const SEGS = 14;
const GROUP = 'reccentre';

const L = (u, v) => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];

/** Turns the Student Recreation Centre's OSM record into the podium the gym hall sits on. */
export function prepareRecCentre(data) {
  const b = data.buildings.find((r) => r.n === 'Student Recreation Centre');
  if (!b) return null;
  Object.assign(b, { H: BASE, mt: 'concrete', c: '#bdbab2', lh: EAVE + RISE + 1 });
  return { b, y: baseOf(b) };
}

/** Builds the gym hall over the podium into one vertex-coloured mesh per material: brick and clerestory walls between
 *  concrete piers, the barrel roof whose lens-shaped bow-truss ends overhang the gables, and the sloped stair tower. */
export function addRecCentre(N, { M, group }) {
  const { y } = N;
  const glaze = M('#ffffff', { vertexColors: true, roughness: 0.3, metalness: 0.1, emissive: new THREE.Color('#ffd9a8'), emissiveIntensity: 0 });
  const brick = libraryMaterial('brick-red', { vertexColors: true });
  const conc = libraryMaterial('concrete-precast', { vertexColors: true });
  const seam = libraryMaterial('metal-seam', { vertexColors: true });
  const paints = {
    brick: [brick, '#a2533f'], pier: [conc, '#c9c6bf'], gable: [conc, '#bdbab3'], soffit: [conc, '#d8d6d0'], mullion: [conc, '#8e9a98'],
    roof: [seam, '#d3d8da'], fascia: [seam, '#e6e9ea'], glass: [glaze, '#6f9690'],
  };
  const pos = new Map([brick, conc, seam, glaze].map((mat) => [mat, []]));
  const col = new Map([brick, conc, seam, glaze].map((mat) => [mat, []]));
  const tint = Object.fromEntries(Object.entries(paints).map(([k, [, c]]) => [k, new THREE.Color(c)]));
  const tri = (key, a, b, c, n) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const fx = e1[1] * e2[2] - e1[2] * e2[1], fy = e1[2] * e2[0] - e1[0] * e2[2], fz = e1[0] * e2[1] - e1[1] * e2[0];
    const mat = paints[key][0], t = tint[key];
    for (const q of fx * n[0] + fy * n[1] + fz * n[2] < 0 ? [a, c, b] : [a, b, c]) {
      pos.get(mat).push(q[0], q[1], q[2]);
      col.get(mat).push(t.r, t.g, t.b);
    }
  };
  const quad = (key, a, b, c, d, n) => { tri(key, a, b, c, n); tri(key, a, c, d, n); };
  const P = (u, v, h) => { const [x, z] = L(u, v); return [x, y + h, z]; };
  const out = (du, dv) => [U[0] * du + V[0] * dv, 0, U[1] * du + V[1] * dv];
  const UP = [0, 1, 0], DOWN = [0, -1, 0];
  const pier = (u0, u1, v0, v1, h0, h1) => {
    quad('pier', P(u0, v0, h0), P(u1, v0, h0), P(u1, v0, h1), P(u0, v0, h1), out(0, -1));
    quad('pier', P(u0, v1, h0), P(u1, v1, h0), P(u1, v1, h1), P(u0, v1, h1), out(0, 1));
    quad('pier', P(u0, v0, h0), P(u0, v1, h0), P(u0, v1, h1), P(u0, v0, h1), out(-1, 0));
    quad('pier', P(u1, v0, h0), P(u1, v1, h0), P(u1, v1, h1), P(u1, v0, h1), out(1, 0));
  };
  const { u0, u1, v0, v1 } = HALL;

  for (const [v, side] of [[v0, 'nw'], [v1, 'se']]) {
    const s = side === 'nw' ? -1 : 1, n = out(0, s), top = BRICK[side], o = v + s * 0.06, tm = (top + EAVE) / 2;
    quad('brick', P(u0, v, BASE), P(u1, v, BASE), P(u1, v, top), P(u0, v, top), n);
    quad('glass', P(u0, v, top), P(u1, v, top), P(u1, v, EAVE), P(u0, v, EAVE), n);
    quad('mullion', P(u0, o, tm - 0.06), P(u1, o, tm - 0.06), P(u1, o, tm + 0.06), P(u0, o, tm + 0.06), n);
    for (let u = u0 + 0.9; u < u1 - 0.5; u += 0.9) quad('mullion', P(u - 0.05, o, top), P(u + 0.05, o, top), P(u + 0.05, o, EAVE), P(u - 0.05, o, EAVE), n);
    const sill = v + s * 0.3;
    quad('pier', P(u0, sill, top - 0.35), P(u1, sill, top - 0.35), P(u1, sill, top), P(u0, sill, top), n);
    quad('pier', P(u0, v, top - 0.35), P(u1, v, top - 0.35), P(u1, sill, top - 0.35), P(u0, sill, top - 0.35), DOWN);
    quad('pier', P(u0, v, top), P(u1, v, top), P(u1, sill, top), P(u0, sill, top), UP);
    const bays = Math.round((u1 - u0) / BAY);
    for (let k = 0; k <= bays; k++) {
      const u = u0 + ((u1 - u0) * k) / bays, a = Math.max(u0, u - 0.35), b = Math.min(u1, u + 0.35);
      const w0 = Math.min(v, v + s * 0.45), w1 = Math.max(v, v + s * 0.45);
      pier(a, b, w0, w1, side === 'nw' ? 0 : BASE, EAVE);
      if (side !== 'nw') continue;
      const [cx, cz] = L((a + b) / 2, (w0 + w1) / 2);
      colliders.obb(cx, cz, U[0], U[1], (b - a) / 2, 0.23, y, y + EAVE, POST, GROUP);
    }
  }
  for (const [u, n] of [[u0, out(-1, 0)], [u1, out(1, 0)]]) {
    quad('gable', P(u, v0, BASE), P(u, v1, BASE), P(u, v1, EAVE - 1.6), P(u, v0, EAVE - 1.6), n);
    quad('glass', P(u, v0, EAVE - 1.6), P(u, v1, EAVE - 1.6), P(u, v1, EAVE), P(u, v0, EAVE), n);
    for (let v = v0 + 1.5; v < v1 - 0.5; v += 1.5) quad('mullion', P(u, v - 0.05, EAVE - 1.6), P(u, v + 0.05, EAVE - 1.6), P(u, v + 0.05, EAVE), P(u, v - 0.05, EAVE), n);
  }

  const ra = v0 - EAVES, rb = v1 + EAVES, mid = (ra + rb) / 2, half = (rb - ra) / 2, ea = u0 - GABLE, eb = u1 + GABLE;
  const crown = (v) => EAVE + EDGE + RISE * (1 - ((v - mid) / half) ** 2);
  for (let i = 0; i < SEGS; i++) {
    const va = ra + ((rb - ra) * i) / SEGS, vb = ra + ((rb - ra) * (i + 1)) / SEGS, ha = crown(va), hb = crown(vb);
    quad('roof', P(ea, va, ha), P(eb, va, ha), P(eb, vb, hb), P(ea, vb, hb), UP);
    for (const [u, n] of [[ea, out(-1, 0)], [eb, out(1, 0)]]) quad('fascia', P(u, va, EAVE), P(u, vb, EAVE), P(u, vb, hb), P(u, va, ha), n);
  }
  for (const [v, n] of [[ra, out(0, -1)], [rb, out(0, 1)]]) quad('fascia', P(ea, v, EAVE), P(eb, v, EAVE), P(eb, v, EAVE + EDGE), P(ea, v, EAVE + EDGE), n);
  quad('soffit', P(ea, ra, EAVE), P(eb, ra, EAVE), P(eb, rb, EAVE), P(ea, rb, EAVE), DOWN);

  const T = TOWER;
  quad('gable', P(T.u0, T.v0, BASE), P(T.u1, T.v0, BASE), P(T.u1, T.v0, T.hi), P(T.u0, T.v0, T.hi), out(0, -1));
  quad('gable', P(T.u0, T.v1, BASE), P(T.u1, T.v1, BASE), P(T.u1, T.v1, T.lo), P(T.u0, T.v1, T.lo), out(0, 1));
  for (const [u, n] of [[T.u0, out(-1, 0)], [T.u1, out(1, 0)]]) quad('gable', P(u, T.v0, BASE), P(u, T.v1, BASE), P(u, T.v1, T.lo), P(u, T.v0, T.hi), n);
  quad('gable', P(T.u0, T.v0, T.hi), P(T.u1, T.v0, T.hi), P(T.u1, T.v1, T.lo), P(T.u0, T.v1, T.lo), UP);

  const [hx, hz] = L((u0 + u1) / 2, (v0 + v1) / 2);
  colliders.obb(hx, hz, U[0], U[1], (u1 - u0) / 2, (v1 - v0) / 2, y + BASE, y + EAVE, ARCH, GROUP);
  const planes = [];
  for (const t of [-0.8, -0.4, 0, 0.4, 0.8]) {
    const b = (-2 * RISE * t) / half;
    planes.push(0, b, y + EAVE + EDGE + RISE * (1 - t * t) - b * t * half);
  }
  const [rx, rz] = L((ea + eb) / 2, mid);
  colliders.roof(rx, rz, U[0], U[1], (eb - ea) / 2, half, y + EAVE - 0.3, planes, GROUP);
  const [tx, tz] = L((T.u0 + T.u1) / 2, (T.v0 + T.v1) / 2);
  colliders.obb(tx, tz, U[0], U[1], (T.u1 - T.u0) / 2, (T.v1 - T.v0) / 2, y + BASE, y + T.lo, ARCH, GROUP);

  for (const [mat, p] of pos) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col.get(mat), 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    for (const t of tiled(group, g, mat)) { t.castShadow = true; t.receiveShadow = true; }
  }
  return { setGlow(v) { glaze.emissiveIntensity = v * 0.6; } };
}
