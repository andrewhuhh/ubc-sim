import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { weatherAt } from '../core/gametime.js';
import { paintMaterial } from '../render/paint.js';
import { blend } from '../render/weathermix.js';
import { JETS, jet, jetAt, HELI, heli, heliAt, SEAPLANE, seaplane, seaplaneAt, WATER } from './aircraftdata.js';

// Aircraft in the sky over the campus: high jets drawing contrails, the odd helicopter and floatplanes landing on and
// taking off from English Bay. Their schedule and paths are pure functions of the server clock (world/aircraftdata.js),
// so every player sees the same flight at the same place. Decorative: nothing collides, is shared or can be touched.
// Every mesh, buffer and sound is made at construction and warmed with the scene; update only moves them.

/** How much of the high sky shows through each weather (jets and contrails fly above the cloud deck). */
const SKY_SEEN = { clear: 1, cloudy: 0.3, fog: 0, rain: 0, snow: 0 };
/** Seconds a floatplane's wake lasts and its points. */
const WAKE = { life: 24, points: 28, width: 2.6, spread: 0.7, alpha: 0.6 };
/** Distant drones: peak gain and the distance (m) a voice halves over; voices update every `every` s. */
const DRONE = { jet: 0.016, rotor: 0.05, prop: 0.04, rotorNear: 260, propNear: 220, every: 0.1, sound: 340 };
/** Nav lights: red, green, white; the beacon flashes for `on` s every `every` s. */
const BLINK = { every: 1.3, on: 0.12 };
/** Contrails: the narrowest a contrail draws (half width, radians of view, about a pixel at 1080p), and its brightness over the sky. */
const TRAIL = { minWidth: 0.0011, glow: 1.25 };

