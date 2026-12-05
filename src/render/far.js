import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { PAINT } from './paint.js';

// Far geometry: big merged meshes split into tiles, and distance culling for the far building shell and landmarks.
// Paint materials built with `far: true` dither out over the last FADE share of QUALITY.farDraw, so a tile or landmark
// is already gone by the time it is culled and nothing pops.

// Render batches, not data buckets: big enough that the far shell and landmark merges stay within main's draw count.
export const TILE = 2048;
const FADE = 0.2;
const HIDDEN = 31;
const SPAN = 2 ** 26;

/**
 * Split a geometry into one mesh per `size` square (by triangle centre), all sharing one sorted buffer and each with
 * its own bounds, so frustum and distance culling work per tile. Adds the meshes to `group` and returns them.
 */
export function tiled(group, geo, mat, size = TILE) {
  const pos = geo.attributes.position.array, idx = geo.index && geo.index.array, n = (idx ? idx.length : pos.length / 3) / 3;
  const vert = (t, k) => (idx ? idx[t * 3 + k] : t * 3 + k);
  const keys = new Float64Array(n), order = new Uint32Array(n);
  for (let t = 0; t < n; t++) {
    let x = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += pos[vert(t, k) * 3]; z += pos[vert(t, k) * 3 + 2]; }
    keys[t] = Math.floor(x / 3 / size) * 65536 + Math.floor(z / 3 / size);
  }
  const ranked = new Float64Array(n);
  for (let t = 0; t < n; t++) ranked[t] = keys[t] * SPAN + t;
  ranked.sort();
  for (let i = 0; i < n; i++) order[i] = ranked[i] - Math.floor(ranked[i] / SPAN) * SPAN;
  const shared = new THREE.BufferGeometry();
  const gather = (src, w) => {
    const out = new (src.constructor)(src.length);
    for (let i = 0; i < n; i++) for (let s = order[i] * w, d = i * w, e = s + w; s < e;) out[d++] = src[s++];
    return out;
  };
  if (idx) {
    shared.setIndex(new THREE.BufferAttribute(gather(idx, 3), 1));
    for (const [k, a] of Object.entries(geo.attributes)) shared.setAttribute(k, a);
  } else {
    for (const [k, a] of Object.entries(geo.attributes)) shared.setAttribute(k, new THREE.BufferAttribute(gather(a.array, a.itemSize * 3), a.itemSize, a.normalized));
  }
  const sp = shared.attributes.position.array, si = shared.index && shared.index.array, box = new THREE.Box3();
  const meshes = [];
  for (let i = 0; i < n;) {
    let j = i;
    while (j < n && keys[order[j]] === keys[order[i]]) j++;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let k = i * 3; k < j * 3; k++) {
      const p = (si ? si[k] : k) * 3, x = sp[p], y = sp[p + 1], z = sp[p + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    box.min.set(x0, y0, z0);
    box.max.set(x1, y1, z1);
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(shared.attributes)) g.setAttribute(k, a);
    if (si) g.setIndex(shared.index);
    g.setDrawRange(i * 3, (j - i) * 3);
    g.boundingBox = box.clone();
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
    meshes.push(m);
    i = j;
  }
  geo.dispose();
  return meshes;
}

/**
 * Hides registered meshes whose bounds lie wholly beyond QUALITY.farDraw from the eye, by moving them off the
 * camera's layer (so their own `visible` stays theirs to set) and out of the shadow pass with them.
 */
export class FarCull {
  constructor() {
    this.list = [];
  }

  add(meshes) {
    const s = new THREE.Sphere();
    for (const m of meshes) {
      if (m.isInstancedMesh) {
        if (!m.boundingSphere) m.computeBoundingSphere();
      } else if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      m.updateWorldMatrix(true, false);
      s.copy(m.isInstancedMesh ? m.boundingSphere : m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
      this.list.push([m, s.center.x, s.center.y, s.center.z, s.radius]);
    }
  }

  update(eye) {
    const far = QUALITY.farDraw;
    PAINT.uFarDraw.value.set(far * (1 - FADE), far);
    for (const [m, x, y, z, r] of this.list) m.layers.set(Math.hypot(x - eye.x, y - eye.y, z - eye.z) - r > far ? HIDDEN : 0);
  }
}
