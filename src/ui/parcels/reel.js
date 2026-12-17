// The roll: a carousel of random pieces from a box's pool that spins above the parcel, CS-case style, slows with
// ticks and lands on the server's piece. Each slot shows the piece's garment model on a card edged in its band
// colour (models come from the shared cache in parcels.js, so only the visible window is ever built); a Legendary
// shows as the gold star card, so the roll never shows which outfit it is. The strip is built
// from a seed, so players nearby replay the same roll from the seed and the result alone. Its length and speed
// are the same for every band.
import * as THREE from 'three';
import { BANDS, BOX, PIECE, POOLS } from '../../player/cosmeticdata.js';
import { cardTexture, rareTexture } from './parcelmodels.js';

const frames = [];

/** A card's backing: dark, edged and footed in a band's colour. */
function frameTexture(band) {
  if (frames[band]) return frames[band];
  const cv = Object.assign(document.createElement('canvas'), { width: 96, height: 128 }), g = cv.getContext('2d'), c = BANDS[band].color;
  const glow = g.createRadialGradient(48, 56, 4, 48, 56, 60);
  glow.addColorStop(0, c + '66');
  glow.addColorStop(1, '#1b1f27');
  g.fillStyle = glow;
  g.fillRect(0, 0, 96, 128);
  g.fillStyle = c;
  g.fillRect(0, 112, 96, 16);
  g.lineWidth = 6;
  g.strokeStyle = c;
  g.strokeRect(3, 3, 90, 122);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return (frames[band] = t);
}

export const ROLL = 5, LAND = 42, SETTLE = 0.3;
const STEP = 0.34, R = 0.62, HALF = 6;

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

/** Where the roll is along its strip t seconds in, in cards: easing out onto the jittered landing, then settling on LAND. */
export function offset(t, jitter) {
  const x = Math.min(1, t / ROLL), F = LAND + jitter;
  return x < 1 ? F * (1 - (1 - x) ** 4) : F + (LAND - F) * THREE.MathUtils.smoothstep(t - ROLL, 0, SETTLE);
}

export class Reel {
  /** model(piece, variant) returns a cached { geo, mat, before, size } for the piece's garment, or null for a swatch card. */
  constructor(scene, fx, model = () => null) {
    this.fx = fx;
    this.model = model;
    this.root = new THREE.Group();
    this.root.visible = false;
    const geo = new THREE.PlaneGeometry(0.21, 0.28);
    this.cards = Array.from({ length: HALF * 2 + 1 }, () => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      m.material.userData.plain = true;
      m.userData.piece = new THREE.Mesh();
      m.userData.piece.visible = false;
      m.add(m.userData.piece);
      this.root.add(m);
      return m;
    });
    this.needle = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 10).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#f4f2ec' }));
    this.needle.material.userData.plain = true;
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

  get done() {
    return this.t >= ROLL + SETTLE;
  }

  stop() {
    this.root.visible = false;
  }

  update(dt, center, camera) {
    if (!this.root.visible) return;
    this.t += dt;
    const x = Math.min(1, this.t / ROLL);
    this.o = offset(this.t, this.jitter);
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
      const p = PIECE[it.id], rare = p.band === BANDS.length - 1, g = !rare && this.model(p, it.c), piece = m.userData.piece;
      const tex = rare ? rareTexture() : g ? frameTexture(p.band) : cardTexture(p, it.c);
      if (!m.material.map) m.material.needsUpdate = true;
      m.material.map = tex;
      piece.visible = !!g;
      if (g) {
        piece.geometry = g.geo;
        piece.material = g.mat;
        piece.onBeforeRender = g.before;
        piece.scale.setScalar(0.17 / Math.max(g.size.x, g.size.y, g.size.z));
        piece.position.set(0, 0.012, 0.05);
        piece.rotation.set(0.15, Math.sin(this.t * 1.3 + i) * 0.5, 0);
      }
      m.position.set(Math.sin(a) * R, 0, Math.cos(a) * R);
      m.rotation.set(0, a, 0);
      const front = Math.max(0, 1 - Math.abs(a) / 0.3);
      m.scale.setScalar(1 + (this.t >= ROLL && i === LAND ? 0.25 * THREE.MathUtils.smoothstep(this.t - ROLL, 0, SETTLE) : 0.08 * front));
      m.material.opacity = Math.min(1, (1.9 - Math.abs(a)) * 1.4);
    });
  }
}
