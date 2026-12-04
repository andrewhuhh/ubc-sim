import * as THREE from 'three';
import { baseOf, heightAt } from '../world/terrain.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { tiled } from '../render/far.js';
import { skinnedMaterial } from '../buildings/materials.js';
import { SKIN } from '../buildings/materialdata.js';

// Brock Hall (Sharp & Thompson 1940, Student Services east wing 1991-93), fitted to the OSM footprint and Esri z20
// imagery. Local frame: origin at the north-west corner, u runs south-south-east along East Mall, v runs
// east-north-east away from it.
const O = [-595.4, -910.6], U = [0.4848, 0.8746], V = [0.8746, -0.4848];
const GROUP = 'brock';
const HALL = { u0: 12, u1: 42.8, v0: 2.9, v1: 21, eave: 7, ridge: 14.2, hip: 3, over: 0.6 };
const ROTUNDA = [[67, 43.9], [67.3, 46.8], [69.7, 47.4], [71.6, 48.8], [72.5, 50], [73.4, 52.2], [73.4, 54.7], [72.6, 56.9], [70.9, 58.7], [68.6, 59.8], [67.2, 59.9], [67.2, 62.2]];
const PARTS = [
  { H: 11.2, floor: 4.2, roof: 'brown', ring: [[0, 0], [12, 0], [12, 30.2], [4.5, 30.2], [4.4, 25.5], [1.2, 25.6], [1.2, 21.3], [-2.1, 21.3], [-2.1, 6.4], [0.1, 6.4]] },
  { H: HALL.eave, ring: [[12, 2.9], [42.8, 2.9], [42.8, 21], [12, 21]] },
  { H: HALL.eave, ring: [[12, 21], [42.8, 21], [42.8, 32], [12, 32]] },
  { H: 8.6, floor: 2.8, roof: 'brown', ring: [[42.8, 2.9], [42.7, -1.1], [54.2, -1.1], [54.2, 7.2], [56.7, 7.2], [56.7, 17.1], [53.7, 17.1], [53.8, 24.4], [50.5, 24.4], [50.5, 32], [42.8, 32]] },
  { H: 12.6, floor: 2.8, roof: 'pale', ring: [[3.3, 30.2], [12, 30.2], [12, 32], [50.5, 32], [50.6, 43.9], [50.6, 62.2], [42.7, 62.2], [42.8, 65.6], [35.6, 67.8], [29.6, 68.9], [24.8, 68.8], [18, 67.6], [14.6, 66.6], [12.5, 65.3], [12.5, 62.9], [6.2, 63], [5.6, 45.6], [3.5, 44.9]] },
  { H: 9.8, floor: 2.8, roof: 'pale', glazed: true, ring: [[50.6, 43.9], ...ROTUNDA, [50.6, 62.2]] },
];
const BAYS = 7, BAY_U0 = 15.2, BAY = 4.1;
const DOORS = new Set([0, 2, 3, 4, 6]);

const L = (u, v) => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];

function inside(flat, x, z) {
  let s = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i], zi = flat[i + 1], xj = flat[j], zj = flat[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) s = !s;
  }
  return s;
}

/** Cuts the generic Brock Hall shell down to a cream stucco storey up to the hall's eave, so it keeps its interior and
 *  storefronts while addBrock draws the roof and the upper wings on top. */
export function prepareBrock(data) {
  const b = data.buildings.find((r) => r.n === 'Brock Hall' && inside(r.p, ...L(30, 12)));
  if (!b) return null;
  Object.assign(b, { H: HALL.eave, st: 'standard', c: '#efe8d6', lh: HALL.ridge + 1, bare: true });
  return { y: baseOf(b) };
}

/** Builds Brock Hall: the 1940 cream stucco hall with its steep shingled hip roof, brick chimneys and tall timber
 *  windows over a granite base, the three-storey north wing, the low wings behind it and the 1993 east wing with
 *  its rotunda, all in one skinned mesh plus one glazing mesh. */
