import * as THREE from 'three';
import { paintMaterial } from './paint.js';

const BODY = '#f2a900', DARK = '#1f2a44', METAL = '#3a404c', TANK = '#9fb4c8', HOPPER = '#2ec4b6', STRIPE = '#ff2d6f';

function build(look) {
  const parts = [];
  const add = (geo, hex, fn) => {
    if (fn) fn(geo);
    parts.push([geo, hex]);
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n);
  add(box(0.056, 0.07, 0.27), BODY, (g) => g.translate(0, -0.055, -0.07));
  add(box(0.058, 0.014, 0.2), STRIPE, (g) => g.translate(0, -0.05, -0.08));
  add(box(0.03, 0.016, 0.24), DARK, (g) => g.translate(0, -0.013, -0.08));
  for (const x of [-0.011, 0.011]) add(box(0.006, 0.016, 0.012), DARK, (g) => g.translate(x, -0.004, 0.02));
  add(box(0.008, 0.018, 0.012), BODY, (g) => g.translate(0, 0.0, -0.19));
  add(cyl(0.017, 0.017, 0.32), METAL, (g) => g.rotateX(Math.PI / 2).translate(0, -0.045, -0.36));
  add(cyl(0.023, 0.021, 0.04), BODY, (g) => g.rotateX(Math.PI / 2).translate(0, -0.045, -0.51));
  add(cyl(0.024, 0.024, 0.05), DARK, (g) => g.rotateX(Math.PI / 2).translate(0, -0.045, -0.22));
  add(cyl(0.026, 0.026, 0.13, 12), TANK, (g) => g.rotateX(Math.PI / 2).translate(0, -0.078, 0.12));
  add(cyl(0.028, 0.022, 0.025, 12), BODY, (g) => g.rotateX(Math.PI / 2).translate(0, -0.078, 0.195));
  add(box(0.04, 0.11, 0.05), DARK, (g) => g.rotateX(-0.28).translate(0, -0.135, 0.02));
  add(box(0.008, 0.045, 0.06), DARK, (g) => g.translate(0, -0.105, -0.025));
  add(box(0.036, 0.075, 0.045), DARK, (g) => g.rotateX(0.15).translate(0, -0.115, -0.24));
  add(cyl(0.02, 0.02, 0.06, 8), DARK, (g) => g.rotateZ(-0.6).translate(0.045, -0.035, -0.06));
  add(new THREE.SphereGeometry(0.06, 10, 8), HOPPER, (g) => g.scale(1, 0.85, 1.35).rotateZ(-0.55).translate(0.088, -0.012, -0.07));
  add(cyl(0.04, 0.04, 0.014, 10), DARK, (g) => g.rotateZ(-0.55).translate(0.115, 0.032, -0.07));
  for (const [x, y, z] of [[0.074, 0.022, -0.03], [0.104, 0.0, -0.11], [0.066, -0.026, -0.12]]) add(new THREE.SphereGeometry(0.017, 6, 4), STRIPE, (g) => g.translate(x, y, z));
  if (look) {
    const skin = look.skin, sleeve = look.topColor, cuff = '#' + new THREE.Color(look.topColor).multiplyScalar(0.7).getHexString();
    add(box(0.062, 0.08, 0.08), skin, (g) => g.rotateX(-0.28).translate(0.008, -0.13, 0.03));
    add(box(0.02, 0.022, 0.06), skin, (g) => g.rotateY(0.2).translate(-0.03, -0.09, 0.0));
    add(box(0.018, 0.02, 0.04), skin, (g) => g.rotateX(-0.6).translate(0.0, -0.095, -0.03));
    add(box(0.068, 0.066, 0.05), cuff, (g) => g.translate(0, 0, 0.025).rotateX(0.5).rotateY(0.15).translate(0.012, -0.165, 0.06));
    add(box(0.074, 0.078, 0.36), sleeve, (g) => g.translate(0, 0, 0.18).rotateX(0.5).rotateY(0.15).translate(0.016, -0.19, 0.1));
    add(box(0.068, 0.07, 0.07), skin, (g) => g.rotateX(0.15).translate(-0.01, -0.13, -0.24));
    add(box(0.02, 0.02, 0.055), skin, (g) => g.translate(-0.03, -0.09, -0.25));
    add(box(0.064, 0.06, 0.05), cuff, (g) => g.translate(0, 0, 0.025).rotateX(0.6).rotateY(-0.55).translate(-0.018, -0.16, -0.225));
    add(box(0.07, 0.072, 0.4), sleeve, (g) => g.translate(0, 0, 0.2).rotateX(0.6).rotateY(-0.55).translate(-0.03, -0.185, -0.2));
  }
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (const [g0, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    g.computeVertexNormals();
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out.scale(SCALE, SCALE, SCALE);
}

const SCALE = 0.62;
const HIP = new THREE.Vector3(0.1, -0.085, -0.24);
const ADS = new THREE.Vector3(0, -0.004, -0.29);
const SPRINT = new THREE.Vector3(0.09, -0.12, -0.21);

export class Viewmodel {
  constructor(scene) {
    const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, flatShading: true }));
    const paintCompile = mat.onBeforeCompile;
    this.fov = { value: 1 };
    mat.onBeforeCompile = (shader, renderer) => {
      paintCompile(shader, renderer);
      shader.uniforms.uVmScale = this.fov;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uVmScale;')
        .replace('#include <logdepthbuf_vertex>', 'gl_Position.xy *= uVmScale;\n#include <logdepthbuf_vertex>');
      shader.fragmentShader = shader.fragmentShader.replace('#include <logdepthbuf_fragment>', '#include <logdepthbuf_fragment>\n#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )\n\tgl_FragDepth *= 0.05;\n#endif');
    };
    mat.customProgramCacheKey = () => 'paint-viewmodel';
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.root = new THREE.Group();
    this.root.add(this.mesh);
    this.root.visible = false;
    scene.add(this.root);
    this.muzzle = new THREE.Vector3(0, -0.045, -0.54).multiplyScalar(SCALE);
    this.offset = HIP.clone();
    this.target = new THREE.Vector3();
    this.rot = new THREE.Euler();
    this.q = new THREE.Quaternion();
    this.phase = 0;
    this.sway = new THREE.Vector2();
    this.kick = 0;
    this.ads = 0;
  }

  setLook(look) {
    this.mesh.geometry.dispose();
    this.mesh.geometry = build(look);
  }

  fire() {
    this.kick = Math.min(1, this.kick + 0.6);
  }

  muzzleWorld(out) {
    return out.copy(this.muzzle).applyMatrix4(this.root.matrixWorld);
  }

  update(dt, camera, s) {
    const k = 1 - Math.exp(-14 * dt);
    this.ads += ((s.ads ? 1 : 0) - this.ads) * (1 - Math.exp(-16 * dt));
    this.phase += dt * (s.grounded ? Math.min(s.speed, 9) * 1.45 : 0);
    const amp = Math.min(1, s.speed / 4) * (s.grounded ? 1 : 0.2) * (1 - this.ads * 0.85);
    this.sway.x += (-s.dyaw * 0.9 - this.sway.x) * k;
    this.sway.y += (s.dpitch * 0.9 - this.sway.y) * k;
    this.sway.clampScalar(-0.06, 0.06);
    this.kick *= Math.exp(-11 * dt);
    const reload = s.reload > 0 ? Math.sin(Math.PI * Math.min(1, s.reload)) : 0;
    this.target.lerpVectors(s.sprint ? SPRINT : HIP, ADS, this.ads);
    this.target.x += Math.sin(this.phase) * 0.014 * amp + this.sway.x * (1 - this.ads * 0.7);
    this.target.y += -Math.abs(Math.cos(this.phase)) * 0.012 * amp + this.sway.y * (1 - this.ads * 0.7) - reload * 0.09;
    this.target.z += this.kick * 0.006;
    this.offset.lerp(this.target, Math.min(1, k * (s.sprint ? 0.6 : 1.6)));
    this.rot.set(
      this.kick * 0.012 + (s.sprint ? -0.45 : 0) * (1 - this.ads) - reload * 0.35 + this.sway.y * 0.6,
      (1 - this.ads) * 0.05 + this.sway.x * 0.8 + (s.sprint ? 0.5 : 0),
      Math.sin(this.phase) * 0.02 * amp + reload * 0.7 - this.sway.x * 0.5,
    );
    this.fov.value = 1 / (s.zoom || 1);
    this.root.position.copy(this.offset).applyQuaternion(camera.quaternion).add(camera.position);
    this.root.quaternion.copy(camera.quaternion).multiply(this.q.setFromEuler(this.rot));
    this.root.updateMatrixWorld(true);
  }
}

