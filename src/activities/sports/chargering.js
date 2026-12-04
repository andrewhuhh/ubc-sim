// The charge ring: a thin ring drawn in the world around a ball while a shot or kick charges, in the colours of the
// fishing cast meter. It fills clockwise from the top, shows the best release as a bright arc when there is one, always
// faces the camera and keeps a readable size on screen however far the camera is. On release it flashes (gold on the
// mark, plain otherwise) and fades. Shared by every pickup sport (sports.js).
import * as THREE from 'three';

/** Ring radius in metres: at least `min` ball radii, else `screen` times the camera distance; `band` is its thickness as a share of the radius; flash and fade in seconds. */
const RING = { min: 2.6, screen: 0.085, band: 0.2, flash: 0.18, fade: 0.3 };

const vert = `
varying vec2 vP;
void main() {
  vP = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = `
uniform float uFill;
uniform vec2 uMark;
uniform float uFlash;
uniform vec3 uFlashColor;
uniform float uAlpha;
varying vec2 vP;
const float TAU = 6.28318530718;
void main() {
  float r = length(vP), w = fwidth(r);
  float ring = smoothstep(1.0 - ${RING.band.toFixed(3)} - w, 1.0 - ${RING.band.toFixed(3)}, r) * (1.0 - smoothstep(1.0 - w, 1.0, r));
  float edge = smoothstep(1.0 - ${RING.band.toFixed(3)} - 3.0 * w, 1.0 - ${RING.band.toFixed(3)} - w, r) * (1.0 - smoothstep(1.0, 1.0 + 2.0 * w, r)) - ring;
  if (ring + edge < 0.01) discard;
  float t = fract(atan(vP.x, vP.y) / TAU + 1.0), aw = fwidth(t) * 1.5;
  bool mark = uMark.y > uMark.x && t > uMark.x && t < uMark.y;
  vec3 c = vec3(0.0, 0.129, 0.271);
  float a = 0.45;
  if (mark) { c = vec3(1.0); a = 0.85; }
  if (t < uFill) {
    vec3 g = t < 0.7 ? mix(vec3(0.498, 0.784, 0.663), vec3(0.949, 0.663, 0.0), t / 0.7) : mix(vec3(0.949, 0.663, 0.0), vec3(0.910, 0.455, 0.231), (t - 0.7) / 0.3);
    c = mark ? vec3(0.910, 0.455, 0.231) : g;
    a = 1.0;
  }
  c = pow(c, vec3(2.2));
  c = mix(c, uFlashColor, uFlash);
  a = mix(a, 1.0, uFlash);
  gl_FragColor = vec4(mix(vec3(0.0, 0.0137, 0.0595), c, ring / max(0.001, ring + edge)), max(ring * a, edge * 0.6) * uAlpha);
}`;

const GOLD = new THREE.Color(0xffd36b), PLAIN = new THREE.Color(0xffffff), toCam = new THREE.Vector3();

export class ChargeRing {
  constructor(scene) {
    this.u = { uFill: { value: 0 }, uMark: { value: new THREE.Vector2() }, uFlash: { value: 0 }, uFlashColor: { value: PLAIN.clone() }, uAlpha: { value: 0 } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: vert, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.size = 0.1;
    this.live = false;
    this.flashT = 0;
    this.fadeT = 0;
  }

  /** Call each frame while charging: the ball's centre and radius, the fill (0 to 1), and the best release `{ at, tol }` or null. */
  show(at, r, fill, mark) {
    this.live = true;
    this.flashT = this.fadeT = 0;
    this.mesh.position.copy(at);
    this.size = r;
    this.u.uFill.value = fill;
    this.u.uMark.value.set(mark ? mark.at - mark.tol : 0, mark ? mark.at + mark.tol : 0);
    this.u.uFlash.value = 0;
    this.u.uAlpha.value = 1;
  }

  /** The release: a short flash, gold when it was on the mark, then a fade. */
  flash(onMark) {
    if (!this.mesh.visible) return;
    this.u.uFlashColor.value.copy(onMark ? GOLD : PLAIN);
    this.flashT = RING.flash;
    this.fadeT = RING.fade;
    this.live = false;
  }

  update(dt, camera) {
    const m = this.mesh;
    if (!this.live) {
      if (this.flashT > 0) this.flashT = Math.max(0, this.flashT - dt);
      else if (this.fadeT > 0) this.fadeT = Math.max(0, this.fadeT - dt);
      else this.u.uAlpha.value = Math.max(0, this.u.uAlpha.value - dt / RING.fade);
      if (this.fadeT > 0 || this.flashT > 0) {
        this.u.uFlash.value = this.flashT > 0 ? 1 : this.fadeT / RING.fade;
        this.u.uAlpha.value = this.flashT > 0 ? 1 : this.fadeT / RING.fade;
      }
    }
    this.live = false;
    m.visible = this.u.uAlpha.value > 0.01;
    if (!m.visible) return;
    m.quaternion.copy(camera.quaternion);
    m.scale.setScalar(Math.max(this.size * RING.min, camera.getWorldPosition(toCam).distanceTo(m.position) * RING.screen));
  }
}
