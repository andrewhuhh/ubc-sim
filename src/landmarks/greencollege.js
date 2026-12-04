import * as THREE from 'three';
import { colliders, ARCH } from '../world/colliders.js';
import { baseOf } from '../world/terrain.js';
import { pointInRing } from '../world/physics.js';
import { libraryMaterial } from '../buildings/materials.js';
const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
const T = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), ONE);
const at = (o, s, t) => [o.x + Math.cos(o.a) * s - Math.sin(o.a) * t, o.z + Math.sin(o.a) * s + Math.cos(o.a) * t];

// The footprint's principal-axis box: centre, angle, length and width.
function obb(flat) {
  let cx = 0, cz = 0;
  for (let i = 0; i < flat.length; i += 2) { cx += flat[i]; cz += flat[i + 1]; }
  cx /= flat.length / 2;
  cz /= flat.length / 2;
  let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dz = flat[i + 1] - cz;
    sxx += dx * dx; szz += dz * dz; sxz += dx * dz;
  }
  const a = 0.5 * Math.atan2(2 * sxz, sxx - szz), ux = Math.cos(a), uz = Math.sin(a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dz = flat[i + 1] - cz, u = dx * ux + dz * uz, v = -dx * uz + dz * ux;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return { x: cx + ux * um - uz * vm, z: cz + uz * um + ux * vm, a, L: u1 - u0, W: v1 - v0 };
}

// Green College and Cecil Green Park (Cecil Green Park Road): grey stucco Arts and Crafts houses under steep dark
// gabled roofs with rows of gabled dormers, dark timber bargeboards and white window frames; Graham House (1915) and
// Cecil Green Park House (1912) are Maclure's half-timbered Tudor revival. The OSM blocks are skipped (prepare) and
// redrawn here on their own footprints: walls extruded from the footprint, roofs over the footprint's largest
// rectangles, so the jogs read as cross gables. One vertex-coloured mesh, one draw call.

const NAMES = /^Green College|^Building A (North|South)$|^Cecil Green Park (House|Coach House)$/;
const TUDOR = /^Cecil Green Park House$/;
const COL = {
  stucco: new THREE.Color('#b2aea4'), tudor: new THREE.Color('#e6e0d2'), roof: new THREE.Color('#4a4d52'),
  timber: new THREE.Color('#47382d'), frame: new THREE.Color('#ece8df'), sash: new THREE.Color('#46503f'), glass: new THREE.Color('#2c3136'),
  brick: new THREE.Color('#7b4c3c'),
};
const GROUP = 'landmark:greencollege';
const CELL = 0.5;

/** Marks the college's OSM buildings as drawn here. */
export function prepareGreenCollege(data) {
  for (const b of data.buildings) if (b.n && NAMES.test(b.n) && !b.m) b.skip = true;
}

class Painted {
  constructor() { this.list = []; }

  add(geo, color, m) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(c, i * 3);
    this.list.push([g.attributes.position.array, g.attributes.normal.array, c]);
  }

  geometry() {
    const out = new THREE.BufferGeometry();
    ['position', 'normal', 'color'].forEach((name, k) => {
      const arr = new Float32Array(this.list.reduce((s, l) => s + l[k].length, 0));
      let o = 0;
      for (const l of this.list) { arr.set(l[k], o); o += l[k].length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
    });
    out.computeBoundingSphere();
    return out;
  }
}

function prism(w, h, d) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}

// Covers the footprint with up to five non-overlapping rectangles in its oriented frame, largest first.
function rectangles(b, o) {
  const nx = Math.max(1, Math.round(o.L / CELL)), nz = Math.max(1, Math.round(o.W / CELL));
  const free = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const [x, z] = at(o, -o.L / 2 + (i + 0.5) * CELL, -o.W / 2 + (j + 0.5) * CELL);
    free[i * nz + j] = pointInRing(b.p, x, z) ? 1 : 0;
  }
  const out = [];
  for (let k = 0; k < 5; k++) {
    let best = null;
    const h = new Int32Array(nz);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) h[j] = free[i * nz + j] ? h[j] + 1 : 0;
      for (let j = 0; j < nz; j++) {
        let m = Infinity;
        for (let e = j; e < nz && h[e]; e++) {
          m = Math.min(m, h[e]);
          const area = m * (e - j + 1);
          if (!best || area > best.area) best = { area, i0: i - m + 1, i1: i, j0: j, j1: e };
        }
      }
    }
    if (!best || best.area * CELL * CELL < (out.length ? 14 : 4)) break;
    for (let i = best.i0; i <= best.i1; i++) for (let j = best.j0; j <= best.j1; j++) free[i * nz + j] = 0;
    out.push({ s0: -o.L / 2 + best.i0 * CELL, s1: -o.L / 2 + (best.i1 + 1) * CELL, t0: -o.W / 2 + best.j0 * CELL, t1: -o.W / 2 + (best.j1 + 1) * CELL });
  }
  return out;
}