const HELD = 2.1;
const DOWN = new THREE.Vector3(0, -1, 0);
const GRIP = new THREE.Vector3(-0.21, -0.12, 0.3);
const FORE = new THREE.Vector3(-0.19, -0.1, 0.54);

export class HeldMarker {
  constructor(avatar) {
    this.avatar = avatar;
    const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, flatShading: true }));
    this.mesh = new THREE.Mesh(build(null), mat);
    this.mesh.castShadow = true;
    this.mesh.scale.setScalar(HELD);
    this.mesh.rotation.y = Math.PI;
    this.mesh.position.copy(GRIP).add(new THREE.Vector3(0, 0.13, 0.02).multiplyScalar(SCALE * HELD));
    this.pivot = new THREE.Group();
    this.pivot.position.y = 1.42;
    this.pivot.add(this.mesh);
    this.pivot.visible = false;
    avatar.root.add(this.pivot);
    this.muzzle = new THREE.Vector3(0, -0.045, -0.54).multiplyScalar(SCALE);
    this.hold = 0;
    this.v = new THREE.Vector3();
    this.q = new THREE.Quaternion();
  }

  muzzleWorld(out) {
    this.mesh.updateWorldMatrix(true, false);
    return out.copy(this.muzzle).applyMatrix4(this.mesh.matrixWorld);
  }

  update(dt, on, show, pitch) {
    this.hold += ((on ? 1 : 0) - this.hold) * (1 - Math.exp(-12 * dt));
    if (!on && this.hold < 0.01) this.hold = 0;
    this.pivot.visible = show && this.hold > 0.3;
    this.pivot.rotation.x = Math.max(-1.1, Math.min(1.1, pitch));
    const arms = this.avatar.arms;
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i];
      arm.rotation.y = 0;
      if (this.hold <= 0) continue;
      this.v.copy(i === 0 ? GRIP : FORE).applyEuler(this.pivot.rotation).add(this.pivot.position).sub(arm.position).normalize();
      arm.quaternion.slerp(this.q.setFromUnitVectors(DOWN, this.v), this.hold);
    }
  }
}
