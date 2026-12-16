import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { LightSwitch, sharedLight } from './vehiclelights.js';

const CHEST = 1.35, SWIM_CHEST = 0.35, AHEAD = 0.3, BEAM = 9, REACH = 6.5, PITCH = 0.2;
const TORCH = { color: '#fff1dc', intensity: 12, distance: 40, angle: 0.5, penumbra: 0.85 };
const HEAD = { color: '#fff6e6', intensity: 90, distance: 55, angle: 0.62, penumbra: 0.5 };
const BIKE = { intensity: 34, distance: 30, angle: 0.5, penumbra: 0.6 };
const GLOW = { w: 0.42, h: 0.26, head: '#fff4dc', tail: '#ff3a24' };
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
 * The local player's flashlight: one spot light with a soft, wide cone, the slot render/lightpool.js reserves
 * (FLASHLIGHT_SLOTS). It is added once and stays visible, switched by intensity only, so toggling never recompiles a
 * shader. In a vehicle or on the bike the same spot becomes the headlights while the lights are on
 * (player/vehiclelights.js: automatic after dark until toggled), with lamp glows front and back; a hand flashlight
 * switched on while riding the bike takes the spot back.
 */
export class Flashlight {
  constructor(scene) {
    this.on = false;
    this.spot = new THREE.SpotLight(TORCH.color, 0, TORCH.distance, TORCH.angle, TORCH.penumbra, 1);
    this.spot.castShadow = false;
    scene.add(this.spot, this.spot.target);
    this.lamps = new LightSwitch();
    this.glow = new LampGlow(scene);
    this.lit = false;
    this.mine = false;
    this.dark = 0;
  }

  toggle() {
    this.on = !this.on;
    return this.on;
  }

  /** The lights key: flips the ride's lights when they are the player's to switch; returns false otherwise. */
  lights() {
    if (!this.mine) return false;
    this.lit = this.lamps.toggle(this.dark);
    return true;
  }

  /** Whether the light shows for other players (the presence bit): the hand flashlight, or lights you switch. */
  shining(P) {
    return sharedLight({ torch: this.on, lit: this.lit, mine: this.mine, driving: !!P.driving });
  }

  /**
   * Places and switches the lights for this frame. dir is where the player looks (the camera direction, or null to
   * use the heading); ride is what the player is in ({ key, x, y, z, a, lamps, mine, driverLit, bike }, from
   * Driving.ride or bikeRide) or null; dark is 0 by day and 1 at night.
   */
  update(P, dir, ride, dark) {
    const { spot } = this;
    this.dark = dark;
    this.lamps.ride(ride?.key ?? null);
    this.mine = !!(ride?.mine && ride.lamps);
    this.lit = !!ride?.lamps && (this.mine || ride.driverLit == null ? this.lamps.lit(dark) : ride.driverLit);
    this.glow.show(this.lit, ride, ride?.lamps);
    if (ride && !(ride.bike && this.on)) {
      const L = ride.lamps, fx = Math.sin(ride.a), fz = Math.cos(ride.a), front = L ? L.front : 0, k = ride.bike ? BIKE : HEAD;
      spot.position.set(ride.x + fx * front, ride.y + (L ? L.y + 0.2 : 0.9), ride.z + fz * front);
      spot.target.position.set(spot.position.x + fx * 20, ride.y - 0.5, spot.position.z + fz * 20);
      Object.assign(spot, { angle: k.angle, penumbra: k.penumbra, distance: k.distance, intensity: this.lit ? k.intensity : 0 });
      spot.color.set(HEAD.color);
      return;
    }
    const lit = this.on && !P.driving;
    spot.intensity = lit ? TORCH.intensity : 0;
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
  }
}

