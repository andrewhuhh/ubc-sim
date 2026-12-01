import * as THREE from 'three';
import { RANKS, SUITS, rankOf, suitOf, isRed } from './rules.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';

export const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
export const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
export const INK = '#1a2a44', RED_INK = '#c8102e';
export const cardFace = (c) => (c == null || c < 0 ? null : { rank: RANKS[rankOf(c)], suit: SUITS[suitOf(c)], red: isRed(c) });

const STEPS = [50, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000];
export function step(v, dir, min, max) {
  const list = STEPS.filter((s) => s >= min && s <= max);
  return (dir > 0 ? list.find((s) => s > v) : list.findLast((s) => s < v)) ?? v;
}

const textures = new Map();
function cardTexture(c) {
  if (textures.has(c)) return textures.get(c);
  const f = cardFace(c);
  const t = canvasTex(128, 178, (g, w, h) => {
    g.fillStyle = f ? '#fbf8f1' : '#0b2d5c';
    g.beginPath();
    g.roundRect(2, 2, w - 4, h - 4, 12);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = f ? '#9aa1ad' : '#f2a900';
    g.stroke();
    if (!f) {
      g.strokeStyle = 'rgba(242,169,0,0.55)';
      g.lineWidth = 2;
      for (let k = -h; k < w + h; k += 14) { g.beginPath(); g.moveTo(k, 10); g.lineTo(k + h, h - 10); g.moveTo(k + h, 10); g.lineTo(k, h - 10); g.stroke(); }
      return;
    }
    g.fillStyle = f.red ? RED_INK : INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const corner = () => {
      g.font = '900 34px system-ui, sans-serif';
      g.fillText(f.rank, 24, 26);
      g.font = '700 26px system-ui, sans-serif';
      g.fillText(f.suit, 24, 54);
    };
    corner();
    g.save();
    g.translate(w, h);
    g.rotate(Math.PI);
    corner();
    g.restore();
    g.font = '900 52px system-ui, sans-serif';
    g.fillText(f.rank, w / 2 + 6, h / 2 - 18);
    g.font = '700 48px system-ui, sans-serif';
    g.fillText(f.suit, w / 2 + 6, h / 2 + 30);
  });
  textures.set(c, t);
  return t;
}

const mats = new Map();
export function cardMaterial(c) {
  const k = c == null || c < 0 ? null : c;
  if (!mats.has(k)) mats.set(k, paintMaterial(new THREE.MeshStandardMaterial({ map: cardTexture(k), emissive: '#ffffff', emissiveMap: cardTexture(k), emissiveIntensity: 0.4, roughness: 0.6 })));
  return mats.get(k);
}

export const CARD_W = 0.115, CARD_H = 0.16;
const CARD = new THREE.PlaneGeometry(CARD_W, CARD_H).rotateX(-Math.PI / 2);

export class CardRow {
  constructor(parent, slots) {
    this.meshes = slots.map(() => {
      const m = new THREE.Mesh(CARD, cardMaterial(null));
      m.visible = false;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    });
    this.place(slots);
  }

  place(slots) {
    slots.forEach(([p, yaw], i) => {
      this.meshes[i].position.copy(p);
      this.meshes[i].rotation.y = yaw;
    });
  }

  set(cards, hideFrom = 99) {
    this.meshes.forEach((m, i) => {
      m.visible = i < cards.length;
      if (m.visible) m.material = cardMaterial(i >= hideFrom ? null : cards[i]);
    });
  }
}

export const DENOMS = [[10000, '#1d2026'], [2500, '#2e7d4f'], [500, '#c8102e'], [100, '#f5f2ea'], [25, '#0055b7']];
export const chipColor = (v) => (DENOMS.find(([d]) => v >= d) || DENOMS[DENOMS.length - 1])[1];

const CHIP_H = 0.0065, CHIP_MAX = 14;
const chipMat = paintMaterial(new THREE.MeshStandardMaterial({ roughness: 0.45, map: canvasTex(64, 64, (g, w) => {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, w);
  g.strokeStyle = '#b9b2a4';
  g.lineWidth = 5;
  g.setLineDash([7, 7]);
  g.beginPath();
  g.arc(w / 2, w / 2, w * 0.38, 0, Math.PI * 2);
  g.stroke();
}) }));

export class ChipStacks {
  constructor(parent, cap = 160) {
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.021, 0.021, CHIP_H, 14), chipMat, cap);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.cap = cap;
    this.m = new THREE.Matrix4();
    this.c = new THREE.Color();
    parent.add(this.mesh);
  }

  get materials() {
    return [chipMat];
  }

  set(stacks) {
    let n = 0;
    for (const { p, v } of stacks) {
      let left = Math.round(v), k = 0;
      for (const [d, col] of DENOMS) {
        while (left >= d && k < CHIP_MAX && n < this.cap) {
          left -= d;
          this.mesh.setMatrixAt(n, this.m.makeTranslation(p.x + ((k * 7) % 3 - 1) * 0.0012, p.y + CHIP_H * (k + 0.5), p.z));
          this.mesh.setColorAt(n++, this.c.set(col));
          k++;
        }
      }
      if (left > 0 && k === 0 && n < this.cap) {
        this.mesh.setMatrixAt(n, this.m.makeTranslation(p.x, p.y + CHIP_H / 2, p.z));
        this.mesh.setColorAt(n++, this.c.set(DENOMS[DENOMS.length - 1][1]));
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export function feltPad(parent, fest, b, s, t, w, h, tex) {
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.3, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), mat);
  m.position.copy(fest.at(b, s, t, 1.0315));
  m.rotation.y = b.f.h;
  m.receiveShadow = true;
  m.userData = { w, h };
  parent.add(m);
  return m;
}

export function padAt(pad, u, v, lift = 0.001) {
  const { w, h } = pad.userData;
  pad.updateWorldMatrix(true, false);
  return pad.localToWorld(new THREE.Vector3((u - 0.5) * w, lift, (0.5 - v) * h));
}
