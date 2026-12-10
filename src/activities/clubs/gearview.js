import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { weaponParts, DEFAULT_WEAPON } from './gearmodels.js';
import { armLook } from '../../player/look.js';
import { liveCanvas } from '../../render/canvasart.js';

const SCALE = 0.62;
const Z = new THREE.Vector3(0, 0, 1);
const RIGHT_ELBOW = new THREE.Vector3(0.11, -0.36, 0.36);
const LEFT_ELBOW = new THREE.Vector3(-0.3, -0.4, 0.16);
const CUP_ELBOW = new THREE.Vector3(-0.26, -0.42, 0.3);

function arm(add, hand, elbow, look, layer, side) {
  const dir = elbow.clone().sub(hand).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(Z, dir);
  const piece = (w, h, d, along, hex, dx = 0, dy = 0) => add(new THREE.BoxGeometry(w, h, d).translate(dx, dy, along).applyQuaternion(q).translate(hand.x, hand.y, hand.z), hex, layer);
  const { hand: glove, skin, sleeve, cuff, kind } = look;
  piece(0.066, 0.074, 0.078, 0.004, glove);
  if (side > 0) piece(0.022, 0.022, 0.05, -0.02, glove, -0.03, 0.03);
  if (kind !== 'long') {
    piece(0.056, 0.06, 0.34, 0.2, skin);
    piece(0.084, 0.088, 0.2, 0.44, kind === 'short' ? sleeve : skin);
    return;
  }
  piece(0.076, 0.082, 0.05, 0.065, cuff);
  piece(0.072, 0.078, 0.46, 0.31, sleeve);
}

function merge(parts, layer) {
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (const [g0, hex, l] of parts) {
    if (layer != null && l !== layer) continue;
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

function build(spec, look, split) {
  const parts = weaponParts(spec);
  if (look) {
    const add = (g, hex, layer) => parts.push([g, hex, layer]);
    const grip = new THREE.Vector3(...spec.grip);
    arm(add, grip, grip.clone().add(RIGHT_ELBOW), look, 0, 1);
    if (spec.fore) {
      const fore = new THREE.Vector3(...spec.fore);
      arm(add, fore, fore.clone().add(spec.cup ? CUP_ELBOW : LEFT_ELBOW), look, spec.foreMoves ? 1 : 0, -1);
    }
    if (spec.trigger) {
      const trig = new THREE.Vector3(...spec.trigger);
      add(new THREE.BoxGeometry(0.016, 0.018, 0.05).translate(trig.x, trig.y + 0.004, trig.z + 0.016), look.hand, 0);
    }
  }
  if (!split) return { main: merge(parts) };
  return { main: merge(parts, 0), moving: merge(parts, 1) };
}

const paintVm = (vmScale) => {
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, flatShading: true }), { snow: false });
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    shader.uniforms.uVmScale = vmScale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uVmScale;')
      .replace('#include <logdepthbuf_vertex>', 'gl_Position.xy *= uVmScale;\n#include <logdepthbuf_vertex>');
    shader.fragmentShader = shader.fragmentShader.replace('#include <logdepthbuf_fragment>', '#include <logdepthbuf_fragment>\n#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )\n\tgl_FragDepth *= 0.05;\n#endif');
  };
  mat.customProgramCacheKey = () => 'paint-viewmodel';
  return mat;
};

/**
 * Inspect animations as keyframes [t (0 to 1 of the weapon's `inspect` s), x, y, z, rx, ry, rz], eased between, added to the
 * hip pose. The rifle turns to show each side, the sniper rolls up to its scope and works the bolt (`bolt` marks when the
 * bolt layer slides back), the karambit spins on its ring.
 */