const DEG = Math.PI / 180;
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Coloured parts merged into one non-indexed, vertex-coloured geometry. */
function kit() {
  const pos = [], col = [], c = new THREE.Color();
  const api = {
    add(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
      const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(M(x, y, z, sx, sy, sz, rx, ry, rz)), p = g.attributes.position.array;
      c.set(color);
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
const tube = (n = 6) => new THREE.CylinderGeometry(1, 1, 1, n).rotateX(Math.PI / 2);
const cone = (n = 6) => new THREE.ConeGeometry(1, 1, n).rotateX(Math.PI / 2);
const ball = () => new THREE.IcosahedronGeometry(1, 0);

/** An airliner, nose to +z, about 40 m long. */
function airliner() {
  const body = '#eef1f4', grey = '#a8b0b9';
  return kit()
    .add(tube(), body, 0, 0, 0, 2, 2, 34)
    .add(cone(), body, 0, 0, 19.5, 2, 2, 5)
    .add(cone(), body, 0, 0.4, -19.5, 2, 1.6, 5, Math.PI)
    .add(box(), grey, 8.5, -0.6, -1.5, 17, 0.4, 5, 0, -0.5)
    .add(box(), grey, -8.5, -0.6, -1.5, 17, 0.4, 5, 0, 0.5)
    .add(box(), grey, 3.8, -0.4, -17.5, 7, 0.3, 2.6, 0, -0.5)
    .add(box(), grey, -3.8, -0.4, -17.5, 7, 0.3, 2.6, 0, 0.5)
    .add(box(), body, 0, 4, -17.5, 0.4, 6.5, 4.5, -0.45)
    .add(tube(), grey, 6.5, -1.8, 1, 1.1, 1.1, 4.2)
    .add(tube(), grey, -6.5, -1.8, 1, 1.1, 1.1, 4.2)
    .geo();
}

/** A twin-engine helicopter's fuselage, skids and tail, nose to +z (main rotor hub at 0, 2.2, 0.3). */
function helicopter() {
  const white = '#e9ecef', navy = '#1f3550', glass = '#1c2630', dark = '#30363d';
  return kit()
    .add(ball(), white, 0, 0.9, 0.6, 1.25, 1.2, 2.8)
    .add(ball(), navy, 0, 0.45, 0.6, 1.28, 0.6, 2.7)
    .add(ball(), glass, 0, 1.25, 2.3, 0.95, 0.65, 1.1)
    .add(box(), white, 0, 1.85, -0.2, 1.1, 0.5, 2.2)
    .add(box(), white, 0, 1.2, -4.4, 0.35, 0.5, 6)
    .add(box(), navy, 0, 2.05, -7.2, 0.15, 1.6, 0.9, -0.35)
    .add(box(), white, 0, 1.15, -6.6, 1.8, 0.1, 0.5)
    .add(box(), dark, 0.75, -0.45, 0.4, 0.08, 0.08, 3.6)
    .add(box(), dark, -0.75, -0.45, 0.4, 0.08, 0.08, 3.6)
    .add(box(), dark, 0.6, -0.1, 1.2, 0.06, 0.7, 0.06, 0, 0, 0.3)
    .add(box(), dark, -0.6, -0.1, 1.2, 0.06, 0.7, 0.06, 0, 0, -0.3)
    .add(box(), dark, 0.6, -0.1, -0.5, 0.06, 0.7, 0.06, 0, 0, 0.3)
    .add(box(), dark, -0.6, -0.1, -0.5, 0.06, 0.7, 0.06, 0, 0, -0.3)
    .geo();
}

const rotor = (r, chord, color) => kit().add(box(), color, 0, 0, 0, r * 2, 0.06, chord).add(box(), color, 0, 0, 0, chord, 0.06, r * 2).add(tube(8), '#30363d', 0, 0.12, 0, 0.18, 0.18, 0.25, Math.PI / 2).geo();

/** A single-engine floatplane (a Beaver), nose to +z, the floats' keels on y 0. */
function floatplane() {
  const white = '#f1f2ee', blue = '#1d4f8f', yellow = '#e6b632', alum = '#c3c9cf', glass = '#26313b', dark = '#3a3f45';
  const k = kit()
    .add(box(), white, 0, 2.25, 0.3, 1.25, 1.4, 4.4)
    .add(box(), blue, 0, 1.75, 0.3, 1.28, 0.32, 4.42)
    .add(box(), glass, 0, 2.6, 1.6, 1.3, 0.5, 1.2)
    .add(tube(8), white, 0, 2.2, 2.9, 0.68, 0.68, 1.2)
    .add(box(), white, 0, 2.35, -3.2, 0.7, 0.8, 3.4)
    .add(box(), white, 0, 3.1, 0.9, 14.6, 0.16, 1.6)
    .add(box(), yellow, 6.9, 3.1, 0.9, 0.8, 0.17, 1.61)
    .add(box(), yellow, -6.9, 3.1, 0.9, 0.8, 0.17, 1.61)
    .add(box(), white, 0, 2.45, -4.8, 4.2, 0.1, 1)
    .add(box(), blue, 0, 3.3, -4.9, 0.1, 1.6, 1.1, -0.35)
    .add(box(), dark, 2.2, 2.2, 0.6, 0.06, 1.8, 0.06, 0, 0, -0.95)
    .add(box(), dark, -2.2, 2.2, 0.6, 0.06, 1.8, 0.06, 0, 0, 0.95);
  for (const x of [1.35, -1.35]) {
    k.add(box(), alum, x, 0.3, 0.2, 0.55, 0.6, 6.4)
      .add(cone(6), alum, x, 0.38, 3.7, 0.29, 0.29, 1.2)
      .add(box(), dark, x * 0.75, 1.1, 1.3, 0.06, 1.3, 0.06, 0, 0, x > 0 ? 0.5 : -0.5)
      .add(box(), dark, x * 0.75, 1.1, -0.9, 0.06, 1.3, 0.06, 0, 0, x > 0 ? 0.5 : -0.5);
  }
  return k.geo();
}

/** Strips of three vertices across (alpha 0 at the edges), written fresh each frame into fixed buffers: one draw for all. */
class Ribbons {
  constructor(slots, points, material, flat) {
    this.points = points;
    this.flat = flat;
    this.used = 0;
    const verts = slots * points * 3, idx = [];
    this.pos = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 4).fill(1);
    for (let i = 3; i < this.col.length; i += 4) this.col[i] = 0;
    for (let s = 0; s < slots; s++) {
      for (let i = 0; i < points - 1; i++) {
        const a = (s * points + i) * 3, b = a + 3;
        for (let j = 0; j < 2; j++) idx.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
      }
    }
    this.per = (points - 1) * 12;
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    this.px = new Float32Array(points);
    this.py = new Float32Array(points);
    this.pz = new Float32Array(points);
    this.w = new Float32Array(points);
    this.a = new Float32Array(points);
  }

  /** Writes the strip held in px, py, pz (centre), w (half width) and a (alpha) as the next slot, facing eye unless flat. */
  push(eye) {
    const n = this.points, P = this.pos, C = this.col, base = this.used++ * n * 3;
    const { px, py, pz, w, a } = this;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      const tx = px[i1] - px[i0], ty = py[i1] - py[i0], tz = pz[i1] - pz[i0];
      let sx, sy, sz;
      if (this.flat) (sx = -tz), (sy = 0), (sz = tx);
      else {
        const vx = px[i] - eye.x, vy = py[i] - eye.y, vz = pz[i] - eye.z;
        sx = ty * vz - tz * vy;
        sy = tz * vx - tx * vz;
        sz = tx * vy - ty * vx;
      }
      const l = Math.sqrt(sx * sx + sy * sy + sz * sz), k = l > 1e-6 ? w[i] / l : 0, v = base + i * 3;
      for (let j = 0; j < 3; j++) {
        const o = (v + j) * 3, e = j - 1;
        P[o] = px[i] + sx * k * e;
        P[o + 1] = py[i] + sy * k * e;
        P[o + 2] = pz[i] + sz * k * e;
        C[(v + j) * 4 + 3] = j === 1 ? a[i] : 0;
      }
    }
  }

  finish() {
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.used * this.per);
    this.mesh.visible = this.used > 0;
    if (!this.used) return;
    const n = this.used * this.points * 3;
    g.attributes.position.clearUpdateRanges();
    g.attributes.position.addUpdateRange(0, n * 3);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.clearUpdateRanges();
    g.attributes.color.addUpdateRange(0, n * 4);
    g.attributes.color.needsUpdate = true;
  }
}

