import * as THREE from 'three';
import { RANKS, SUITS, rankOf, suitOf, isRed } from './rules.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { icon, drawIcon } from '../../ui/kit/icons.js';
import { money } from '../../economy/format.js';
import { liveCanvas } from '../../render/canvasart.js';
import { BOOT } from '../../core/quality.js';

/** The stored resolution of the tables' felts, pads and wheels (clubkit canvasTex's scale): half on the iOS boot profile on Lean, where a phone's table view draws them at about half size anyway. */
export const FELT_ART = BOOT.lite ? 0.5 : 1;
export const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
export const FACES = [1, 2, 3, 4, 5, 6].map((n) => icon('dice-' + n, 'xl'));
export const INK = '#1a2a44', RED_INK = '#c8102e';
export const cardFace = (c) => (c == null || c < 0 ? null : { rank: RANKS[rankOf(c)], suit: SUITS[suitOf(c)], red: isRed(c) });

const GLOW = new Set();

/**
 * Lets a table material light itself (the felt, wheel, chips, cards and dice), so the tables read at night without a
 * real light, which would recompile every shader. It glows with its own map or colour at day strength by day and
 * night strength at night; glow() sets where between the two the festival's hour is.
 */
export function lit(mat, day, night) {
  if (mat.map) {
    mat.emissive.set('#ffffff');
    mat.emissiveMap = mat.map;
  } else mat.emissive.copy(mat.color);
  mat.userData.glow = [day, night];
  mat.emissiveIntensity = day;
  GLOW.add(mat);
  return mat;
}

/** Sets every table material's glow between day (0) and night (1). */
export function glow(k) {
  for (const m of GLOW) m.emissiveIntensity = m.userData.glow[0] + (m.userData.glow[1] - m.userData.glow[0]) * k;
}

const STEPS = [];
for (let m = 100; m <= 1e7; m *= 10) STEPS.push(m / 2, m, m * 2, m * 2.5);
export function step(v, dir, min, max) {
  const list = [min, ...STEPS.filter((s) => s > min && s < max), max];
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
    g.fillStyle = g.strokeStyle = f.red ? RED_INK : INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const corner = () => {
      g.font = '900 34px system-ui, sans-serif';
      g.fillText(f.rank, 24, 26);
      drawIcon(g, f.suit, 11, 41, 26, true);
    };
    corner();
    g.save();
    g.translate(w, h);
    g.rotate(Math.PI);
    corner();
    g.restore();
    g.font = '900 52px system-ui, sans-serif';
    g.fillText(f.rank, w / 2 + 6, h / 2 - 18);
    drawIcon(g, f.suit, w / 2 - 18, h / 2 + 6, 48, true);
  });
  textures.set(c, t);
  return t;
}

const mats = new Map(), heldMats = new Map();
export function cardMaterial(c) {
  const k = c == null || c < 0 ? null : c;
  if (!mats.has(k)) mats.set(k, lit(paintMaterial(new THREE.MeshStandardMaterial({ map: cardTexture(k), roughness: 0.6, alphaTest: 0.5 })), 0.4, 0.8));
  return mats.get(k);
}

