// The roll: a carousel of random pieces from a box's pool that spins above the parcel, CS-case style, slows with
// ticks and lands on the server's piece. The strip is built from a seed, so players nearby replay the same roll
// from the seed and the result alone. Its length and speed are the same for every band.
import * as THREE from 'three';
import { BANDS, BOX, PIECE, POOLS } from '../../player/cosmeticdata.js';
import { cardTexture } from './sewmodels.js';

export const ROLL = 5, LAND = 42;
const STEP = 0.34, R = 0.62, HALF = 6, SETTLE = 0.3;

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const variantOf = (p, rand) => (p.chroma ? Math.floor(rand() * p.chroma.length) : undefined);

/**
 * The roll's strip for a box: LAND + HALF + 1 cards drawn from the seed, the result at LAND, sometimes a rarer
 * near miss beside it, and the landing jitter inside the result's card. Bands the box can't roll never show.
 */
export function strip(boxId, seed, got) {
  const box = BOX[boxId], pools = POOLS[box?.theme ?? boxId], rates = box?.rates ?? BANDS.map((b) => b.rate), rand = mulberry(seed);
  const bands = rates.map((r, i) => (r > 0 && pools?.[i]?.length ? i : -1)).filter((i) => i >= 0);
  const weights = bands.map((i) => rates[i] ** 0.55), sum = weights.reduce((a, b) => a + b, 0);
  const draw = (band) => {
    const pool = pools[band], p = pool[Math.floor(rand() * pool.length)];
    return { id: p.id, c: variantOf(p, rand) };
  };
  const items = [];
  for (let i = 0; i <= LAND + HALF; i++) {
    let r = rand() * sum, k = 0;
    while (k < bands.length - 1 && (r -= weights[k]) >= 0) k++;
    items.push(draw(bands[k]));
  }
  const res = PIECE[got.id], rarer = bands.filter((b) => b > (res?.band ?? 5));
  if (rarer.length && rand() < 0.45) items[LAND + (rand() < 0.5 ? 1 : -1)] = draw(rarer[Math.min(rarer.length - 1, Math.floor(rand() * 2))]);
  items[LAND] = { id: got.id, c: got.c };
  return { items, jitter: (rand() - 0.5) * 0.72 };
}

export class Reel {
  constructor(scene, fx) {
    this.fx = fx;
    this.root = new THREE.Group();
    this.root.visible = false;
    const geo = new THREE.PlaneGeometry(0.21, 0.28);
    this.cards = Array.from({ length: HALF * 2 + 1 }, () => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      this.root.add(m);
      return m;
    });
    this.needle = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 10).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#f4f2ec' }));
    this.needle.position.set(0, 0.21, R + 0.02);
    this.root.add(this.needle);
    scene.add(this.root);
  }

  get materials() {
    return [this.cards[0].material, this.needle.material];
  }

  start(boxId, seed, got) {
    Object.assign(this, strip(boxId, seed, got));
    this.t = 0;
    this.o = 0;
    this.last = 0;
    this.out = 0;
    this.root.visible = true;
  }

  skip() {
    this.t = Math.max(this.t, ROLL);
  }

  get done() {
    return this.t >= ROLL + SETTLE;
  }

  stop() {
    this.root.visible = false;
  }

  update(dt, center, camera) {
    if (!this.root.visible) return;
    this.t += dt;
    const x = Math.min(1, this.t / ROLL), F = LAND + this.jitter;
    this.o = x < 1 ? F * (1 - (1 - x) ** 4) : F + (LAND - F) * THREE.MathUtils.smoothstep(this.t - ROLL, 0, SETTLE);
    const i0 = Math.round(this.o);
    if (i0 !== this.last && this.t < ROLL) {
      this.last = i0;
      this.fx.tick(center, x);
      this.kick = 1;
    }
    this.kick = Math.max(0, (this.kick || 0) - dt * 8);
    this.root.position.copy(center);
    this.root.rotation.set(0, Math.atan2(camera.position.x - center.x, camera.position.z - center.z), 0);
    this.needle.rotation.z = this.kick * 0.35;
    const base = Math.floor(this.o) - HALF;
    this.cards.forEach((m, j) => {
      const i = base + j, it = this.items[i], a = (i - this.o) * STEP;
      m.visible = !!it && Math.abs(a) < 1.9;
      if (!m.visible) return;
      const p = PIECE[it.id];
      const tex = cardTexture(p, it.c);
      if (!m.material.map) m.material.needsUpdate = true;
      m.material.map = tex;
      m.position.set(Math.sin(a) * R, 0, Math.cos(a) * R);
      m.rotation.set(0, a, 0);
      const front = Math.max(0, 1 - Math.abs(a) / 0.3);
      m.scale.setScalar(1 + (this.t >= ROLL && i === LAND ? 0.25 * THREE.MathUtils.smoothstep(this.t - ROLL, 0, SETTLE) : 0.08 * front));
      m.material.opacity = Math.min(1, (1.9 - Math.abs(a)) * 1.4);
    });
  }
}
