import * as THREE from 'three';

export function mean(flat) {
  let x = 0, z = 0;
  for (let i = 0; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; }
  return [(x * 2) / flat.length, (z * 2) / flat.length];
}

export function inside(flat, x, z) {
  let s = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i], zi = flat[i + 1], xj = flat[j], zj = flat[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) s = !s;
  }
  return s;
}

export function obb(flat) {
  const [cx, cz] = mean(flat);
  let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dz = flat[i + 1] - cz;
    sxx += dx * dx; szz += dz * dz; sxz += dx * dz;
  }
  const a = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const ux = Math.cos(a), uz = Math.sin(a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dz = flat[i + 1] - cz;
    const u = dx * ux + dz * uz, v = -dx * uz + dz * ux;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return { x: cx + ux * um - uz * vm, z: cz + uz * um + ux * vm, a, L: u1 - u0, W: v1 - v0 };
}

export function at(o, s, t) {
  const c = Math.cos(o.a), n = Math.sin(o.a);
  return [o.x + c * s - n * t, o.z + n * s + c * t];
}

export function rect(o, s0, s1, t0, t1) {
  return [...at(o, s0, t0), ...at(o, s1, t0), ...at(o, s1, t1), ...at(o, s0, t1)];
}

export class Merge {
  constructor() { this.list = []; }

  add(geo, m) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    if (m) g.applyMatrix4(m);
    this.list.push(g);
    return this;
  }

  geometry() {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
      const total = this.list.reduce((s, g) => s + g.attributes[name].array.length, 0);
      const arr = new Float32Array(total);
      let o = 0;
      for (const g of this.list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
    }
    out.computeBoundingSphere();
    return out;
  }
}

const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
export function T(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), tmpS.set(sx, sy, sz));
}

/** Each footprint edge with its outward normal (from the ring's winding, so concave footprints face out too). */
export function edges(p) {
  const n = p.length / 2, out = [];
  let area = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
  const w = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len, uz = dz / len, mx = ax + dx / 2, mz = az + dz / 2;
    const nx = uz * w, nz = -ux * w;
    out.push({ len, ux, uz, nx, nz, mx, mz, ry: Math.atan2(-uz, ux) });
  }
  return out;
}

export const place = (e, y) => (s, yy, off) => T(e.mx + e.ux * s + e.nx * off, y + yy, e.mz + e.uz * s + e.nz * off, e.ry);
