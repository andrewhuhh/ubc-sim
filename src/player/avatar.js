import * as THREE from 'three';
import { PaintMarks, bodyPaintMaterial, splitParts, rayParts } from '../render/bodypaint.js';
import { paintMaterial } from '../render/paint.js';

export const DEFAULT_LOOK = {
  build: 'broad',
  top: 'hoodie',
  hair: 'short',
  bag: 'none',
  topColor: '#002145',
  pantsColor: '#2f3a4a',
  skin: '#e0b48f',
  hairColor: '#2b1d14',
};

export const SWATCHES = {
  topColor: ['#002145', '#0055b7', '#f2a900', '#c8102e', '#2e7d4f', '#6b4fa0', '#e9e4da', '#1d1d1f'],
  pantsColor: ['#2f3a4a', '#1d1d1f', '#5b4a3a', '#7a8a99', '#3c5a40', '#c9b99a'],
  skin: ['#f3d2b8', '#e0b48f', '#c48d64', '#9c6a45', '#6e4a2f', '#4a3121'],
  hairColor: ['#1b1410', '#2b1d14', '#5a3a22', '#a0703f', '#d9b46c', '#b5452a', '#9aa3ad', '#e8e1d4'],
};

const OUTFITS = {
  '#002145': ['#c9b99a', '#7a8a99', '#1d1d1f', '#5b4a3a'],
  '#0055b7': ['#c9b99a', '#1d1d1f', '#2f3a4a', '#7a8a99'],
  '#f2a900': ['#2f3a4a', '#1d1d1f', '#5b4a3a'],
  '#c8102e': ['#1d1d1f', '#2f3a4a', '#c9b99a'],
  '#2e7d4f': ['#c9b99a', '#1d1d1f', '#5b4a3a', '#2f3a4a'],
  '#6b4fa0': ['#1d1d1f', '#2f3a4a', '#7a8a99'],
  '#e9e4da': ['#2f3a4a', '#3c5a40', '#5b4a3a', '#1d1d1f', '#7a8a99'],
  '#1d1d1f': ['#7a8a99', '#c9b99a', '#2f3a4a', '#3c5a40'],
};
const HAIR_BY_SKIN = [
  [3, 4, 4, 3, 3, 2, 0.4, 0.4],
  [4, 5, 4, 2, 1.5, 1, 0.4, 0.3],
  [5, 5, 3, 1, 0.5, 0.4, 0.3, 0.2],
  [6, 4, 2, 0.6, 0.2, 0.2, 0.3, 0.2],
  [7, 3, 1, 0.3, 0.1, 0.1, 0.3, 0.2],
  [7, 3, 1, 0.3, 0.1, 0.1, 0.3, 0.2],
];

const weighted = (rng, items, weights) => {
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) if ((r -= weights[i]) < 0) return items[i];
  return items[items.length - 1];
};

export function randomLook(rng = Math.random) {
  const skinIndex = Math.floor(rng() * SWATCHES.skin.length);
  const hairColor = weighted(rng, SWATCHES.hairColor, HAIR_BY_SKIN[skinIndex]);
  const tops = Object.keys(OUTFITS).filter((c) => !(hairColor === '#b5452a' && c === '#c8102e'));
  const topColor = tops[Math.floor(rng() * tops.length)];
  const pants = OUTFITS[topColor];
  return {
    build: rng() < 0.5 ? 'broad' : 'slim',
    top: weighted(rng, ['hoodie', 'tee', 'jacket'], [4, 4, 3]),
    hair: weighted(rng, ['short', 'long', 'bun', 'curly', 'none'], [4, 3, 2, 2, 0.6]),
    bag: rng() < 0.55 ? 'backpack' : 'none',
    topColor,
    pantsColor: pants[Math.floor(rng() * pants.length)],
    skin: SWATCHES.skin[skinIndex],
    hairColor,
  };
}

const HIP_Y = 0.94, SPINE = 0.08, CHEST = 0.2, NECK = 0.27, HEAD = 0.08, SOCKET = 0.2;
const THIGH = 0.42, SHIN = 0.39, UPPER = 0.28, FORE = 0.25, GRIP = 0.055;
const STATES = ['ground', 'air', 'climb', 'ride', 'swim', 'sit'];
const SIDE = ['thX', 'thZ', 'kn', 'ft', 'shX', 'shY', 'shZ', 'up', 'elX', 'elZ', 'haX', 'haZ'];
const KEYS = ['hipY', 'hipZ', 'hipX', 'hipYaw', 'hipRoll', 'spX', 'spY', 'spZ', 'chX', 'chY', 'hdX', 'hdY', 'hdZ', ...SIDE.flatMap((k) => [k + 0, k + 1])];
const HOLD = [new THREE.Vector3(-0.21, 1.3, 0.3), new THREE.Vector3(-0.19, 1.32, 0.54)];
const RIDER = new THREE.Vector3(0, 0.11, -0.2);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const CARRY = {
  read: { hands: [V3(-0.25, 1.2, 0.42), V3(0.01, 1.2, 0.42)], q: Q(-0.85, 0, 0), head: 0.35 },
  phone: { hands: [V3(-0.1, 1.22, 0.34), null], q: Q(-1, 0, 0), head: 0.3, tap: V3(-0.08, 1.283, 0.297), press: V3(0, -0.024, 0.038) },
  bag: { hands: [V3(-0.22, 1.02, 0.4), V3(0.22, 1.02, 0.4)], q: Q(0.45, 0, 0), head: 0.55 },
  phoneLand: { hands: [V3(-0.085, 1.5, 0.38), V3(0.085, 1.5, 0.38)], q: Q(-1.45, Math.PI / 2, 0), head: 0 },
  show: { hands: [V3(-0.14, 1.3, 0.4), null], q: Q(0, 0, 0), head: 0.15 },
  showTwo: { hands: [V3(-0.22, 1.26, 0.38), V3(0.22, 1.26, 0.38)], q: Q(0, 0, 0), head: 0.15 },
  lift: { hands: [V3(-0.3, 1.92, 0.16), null], q: Q(0, 0, 0), head: -0.3 },
  liftTwo: { hands: [V3(-0.24, 1.9, 0.16), V3(0.24, 1.9, 0.16)], q: Q(0, 0, 0), head: -0.3 },
};

