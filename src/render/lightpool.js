import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { EMITTERS } from './emitters.js';
import { drift } from './noise.js';

// Night lighting from the emitter registry. A fixed pool of real point lights lives in the scene from the start (so the
// light count, and with it every shader, never changes) and is handed to the most important emitters near the player,
// fading out and back in on each reassignment. Beyond the pool, every emitter in range gets a glow sprite and a light
// pool on the ground, two instanced draws in all. All of it scales with the sky's darkness, so days look as before.

export const FLASHLIGHT_SLOTS = 1;
const smooth01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const PICK_EVERY = 0.2, FADE = 0.45, REACH = 70, FILL_MAX = 384, STRENGTH = 7;

function radial(soft) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    grad.addColorStop(t, 'rgba(255,255,255,' + (soft ? (1 - t) ** 2 : (1 / (1 + (t / 0.12) ** 2)) * (1 - t * t) ** 2) + ')');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function fillMesh(geo, mat, name) {
  const m = new THREE.InstancedMesh(geo, mat, FILL_MAX);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FILL_MAX * 3), 3);
  m.count = 0;
  m.frustumCulled = false;
  m.visible = false;
  m.renderOrder = 2;
  m.name = name;
  return m;
}

export class LightPool {
  constructor(scene) {
    this.slots = Array.from({ length: Math.max(1, QUALITY.lights - FLASHLIGHT_SLOTS) }, () => {
      const light = new THREE.PointLight('#ffcf8f', 0, 9, 2);
      scene.add(light);
      return { light, e: null, level: 0 };
    });
    const haloMat = new THREE.MeshBasicMaterial({ map: radial(false), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 });
    haloMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', [
        'vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );',
        'float haloS = length( instanceMatrix[ 0 ].xyz );',
        'mvPosition.xyz += normalize( -mvPosition.xyz ) * 0.3 * haloS;',
        'mvPosition.xy += position.xy * haloS;',
        'gl_Position = projectionMatrix * mvPosition;',
      ].join('\n'));
    };
    haloMat.customProgramCacheKey = () => 'emitter-halo';
    haloMat.userData.instanced = true;
    const poolMat = new THREE.MeshBasicMaterial({ map: radial(true), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.halos = fillMesh(new THREE.PlaneGeometry(1, 1), haloMat, 'emitter-halos');
    this.pools = fillMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, 'emitter-pools');
    scene.add(this.halos, this.pools);
    this.materials = [haloMat, poolMat];
    this.wait = 0;
    this.time = 0;
    this.color = new THREE.Color();
    this.m4 = new THREE.Matrix4();
    this.dir = new THREE.Vector3();
  }

  /** Each frame: `night` is the sky's darkness (0 by day, 1 at night), `focus` the player and `camera` the view. */
  update(dt, night, focus, camera) {
    this.time += dt;
    const lit = night > 0.01;
    this.halos.visible = this.pools.visible = lit;
    this.halos.material.opacity = this.pools.material.opacity = night;
    if ((this.wait -= dt) <= 0) {
      this.wait = PICK_EVERY;
      if (lit) this.pick(focus, camera);
    }
    for (const s of this.slots) {
      const want = lit && s.e?.live && s.wanted;
      s.level = Math.max(0, Math.min(1, s.level + (want ? dt : -dt) / FADE));
      if (!s.level && !want) s.e = null;
      const e = s.e;
      if (!e) {
        s.light.intensity = 0;
        continue;
      }
      s.light.position.set(e.x, e.y, e.z);
      const flick = e.flicker ? 1 - e.flicker * 0.25 * (1 + Math.sin(this.time * 11 + e.seed) * Math.sin(this.time * 7.3 + e.seed * 2)) : 1 - (QUALITY.ambient ? 0.06 : 0) * smooth01((drift(e.seed, this.time * 1.7) - 0.62) / 0.15);
      s.light.intensity = STRENGTH * e.power * e.on * night * s.level * flick * (e.range / 9) ** 2;
    }
  }

  pick(focus, camera) {
    const ahead = camera.getWorldDirection(this.dir);
    const fx = focus.x + ahead.x * 6, fz = focus.z + ahead.z * 6;
    const near = [];
    let halos = 0, pools = 0;
    const m4 = this.m4, c = this.color;
    for (const e of EMITTERS) {
      if (e.on <= 0.01) continue;
      const d = Math.hypot(e.x - fx, e.z - fz);
      if (d > REACH + e.range || Math.abs(e.y - focus.y) > REACH * 2) continue;
      if (e.power > 0) near.push([Math.max(0, d - e.range * 0.5) / e.rank, e]);
      if (e.halo > 0 && halos < FILL_MAX) {
        m4.makeScale(e.halo, e.halo, e.halo).setPosition(e.x, e.y, e.z);
        this.halos.setMatrixAt(halos, m4);
        this.halos.setColorAt(halos++, c.set(e.color).multiplyScalar(e.on * 0.8));
      }
      if (e.pool > 0 && e.floor != null && pools < FILL_MAX) {
        m4.makeScale(e.pool * 2, 1, e.pool * 2).setPosition(e.x, e.floor + 0.04, e.z);
        this.pools.setMatrixAt(pools, m4);
        this.pools.setColorAt(pools++, c.set(e.color).multiplyScalar(e.on * e.power * 0.3));
      }
    }
    for (const [m, n] of [[this.halos, halos], [this.pools, pools]]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
    const held = new Set(this.slots.map((s) => s.e).filter(Boolean));
    for (const pair of near) if (held.has(pair[1])) pair[0] -= 4;
    near.sort((a, b) => a[0] - b[0]);
    const want = new Set(near.slice(0, this.slots.length).map((p) => p[1]));
    for (const s of this.slots) s.wanted = !!s.e && want.has(s.e);
    for (const e of want) {
      if (held.has(e)) continue;
      const s = this.slots.find((t) => !t.e);
      if (!s) break;
      s.e = e;
      s.wanted = true;
      s.level = 0;
      s.light.color.set(e.color);
      s.light.distance = e.range;
    }
  }
}
