// The next checkpoint during a race: one full-height column of light, sky tall and kept a few pixels wide however far
// away it is, standing from the ground or roof under the checkpoint and drawn without fog so it reads across campus. It
// flashes as its checkpoint is taken, then moves to the next one; nothing shows when no race is on. Used by every race
// (meets.js, lines.js, rec/stormwall.js), and marked on screen like a waypoint (raceBeam, ui/marks/marks.js). The game renders with a logarithmic depth buffer, so the shaders write log
// depth like every other material; without it the depth test hid the beam wherever anything stood behind it.
import * as THREE from 'three';

const HEIGHT = 1600, FADE = 0.35, HOLD = 0.35;
const RACES = new Set();

/** Where the race beam is standing, { x, z, base, color } (read only), or null: what ui/marks/marks.js marks like a waypoint. */
export function raceBeam() {
  for (const b of RACES) if (b.mesh.visible && b.pos) return b.pos;
  return null;
}

const vert = `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uR;
varying float vY;
varying vec3 vN;
varying vec3 vView;
void main() {
  vec4 base = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float d = distance(cameraPosition.xz, base.xz);
  float r = uR * max(1.0, d * 0.006);
  vec4 w = modelMatrix * vec4(position.x * r, position.y, position.z * r, 1.0);
  vY = position.y;
  vN = normalize(vec3(position.x, 0.0, position.z));
  vView = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
  #include <logdepthbuf_vertex>
}`;

const frag = `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uFlash;
varying float vY;
varying vec3 vN;
varying vec3 vView;
void main() {
  #include <logdepthbuf_fragment>
  float edge = pow(abs(dot(vN, normalize(vec3(vView.x, 0.0, vView.z)))), 1.5);
  float fall = exp(-vY / ${(HEIGHT * FADE).toFixed(1)}) * 0.75 + 0.25;
  float a = edge * fall * 0.85;
  a *= 1.0 + uFlash * 2.5;
  vec3 c = mix(uColor, vec3(1.0), clamp(uFlash * 0.8 + a * 0.3, 0.0, 1.0));
  gl_FragColor = vec4(c * a, a);
}`;

export class Beam {
  /** `race`: a race's next-checkpoint beam (meets.js, lines.js, rec/stormwall.js), which raceBeam() reports. */
  constructor(scene, { race = false } = {}) {
    if (race) RACES.add(this);
    this.u = { uColor: { value: new THREE.Color('#ffd34d') }, uFlash: { value: 0 }, uR: { value: 1.6 } };
    const geo = new THREE.CylinderGeometry(1, 1, HEIGHT, 24, 1, true).translate(0, HEIGHT / 2, 0);
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.mat.userData.plain = true;
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.next = null;
    this.wait = 0;
  }

  /**
   * Puts the beam on gate g ({ x, z }) standing from `base` (the ground or roof under it), in `color`.
   * While a flash runs the move waits until it ends, so the taken checkpoint is the one that flashes.
   */
  at(g, base, color) {
    const want = { x: g.x, z: g.z, base, color };
    const p = this.next || this.pos;
    if (this.ending || (p && p.x === want.x && p.z === want.z && p.base === want.base)) return;
    if (this.wait > 0 || !this.mesh.visible) this.next = want;
    else this.place(want);
  }

  place(w) {
    this.pos = w;
    this.next = null;
    this.mesh.position.set(w.x, w.base - 1, w.z);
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
    this.u.uFlash.value = Math.max(0, this.u.uFlash.value - dt * 2.2);
    if (this.wait > 0) this.wait -= dt;
    if (this.wait > 0) return;
    if (this.ending) this.hide();
    else if (this.next) this.place(this.next);
  }
}
