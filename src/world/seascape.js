import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { WATER, surfPhase, wetLine } from '../render/water.js';
import { heightAt, WATER_LEVEL } from './terrain.js';
import { inLane } from './aircraftdata.js';

// The sea's decorative life around the player: boats from tankers to paddlers, whales and orcas, fish schools under
// the surface, crabs on the wet sand and the sound of the surf. Client-local and random; nothing here is shared,
// collides or can be caught.

const TAU = Math.PI * 2;
const rand = Math.random;
const range = (a, b) => a + rand() * (b - a);
const pick = (list) => list[Math.floor(rand() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const depthAt = (x, z) => WATER_LEVEL - heightAt(x, z);
/** Depth for a boat of length len steering or spawning: the floatplane lane (world/aircraftdata.js) counts as dry. */
const roomAt = (x, z, len) => (inLane(x, z, len / 2) ? -1 : depthAt(x, z));
const WL = WATER_LEVEL;

/**
 * Boat kinds: how many, the ring they appear in around the player (near to far m), where they leave (drop), the
 * depth they keep to and look ahead for, their speed (m/s), and for paddlers daylight and a shore within coast m.
 */
const BOATS = {
  tanker: { n: 3, near: 550, far: 1100, drop: 1800, depth: 8, look: 160, speed: [0, 0.4], len: 180 },
  sail: { n: 4, near: 260, far: 1200, drop: 1700, depth: 3, look: 30, speed: [2, 3.4], len: 9 },
  tug: { n: 2, near: 320, far: 1300, drop: 1800, depth: 4, look: 70, speed: [2.2, 3.2], len: 60 },
  kayak: { n: 2, near: 70, far: 170, drop: 280, depth: 0.7, look: 7, speed: [1, 1.5], len: 4.6, day: true, coast: 140 },
  board: { n: 2, near: 60, far: 150, drop: 260, depth: 0.6, look: 6, speed: [0.6, 1], len: 3.2, day: true, coast: 140 },
};
/** Whales surface every so many s on average while the player is within coast m of the sea, near to far m out; orca of those are a pod of orcas, breach a full breach. */
const MAMMALS = { every: 95, near: 150, far: 620, depth: 7, orca: 0.12, breach: 0.05, coast: 220 };
const SCHOOLS = { n: 3, fish: [7, 13], near: 8, far: 45, drop: 75, depth: [0.35, 2.6] };
const CRABS = { n: 10, near: 4, far: 20, drop: 30, flee: 2.6 };
const SURF = { hear: 130, probe: 0.5 };
const RADII = [2, 4, 7, 11, 16, 22, 30, 40, 52, 66, 82, 100, 120];

const SHIRTS = ['#d8453a', '#2f6db0', '#f2c14e', '#3a8f62', '#ece6da', '#7a4fa0', '#20303f'];
const SKIN = ['#e0b48f', '#c58c64', '#8d5a3b', '#f0caa8', '#5e3b26'];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Accumulates coloured parts into one non-indexed geometry with vertex colours. */
export function kit() {
  const pos = [], col = [], c = new THREE.Color();
  const api = {
    add(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
      const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(M(x, y, z, sx, sy, sz, rx, ry, rz));
      c.set(color);
      const p = g.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        pos.push(p[i], p[i + 1], p[i + 2]);
        col.push(c.r, c.g, c.b);
      }
      return api;
    },
    geo() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return g;
    },
  };
  return api;
}

const box = () => new THREE.BoxGeometry(1, 1, 1);
const ball = (d = 1) => new THREE.IcosahedronGeometry(1, d);
const tri = (a, b, c) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
  return g;
};

/** A hull len long and beam wide whose deck sits free m above the waterline (y 0), tapering to a raked bow at +z. */
export function hull(len, beam, depth, free) {
  const g = new THREE.BoxGeometry(beam, depth, len, 2, 1, 10).toNonIndexed(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), u = z / len + 0.5, top = y > 0;
    let w = u > 0.6 ? 1 - Math.pow((u - 0.6) / 0.4, 1.7) * 0.97 : u < 0.05 ? 0.9 : 1;
    if (!top) w *= 0.6;
    p.setX(i, x * w);
    p.setY(i, y + free - depth / 2 + (top && u > 0.7 ? (u - 0.7) * depth * 0.6 : 0));
    if (!top && u > 0.8) p.setZ(i, z - (u - 0.8) * len * 0.2);
  }
  return g;
}

function sailboat(hc) {
  return kit()
    .add(hull(9, 2.8, 1.5, 0.7), hc)
    .add(box(), '#e6e2d8', 0, 1, -0.6, 2, 0.6, 3)
    .add(box(), '#1d2833', 0, 1.1, -0.6, 2.05, 0.18, 2.6)
    .add(box(), '#c9cbcc', 0, 6.8, 0.8, 0.13, 12.2, 0.13)
    .add(box(), '#c9cbcc', 0, 1.9, -1.4, 0.1, 0.1, 4.4)
    .add(tri([0, 2, 0.72], [0, 12.4, 0.72], [0, 2, -3.5]), '#f7f6f0')
    .add(tri([0, 1.3, 4.2], [0, 11.2, 0.88], [0, 1.4, 0.95]), '#efece4')
    .geo();
}

