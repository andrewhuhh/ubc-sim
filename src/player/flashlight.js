import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';

const CHEST = 1.35, SWIM_CHEST = 0.35, AHEAD = 0.3, BEAM = 9, REACH = 6.5, PITCH = 0.2;
const TORCH = { color: '#fff1dc', intensity: 12, distance: 40, angle: 0.42, penumbra: 0.7 };
const HEAD = { color: '#fff6e6', intensity: 90, distance: 55, angle: 0.62, penumbra: 0.5 };
const ahead = new THREE.Vector3(), aim = new THREE.Vector3();

function spotTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,240,215,1)');
  grad.addColorStop(0.45, 'rgba(255,230,195,0.55)');
  grad.addColorStop(1, 'rgba(255,220,180,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The local player's flashlight: one spot light with a soft cone and a small point light spilling around the player,
 * both added once and switched by intensity so toggling never recompiles a shader. While driving, the same spot
 * becomes the vehicle's headlights after dark and the flashlight itself stays off. lights lists both, always in the
 * scene, for anything that budgets the scene's real lights.
 */
export class Flashlight {
  constructor(scene) {
    this.on = false;
    this.spot = new THREE.SpotLight(TORCH.color, 0, TORCH.distance, TORCH.angle, TORCH.penumbra, 1);
    this.spill = new THREE.PointLight('#ffe4c4', 0, 6, 2);
    this.spot.castShadow = this.spill.castShadow = false;
    scene.add(this.spot, this.spot.target, this.spill);
    this.lights = [this.spot, this.spill];
  }

  toggle() {
    this.on = !this.on;
    return this.on;
  }

  /** Whether the hand-held light is shining (what other players see). */
  shining(P) {
    return this.on && !P.driving;
  }

  /**
   * Places and switches the lights for this frame. dir is where the player looks (the camera direction, or null to
   * use the heading); car is the driven vehicle ({ x, y, z, a, front }) or null; dark is 0 by day and 1 at night.
   */
  update(P, dir, car, dark) {
    const { spot, spill } = this;
    if (car) {
      const fx = Math.sin(car.a), fz = Math.cos(car.a);
      spot.position.set(car.x + fx * car.front, car.y + 0.9, car.z + fz * car.front);
      spot.target.position.set(spot.position.x + fx * 20, car.y - 0.5, spot.position.z + fz * 20);
      Object.assign(spot, { angle: HEAD.angle, penumbra: HEAD.penumbra, distance: HEAD.distance, intensity: dark > 0.35 ? HEAD.intensity : 0 });
      spot.color.set(HEAD.color);
      spill.intensity = 0;
      return;
    }
    const lit = this.shining(P);
    spot.intensity = lit ? TORCH.intensity : 0;
    spill.intensity = lit ? 0.5 : 0;
    if (!lit) return;
    Object.assign(spot, { angle: TORCH.angle, penumbra: TORCH.penumbra, distance: TORCH.distance });
    spot.color.set(TORCH.color);
    if (dir) aim.copy(dir);
    else aim.set(Math.sin(P.heading), -Math.sin(PITCH), Math.cos(P.heading));
    aim.y = Math.max(-0.45, Math.min(0.25, aim.y + 0.12));
    aim.normalize();
    const flat = Math.hypot(aim.x, aim.z) || 1;
    ahead.set(aim.x / flat, 0, aim.z / flat);
    spot.position.set(P.pos.x + ahead.x * AHEAD, P.pos.y + (P.swimming ? SWIM_CHEST : CHEST), P.pos.z + ahead.z * AHEAD);
    spot.target.position.copy(spot.position).addScaledVector(aim, 10);
    spill.position.set(P.pos.x + ahead.x * 0.8, P.pos.y + 1.1, P.pos.z + ahead.z * 0.8);
  }
}

const coneGeo = (() => {
  return new THREE.ConeGeometry(1.9, BEAM, 24, 6, true).translate(0, -BEAM / 2, 0).rotateX(-Math.PI / 2);
})();
const coneMat = new THREE.ShaderMaterial({
  uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color('#ffe8c8') } },
  vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vN; varying vec3 vV; varying float vK;\nvoid main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; vK = position.z / ' + BEAM.toFixed(1) + '; gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}',
  fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uOpacity; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying float vK;\nvoid main() {\n#include <logdepthbuf_fragment>\nfloat k = clamp(vK, 0.0, 1.0); float a = uOpacity * pow(1.0 - k, 1.6) * smoothstep(0.0, 0.1, k) * pow(abs(dot(normalize(vN), normalize(vV))), 1.2); gl_FragColor = vec4(uColor * a, 1.0); }',
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
});
const spotGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const spotMat = new THREE.MeshBasicMaterial({ map: spotTexture(), color: '#ffe2bc', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });

/** The fake flashlight other players carry: a beam cone from the chest and a lit spot on the ground, no real light. */
export class Beam {
  constructor(scene) {
    this.cone = new THREE.Mesh(coneGeo, coneMat);
    this.spot = new THREE.Mesh(spotGeo, spotMat);
    this.cone.visible = this.spot.visible = false;
    this.cone.frustumCulled = false;
    scene.add(this.cone, this.spot);
  }

  /** Sets the shared strength of every remote beam: brighter the darker it is. */
  static dark(v) {
    coneMat.uniforms.uOpacity.value = v * 0.9;
    spotMat.opacity = v * 0.55;
  }

  show(on, x, y, z, heading, swimming) {
    this.cone.visible = this.spot.visible = on && spotMat.opacity > 0.01;
    if (!this.cone.visible) return;
    const fx = Math.sin(heading), fz = Math.cos(heading), chest = y + (swimming ? SWIM_CHEST : CHEST);
    this.cone.position.set(x + fx * AHEAD, chest, z + fz * AHEAD);
    this.cone.rotation.set(PITCH, heading, 0, 'YXZ');
    const gx = x + fx * REACH, gz = z + fz * REACH, g = heightAt(gx, gz);
    this.spot.position.set(gx, (Math.abs(g - y) < 1.5 ? g : y) + 0.04, gz);
    this.spot.rotation.set(0, heading, 0);
    this.spot.scale.set(2.6, 1, 3.8);
  }

  remove() {
    this.cone.removeFromParent();
    this.spot.removeFromParent();
  }
}
