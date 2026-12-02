// Reveal effects and sounds for the sewing kit, scaled by rarity band: sparks (one pooled Points buffer per
// reveal), a thread spiral from Rare, god-rays and a glow from Epic, a ground ring from Exotic, and a 60 m beam
// for Legendaries; chromatic pieces cycle hue. The glow stands in for a point light (adding a light to the scene
// would recompile every shader). Sounds are synthesised and placed with a PannerNode, so players nearby hear them
// fall off with distance; Legendaries carry further.
import * as THREE from 'three';
import { BANDS } from '../../player/cosmeticdata.js';

export const SPARKS = [14, 26, 50, 90, 140, 260];
export const LIFE = [1.5, 2, 2.5, 3.5, 4.5, 6];
const MAX = SPARKS[5], RAYS = 8, POOL = 4, BEAM = 60;

function gradient(w, h, draw) {
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = cv.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const radial = (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, w, h);
};
const add = (o = {}) => ({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });

export class SewFx {
  constructor(scene, sound) {
    this.scene = scene;
    this.sound = sound;
    this.dot = gradient(64, 64, radial);
    this.ray = gradient(16, 128, (g, w, h) => {
      const l = g.createLinearGradient(0, h, 0, 0);
      l.addColorStop(0, 'rgba(255,255,255,0.9)');
      l.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
    });
    this.beamTex = gradient(4, 128, (g, w, h) => {
      const l = g.createLinearGradient(0, h, 0, 0);
      l.addColorStop(0, 'rgba(255,255,255,1)');
      l.addColorStop(0.2, 'rgba(255,255,255,0.7)');
      l.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
    });
    this.rainbow = gradient(4, 64, (g, w, h) => {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = 'hsl(' + i * 45 + ',95%,42%)';
        g.fillRect(0, (i * h) / 8, w, h / 8);
      }
    });
    this.rainbow.wrapT = THREE.RepeatWrapping;
    this.rainbow.repeat.set(1, 8);
    this.geo = {
      ray: new THREE.PlaneGeometry(0.16, 1.8).translate(0, 0.9, 0),
      ring: new THREE.RingGeometry(0.55, 0.7, 48).rotateX(-Math.PI / 2),
      disc: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      beam: new THREE.CylinderGeometry(0.2, 0.32, BEAM, 16, 1, true).translate(0, BEAM / 2, 0),
    };
    this.pool = Array.from({ length: POOL }, () => this.make());
    this.flashEl = Object.assign(document.createElement('div'), { id: 'sew-flash' });
    document.body.append(this.flashEl);
    this.shake = 0;
  }

  get materials() {
    const e = this.pool[0];
    return [e.sparks.material, e.rays.children[0].material, e.ring.material, e.glow.material, e.halo.material, e.beam.material, e.spiral.material];
  }

  make() {
    const root = new THREE.Group(), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    const sparks = new THREE.Points(geo, new THREE.PointsMaterial(add({ size: 0.09, map: this.dot, vertexColors: true })));
    sparks.frustumCulled = false;
    const rays = new THREE.Group();
    const rayMat = new THREE.MeshBasicMaterial(add({ map: this.ray, side: THREE.DoubleSide }));
    for (let i = 0; i < RAYS; i++) {
      const m = new THREE.Mesh(this.geo.ray, rayMat);
      m.rotation.z = (i / RAYS) * Math.PI * 2;
      rays.add(m);
    }
    const ring = new THREE.Mesh(this.geo.ring, new THREE.MeshBasicMaterial(add({ side: THREE.DoubleSide })));
    const glow = new THREE.Mesh(this.geo.disc, new THREE.MeshBasicMaterial(add({ map: this.dot })));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial(add({ map: this.dot })));
    const beam = new THREE.Mesh(this.geo.beam, new THREE.MeshBasicMaterial(add({ alphaMap: this.beamTex, side: THREE.DoubleSide })));
    const spiralGeo = new THREE.BufferGeometry(), pts = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 6;
      pts.push(Math.cos(a) * 0.38, -0.7 + (i / 96) * 1.2, Math.sin(a) * 0.38);
    }
    spiralGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const spiral = new THREE.Line(spiralGeo, new THREE.LineBasicMaterial(add()));
    for (const o of [ring, glow, beam, spiral, rays]) o.frustumCulled = false;
    root.add(sparks, rays, ring, glow, halo, beam, spiral);
    root.visible = false;
    this.scene.add(root);
    return { root, sparks, rays, ring, glow, halo, beam, spiral, vel: new Float32Array(MAX * 3), t: 0, on: false };
  }

  /**
   * Starts a reveal at a piece's position (at) over ground height gy. band 0 to 5, chroma for the hue-cycling
   * variant, local for the opener's own flash and shake.
   */
  burst(at, gy, band, { chroma = false, local = false } = {}) {
    const e = this.pool.find((x) => !x.on) || this.pool.reduce((a, b) => (a.t > b.t ? a : b));
    Object.assign(e, { on: true, t: 0, band, chroma, life: LIFE[band], n: SPARKS[band], gy });
    e.root.position.copy(at);
    e.root.visible = true;
    const pos = e.sparks.geometry.attributes.position.array, col = e.sparks.geometry.attributes.color.array, c = new THREE.Color(BANDS[band].color);
    const up = band === 1 ? 2.2 : 1.2;
    for (let i = 0; i < e.n; i++) {
      const a = Math.random() * Math.PI * 2, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), sp = 0.8 + Math.random() * (1.2 + band * 0.35);
      pos.set([0, 0, 0], i * 3);
      e.vel.set([Math.cos(a) * r * sp, Math.abs(z) * sp * up + 0.4, Math.sin(a) * r * sp], i * 3);
      if (chroma) c.setHSL(i / e.n, 0.9, 0.62);
      col.set([c.r, c.g, c.b], i * 3);
    }
    e.sparks.geometry.setDrawRange(0, e.n);
    e.sparks.geometry.attributes.position.needsUpdate = e.sparks.geometry.attributes.color.needsUpdate = true;
    for (const o of [e.rays.children[0], e.ring, e.glow, e.halo, e.beam, e.spiral]) o.material.color.set(BANDS[band].color);
    e.beam.material.map = chroma ? this.rainbow : null;
    e.beam.material.color.set(chroma ? '#ffffff' : BANDS[band].color);
    e.beam.material.needsUpdate = true;
    e.rays.visible = e.glow.visible = e.halo.visible = band >= 3;
    e.ring.visible = band >= 4;
    e.beam.visible = band >= 5;
    e.spiral.visible = band >= 2;
    if (local && band >= 4) this.flash(band >= 5 ? 0.85 : 0.5);
    if (local && band >= 5) this.shake = 0.6;
    return e;
  }

  flash(k) {
    const el = this.flashEl;
    el.style.transition = 'none';
    el.style.opacity = String(k);
    void el.offsetWidth;
    el.style.transition = 'opacity 0.7s ease-out';
    el.style.opacity = '0';
  }

  /** Moves a running reveal with its piece (remote players walk). */
  follow(e, at, gy) {
    if (!e?.on) return;
    e.root.position.copy(at);
    e.gy = gy;
  }

  update(dt, camera, time) {
    for (const e of this.pool) {
      if (!e.on) continue;
      e.t += dt;
      const k = e.t / e.life, fade = 1 - THREE.MathUtils.smoothstep(k, 0.6, 1);
      if (k >= 1) {
        e.on = false;
        e.root.visible = false;
        continue;
      }
      const pos = e.sparks.geometry.attributes.position.array, drag = Math.exp(-1.6 * dt);
      for (let i = 0; i < e.n * 3; i += 3) {
        e.vel[i] *= drag;
        e.vel[i + 2] *= drag;
        e.vel[i + 1] = e.vel[i + 1] * drag - 1.1 * dt;
        pos[i] += e.vel[i] * dt;
        pos[i + 1] += e.vel[i + 1] * dt;
        pos[i + 2] += e.vel[i + 2] * dt;
      }
      e.sparks.geometry.attributes.position.needsUpdate = true;
      e.sparks.material.opacity = fade;
      const hue = (time * 0.35) % 1;
      if (e.chroma) {
        const col = e.sparks.geometry.attributes.color.array, c = new THREE.Color();
        for (let i = 0; i < e.n; i++) {
          c.setHSL((hue + i / e.n) % 1, 0.9, 0.62);
          col.set([c.r, c.g, c.b], i * 3);
        }
        e.sparks.geometry.attributes.color.needsUpdate = true;
        for (const o of [e.rays.children[0], e.ring, e.glow, e.halo, e.spiral]) o.material.color.setHSL(hue, 0.85, 0.6);
      }
      if (e.spiral.visible) {
        e.spiral.geometry.setDrawRange(0, Math.floor(97 * Math.min(1, e.t / 1.2)));
        e.spiral.rotation.y = e.t * 2.5;
        e.spiral.material.opacity = fade;
      }
      if (e.rays.visible) {
        e.rays.quaternion.copy(camera.quaternion);
        e.rays.rotateZ(e.t * 0.4);
        const s = THREE.MathUtils.smoothstep(e.t, 0, 0.5) * (0.5 + e.band * 0.1);
        e.rays.scale.setScalar(s);
        e.rays.children[0].material.opacity = 0.35 * fade;
        const g = (e.band >= 5 ? 5 : e.band >= 4 ? 3.6 : 2.4) * (0.85 + 0.15 * Math.sin(e.t * 9));
        e.glow.position.y = e.gy - e.root.position.y + 0.03;
        e.glow.scale.setScalar(g);
        e.glow.material.opacity = 0.7 * fade;
        e.halo.scale.setScalar(0.6 + e.band * 0.12);
        e.halo.material.opacity = 0.5 * fade;
      }
      if (e.ring.visible) {
        const r = (e.t * 0.9) % 1;
        e.ring.position.y = e.gy - e.root.position.y + 0.04;
        e.ring.scale.setScalar(1 + r * 4.5);
        e.ring.material.opacity = (1 - r) * fade;
      }
      if (e.beam.visible) {
        e.beam.position.y = 0.3;
        e.beam.scale.set(1, THREE.MathUtils.smoothstep(e.t, 0, 0.6), 1);
        e.beam.material.opacity = (0.4 + 0.12 * Math.sin(e.t * 6)) * fade;
        if (e.chroma) e.beam.material.map.offset.y = -e.t * 0.6;
      }
    }
    this.shake = Math.max(0, this.shake - dt);
  }

  /** The camera nudge for the opener's Legendary reveal; add it to the camera after the rig places it. */
  applyShake(camera) {
    if (this.shake <= 0) return;
    const a = 0.06 * this.shake;
    camera.position.x += (Math.random() - 0.5) * a;
    camera.position.y += (Math.random() - 0.5) * a;
  }

  // Sound. Every voice goes through a PannerNode at the event's position.

  out(at, far = 60) {
    const s = this.sound, ctx = s?.live?.() && s.sfx ? s.ctx : null;
    if (!ctx) return null;
    const p = ctx.createPanner();
    Object.assign(p, { panningModel: 'equalpower', distanceModel: 'linear', refDistance: 3, maxDistance: far, rolloffFactor: 1 });
    if (p.positionX) {
      p.positionX.value = at.x;
      p.positionY.value = at.y;
      p.positionZ.value = at.z;
    } else p.setPosition(at.x, at.y, at.z);
    p.connect(s.sfx);
    return { ctx, node: p };
  }

  listen(camera) {
    const ctx = this.sound?.ctx;
    if (!ctx) return;
    const L = ctx.listener, p = camera.position, e = camera.matrixWorld.elements;
    if (L.positionX) {
      L.positionX.value = p.x;
      L.positionY.value = p.y;
      L.positionZ.value = p.z;
      L.forwardX.value = -e[8];
      L.forwardY.value = -e[9];
      L.forwardZ.value = -e[10];
      L.upX.value = e[4];
      L.upY.value = e[5];
      L.upZ.value = e[6];
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]);
    }
  }

  tone(o, type, f0, f1, dur, vol, delay = 0) {
    if (!o) return;
    const { ctx, node } = o, t = ctx.currentTime + delay, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(node);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(o, dur, type, f0, f1, vol, q = 0.8, delay = 0) {
    const buf = this.sound?.white;
    if (!o || !buf) return;
    const { ctx, node } = o, t = ctx.currentTime + delay, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(node);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  /** The string snapping and the paper unfolding: the same for every box. */
  unwrap(at) {
    const o = this.out(at, 30);
    this.noise(o, 0.07, 'highpass', 2500, 4000, 0.12, 0.7);
    this.tone(o, 'triangle', 900, 300, 0.09, 0.06);
    this.noise(o, 0.9, 'bandpass', 1800, 3800, 0.06, 0.6, 0.12);
  }

  tick(at, k) {
    const o = this.out(at, 25);
    this.tone(o, 'square', 2200 - k * 600, 1700 - k * 500, 0.03, 0.025);
  }

  stitch(at) {
    const o = this.out(at, 25);
    this.noise(o, 0.06, 'bandpass', 3200, 2400, 0.05, 2);
  }

  reveal(at, band, chroma) {
    const o = this.out(at, band >= 5 ? 240 : band >= 3 ? 90 : 45);
    if (!o) return;
    const chord = (fs, vol, delay, dur = 0.9, type = 'sine') => fs.forEach((f) => this.tone(o, type, f, f * 1.002, dur, vol, delay));
    if (band <= 1) this.noise(o, 0.35, 'bandpass', 2400, 1400, 0.05, 0.6);
    if (band === 0) this.tone(o, 'triangle', 660, 660, 0.35, 0.07, 0.05);
    if (band === 1) [523, 784].forEach((f, i) => this.tone(o, 'triangle', f, f, 0.4, 0.07, 0.05 + i * 0.12));
    if (band === 2) {
      [659, 784, 988].forEach((f, i) => this.tone(o, 'triangle', f, f, 0.45, 0.07, i * 0.1));
      this.noise(o, 1.2, 'highpass', 6000, 9000, 0.04, 0.5, 0.2);
    }
    if (band === 3) {
      this.noise(o, 0.7, 'bandpass', 300, 3000, 0.08, 1.2);
      chord([523, 659, 784, 1046], 0.04, 0.5, 1.6);
    }
    if (band === 4) {
      chord([220, 221.6, 277, 278.8, 330, 331.5], 0.018, 0, 2.6, 'sawtooth');
      this.tone(o, 'sine', 110, 48, 0.9, 0.2, 0.15);
      this.noise(o, 0.5, 'lowpass', 900, 200, 0.12, 0.7, 0.15);
    }
    if (band === 5) {
      for (let i = 0; i < 18; i++) this.noise(o, 0.06, 'bandpass', 220, 180, 0.04 + i * 0.006, 1.5, 1.2 * (1 - (1 - i / 18) ** 1.6));
      this.tone(o, 'sine', 98, 92, 2.8, 0.22, 1.25);
      this.tone(o, 'sine', 147, 140, 2.2, 0.08, 1.25);
      this.noise(o, 1.6, 'lowpass', 600, 120, 0.1, 0.7, 1.25);
      [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(o, 'triangle', f, f, 0.5, 0.07, 1.6 + i * 0.11));
      if (chroma) this.tone(o, 'sine', 400, 2400, 1.3, 0.05, 1.7);
    }
  }

  fail(at) {
    const o = this.out(at, 45);
    this.noise(o, 0.5, 'bandpass', 1400, 260, 0.12, 0.9);
    this.tone(o, 'triangle', 440, 440, 0.3, 0.07, 0.25);
    this.tone(o, 'triangle', 349, 330, 0.45, 0.07, 0.42);
  }
}