function tug() {
  return kit()
    .add(hull(18, 6, 3, 1.3), '#9b2c25')
    .add(box(), '#26292c', 0, 1.25, -0.5, 6.05, 0.35, 15.5)
    .add(box(), '#f0efe9', 0, 2.5, 1.2, 4, 2.4, 5.5)
    .add(box(), '#f0efe9', 0, 4.4, 2, 3.4, 1.6, 3.2)
    .add(box(), '#1c2630', 0, 4.6, 2, 3.45, 0.5, 3.25)
    .add(box(), '#e1b23a', 0, 4.5, -1.4, 1.2, 2.6, 1.4)
    .add(box(), '#26292c', 0, 5.9, -1.4, 1.25, 0.4, 1.45)
    .add(box(), '#d9d9d6', 0, 7, 2.5, 0.15, 3.5, 0.15)
    .add(box(), '#2a2a2a', 0, 1.6, -21, 0.08, 0.08, 24)
    .add(hull(40, 11, 2.6, 1), '#55606a', 0, 0, -50)
    .add(box(), '#3f474e', 0, 1.05, -50, 11, 0.1, 37)
    .add(new THREE.ConeGeometry(1, 1, 6), '#8f877b', 0, 2.4, -48, 4.5, 2.8, 14)
    .geo();
}

function tanker(hc, deck) {
  return kit()
    .add(hull(180, 30, 20, 8), hc)
    .add(box(), '#8e2f28', 0, 0.4, -2, 26, 1, 160)
    .add(box(), deck, 0, 8.15, -4, 27, 0.3, 140)
    .add(box(), '#c9c3b6', 0, 8.9, 0, 1.2, 1.2, 130)
    .add(box(), '#c9c3b6', 4, 8.9, 0, 1.2, 1.2, 130)
    .add(box(), '#ece9e2', 0, 15, -72, 24, 14, 16)
    .add(box(), '#ece9e2', 0, 24, -72, 16, 5, 12)
    .add(box(), '#1d2833', 0, 24.6, -71.9, 16.1, 1.4, 12.1)
    .add(box(), '#2f3b52', 0, 24, -82, 6, 12, 6)
    .add(box(), '#d9d9d6', 0, 30, -70, 0.6, 9, 0.6)
    .add(box(), '#d9d9d6', 0, 15, 72, 0.6, 14, 0.6)
    .geo();
}

function paddler(seated, shirt, skin) {
  const k = kit(), y = seated ? 0.2 : 0.95;
  if (!seated) k.add(box(), '#2a2f3a', 0, 0.55, 0, 0.32, 0.8, 0.2);
  return k
    .add(box(), shirt, 0, y + 0.3, -0.05, 0.4, 0.55, 0.24)
    .add(box(), seated ? '#e0562b' : shirt, 0, y + 0.38, -0.05, 0.44, 0.34, 0.28)
    .add(ball(), skin, 0, y + 0.7, -0.03, 0.12, 0.13, 0.12)
    .add(ball(), pick(['#20303f', '#e4d9b8', '#c23b2e']), 0, y + 0.79, -0.04, 0.125, 0.06, 0.125);
}

function kayak(hc, shirt, skin) {
  const body = paddler(true, shirt, skin).add(hull(4.6, 0.62, 0.4, 0.18), hc).add(box(), '#202020', 0, 0.2, -0.05, 0.5, 0.04, 0.8).geo();
  const paddle = kit()
    .add(box(), '#2a2a2a', 0, 0, 0, 2.2, 0.035, 0.035)
    .add(box(), '#e8e2d2', 1.15, 0, 0, 0.42, 0.02, 0.17)
    .add(box(), '#e8e2d2', -1.15, 0, 0, 0.42, 0.02, 0.17)
    .add(box(), shirt, 0.24, 0.02, -0.16, 0.08, 0.08, 0.36, 0, 0.5)
    .add(box(), shirt, -0.24, 0.02, -0.16, 0.08, 0.08, 0.36, 0, -0.5)
    .geo();
  return { body, paddle, pivot: [0, 0.6, 0.18] };
}

function board(hc, shirt, skin) {
  const body = paddler(false, shirt, skin).add(hull(3.2, 0.78, 0.16, 0.08), hc).geo();
  const paddle = kit()
    .add(box(), '#2a2a2a', 0, -0.5, 0, 0.035, 2, 0.035)
    .add(box(), '#20303f', 0, -1.45, 0, 0.2, 0.42, 0.02)
    .add(box(), shirt, -0.12, 0.05, -0.12, 0.08, 0.08, 0.34, 0, -0.4)
    .geo();
  return { body, paddle, pivot: [0, 1.3, 0.14] };
}