function house(b, add) {
  const o = obb(b.p), y = baseOf(b), tudor = TUDOR.test(b.n), wall = tudor ? COL.tudor : COL.stucco;
  const frame = tudor || /Graham House/.test(b.n) ? COL.frame : COL.sash;
  const eave = tudor ? 6.6 : Math.min(b.H, 6.2);
  const ring = [];
  for (let i = 0; i < b.p.length; i += 2) ring.push(new THREE.Vector2(b.p[i], -b.p[i + 1]));
  if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
  const walls = new THREE.ExtrudeGeometry(new THREE.Shape(ring), { depth: eave, bevelEnabled: false });
  walls.rotateX(-Math.PI / 2);
  add(walls, wall, T(0, y, 0));
  add(new THREE.ExtrudeGeometry(new THREE.Shape(ring), { depth: 0.6, bevelEnabled: false }).rotateX(-Math.PI / 2), COL.timber.clone().lerp(wall, 0.55), T(0, y - 0.3, 0));

  const storeys = [1.2, 4.1];
  for (let i = 0; i < b.p.length; i += 2) {
    const j = (i + 2) % b.p.length, ax = b.p[i], az = b.p[i + 1], dx = b.p[j] - ax, dz = b.p[j + 1] - az, len = Math.hypot(dx, dz);
    if (len < 2.4) continue;
    const ux = dx / len, uz = dz / len, n = Math.floor(len / 3.1), yaw = Math.atan2(-uz, ux);
    let nx = uz, nz = -ux;
    if (pointInRing(b.p, ax + dx / 2 + nx * 0.4, az + dz / 2 + nz * 0.4)) { nx = -nx; nz = -nz; }
    for (let k = 0; k < n; k++) {
      const u = (len * (k + 0.5)) / n, x = ax + ux * u + nx * 0.04, z = az + uz * u + nz * 0.04;
      for (const sy of storeys) {
        add(new THREE.BoxGeometry(1.25, 1.6, 0.1), frame, T(x, y + sy + 0.8, z, yaw));
        add(new THREE.BoxGeometry(1.0, 1.35, 0.12), COL.glass, T(x + nx * 0.02, y + sy + 0.8, z + nz * 0.02, yaw));
      }
      if (tudor) for (const d of [-0.9, 0.9]) add(new THREE.BoxGeometry(0.18, eave - 3.6, 0.08), COL.timber, T(x + ux * d + nx * 0.03, y + 3.4 + (eave - 3.6) / 2, z + uz * d + nz * 0.03, yaw));
    }
    if (tudor) add(new THREE.BoxGeometry(len, 0.22, 0.08), COL.timber, T(ax + dx / 2 + nx * 0.05, y + 3.4, az + dz / 2 + nz * 0.05, yaw));
  }

  for (const r of rectangles(b, o)) {
    if (Math.min(r.s1 - r.s0, r.t1 - r.t0) < 3) continue;
    const cs = (r.s0 + r.s1) / 2, ct = (r.t0 + r.t1) / 2, ls = r.s1 - r.s0, lt = r.t1 - r.t0;
    const along = ls >= lt, len = (along ? ls : lt) + 0.8, w = along ? lt : ls;
    const [cx, cz] = at(o, cs, ct), a = o.a + (along ? 0 : Math.PI / 2);
    const rise = Math.min(w * 0.62, 7), hw = w / 2 + 0.45, slope = Math.hypot(hw, rise * (hw / (w / 2))), tilt = Math.atan2(rise, w / 2);
    const R = (lx, ly, lz, ry = 0, rx = 0, rz = 0) => T(cx, y + eave, cz, -a).multiply(T(lx, ly, lz, ry, rx, rz));
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(len, 0.22, slope), COL.roof, R(0, rise / 2 - 0.12, (s * hw) / 2, 0, s * tilt, 0));
    }
    for (const s of [-1, 1]) {
      add(prism(w, rise, 0.3), wall, R(s * (len / 2 - 0.55), 0, 0, Math.PI / 2));
      for (const q of [-1, 1]) add(new THREE.BoxGeometry(0.16, 0.34, slope + 0.1), COL.timber, R(s * (len / 2 - 0.3), rise / 2 - 0.05, (q * hw) / 2, 0, q * tilt, 0));
      add(new THREE.BoxGeometry(0.9, 1.1, 0.1), frame, R(s * (len / 2 - 0.36), rise * 0.35, 0, Math.PI / 2));
      add(new THREE.BoxGeometry(0.7, 0.9, 0.12), COL.glass, R(s * (len / 2 - 0.34), rise * 0.35, 0, Math.PI / 2));
    }
    if (len > 9 && w >= 6) {
      const n = Math.max(1, Math.floor((len - 3) / 5.5));
      for (let k = 0; k < n; k++) {
        const ls2 = -len / 2 + 1.5 + ((len - 3) * (k + 0.5)) / n;
        for (const s of [-1, 1]) {
          if (!tudor && s === 1 && k % 2) continue;
          const dz = s * (w / 2 - 1.1);
          add(new THREE.BoxGeometry(1.9, 1.7, 2.2), wall, R(ls2, 0.95, dz));
          add(prism(2.3, 1.1, 2.4), COL.roof, R(ls2, 1.8, dz));
          add(new THREE.BoxGeometry(1.1, 0.95, 0.1), frame, R(ls2, 0.95, dz + s * 1.12));
          add(new THREE.BoxGeometry(0.85, 0.75, 0.12), COL.glass, R(ls2, 0.95, dz + s * 1.14));
        }
      }
    }
    if (!tudor && len > 14 && w >= 6) {
      const n = Math.max(1, Math.round(len / 13));
      for (let k = 0; k < n; k++) {
        const lb = -len / 2 + (len * (k + 0.5)) / n, s = k % 2 ? 1 : -1, tb = s * (w / 2 + 0.6), br = 2.4, bt = Math.atan2(br, 1.9);
        add(new THREE.BoxGeometry(3.4, eave + 0.3, 1.3), wall, R(lb, -eave / 2 + 0.15, tb));
        add(prism(3.4, br, 2.6), wall, R(lb, 0.3, tb - s * 0.65));
        for (const q of [-1, 1]) add(new THREE.BoxGeometry(Math.hypot(1.9, br) + 0.2, 0.16, 2.9), COL.roof, R(lb + (q * 1.9) / 2, 0.3 + br / 2 + 0.05, tb - s * 0.55, 0, 0, -q * bt));
        add(new THREE.BoxGeometry(1.5, 3.4, 0.1), frame, R(lb, -eave / 2 + 1.0, tb + s * 0.66));
        add(new THREE.BoxGeometry(1.25, 3.1, 0.12), COL.glass, R(lb, -eave / 2 + 1.0, tb + s * 0.68));
      }
      add(new THREE.BoxGeometry(1.0, rise + 1.6, 1.4), wall, R(len * 0.3, rise / 2 + 0.8, 0));
    }
    colliders.obb(cx, cz, Math.cos(o.a), Math.sin(o.a), ls / 2, lt / 2, y, y + eave + rise * 0.5, ARCH, GROUP);
  }
  if (tudor || b.n.includes('Principal')) {
    const [x, z] = at(o, o.L * 0.22, o.W * 0.18);
    add(new THREE.BoxGeometry(1.2, eave + 4.5, 0.9), COL.brick, T(x, y + (eave + 4.5) / 2, z, -o.a));
  }
}

/** Draws the college's buildings; returns the mesh. */
export function addGreenCollege(data, group) {
  const M = new Painted();
  for (const b of data.buildings) if (b.skip && b.n && NAMES.test(b.n) && !b.m) house(b, (geo, color, m) => M.add(geo, color, m));
  if (!M.list.length) return null;
  const mesh = new THREE.Mesh(M.geometry(), libraryMaterial('stucco', { vertexColors: true }));
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}