export const BIKE = {
  wheel: 0.34,
  bb: new THREE.Vector3(0, 0.32, -0.05),
  crank: 0.17,
  pedalX: 0.13,
  grip: new THREE.Vector3(0.22, 1.06, 0.36),
};

const MANTLE_KEYS = [
  [0, { hipY: 0, hipX: 0, spX: 0.1, hdX: -0.45, shX: -2.7, elX: -0.95, thX0: -0.3, kn0: 0.5, ft0: -0.2, thX1: -0.15, kn1: 0.4, ft1: -0.2 }],
  [0.25, { hipY: 0, hipX: 0.15, spX: 0.45, hdX: -0.1, shX: -1.4, elX: -1.9, thX0: -0.6, kn0: 1.1, ft0: -0.1, thX1: -0.1, kn1: 0.6, ft1: -0.2 }],
  [0.5, { hipY: -0.05, hipX: 0.35, spX: 0.75, hdX: 0.25, shX: 0.15, elX: -0.25, thX0: -1.75, kn0: 2.1, ft0: 0.3, thX1: 0.25, kn1: 0.5, ft1: 0.1 }],
  [0.75, { hipY: -0.04, hipX: 0.15, spX: 0.4, hdX: 0.05, shX: -0.1, elX: -0.4, thX0: -0.9, kn0: 1.2, ft0: -0.1, thX1: -0.6, kn1: 1.3, ft1: 0.2 }],
  [1, { hipY: 0, hipX: 0, spX: 0.08, hdX: 0, shX: 0, elX: -0.25, thX0: -0.1, kn0: 0.2, ft0: -0.1, thX1: -0.1, kn1: 0.2, ft1: -0.1 }],
];

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const blank = () => Object.fromEntries(KEYS.map((k) => [k, 0]));

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _tap = new THREE.Vector3(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);
const chestM = new THREE.Matrix4(), chestQ = new THREE.Quaternion(), chestQi = new THREE.Quaternion();

function chestFrame(p) {
  chestQ.setFromEuler(_e.set(p.hipX, p.hipYaw, p.hipRoll));
  chestM.compose(_v.set(0, HIP_Y + p.hipY, p.hipZ), chestQ, ONE);
  _q.setFromEuler(_e.set(p.spX, p.spY, p.spZ));
  chestM.multiply(_m.compose(_v.set(0, SPINE, 0), _q, ONE));
  chestQ.multiply(_q);
  _q.setFromEuler(_e.set(p.chX, p.chY, 0));
  chestM.multiply(_m.compose(_v.set(0, CHEST, 0), _q, ONE));
  chestQ.multiply(_q);
  chestQi.copy(chestQ).invert();
}

function twoBone(d, a, b) {
  const dd = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, d));
  const inner = Math.acos(THREE.MathUtils.clamp((a * a + dd * dd - b * b) / (2 * a * dd), -1, 1));
  const bend = Math.PI - Math.acos(THREE.MathUtils.clamp((a * a + b * b - dd * dd) / (2 * a * b), -1, 1));
  return [inner, bend];
}

function reachArm(p, i, target, sh) {
  _d.set((i ? 1 : -1) * sh, SOCKET, 0).applyMatrix4(chestM);
  _d.subVectors(target, _d).applyQuaternion(chestQi);
  const d = _d.length();
  const [inner, bend] = twoBone(d, UPPER, FORE + GRIP);
  p['shZ' + i] = Math.asin(THREE.MathUtils.clamp(_d.x / d, -1, 1));
  p['shX' + i] = -Math.atan2(_d.z, -_d.y);
  p['shY' + i] = 0;
  p['up' + i] = inner;
  p['elX' + i] = -bend;
  p['elZ' + i] = 0;
}

function nameSprite(text) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = '600 34px system-ui, -apple-system, Segoe UI, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 40;
  cv.width = w;
  cv.height = 56;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.shadowColor = 'rgba(0, 14, 36, 0.6)';
  g.shadowBlur = 10;
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0, 14, 36, 0.9)';
  g.strokeText(text, w / 2, 29);
  g.shadowBlur = 0;
  g.fillStyle = '#fbf7ee';
  g.fillText(text, w / 2, 29);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set((w / 56) * 0.22, 0.22, 1);
  return s;
}

const BONE_GROUP = [0, 0, 0, 0, 1, 4, 4, 4, 2, 2, 2, 2, 5, 5, 5, 3, 3, 3, 3];
const HM = new THREE.Matrix4();