function whale() {
  return kit()
    .add(ball(1), '#2b3036', 0, 0, 0, 1.6, 1.45, 6.6)
    .add(ball(1), '#2b3036', 0, -0.1, 3.8, 1.5, 1.15, 2.6)
    .add(ball(0), '#c9ccd0', 0, -0.55, 1.5, 1.1, 0.95, 4.2)
    .add(box(), '#2b3036', 1.9, -0.6, 2.2, 3.6, 0.15, 0.7, 0, -0.5, -0.4)
    .add(box(), '#2b3036', -1.9, -0.6, 2.2, 3.6, 0.15, 0.7, 0, 0.5, 0.4)
    .add(new THREE.ConeGeometry(1, 1, 3), '#2b3036', 0, 1.35, -2.6, 0.12, 0.6, 0.6, -0.3)
    .add(box(), '#2b3036', 0, 0.2, -7, 0.5, 0.5, 2)
    .add(tri([0, 0.2, -7.6], [2.4, 0.2, -8.6], [0.3, 0.2, -8.2]), '#30363d')
    .add(tri([0, 0.2, -7.6], [-2.4, 0.2, -8.6], [-0.3, 0.2, -8.2]), '#30363d')
    .geo();
}

function orca(male) {
  return kit()
    .add(ball(1), '#16181b', 0, 0, 0, 0.95, 1, 3.6)
    .add(ball(0), '#eef0f0', 0, -0.55, 0.9, 0.65, 0.5, 2.2)
    .add(ball(0), '#eef0f0', 0.55, 0.35, 2.3, 0.35, 0.18, 0.42)
    .add(ball(0), '#eef0f0', -0.55, 0.35, 2.3, 0.35, 0.18, 0.42)
    .add(new THREE.ConeGeometry(1, 1, 3), '#16181b', 0, male ? 1.7 : 1.25, -0.2, 0.08, male ? 1.6 : 0.8, 0.55, male ? 0 : -0.35)
    .add(box(), '#16181b', 1, -0.5, 1.4, 1.1, 0.1, 0.5, 0, -0.4, -0.3)
    .add(box(), '#16181b', -1, -0.5, 1.4, 1.1, 0.1, 0.5, 0, 0.4, 0.3)
    .add(tri([0, 0.1, -3.4], [1.2, 0.1, -4.2], [0.2, 0.1, -4]), '#16181b')
    .add(tri([0, 0.1, -3.4], [-1.2, 0.1, -4.2], [-0.2, 0.1, -4]), '#16181b')
    .geo();
}

function crab() {
  return kit()
    .add(ball(0), '#a15a3a', 0, 0.03, 0, 0.06, 0.025, 0.045)
    .add(ball(0), '#b8673f', 0.07, 0.03, 0.035, 0.025, 0.015, 0.02)
    .add(ball(0), '#b8673f', -0.07, 0.03, 0.035, 0.025, 0.015, 0.02)
    .add(box(), '#7a3f28', 0, 0.012, 0, 0.17, 0.008, 0.012)
    .add(box(), '#7a3f28', 0, 0.012, -0.02, 0.16, 0.008, 0.012)
    .add(box(), '#7a3f28', 0, 0.012, 0.02, 0.15, 0.008, 0.012)
    .geo();
}

/** Spray and blow mist: world-sized points with gravity and drag. */
class Spray {
  constructor(scene, n = 260) {
    this.n = n;
    this.next = 0;
    this.alive = 0;
    this.pos = new Float32Array(n * 3).fill(-1e4);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.drag = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const dot = document.createElement('canvas');
    dot.width = dot.height = 32;
    const c = dot.getContext('2d'), grad = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ color: '#eef5f8', size: 1.1, map: new THREE.CanvasTexture(dot), transparent: true, opacity: 0.75, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  burst(x, y, z, count, { up = 6, spread = 1, life = 1.6, drag = 0.4, r = 0.3 } = {}) {
    for (let c = 0; c < count; c++) {
      const i = this.next, a = rand() * TAU, s = rand() * spread;
      this.next = (this.next + 1) % this.n;
      if (this.life[i] <= 0) this.alive++;
      this.life[i] = life * range(0.6, 1.1);
      this.drag[i] = drag;
      this.pos.set([x + Math.cos(a) * r * rand(), y, z + Math.sin(a) * r * rand()], i * 3);
      this.vel.set([Math.cos(a) * s, up * range(0.6, 1.1), Math.sin(a) * s], i * 3);
    }
    this.points.visible = true;
  }

  update(dt) {
    if (!this.alive) return;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0 || this.pos[i * 3 + 1] < WL - 0.2) {
        this.life[i] = 0;
        this.alive--;
        this.pos[i * 3 + 1] = -1e4;
        continue;
      }
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k;
      this.vel[i * 3 + 2] *= k;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - 9.8 * dt * (1 - this.drag[i] * 0.5);
      for (let j = 0; j < 3; j++) this.pos[i * 3 + j] += this.vel[i * 3 + j] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.visible = this.alive > 0;
  }
}

