import * as THREE from 'three';

/** One vertex-coloured geometry from [geometry, matrix, colour] parts (furniture, vehicles). */
export function bake(parts) {
  for (const it = baking(parts); ;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** bake() in steps: yields every other part. */
export function* baking(parts) {
  const pos = [], nrm = [], col = [];
  let k = 0;
  for (const [geo, m, c] of parts) {
    if (++k % 2 === 0) yield;
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      pos.push(p[i], p[i + 1], p[i + 2]);
      nrm.push(n[i], n[i + 1], n[i + 2]);
      col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
