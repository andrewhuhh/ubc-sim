import * as THREE from 'three';

/** One vertex-coloured geometry from [geometry, matrix, colour] parts (furniture, vehicles). */
export function bake(parts) {
  for (const it = baking(parts); ;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

const STEP_VERTS = 4096;

/** bake() in steps: yields after about STEP_VERTS vertices and before the bounds. */
export function* baking(parts) {
  let total = 0;
  for (const [geo] of parts) total += geo.index ? geo.index.count : geo.attributes.position.count;
  const pos = new Float32Array(total * 3), nrm = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0, since = 0;
  for (const [geo, m, c] of parts) {
    if (since >= STEP_VERTS) {
      since = 0;
      yield;
    }
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    pos.set(p, o);
    nrm.set(n, o);
    for (let i = 0; i < p.length; i += 3) {
      col[o + i] = c.r;
      col[o + i + 1] = c.g;
      col[o + i + 2] = c.b;
    }
    o += p.length;
    since += p.length / 3;
  }
  yield;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
