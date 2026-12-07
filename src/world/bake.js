import * as THREE from 'three';

/** One vertex-coloured geometry from [geometry, matrix, colour] parts (furniture, vehicles). */
export function bake(parts) {
  for (const it = baking(parts); ;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

const STEP_VERTS = 4096;
const v = new THREE.Vector3(), normals = new THREE.Matrix3();

/**
 * bake() in steps: yields every STEP_VERTS vertices (a part may be large), and builds the bounding sphere the same
 * way, so no step walks a whole tile. Gives what bake() gave before it was split, bit for bit.
 */
export function* baking(parts) {
  let total = 0;
  for (const [geo] of parts) total += geo.index ? geo.index.count : geo.attributes.position.count;
  const pos = new Float32Array(total * 3), nrm = new Float32Array(total * 3), col = new Float32Array(total * 3);
  const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  let o = 0, since = 0;
  yield;
  for (const [geo, m, c] of parts) {
    const P = geo.attributes.position, N = geo.attributes.normal, I = geo.index, n = I ? I.count : P.count;
    normals.getNormalMatrix(m);
    for (let k = 0; k < n; k++, o += 3) {
      if (++since > STEP_VERTS) {
        since = 0;
        yield;
      }
      const j = I ? I.getX(k) : k;
      v.fromBufferAttribute(P, j).applyMatrix4(m);
      pos[o] = v.x;
      pos[o + 1] = v.y;
      pos[o + 2] = v.z;
      v.fromArray(pos, o);
      min.min(v);
      max.max(v);
      v.fromBufferAttribute(N, j).applyNormalMatrix(normals);
      nrm[o] = v.x;
      nrm[o + 1] = v.y;
      nrm[o + 2] = v.z;
      col[o] = c.r;
      col[o + 1] = c.g;
      col[o + 2] = c.b;
    }
  }
  const center = o ? new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5) : new THREE.Vector3();
  let far = 0;
  for (let i = 0; i < o; i += 3) {
    if (++since > STEP_VERTS * 4) {
      since = 0;
      yield;
    }
    far = Math.max(far, center.distanceToSquared(v.fromArray(pos, i)));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.boundingSphere = new THREE.Sphere(center, Math.sqrt(far));
  return out;
}