/** A card held up to the camera: drawn after the scene and over it, so the table, seats and labels never cut it. */
export function heldCardMaterial(c) {
  const k = c == null || c < 0 ? null : c;
  if (!heldMats.has(k)) heldMats.set(k, lit(paintMaterial(new THREE.MeshStandardMaterial({ map: cardTexture(k), roughness: 0.6, alphaTest: 0.5, transparent: true, depthTest: false })), 0.4, 0.8));
  return heldMats.get(k);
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

/** Chip denominations in cents, high to low: [value, body colour, edge-spot colour]. */
export const DENOMS = [
  [1000000, '#3b9fd1', '#fbf7ee'],
  [500000, '#6b4226', '#f2d27a'],
  [100000, '#f2b705', '#1d2026'],
  [50000, '#5b2a86', '#f2d27a'],
  [10000, '#1d2026', '#fbf7ee'],
  [2500, '#2e7d4f', '#fbf7ee'],
  [500, '#c8102e', '#fbf7ee'],
  [100, '#f5f2ea', '#0055b7'],
  [25, '#0055b7', '#fbf7ee'],
];
/** The chips in the table rail's tray, low to high. */
export const CHIPS = DENOMS.map(([v]) => v).filter((v) => v >= 100).reverse();
const denomOf = (v) => DENOMS.find(([d]) => v >= d) || DENOMS[DENOMS.length - 1];
export const chipColor = (v) => denomOf(v)[1];
export const chipEdge = (v) => denomOf(v)[2];
const whole = (cents) => money(cents).replace('.00', '');
export const chipLabel = (v) => (v >= 100000 ? whole(v / 1000) + 'K' : v >= 100 ? whole(v) : v + '¢');

const TAU = Math.PI * 2, CHIP_H = 0.0065, CHIP_R = 0.021, COL = 12, COLS = [0, 2.2, -2.2];
const CHIP = new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 24);
const chipMats = new Map(DENOMS.map(([v, body, edge]) => {
  const side = canvasTex(256, 16, (g, w, h) => {
    g.fillStyle = body;
    g.fillRect(0, 0, w, h);
    g.fillStyle = edge;
    for (let k = 0; k < 6; k++) g.fillRect(((k + 0.25) * w) / 6, 0, w / 12, h);
  });
  const face = canvasTex(128, 128, (g, w) => {
    const c = w / 2, label = chipLabel(v);
    g.fillStyle = body;
    g.fillRect(0, 0, w, w);
    g.fillStyle = edge;
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.arc(c, c, c, (k / 6) * TAU, (k / 6 + 1 / 12) * TAU);
      g.arc(c, c, c * 0.8, (k / 6 + 1 / 12) * TAU, (k / 6) * TAU, true);
      g.fill();
    }
    g.strokeStyle = edge;
    g.lineWidth = 3;
    g.setLineDash([6, 5]);
    g.beginPath();
    g.arc(c, c, c * 0.66, 0, TAU);
    g.stroke();
    g.fillStyle = '#fbf7ee';
    g.beginPath();
    g.arc(c, c, c * 0.56, 0, TAU);
    g.fill();
    g.fillStyle = v === 100 ? edge : body;
    g.font = '900 ' + (label.length > 3 ? 25 : 34) + 'px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, c, c + 2);
  });
  const mat = (map) => lit(paintMaterial(new THREE.MeshStandardMaterial({ map, roughness: 0.45 })), 0, 0.6);
  const top = mat(face);
  return [v, [mat(side), top, top]];
}));

/** 3D chip stacks: each amount breaks into denominations, high at the bottom, in up to three columns. */
export class ChipStacks {
  constructor(parent, cap = 160) {
    this.cap = cap;
    this.m = new THREE.Matrix4();
    this.meshes = new Map([...chipMats].map(([v, mats]) => {
      const mesh = new THREE.InstancedMesh(CHIP, mats, cap);
      mesh.count = 0;
      mesh.visible = false;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      parent.add(mesh);
      return [v, mesh];
    }));
  }

  get materials() {
    return [...new Set([...chipMats.values()].flat())];
  }

  set(stacks) {
    for (const mesh of this.meshes.values()) mesh.count = 0;
    const put = (d, x, y, z) => {
      const mesh = this.meshes.get(d);
      if (mesh.count < this.cap) mesh.setMatrixAt(mesh.count++, this.m.makeTranslation(x, y, z));
    };
    for (const { p, v } of stacks) {
      let left = Math.round(v), k = 0;
      for (const [d] of DENOMS) {
        for (; left >= d && k < COL * COLS.length; k++) {
          left -= d;
          put(d, p.x + COLS[Math.floor(k / COL)] * CHIP_R + (((k * 7) % 3) - 1) * 0.0012, p.y + CHIP_H * ((k % COL) + 0.5), p.z);
        }
      }
      if (left > 0 && !k) put(DENOMS[DENOMS.length - 1][0], p.x, p.y + CHIP_H / 2, p.z);
    }
    for (const mesh of this.meshes.values()) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export function feltPad(parent, fest, b, s, t, w, h, tex) {
  const mat = lit(paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 })), 0.3, 0.7);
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

