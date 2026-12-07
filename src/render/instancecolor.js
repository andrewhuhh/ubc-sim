// Every InstancedMesh draws with an instance color: one it was given, else white (which changes nothing, since three
// multiplies by it). Without this, each instanced material has two shader programs, with and without
// USE_INSTANCING_COLOR, and the warm-up compiles and draws both (about 60 more programs, more draw-time variants on
// ANGLE D3D11). Imported first by main.js, before any InstancedMesh exists.
import * as THREE from 'three';

const own = new WeakMap(), white = new WeakSet();

Object.defineProperty(THREE.InstancedMesh.prototype, 'instanceColor', {
  configurable: true,
  get() {
    let c = own.get(this);
    const n = this.instanceMatrix?.count ?? 0;
    if (c === undefined || c === null || (white.has(c) && c.count < n)) {
      if (!this.instanceMatrix) return null;
      c = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      white.add(c);
      own.set(this, c);
    }
    return c;
  },
  set(v) {
    own.set(this, v);
  },
});