export function addBrock(N, { M, box, T, group }) {
  const side = THREE.DoubleSide;
  const skinned = skinnedMaterial({ side });
  const glaze = M('#ffffff', { vertexColors: true, roughness: 0.3, metalness: 0.1, emissive: new THREE.Color('#ffd7a0'), emissiveIntensity: 0, side });
  const paints = {
    wall: [skinned, '#f7f0dc', SKIN.stucco], stone: [skinned, '#77746e', SKIN.stone], brown: [skinned, '#6b5e57', SKIN['roof-gravel']],
    pale: [skinned, '#c7c8c3', SKIN['roof-membrane']], brick: [skinned, '#8e4b39', SKIN['brick-red']], shingle: [skinned, '#5a5753', 0],
    ridge: [skinned, '#47423e', 0], trim: [skinned, '#f1ede3', 0], frame: [skinned, '#4a4641', 0], door: [skinned, '#b5612f', 0],
    timber: [skinned, '#a65e2e', 0], steel: [skinned, '#3b3f43', 0], unit: [skinned, '#a3a7a8', 0],
    win: [glaze, '#5f6b72'], hallWin: [glaze, '#66737a'], sky: [glaze, '#9fbcbf'],
  };
  const lists = new Map([[skinned, { pos: [], col: [], skin: [] }], [glaze, { pos: [], col: [] }]]);
  const tint = Object.fromEntries(Object.entries(paints).map(([k, [, c]]) => [k, new THREE.Color(c)]));
  const tri = (key, ...pts) => {
    const [mat, , sk] = paints[key], Lm = lists.get(mat), c = tint[key];
    for (const q of pts) {
      Lm.pos.push(q[0], q[1], q[2]);
      Lm.col.push(c.r, c.g, c.b);
      if (Lm.skin) Lm.skin.push(sk);
    }
  };
  const quad = (key, a, b, c, d) => tri(key, a, b, c, a, c, d);
  const put = (key, geo, mx) => {
    const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(mx), a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 9) tri(key, [a[i], a[i + 1], a[i + 2]], [a[i + 3], a[i + 4], a[i + 5]], [a[i + 6], a[i + 7], a[i + 8]]);
  };
  const P = (u, v, y) => { const [x, z] = L(u, v); return [x, y, z]; };
  const y = N.y, base = y + HALL.eave;
  const rings = PARTS.map((p) => p.ring.flatMap(([u, v]) => L(u, v)));
  const yaw = Math.atan2(U[0], U[1]);

  const edges = (part, ring) => {
    const out = [], n = ring.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = ring[i * 2], az = ring[i * 2 + 1], bx = ring[j * 2], bz = ring[j * 2 + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.3) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      let nx = -uz, nz = ux;
      if (inside(ring, (ax + bx) / 2 + nx * 0.2, (az + bz) / 2 + nz * 0.2)) { nx = -nx; nz = -nz; }
      const mx = (ax + bx) / 2 + nx * 0.6, mz = (az + bz) / 2 + nz * 0.6;
      const k = rings.findIndex((r, ri) => PARTS[ri] !== part && inside(r, mx, mz));
      out.push({ ax, az, ux, uz, nx, nz, len, cover: k < 0 ? 0 : PARTS[k].H });
    }
    return out;
  };
  const face = (key, e, s0, s1, y0, y1, off = 0) => {
    const at = (s, yy) => [e.ax + e.ux * s + e.nx * off, yy, e.az + e.uz * s + e.nz * off];
    if (-e.uz * e.nx + e.ux * e.nz > 0) quad(key, at(s0, y0), at(s1, y0), at(s1, y1), at(s0, y1));
    else quad(key, at(s1, y0), at(s0, y0), at(s0, y1), at(s1, y1));
  };
  const flat = (key, ring, yy) => {
    const pts = [];
    for (let i = 0; i < ring.length; i += 2) pts.push(new THREE.Vector2(ring[i], ring[i + 1]));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const A = pts[a], B = pts[b], C = pts[c];
      const up = (B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y) > 0;
      const q = (p) => [p.x, yy, p.y];
      if (up) tri(key, q(A), q(B), q(C)); else tri(key, q(A), q(C), q(B));
    }
  };

  PARTS.forEach((part, pi) => {
    const ring = rings[pi], top = y + part.H;
    if (!part.roof) return;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [u, v] of part.ring) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    colliders.obb(...L((u0 + u1) / 2, (v0 + v1) / 2), U[0], U[1], (u1 - u0) / 2, (v1 - v0) / 2, top - 0.3, top, ARCH, GROUP);
    for (const e of edges(part, ring)) {
      face('wall', e, 0, e.len, base, top + 0.5);
      face('trim', e, 0, e.len, top + 0.3, top + 0.5, 0.06);
      colliders.obb(e.ax + e.ux * e.len / 2, e.az + e.uz * e.len / 2, e.ux, e.uz, e.len / 2, 0.15, base, top + 0.5, ARCH, GROUP);
      if (e.len < 2) continue;
      const bay = part.glazed ? 2.4 : 3, n = Math.floor((e.len - 0.8) / bay);
      if (n < 1) continue;
      const pad = (e.len - n * bay) / 2;
      for (let f = 0; ; f++) {
        const y0 = base + f * part.floor + (part.glazed ? 0.3 : 0.8), y1 = base + (f + 1) * part.floor - (part.glazed ? 0.3 : 0.6);
        if (y1 > top - 0.2) break;
        if (y0 < y + e.cover + 0.3) continue;
        for (let k = 0; k < n; k++) {
          const s = pad + (k + 0.5) * bay, w = part.glazed ? 2.1 : 1.25;
          face('frame', e, s - w / 2 - 0.1, s + w / 2 + 0.1, y0 - 0.1, y1 + 0.1, 0.05);
          face('win', e, s - w / 2, s + w / 2, y0, y1, 0.08);
          if (!part.glazed) face('frame', e, s - 0.04, s + 0.04, y0, y1, 0.1);
        }
      }
    }
    flat(part.roof, ring, top);
  });

  {
    const { u0, u1, v0, v1, eave, ridge, hip, over: o } = HALL, vm = (v0 + v1) / 2, e = y + eave, r = y + ridge;
    quad('shingle', P(u0 - o, v0 - o, e), P(u1 + o, v0 - o, e), P(u1 - hip, vm, r), P(u0 + hip, vm, r));
    quad('shingle', P(u1 + o, v1 + o, e), P(u0 - o, v1 + o, e), P(u0 + hip, vm, r), P(u1 - hip, vm, r));
    tri('shingle', P(u0 - o, v1 + o, e), P(u0 - o, v0 - o, e), P(u0 + hip, vm, r));
    tri('shingle', P(u1 + o, v0 - o, e), P(u1 + o, v1 + o, e), P(u1 - hip, vm, r));
    const ws = (vm - v0 + o) / (r - e);
    for (let k = 1; k < 6; k++) {
      const t = k / 6, yy = e + t * (r - e), dv = t * (vm - v0 + o), du = t * (hip + o);
      quad('ridge', P(u0 - o + du, v0 - o + dv, yy + 0.02), P(u1 + o - du, v0 - o + dv, yy + 0.02), P(u1 + o - du, v0 - o + dv + 0.12, yy + 0.12 / ws + 0.02), P(u0 - o + du, v0 - o + dv + 0.12, yy + 0.12 / ws + 0.02));
    }
    quad('ridge', P(u0 + hip, vm - 0.15, r + 0.12), P(u1 - hip, vm - 0.15, r + 0.12), P(u1 - hip, vm + 0.15, r + 0.12), P(u0 + hip, vm + 0.15, r + 0.12));
    for (const [u, v, h] of [[u0 + 2.4, vm, r + 1.8], [u1 - 2.4, vm, r + 1.5]]) {
      put('brick', box(1.5, h - e, 0.95), T(...P(u, v, (h + e) / 2), yaw));
      put('trim', box(1.75, 0.3, 1.2), T(...P(u, v, h - 0.6), yaw));
      put('brick', box(1.7, 0.25, 1.15), T(...P(u, v, h - 0.05), yaw));
    }
    const wy0 = y + 1.2, wy1 = y + 6.0, w = 2.0;
    const west = { ax: L(u0, v0)[0], az: L(u0, v0)[1], ux: U[0], uz: U[1], nx: -V[0], nz: -V[1] };
    face('wall', west, 0, u1 - u0, y - 0.6, e - 0.02, 0.03);
    face('stone', west, 0, u1 - u0, y - 0.6, y + 0.9, 0.04);
    for (let k = 0; k < BAYS; k++) {
      const s = BAY_U0 + k * BAY - u0, door = DOORS.has(k), g0 = door ? y + 3.2 : wy0;
      face('frame', west, s - w / 2 - 0.15, s + w / 2 + 0.15, (door ? y + 0.6 : wy0) - 0.15, wy1 + 0.15, 0.05);
      face('hallWin', west, s - w / 2, s + w / 2, g0, wy1, 0.08);
      for (const d of [-w / 6, w / 6]) face('frame', west, s + d - 0.04, s + d + 0.04, g0, wy1, 0.1);
      for (let yy = g0 + 0.72; yy < wy1 - 0.3; yy += 0.72) face('frame', west, s - w / 2, s + w / 2, yy - 0.04, yy + 0.04, 0.1);
      if (door) {
        face('door', west, s - 0.95, s + 0.95, y + 0.6, y + 3.0, 0.09);
        face('frame', west, s - 0.03, s + 0.03, y + 0.6, y + 3.0, 0.11);
      }
    }
    face('trim', west, -0.6, u1 - u0 + 0.6, e - 0.35, e, 0.12);
  }

  {
    const PU0 = 22, PU1 = 36.5, out = 3.2, py = y + 3.5;
    for (let u = PU0; u <= PU1 + 0.01; u += 0.9) put('timber', box(0.14, 0.3, out + 0.6), T(...P(u, HALL.v0 - out / 2 + 0.1, py), yaw));
    for (const v of [HALL.v0 - out + 0.2, HALL.v0 - 0.4]) put('timber', box(PU1 - PU0 + 1, 0.36, 0.22), T(...P((PU0 + PU1) / 2, v, py - 0.3), yaw + Math.PI / 2));
    for (const u of [PU0 + 0.3, (PU0 * 2 + PU1) / 3, (PU0 + PU1 * 2) / 3, PU1 - 0.3]) {
      const [x, z] = L(u, HALL.v0 - out + 0.2), g = heightAt(x, z);
      put('steel', box(0.16, py - g, 0.16), T(x, (py + g) / 2 - 0.15, z, yaw));
      colliders.cyl(x, z, 0.12, g, py, POST, GROUP);
    }
  }

  {
    const v = -4.6;
    for (const [s0, s1] of [[13.2, 26.6], [31.6, 41.8]]) {
      const [x, z] = L((s0 + s1) / 2, v), hs = [heightAt(...L(s0, v)), heightAt(...L(s1, v)), heightAt(x, z)];
      const g = Math.min(...hs) - 0.4, top = Math.max(...hs) + 1;
      put('stone', box(s1 - s0, top - g, 0.55), T(x, (top + g) / 2, z, yaw + Math.PI / 2));
      colliders.obb(x, z, U[0], U[1], (s1 - s0) / 2, 0.28, g, top, ARCH, GROUP);
    }
  }

  for (const [u, v, w, d, h] of [[6, 14, 3.5, 2.2, 1.4], [30, 26.5, 4, 2, 1.1], [48, 10, 2.5, 2.5, 1.6], [22, 40, 5, 3, 1.6], [38, 56, 3, 3, 1.3]]) {
    const part = PARTS.find((p, i) => inside(rings[i], ...L(u, v)));
    put('unit', box(d, h, w), T(...P(u, v, y + part.H + h / 2), yaw));
  }
  {
    const top = y + PARTS[4].H, s0 = 15, s1 = 48, a = 49, b = 53, c = 51, h = 1.5;
    quad('sky', P(s0, a, top), P(s1, a, top), P(s1, c, top + h), P(s0, c, top + h));
    quad('sky', P(s1, b, top), P(s0, b, top), P(s0, c, top + h), P(s1, c, top + h));
    tri('sky', P(s0, a, top), P(s0, c, top + h), P(s0, b, top));
    tri('sky', P(s1, b, top), P(s1, c, top + h), P(s1, a, top));
  }

  for (const [mat, Lm] of lists) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(Lm.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(Lm.col, 3));
    if (Lm.skin) g.setAttribute('aSkin', new THREE.Float32BufferAttribute(Lm.skin, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    for (const t of tiled(group, g, mat)) { t.castShadow = true; t.receiveShadow = true; }
  }
  return { setGlow(v) { glaze.emissiveIntensity = v * 0.6; } };
}
