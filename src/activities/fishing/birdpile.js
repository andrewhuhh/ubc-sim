import * as THREE from 'three';
import { WATER_LEVEL } from '../../world/terrain.js';
import { DEEP_FRENZY, FADE, deepFrenzies, envelope } from './deepfrenzy.js';

const SEE = 650, NEAR = 260, LOOM = 150, PILES = 2, RINGS = 28, BAIT = 20, BALL = 14;
const TAU = Math.PI * 2;
const SILVER = '#c9d3d8';

/**
 * The flock: `gulls` gulls and `shear` shearwaters a pile. Gulls wheel 8–28 m out and 6–18 m up at 6–8 m/s and glide
 * 3–8 s between flap bursts; shearwaters skim 1.5–4 m up at 9–11 m/s. One bird a pile dives every `dive` s.
 */
const FLOCK = { gulls: 9, shear: 3, dive: [1.8, 5.3] };
const GULL = { body: ['#f4f3ee', '#ecebe5'], wing: ['#c4cacf', '#b8bfc5'], tip: '#3b3e41' };
const SHEAR = { body: ['#6d6052', '#64584b'], wing: ['#5a4f45', '#53493f'] };

/**
 * The dark water over the bait ball: `layers` sheer discs out to `r` of the frenzy's radius, stacked to `a` at the middle
 * from `core` of the way out, so it shades off to nothing at its edge.
 */
const SEA = { r: 0.8, a: 0.4, core: 0.2, layers: 16 };

const sm = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};