function mergeParts(parts) {
  const pos = [], nor = [], col = [], idx = [], wgt = [], part = [];
  const c = new THREE.Color();
  for (const [g0, bone, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) {
      col.push(c.r, c.g, c.b);
      idx.push(bone, 0, 0, 0);
      wgt.push(1, 0, 0, 0);
      part.push(BONE_GROUP[bone]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wgt, 4));
  out.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return out;
}

export class Avatar {
  constructor(look) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.t = 0;
    this.phase = 0;
    this.dir = 1;
    this.w = Object.fromEntries(STATES.map((s) => [s, s === 'ground' ? 1 : 0]));
    this.p = blank();
    this.s = blank();
    this.prev = 'ground';
    this.vy = 0;
    this.land = 0;
    this.waveT = 9;
    this.wv = 0;
    this.carryPose = null;
    this.carryW = 0;
    this.carryAt = new THREE.Vector3();
    this.ct = [new THREE.Vector3(), new THREE.Vector3()];
    this.cw = [0, 0];
    this.cq = new THREE.Quaternion();
    this.prop = null;
    this.crank = Math.PI / 2;
    this.pw = 0;
    this.acc = 0;
    this.lastSpeed = 0;
    this.groove = null;
    this.lipW = 0;
    this.mw = 0;
    this.mk = 0;
    this.setLook(look);
  }

  paint(rest, color, size = 1) {
    this.marks.add(rest, color, size);
  }

  ray(a, b) {
    const m = this.mesh, sk = m.skeleton, geo = m.geometry;
    if (this.hitGeo !== geo) {
      const si = geo.attributes.skinIndex;
      this.hitGeo = geo;
      this.hitParts = splitParts(geo, (v) => si.getX(v));
    }
    return rayParts(this.hitParts, (p) => HM.multiplyMatrices(m.matrixWorld, m.bindMatrixInverse).multiply(sk.bones[p.key].matrixWorld).multiply(sk.boneInverses[p.key]).multiply(m.bindMatrix), (p) => BONE_GROUP[p.key], a, b);
  }

  rig(slim) {
    const D = (this.dims = slim ? { sh: 0.19, hip: 0.09, chest: 0.19, waist: 0.15 } : { sh: 0.215, hip: 0.1, chest: 0.215, waist: 0.168 });
    const bones = (this.bones = []);
    const bone = (parent, x, y, z) => {
      const b = new THREE.Bone();
      b.position.set(x, y, z);
      parent.add(b);
      bones.push(b);
      return b;
    };
    this.hips = bone(this.body, 0, HIP_Y, 0);
    this.spine = bone(this.hips, 0, SPINE, 0);
    this.chest = bone(this.spine, 0, CHEST, 0);
    this.neck = bone(this.chest, 0, NECK, 0);
    this.head = bone(this.neck, 0, HEAD, 0);
    this.legs = [];
    this.shins = [];
    this.feet = [];
    this.arms = [];
    this.uppers = [];
    this.elbows = [];
    this.hands = [];
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      this.legs.push(bone(this.hips, sx * D.hip, -0.06, 0));
      this.shins.push(bone(this.legs[i], 0, -THIGH, 0));
      this.feet.push(bone(this.shins[i], 0, -SHIN, 0));
      this.arms.push(bone(this.body, sx * D.sh, HIP_Y + SPINE + CHEST + SOCKET, 0));
      this.uppers.push(bone(this.arms[i], 0, 0, 0));
      this.elbows.push(bone(this.uppers[i], 0, -UPPER, 0));
      this.hands.push(bone(this.elbows[i], 0, -FORE, 0));
    }
    this.hand = new THREE.Object3D();
    this.hand.position.set(0, -GRIP, 0.01);
    this.hands[0].add(this.hand);
    const rest = bones.map((b) => {
      const p = new THREE.Vector3();
      for (let o = b; o !== this.body; o = o.parent) p.add(o.position);
      return new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z);
    });
    this.skeleton?.dispose();
    this.skeleton = new THREE.Skeleton(bones, rest);
  }

  geometry(L) {
    const D = this.dims;
    const parts = [], pack = [];
    const add = (g, b, hex, list = parts) => list.push([g, this.bones.indexOf(b), hex]);
    const cyl = (rt, rb, h, seg, x, y, z, sz = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).scale(1, 1, sz).translate(x, y, z);
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const ball = (r, ws, hs, x, y, z) => new THREE.SphereGeometry(r, ws, hs).translate(x, y, z);
    const top = L.topColor;
    const dark = '#' + new THREE.Color(top).multiplyScalar(0.72).getHexString();
    const front = D.chest * 0.62;
    const hy = 1.68;

    add(cyl(D.waist, D.waist + 0.006, 0.19, 8, 0, 0.905, 0, 0.74), this.hips, L.pantsColor);
    add(cyl(D.waist + 0.012, D.waist + 0.002, 0.25, 8, 0, 1.1, 0, 0.72), this.spine, top);
    add(cyl(D.chest, D.waist + 0.012, 0.28, 8, 0, 1.35, 0, 0.66), this.chest, top);
    add(cyl(0.05, 0.056, 0.13, 6, 0, 1.52, 0, 1, true), this.neck, L.skin);
    add(new THREE.SphereGeometry(0.142, 10, 7).scale(1, 1.08, 1.02).translate(0, hy, 0.005), this.head, L.skin);
    for (const sx of [-1, 1]) {
      add(box(0.032, 0.048, 0.03, sx * 0.05, hy + 0.012, 0.134), this.head, '#18181c');
      add(box(0.032, 0.062, 0.045, sx * 0.142, hy - 0.005, 0), this.head, L.skin);
    }
    add(box(0.03, 0.042, 0.03, 0, hy - 0.022, 0.145), this.head, L.skin);

    if (L.hair === 'short' || L.hair === 'long' || L.hair === 'bun') {
      add(new THREE.SphereGeometry(0.151, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.08, 1.05).rotateX(-0.55).translate(0, hy, 0), this.head, L.hairColor);
    }
    if (L.hair === 'long') {
      add(box(0.29, 0.38, 0.07, 0, hy - 0.12, -0.11), this.head, L.hairColor);
      for (const sx of [-1, 1]) add(box(0.04, 0.27, 0.16, sx * 0.146, hy - 0.06, -0.025), this.head, L.hairColor);
    }
    if (L.hair === 'bun') add(ball(0.085, 8, 6, 0, hy + 0.16, -0.09), this.head, L.hairColor);
    if (L.hair === 'curly') {
      for (let k = 0; k < 14; k++) {
        const el = k < 8 ? 0.35 : k < 13 ? 0.95 : 1.5;
        const az = k < 8 ? 0.9 + (k / 7) * (Math.PI * 2 - 1.8) : k < 13 ? ((k - 8) / 5) * Math.PI * 2 + 0.3 : 0;
        const r = k < 8 ? 0.072 : 0.078;
        add(new THREE.IcosahedronGeometry(r, 0).translate(Math.sin(az) * Math.cos(el) * 0.137, hy + Math.sin(el) * 0.15, Math.cos(az) * Math.cos(el) * 0.137 - 0.01), this.head, L.hairColor);
      }
    }

    if (L.top === 'hoodie') {
      add(new THREE.TorusGeometry(0.105, 0.045, 5, 9, Math.PI).rotateX(-Math.PI / 2).scale(1.05, 1, 0.95).translate(0, 1.475, -0.035), this.chest, dark);
      add(box(D.waist * 1.25, 0.1, 0.03, 0, 1.06, D.waist * 0.72), this.spine, dark);
      for (const sx of [-1, 1]) add(box(0.014, 0.12, 0.014, sx * 0.035, 1.39, front + 0.004), this.chest, '#f1f0ec');
    } else if (L.top === 'jacket') {
      add(cyl(0.088, 0.072, 0.08, 8, 0, 1.5, 0, 0.95, true), this.chest, dark);
      add(box(0.022, 0.27, 0.02, 0, 1.35, front), this.chest, '#d9d6cf');
      add(box(0.022, 0.25, 0.02, 0, 1.1, D.waist * 0.72 + 0.006), this.spine, '#d9d6cf');
      for (const sx of [-1, 1]) add(box(0.06, 0.05, 0.02, sx * 0.08, 1.04, D.waist * 0.72), this.spine, dark);
    } else {
      add(box(0.12, 0.05, 0.02, 0, 1.38, front), this.chest, '#f2a900');
    }
    if (L.top !== 'tee') add(cyl(D.waist + 0.016, D.waist + 0.016, 0.05, 8, 0, 1.0, 0, 0.74, true), this.spine, dark);

    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, ax = sx * D.sh, lx = sx * D.hip;
      add(ball(0.066, 7, 5, ax, 1.42, 0), this.arms[i], top);
      if (L.top !== 'tee') {
        add(cyl(0.058, 0.05, 0.28, 7, ax, 1.28, 0), this.uppers[i], top);
        add(ball(0.05, 6, 4, ax, 1.14, 0), this.elbows[i], top);
        add(cyl(0.05, 0.043, 0.25, 7, ax, 1.015, 0), this.elbows[i], top);
        add(cyl(0.047, 0.047, 0.035, 7, ax, 0.905, 0, 1, true), this.elbows[i], dark);
      } else {
        add(cyl(0.064, 0.06, 0.14, 7, ax, 1.35, 0), this.uppers[i], top);
        add(cyl(0.047, 0.044, 0.16, 7, ax, 1.21, 0), this.uppers[i], L.skin);
        add(ball(0.044, 6, 4, ax, 1.14, 0), this.elbows[i], L.skin);
        add(cyl(0.044, 0.038, 0.25, 7, ax, 1.015, 0), this.elbows[i], L.skin);
      }
      add(box(0.042, 0.085, 0.075, ax, 0.845, 0.004), this.hands[i], L.skin);
      add(box(0.024, 0.05, 0.026, ax - sx * 0.012, 0.87, 0.046), this.hands[i], L.skin);
      add(cyl(0.088, 0.07, 0.44, 8, lx, 0.67, 0), this.legs[i], L.pantsColor);
      add(ball(0.068, 6, 4, lx, 0.46, 0), this.shins[i], L.pantsColor);
      add(cyl(0.067, 0.054, 0.38, 8, lx, 0.27, 0), this.shins[i], L.pantsColor);
      add(box(0.115, 0.08, 0.25, lx, 0.05, 0.045), this.feet[i], '#f1f0ec');
      add(box(0.12, 0.028, 0.262, lx, 0.014, 0.045), this.feet[i], '#3a3a42');
    }

    if (L.hat === 'cap') {
      add(new THREE.SphereGeometry(0.158, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.9, 1.06).translate(0, hy + 0.03, -0.005), this.head, '#002145');
      add(box(0.2, 0.016, 0.13, 0, hy + 0.035, 0.19), this.head, '#002145');
      add(box(0.09, 0.07, 0.02, 0, hy + 0.09, 0.14), this.head, '#f2a900');
      add(ball(0.018, 5, 3, 0, hy + 0.175, 0), this.head, '#f2a900');
    } else if (L.hat === 'toque') {
      add(new THREE.SphereGeometry(0.162, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.25, 1.06).translate(0, hy + 0.02, -0.005), this.head, '#0055b7');
      add(cyl(0.166, 0.166, 0.06, 10, 0, hy + 0.04, -0.005, 1.06, true), this.head, '#f2a900');
      add(ball(0.05, 7, 5, 0, hy + 0.23, -0.01), this.head, '#f2a900');
    }
    if (L.scarf === 'ubc') {
      add(new THREE.TorusGeometry(0.085, 0.038, 5, 10).rotateX(Math.PI / 2).translate(0, 1.49, 0.005), this.chest, '#0055b7');
      for (let k = 0; k < 4; k++) add(box(0.075, 0.065, 0.03, 0.07, 1.39 - k * 0.065, front + 0.03), this.chest, k % 2 ? '#f2a900' : '#0055b7');
    }
    if (L.crest === 'ubc' && L.top !== 'tee') {
      add(box(0.085, 0.1, 0.02, -0.095, 1.38, front - 0.006), this.chest, '#f2a900');
      add(box(0.05, 0.055, 0.022, -0.095, 1.385, front - 0.005), this.chest, '#fbf7ee');
    }

    if (L.bag === 'backpack') {
      add(box(0.27, 0.34, 0.13, 0, 1.25, -0.2), this.chest, '#3d4654', pack);
      add(cyl(0.065, 0.065, 0.27, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, 1.42, -0.2), this.chest, '#3d4654', pack);
      add(box(0.2, 0.13, 0.04, 0, 1.15, -0.285), this.chest, '#56627a', pack);
      for (const sx of [-1, 1]) {
        add(box(0.035, 0.3, 0.02, sx * 0.09, 1.33, front), this.chest, '#262b33', pack);
        add(box(0.035, 0.02, 0.3, sx * 0.09, 1.49, -0.05), this.chest, '#262b33', pack);
      }
    }
    this.packGeo = pack.length ? mergeParts(pack) : null;
    return mergeParts(parts);
  }

  setLook(look) {
    this.look = { ...DEFAULT_LOOK, ...look };
    const L = this.look;
    this.mesh?.geometry.dispose();
    this.pack?.geometry.dispose();
    this.mesh?.material.dispose();
    this.body.clear();
    this.rig(L.build === 'slim');
    this.marks ??= new PaintMarks(6);
    this.marks.clear();
    this.paintUniforms ??= { uBodyPaint: { value: new Float32Array(96) }, uBodyPaintN: { value: 0 } };
    this.mesh = new THREE.SkinnedMesh(this.geometry(L), bodyPaintMaterial(paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), this.paintUniforms));
    this.mesh.onBeforeRender = () => {
      const u = this.paintUniforms;
      u.uBodyPaintN.value = this.marks.list.length ? this.marks.pack(u.uBodyPaint.value, 0, 6) : 0;
    };
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.bind(this.skeleton, new THREE.Matrix4());
    this.body.add(this.mesh);
    this.pack = null;
    if (this.packGeo) {
      this.pack = new THREE.SkinnedMesh(this.packGeo, this.mesh.material);
      this.pack.castShadow = true;
      this.pack.frustumCulled = false;
      this.pack.bind(this.skeleton, new THREE.Matrix4());
      this.body.add(this.pack);
    }
    this.pose();

    if (this.tag) {
      this.root.remove(this.tag);
      this.tag.material.map.dispose();
    }
    this.tag = nameSprite(L.name || 'Player');
    this.tag.position.y = 2.2;
    this.root.add(this.tag);
  }

  setVisible(v) {
    this.body.visible = v;
    this.tag.visible = v;
  }

  wearPack(on) {
    if (this.pack) this.pack.visible = on;
  }

  wave() {
    this.waveT = 0;
  }

  attachToHands(prop, pose, w = 1, tap) {
    this.tap = tap;
    if (this.prop !== prop) {
      this.prop?.removeFromParent();
      this.prop = prop;
    }
    if (prop.parent !== this.body) this.body.add(prop);
    if (pose && this.carryW < 0.01) {
      const C = CARRY[pose];
      for (let i = 0; i < 2; i++) {
        this.ct[i].copy(C.hands[i] ?? C.hands[0]);
        this.cw[i] = C.hands[i] ? 1 : 0;
      }
      this.cq.copy(C.q);
    }
    this.carryPose = pose;
    this.carryW = w;
    prop.visible = w > 0.05;
  }

  detachFromHands() {
    this.prop?.removeFromParent();
    this.prop = null;
    this.carryPose = null;
    this.carryW = 0;
    this.tap = undefined;
  }

  ground(s, speed) {
    const a = smooth(0.15, 2.2, speed), r = smooth(4.8, 7.5, speed), still = 1 - a, t = this.t, ph = this.phase;
    s.hipY = a * (Math.abs(Math.cos(ph)) - 0.63) * (0.05 + 0.04 * r) - 0.05 * r;
    s.hipYaw = Math.sin(ph) * (0.1 + 0.05 * r) * a;
    s.hipRoll = still * Math.sin(t * 0.45) * 0.03;
    s.spX = 0.04 * a + 0.2 * r;
    s.spY = -Math.sin(ph) * (0.15 + 0.08 * r) * a;
    s.chX = still * Math.sin(t * 1.7) * 0.025;
    s.hdX = -s.spX * 0.7;
    s.hdY = still * Math.sin(t * 0.29) * Math.sin(t * 0.13) * 0.5;
    for (let i = 0; i < 2; i++) {
      const q = ph + i * Math.PI, sw = Math.sin(q), sx = i ? 1 : -1;
      const th = -sw * (0.45 + 0.4 * r) * a - 0.1 * r;
      const kn = a * (0.1 + 0.2 * r + (0.8 + 0.9 * r) * Math.pow(Math.max(0, this.dir * Math.cos(q)), 1.5)) + still * 0.05;
      s['thX' + i] = th;
      s['thZ' + i] = sx * 0.03 * still;
      s['kn' + i] = kn;
      s['ft' + i] = -(th + kn) * 0.8;
      s['shX' + i] = sw * (0.5 + 0.3 * r) * a;
      s['shZ' + i] = sx * (0.07 + 0.1 * r + 0.02 * still * Math.sin(t * 1.7));
      s['elX' + i] = -(0.15 + 0.15 * a + 1.25 * r + 0.3 * a * Math.max(0, -sw));
      s['haX' + i] = -0.1;
    }
  }

  air(s) {
    const up = smooth(-4, 1.5, this.vy), t = this.t;
    s.spX = lerp(-0.05, 0.12, up);
    s.hdX = lerp(0.12, -0.05, up);
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, lead = i === 0;
      const th = lerp(lead ? -0.35 : 0.12, lead ? -1.0 : 0.2, up);
      const kn = lerp(lead ? 0.45 : 0.25, lead ? 1.45 : 0.55, up);
      s['thX' + i] = th;
      s['thZ' + i] = sx * 0.06;
      s['kn' + i] = kn;
      s['ft' + i] = -(th + kn) * 0.5;
      s['shX' + i] = lerp(-0.25 + 0.2 * Math.sin(t * 8 + i * Math.PI), -0.7, up);
      s['shZ' + i] = sx * lerp(1.2, 0.3, up);
      s['elX' + i] = lerp(-0.35, -0.8, up);
    }
  }

  climb(s, speed) {
    const move = smooth(0.4, 2.5, Math.abs(this.vy) + speed), still = 1 - move, lip = this.lipW * still, c = Math.sin(this.phase), t = this.t;
    s.spX = 0.08 + 0.04 * still - 0.06 * lip;
    s.hdX = -0.4 - 0.15 * lip;
    s.hipZ = -0.05 * lip;
    s.hipRoll = 0.03 * Math.sin(t * 1.3) * still;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, g = (i ? -c : c) * move, sway = 0.05 * Math.sin(t * 1.6 + i * 0.9) * still;
      s['shX' + i] = lerp(-2.75 + 0.35 * g + sway, -2.7, lip);
      s['shZ' + i] = sx * lerp(0.2 + 0.06 * still, 0.3, lip);
      s['elX' + i] = -lerp(lerp(0.45 - 0.35 * g, 0.3, still), 0.95, lip);
      s['haX' + i] = -0.3 * lip;
      s['thX' + i] = lerp(lerp(i ? -0.5 : -0.25, -0.6 + 0.5 * g, move), -0.15 + sway, lip);
      s['kn' + i] = lerp(lerp(i ? 0.8 : 0.55, 1.0 - 0.45 * g, move), 0.35 + (i ? 0.1 : 0), lip);
      s['ft' + i] = lerp(-0.2, 0.15, lip);
    }
  }

  swim(s, speed) {
    const a = smooth(0.2, 1.6, speed), b = 1 - a, t = this.t, ph = this.phase;
    s.hipY = lerp(-0.35, -0.04, a);
    s.hipX = lerp(0.15, 1.4, a);
    s.hipYaw = 0.35 * Math.sin(ph) * a;
    s.spX = 0.05 * b;
    s.hdX = lerp(-0.1, -0.95, a);
    s.hdY = 0.5 * Math.pow(Math.max(0, Math.sin(ph)), 4) * a;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, o = i * Math.PI, k = ph * 3 + o;
      s['thX' + i] = lerp(-0.45 + 0.35 * Math.sin(t * 4 + o), 0.22 * Math.sin(k), a);
      s['kn' + i] = lerp(0.9 + 0.35 * Math.cos(t * 4 + o), 0.2 + 0.25 * Math.max(0, Math.sin(k + 1)), a);
      s['ft' + i] = lerp(0.5, 0.9, a);
      s['shX' + i] = lerp(-0.35, -ph - o, a);
      s['shY' + i] = sx * 0.2 * Math.cos(t * 4) * b;
      s['shZ' + i] = sx * lerp(1.0 + 0.25 * Math.sin(t * 4), 0.15, a);
      s['elX' + i] = -lerp(0.6, 0.3 + 0.5 * Math.max(0, Math.sin(ph + o)), a);
    }
  }

  sit(s) {
    s.hipY = -0.47;
    s.hipZ = -0.04;
    s.spX = -0.06;
    s.hdX = 0.06;
    s.hdY = Math.sin(this.t * 0.31) * Math.sin(this.t * 0.17) * 0.45;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      s['thX' + i] = -1.5;
      s['thZ' + i] = sx * 0.07;
      s['kn' + i] = 1.45;
      s['ft' + i] = 0.05;
      s['shX' + i] = -0.42;
      s['shZ' + i] = sx * 0.14;
      s['elX' + i] = -0.75;
      s['haX' + i] = 0.1;
    }
  }

  ride(s, speed, o) {
    const off = o.bike && this.root.parent === o.bike ? this.root.position : RIDER;
    const lean = o.lean || 0;
    s.hipY = 0.045;
    s.hipZ = -0.04;
    s.hipRoll = 0.035 * Math.sin(this.crank) * this.pw;
    s.spX = 0.36 + 0.06 * smooth(8, 16, speed);
    s.spZ = lean * 0.6;
    s.chX = 0.1;
    s.hdX = -0.45;
    s.hdZ = -lean * 0.9;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, c = this.crank + i * Math.PI;
      _v.set(sx * BIKE.pedalX, BIKE.bb.y - BIKE.crank * Math.cos(c) + 0.075, BIKE.bb.z - BIKE.crank * Math.sin(c) - 0.08).sub(off);
      const dx = _v.x - sx * this.dims.hip, dy = _v.y - (HIP_Y + s.hipY - 0.06), dz = _v.z - s.hipZ;
      const [inner, bend] = twoBone(Math.hypot(dy, dz), THIGH, SHIN);
      s['thX' + i] = -(Math.atan2(dz, -dy) + inner);
      s['thZ' + i] = Math.atan2(dx, -dy);
      s['kn' + i] = bend;
      s['ft' + i] = -(s['thX' + i] + bend) + 0.15;
    }
    chestFrame(s);
    for (let i = 0; i < 2; i++) {
      reachArm(s, i, _v.set((i ? 1 : -1) * BIKE.grip.x, BIKE.grip.y, BIKE.grip.z).sub(off), this.dims.sh);
      s['haX' + i] = 0.25;
    }
  }

  animate(dt, mode, speed = 0, o = {}) {
    this.t += dt;
    const st = mode === 'idle' || mode === 'walk' ? 'ground' : STATES.includes(mode) ? mode : 'ground';
    if (this.prev === 'air' && st === 'ground' && this.vy < -3.5) this.land = Math.min(1, (-this.vy - 2.5) / 9);
    this.prev = st;
    this.vy = o.vy ?? 0;
    this.land *= Math.exp(-6 * dt);
    this.waveT += dt;
    this.wv += ((this.waveT < 1.8 ? 1 : 0) - this.wv) * (1 - Math.exp(-12 * dt));

    if (o.vel && st === 'ground' && speed > 0.3) {
      const h = this.root.rotation.y;
      this.dir = o.vel.x * Math.sin(h) + o.vel.z * Math.cos(h) < -0.35 * speed ? -1 : 1;
    } else if (st !== 'ground') {
      this.dir = 1;
    }
    if (st === 'ground') this.phase += dt * Math.min(15, 1.8 + speed * 1.4) * this.dir * smooth(0.05, 0.4, speed);
    else if (st === 'climb') this.phase += dt * (this.vy * 1.25 + speed * 2.5);
    else if (st === 'swim') this.phase += dt * (2.6 + speed * 0.9);

    if (o.bike) {
      const acc = (speed - this.lastSpeed) / Math.max(dt, 1e-3);
      this.acc += (acc - this.acc) * (1 - Math.exp(-4 * dt));
      const pedal = o.pedal ?? (speed > 0.5 && this.acc > -1.2);
      this.pw += ((pedal ? 1 : 0) - this.pw) * (1 - Math.exp(-5 * dt));
      if (pedal) {
        this.crank += (dt * speed) / BIKE.wheel / (2.2 + speed * 0.12);
      } else {
        const level = Math.round((this.crank - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
        this.crank += (level - this.crank) * (1 - Math.exp(-6 * dt));
      }
      const crank = o.bike.userData.crank;
      if (crank) {
        crank.rotation.x = this.crank;
        for (const pd of crank.userData.pedals) pd.rotation.x = -this.crank;
      }
    }
    this.lastSpeed = speed;
    this.lipW += ((o.lip ? 1 : 0) - this.lipW) * (1 - Math.exp(-10 * dt));

    const k = 1 - Math.exp(-12 * dt);
    const p = this.p, s = this.s;
    for (const key of KEYS) p[key] = 0;
    let total = 0;
    for (const name of STATES) {
      this.w[name] += ((name === st ? 1 : 0) - this.w[name]) * k;
      const w = this.w[name];
      if (w < 0.002) continue;
      for (const key of KEYS) s[key] = 0;
      this[name](s, speed, o);
      for (const key of KEYS) p[key] += s[key] * w;
      total += w;
    }
    for (const key of KEYS) p[key] /= total || 1;

    const L = this.land * this.w.ground;
    if (L > 0.001) {
      p.hipY -= 0.1 * L;
      p.spX += 0.3 * L;
      p.hdX -= 0.15 * L;
      for (let i = 0; i < 2; i++) {
        p['thX' + i] -= 0.5 * L;
        p['kn' + i] += 1.0 * L;
        p['ft' + i] -= 0.5 * L;
        p['shX' + i] -= 0.3 * L;
        p['elX' + i] -= 0.4 * L;
      }
    }

    const hold = o.hold || 0;
    if (hold > 0.001) {
      p.spY = lerp(p.spY, -0.35, hold);
      p.chX = lerp(p.chX, 0, hold);
      chestFrame(p);
      for (let i = 0; i < 2; i++) {
        reachArm(s, i, HOLD[i], this.dims.sh);
        for (const key of ['shX', 'shY', 'shZ', 'up', 'elX', 'elZ']) p[key + i] = lerp(p[key + i], s[key + i], hold);
        p['haX' + i] = lerp(p['haX' + i], 0.1, hold);
      }
    }

    const cw = this.carryW;
    if (cw > 0.001) {
      const C = CARRY[this.carryPose], e = 1 - Math.exp(-10 * dt);
      p.hdX = lerp(p.hdX, C.head, cw);
      chestFrame(p);
      this.carryAt.set(0, 0, 0);
      for (let i = 0; i < 2; i++) {
        this.ct[i].lerp(C.hands[i] ?? C.hands[0], e);
        this.cw[i] += ((C.hands[i] ? 1 : 0) - this.cw[i]) * e;
        this.carryAt.addScaledVector(this.ct[i], 0.5);
        const w = cw * this.cw[i];
        if (w < 0.001) continue;
        reachArm(s, i, this.ct[i], this.dims.sh);
        for (const key of ['shX', 'shY', 'shZ', 'up', 'elX', 'elZ']) p[key + i] = lerp(p[key + i], s[key + i], w);
        p['haX' + i] = lerp(p['haX' + i], 0.2, w);
        p['haZ' + i] = lerp(p['haZ' + i], 0, w);
      }
      this.cq.slerp(C.q, e);
      const i = C.hands[0] ? 1 : 0;
      if (C.tap && this.tap !== undefined && !C.hands[i]) {
        const t = this.t;
        _tap.copy(C.tap).add(_v.set(0.008 * Math.sin(t * 1.3), 0.005 * Math.sin(t * 1.9 + 1), 0.006 * Math.sin(t * 0.9 + 2))).addScaledVector(C.press, 0.25 + 0.15 * Math.sin(t * 2.3) + this.tap);
        reachArm(s, i, _tap, this.dims.sh);
        for (const key of ['shX', 'shY', 'shZ', 'up', 'elX', 'elZ']) p[key + i] = lerp(p[key + i], s[key + i], cw);
        p['haX' + i] = lerp(p['haX' + i], 0.35 + 0.35 * this.tap, cw);
        p['haZ' + i] = lerp(p['haZ' + i], 0, cw);
      }
    }

    const wv = this.wv * (1 - cw);
    if (wv > 0.001) {
      p.hdZ += 0.12 * wv;
      p.hdX -= 0.08 * wv;
      if (hold < 0.5) {
        p.shX0 = lerp(p.shX0, -0.35, wv);
        p.shY0 = lerp(p.shY0, 0, wv);
        p.shZ0 = lerp(p.shZ0, -1.7, wv);
        p.up0 = lerp(p.up0, 0, wv);
        p.elX0 = lerp(p.elX0, 0, wv);
        p.elZ0 = lerp(p.elZ0, -(1.25 + 0.4 * Math.sin(this.waveT * 12)), wv);
        p.haX0 = lerp(p.haX0, 0, wv);
        p.haZ0 = lerp(p.haZ0, -0.2, wv);
      }
    }

    const tuck = o.tuck || 0;
    if (tuck > 0.001) {
      p.hipY -= 0.25 * tuck;
      p.spX = lerp(p.spX, 0.55, tuck);
      p.chX = lerp(p.chX, 0.3, tuck);
      p.hdX = lerp(p.hdX, 0.35, tuck);
      for (let i = 0; i < 2; i++) {
        p['thX' + i] = lerp(p['thX' + i], -1.9, tuck);
        p['kn' + i] = lerp(p['kn' + i], 2.2, tuck);
        p['ft' + i] = lerp(p['ft' + i], 0.3, tuck);
        p['shX' + i] = lerp(p['shX' + i], -0.8, tuck);
        p['elX' + i] = lerp(p['elX' + i], -1.3, tuck);
      }
    }
    const mt = o.mantle || 0;
    if (mt > 0) this.mk = mt;
    this.mw += ((mt > 0 ? 1 : 0) - this.mw) * (1 - Math.exp(-(mt > 0 ? 40 : 12) * dt));
    if (this.mw > 0.002) {
      let j = 1;
      while (j < MANTLE_KEYS.length - 1 && MANTLE_KEYS[j][0] < this.mk) j++;
      const [k0, a] = MANTLE_KEYS[j - 1], [k1, b] = MANTLE_KEYS[j], u = smooth(0, 1, (this.mk - k0) / (k1 - k0)), w = this.mw;
      const set = (key, v) => { p[key] = lerp(p[key], v, w); };
      for (const key of ['hipY', 'hipX', 'spX', 'hdX', 'thX0', 'kn0', 'ft0', 'thX1', 'kn1', 'ft1']) set(key, lerp(a[key], b[key], u));
      for (let i = 0; i < 2; i++) {
        set('shX' + i, lerp(a.shX, b.shX, u));
        set('shY' + i, 0);
        set('shZ' + i, (i ? 1 : -1) * 0.22);
        set('elX' + i, lerp(a.elX, b.elX, u));
        set('haX' + i, j === 2 ? 0.5 * Math.sin(Math.PI * u) : 0);
      }
    }
    const c = (o.crouch || 0) * (1 - (o.slide || 0)) * this.w.ground;
    if (c > 0.001) {
      p.hipY -= 0.42 * c;
      p.spX += 0.4 * c;
      p.hdX -= 0.3 * c;
      for (let i = 0; i < 2; i++) {
        p['thX' + i] -= 1.15 * c;
        p['kn' + i] += 1.9 * c;
        p['ft' + i] -= 0.75 * c;
        p['shX' + i] -= 0.3 * c;
        p['elX' + i] -= 0.4 * c;
      }
    }
    const sl = o.slide || 0;
    if (sl > 0.001) {
      const set = (k, v) => { p[k] = lerp(p[k], v, sl); };
      set('hipY', -0.6);
      set('hipX', -0.42);
      set('hipYaw', 0.25);
      set('hipRoll', 0);
      set('spX', 0.12);
      set('spY', -0.2);
      set('hdX', 0.32);
      set('thX0', -1.1);
      set('thZ0', -0.04);
      set('kn0', 0.08);
      set('ft0', 0.2);
      set('thX1', -0.15);
      set('thZ1', 0.12);
      set('kn1', 2.1);
      set('ft1', -0.4);
      set('shX0', -0.85);
      set('shY0', 0);
      set('shZ0', -0.35);
      set('elX0', -0.7);
      set('shX1', 0.55);
      set('shY1', 0);
      set('shZ1', 0.45);
      set('elX1', -0.1);
      set('haX1', 0.6);
    }
    this.groove?.(p);
    p.hipX += o.flip || 0;
    this.pose();
    if (cw > 0.001 && this.prop) this.place(cw);
  }

  place(cw) {
    const prop = this.prop, n = this.cw[0] + this.cw[1];
    this.body.updateMatrixWorld(true);
    prop.position.set(0, 0, 0);
    for (let i = 0; i < 2; i++) prop.position.addScaledVector(this.body.worldToLocal(this.hands[i].localToWorld(_v.set(0, -GRIP, 0.01))), this.cw[i] / n);
    prop.quaternion.copy(this.cq);
    prop.scale.setScalar(Math.max(0.01, smooth(0.05, 0.4, cw)));
  }

  pose() {
    const p = this.p;
    this.hips.position.set(0, HIP_Y + p.hipY, p.hipZ);
    this.hips.rotation.set(p.hipX, p.hipYaw, p.hipRoll);
    this.spine.rotation.set(p.spX, p.spY, p.spZ);
    this.chest.rotation.set(p.chX, p.chY, 0);
    this.head.rotation.set(p.hdX, p.hdY, p.hdZ);
    chestFrame(p);
    for (let i = 0; i < 2; i++) {
      this.legs[i].rotation.set(p['thX' + i], 0, p['thZ' + i]);
      this.shins[i].rotation.set(p['kn' + i], 0, 0);
      this.feet[i].rotation.set(p['ft' + i], 0, 0);
      this.arms[i].position.set((i ? 1 : -1) * this.dims.sh, SOCKET, 0).applyMatrix4(chestM);
      this.arms[i].quaternion.copy(chestQ).multiply(_q.setFromEuler(_e.set(p['shX' + i], p['shY' + i], p['shZ' + i])));
      this.uppers[i].rotation.set(p['up' + i], 0, 0);
      this.elbows[i].rotation.set(p['elX' + i], 0, p['elZ' + i]);
      this.hands[i].rotation.set(p['haX' + i], 0, p['haZ' + i]);
    }
  }
}

function tube(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true;
  return m;
}

export function makeBike() {
  const group = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: '#0055b7', roughness: 0.35, metalness: 0.5 });
  const tire = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: '#c9c9c9', roughness: 0.3, metalness: 0.8 });
  const seat = new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.8 });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const wheels = [];
  for (const z of [-0.52, 0.52]) {
    const w = new THREE.Group();
    w.position.set(0, 0.34, z);
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 8, 24).rotateY(Math.PI / 2), tire);
    t.castShadow = true;
    w.add(t);
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.6, 0.012), metal);
      spoke.rotation.x = (i / 4) * Math.PI;
      w.add(spoke);
    }
    group.add(w);
    wheels.push(w);
  }
  const R = V(0, 0.34, -0.52), F = V(0, 0.34, 0.52), BB = V(0, 0.32, -0.05), S = V(0, 0.9, -0.2), HT = V(0, 0.95, 0.38), HB = V(0, 0.7, 0.43);
  for (const [a, b] of [[BB, S], [S, HT], [BB, HB], [R, BB], [R, S], [HB, F], [HT, HB]]) group.add(tube(a, b, 0.025, frame));
  group.add(tube(HT, V(0, 1.06, 0.36), 0.02, metal));
  group.add(tube(V(-0.27, 1.06, 0.36), V(0.27, 1.06, 0.36), 0.018, metal));
  group.add(tube(S, V(0, 0.95, -0.21), 0.018, metal));
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.27), seat);
  saddle.position.set(0, 0.97, -0.22);
  saddle.castShadow = true;
  group.add(saddle);
  const crank = new THREE.Group();
  crank.position.copy(BIKE.bb);
  crank.rotation.x = Math.PI / 2;
  const crankParts = [[new THREE.CylinderGeometry(0.09, 0.09, 0.012, 14).rotateZ(Math.PI / 2).translate(-0.05, 0, 0), 0, '#ffffff']];
  for (const sx of [-1, 1]) crankParts.push([new THREE.BoxGeometry(0.02, BIKE.crank + 0.03, 0.03).translate(sx * 0.075, (sx * BIKE.crank) / 2, 0), 0, '#ffffff']);
  const arm = new THREE.Mesh(mergeParts(crankParts), metal);
  arm.castShadow = true;
  crank.add(arm);
  crank.userData.pedals = [];
  for (const sx of [-1, 1]) {
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.065), seat);
    pedal.position.set(sx * BIKE.pedalX, sx * BIKE.crank, 0);
    pedal.rotation.x = -crank.rotation.x;
    crank.add(pedal);
    crank.userData.pedals.push(pedal);
  }
  group.add(crank);
  group.userData.wheels = wheels;
  group.userData.crank = crank;
  return group;
}