/** Fixed points for nav lights, coloured once; a light is off when its colour is black. */
class Lights {
  constructor(colors, material) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(colors.length * 3);
    this.base = new Float32Array(colors.flatMap((c) => new THREE.Color(c).toArray()));
    this.col = this.base.slice();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, material);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  set(i, x, y, z, on = 1) {
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    for (let j = 0; j < 3; j++) this.col[i * 3 + j] = this.base[i * 3 + j] * on;
  }

  finish(count, show) {
    const g = this.points.geometry;
    g.setDrawRange(0, count);
    this.points.visible = show && count > 0;
    if (!this.points.visible) return;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }
}

const _eye = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const _p = { x: 0, y: 0, z: 0, on: false, v: 0 }, _p2 = { x: 0, y: 0, z: 0, on: false, v: 0 }, _p3 = { x: 0, y: 0, z: 0, on: false, v: 0 };
const _tint = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);

/** Heading (yaw, model nose +z), climb pitch and a coordinated-turn bank from three samples a, b, c dt s apart. */
function attitude(a, b, c, dt, out) {
  const dx = c.x - a.x, dz = c.z - a.z, dy = c.y - a.y, run = Math.sqrt(dx * dx + dz * dz);
  out.yaw = Math.atan2(dx, dz);
  out.pitch = -Math.atan2(dy, run);
  const y0 = Math.atan2(b.x - a.x, b.z - a.z), y1 = Math.atan2(c.x - b.x, c.z - b.z);
  const turn = Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)) / dt, v = run / (2 * dt);
  out.bank = Math.max(-0.5, Math.min(0.5, Math.atan((v * turn) / 9.8)));
  out.speed = v;
  return out;
}
const _att = { yaw: 0, pitch: 0, bank: 0, speed: 0 };