/** Flat triangles drawn from both sides, every normal up: a wing seen from below is lit like its top, as the sky lights a real one. */
function sheet(tris) {
  const pos = [];
  for (let i = 0; i < tris.length; i += 9) pos.push(...tris.slice(i, i + 9), ...tris.slice(i + 6, i + 9), ...tris.slice(i + 3, i + 6), ...tris.slice(i, i + 3));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
const INNER = [0, 0, 0.12, 0.36, 0, 0.1, 0, 0, -0.13, 0.36, 0, 0.1, 0.36, 0, -0.1, 0, 0, -0.13];
const OUTER = [0, 0, 0.1, 0.2, 0, 0.06, 0.18, 0, -0.12, 0, 0, 0.1, 0.18, 0, -0.12, 0, 0, -0.1, 0.2, 0, 0.06, 0.42, 0, -0.1, 0.18, 0, -0.12];
const BAIT_FISH = [0, 0.035, 0.11, 0, -0.035, 0.11, 0, 0, -0.11, -0.03, 0, 0.11, 0.03, 0, 0.11, 0, 0, -0.11];

/** A bird's body, +z forward: beak, head, chest and tail in diamond sections and a two-sided tail fan, normals tipped up so its belly isn't black against the sky. */
function birdBody() {
  const ring = (z, w, up, dn, yc) => [[0, yc + up, z], [w, yc, z], [0, yc - dn, z], [-w, yc, z]];
  const beak = [0, 0.015, 0.5], tail = [0, 0.01, -0.34];
  const R = [ring(0.4, 0.045, 0.05, 0.04, 0.02), ring(0.15, 0.085, 0.07, 0.085, 0), ring(-0.12, 0.07, 0.06, 0.06, 0)];
  const tris = [];
  for (let i = 0; i < 4; i++) tris.push([beak, R[0][i], R[0][(i + 1) % 4]]);
  for (let s = 0; s < 2; s++) for (let i = 0; i < 4; i++) {
    const a = R[s][i], b = R[s][(i + 1) % 4], c = R[s + 1][(i + 1) % 4], d = R[s + 1][i];
    tris.push([a, b, c], [a, c, d]);
  }
  for (let i = 0; i < 4; i++) tris.push([tail, R[2][i], R[2][(i + 1) % 4]]);
  const pos = [], nor = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C3 = new THREE.Vector3(), N = new THREE.Vector3(), O = new THREE.Vector3();
  for (let [a, b, c] of tris) {
    A.set(...a);
    B.set(...b);
    C3.set(...c);
    N.subVectors(B, A).cross(O.subVectors(C3, A)).normalize();
    O.copy(A).add(B).add(C3).divideScalar(3);
    if (N.dot(O.set(O.x, O.y - 0.005, 0)) < 0) {
      [b, c] = [c, b];
      N.negate();
    }
    pos.push(...a, ...b, ...c);
    N.y += 0.9;
    N.normalize();
    for (let k = 0; k < 3; k++) nor.push(N.x, N.y, N.z);
  }
  const fan = sheet([-0.03, 0.012, -0.26, 0.03, 0.012, -0.26, 0.085, 0.012, -0.46, -0.03, 0.012, -0.26, 0.085, 0.012, -0.46, -0.085, 0.012, -0.46]);
  pos.push(...fan.attributes.position.array);
  nor.push(...fan.attributes.normal.array);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

const pool = (geo, mat, cap, name) => {
  const m = new THREE.InstancedMesh(geo, mat, cap);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.count = 0;
  m.frustumCulled = false;
  m.castShadow = m.receiveShadow = false;
  m.name = name;
  return m;
};

const M = new THREE.Matrix4(), W = new THREE.Matrix4(), W2 = new THREE.Matrix4(), T = new THREE.Matrix4(), MIR = new THREE.Matrix4().makeScale(-1, 1, 1);
const Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
const DARK = new THREE.Color('#0a1c26'), BIRDS = FLOCK.gulls + FLOCK.shear;

/**
 * Draws the live deep-sea frenzies (deepfrenzy.js) as bird piles: gulls and shearwaters wheeling over a patch of dark
 * water that boils with splash rings and leaping baitfish, built up as a frenzy starts and wound down before it ends
 * (FADE). Everything is pooled at construction in six instanced meshes: bird bodies, inner and outer wing panels (each
 * wing bends at the elbow), rings, baitfish and the dark water's sheer discs, which share the foam's program. Past
 * LOOM m the birds grow with distance, so the flock still reads as a cloud of specks from SEE m.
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
    const sheer = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 1 - Math.pow(1 - SEA.a, 1 / SEA.layers), depthWrite: false });
    this.materials = [lit, foam, sheer];
    for (const m of this.materials) m.userData.instanced = true;
    this.body = pool(birdBody(), lit, PILES * BIRDS, 'birdpile-bodies');
    this.inner = pool(sheet(INNER), lit, PILES * BIRDS * 2, 'birdpile-wings-inner');
    this.outer = pool(sheet(OUTER), lit, PILES * BIRDS * 2, 'birdpile-wings-outer');
    this.rings = pool(new THREE.RingGeometry(0.7, 1, 20).rotateX(-Math.PI / 2), foam, PILES * RINGS, 'birdpile-rings');
    this.bait = pool(sheet(BAIT_FISH), lit, PILES * BAIT, 'birdpile-bait');
    this.sea = pool(new THREE.CircleGeometry(DEEP_FRENZY.r * SEA.r, 32).rotateX(-Math.PI / 2), sheer, PILES * SEA.layers, 'birdpile-dark');
    this.rings.renderOrder = this.sea.renderOrder = 1;
    this.meshes = [this.body, this.inner, this.outer, this.rings, this.bait, this.sea];
    scene.add(...this.meshes);
    const rand = Math.random;
    this.piles = Array.from({ length: PILES }, () => {
      const order = Array.from({ length: BIRDS }, (_, i) => i).sort(() => rand() - 0.5);
      const birds = Array.from({ length: BIRDS }, (_, i) => {
        const gull = i < FLOCK.gulls, rank = order[i] / (BIRDS - 1), P = gull ? GULL : SHEAR;
        return {
          gull,
          arrive: FADE.arrive[0] + rank * (FADE.arrive[1] - FADE.arrive[0]) + rand() * 2,
          leave: FADE.leave[0] - rank * (FADE.leave[0] - FADE.leave[1]) - rand() * 2,
          from: rand() * TAU, to: rand() * TAU, px: 0, py: 0, pz: 0, moved: false,
          cb: new THREE.Color(P.body[i % 2]), cw: new THREE.Color(P.wing[i % 2]), ct: new THREE.Color(gull ? GULL.tip : SHEAR.wing[i % 2]),
          size: gull ? 1.25 + rand() * 0.12 : 0.95 + rand() * 0.08, r: gull ? 8 + rand() * 20 : 6 + rand() * 12, h: gull ? 6 + rand() * 12 : 1.5 + rand() * 2.5,
          v: gull ? 6 + rand() * 2 : 9 + rand() * 2, dir: rand() < 0.8 ? 1 : -1, a: rand() * TAU, ph: rand() * TAU, ph2: rand() * TAU, bob: rand() * TAU,
          hz: gull ? 2.4 + rand() * 0.5 : 4.4 + rand() * 0.6, phase: rand() * TAU, flap: 0, glide: rand() * 4, env: 0,
          state: 'orbit', st: 0, y0: 0, yaw: 0, roll: 0, pitch: 0, pose: [0.1, -0.15, 0, 0],
        };
      });
      return { f: null, birds, rings: Array.from({ length: RINGS }, () => ({ life: 0, x: 0, z: 0, size: 1 })), bait: Array.from({ length: BAIT }, () => ({ t: 1, dur: 1, x: 0, z: 0, yaw: 0, h: 0 })), spawn: 0, leap: 0, nextDive: 2, fx: null };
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
      for (const f of this.live) {
        if (this.piles.some((p) => p.f?.id === f.id)) continue;
        const p = this.piles.find((q) => !q.f);
        if (!p) continue;
        p.f = f;
        for (const b of p.birds) Object.assign(b, { moved: false, state: 'orbit' });
      }
    }
    let nb = 0, nr = 0, nf = 0, nd = 0;
    const now = this.now();
    for (const p of this.piles) {
      const f = p.f, dist = f ? Math.hypot(f.x - P.x, f.z - P.z) : Infinity;
      if (dist >= SEE) continue;
      p.fx = envelope(f, now);
      nd = this.water(p, nd);
      nb = this.flock(p, dt, nb, Math.max(1, dist / LOOM));
      if (dist < NEAR) {
        nr = this.boil(p, dt, nr);
        nf = this.leaps(p, dt, nf);
      }
    }
    this.body.count = nb;
    this.inner.count = this.outer.count = nb * 2;
    this.rings.count = nr;
    this.bait.count = nf;
    this.sea.count = nd;
    for (const m of this.meshes) {
      m.visible = m.count > 0;
      if (m.visible) {
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor.needsUpdate = true;
      }
    }
  }

  /** The dark water: sheer discs, smaller toward the middle so it darkens inward; it grows in as it fades in and loses its outer discs first as it fades out. */
  water(p, n) {
    const N = SEA.layers, L = p.fx.sea * N, first = N - L, g = 0.7 + 0.3 * sm(p.fx.el / FADE.seaIn);
    for (let j = Math.max(0, Math.floor(first)); j < N; j++) {
      let r = 1 - (1 - SEA.core) * (j / (N - 1));
      if (j === Math.floor(first) && first % 1) {
        const r2 = 1 - (1 - SEA.core) * (Math.min(N - 1, j + 1) / (N - 1));
        r = r2 + (r - r2) * (1 - (first % 1));
      }
      M.makeScale(r * g, 1, r * g).setPosition(p.f.x, WATER_LEVEL + 0.04 + j * 0.002, p.f.z);
      this.sea.setMatrixAt(n, M);
      this.sea.setColorAt(n, DARK);
      n++;
    }
    return n;
  }

  /** A bird arriving or leaving: writes where it is into V; returns -1 while it is away, 0 once it is wheeling, or its scale (0 to 1] on the way. */
  travel(p, b, x, y, z) {
    V.set(x, y, z);
    const { el, left } = p.fx, f = p.f;
    if (el < b.arrive) return -1;
    if (el < b.arrive + FADE.fly) {
      const u = (el - b.arrive) / FADE.fly;
      V.set(f.x + Math.cos(b.from) * FADE.far, WATER_LEVEL + 30, f.z + Math.sin(b.from) * FADE.far).lerp(S.set(x, y, z), sm(u));
      return Math.max(0.02, sm(u / 0.15));
    }
    if (left < b.leave) {
      const u = (b.leave - left) / FADE.fly;
      if (u >= 1) return -1;
      V.set(x, y, z).lerp(S.set(f.x + Math.cos(b.to) * FADE.far, WATER_LEVEL + 34, f.z + Math.sin(b.to) * FADE.far), sm(u));
      return Math.max(0.02, 1 - sm((u - 0.8) / 0.2));
    }
    return 0;
  }

  /** Heading, pitch and a bank into the turn from the bird's motion since the last frame; false on its first frame. */
  steer(b, dt) {
    const vx = V.x - b.px, vy = V.y - b.py, vz = V.z - b.pz, hz = Math.hypot(vx, vz), had = b.moved;
    b.px = V.x;
    b.py = V.y;
    b.pz = V.z;
    b.moved = true;
    if (!had || hz < 1e-5) return false;
    const yaw = Math.atan2(vx, vz), d = ((((yaw - b.yaw + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
    const want = Math.max(-0.75, Math.min(0.75, Math.atan((-(d / dt) * (Math.hypot(hz, vy) / dt)) / 9.8)));
    b.yaw = yaw;
    b.roll += (want - b.roll) * Math.min(1, dt * 4);
    b.pitch = Math.atan2(-vy, hz);
    return true;
  }

  /**
   * Wheels the pile's birds, `k` times their size: circles that drift, gliding between short flap bursts with shoulder
   * and elbow out of step, and one dive at a time with the wings swept back, a moment on the water and a climb out.
   */
  flock(p, dt, n, k) {
    const { f, fx } = p, t = this.t;
    if ((p.nextDive -= dt) <= 0) {
      p.nextDive = (FLOCK.dive[0] + Math.random() * (FLOCK.dive[1] - FLOCK.dive[0])) / Math.max(0.3, fx.boil);
      const ready = fx.boil > 0.3 ? p.birds.filter((b) => b.state === 'orbit' && this.travel(p, b, 0, 0, 0) === 0) : [];
      const b = ready[Math.floor(Math.random() * ready.length)];
      if (b) Object.assign(b, { state: 'dive', st: 0, y0: b.py - WATER_LEVEL });
    }
    for (const b of p.birds) {
      const rEff = b.r * (1 + 0.22 * Math.sin(t * 0.11 + b.ph)), slow = b.state === 'surface' ? 0.05 : b.state === 'dive' ? 0.6 : 1;
      b.a += (b.dir * b.v * slow * dt) / rEff;
      const cx = f.x + 4 * Math.sin(t * 0.05 + b.ph2), cz = f.z + 4 * Math.cos(t * 0.043 + b.ph2);
      let y = b.h + 1.5 * Math.sin(t * 0.3 + b.bob), want = b.gull ? [0.1, -0.18, 0, 0] : [-0.03, 0, 0.1, 0.05], flapping = false;
      b.st += dt;
      if (b.state === 'dive') {
        const u = Math.min(1, b.st / (b.gull ? 1.4 : 0.7));
        y = b.y0 + (0.25 - b.y0) * Math.pow(u, 1.6);
        want = [0.3, -0.5, 0.6, 1.0];
        if (u >= 1) {
          Object.assign(b, { state: 'surface', st: 0 });
          this.ring(p, b.px, b.pz, 1.1);
          this.ring(p, b.px + 0.4, b.pz - 0.3, 0.6);
        }
      } else if (b.state === 'surface') {
        y = 0.25;
        want = [0, 0, 1.25, 2.4];
        if (b.st > (b.gull ? 0.5 : 0.8)) Object.assign(b, { state: 'climb', st: 0 });
      } else if (b.state === 'climb') {
        const u = Math.min(1, b.st / (b.gull ? 2.2 : 1.2));
        y = 0.25 + (y - 0.25) * sm(u);
        flapping = true;
        if (u >= 1) Object.assign(b, { state: 'orbit', glide: 1 + Math.random() * 2 });
      }
      const tr = this.travel(p, b, cx + Math.cos(b.a) * rEff, WATER_LEVEL + y, cz + Math.sin(b.a) * rEff);
      if (tr < 0) {
        b.moved = false;
        continue;
      }
      if (tr > 0) flapping = true;
      if (!this.steer(b, dt)) Object.assign(b, { yaw: Math.atan2(-Math.sin(b.a) * b.dir, Math.cos(b.a) * b.dir), roll: 0, pitch: 0 });
      if (!flapping && b.state === 'orbit') {
        if (b.flap > 0) {
          b.flap -= dt;
          flapping = true;
          if (b.flap <= 0) b.glide = b.gull ? 3 + Math.random() * 5 : 1.5 + Math.random() * 2.5;
        } else if ((b.glide -= dt) <= 0) b.flap = b.gull ? 0.8 + Math.random() * 0.8 : 0.5 + Math.random() * 0.4;
      }
      b.env += ((flapping ? 1 : 0) - b.env) * Math.min(1, dt * 6);
      for (let i = 0; i < 4; i++) b.pose[i] += (want[i] - b.pose[i]) * Math.min(1, dt * 7);
      b.phase += b.hz * TAU * dt * (0.4 + 0.6 * b.env);
      const amp = b.env * (b.gull ? 0.7 : 0.5), sh = b.pose[0] + amp * 0.6 * Math.sin(b.phase), el = b.pose[1] + amp * 0.5 * Math.sin(b.phase - 0.9);
      E.set(b.pitch, b.yaw, b.roll);
      Q.setFromEuler(E);
      S.setScalar(b.size * k * (tr > 0 ? tr : 1));
      M.compose(V, Q, S);
      this.body.setMatrixAt(n, M);
      this.body.setColorAt(n, b.cb);
      for (let side = 0; side < 2; side++) {
        const i = n * 2 + side;
        W.copy(M);
        if (side) W.multiply(MIR);
        W.multiply(T.makeTranslation(0.035, 0.03, 0.06)).multiply(T.makeRotationY(b.pose[2])).multiply(T.makeRotationZ(sh));
        this.inner.setMatrixAt(i, W);
        this.inner.setColorAt(i, b.cw);
        W2.copy(W).multiply(T.makeTranslation(0.36, 0, 0)).multiply(T.makeRotationY(b.pose[3])).multiply(T.makeRotationZ(el));
        this.outer.setMatrixAt(i, W2);
        this.outer.setColorAt(i, b.ct);
      }
      n++;
    }
    return n;
  }

  ring(p, x, z, size) {
    const r = p.rings.find((q) => q.life <= 0);
    if (r) Object.assign(r, { life: 1, x, z, size });
  }

  /** The bait ball's churn: splash rings popping across a BALL m patch, as busy and bright as the frenzy has built, faded out by their colour (the foam is additive). */
  boil(p, dt, n) {
    const { f } = p, k = p.fx.boil;
    if (k > 0.02) {
      for (p.spawn -= dt; p.spawn <= 0; p.spawn += (0.06 + Math.random() * 0.08) / k) {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * BALL * (0.5 + 0.5 * k);
        this.ring(p, f.x + Math.cos(a) * d, f.z + Math.sin(a) * d, 0.4 + Math.random() * 0.8);
      }
    }
    for (const r of p.rings) {
      if (r.life <= 0) continue;
      r.life -= dt * 1.4;
      if (r.life <= 0) continue;
      M.makeScale(0.2 + (1 - r.life) * r.size * 1.6, 1, 0.2 + (1 - r.life) * r.size * 1.6).setPosition(r.x, WATER_LEVEL + 0.06, r.z);
      this.rings.setMatrixAt(n, M);
      this.rings.setColorAt(n, C.setScalar(r.life * 0.75 * (0.35 + 0.65 * k)));
      n++;
    }
    return n;
  }

  /** Baitfish flicking out of the ball in short silver arcs, while it boils. */
  leaps(p, dt, n) {
    const { f } = p, k = p.fx.boil;
    if ((p.leap -= dt) <= 0) {
      p.leap = (0.05 + Math.random() * 0.1) / Math.max(0.05, k);
      const L = k > 0.1 && p.bait.find((q) => q.t >= q.dur);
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
