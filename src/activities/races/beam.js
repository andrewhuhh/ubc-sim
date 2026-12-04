// The next checkpoint during a race: one full-height column of light, sky tall and kept a few pixels wide however far
// away it is, drawn without fog so it reads across campus. An aerial checkpoint brightens a band at its height. It
// flashes as its checkpoint is taken, then moves to the next one; nothing shows when no race is on. Used by every race
// (meets.js, lines.js, rec/stormwall.js).
import * as THREE from 'three';

const HEIGHT = 1600, FADE = 0.35, HOLD = 0.35;

const vert = `
uniform float uR;
varying float vY;
varying vec3 vN;
varying vec3 vView;
void main() {
  vec4 base = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float d = distance(cameraPosition.xz, base.xz);
  float r = uR * max(1.0, d * 0.0035);
  vec4 w = modelMatrix * vec4(position.x * r, position.y, position.z * r, 1.0);
  vY = position.y;
  vN = normalize(vec3(position.x, 0.0, position.z));
  vView = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = `
uniform vec3 uColor;
uniform float uBand;
uniform float uHalf;
uniform float uFlash;
uniform float uTime;
varying float vY;
varying vec3 vN;
varying vec3 vView;
void main() {
  float edge = pow(abs(dot(vN, normalize(vec3(vView.x, 0.0, vView.z)))), 1.5);
  float fall = exp(-vY / ${(HEIGHT * FADE).toFixed(1)}) * 0.75 + 0.25;
  float a = edge * fall * 0.55;
  if (uHalf > 0.0) {
    float b = 1.0 - smoothstep(uHalf * 0.6, uHalf, abs(vY - uBand));
    a = max(a, edge * b * (0.85 + 0.15 * sin(uTime * 4.0)));
  }
  a *= 1.0 + uFlash * 2.5;
  vec3 c = mix(uColor, vec3(1.0), clamp(uFlash * 0.8 + a * 0.3, 0.0, 1.0));
  gl_FragColor = vec4(c * a, a);
}`;

export class Beam {
  constructor(scene) {
    this.u = { uColor: { value: new THREE.Color('#ffd34d') }, uBand: { value: 0 }, uHalf: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uR: { value: 1.2 } };
    const geo = new THREE.CylinderGeometry(1, 1, HEIGHT, 24, 1, true).translate(0, HEIGHT / 2, 0);
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.next = null;
    this.wait = 0;
  }

  /**
   * Puts the beam on gate g ({ x, z, y?, band? }) standing from `base` (the ground or roof under it), in `color`.
   * While a flash runs the move waits until it ends, so the taken checkpoint is the one that flashes.
   */
  at(g, base, color) {
    const want = { x: g.x, z: g.z, base, band: g.y ?? null, half: g.y != null ? Math.max(1.5, g.band ?? 2.5) : 0, color };
    const p = this.next || this.pos;
    if (this.ending || (p && p.x === want.x && p.z === want.z && p.base === want.base)) return;
    if (this.wait > 0 || !this.mesh.visible) this.next = want;
    else this.place(want);
  }

  place(w) {
    this.pos = w;
    this.next = null;
    this.mesh.position.set(w.x, w.base - 1, w.z);
    this.u.uBand.value = w.band != null ? w.band - (w.base - 1) : 0;
    this.u.uHalf.value = w.half;
    this.u.uColor.value.set(w.color);
    this.mesh.visible = true;
  }

  /** The checkpoint was taken: flash, then move on. */
  flash() {
    this.u.uFlash.value = 1;
    this.wait = HOLD;
  }

  /** The last checkpoint was taken: flash, then go out. */
  end() {
    this.flash();
    this.next = null;
    this.ending = true;
  }

  hide() {
    this.ending = false;
    this.mesh.visible = false;
    this.pos = this.next = null;
    this.wait = 0;
    this.u.uFlash.value = 0;
  }

  update(dt) {
    this.u.uTime.value += dt;
    this.u.uFlash.value = Math.max(0, this.u.uFlash.value - dt * 2.2);
    if (this.wait > 0) this.wait -= dt;
    if (this.wait > 0) return;
    if (this.ending) this.hide();
    else if (this.next) this.place(this.next);
  }
}