const INSPECT = {
  marker: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.07, 0.04, 0.03, 0.15, 0.7, 0.95], [0.42, -0.07, 0.05, 0.03, 0.2, 0.75, 1.05], [0.58, -0.05, 0.03, 0.02, -0.1, -0.55, -0.7], [0.82, -0.05, 0.03, 0.02, -0.12, -0.6, -0.75], [1, 0, 0, 0, 0, 0, 0]],
  longshot: [[0, 0, 0, 0, 0, 0, 0], [0.2, -0.06, 0.05, 0.05, 0.3, 0.55, 0.6], [0.45, -0.06, 0.055, 0.05, 0.35, 0.6, 0.65], [0.6, -0.02, 0.0, 0.02, -0.05, 0.25, -0.35], [0.85, -0.02, 0.0, 0.02, -0.05, 0.25, -0.35], [1, 0, 0, 0, 0, 0, 0]],
  knife: [[0, 0, 0, 0, 0, 0, 0], [0.15, -0.03, 0.04, 0.02, 0.4, 0, 0.3], [0.75, -0.03, 0.04, 0.02, 0.4 - Math.PI * 2, 0, 0.3], [1, 0, 0, 0, 0, 0, 0]],
};
const BOLT = { longshot: [0.62, 0.82] };
const ease = (t) => t * t * (3 - 2 * t);
const frame = (keys, u, out) => {
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < u) i++;
  const a = keys[i - 1], b = keys[i], k = ease(Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0] || 1))));
  for (let j = 1; j < 7; j++) out[j - 1] = a[j] + (b[j] - a[j]) * k;
  return out;
};
/** The karambit's slash, over the weapon's `swing` s: a short wind-up to the right, a fast sweep across and down, a recovery. */
const SLASH = [[0, 0, 0, 0, 0, 0, 0], [0.18, 0.05, 0.035, 0.02, -0.25, -0.35, -0.5], [0.45, -0.12, -0.05, -0.09, 0.45, 0.55, 0.9], [1, 0, 0, 0, 0, 0, 0]];

export class AmmoReadout {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 160;
    this.canvas.height = 96;
    this.g = this.canvas.getContext('2d');
    this.tex = liveCanvas(new THREE.CanvasTexture(this.canvas));
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.key = '';
  }

  draw(mag, max, reload) {
    const key = mag + '|' + max + '|' + Math.round(reload * 12);
    if (key === this.key) return;
    this.key = key;
    const g = this.g, W = 160, H = 96;
    const color = reload >= 0 ? '#f2a900' : mag === 0 ? '#ff4d6d' : mag <= max * 0.25 ? '#ffb020' : '#5ff3ff';
    g.fillStyle = '#060c18';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#1d2a44';
    g.lineWidth = 4;
    g.strokeRect(2, 2, W - 4, H - 4);
    g.fillStyle = color;
    g.shadowColor = color;
    g.shadowBlur = 10;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 60px ui-monospace, Menlo, Consolas, monospace';
    g.fillText(reload >= 0 ? '--' : String(mag).padStart(2, '0'), W / 2, 42);
    g.shadowBlur = 0;
    const k = reload >= 0 ? reload : max ? mag / max : 0;
    g.globalAlpha = 0.25;
    g.fillRect(14, 78, W - 28, 8);
    g.globalAlpha = 1;
    g.fillRect(14, 78, (W - 28) * Math.max(0, Math.min(1, k)), 8);
    this.tex.needsUpdate = true;
  }
}

const screenVm = (vmScale, map) => {
  const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVmScale = vmScale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uVmScale;')
      .replace('#include <logdepthbuf_vertex>', 'gl_Position.xy *= uVmScale;\n#include <logdepthbuf_vertex>');
    shader.fragmentShader = shader.fragmentShader.replace('#include <logdepthbuf_fragment>', '#include <logdepthbuf_fragment>\n#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )\n\tgl_FragDepth *= 0.05;\n#endif');
  };
  mat.customProgramCacheKey = () => 'paint-viewmodel-screen';
  return mat;
};

function placeScreen(mesh, spec) {
  const sc = spec.screen;
  mesh.visible = !!sc;
  if (!sc) return;
  mesh.position.fromArray(sc.at).multiplyScalar(SCALE);
  mesh.rotation.set(0, -Math.PI / 2, 0);
  mesh.scale.set(sc.size[0] * SCALE, sc.size[1] * SCALE, 1);
}