export class Seascape {
  constructor({ scene, sound }) {
    this.sound = sound;
    this.time = 0;
    this.probeClock = 0;
    this.shore = [];
    this.coast = Infinity;
    this.mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: THREE.DoubleSide }));
    this.materials = [this.mat];
    this.lampMat = new THREE.PointsMaterial({ color: '#ffe3a8', size: 3, sizeAttenuation: false });
    const mesh = (geo) => {
      const m = new THREE.Mesh(geo, this.mat);
      m.castShadow = false;
      m.receiveShadow = true;
      return m;
    };
    const lamps = (pts) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
      return new THREE.Points(g, this.lampMat);
    };
    const LAMPS = { tanker: [[0, 34, -70], [0, 29, 72], [12, 10, -40], [-12, 10, -40], [12, 10, 30], [-12, 10, 30]], sail: [[0, 12.9, 0.8]], tug: [[0, 8.8, 2.5], [0, 2.4, -50]] };
    const make = {
      tanker: (i) => ({ body: tanker(['#25282b', '#30475e', '#3b2d2a'][i % 3], ['#6d4b3a', '#5c6d5a', '#7a6a55'][i % 3]) }),
      sail: (i) => ({ body: sailboat(['#f2f1ec', '#1f3550', '#f2f1ec', '#8c2a2a'][i % 4]) }),
      tug: () => ({ body: tug() }),
      kayak: (i) => kayak(['#e5b521', '#d2482c', '#2f8fb3', '#3cab6a'][i % 4], pick(SHIRTS), pick(SKIN)),
      board: (i) => board(['#f3f0e6', '#4bb3c9', '#f08a5d'][i % 3], pick(SHIRTS), pick(SKIN)),
    };
    this.boats = [];
    for (const [name, T] of Object.entries(BOATS)) {
      T.name = name;
      for (let i = 0; i < T.n; i++) {
        const parts = make[name](i), group = new THREE.Group();
        group.add(mesh(parts.body));
        let paddle = null;
        if (parts.paddle) {
          paddle = mesh(parts.paddle);
          paddle.position.set(...parts.pivot);
          group.add(paddle);
        }
        if (LAMPS[name]) group.add((group.userData.lamps = lamps(LAMPS[name])));
        group.rotation.order = 'YXZ';
        group.visible = false;
        scene.add(group);
        this.boats.push({ T, group, paddle, on: false, x: 0, z: 0, h: 0, v: 0, ph: rand() * TAU, side: 1, strokes: 0 });
      }
    }

    this.whale = mesh(whale());
    this.whale.rotation.order = 'YXZ';
    this.whale.visible = false;
    scene.add(this.whale);
    this.orcas = [orca(true), orca(false)].flatMap((g, k) => Array.from({ length: k ? 4 : 1 }, () => {
      const m = mesh(g);
      m.rotation.order = 'YXZ';
      m.visible = false;
      scene.add(m);
      return m;
    }));
    this.event = null;
    this.eventClock = MAMMALS.every * range(0.2, 0.6);
    this.spray = new Spray(scene);
    this.rings = Array.from({ length: 10 }, () => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.userData.life = 0;
      scene.add(m);
      return m;
    });

    const fishMat = new THREE.MeshBasicMaterial({ color: '#0d1a20', transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.fishMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 0.01, 0.3), fishMat, SCHOOLS.n * SCHOOLS.fish[1]);
    this.crabMesh = new THREE.InstancedMesh(crab(), this.mat, CRABS.n);
    for (const m of [this.fishMesh, this.crabMesh]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
    }
    this.schools = Array.from({ length: SCHOOLS.n }, () => ({ on: false }));
    this.crabs = Array.from({ length: CRABS.n }, () => ({ on: false }));
    this.crabClock = 0;
  }

  /** Where the sea meets the land around (px, pz): the nearest crossing in each of 24 directions, nearest first. */
  probe(px, pz) {
    const wet = heightAt(px, pz) < WL, out = [];
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU, dx = Math.sin(a), dz = Math.cos(a);
      for (const r of RADII) {
        const x = px + dx * r, z = pz + dz * r;
        if (heightAt(x, z) < WL === wet) continue;
        out.push({ x, z, d: r, a });
        break;
      }
    }
    out.sort((p, q) => p.d - q.d);
    this.coast = wet ? 0 : out[0]?.d ?? Infinity;
    const keep = out.slice(0, 1);
    const other = out.find((p) => Math.abs(wrap(p.a - out[0].a)) > 1 && p.d < out[0].d * 2 + 20);
    if (other) keep.push(other);
    for (const p of keep) {
      const old = this.shore.find((s) => Math.hypot(s.x - p.x, s.z - p.z) < 25);
      p.last = old ? old.last : surfPhase(p.x, p.z);
    }
    this.shore = keep;
  }

  /** A sea point between near and far m from (px, pz) at least depth deep and len clear of the floatplane lane, toward yaw when given. */
  seaSpot(px, pz, near, far, depth, yaw = null, len = 0) {
    for (let k = 0; k < 14; k++) {
      const a = yaw != null && k < 9 ? yaw + range(-0.9, 0.9) : rand() * TAU, r = range(near, far);
      const x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r;
      if (roomAt(x, z, len) >= depth) return { x, z };
    }
    return null;
  }

  update(dt, { pos, camera, day = 1, inside = false }) {
    if (dt <= 0) return;
    this.time += dt;
    const px = pos.x, pz = pos.z;
    if ((this.probeClock -= dt) <= 0) {
      this.probeClock = SURF.probe;
      this.probe(px, pz);
    }
    camera.getWorldDirection(_v);
    const yaw = Math.atan2(_v.x, _v.z);
    this.boatsUpdate(dt, px, pz, day, yaw);
    this.mammalsUpdate(dt, px, pz, day, yaw);
    this.schoolsUpdate(dt, px, pz, pos.y);
    this.crabsUpdate(dt, px, pz, pos.y, day);
    this.spray.update(dt);
    this.ringsUpdate(dt);
    this.surf(inside);
  }

  boatsUpdate(dt, px, pz, day, yaw) {
    const night = day < 0.35;
    for (const b of this.boats) {
      const T = b.T;
      if (!b.on) {
        if ((T.day && night) || (T.coast && this.coast > T.coast) || rand() > dt * 0.5) continue;
        const s = this.seaSpot(px, pz, T.near, T.far, T.depth + 0.5, T.coast ? null : yaw + Math.PI * (rand() < 0.5 ? 1 : 0), T.len);
        if (!s || this.boats.some((o) => o.on && Math.hypot(o.x - s.x, o.z - s.z) < Math.max(T.len, o.T.len) * 1.5)) continue;
        let h = rand() * TAU;
        for (let k = 0; k < 8 && roomAt(s.x + Math.sin(h) * T.look, s.z + Math.cos(h) * T.look, T.len) < T.depth; k++) h += TAU / 8;
        Object.assign(b, { on: true, x: s.x, z: s.z, h, v: range(...T.speed), turn: 0 });
        b.group.visible = true;
      }
      if (Math.hypot(b.x - px, b.z - pz) > T.drop || depthAt(b.x, b.z) < T.depth * 0.4) {
        b.on = false;
        b.group.visible = false;
        continue;
      }
      const probe = (da) => roomAt(b.x + Math.sin(b.h + da) * T.look, b.z + Math.cos(b.h + da) * T.look, T.len);
      if (b.v > 0.05 && probe(0) < T.depth) {
        if (!b.turn) b.turn = probe(0.7) > probe(-0.7) ? 1 : -1;
        b.h += b.turn * (6 / T.look + 0.05) * dt;
      } else {
        b.turn = 0;
        b.h += Math.sin(this.time * 0.05 + b.ph) * 0.02 * dt;
      }
      b.x += Math.sin(b.h) * b.v * dt;
      b.z += Math.cos(b.h) * b.v * dt;
      const k = clamp(9 / T.len, 0.05, 1), t = this.time + b.ph;
      b.group.position.set(b.x, WL + Math.sin(t * 1.3) * 0.08 * k - (T.name === 'tanker' ? 0 : 0.02), b.z);
      const heel = T.name === 'sail' ? 0.13 : 0;
      b.group.rotation.set(Math.sin(t * 0.9) * 0.04 * k, b.h, heel + Math.sin(t * 1.1 + 1) * 0.06 * k);
      if (b.group.userData.lamps) b.group.userData.lamps.visible = night;
      if (b.paddle) this.stroke(b, dt);
    }
  }

  stroke(b, dt) {
    const p = b.paddle;
    if (b.T.name === 'kayak') {
      b.ph += dt * 2.4;
      p.rotation.set(0, Math.sin(b.ph) * 0.35, Math.sin(b.ph) * 0.45);
      return;
    }
    const before = Math.floor(b.ph / TAU);
    b.ph += dt * 1.7;
    if (Math.floor(b.ph / TAU) !== before && ++b.strokes % 4 === 0) b.side = -b.side;
    p.position.x = b.side * 0.32;
    p.rotation.set(Math.sin(b.ph) * 0.6, 0, b.side * 0.22);
  }

  mammalsUpdate(dt, px, pz, day, yaw) {
    if (!this.event) {
      if (day < 0.25 || this.coast > MAMMALS.coast || (this.eventClock -= dt) > 0) return;
      this.eventClock = MAMMALS.every * range(0.5, 1.5);
      const s = this.seaSpot(px, pz, MAMMALS.near, MAMMALS.far, MAMMALS.depth, yaw);
      if (!s) return;
      const h = rand() * TAU;
      if (rand() < MAMMALS.orca) {
        const n = 3 + Math.floor(rand() * 3);
        this.event = { kind: 'orca', x: s.x, z: s.z, h, t: 0, dur: 45, pod: this.orcas.slice(0, n).map((m, i) => ({ m, lat: i ? range(-7, 7) : 0, lon: i ? range(-9, 6) : 0, ph: rand() * 5, k: i ? range(0.8, 1) : 1, up: false })) };
      } else {
        this.event = { kind: rand() < MAMMALS.breach ? 'breach' : 'whale', x: s.x, z: s.z, h, t: 0, blows: 2 + Math.floor(rand() * 2), blown: -1, splashed: 0 };
      }
      return;
    }
    const e = this.event;
    e.t += dt;
    if (e.kind === 'orca') return this.orcaUpdate(e, dt, px, pz);
    const W = this.whale, fx = Math.sin(e.h), fz = Math.cos(e.h);
    let y, pitch, roll = 0, done = false;
    if (e.kind === 'breach') {
      const t = e.t;
      y = WL - 9 + 14.6 * t - 4.9 * t * t;
      pitch = -1.4 + t * 0.8;
      roll = t * 0.7;
      e.x += fx * 1.5 * dt;
      e.z += fz * 1.5 * dt;
      if (!e.splashed && y > WL - 3) {
        e.splashed = 1;
        this.splash(e.x, e.z, 70, 7, 4, px, pz, 0.6);
      }
      if (e.splashed === 1 && t > 2.4) {
        e.splashed = 2;
        this.splash(e.x + fx * 4, e.z + fz * 4, 160, 10, 7, px, pz, 1);
      }
      done = t > 3.4;
    } else {
      const C = 7, k = Math.floor(e.t / C);
      e.x += fx * 1.8 * dt;
      e.z += fz * 1.8 * dt;
      if (k < e.blows) {
        const u = e.t / C - k;
        y = WL - 2.6 + 1.95 * Math.sin(Math.PI * u);
        pitch = Math.cos(Math.PI * u) * -0.12;
        if (u > 0.32 && e.blown < k) {
          e.blown = k;
          this.blow(e.x + fx * 3.6, e.z + fz * 3.6, 1, px, pz);
        }
      } else {
        const u = (e.t - e.blows * C) / 6;
        y = WL - 1.1 - u * 6;
        pitch = 0.95 * Math.sin((Math.min(1, u * 1.6) * Math.PI) / 2);
        done = u >= 1;
      }
    }
    W.visible = !done;
    W.position.set(e.x, y, e.z);
    W.rotation.set(pitch, e.h, roll);
    if (done) this.event = null;
  }

  orcaUpdate(e, dt, px, pz) {
    const fx = Math.sin(e.h), fz = Math.cos(e.h), rx = Math.cos(e.h), rz = -Math.sin(e.h);
    e.x += fx * 3.4 * dt;
    e.z += fz * 3.4 * dt;
    let any = false;
    for (const o of e.pod) {
      const u = ((e.t + o.ph) / 5.5) % 1, x = e.x + rx * o.lat + fx * o.lon, z = e.z + rz * o.lat + fz * o.lon;
      const up = u < 0.4 && e.t < e.dur;
      o.m.visible = up;
      if (!up) {
        o.up = false;
        continue;
      }
      any = true;
      const s = u / 0.4;
      o.m.position.set(x, WL - 1.75 + 1.4 * Math.sin(Math.PI * s), z);
      o.m.rotation.set(Math.cos(Math.PI * s) * -0.3, e.h, 0);
      o.m.scale.setScalar(o.k);
      if (!o.up && s > 0.15) {
        o.up = true;
        this.blow(x + fx * 2.4, z + fz * 2.4, 0.45, px, pz);
      }
    }
    if (!any && e.t >= e.dur) this.event = null;
  }

  blow(x, z, size, px, pz) {
    this.spray.burst(x, WL + 0.6, z, Math.round(40 * size), { up: 8.5 * Math.sqrt(size), spread: 0.9, life: 1.6, drag: 0.9, r: 0.25 });
    const d = Math.hypot(x - px, z - pz);
    if (d > 320 || !this.sound.live()) return;
    const s = this.sound, at = s.ctx.currentTime + 0.02 + d / 343, v = (1 - d / 320) ** 2 * size;
    s.grain(at, { buffer: s.pink, f: 900, sweep: 420, q: 0.5, gain: 0.06 * v, attack: 0.07, decay: 1.1 }, s.out(s.panTo(x, z), true));
  }

  splash(x, z, count, up, size, px, pz, vol) {
    this.spray.burst(x, WL + 0.2, z, count, { up, spread: size, life: 2.2, drag: 0.3, r: size * 0.6 });
    this.ring(x, z, size * 2.5);
    const d = Math.hypot(x - px, z - pz);
    if (d > 900 || !this.sound.live()) return;
    const s = this.sound, at = s.ctx.currentTime + 0.02 + d / 343, v = (1 - d / 900) ** 2 * vol, out = s.out(s.panTo(x, z), true);
    s.thump(at, 55, 0.18 * v, 0.9, out);
    s.grain(at, { buffer: s.pink, type: 'lowpass', f: 1400, sweep: 300, q: 0.5, gain: 0.12 * v, attack: 0.04, decay: 2 }, out);
  }

  ring(x, z, size) {
    const m = this.rings.find((r) => r.userData.life <= 0);
    if (!m) return;
    m.position.set(x, WL + 0.04, z);
    Object.assign(m.userData, { life: 1, size });
    m.visible = true;
  }

  ringsUpdate(dt) {
    for (const m of this.rings) {
      if (m.userData.life <= 0) continue;
      m.userData.life -= dt * 0.35;
      m.scale.setScalar(0.2 + (1 - Math.max(0, m.userData.life)) * m.userData.size);
      m.material.opacity = Math.max(0, m.userData.life) * 0.6;
      if (m.userData.life <= 0) m.visible = false;
    }
  }

  schoolsUpdate(dt, px, pz, py) {
    const [d0, d1] = SCHOOLS.depth, ok = (x, z) => {
      const d = depthAt(x, z);
      return d >= d0 && d <= d1;
    };
    let n = 0;
    for (const S of this.schools) {
      if (!S.on) {
        if (this.coast > 60 || rand() > dt * 0.4) continue;
        const a = rand() * TAU, r = range(SCHOOLS.near, SCHOOLS.far), x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r;
        if (!ok(x, z)) continue;
        const count = Math.round(range(...SCHOOLS.fish));
        Object.assign(S, { on: true, x, z, h: rand() * TAU, v: range(0.5, 0.9), life: range(40, 90), dart: 0, seed: rand() * 100, fish: Array.from({ length: count }, () => ({ ox: range(-0.9, 0.9), oz: range(-1.4, 1.4), ph: rand() * TAU })) });
      }
      S.life -= dt;
      if (S.life <= 0 || Math.hypot(S.x - px, S.z - pz) > SCHOOLS.drop) {
        S.on = false;
        continue;
      }
      if (Math.hypot(S.x - px, S.z - pz) < 4.5 && py < WL + 1.8 && S.dart <= 0) {
        S.dart = 1.2;
        S.h = Math.atan2(S.x - px, S.z - pz) + range(-0.4, 0.4);
      }
      S.dart -= dt;
      const v = S.dart > 0 ? 3.2 : S.v;
      if (!ok(S.x + Math.sin(S.h) * 3, S.z + Math.cos(S.h) * 3)) S.h += (ok(S.x + Math.sin(S.h + 0.8) * 3, S.z + Math.cos(S.h + 0.8) * 3) ? 1 : -1) * 2.2 * dt;
      else S.h += Math.sin(this.time * 0.6 + S.seed) * 0.5 * dt;
      S.x += Math.sin(S.h) * v * dt;
      S.z += Math.cos(S.h) * v * dt;
      const c = Math.cos(S.h), s = Math.sin(S.h), tight = S.dart > 0 ? 0.6 : 1;
      for (const f of S.fish) {
        const ox = (f.ox + Math.sin(this.time * 1.3 + f.ph) * 0.25) * tight, oz = f.oz * tight;
        _p.set(S.x + ox * c + oz * s, WL + 0.025, S.z - ox * s + oz * c);
        _q.setFromEuler(_e.set(0, S.h + Math.sin(this.time * (S.dart > 0 ? 18 : 7) + f.ph) * 0.18, 0));
        this.fishMesh.setMatrixAt(n++, _m.compose(_p, _q, _s.setScalar(1)));
      }
    }
    this.fishMesh.count = n;
    this.fishMesh.visible = n > 0;
    if (n) this.fishMesh.instanceMatrix.needsUpdate = true;
  }

  crabsUpdate(dt, px, pz, py, day) {
    const top = wetLine() + 0.6, low = WL + WATER.uTide.value + 0.03;
    let n = 0;
    if ((this.crabClock -= dt) <= 0) {
      this.crabClock = 0.3;
      const C = this.crabs.find((c) => !c.on);
      if (C && this.coast < 40 && day > 0.15) {
        const a = rand() * TAU, r = range(CRABS.near, CRABS.far), x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r, h = heightAt(x, z);
        const flat = Math.abs(heightAt(x + 0.5, z) - h) + Math.abs(heightAt(x, z + 0.5) - h) < 0.25;
        if (h > low && h < top && flat) Object.assign(C, { on: true, x, z, yaw: rand() * TAU, st: 'idle', t: range(0.5, 3), dig: 0, dir: 1, sc: range(0.8, 1.4) });
      }
    }
    for (const C of this.crabs) {
      if (!C.on) continue;
      const dp = Math.hypot(C.x - px, C.z - pz);
      if (dp > CRABS.drop) {
        C.on = false;
        continue;
      }
      if (C.st !== 'flee' && C.st !== 'dig' && dp < CRABS.flee && Math.abs(py - heightAt(C.x, C.z)) < 2) {
        Object.assign(C, { st: 'flee', t: range(0.8, 1.4), yaw: Math.atan2(C.x - px, C.z - pz) - Math.PI / 2, dir: 1 });
      }
      C.t -= dt;
      if (C.st === 'idle' && C.t <= 0) Object.assign(C, { st: 'walk', t: range(0.4, 1.4), dir: rand() < 0.5 ? 1 : -1, yaw: C.yaw + range(-0.5, 0.5) });
      else if (C.st === 'walk' && C.t <= 0) Object.assign(C, { st: 'idle', t: range(1, 4) });
      else if (C.st === 'flee' && C.t <= 0) Object.assign(C, { st: 'dig', t: 0.7 });
      else if (C.st === 'dig' && C.t <= 0) {
        C.on = false;
        continue;
      }
      const moving = C.st === 'walk' || C.st === 'flee';
      if (moving) {
        const v = (C.st === 'flee' ? 1.7 : 0.45) * C.dir, nx = C.x + Math.cos(C.yaw) * v * dt, nz = C.z - Math.sin(C.yaw) * v * dt, h = heightAt(nx, nz);
        if (h > low - 0.05 && h < top + 0.3) {
          C.x = nx;
          C.z = nz;
        } else C.dir = -C.dir;
      }
      if (C.st === 'dig') C.dig = Math.min(0.08, C.dig + dt * 0.12);
      _p.set(C.x, heightAt(C.x, C.z) - C.dig, C.z);
      _q.setFromEuler(_e.set(0, C.yaw, moving ? Math.sin(this.time * 40 + C.x) * 0.08 : 0));
      this.crabMesh.setMatrixAt(n++, _m.compose(_p, _q, _s.setScalar(C.sc)));
    }
    this.crabMesh.count = n;
    this.crabMesh.visible = n > 0;
    if (n) this.crabMesh.instanceMatrix.needsUpdate = true;
  }

  /** Breakers on the nearest stretches of shore, each when the surf shader's bore reaches that waterline. */
  surf(inside) {
    const s = this.sound;
    if (!s.live()) return;
    const ctx = s.ctx, t = ctx.currentTime, swell = WATER.uSwell.value;
    if (!this.bed) {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      src.buffer = s.pink;
      src.loop = true;
      f.type = 'lowpass';
      f.frequency.value = 420;
      this.bedPan = ctx.createStereoPanner();
      this.bed = ctx.createGain();
      this.bed.gain.value = 0;
      src.connect(f).connect(this.bed).connect(this.bedPan).connect(s.env);
      src.start(0, rand() * 2);
    }
    const near = this.shore[0], k = near && !inside ? Math.max(0, 1 - near.d / SURF.hear) ** 2 : 0;
    this.bed.gain.setTargetAtTime(0.03 * k * Math.min(1.3, swell), t, 0.8);
    if (near) this.bedPan.pan.setTargetAtTime(s.panTo(near.x, near.z) * 0.6, t, 0.5);
    for (const p of this.shore) {
      const ph = surfPhase(p.x, p.z), crossed = p.last < 0.5 && ph >= 0.5 && ph - p.last < 0.3;
      p.last = ph;
      if (!crossed || inside || p.d > SURF.hear) continue;
      this.wave(p.x, p.z, (1 - p.d / SURF.hear) ** 2 * Math.min(1.3, swell) * (p === near ? 1 : 0.6));
    }
  }

  wave(x, z, vol) {
    const s = this.sound, ctx = s.ctx, t = ctx.currentTime + 0.02, out = s.out(s.panTo(x, z), true);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = s.pink;
    src.loop = true;
    f.type = 'lowpass';
    f.Q.value = 0.4;
    f.frequency.setValueAtTime(320, t);
    f.frequency.linearRampToValueAtTime(1300 + rand() * 400, t + 0.6);
    f.frequency.exponentialRampToValueAtTime(380, t + 3.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(s.cap.wave * vol + 0.0002, t + 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    src.connect(f).connect(g).connect(out);
    src.start(t, rand() * 2);
    src.stop(t + 3.9);
    s.grain(t + 1.3, { buffer: s.pink, f: 2600, sweep: 1100, q: 0.5, gain: 0.2 * s.cap.wave * vol, attack: 0.5, decay: 1.6 }, out);
  }
}
