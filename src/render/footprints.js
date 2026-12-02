import * as THREE from 'three';

// Footprints pressed into sand, in a ring of n instanced decals (one draw call). Each fades over its life; prints in the
// swash are washed out within seconds.
const DRY = 40, WET = 7;

function soleTexture() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(16, 40, 10, 20, 0, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.ellipse(16, 30, 11, 3, 0, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Footprints {
  constructor(scene, n = 120) {
    this.n = n;
    this.next = 0;
    this.half = -1;
    this.side = 1;
    this.time = 0;
    const geo = new THREE.PlaneGeometry(0.14, 0.3).rotateX(-Math.PI / 2);
    this.life = new THREE.InstancedBufferAttribute(new Float32Array(n * 2).fill(-1e4), 2);
    geo.setAttribute('aPrint', this.life);
    const mat = new THREE.MeshBasicMaterial({ color: '#4a3c2a', map: soleTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.uNow = { value: 0 };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPrintNow = this.uNow;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aPrint;\nuniform float uPrintNow;\nvarying float vPrint;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat age = ( uPrintNow - aPrint.x ) / aPrint.y;\nvPrint = ( 1.0 - smoothstep( 0.4, 1.0, age ) ) * step( 0.0, age );');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPrint;')
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= 0.32 * vPrint;');
    };
    mat.customProgramCacheKey = () => 'footprints';
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3(1, 1, 1);
    this.newest = -1e4;
    scene.add(this.mesh);
  }

  // step: a count that ticks once per footfall; on: walking on sand; ground(x, z): the sand's height; wet(x, z): in the swash.
  update(dt, { pos, heading, step, on, ground, wet }) {
    this.time += dt;
    this.uNow.value = this.time;
    const half = step;
    if (on && half !== this.half) {
      this.side = -this.side;
      const ox = Math.cos(heading) * 0.11 * this.side, oz = -Math.sin(heading) * 0.11 * this.side, x = pos.x + ox, z = pos.z + oz;
      this.m.compose(this.v.set(x, ground(x, z) + 0.015, z), this.q.setFromAxisAngle(this.up, heading), this.s);
      this.mesh.setMatrixAt(this.next, this.m);
      this.life.setXY(this.next, this.time, wet(x, z) ? WET : DRY);
      this.mesh.instanceMatrix.needsUpdate = true;
      this.life.needsUpdate = true;
      this.next = (this.next + 1) % this.n;
      this.newest = this.time;
    }
    this.half = half;
    this.mesh.visible = this.time - this.newest < DRY;
  }
}