export class Viewmodel {
  constructor(scene) {
    this.fov = { value: 1 };
    const mat = paintVm(this.fov);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.slider = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    for (const m of [this.mesh, this.slider]) {
      m.frustumCulled = false;
      m.renderOrder = 10;
    }
    this.readout = new AmmoReadout();
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), screenVm(this.fov, this.readout.tex));
    this.screen.frustumCulled = false;
    this.screen.renderOrder = 11;
    this.root = new THREE.Group();
    this.root.add(this.mesh, this.slider, this.screen);
    this.root.visible = false;
    scene.add(this.root);
    this.spec = null;
    this.look = null;
    this.lookKey = null;
    this.muzzle = new THREE.Vector3();
    this.hip = new THREE.Vector3();
    this.adsPos = new THREE.Vector3();
    this.sprintPos = new THREE.Vector3();
    this.offset = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.rot = new THREE.Euler();
    this.q = new THREE.Quaternion();
    this.phase = 0;
    this.sway = new THREE.Vector2();
    this.kick = 0;
    this.ads = 0;
    this.swap = 0;
    this.cycleT = 1e9;
    this.slide = 0;
    this.swingT = 1e9;
    this.inspectT = -1;
    this.anim = new Float64Array(6);
    this.setWeapon(DEFAULT_WEAPON);
    this.offset.copy(this.hip);
  }

  setLook(look) {
    const arms = look ? armLook(look) : null, key = JSON.stringify(arms);
    if (key === this.lookKey) return;
    this.look = arms;
    this.lookKey = key;
    this.rebuild();
  }

  setWeapon(spec) {
    if (spec === this.spec) return;
    const first = !this.spec;
    this.spec = spec;
    this.hip.fromArray(spec.hip);
    this.adsPos.set(0, -spec.sight * SCALE, spec.adsZ);
    this.sprintPos.copy(this.hip).add(new THREE.Vector3(-0.01, -0.035, 0.03));
    this.muzzle.fromArray(spec.muzzle).multiplyScalar(SCALE);
    this.cycleT = 1e9;
    this.slide = 0;
    this.swingT = 1e9;
    this.inspectT = -1;
    placeScreen(this.screen, spec);
    if (!first) this.swap = 1;
    this.rebuild();
  }

  rebuild() {
    if (!this.spec) return;
    const { main, moving } = build(this.spec, this.look, true);
    this.mesh.geometry.dispose();
    this.slider.geometry.dispose();
    this.mesh.geometry = main;
    this.slider.geometry = moving;
  }

  fire(kick = 0.6) {
    this.kick = Math.min(1.5, this.kick + kick);
    this.cycleT = 0;
    this.inspectT = -1;
  }

  slash() {
    this.swingT = 0;
    this.inspectT = -1;
  }

  /** Starts the weapon's inspect; the karambit's restarts on every press, the guns' play through. */
  inspect() {
    if (!INSPECT[this.spec.id] || (this.inspectT >= 0 && this.spec.id !== 'knife')) return;
    this.inspectT = 0;
  }

  get inspecting() {
    return this.inspectT >= 0;
  }

  stopInspect() {
    this.inspectT = -1;
  }

  muzzleWorld(out) {
    return out.copy(this.muzzle).applyMatrix4(this.root.matrixWorld);
  }

  update(dt, camera, s) {
    const k = 1 - Math.exp(-14 * dt);
    this.ads += ((s.ads ? 1 : 0) - this.ads) * (1 - Math.exp(-16 * dt));
    this.swap = Math.max(0, this.swap - dt * 4);
    this.phase += dt * (s.grounded ? Math.min(s.speed, 9) * 1.45 : 0);
    const amp = Math.min(1, s.speed / 4) * (s.grounded ? 1 : 0.2) * (1 - this.ads * 0.85);
    this.sway.x += (-s.dyaw * 0.9 - this.sway.x) * k;
    this.sway.y += (s.dpitch * 0.9 - this.sway.y) * k;
    this.sway.clampScalar(-0.06, 0.06);
    this.kick *= Math.exp(-11 * dt);
    const cyc = this.spec.cycle, A = this.anim.fill(0);
    this.cycleT += dt;
    this.swingT += dt;
    if (this.spec.swing && this.swingT < this.spec.swing) frame(SLASH, this.swingT / this.spec.swing, A);
    let bolt = 0;
    if (this.inspectT >= 0) {
      if (s.ads || s.reload > 0) this.inspectT = -1;
      else {
        this.inspectT += dt;
        const u = this.inspectT / this.spec.inspect;
        if (u >= 1) this.inspectT = -1;
        else {
          frame(INSPECT[this.spec.id], u, A);
          const b = BOLT[this.spec.id];
          if (b && u > b[0] && u < b[1]) bolt = Math.sin((Math.PI * (u - b[0])) / (b[1] - b[0])) * (cyc?.dist || 0);
        }
      }
    }
    if (bolt) this.slide = bolt;
    else if (this.spec.mode === 'charge') this.slide += ((s.charge || 0) * (cyc?.dist || 0) - this.slide) * (1 - Math.exp(-30 * dt));
    else if (cyc) {
      const u = (this.cycleT - cyc.delay) / cyc.dur;
      this.slide = u > 0 && u < 1 ? Math.sin(Math.PI * u) * cyc.dist : 0;
    }
    this.slider.position.z = this.slide * SCALE;
    const reload = s.reload > 0 ? Math.sin(Math.PI * Math.min(1, s.reload)) : 0;
    const swap = this.swap * this.swap;
    this.target.lerpVectors(s.sprint ? this.sprintPos : this.hip, this.adsPos, this.ads);
    this.target.x += Math.sin(this.phase) * 0.014 * amp + this.sway.x * (1 - this.ads * 0.7);
    this.target.y += -Math.abs(Math.cos(this.phase)) * 0.012 * amp + this.sway.y * (1 - this.ads * 0.7) - reload * 0.09 - swap * 0.14;
    this.target.z += this.kick * 0.006 + (s.charge || 0) * 0.004;
    this.target.x += A[0];
    this.target.y += A[1];
    this.target.z += A[2];
    this.offset.lerp(this.target, this.swingT < (this.spec.swing || 0) || this.inspectT >= 0 ? 1 : Math.min(1, k * (s.sprint ? 0.6 : 1.6)));
    this.rot.set(
      this.kick * 0.012 + (s.sprint ? -0.45 : 0) * (1 - this.ads) - reload * 0.35 + this.sway.y * 0.6 - swap * 0.7,
      (1 - this.ads) * 0.05 + this.sway.x * 0.8 + (s.sprint ? 0.5 : 0),
      Math.sin(this.phase) * 0.02 * amp + reload * 0.7 - this.sway.x * 0.5,
    );
    this.rot.x += A[3];
    this.rot.y += A[4];
    this.rot.z += A[5];
    this.fov.value = 1 / (s.zoom || 1);
    this.root.position.copy(this.offset).applyQuaternion(camera.quaternion).add(camera.position);
    this.root.quaternion.copy(camera.quaternion).multiply(this.q.setFromEuler(this.rot));
    this.root.updateMatrixWorld(true);
  }
}