export class Aircraft {
  /**
   * sky: the sky's uniforms (render/sky.js), read for the horizon and sun colours that light contrails and jets; sound:
   * the Soundscape, whose context prepareSound() builds the drones on. Off entirely under ?lean / the lean memory floor;
   * on the Low preset only about half the jets fly and contrails carry fewer points.
   */
  constructor({ scene, sound = null, sky = null }) {
    this.sound = sound;
    this.sky = sky;
    this.on = !QUALITY.lean;
    this.low = QUALITY.level === 0;
    this.materials = [];
    this.time = 0;
    this.stats = { jets: 0, heli: false, seaplane: false };
    if (!this.on) return;
    const lightMat = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, fog: false, toneMapped: false });
    this.skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.trailMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.wakeMat = new THREE.MeshBasicMaterial({ color: '#f4f8fa', vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, flatShading: true }), { snow: false });
    this.mat.userData.plain = this.trailMat.userData.plain = this.wakeMat.userData.plain = true;
    this.skyMat.userData.instanced = true;
    this.materials.push(lightMat, this.skyMat, this.trailMat, this.wakeMat, this.mat);

    // The high sky: drawn shrunk by JETS.scale about the camera (positioned each frame), true coordinates inside.
    this.high = new THREE.Group();
    this.high.matrixAutoUpdate = false;
    this.jets = new THREE.InstancedMesh(airliner(), this.skyMat, JETS.pool);
    this.jets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.jets.frustumCulled = false;
    this.jets.count = 0;
    this.trails = new Ribbons(JETS.pool, this.low ? JETS.lowPoints : JETS.points, this.trailMat, false);
    this.jetLights = new Lights(Array.from({ length: JETS.pool }, () => ['#ff3b30', '#33e06a', '#ffffff']).flat(), lightMat);
    this.high.add(this.jets, this.trails.mesh, this.jetLights.points);
    this.jetRecs = Array.from({ length: 4 }, () => ({ k: NaN, none: true }));

    const part = (geo) => {
      const m = new THREE.Mesh(geo, this.mat);
      m.castShadow = false;
      m.receiveShadow = false;
      return m;
    };
    this.heli = new THREE.Group();
    this.heli.rotation.order = 'YXZ';
    this.heli.add(part(helicopter()));
    this.rotor = part(rotor(5.6, 0.32, '#2c3138'));
    this.rotor.position.set(0, 2.25, 0.2);
    this.tailRotor = part(rotor(0.85, 0.14, '#2c3138'));
    this.tailRotor.rotation.z = Math.PI / 2;
    this.tailRotor.position.set(0.22, 2, -7.2);
    this.heliLights = new Lights(['#ff3b30', '#ffffff', '#ff3b30'], lightMat);
    this.heli.add(this.rotor, this.tailRotor, this.heliLights.points);
    this.heli.visible = false;
    this.heliRec = { k: NaN, none: true };

    this.plane = new THREE.Group();
    this.plane.rotation.order = 'YXZ';
    this.plane.add(part(floatplane()));
    this.prop = part(kit().add(box(), '#2b2f34', 0, 0, 0, 2.7, 0.18, 0.06).add(cone(8), '#e6b632', 0, 0, 0.12, 0.2, 0.2, 0.35).geo());
    this.prop.position.set(0, 2.2, 3.55);
    this.planeLights = new Lights(['#ff3b30', '#33e06a', '#ffffff'], lightMat);
    this.plane.add(this.prop, this.planeLights.points);
    this.plane.visible = false;
    this.planeRec = { k: NaN, none: true };
    this.wake = new Ribbons(1, WAKE.points, this.wakeMat, true);
    this.wake.mesh.renderOrder = 1;

    scene.add(this.high, this.heli, this.plane, this.wake.mesh);
    this.voices = null;
    this.voiceClock = 0;
  }

  /**
   * Builds the three drone voices (high jet rumble, rotor, propeller) on the Soundscape's context: looping sources at
   * zero gain that update only turns up and pans. Call once behind the loading screen, after sound.prepare().
   */
  prepareSound() {
    const s = this.sound, ctx = s?.ctx;
    if (!this.on || !ctx || this.voices) return;
    const voice = (src, type, f, q) => {
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
      filter.type = type;
      filter.frequency.value = f;
      filter.Q.value = q;
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(pan).connect(s.env);
      return { gain, pan, filter };
    };
    const noise = (buffer) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.start(0, Math.random() * buffer.duration);
      return src;
    };
    const jetVoice = voice(noise(s.brown), 'lowpass', 170, 0.4);
    const chop = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
    chop.gain.value = 0.6;
    lfo.frequency.value = 5.4;
    depth.gain.value = 0.4;
    lfo.connect(depth).connect(chop.gain);
    lfo.start();
    noise(s.brown).connect(chop);
    const rotorVoice = voice(chop, 'lowpass', 340, 0.6);
    const saw = ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.value = 88;
    saw.start();
    const propVoice = voice(saw, 'lowpass', 420, 0.8);
    propVoice.osc = saw;
    this.voices = { jet: jetVoice, rotor: rotorVoice, prop: propVoice };
  }

  /** now: server ms; day: the sky's daylight (0 to 1); weather: the weather mix; inside: the player is indoors. */
  update(dt, { now, camera, day = 1, weather = 'clear', inside = false }) {
    if (!this.on) return;
    this.time += dt;
    const t = now / 1000;
    camera.getWorldPosition(_eye);
    const night = day < 0.45, blink = t % BLINK.every < BLINK.on ? 1 : 0;
    this.tint(day);
    this.jetsUpdate(t, inside ? 0 : blend(weather, SKY_SEEN), day, night, blink);
    this.heliUpdate(t, dt, inside, night, blink);
    this.planeUpdate(t, dt, inside, night);
    if ((this.voiceClock -= dt) <= 0) {
      this.voiceClock = DRONE.every;
      this.drones(t, inside);
    }
  }

  /** Contrails and far jets take the horizon's colour lifted toward white, warmed by a low sun, dimmed at night. */
  tint(day) {
    const U = this.sky;
    _tint.copy(U ? U.horizon.value : WHITE).lerp(WHITE, 0.55 + 0.3 * day);
    if (U) _tint.lerp(U.sunCol.value, 0.22 * day);
    _tint.multiplyScalar(0.32 + 0.68 * day);
    this.trailMat.color.copy(_tint).multiplyScalar(TRAIL.glow);
    this.skyMat.color.copy(_tint).multiplyScalar(0.92);
  }

  jetsUpdate(t, seen, day, night, blink) {
    const J = JETS, k0 = Math.floor(t / J.slot), R = this.trails, L = this.jetLights;
    const s = J.scale;
    this.high.matrix.makeScale(s, s, s).setPosition(_eye.x * (1 - s), _eye.y * (1 - s), _eye.z * (1 - s));
    this.high.matrixWorldNeedsUpdate = true;
    R.used = 0;
    let n = 0;
    for (let i = 0; i < this.jetRecs.length && seen > 0.01; i++) {
      const rec = this.jetRecs[i], k = k0 - (this.jetRecs.length - 1 - i);
      if (rec.k !== k) {
        rec.none = !jet(k, rec);
        rec.k = k;
      }
      if (rec.none || (this.low && !rec.low) || t < rec.start || t > rec.end || n >= J.pool) continue;
      const tau = t - rec.start;
      jetAt(rec, Math.min(tau, rec.fly), _p);
      const dx = _p.x - _eye.x, dy = _p.y - _eye.y, dz = _p.z - _eye.z, elev = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz));
      const shown = tau <= rec.fly && elev > 2 * DEG;
      const wind = rec.wind / rec.speed, ax = Math.sin(rec.heading) - Math.sin(JETS.windTo * DEG) * wind, az = -Math.cos(rec.heading) + Math.cos(JETS.windTo * DEG) * wind;
      _q.setFromEuler(_e.set(0, Math.atan2(ax, az), 0));
      this.jets.setMatrixAt(n, _m.compose(_v.set(_p.x, _p.y, _p.z), _q, _s.setScalar(shown ? J.size : 0)));
      const sx = Math.cos(rec.heading), sz = Math.sin(rec.heading), fx = Math.sin(rec.heading), fz = -Math.cos(rec.heading), span = 17 * J.size;
      L.set(n * 3, _p.x - sx * span, _p.y, _p.z - sz * span, shown ? 1 : 0);
      L.set(n * 3 + 1, _p.x + sx * span, _p.y, _p.z + sz * span, shown ? 1 : 0);
      L.set(n * 3 + 2, _p.x - fx * 20 * J.size, _p.y, _p.z - fz * 20 * J.size, shown ? blink : 0);
      this.contrail(rec, tau, seen * (0.22 + 0.78 * day));
      n++;
    }
    this.jets.count = n;
    this.jets.visible = n > 0;
    if (n) this.jets.instanceMatrix.needsUpdate = true;
    R.finish();
    L.finish(n * 3, night);
    this.stats.jets = n;
  }

  /** The contrail behind jet rec: each point is where the jet was a s ago, carried by the wind, sinking and spreading. */
  contrail(rec, tau, seen) {
    const R = this.trails, n = R.points, wx = Math.sin(JETS.windTo * DEG) * rec.wind, wz = -Math.cos(JETS.windTo * DEG) * rec.wind;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), a = 0.1 + rec.life * u * u, tt = tau - a;
      jetAt(rec, Math.max(0, tt), _p2);
      const x = _p2.x + wx * a, y = _p2.y - 0.5 * a, z = _p2.z + wz * a;
      R.px[i] = x;
      R.py[i] = y;
      R.pz[i] = z;
      const ex = x - _eye.x, ey = y - _eye.y, ez = z - _eye.z, run = Math.sqrt(ex * ex + ez * ez), elev = Math.atan2(ey, run);
      R.w[i] = Math.max(4 + 0.75 * a, Math.sqrt(run * run + ey * ey) * TRAIL.minWidth);
      const life = Math.pow(Math.max(0, 1 - a / rec.life), 1.5) * smooth(0.1, 0.5, a);
      R.a[i] = tt < 0 || tt > rec.fly ? 0 : 0.82 * life * smooth(1.5 * DEG, 12 * DEG, elev) * seen;
    }
    R.push(_eye);
  }

  heliUpdate(t, dt, inside, night, blink) {
    const k = Math.floor(t / HELI.slot), rec = this.heliRec;
    if (rec.k !== k) {
      rec.none = !heli(k, rec) || weatherAt(rec.start * 1000).kind === 'fog';
      rec.k = k;
    }
    const up = !inside && !rec.none && t >= rec.start && t <= rec.end;
    this.heli.visible = up;
    this.stats.heli = up;
    if (!up) return;
    const tau = t - rec.start;
    heliAt(rec, tau - 1, _p);
    heliAt(rec, tau, _p2);
    heliAt(rec, tau + 1, _p3);
    attitude(_p, _p2, _p3, 1, _att);
    this.heli.position.set(_p2.x, _p2.y, _p2.z);
    this.heli.rotation.set(-_att.pitch + 0.07, _att.yaw, -_att.bank);
    this.rotor.rotation.y += dt * 38;
    this.tailRotor.rotation.x += dt * 70;
    const L = this.heliLights;
    L.set(0, 0, -0.6, 0.4, blink);
    L.set(1, 0, 1.3, -7.6, 1);
    L.set(2, 0, 2.25, -0.4, blink);
    L.finish(3, night);
  }

  planeUpdate(t, dt, inside, night) {
    const k = Math.floor(t / SEAPLANE.slot), rec = this.planeRec;
    if (rec.k !== k) {
      rec.none = !seaplane(k, rec) || weatherAt(rec.start * 1000).kind === 'fog';
      rec.k = k;
    }
    const up = !inside && !rec.none && t >= rec.start && t <= rec.end;
    this.plane.visible = up;
    this.stats.seaplane = up;
    this.wake.used = 0;
    if (up) {
      const tau = t - rec.start;
      seaplaneAt(rec, tau - 0.5, _p);
      seaplaneAt(rec, tau, _p2);
      seaplaneAt(rec, tau + 0.5, _p3);
      attitude(_p, _p2, _p3, 0.5, _att);
      const v = _p2.v, step = _p2.on ? smooth(10, 20, v) * (1 - smooth(26, 32, v)) : 0;
      const bob = _p2.on ? Math.sin(this.time * 1.7) * 0.06 * (1 - step) : 0;
      this.plane.position.set(_p2.x, _p2.y + bob, _p2.z);
      this.plane.rotation.set(_p2.on ? -0.05 * step - 0.02 : _att.pitch * 0.9, _att.yaw, _p2.on ? Math.sin(this.time * 1.1) * 0.02 : -_att.bank);
      this.prop.rotation.z += dt * (_p2.on && v < 12 ? 22 : 60);
      const L = this.planeLights;
      L.set(0, 7.3, 3.1, 0.9);
      L.set(1, -7.3, 3.1, 0.9);
      L.set(2, 0, 2.6, -5.1);
      L.finish(3, night);
      this.wakeOf(rec, tau);
    }
    this.wake.finish();
  }

  /** The floatplane's wake: where its floats were on the water, spreading and fading; brighter the faster it ran. */
  wakeOf(rec, tau) {
    const R = this.wake, n = R.points;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1)) * WAKE.life, tt = tau - a;
      seaplaneAt(rec, Math.max(0, tt), _p);
      R.px[i] = _p.x;
      R.py[i] = WATER + 0.05;
      R.pz[i] = _p.z;
      R.w[i] = WAKE.width + WAKE.spread * a;
      R.a[i] = tt < 0 || !_p.on ? 0 : WAKE.alpha * (0.25 + 0.75 * smooth(6, 28, _p.v)) * Math.pow(1 - a / WAKE.life, 1.5) * smooth(0, 0.6, a);
    }
    R.push(_eye);
  }

  /** Turns the drones toward the nearest aircraft of each kind; a jet is heard where it was when its sound left. */
  drones(t, inside) {
    const V = this.voices, s = this.sound;
    if (!V || !s.live()) return;
    const at = s.ctx.currentTime;
    let jg = 0, jx = 0, jz = 0;
    for (const rec of this.jetRecs) {
      if (inside || rec.none || (this.low && !rec.low) || t < rec.start || t > rec.start + rec.fly + 40) continue;
      jetAt(rec, t - rec.start, _p);
      const d = _eye.distanceTo(_p), back = t - rec.start - d / DRONE.sound;
      if (back < 0 || back > rec.fly) continue;
      jetAt(rec, back, _p);
      const d2 = _eye.distanceTo(_p), g = DRONE.jet * Math.min(1, (rec.alt / d2) ** 2);
      if (g > jg) (jg = g), (jx = _p.x), (jz = _p.z);
    }
    const near = (obj, cap, half) => {
      if (inside || !obj.visible) return 0;
      const d = obj.position.distanceTo(_eye);
      return cap / (1 + (d / half) ** 2);
    };
    const set = (v, g, x, z) => {
      v.gain.gain.setTargetAtTime(g, at, 0.6);
      if (g > 1e-4) v.pan.pan.setTargetAtTime(s.panTo(x, z) * 0.7, at, 0.4);
    };
    set(V.jet, jg, jx, jz);
    set(V.rotor, near(this.heli, DRONE.rotor, DRONE.rotorNear), this.heli.position.x, this.heli.position.z);
    const taxi = this.plane.visible && this.plane.position.y < WATER + 1 ? 0.55 : 1;
    set(V.prop, near(this.plane, DRONE.prop, DRONE.propNear) * taxi, this.plane.position.x, this.plane.position.z);
    V.prop.osc.frequency.setTargetAtTime(taxi < 1 ? 62 : 88, at, 1.2);
  }
}