/** Die faces: pip spots per value, the BoxGeometry face order of the values, and the turn that puts each value on top. */
export const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
const DIE_ORDER = [2, 5, 1, 6, 3, 4];
const AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
export const DIE_UP = { 1: [AX, 0], 6: [AX, Math.PI], 2: [AZ, Math.PI / 2], 5: [AZ, -Math.PI / 2], 3: [AX, -Math.PI / 2], 4: [AX, Math.PI / 2] };

/** The six face materials of an ivory die with navy pips and a red one, in BoxGeometry order. */
export function dieMaterials() {
  return DIE_ORDER.map((v) => lit(paintMaterial(new THREE.MeshStandardMaterial({ roughness: 0.45, map: canvasTex(64, 64, (g, w) => {
    g.fillStyle = '#fbf7ee';
    g.fillRect(0, 0, w, w);
    g.fillStyle = v === 1 ? '#c8102e' : '#1a2a44';
    for (const [x, y] of PIPS[v]) { g.beginPath(); g.arc(w / 2 + x * 17, w / 2 + y * 17, v === 1 ? 9 : 6.5, 0, Math.PI * 2); g.fill(); }
  }) })), 0, 0.75));
}

/** A name plaque floating over a seat: name, a value, a gold note, lit gold on its turn and green when it won. */
export class Plaque {
  constructor(parent, pos) {
    this.cv = document.createElement('canvas');
    this.cv.width = 256;
    this.cv.height = 96;
    const map = liveCanvas(new THREE.CanvasTexture(this.cv));
    map.colorSpace = THREE.SRGBColorSpace;
    this.sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
    this.sp.scale.set(0.36, 0.135, 1);
    this.sp.position.copy(pos);
    this.sp.visible = false;
    this.key = '';
    parent.add(this.sp);
  }

  /** s is { name, stack, note, on, out, won }, or null to hide it. pips [lit, total] draws dice pips in place of the stack text. */
  set(s) {
    this.sp.visible = !!s;
    const key = s ? JSON.stringify(s) : '';
    if (!s || key === this.key) return;
    this.key = key;
    const g = this.cv.getContext('2d'), W = this.cv.width, H = this.cv.height;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = s.out ? 0.6 : 1;
    g.beginPath();
    g.roundRect(4, 4, W - 8, H - 8, 18);
    g.fillStyle = 'rgba(14, 20, 28, 0.85)';
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = s.won ? '#7fe0a6' : s.on ? '#f2d27a' : 'rgba(242, 210, 122, 0.35)';
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fbf7ee';
    g.font = '800 34px system-ui, sans-serif';
    g.fillText(s.name, W / 2, 34, W - 28);
    const note = s.note ? ' · ' + s.note : '';
    g.font = '700 28px system-ui, sans-serif';
    const a = s.pips ? s.pips[1] * 26 : g.measureText(s.stack).width, b = g.measureText(note).width, x = (W - a - b) / 2;
    g.textAlign = 'left';
    if (s.pips) for (let k = 0; k < s.pips[1]; k++) {
      g.beginPath();
      g.arc(x + 13 + k * 26, 70, 8, 0, TAU);
      if (k < s.pips[0]) g.fill();
      else { g.strokeStyle = '#fbf7ee'; g.lineWidth = 3; g.stroke(); }
    }
    else g.fillText(s.stack, x, 70);
    g.fillStyle = '#f2d27a';
    g.fillText(note, x + a, 70);
    this.sp.material.map.needsUpdate = true;
  }
}