const HELD = 2.1;
const DOWN = new THREE.Vector3(0, -1, 0);
const GRIP = new THREE.Vector3(-0.21, -0.12, 0.3);
const heldGeo = new Map();
let heldMat = null;

export class HeldMarker {
  constructor(avatar) {
    this.avatar = avatar;
    heldMat ??= paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, flatShading: true }), { snow: false });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), heldMat);
    this.mesh.castShadow = true;
    this.mesh.userData.shared = true;
    this.mesh.scale.setScalar(HELD);
    this.mesh.rotation.y = Math.PI;
    this.pivot = new THREE.Group();
    this.pivot.position.y = 1.42;
    this.pivot.add(this.mesh);
    this.pivot.visible = false;
    avatar.root.add(this.pivot);
    this.muzzle = new THREE.Vector3();
    this.fore = new THREE.Vector3();
    this.hold = 0;
    this.swingT = 9;
    this.v = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.spec = null;
    this.setWeapon(DEFAULT_WEAPON);
  }

  setWeapon(spec) {
    if (spec === this.spec) return;
    this.spec = spec;
    if (!heldGeo.has(spec.id)) heldGeo.set(spec.id, build(spec, null, false).main);
    this.mesh.geometry = heldGeo.get(spec.id);
    const S = SCALE * HELD;
    this.mesh.position.copy(GRIP).add(new THREE.Vector3(spec.grip[0] * S, -spec.grip[1] * S, spec.grip[2] * S));
    if (this.screen) placeScreen(this.screen, spec);
    this.oneHand = !spec.fore;
    if (spec.fore) this.fore.set(-spec.fore[0] * S, spec.fore[1] * S, -spec.fore[2] * S).add(this.mesh.position);
    this.muzzle.fromArray(spec.muzzle).multiplyScalar(SCALE);
  }

  showReadout(readout) {
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: readout.tex, toneMapped: false }));
    this.mesh.add(this.screen);
    placeScreen(this.screen, this.spec);
  }

  muzzleWorld(out) {
    this.mesh.updateWorldMatrix(true, false);
    return out.copy(this.muzzle).applyMatrix4(this.mesh.matrixWorld);
  }

  detach() {
    this.pivot.removeFromParent();
  }

  slash() {
    this.swingT = 0;
  }

  update(dt, on, show, pitch) {
    this.hold += ((on ? 1 : 0) - this.hold) * (1 - Math.exp(-12 * dt));
    if (!on && this.hold < 0.01) this.hold = 0;
    this.pivot.visible = show && this.hold > 0.3;
    this.swingT += dt;
    const sw = this.swingT < 0.34 ? Math.sin((Math.PI * this.swingT) / 0.34) : 0;
    this.pivot.rotation.x = Math.max(-1.1, Math.min(1.1, pitch)) - sw * 0.6;
    this.pivot.rotation.y = sw * (this.swingT < 0.12 ? -0.4 : 0.9);
    const arms = this.avatar.arms;
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i];
      arm.rotation.y = 0;
      if (this.hold <= 0 || (i && this.oneHand)) continue;
      this.v.copy(i === 0 ? GRIP : this.fore).applyEuler(this.pivot.rotation).add(this.pivot.position).sub(arm.position).normalize();
      arm.quaternion.slerp(this.q.setFromUnitVectors(DOWN, this.v), this.hold);
    }
  }
}