const coneGeo = (() => {
  return new THREE.ConeGeometry(1.9, BEAM, 24, 6, true).translate(0, -BEAM / 2, 0).rotateX(-Math.PI / 2);
})();
const coneMat = new THREE.ShaderMaterial({
  uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color('#ffe8c8') } },
  vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vN; varying vec3 vV; varying float vK;\nvoid main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; vK = position.z / ' + BEAM.toFixed(1) + '; gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}',
  fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uOpacity; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying float vK;\nvoid main() {\n#include <logdepthbuf_fragment>\nfloat k = clamp(vK, 0.0, 1.0); float a = uOpacity * pow(1.0 - k, 1.6) * smoothstep(0.0, 0.1, k) * pow(abs(dot(normalize(vN), normalize(vV))), 2.5); gl_FragColor = vec4(uColor * a, 1.0); }',
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
});
const spotGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const spotMat = new THREE.MeshBasicMaterial({ map: spotTexture(), color: '#ffe2bc', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
/** Every Beam's materials, for the warm-up: no Beam is drawn before a peer's light first shows. */
export const BEAM_MATERIALS = [coneMat, spotMat];
for (const m of BEAM_MATERIALS) m.userData.plain = true;

const glowGeo = new THREE.PlaneGeometry(GLOW.w, GLOW.h);
const glowMat = (color) => new THREE.MeshBasicMaterial({ map: spotMat.map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const headMat = glowMat(GLOW.head), tailMat = glowMat(GLOW.tail);

/**
 * Lamp glows on a vehicle or bike: a pair (or one on the centre line) of soft quads facing ahead at the front and
 * behind at the back. Built once with their owner and only moved and shown, on materials shared by every owner.
 */
export class LampGlow {
  constructor(scene) {
    this.meshes = [headMat, headMat, tailMat, tailMat].map((m, i) => {
      const mesh = new THREE.Mesh(glowGeo, m);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.userData.back = i > 1;
      mesh.userData.side = i % 2 ? -1 : 1;
      scene.add(mesh);
      return mesh;
    });
  }

  /** at is the vehicle's base ({ x, y, z, a }), L its lamps (player/vehiclelights.js lampsOf). */
  show(on, at, L) {
    const lit = !!(on && at && L);
    for (const m of this.meshes) {
      m.visible = lit && (L.half > 0 || m.userData.side > 0);
      if (!m.visible) continue;
      const back = m.userData.back, c = Math.cos(at.a), s = Math.sin(at.a), lx = L.half * m.userData.side, lz = back ? L.rear - 0.03 : L.front + 0.03;
      m.position.set(at.x + lx * c + lz * s, at.y + (back ? L.ty : L.y), at.z - lx * s + lz * c);
      m.rotation.set(0, at.a + (back ? Math.PI : 0), 0);
      m.scale.setScalar(L.size);
    }
  }

  remove() {
    for (const m of this.meshes) m.removeFromParent();
  }
}

/** The fake flashlight other players carry: a beam cone from the chest and a lit spot on the ground, no real light. */
export class Beam {
  constructor(scene) {
    this.cone = new THREE.Mesh(coneGeo, coneMat);
    this.spot = new THREE.Mesh(spotGeo, spotMat);
    this.cone.visible = this.spot.visible = false;
    this.cone.frustumCulled = false;
    scene.add(this.cone, this.spot);
    this.glow = new LampGlow(scene);
  }

  /** Sets the shared strength of every remote beam: brighter the darker it is. */
  static dark(v) {
    coneMat.uniforms.uOpacity.value = v * 0.22;
    spotMat.opacity = v * 0.55;
  }

  show(on, x, y, z, heading, swimming) {
    this.glow.show(false);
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

  /** A peer's vehicle with its lights on: the beam from the front lamps and the lamp glows. at is the base ({ x, y, z, a }). */
  car(on, at, L) {
    this.glow.show(on, at, L);
    this.cone.visible = this.spot.visible = !!(on && L) && spotMat.opacity > 0.01;
    if (!this.cone.visible) return;
    const fx = Math.sin(at.a), fz = Math.cos(at.a), x = at.x + fx * L.front, z = at.z + fz * L.front, y = at.y + L.y;
    this.cone.position.set(x, y, z);
    this.cone.rotation.set(0.12, at.a, 0, 'YXZ');
    const gx = x + fx * REACH, gz = z + fz * REACH, g = heightAt(gx, gz);
    this.spot.position.set(gx, (Math.abs(g - at.y) < 1.5 ? g : at.y) + 0.04, gz);
    this.spot.rotation.set(0, at.a, 0);
    this.spot.scale.set(3.4, 1, 4.6);
  }

  remove() {
    this.cone.removeFromParent();
    this.spot.removeFromParent();
    this.glow.remove();
  }
}
