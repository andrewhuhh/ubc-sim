import * as THREE from 'three';
import { WATER_LEVEL } from '../../world/terrain.js';
import { DEEP_FRENZY, deepFrenzies } from './deepfrenzy.js';

const SEE = 650, NEAR = 260, LOOM = 150, PILES = 2, BIRDS = 40, RINGS = 28, BAIT = 20, BALL = 14;
const TAU = Math.PI * 2;
const GULL = ['#f2f1ec', '#d9dde0', '#eceae3'], SHEAR = ['#4a4038', '#3a342f'], SILVER = '#c9d3d8';

function birdBody() {
  const g = new THREE.OctahedronGeometry(0.5, 0);
  g.scale(0.16, 0.14, 0.9);
  return g;
}

/** Flat triangles drawn from both sides, every normal up: a wing seen from below is lit like its top, as the sky lights a real one. */
function sheet(tris, flip = 1) {
  const pos = [];
  for (let i = 0; i < tris.length; i += 9) pos.push(...tris.slice(i, i + 9), ...tris.slice(i + 6, i + 9), ...tris.slice(i + 3, i + 6), ...tris.slice(i, i + 3));
  for (let i = 0; i < pos.length; i += 3) pos[i] *= flip;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
const WING = [0.04, 0, 0.16, 0.72, 0, 0.02, 0.04, 0, -0.14, 0.72, 0, 0.02, 0.62, 0, -0.08, 0.04, 0, -0.14];
const BAIT_FISH = [0, 0.035, 0.11, 0, -0.035, 0.11, 0, 0, -0.11, -0.03, 0, 0.11, 0.03, 0, 0.11, 0, 0, -0.11];

const pool = (geo, mat, cap, name) => {
  const m = new THREE.InstancedMesh(geo, mat, cap);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.count = 0;
  m.frustumCulled = false;
  m.castShadow = m.receiveShadow = false;
  m.name = name;
  return m;
};

const M = new THREE.Matrix4(), W = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();

/**
 * Draws the live deep-sea frenzies (deepfrenzy.js) as bird piles: a wheeling flock of gulls and shearwaters over a
 * patch of dark water boiling with splash rings and leaping baitfish. Everything is pooled at construction: three
 * instanced meshes for the birds, one each for the rings and the baitfish, and a plain disc per pile. Past LOOM m
 * the birds grow with distance, so the flock still reads as a cloud of specks from SEE m.
 */
export class BirdPiles {
  constructor({ scene, player, now, live = deepFrenzies }) {
    this.player = player;
    this.now = now;
    this.schedule = live;
    this.live = [];
    this.poll = 0;
    this.t = 0;
    const lit = new THREE.MeshLambertMaterial();
    const foam = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const dark = new THREE.MeshBasicMaterial({ color: '#0a1c26', transparent: true, opacity: 0.38, depthWrite: false });
    this.materials = [lit, foam, dark];
    this.body = pool(birdBody(), lit, PILES * BIRDS, 'birdpile-bodies');
    this.wingL = pool(sheet(WING), lit, PILES * BIRDS, 'birdpile-wings-l');
    this.wingR = pool(sheet(WING, -1), lit, PILES * BIRDS, 'birdpile-wings-r');
    this.rings = pool(new THREE.RingGeometry(0.7, 1, 20).rotateX(-Math.PI / 2), foam, PILES * RINGS, 'birdpile-rings');
    this.bait = pool(sheet(BAIT_FISH), lit, PILES * BAIT, 'birdpile-bait');
    this.rings.renderOrder = 1;
    scene.add(this.body, this.wingL, this.wingR, this.rings, this.bait);
    const rand = Math.random;
    this.piles = Array.from({ length: PILES }, () => {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(DEEP_FRENZY.r * 0.6, 28).rotateX(-Math.PI / 2), dark);
      disc.visible = false;
      disc.renderOrder = 1;
      scene.add(disc);
      const birds = Array.from({ length: BIRDS }, (_, i) => {
        const gull = i % 5 !== 0;
        return {
          gull, col: new THREE.Color(gull ? GULL[i % 3] : SHEAR[i % 2]), size: gull ? 1.45 + rand() * 0.2 : 1.0 + rand() * 0.15,
          r: gull ? 5 + rand() * 30 : 4 + rand() * 18, h: gull ? 5 + rand() * 22 : 1.2 + rand() * 4, w: (gull ? 0.28 + rand() * 0.25 : 0.6 + rand() * 0.3) * (rand() < 0.85 ? 1 : -1),
          a: rand() * TAU, ph: rand() * TAU, hz: gull ? 2.4 + rand() * 0.6 : 5 + rand(), bob: rand() * TAU, dive: 2 + rand() * 12, d: 0,
        };
      });
      return { f: null, disc, birds, rings: Array.from({ length: RINGS }, () => ({ life: 0, x: 0, z: 0, size: 1 })), bait: Array.from({ length: BAIT }, () => ({ t: 1, dur: 1, x: 0, z: 0, yaw: 0, h: 0 })), spawn: 0, leap: 0 };
    });
  }

  /** Map and minimap markers for the live deep-sea frenzies. */
  markers() {
    return this.live.map(({ x, z }) => ({ x, z }));
  }

  /** The live deep-sea frenzy within `range` m of (x, z), or null. */
  near(x, z, range) {
    return this.live.find((f) => Math.hypot(f.x - x, f.z - z) <= range) || null;
  }

  update(dt) {
    const P = this.player.pos;
    this.t += dt;
    if ((this.poll -= dt) <= 0) {
      this.poll = 1;
      this.live = this.schedule(this.now());
      for (const p of this.piles) if (p.f && !this.live.some((f) => f.id === p.f.id)) p.f = null;
      for (const f of this.live) if (!this.piles.some((p) => p.f?.id === f.id)) { const p = this.piles.find((q) => !q.f); if (p) p.f = f; }
    }
    let nb = 0, nr = 0, nf = 0;
    for (const p of this.piles) {
      const f = p.f, dist = f ? Math.hypot(f.x - P.x, f.z - P.z) : Infinity;
      p.disc.visible = dist < SEE;
      if (dist >= SEE) continue;
      p.disc.position.set(f.x, WATER_LEVEL + 0.04, f.z);
      nb = this.flock(p, dt, nb, Math.max(1, dist / LOOM));
      if (dist < NEAR) {
        nr = this.boil(p, dt, nr);
        nf = this.leaps(p, dt, nf);
      }
    }
    this.body.count = this.wingL.count = this.wingR.count = nb;
    this.rings.count = nr;
    this.bait.count = nf;
    for (const m of [this.body, this.wingL, this.wingR, this.rings, this.bait]) {
      m.visible = m.count > 0;
      if (m.visible) {
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor.needsUpdate = true;
      }
    }
  }

  /** Wheels the pile's birds, `k` times their size: gulls high and slow on wide circles, shearwaters low and fast, each now and then plunging to the water. */
  flock(p, dt, n, k) {
    const { f } = p, t = this.t;
    for (const b of p.birds) {
      b.a += (b.w * dt * 12) / Math.max(4, b.r);
      let y = b.h + Math.sin(t * 0.7 + b.bob) * 1.2, pitch = 0;
      if (b.d > 0) {
        b.d -= dt;
        const u = 1 - b.d / 1.6, k = Math.sin(Math.min(1, u) * Math.PI);
        y = b.h + (0.3 - b.h) * k;
        pitch = u < 0.5 ? 0.9 : -0.6;
        if (b.d <= 0) { b.dive = 3 + Math.random() * 12; this.ring(p, f.x + Math.cos(b.a) * b.r, f.z + Math.sin(b.a) * b.r, 0.9); }
      } else if ((b.dive -= dt) <= 0) b.d = 1.6;
      const x = f.x + Math.cos(b.a) * b.r, z = f.z + Math.sin(b.a) * b.r, dir = Math.sign(b.w);
      E.set(pitch, -b.a - (dir > 0 ? 0 : Math.PI), -0.35 * dir);
      Q.setFromEuler(E);
      S.setScalar(b.size * k);
      M.compose(V.set(x, WATER_LEVEL + y, z), Q, S);
      this.body.setMatrixAt(n, M);
      this.body.setColorAt(n, b.col);
      const flap = b.d > 0 && pitch > 0 ? -0.9 : b.gull && Math.sin(t * 0.4 + b.ph) > 0.2 ? 0.12 : Math.sin(t * b.hz * TAU * 0.25 + b.ph) * (b.gull ? 0.55 : 0.35);
      W.makeRotationZ(flap);
      this.wingL.setMatrixAt(n, W.premultiply(M));
      this.wingL.setColorAt(n, b.col);
      W.makeRotationZ(-flap);
      this.wingR.setMatrixAt(n, W.premultiply(M));
      this.wingR.setColorAt(n, b.col);
      n++;
    }
    return n;
  }

  ring(p, x, z, size) {
    const r = p.rings.find((q) => q.life <= 0);
    if (r) Object.assign(r, { life: 1, x, z, size });
  }

  /** The bait ball's churn: splash rings popping across a BALL m patch, faded out by their colour (the foam is additive). */
  boil(p, dt, n) {
    const { f } = p;
    for (p.spawn -= dt; p.spawn <= 0; p.spawn += 0.06 + Math.random() * 0.08) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * BALL;
      this.ring(p, f.x + Math.cos(a) * d, f.z + Math.sin(a) * d, 0.4 + Math.random() * 0.8);
    }
    for (const r of p.rings) {
      if (r.life <= 0) continue;
      r.life -= dt * 1.4;
      if (r.life <= 0) continue;
      M.makeScale(0.2 + (1 - r.life) * r.size * 1.6, 1, 0.2 + (1 - r.life) * r.size * 1.6).setPosition(r.x, WATER_LEVEL + 0.06, r.z);
      this.rings.setMatrixAt(n, M);
      this.rings.setColorAt(n, C.setScalar(r.life * 0.75));
      n++;
    }
    return n;
  }

  /** Baitfish flicking out of the ball in short silver arcs. */
  leaps(p, dt, n) {
    const { f } = p;
    if ((p.leap -= dt) <= 0) {
      p.leap = 0.05 + Math.random() * 0.1;
      const L = p.bait.find((q) => q.t >= q.dur);
      if (L) {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * BALL;
        Object.assign(L, { t: 0, dur: 0.35 + Math.random() * 0.3, x: f.x + Math.cos(a) * d, z: f.z + Math.sin(a) * d, yaw: Math.random() * TAU, h: 0.3 + Math.random() * 0.5 });
      }
    }
    for (const L of p.bait) {
      if (L.t >= L.dur) continue;
      L.t += dt;
      const u = Math.min(1, L.t / L.dur), s = (u - 0.5) * 1.2;
      E.set(-(1 - 2 * u) * 1.1, L.yaw, 0);
      Q.setFromEuler(E);
      M.compose(V.set(L.x + Math.sin(L.yaw) * s, WATER_LEVEL - 0.05 + L.h * 4 * u * (1 - u), L.z + Math.cos(L.yaw) * s), Q, S.setScalar(1.4));
      this.bait.setMatrixAt(n, M);
      this.bait.setColorAt(n, C.set(SILVER));
      if (u >= 1) this.ring(p, L.x + Math.sin(L.yaw) * 0.6, L.z + Math.cos(L.yaw) * 0.6, 0.35);
      n++;
    }
    return n;
  }
}
