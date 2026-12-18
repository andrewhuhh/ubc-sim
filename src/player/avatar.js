import * as THREE from 'three';
import { PaintMarks, splitParts, rayParts } from '../render/bodypaint.js';
import { DEFAULT_LOOK, buildBody, nameSprite } from './look.js';
import { BONE_GROUP, mergeParts } from './garments.js';
import { avatarMaterial, tickWear } from '../render/wear.js';
import { kitShader } from '../render/avatarlight.js';
import { makeStudyProp } from './studyprop.js';
import { makeBenchProp } from './benchprops.js';
import { STANCE } from './posedata.js';
import { FACE, BLINK, EXPRESSION, FACE_MOVE } from './facedata.js';
import { EMOTE } from './emotedata.js';

const HM = new THREE.Matrix4();
const RIM = new THREE.Color();

const HIP_Y = 0.94, SPINE = 0.08, CHEST = 0.2, NECK = 0.27, HEAD = 0.08, SOCKET = 0.2;
const THIGH = 0.42, SHIN = 0.39, ANKLE = 0.07, UPPER = 0.28, FORE = 0.25, GRIP = 0.055;
const KICK_T = 0.4;
/**
 * A fight ball in the throwing hand (arm 0, the right): held low in front at `hold` with the off hand up at `guard`. A
 * throw or a swing runs its `keys` ([seconds, hand point], body space) from wherever the hand is, then eases back to
 * `hold` over `back` s; the ball leaves the hand `drop` s into a throw and is back in it when the motion ends.
 */
const BALL = {
  hold: new THREE.Vector3(-0.2, 1.3, 0.52), guard: new THREE.Vector3(0.2, 1.22, 0.34), r: 0.085, drop: 0.1,
  throw: { keys: [[0.07, new THREE.Vector3(-0.3, 1.78, -0.08)], [0.16, new THREE.Vector3(-0.1, 1.52, 0.62)]], back: 0.16, flick: 0.9 },
  swing: { keys: [[0.08, new THREE.Vector3(-0.22, 1.86, 0.2)], [0.17, new THREE.Vector3(-0.04, 1.18, 0.58)]], back: 0.2, flick: 0.5 },
};
const BALL_GEO = new THREE.IcosahedronGeometry(1, 1);
const _ballA = new THREE.Vector3();
/** A fist pump: two pumps of the first hand in `t` s with a small bounce. */
const CHEER = { t: 0.9, low: 1.68, high: 2.02, bounce: 0.06 };
const _pump = new THREE.Vector3();
const _emL = new THREE.Vector3(), _emR = new THREE.Vector3();
const STATES = ['ground', 'air', 'climb', 'ride', 'swim', 'sit', 'benchSit', 'stand', 'study', 'wallrun', 'ready', 'floorSit', 'lie'];
/** Emote timing: seconds to blend in and out, and the dance's beats per second. */
const EMOTE_FADE = 0.25, DANCE_BPS = 2;
const SIDE = ['thX', 'thY', 'thZ', 'kn', 'ft', 'shX', 'shY', 'shZ', 'up', 'elX', 'elZ', 'haX', 'haZ'];
const KEYS = ['hipY', 'hipZ', 'hipX', 'hipYaw', 'hipRoll', 'spX', 'spY', 'spZ', 'chX', 'chY', 'hdX', 'hdY', 'hdZ', ...SIDE.flatMap((k) => [k + 0, k + 1])];
/** Sitting cross-legged to study (player/studyprop.js sits in front): hip drop, thigh angles, and where the hands rest for the laptop keys or the book. */
export const STUDY_POSE = { hipY: -0.78, hipZ: -0.05, spX: 0.3, chX: 0.1, hdX: 0.42, thX: -2.85, thY: 0.95, thZ: 1.55, kn: 2.2, ft: 1.6, keys: [0.1, 0.24, 0.36], book: [0.13, 0.4, 0.36] };
/** Studying at a table (deskStudy): the hips on the chair and the feet's reach forward as a bench sit has them, spine, chest and head lean, the hands over the table ([x, y over the tabletop, z]) for the keys or the book, and how far in front of the root the prop lies. */
export const DESK_POSE = { hipY: -0.36, reach: 0.42, spX: 0.16, chX: 0.06, hdX: 0.38, keys: [0.1, 0.06, 0.3], book: [0.13, 0.07, 0.32], prop: 0.36 };
const HOLD = [new THREE.Vector3(-0.21, 1.3, 0.3), new THREE.Vector3(-0.19, 1.32, 0.54)];
const RIDER = new THREE.Vector3(0, 0.11, -0.2);
/** Stopped on a bike or scooter: seconds still before the left foot comes down, where it lands beside the root, and how far the body shifts over it. */
const FOOT = { delay: 0.4, x: 0.33, shift: 0.05 };
/** Away doze: how fast it eases in and out (per second), the breathing rate (radians per second), and the head bow, head tilt, spine and chest slump (radians). */
const DOZE = { ease: 2.5, breath: 1.6, head: 0.75, tilt: 0.14, spine: 0.16, chest: 0.14 };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
/**
 * A rod in hand, as `Avatar.angler` asks (activities/fishing/anglerpose.js): the right hand on the grip at `hand` by the
 * rod's tilt ([tilt, body point]), the rod turned as `rodQ` builds it, the left hand on the reel's handle (`reel` centre,
 * `arm` long, turning `spin` rad/s at full crank) or, winding up and throwing, on the `butt`. Inputs ease in at `ease`
 * per second; the pose itself blends in and out at `blend`.
 */
const ROD = {
  ease: 12, blend: 7, spin: 13, lean: 0.3, arm: 0.045,
  hand: [[-0.45, V3(-0.18, 1.6, 0.08)], [0.4, V3(-0.07, 1.24, 0.24)], [0.9, V3(-0.08, 1.14, 0.27)], [1.2, V3(-0.08, 1.12, 0.3)], [1.5, V3(-0.07, 1.24, 0.38)]],
  reel: V3(0.05, 0.06, 0.075), butt: V3(0, -0.3, 0),
};
const _rodQ = new THREE.Quaternion(), _rodM = new THREE.Matrix4(), _rodL = new THREE.Vector3(), _rodE = new THREE.Euler();
const rodQ = (tilt, roll, out) => out.setFromEuler(_rodE.set(tilt, roll, ROD.lean));
const CARRY = {
  read: { hands: [V3(-0.25, 1.2, 0.42), V3(0.01, 1.2, 0.42)], q: Q(-0.85, 0, 0), head: 0.35 },
  phone: { hands: [V3(-0.1, 1.22, 0.34), null], q: Q(-1, 0, 0), head: 0.3, tap: V3(-0.08, 1.283, 0.297), press: V3(0, -0.024, 0.038) },
  bag: { hands: [V3(-0.22, 1.02, 0.4), V3(0.22, 1.02, 0.4)], q: Q(0.45, 0, 0), head: 0.55 },
  phoneLand: { hands: [V3(-0.085, 1.5, 0.38), V3(0.085, 1.5, 0.38)], q: Q(-1.45, Math.PI / 2, 0), head: 0 },
  show: { hands: [V3(-0.14, 1.3, 0.4), null], q: Q(0, 0, 0), head: 0.15 },
  showTwo: { hands: [V3(-0.22, 1.26, 0.38), V3(0.22, 1.26, 0.38)], q: Q(0, 0, 0), head: 0.15 },
  dribble: { hands: [V3(-0.3, 0.98, 0.34), null], q: Q(0, 0, 0), head: 0.35 },
  lift: { hands: [V3(-0.3, 1.92, 0.16), null], q: Q(0, 0, 0), head: -0.3 },
  liftTwo: { hands: [V3(-0.24, 1.9, 0.16), V3(0.24, 1.9, 0.16)], q: Q(0, 0, 0), head: -0.3 },
  paint: { hands: [V3(-0.16, 1.3, 0.42), null], q: Q(-0.35, 0, 0), head: 0.05, stroke: V3(0, 0.4, 0.06) },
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

const TURN = Math.PI * 2;
const SPIN = { flip: 12.5, roll: 10.5 };
const FLIPS = [3, 2, 1.5, 1.5];
const FIDGETS = ['shift', 'look', 'stretch', 'watch', 'tap', 'collar'];
const BENCH = ['book', 'cross', 'phone', 'cup'];

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const blank = () => Object.fromEntries(KEYS.map((k) => [k, 0]));

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _tap = new THREE.Vector3(), _foot = new THREE.Vector3(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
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
    this.kickT = 9;
    this.ballMove = null;
    this.ballT = 9;
    this.ballW = 0;
    this.ballFrom = BALL.hold.clone();
    this.ballAt = BALL.hold.clone();
    this.cheerT = 9;
    this.em = null;
    this.wv = 0;
    this.dozeW = 0;
    this.face = { ...EXPRESSION.rest };
    /** Whether the eyes blink; a still (a portrait, a Photobooth card) turns it off. */
    this.blink = true;
    this.blinkT = 0.5 + Math.random() * 3;
    this.carryPose = null;
    this.carryW = 0;
    this.carryAt = new THREE.Vector3();
    this.ct = [new THREE.Vector3(), new THREE.Vector3()];
    this.cw = [0, 0];
    this.cq = new THREE.Quaternion();
    this.prop = null;
    this.benchIndex = Math.floor(Math.random() * BENCH.length);
    this.benchTime = 0;
    this.benchWeight = 0;
    this.benchProps = {};
    this.crank = Math.PI / 2;
    this.pw = 0;
    this.stillT = 0;
    this.footDown = 0;
    this.floorAt = null;
    this.acc = 0;
    this.lastSpeed = 0;
    this.groove = null;
    this.lipW = 0;
    this.mw = 0;
    this.mk = 0;
    this.yaw = null;
    this.turn = 0;
    this.lean = 0;
    this.go = 0;
    this.brake = 0;
    this.airT = 0;
    this.lead = 0;
    this.hop = 0;
    this.hopW = 0;
    this.takeoff = 0;
    this.heavy = 0;
    this.idle = { t: 0, next: 4 + Math.random() * 4, kind: null, k: 0, dur: 0, side: 1 };
    this.trick = null;
    this.style = 0;
    this.ropeW = 0;
    this.act = 0;
    this.fx = { act: 0, t: 9, flip: 0, tuck: 0, mk: 0, trick: null };
    this.angler = { on: false, fp: false, tilt: 0.9, roll: 0, wind: 0, fling: 0, crank: 0, strain: 0, side: 0 };
    this.rodW = 0;
    this.rodIn = { wind: 0, fling: 0, crank: 0, strain: 0, side: 0 };
    this.reelA = 0;
    this.rodM = new THREE.Matrix4();
    this.setLook(look);
  }

  paint(rest, color, size = 1, life) {
    this.marks.add(rest, color, size, life);
  }

  ray(a, b) {
    const m = this.mesh, sk = m.skeleton, geo = m.geometry;
    if (this.hitGeo !== geo) {
      const si = geo.attributes.skinIndex;
      this.hitGeo = geo;
      this.hitParts = splitParts(geo, (v) => si.getX(v));
    }
    return rayParts(this.hitParts, (p) => HM.multiplyMatrices(m.matrixWorld, m.bindMatrixInverse).multiply(sk.bones[p.key].matrixWorld).multiply(sk.boneInverses[p.key]).multiply(m.bindMatrix), (p) => BONE_GROUP[p.key] ?? BONE_GROUP[4], a, b);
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
    const face = ([x, y, z], sx = 1) => bone(this.head, sx * x, y - (HIP_Y + SPINE + CHEST + NECK + HEAD), z);
    this.eyes = face(FACE.eyes);
    this.brows = [face(FACE.brow.at, -1), face(FACE.brow.at)];
    this.mouth = face(FACE.mouth.at);
    this.browY = this.brows[0].position.y;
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

  setLook(look) {
    this.look = { ...DEFAULT_LOOK, ...look };
    const L = this.look;
    this.mesh?.geometry.dispose();
    this.pack?.geometry.dispose();
    this.body.clear();
    this.rig(L.build === 'slim');
    this.marks ??= new PaintMarks(6);
    this.marks.clear();
    this.paintUniforms ??= { uBodyPaint: { value: new Float32Array(96) }, uBodyPaintN: { value: 0 }, uBodyHide: { value: 0 }, uBodyShow: { value: 1 }, uFightRim: { value: new THREE.Vector4() } };
    const built = buildBody(this, L);
    this.packGeo = built.pack;
    this.material ??= kitShader(avatarMaterial(this.paintUniforms));
    this.mesh = new THREE.SkinnedMesh(built.geo, this.material);
    this.mesh.onBeforeRender = () => {
      tickWear();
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

  hide(mask) {
    this.paintUniforms.uBodyHide.value = mask;
    this.faceOff = (mask & 1) === 1;
  }

  /** Dithers the whole body out in the colour pass (0 hidden, 1 whole), for the first-person body through flips; the shadow stays. */
  show(a) {
    this.paintUniforms.uBodyShow.value = a;
  }

  fade(a) {
    const m = this.mesh.material;
    this.body.visible = a > 0;
    m.opacity = a;
    if (m.transparent === a < 1) return;
    m.transparent = a < 1;
    m.needsUpdate = true;
  }

  wearPack(on) {
    if (this.pack) this.pack.visible = on;
  }

  wave() {
    this.waveT = 0;
  }

  /**
   * Fight ball in hand: `mat` shows a ball of radius BALL.r in the right hand and blends in the ready hold (null puts
   * both away). `full` false keeps the hold but leaves the hand empty (no charge ready).
   */
  holdBall(mat, full = true) {
    this.ballOn = !!mat;
    if (mat && !this.ballMesh) {
      this.ballMesh = new THREE.Mesh(BALL_GEO, mat);
      this.ballMesh.scale.setScalar(BALL.r);
      this.ballMesh.castShadow = true;
    }
    if (this.ballMesh) {
      this.ballMesh.material = mat || this.ballMesh.material;
      this.ballFull = this.ballOn && full;
    }
  }

  /** One fight move of the right arm, `throw` or `swing` (BALL), restarted from wherever the hand is. */
  throwBall(kind = 'throw') {
    this.ballMove = BALL[kind];
    this.ballT = 0;
    this.ballFrom.copy(this.ballAt);
    this.cheerT = 9;
  }

  /** Where the right hand is in a fight move `u` s in, into `out`; null once the move is over. */
  ballPoint(u, out) {
    const M = this.ballMove;
    if (!M) return null;
    let t0 = 0, a = this.ballFrom;
    for (const [t, b] of M.keys) {
      if (u < t) return out.lerpVectors(a, b, smooth(t0, t, u));
      t0 = t;
      a = b;
    }
    if (u >= t0 + M.back) return null;
    return out.lerpVectors(a, BALL.hold, smooth(t0, t0 + M.back, u));
  }

  /** A short fist pump. */
  cheer() {
    this.cheerT = 0;
  }

  /** Plays an emote from player/emotedata.js by id; a held one (the floor sit) is a movement state instead. */
  emote(id) {
    const e = EMOTE[id];
    if (!e || e.hold) return;
    if (e.anim === 'wave') return this.wave();
    this.em = { anim: e.anim, t: 0, dur: e.dur, still: !!e.still };
  }

  /** Swings the right leg through a kick. */
  kick() {
    this.kickT = 0;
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
    const a = smooth(0.15, 1.6, speed), j = smooth(2.2, 4.2, speed), r = smooth(6, 10, speed), still = 1 - a, t = this.t, ph = this.phase;
    const gait = (w, jog, sprint) => lerp(lerp(w, jog, j), sprint, r);
    const amp = gait(0.5, 0.62, 0.85), knee = gait(0.75, 1.35, 1.75), bob = gait(0.045, 0.07, 0.085), arm = gait(0.45, 0.6, 0.9), elb = gait(0.3, 1.15, 1.5);
    const wave = Math.abs(Math.cos(ph)) - 0.63;
    s.hipY = a * bob * lerp(wave, -wave, j) - 0.03 * j - 0.03 * r;
    s.hipYaw = Math.sin(ph) * gait(0.1, 0.12, 0.15) * a;
    s.hipRoll = still * Math.sin(t * 0.45) * 0.03 + a * (1 - j) * 0.04 * Math.cos(ph);
    s.spX = gait(0.04, 0.12, 0.26) * a;
    s.spY = -Math.sin(ph) * gait(0.15, 0.18, 0.23) * a;
    s.chX = Math.sin(t * (1.7 + 1.5 * j)) * (0.02 + 0.015 * j);
    s.hdX = -s.spX * 0.7;
    s.hdY = still * Math.sin(t * 0.29) * Math.sin(t * 0.13) * 0.5;
    for (let i = 0; i < 2; i++) {
      const q = ph + i * Math.PI, sw = Math.sin(q), sx = i ? 1 : -1;
      const swing = Math.pow(Math.max(0, this.dir * Math.cos(q)), 1.5);
      const th = -sw * amp * a - 0.1 * r;
      const kn = a * (0.08 + 0.2 * j + knee * swing) + still * 0.05;
      s['thX' + i] = th;
      s['thZ' + i] = sx * 0.03 * still;
      s['kn' + i] = kn;
      s['ft' + i] = -(th + kn) * 0.8 - 0.22 * a * sw * (1 - swing);
      s['shX' + i] = sw * arm * a;
      s['shZ' + i] = sx * (0.07 + 0.08 * j + 0.04 * r + 0.02 * still * Math.sin(t * 1.7));
      s['elX' + i] = -(0.15 + elb * a + 0.3 * a * Math.max(0, -sw));
      s['haX' + i] = -0.1;
    }
  }

  air(s) {
    const up = smooth(-4, 1.5, this.vy), t = this.t, hop = this.hopW, fall = smooth(-10, -20, this.vy) * smooth(0.6, 1.2, this.airT);
    s.spX = lerp(lerp(-0.05, 0.12, up), 0.2 * up, hop);
    s.hdX = lerp(0.12, -0.05, up);
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, lead = i === this.lead, o = i * Math.PI;
      const th = lerp(lerp(lead ? -0.35 : 0.12, lead ? -1.0 : 0.2, up), lerp(-0.25, -1.1, up), hop);
      const kn = lerp(lerp(lead ? 0.45 : 0.25, lead ? 1.45 : 0.55, up), lerp(0.4, 1.6, up), hop);
      s['thX' + i] = lerp(th, -0.55 + 0.45 * Math.sin(t * 6 + o), fall);
      s['thZ' + i] = sx * 0.06;
      s['kn' + i] = lerp(kn, 0.9 + 0.4 * Math.cos(t * 6 + o), fall);
      s['ft' + i] = -(s['thX' + i] + s['kn' + i]) * 0.5;
      s['shX' + i] = lerp(lerp(-0.25 + 0.2 * Math.sin(t * 8 + o), -0.7, up), lerp(-0.4, -2.2, up), hop);
      s['shZ' + i] = sx * lerp(lerp(1.2, 0.3, up), lerp(0.5, 0.25, up), hop);
      s['elX' + i] = lerp(-0.35, -0.8, up);
      s['shX' + i] = lerp(s['shX' + i], -1.6 + 1.1 * Math.sin(t * 7 + o), fall);
      s['shZ' + i] = lerp(s['shZ' + i], sx * (1.1 + 0.3 * Math.sin(t * 5 + i)), fall);
      s['elX' + i] = lerp(s['elX' + i], -0.5, fall);
    }
    s.spX = lerp(s.spX, -0.1, fall);
    s.hdX = lerp(s.hdX, 0.25, fall);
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

  /** Running along a wall: `o.wall` is 1 with the wall on the right, -1 on the left; `o.wallUp` how steeply the run climbs. */
  wallrun(s, speed, o) {
    const side = o.wall < 0 ? -1 : 1, hand = side > 0 ? 0 : 1, run = smooth(1, 6, speed), ph = this.phase, up = o.wallUp || 0;
    s.hipY = -0.05 + 0.04 * Math.abs(Math.cos(ph)) * run;
    s.hipX = 0.1 - 0.35 * up;
    s.hipRoll = -side * 0.28;
    s.spX = 0.16;
    s.spZ = side * 0.16;
    s.hdY = -side * 0.2;
    s.hdZ = side * 0.12;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, q = ph + i * Math.PI, sw = Math.sin(q), swing = Math.pow(Math.max(0, Math.cos(q)), 1.5);
      const th = -sw * 0.8 * run - 0.2, kn = 0.3 + 1.5 * swing * run;
      s['thX' + i] = th;
      s['thZ' + i] = -side * 0.3;
      s['kn' + i] = kn;
      s['ft' + i] = -(th + kn) * 0.8;
      if (i === hand) {
        s['shX' + i] = -0.55 + 0.08 * Math.sin(ph * 0.5);
        s['shZ' + i] = sx * 1.45;
        s['elX' + i] = -0.25;
        s['haX' + i] = -0.4;
      } else {
        s['shX' + i] = sw * 0.9 * run;
        s['shZ' + i] = sx * 0.25;
        s['elX' + i] = -1.3;
      }
    }
  }

  swim(s, speed, o) {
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
    if (o.dive > 0) this.diving(s, o.dive);
  }

  /** Under the sea (o.dive, player/divedata.js diveWeight): the body lies along the stroke, pitched head down sinking and head up rising (vy). */
  diving(s, u) {
    const down = smooth(0.2, 1.8, -this.vy), up = smooth(0.2, 1.8, this.vy), ph = this.phase;
    s.hipY = lerp(s.hipY, 0.1, u);
    s.hipX = lerp(s.hipX, 1.45 + 0.6 * down - 0.85 * up, u);
    s.hdX = lerp(s.hdX, -0.9 + 0.35 * down, u);
    s.hipYaw *= 1 - 0.6 * u;
    for (let i = 0; i < 2; i++) {
      const o = i * Math.PI, sx = i ? 1 : -1;
      s['thX' + i] = lerp(s['thX' + i], 0.3 * Math.sin(ph * 2.2 + o), u);
      s['kn' + i] = lerp(s['kn' + i], 0.25 + 0.3 * Math.max(0, Math.sin(ph * 2.2 + o + 1)), u);
      s['shX' + i] = lerp(s['shX' + i], -2.6 - 0.35 * down + 0.5 * Math.sin(ph * 1.1), u);
      s['shZ' + i] = lerp(s['shZ' + i], sx * (0.25 + 0.35 * Math.max(0, Math.sin(ph * 1.1))), u);
      s['elX' + i] = lerp(s['elX' + i], -0.25 - 0.45 * Math.max(0, Math.sin(ph * 1.1 + 1)), u);
    }
  }

  /**
   * Sitting. In a vehicle, `o.floor` (m above the root) puts the feet on its floor, the legs stretching forward the
   * closer it is to the seat, and `o.lean` (rad) reclines the back under a low roof.
   */
  sit(s, speed, o) {
    this.seatLegs(s, o);
    if (o?.craft) this.craftSit(s, o.craft);
  }

  seatLegs(s, o) {
    const lean = o?.lean || 0;
    s.hipY = -0.47;
    s.hipZ = -0.04;
    s.spX = -0.06 - lean;
    s.hdX = 0.06 + lean * 0.8;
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
    if (o?.floor == null) return;
    const dy = Math.max(0.05, HIP_Y + s.hipY - 0.06 - o.floor - ANKLE), reach = Math.sqrt(Math.max(0.0025, (0.58 + (0.45 - dy) * 0.4) ** 2 - dy * dy));
    const [inner, bend] = twoBone(Math.hypot(dy, reach), THIGH, SHIN);
    for (let i = 0; i < 2; i++) {
      s['thX' + i] = -(Math.atan2(reach, dy) + inner);
      s['kn' + i] = bend;
      s['ft' + i] = -(s['thX' + i] + bend);
    }
  }

  /**
   * An aircraft seat's posture over the sitting pose (player/craftpose.js craftSit): hands and feet reach targets in the
   * root's space (null leaves a limb on the seated pose), the spine bends, turns and banks, and the head looks and tilts.
   */
  craftSit(s, c) {
    s.spX += c.bend || 0;
    s.spY = c.turn || 0;
    s.spZ = c.bank || 0;
    s.hdZ = c.tilt || 0;
    if (c.look != null) s.hdY = c.look;
    s.hdX += c.nod || 0;
    for (let i = 0; i < 2; i++) if (c.feet?.[i]) this.legTo(s, i, c.feet[i], 1);
    chestFrame(s);
    for (let i = 0; i < 2; i++) {
      if (!c.hands?.[i]) continue;
      reachArm(s, i, c.hands[i], this.dims.sh);
      s['haX' + i] = c.wrist?.[i] ?? 0.2;
    }
  }

  benchSit(s) {
    const t = this.benchTime, kind = BENCH[this.benchIndex], w = this.benchWeight;
    const cross = kind === 'cross' ? w : 0;
    const sip = kind === 'cup' ? smooth(4.8, 5.9, t) * (1 - smooth(6.6, 7.8, t)) : 0;
    s.hipY = -0.36;
    s.hipZ = -0.04;
    s.spX = 0.09 + 0.08 * w - 0.22 * cross;
    s.chX = Math.sin(this.t * 1.6) * 0.018;
    s.hdY = Math.sin(this.t * 0.35) * (0.28 * (1 - w) + 0.04);
    s.hdX = -0.06 + (kind === 'book' ? 0.52 : kind === 'phone' ? 0.38 : 0.04) * w;
    chestFrame(s);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, reach = i ? 0.46 : 0.38;
      const dy = HIP_Y + s.hipY - 0.06 - ANKLE;
      const [inner, bend] = twoBone(Math.hypot(dy, reach), THIGH, SHIN);
      const thigh = -(Math.atan2(reach, dy) + inner), lift = i ? cross : 0;
      s['thX' + i] = lerp(thigh, -3.03, lift);
      s['thY' + i] = 1.055 * lift;
      s['thZ' + i] = lerp(side * 0.07, 1.205, lift);
      s['kn' + i] = lerp(bend, 1.87, lift);
      s['ft' + i] = lerp(-thigh - bend, 0.5, lift);

      let x = side * 0.15, y = 0.635, z = i ? 0.28 : 0.34;
      if (kind === 'book') {
        x = lerp(x, side * 0.139, w);
        y += 0.205 * w;
        z = lerp(z, 0.34, w);
      } else if (!i && (kind === 'phone' || kind === 'cup')) {
        x = lerp(x, kind === 'phone' ? -0.075 : -0.16 + 0.11 * sip, w);
        y += (kind === 'phone' ? 0.36 : 0.15 + 0.42 * sip) * w;
        z = lerp(z, 0.33 - 0.12 * sip, w);
      } else if (i && cross) {
        x += 0.09 * cross;
        y += 0.085 * cross;
      }
      reachArm(s, i, _v.set(x, y, z), this.dims.sh);
    }
    if (this.benchProp) this.benchProp.rotation.x = -0.55 * sip;
  }

  study(s) {
    if (this.studyDesk != null) return this.deskStudy(s);
    const book = this.studyKind === 'book';
    s.hipY = STUDY_POSE.hipY;
    s.hipZ = STUDY_POSE.hipZ;
    s.spX = STUDY_POSE.spX + Math.sin(this.t * 0.4) * 0.015;
    s.chX = STUDY_POSE.chX;
    s.hdX = STUDY_POSE.hdX + Math.sin(this.t * 0.23) * Math.sin(this.t * 0.11) * 0.06;
    s.hdY = Math.sin(this.t * 0.19) * Math.sin(this.t * 0.07) * 0.12;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      s['thX' + i] = STUDY_POSE.thX;
      s['thY' + i] = sx * STUDY_POSE.thY;
      s['thZ' + i] = sx * STUDY_POSE.thZ;
      s['kn' + i] = STUDY_POSE.kn + (i ? 0.08 : 0);
      s['ft' + i] = STUDY_POSE.ft;
    }
    chestFrame(s);
    const tap = book ? 0 : Math.max(0, Math.sin(this.t * 9)) * 0.012;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, H = book ? STUDY_POSE.book : STUDY_POSE.keys;
      reachArm(s, i, _v.set(sx * H[0], H[1] + (i ? tap : Math.max(0, Math.sin(this.t * 9 + 2)) * 0.012 * (book ? 0 : 1)), H[2]), this.dims.sh);
      s['haX' + i] = book ? -0.4 : 0.2;
    }
  }

  /** Studying in a chair at a table (studyDesk: the tabletop's height over the root): seated legs, leaning in, hands on the keys or the book's pages on the table. */
  deskStudy(s) {
    const book = this.studyKind === 'book', y = this.studyDesk;
    this.sit(s, 0);
    s.hipY = DESK_POSE.hipY;
    const dy = HIP_Y + s.hipY - 0.06 - ANKLE, [inner, bend] = twoBone(Math.hypot(dy, DESK_POSE.reach), THIGH, SHIN);
    for (let i = 0; i < 2; i++) {
      s['thX' + i] = -(Math.atan2(DESK_POSE.reach, dy) + inner);
      s['kn' + i] = bend;
      s['ft' + i] = -(s['thX' + i] + bend);
    }
    s.spX = DESK_POSE.spX + Math.sin(this.t * 0.4) * 0.012;
    s.chX = DESK_POSE.chX;
    s.hdX = DESK_POSE.hdX + Math.sin(this.t * 0.23) * Math.sin(this.t * 0.11) * 0.05;
    s.hdY = Math.sin(this.t * 0.19) * Math.sin(this.t * 0.07) * 0.1;
    chestFrame(s);
    const H = book ? DESK_POSE.book : DESK_POSE.keys;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, tap = book ? 0 : Math.max(0, Math.sin(this.t * 9 + (i ? 0 : 2))) * 0.012;
      reachArm(s, i, _v.set(sx * H[0], y + H[1] + tap, H[2]), this.dims.sh);
      s['haX' + i] = book ? -0.4 : 0.2;
    }
  }

  /**
   * Shows a laptop or a book while studying, or hides it (null): in front of the crossed legs, or with `desk` (the
   * tabletop's height over the root) flat on the table.
   */
  studyProp(kind, desk = null) {
    if (this.studyKind === kind && this.studyDesk === desk) return;
    this.studyKind = kind;
    this.studyDesk = kind ? desk : null;
    this.studyMesh?.removeFromParent();
    this.studyMesh = kind ? makeStudyProp(kind) : null;
    if (!this.studyMesh) return;
    if (desk != null) {
      this.studyMesh.position.set(0, desk + (kind === 'book' ? 0.025 : 0.008), DESK_POSE.prop);
      this.studyMesh.rotation.x = kind === 'book' ? 0.12 : 0;
    }
    this.root.add(this.studyMesh);
  }

  /** Sitting cross-legged on the ground, leaning back a little with the hands on the knees and looking around. */
  floorSit(s) {
    s.hipY = STUDY_POSE.hipY;
    s.hipZ = STUDY_POSE.hipZ;
    s.spX = -0.1 + Math.sin(this.t * 0.4) * 0.015;
    s.hdX = 0.08;
    s.hdY = Math.sin(this.t * 0.31) * Math.sin(this.t * 0.17) * 0.5;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      s['thX' + i] = STUDY_POSE.thX;
      s['thY' + i] = sx * STUDY_POSE.thY;
      s['thZ' + i] = sx * STUDY_POSE.thZ;
      s['kn' + i] = STUDY_POSE.kn + (i ? 0.08 : 0);
      s['ft' + i] = STUDY_POSE.ft;
    }
    chestFrame(s);
    for (let i = 0; i < 2; i++) {
      reachArm(s, i, _v.set((i ? 1 : -1) * 0.3, 0.24, 0.2), this.dims.sh);
      s['haX' + i] = 0.5;
    }
  }

  /** Lays an emote over the pose at weight w: arm targets are in the avatar's frame, metres from the ground. */
  emotePose(p, s, em, w) {
    const t = em.t;
    const arms = (l, r, ha) => {
      chestFrame(p);
      for (let i = 0; i < 2; i++) {
        const at = i ? r : l;
        if (!at) continue;
        reachArm(s, i, at, this.dims.sh);
        for (const key of ['shX', 'shY', 'shZ', 'up', 'elX', 'elZ']) p[key + i] = lerp(p[key + i], s[key + i], w);
        p['haX' + i] = lerp(p['haX' + i], ha, w);
        p['haZ' + i] = lerp(p['haZ' + i], 0, w);
      }
    };
    if (em.anim === 'cheer') {
      const pump = Math.abs(Math.sin(t * 7));
      p.hipY += 0.05 * pump * w;
      p.hdX = lerp(p.hdX, -0.25, w);
      arms(_emL.set(-0.4, 2 + 0.06 * pump, 0.1), _emR.set(0.4, 2 + 0.06 * pump, 0.1), 0);
    } else if (em.anim === 'dance') {
      const beat = t * DANCE_BPS * Math.PI, sway = Math.sin(beat), bob = 0.5 + 0.5 * Math.cos(beat * 2);
      p.hipY -= 0.06 * bob * w;
      p.hipRoll += 0.1 * sway * w;
      p.hipYaw += 0.15 * sway * w;
      p.spZ -= 0.12 * sway * w;
      p.hdX += 0.1 * bob * w;
      p.hdZ += 0.1 * sway * w;
      for (let i = 0; i < 2; i++) {
        p['thX' + i] -= 0.2 * bob * w;
        p['kn' + i] += 0.4 * bob * w;
        p['ft' + i] -= 0.2 * bob * w;
      }
      arms(_emL.set(-0.3, 1.25 + 0.4 * Math.max(0, sway), 0.32), _emR.set(0.3, 1.25 + 0.4 * Math.max(0, -sway), 0.32), 0.3);
    } else if (em.anim === 'shrug') {
      p.hdZ += 0.18 * w;
      p.hdX -= 0.06 * w;
      p.spX -= 0.05 * w;
      arms(_emL.set(-0.44, 1.12, 0.26), _emR.set(0.44, 1.12, 0.26), -0.6);
    } else if (em.anim === 'point') {
      p.spX += 0.05 * w;
      p.hdX = lerp(p.hdX, -0.05, w);
      arms(_emL.set(-0.16, 1.5, 0.56), null, 0);
    }
  }

  stand(s) {
    const w = this.footDown;
    s.hipY = -0.03 - 0.14 * w;
    s.spX = 0.12;
    s.spZ = 0.08 * w;
    s.hdX = -0.12;
    s.hdY = Math.sin(this.t * 0.31) * Math.sin(this.t * 0.17) * 0.25;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      s['thX' + i] = i ? 0.12 : -0.22;
      s['thZ' + i] = sx * 0.05;
      s['kn' + i] = i ? 0.22 : 0.12;
      s['ft' + i] = i ? -0.3 : 0.1;
    }
    if (w > 0.002) {
      this.legTo(s, 0, _v.set(-this.dims.hip, ANKLE, 0.02), w);
      this.plant(s, w, 0.08);
    }
    chestFrame(s);
    for (let i = 0; i < 2; i++) {
      reachArm(s, i, _v.set((i ? 1 : -1) * 0.24 - this.body.position.x, 0.88, 0.37), this.dims.sh);
      s['haX' + i] = 0.25;
    }
  }

  /** Lying on the back (the root laid flat by world/furniture.js Seats): legs out, one knee up a little, arms loose at the sides, breathing. */
  lie(s) {
    const br = Math.sin(this.t * 1.3);
    s.hipY = 0;
    s.spX = 0.02 * br;
    s.chX = 0.015 * br;
    s.hdX = 0.18;
    s.hdY = Math.sin(this.t * 0.21) * Math.sin(this.t * 0.09) * 0.2;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      s['thX' + i] = i ? -0.35 : -0.04;
      s['thZ' + i] = sx * 0.06;
      s['kn' + i] = i ? 0.7 : 0.06;
      s['ft' + i] = i ? -0.25 : 0.35;
      s['shX' + i] = 0.05;
      s['shZ' + i] = sx * 0.16;
      s['elX' + i] = -0.25;
      s['haX' + i] = 0;
    }
  }

  /** A runner's set position for a race countdown: leaning forward, the left foot ahead, the arms cocked. */
  ready(s) {
    s.hipY = -0.14;
    s.spX = 0.5;
    s.hdX = -0.32;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, th = i ? 0.45 : -0.55, kn = i ? 0.35 : 0.85;
      s['thX' + i] = th;
      s['thZ' + i] = sx * 0.04;
      s['kn' + i] = kn;
      s['ft' + i] = -(th + kn) * 0.8;
      s['shX' + i] = i ? -0.8 : 0.7;
      s['shZ' + i] = sx * 0.1;
      s['elX' + i] = i ? -1.5 : -1.4;
      s['haX' + i] = -0.1;
    }
  }

  ride(s, speed, o) {
    const off = o.bike && this.root.parent === o.bike ? this.root.position : RIDER;
    const lean = o.lean || 0, w = this.footDown, shift = this.body.position.x;
    s.hipY = 0.045 - 0.17 * w;
    s.hipZ = -0.04 + 0.06 * w;
    s.hipRoll = 0.035 * Math.sin(this.crank) * this.pw;
    s.spX = 0.36 + 0.06 * smooth(8, 16, speed) - 0.1 * w;
    s.spZ = lean * 0.6 + 0.12 * w;
    s.chX = 0.1;
    s.hdX = -0.45 + 0.12 * w;
    s.hdZ = -lean * 0.9 + 0.05 * w;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, c = this.crank + i * Math.PI;
      _v.set(sx * BIKE.pedalX, BIKE.bb.y - BIKE.crank * Math.cos(c) + 0.075, BIKE.bb.z - BIKE.crank * Math.sin(c) - 0.08).sub(off);
      const dx = _v.x - sx * this.dims.hip - shift, dy = _v.y - (HIP_Y + s.hipY - 0.06), dz = _v.z - s.hipZ;
      const [inner, bend] = twoBone(Math.hypot(dy, dz), THIGH, SHIN);
      s['thX' + i] = -(Math.atan2(dz, -dy) + inner);
      s['thZ' + i] = Math.atan2(dx, -dy);
      s['kn' + i] = bend;
      s['ft' + i] = -(s['thX' + i] + bend) + 0.15;
    }
    this.plant(s, w, 0.16);
    chestFrame(s);
    for (let i = 0; i < 2; i++) {
      reachArm(s, i, _v.set((i ? 1 : -1) * BIKE.grip.x - shift, BIKE.grip.y, BIKE.grip.z).sub(off), this.dims.sh);
      s['haX' + i] = 0.25;
    }
  }

  /** Bends leg i so its ankle reaches t (the root's space), w of the way from the pose's own leg; past full reach the toes point down. */
  legTo(s, i, t, w) {
    const dx = t.x - (i ? 1 : -1) * this.dims.hip - this.body.position.x, dy = t.y - (HIP_Y + s.hipY - 0.06), dz = t.z - s.hipZ;
    const d = Math.hypot(dx, dy, dz), [inner, bend] = twoBone(d, THIGH, SHIN);
    const thX = -(Math.atan2(dz, Math.hypot(dx, dy)) + inner), toe = Math.min(0.6, Math.max(0, d - THIGH - SHIN) * 6);
    s['thX' + i] = lerp(s['thX' + i], thX, w);
    s['thY' + i] = lerp(s['thY' + i], 0, w);
    s['thZ' + i] = lerp(s['thZ' + i], Math.atan2(dx, -dy), w);
    s['kn' + i] = lerp(s['kn' + i], bend, w);
    s['ft' + i] = lerp(s['ft' + i], toe - thX - bend, w);
  }

  /** Puts the left foot on the ground beside the vehicle, z ahead of the hips; this.floorAt(x, z, y) gives the height under it, held near the root. */
  plant(s, w, z) {
    if (w < 0.002) return;
    this.root.updateWorldMatrix(true, false);
    _foot.set(FOOT.x, 0, s.hipZ + z).applyMatrix4(this.root.matrixWorld);
    const top = _foot.y, g = this.floorAt?.(_foot.x, _foot.z, top);
    _foot.y = (g == null ? top - 0.12 : Math.max(top - 0.5, Math.min(top + 0.15, g))) + ANKLE;
    this.legTo(s, 1, this.root.worldToLocal(_foot), w);
  }

  /** Records the pose a fixed physics step left the body in; `draw` animates it once a frame. */
  queue(mode, speed = 0, o = {}) {
    this.last = this.queued;
    this.queued = [mode, speed, o];
  }

  /** Animates the queued pose, its numbers blended `alpha` of the way from the step before (as the root is). */
  draw(dt, alpha = 1) {
    const [mode, speed, o] = this.queued, p = this.last;
    if (!p || p[0] !== mode) return this.animate(dt, mode, speed, o);
    const b = { ...o };
    for (const k in o) if (typeof o[k] === 'number' && typeof p[2][k] === 'number') b[k] = p[2][k] + (o[k] - p[2][k]) * alpha;
    this.animate(dt, mode, p[1] + (speed - p[1]) * alpha, b);
  }

  animate(dt, mode, speed = 0, o = {}) {
    this.t += dt;
    const st = mode === 'sit' && o.bench ? 'benchSit' : STATES.includes(mode) ? mode : 'ground';
    const benchIdle = st === 'benchSit' && !o.hold && !o.doze && !this.carryW && this.waveT >= 1.8;
    if (benchIdle) {
      this.benchTime += dt;
      if (this.benchTime >= 12) {
        this.benchIndex = (this.benchIndex + Math.floor(this.benchTime / 12)) % BENCH.length;
        this.benchTime %= 12;
      }
    } else if (st === 'benchSit' || this.w.benchSit < 0.002) {
      if (this.benchTime) this.benchIndex = (this.benchIndex + 1) % BENCH.length;
      this.benchTime = 0;
    }
    this.benchWeight = smooth(2, 3.2, this.benchTime) * (1 - smooth(10, 11.4, this.benchTime));
    const kind = BENCH[this.benchIndex];
    const item = benchIdle && this.benchWeight > 0.02 && kind !== 'cross' ? (this.benchProps[kind] ??= makeBenchProp(kind)) : null;
    if (item !== this.benchProp) this.benchProp?.removeFromParent();
    this.benchProp = item;
    if (item && item.parent !== this.body) this.body.add(item);
    if (this.prev === 'air' && st === 'ground' && this.vy < -3.5) {
      this.land = Math.min(1, (-this.vy - 2.5) / 9);
      this.heavy = smooth(13, 20, -this.vy);
    }
    if (this.prev === 'ground' && st === 'air' && (o.vy ?? 0) > 2) {
      this.takeoff = 1;
      this.lead = Math.sin(this.phase) > 0 ? 1 : 0;
      this.hop = speed < 1.5 ? 1 : 0;
    }
    this.airT = st === 'air' ? this.airT + dt : 0;
    this.prev = st;
    this.vy = o.vy ?? 0;
    this.land *= Math.exp(-(6 - 3 * this.heavy) * dt);
    this.takeoff *= Math.exp(-9 * dt);
    this.hopW += ((this.hop || 0) - this.hopW) * (1 - Math.exp(-10 * dt));
    this.waveT += dt;
    this.wv += ((this.waveT < 1.8 ? 1 : 0) - this.wv) * (1 - Math.exp(-12 * dt));
    this.kickT += dt;
    this.ballT += dt;
    this.ballW += ((this.ballOn ? 1 : 0) - this.ballW) * (1 - Math.exp(-10 * dt));
    this.cheerT += dt;

    if (o.vel && st === 'ground' && speed > 0.3) {
      const h = this.root.rotation.y;
      this.dir = o.vel.x * Math.sin(h) + o.vel.z * Math.cos(h) < -0.35 * speed ? -1 : 1;
    } else if (st !== 'ground') {
      this.dir = 1;
    }
    if (st === 'ground') {
      const j = smooth(2.2, 4.2, speed), r = smooth(6, 10, speed), stride = 1.62 * Math.sin(lerp(lerp(0.5, 0.62, j), 0.85, r)) * (1 + 0.8 * j + 0.6 * r);
      this.phase += dt * Math.min(15, Math.max(1.8, (Math.PI * speed) / stride)) * this.dir * smooth(0.05, 0.4, speed);
    }
    else if (st === 'climb') this.phase += dt * (this.vy * 1.25 + speed * 2.5);
    else if (st === 'swim') this.phase += dt * (2.6 + speed * 0.9);
    else if (st === 'wallrun') this.phase += dt * Math.min(15, 2 + speed * 0.9);

    this.acc += ((speed - this.lastSpeed) / Math.max(dt, 1e-3) - this.acc) * (1 - Math.exp(-(o.bike ? 4 : 10) * dt));
    if (st === 'ground' && !o.bike) {
      if (this.acc < -9 && speed > 0.5) this.brake = Math.max(this.brake, Math.min(1, -this.acc / 25) * smooth(2.5, 6, this.lastSpeed));
      this.go += (Math.min(1, Math.max(0, this.acc / 14)) * smooth(0.2, 1, speed) - this.go) * (1 - Math.exp(-8 * dt));
    } else this.go = 0;
    this.brake *= Math.exp(-4 * dt);
    const yaw = this.root.rotation.y, dyaw = this.yaw == null ? 0 : Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw = yaw;
    this.turn += ((dt > 0 ? dyaw / dt : 0) - this.turn) * (1 - Math.exp(-8 * dt));
    const lean = st === 'ground' && !o.slide ? Math.max(-0.3, Math.min(0.3, this.turn * speed * 0.035)) : 0;
    this.lean += (lean - this.lean) * (1 - Math.exp(-8 * dt));
    this.body.rotation.z = -this.lean;
    this.stillT = o.still ? this.stillT + dt : 0;
    const down = this.stillT > FOOT.delay;
    this.footDown += ((down ? 1 : 0) - this.footDown) * (1 - Math.exp(-(down ? 9 : 16) * dt));
    this.body.position.x = FOOT.shift * this.footDown;
    if (o.bike) {
      const pedal = o.pedal ?? (speed > 0.5 && this.acc > -1.2);
      this.pw += ((pedal ? 1 : 0) - this.pw) * (1 - Math.exp(-5 * dt));
      if (pedal) {
        this.crank += (dt * speed) / BIKE.wheel / (2.2 + speed * 0.12);
      } else {
        const rest = down ? 1.25 * Math.PI : Math.PI / 2, turn = down ? TURN : Math.PI;
        const level = Math.round((this.crank - rest) / turn) * turn + rest;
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
      const H = L * this.heavy;
      if (H > 0.001) {
        p.hipY -= 0.22 * H;
        p.spX += 0.25 * H;
        p.hdX -= 0.35 * H;
        for (let i = 0; i < 2; i++) {
          p['thX' + i] -= 0.4 * H;
          p['kn' + i] += 0.8 * H;
          p['ft' + i] -= 0.4 * H;
        }
        p.shX1 = lerp(p.shX1, -0.9, H);
        p.shZ1 = lerp(p.shZ1, 0.25, H);
        p.elX1 = lerp(p.elX1, -0.15, H);
        p.shX0 = lerp(p.shX0, 0.6, H);
        p.shZ0 = lerp(p.shZ0, -0.6, H);
      }
    }
    const gw = this.w.ground;
    if (this.go * gw > 0.001) {
      p.spX += 0.2 * this.go * gw;
      p.hdX -= 0.1 * this.go * gw;
    }
    const B = this.brake * gw;
    if (B > 0.001) {
      p.spX -= 0.3 * B;
      p.hipY -= 0.08 * B;
      for (let i = 0; i < 2; i++) {
        p['kn' + i] += 0.4 * B;
        p['shX' + i] = lerp(p['shX' + i], -0.6, B);
        p['elX' + i] = lerp(p['elX' + i], -0.6, B);
      }
      p.thX0 -= 0.3 * B;
    }
    this.fidget(dt, p, gw * (1 - smooth(0.05, 0.4, speed)) * (1 - (o.crouch || 0)) * (o.hold || this.carryW > 0.01 || this.wv > 0.01 || this.ballW > 0.01 || this.em ? 0 : 1));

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
        this.ct[i].lerp(C.stroke && C.hands[i] ? _v.copy(C.hands[i]).addScaledVector(C.stroke, this.tap ?? 0) : (C.hands[i] ?? C.hands[0]), e);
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

    const moving = this.ballPoint(this.ballT, _ballA);
    if (!moving) this.ballMove = null;
    const bw = Math.max(this.ballW, moving ? 1 : 0) * (1 - cw);
    if (bw > 0.001) {
      chestFrame(p);
      this.ballAt.copy(moving || BALL.hold);
      const u = this.ballMove ? this.ballT : 9, M = this.ballMove, end = M ? M.keys[M.keys.length - 1][0] : 0;
      const flick = M ? M.flick * Math.sin(Math.PI * Math.min(1, u / (end + 0.05))) : 0;
      for (let i = 0; i < 2; i++) {
        reachArm(s, i, i ? BALL.guard : this.ballAt, this.dims.sh);
        const w = i ? this.ballW * (1 - cw) : bw;
        for (const key of ['shX', 'shY', 'shZ', 'up', 'elX', 'elZ']) p[key + i] = lerp(p[key + i], s[key + i], w);
        p['haX' + i] = lerp(p['haX' + i], i ? 0.2 : 0.35 + flick, w);
        p['haZ' + i] = lerp(p['haZ' + i], 0, w);
      }
    } else this.ballAt.copy(BALL.hold);
    if (this.ballMesh) {
      if (this.ballMesh.parent !== this.hand) this.hand.add(this.ballMesh);
      const thrown = this.ballMove === BALL.throw && this.ballT >= BALL.drop;
      this.ballMesh.visible = this.ballW > 0.5 && !!this.ballFull && !thrown;
      this.ballMesh.position.set(0, -BALL.r * 0.7, BALL.r * 0.55);
    }

    const cu = this.cheerT / CHEER.t;
    if (cu < 1) {
      const pw = Math.min(1, Math.sin(Math.PI * cu) * 3) * (1 - cw), pump = Math.abs(Math.sin(cu * Math.PI * 2));
      reachArm(s, 0, _pump.set(-0.24, CHEER.low + (CHEER.high - CHEER.low) * pump, 0.12), this.dims.sh);
      for (const key of ['shX', 'shY', 'shZ', 'up', 'elX', 'elZ']) p[key + '0'] = lerp(p[key + '0'], s[key + '0'], pw);
      p.haX0 = lerp(p.haX0, 0, pw);
      p.hipY += CHEER.bounce * pump * pw;
    }

    const em = this.em;
    if (em) {
      em.t += dt;
      if (em.still && (st !== 'ground' || speed > 0.6)) em.t = Math.max(em.t, em.dur - EMOTE_FADE);
      if (em.t >= em.dur) this.em = null;
      else this.emotePose(p, s, em, Math.min(1, em.t / EMOTE_FADE, (em.dur - em.t) / EMOTE_FADE) * (1 - cw) * this.w.ground);
    }

    const ku = this.kickT / KICK_T;
    if (ku < 1) {
      const kw = Math.min(1, Math.sin(Math.PI * ku) * 3);
      p.thX1 = lerp(p.thX1, ku < 0.3 ? 0.6 * (ku / 0.3) : ku < 0.6 ? 0.6 - 1.9 * ((ku - 0.3) / 0.3) : -1.3, kw);
      p.kn1 = lerp(p.kn1, ku < 0.3 ? 1.2 : 0.15, kw);
      p.shX0 = lerp(p.shX0, -0.5, kw * 0.6);
      p.spX = lerp(p.spX, -0.12, kw);
    }

    this.rodPose(dt, p, s);
    this.aerial(dt, p, o, speed);
    const tuck = o.tuck || 0, roll = this.trick === 'roll', style = roll ? 0 : this.style;
    if (tuck > 0.001) {
      const pose = [
        { spX: 0.55, hd: 0.35, th: -1.9, kn: 2.2, sh: -0.8, shZ: null, el: -1.3 },
        { spX: 0.7, hd: 0.3, th: -1.9, kn: 0.15, sh: -1.3, shZ: null, el: -0.2 },
        { spX: -0.15, hd: -0.2, th: 0.1, kn: 0.1, sh: -0.3, shZ: 1.3, el: -0.2 },
        { spX: 0, hd: 0, th: 0, kn: 0.1, sh: -0.6, shZ: 0.15, el: -2.2 },
        { spX: 0.55, hd: 0.35, th: -1.9, kn: 2.2, sh: -0.8, shZ: null, el: -1.3 },
      ][style];
      p.hipY -= 0.25 * tuck;
      p.spX = lerp(p.spX, pose.spX, tuck);
      p.chX = lerp(p.chX, 0.3 * Math.sign(pose.spX), tuck);
      p.hdX = lerp(p.hdX, pose.hd, tuck);
      for (let i = 0; i < 2; i++) {
        p['thX' + i] = lerp(p['thX' + i], pose.th, tuck);
        p['kn' + i] = lerp(p['kn' + i], pose.kn, tuck);
        p['ft' + i] = lerp(p['ft' + i], 0.3 + (pose.kn < 1 ? 0.4 : 0), tuck);
        p['shX' + i] = lerp(p['shX' + i], pose.sh, tuck);
        if (pose.shZ != null) p['shZ' + i] = lerp(p['shZ' + i], (i ? 1 : -1) * pose.shZ, tuck);
        p['elX' + i] = lerp(p['elX' + i], pose.el, tuck);
      }
      if (roll && this.style) p.hipRoll += 0.45 * tuck;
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
    if (o.stance) Object.assign(p, STANCE[o.stance]);
    this.dozeW += ((o.doze ? 1 : 0) - this.dozeW) * (1 - Math.exp(-DOZE.ease * dt));
    if (this.dozeW > 0.002) this.dozing(p, smooth(0, 1, this.dozeW));
    this.express(dt, this.dozeW > 0.5 ? 'doze' : this.cheerT < CHEER.t || this.em ? 'cheer' : this.waveT < 1.8 ? 'wave' : st === 'air' && this.vy < -12 ? 'fall' : o.stance || 'rest');
    const T = o.tumble;
    if (T) this.tumbling(p, T);
    const flip = o.flip || 0;
    p.hipX += !roll && style === 4 ? -flip : flip;
    if (!roll && style === 3) p.hipYaw += flip;
    if (T) {
      p.hipX += T.pitch;
      p.hipRoll += T.roll;
    }
    if (this.rag) this.ragdoll(dt, p);
    this.guard(dt);
    this.pose();
    if (this.rodW > 0.001) this.rodFrame();
    if (item) {
      item.position.copy(this.body.worldToLocal(this.hand.getWorldPosition(_v)));
      if (kind === 'book') item.position.lerp(this.body.worldToLocal(this.hands[1].localToWorld(_v.set(0, -GRIP, 0.01))), 0.5);
      else item.position.x += 0.03;
      item.scale.setScalar(smooth(0.02, 0.6, this.benchWeight));
    }
    if (cw > 0.001 && this.prop) this.place(cw);
    const code = mt > 0 ? 3 : o.lip ? 4 : o.rope ? 7 : (o.kick || 0) > 0.3 ? 5 : (o.dbl || 0) > 0.3 ? 6 : this.trick === 'roll' ? 2 : this.trick ? 1 : 0;
    this.act = code + (code === 1 || code === 2 ? this.style * 8 : 0);
  }

  /**
   * The rod pose (ROD) at its blend weight: the arms reach the grip and the reel, the back twists through the cast and
   * leans back against a fight's strain (`side` turns it toward a pull) and, standing, the knees take it. First person
   * (`fp`) keeps the arms only, so the eye riding the head doesn't sway with it.
   */
  rodPose(dt, p, s) {
    const A = this.angler, I = this.rodIn, e = 1 - Math.exp(-ROD.ease * dt);
    this.rodW += ((A.on ? 1 : 0) - this.rodW) * (1 - Math.exp(-ROD.blend * dt));
    for (const k in I) I[k] += ((A[k] || 0) - I[k]) * e;
    this.reelA += ROD.spin * I.crank * dt;
    const w = smooth(0, 1, this.rodW);
    if (w < 0.002) return;
    const body = A.fp ? 0 : w, gw = body * this.w.ground, st = I.strain, cast = Math.max(I.wind, I.fling);
    const twist = -0.18 - 0.55 * I.wind + 0.4 * I.fling + 0.3 * I.side;
    p.spY = lerp(p.spY, twist, body);
    p.hdY = lerp(p.hdY, -0.7 * twist, body);
    p.spX += (0.24 * I.fling - 0.1 * I.wind - 0.34 * st + 0.03 * st * Math.sin(this.t * 29)) * body;
    p.spZ -= 0.1 * I.side * body;
    p.chX -= 0.06 * st * body;
    p.hdX += (0.12 + 0.1 * st - 0.12 * I.wind) * body;
    p.hipY -= 0.1 * st * gw;
    p.hipZ += 0.06 * st * gw;
    for (let i = 0; i < 2; i++) {
      p['thX' + i] -= 0.35 * st * gw;
      p['kn' + i] += 0.6 * st * gw;
      p['ft' + i] -= 0.25 * st * gw;
    }
    p.thX1 -= 0.3 * I.fling * gw;
    p.kn1 += 0.18 * I.fling * gw;
    p.kn0 += 0.16 * I.wind * gw;
    chestFrame(p);
    const H = ROD.hand, tilt = THREE.MathUtils.clamp(A.tilt, H[0][0], H[H.length - 1][0]);
    let j = 1;
    while (j < H.length - 1 && H[j][0] < tilt) j++;
    const grip = _v.lerpVectors(H[j - 1][1], H[j][1], (tilt - H[j - 1][0]) / (H[j][0] - H[j - 1][0])).add(_d.set(0, p.hipY, p.hipZ));
    _rodM.compose(grip, rodQ(A.tilt, A.roll, _rodQ), ONE);
    _rodL.set(ROD.reel.x, ROD.reel.y + ROD.arm * Math.cos(this.reelA), ROD.reel.z + ROD.arm * Math.sin(this.reelA)).lerp(ROD.butt, cast).applyMatrix4(_rodM);
    reachArm(s, 0, grip, this.dims.sh);
    reachArm(s, 1, _rodL, this.dims.sh);
    for (let i = 0; i < 2; i++) {
      for (const key of ['shX', 'shY', 'shZ', 'up', 'elX', 'elZ']) p[key + i] = lerp(p[key + i], s[key + i], w);
      p['haX' + i] = lerp(p['haX' + i], 0, w);
      p['haZ' + i] = lerp(p['haZ' + i], 0, w);
    }
  }

  /** The rod's frame in the body's space for the pose just drawn (`rodM`): at the right hand's grip, turned as the pose asked. */
  rodFrame() {
    this.hand.updateWorldMatrix(true, false);
    this.body.worldToLocal(this.hand.getWorldPosition(_rodL));
    this.rodM.compose(_rodL, rodQ(this.angler.tilt, this.angler.roll, _rodQ), ONE);
  }

  /** Knocked out: the body goes limp and falls along `dir` (a world direction; null falls backwards) until unflop. */
  flop(dir = null) {
    const r = Math.random, goal = {};
    const a = dir && Math.hypot(dir.x, dir.z) > 1e-3 ? Math.atan2(dir.x, dir.z) - this.root.rotation.y : Math.PI + (r() - 0.5) * 0.8;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      Object.assign(goal, { ['shZ' + i]: sx * (1.0 + r() * 0.7), ['shX' + i]: (r() - 0.5) * 1.4, ['elX' + i]: -(0.2 + r() * 0.9), ['haX' + i]: (r() - 0.5) * 0.6 });
      Object.assign(goal, { ['thZ' + i]: sx * (0.12 + r() * 0.3), ['thX' + i]: (r() - 0.6) * 0.6, ['kn' + i]: 0.15 + r() * 0.6, ['ft' + i]: 0.2 + r() * 0.3 });
    }
    Object.assign(goal, { hdX: (r() - 0.5) * 0.7, hdY: (r() - 0.5) * 0.9, hdZ: (r() - 0.5) * 0.8, spX: (r() - 0.5) * 0.3, spZ: (r() - 0.5) * 0.3, chX: 0, chY: 0, hipYaw: 0, hipRoll: 0, hipX: 0, hipY: 0, hipZ: 0 });
    this.rag = { t: 0, th: 0.02, w: 1.4 + r() * 0.9, hit: 0, axis: new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), goal };
  }

  unflop() {
    if (!this.rag) return;
    this.rag = null;
    this.body.rotation.set(0, 0, 0);
    this.body.position.y = 0;
  }

  /** Spawn protection: a pulsing shell around the body for `s` seconds that everyone sees. */
  /** A seasonal rim light on the body (a ball fight): colour and strength 0 to 1, 0 off. */
  rim(color, strength) {
    const u = this.paintUniforms?.uFightRim.value;
    if (!u) return;
    if (strength > 0) RIM.set(color);
    u.set(RIM.r, RIM.g, RIM.b, Math.max(0, strength));
  }

  shield(s) {
    this.guardT = s;
    if (this.guardMesh) return;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 12), new THREE.MeshBasicMaterial({ color: '#5ff3ff', transparent: true, opacity: 0, depthWrite: false }));
    m.scale.set(1, 1.55, 1);
    m.position.y = 0.95;
    m.renderOrder = 5;
    m.visible = false;
    this.root.add((this.guardMesh = m));
  }

  guard(dt) {
    const m = this.guardMesh;
    if (!m) return;
    this.guardT = Math.max(0, (this.guardT || 0) - dt);
    m.visible = this.guardT > 0;
    if (m.visible) m.material.opacity = (0.16 + 0.08 * Math.sin(this.t * 10)) * Math.min(1, this.guardT / 0.4);
  }

  /** The fall: a pendulum pivoting at the feet that bounces once on the ground, with the limbs easing to a limp sprawl that jolts on landing. */
  ragdoll(dt, p) {
    const R = this.rag, FLAT = Math.PI / 2;
    R.t += dt;
    R.w += (9.8 / 1.05) * Math.sin(R.th) * dt;
    R.th += R.w * dt;
    if (R.th > FLAT) {
      R.th = FLAT;
      if (R.w > 0.6) {
        R.hit = Math.min(1, R.w / 5);
        R.w *= -0.24;
      } else R.w = 0;
    }
    R.hit *= Math.exp(-5 * dt);
    const k = smooth(0, 0.45, R.t), jolt = R.hit * Math.sin(R.t * 26);
    for (const key in R.goal) p[key] += (R.goal[key] - p[key]) * k;
    for (let i = 0; i < 2; i++) {
      p['shZ' + i] += jolt * 0.35 * (i ? 1 : -1);
      p['kn' + i] += 0.8 * smooth(0, 0.2, R.t) * (1 - R.th / FLAT) + jolt * 0.2;
    }
    p.hdX += jolt * 0.3;
    this.body.quaternion.setFromAxisAngle(R.axis, R.th);
    this.body.position.y = 0.1 * Math.sin(R.th);
  }

  /** Away: head bowed with slow breathing in any pose; on foot or on a bench or the floor the back slumps and the arms hang too. */
  dozing(p, w) {
    const b = Math.sin(this.t * DOZE.breath), slump = w * Math.min(1, this.w.ground + this.w.floorSit + this.w.benchSit);
    p.hdX += w * (DOZE.head + 0.04 * b);
    p.hdY *= 1 - w;
    p.hdZ += w * DOZE.tilt;
    p.spX += slump * DOZE.spine;
    p.chX += slump * (DOZE.chest + 0.03 * b);
    const g = w * this.w.ground;
    if (g < 0.002) return;
    p.hipY -= 0.02 * g;
    for (let i = 0; i < 2; i++) {
      p['kn' + i] += 0.1 * g;
      p['thX' + i] -= 0.05 * g;
      p['shX' + i] = lerp(p['shX' + i], 0.12, g);
      p['shZ' + i] = lerp(p['shZ' + i], (i ? 1 : -1) * 0.06, g);
      p['elX' + i] = lerp(p['elX' + i], -0.12, g);
    }
  }

  remote(dt, act = 0) {
    const F = this.fx, code = act & 7, spin = code === 1 || code === 2;
    if (code !== F.act) {
      F.t = 0;
      if (code === 3) F.mk = 0;
      if (spin) F.trick = code === 1 ? 'flip' : 'roll';
    }
    F.act = code;
    F.t += dt;
    if (spin) F.flip += dt * SPIN[F.trick];
    else if (F.flip) {
      const goal = Math.ceil(F.flip / TURN) * TURN;
      F.flip = Math.min(goal, F.flip + 22 * dt);
      if (F.flip >= goal) F.flip = 0;
    }
    F.tuck += ((spin ? 1 : 0) - F.tuck) * (1 - Math.exp(-14 * dt));
    if (code === 3) F.mk = Math.min(1, F.mk + dt / 0.37);
    return {
      flip: F.flip,
      trick: F.flip ? F.trick : null,
      style: spin ? act >> 3 : this.style,
      tuck: F.tuck < 0.002 ? 0 : F.tuck,
      mantle: code === 3 ? Math.max(0.01, F.mk) : 0,
      lip: code === 4,
      rope: code === 7,
      kick: code === 5 ? Math.max(0, 1 - F.t / 0.5) : 0,
      dbl: code === 6 ? Math.max(0, 1 - F.t / 0.45) : 0,
      climb: code === 3 || code === 4,
    };
  }

  // Free-fall shapes from player/tumble.js: a tuck while spinning, a head-first dive, a spread skydive.
  tumbling(p, T) {
    const pose = (w, P) => {
      if (w < 0.002) return;
      for (const k in P) p[k] = lerp(p[k], P[k], w);
    };
    const both = (k, v) => ({ [k + '0']: v, [k + '1']: v });
    const side = (k, v) => ({ [k + '0']: -v, [k + '1']: v });
    pose(T.dive, { spX: 0, chX: 0, hdX: -0.35, ...both('thX', 0.05), ...side('thZ', 0.04), ...both('kn', 0.05), ...both('ft', 0.7), ...both('shX', -2.9), ...side('shZ', 0.25), ...both('elX', -0.1) });
    pose(T.spread, { spX: -0.3, chX: -0.1, hdX: -0.7, ...both('thX', 0.35), ...side('thZ', 0.35), ...both('kn', 1.0), ...both('ft', 0.5), ...both('shX', -0.6), ...side('shZ', 1.35), ...both('elX', -1.4) });
    pose(T.tuck, { hipY: -0.25, spX: 0.55, chX: 0.3, hdX: 0.35, ...both('thX', -1.9), ...both('kn', 2.2), ...both('ft', 0.3), ...both('shX', -0.8), ...both('elX', -1.3) });
  }

  aerial(dt, p, o, speed) {
    const trick = o.flip ? o.trick || 'flip' : null;
    if (trick && trick !== this.trick) {
      if (o.style != null) this.style = o.style;
      else if (trick === 'roll') this.style = Math.random() < 0.5 ? 0 : 1;
      else if (speed < 1.5) this.style = 4;
      else {
        let r = Math.random() * FLIPS.reduce((a, b) => a + b, 0);
        this.style = FLIPS.findIndex((w) => (r -= w) < 0);
      }
    }
    this.trick = trick;
    const aw = this.w.air, T = this.takeoff * aw;
    if (T > 0.001) {
      const i = 1 - this.lead;
      p['thX' + i] = lerp(p['thX' + i], 0.3, T * (1 - this.hopW));
      p['kn' + i] = lerp(p['kn' + i], 0.15, T);
      p['ft' + i] = lerp(p['ft' + i], 0.6, T);
      for (let a = 0; a < 2; a++) p['shX' + a] = lerp(p['shX' + a], -1.6, T * 0.6);
    }
    const K = (o.kick || 0) * aw;
    if (K > 0.001) {
      const w = Math.min(1, K * 2);
      p.spX = lerp(p.spX, -0.2, w);
      p.hdX = lerp(p.hdX, -0.2, w);
      p.thX0 = lerp(p.thX0, 0.5, w);
      p.kn0 = lerp(p.kn0, 0.3, w);
      p.thX1 = lerp(p.thX1, -1.0, w);
      p.kn1 = lerp(p.kn1, 1.4, w);
      for (let i = 0; i < 2; i++) {
        p['shX' + i] = lerp(p['shX' + i], -2.0, w);
        p['shZ' + i] = lerp(p['shZ' + i], (i ? 1 : -1) * 0.9, w);
        p['elX' + i] = lerp(p['elX' + i], -0.3, w);
      }
    }
    const D = (o.dbl || 0) * aw * (o.flip ? 0 : 1);
    if (D > 0.001) {
      const w = Math.min(1, D * 3), c = Math.cos(Math.PI * (1 - o.dbl));
      p.thX0 = lerp(p.thX0, -0.9 * c - 0.2, w);
      p.thX1 = lerp(p.thX1, 0.9 * c - 0.2, w);
      for (let i = 0; i < 2; i++) {
        p['kn' + i] = lerp(p['kn' + i], 0.5, w);
        p['shX' + i] = lerp(p['shX' + i], -2.3, w);
        p['shZ' + i] = lerp(p['shZ' + i], (i ? 1 : -1) * 0.5, w);
      }
    }
    this.ropeW += ((o.rope ? 1 : 0) - this.ropeW) * (1 - Math.exp(-10 * dt));
    const R = this.ropeW, free = R * (1 - this.w.stand);
    if (R > 0.001) {
      const sway = 0.12 * Math.sin(this.t * 2.2);
      p.spX = lerp(p.spX, 0.05, free);
      p.hdX = lerp(p.hdX, -0.3, R);
      p.shX1 = lerp(p.shX1, -3.0, R);
      p.shZ1 = lerp(p.shZ1, 0.15, R);
      p.elX1 = lerp(p.elX1, -0.05, R);
      p.shX0 = lerp(p.shX0, -0.6, free);
      p.shZ0 = lerp(p.shZ0, -0.7, free);
      p.elX0 = lerp(p.elX0, -0.6, free);
      for (let i = 0; i < 2; i++) {
        p['thX' + i] = lerp(p['thX' + i], -0.35 + sway + (i ? 0.15 : 0), free);
        p['kn' + i] = lerp(p['kn' + i], 0.5 + (i ? 0.2 : 0), free);
        p['ft' + i] = lerp(p['ft' + i], 0.4, free);
      }
    }
    this.scootPose(p, o);
  }

  /**
   * Standing on a Lyme scooter: through a kick (`o.kick`, 0 to 1 and back) the back foot drops off the deck and pushes
   * back while the front knee bends to reach the ground. (On the web, aerial keeps the legs and left hand on the deck and bar.)
   */
  scootPose(p, o) {
    const k = Math.min(1, o.kick || 0) * this.w.stand;
    if (k < 0.002) return;
    p.hipY -= 0.24 * k;
    p.spX += 0.22 * k;
    p.thX1 -= 0.45 * k;
    p.kn1 += 0.9 * k;
    p.ft1 -= 0.45 * k;
    p.thX0 = lerp(p.thX0, 0.75, k);
    p.kn0 = lerp(p.kn0, 0.05, k);
    p.ft0 = lerp(p.ft0, 0.6, k);
  }

  fidget(dt, p, calm) {
    const I = this.idle;
    if (!I.kind) {
      I.t = calm > 0.9 ? I.t + dt : 0;
      if (I.t <= I.next) return;
      I.index = I.index == null ? Math.floor(Math.random() * FIDGETS.length) : (I.index + 1 + Math.floor(Math.random() * (FIDGETS.length - 1))) % FIDGETS.length;
      I.kind = FIDGETS[I.index];
      I.k = 0;
      I.dur = I.kind === 'tap' ? 1.6 : I.kind === 'look' ? 2.6 : 2.2;
      I.side = Math.random() < 0.5 ? -1 : 1;
    }
    I.k += dt;
    if (I.k >= I.dur || calm < 0.05) {
      I.kind = null;
      I.t = 0;
      I.next = 5 + Math.random() * 6;
      return;
    }
    const w = calm * smooth(0, 0.45, I.k) * (1 - smooth(I.dur - 0.5, I.dur, I.k)), sd = I.side, i = sd > 0 ? 1 : 0, o = 1 - i;
    if (w < 0.001) return;
    if (I.kind === 'shift') {
      p.hipRoll += 0.07 * sd * w;
      p.spZ -= 0.05 * sd * w;
      p['kn' + o] += 0.3 * w;
      p['thX' + o] -= 0.15 * w;
      p['ft' + o] -= 0.1 * w;
    } else if (I.kind === 'look') {
      p.hdY = lerp(p.hdY, sd * 0.9, w);
      p.spY += 0.15 * sd * w;
    } else if (I.kind === 'stretch') {
      p.spX = lerp(p.spX, -0.18, w);
      p.hdX = lerp(p.hdX, -0.3, w);
      for (let a = 0; a < 2; a++) {
        p['shX' + a] = lerp(p['shX' + a], -2.9, w);
        p['shZ' + a] = lerp(p['shZ' + a], (a ? 1 : -1) * 0.3, w);
        p['elX' + a] = lerp(p['elX' + a], -0.4, w);
        p['haX' + a] = lerp(p['haX' + a], 0.3, w);
      }
    } else if (I.kind === 'watch') {
      p.shX1 = lerp(p.shX1, -0.75, w);
      p.shY1 = lerp(p.shY1, 0, w);
      p.shZ1 = lerp(p.shZ1, 0.1, w);
      p.elX1 = lerp(p.elX1, -1.9, w);
      p.elZ1 = lerp(p.elZ1, -0.5, w);
      p.hdX = lerp(p.hdX, 0.45, w);
      p.hdY = lerp(p.hdY, 0.3, w);
    } else if (I.kind === 'collar') {
      chestFrame(p);
      reachArm(this.s, i, _v.set(sd * 0.09, 1.42, 0.17 + 0.018 * Math.sin(I.k * 8)), this.dims.sh);
      for (const key of ['shX', 'shY', 'shZ', 'up', 'elX', 'elZ']) p[key + i] = lerp(p[key + i], this.s[key + i], w);
      p.hdX += 0.2 * w;
    } else {
      p['ft' + i] -= 0.35 * Math.max(0, Math.sin(I.k * 13)) * w;
      p['kn' + i] += 0.08 * w;
    }
  }

  place(cw) {
    const prop = this.prop, n = this.cw[0] + this.cw[1];
    this.body.updateMatrixWorld(true);
    prop.position.set(0, 0, 0);
    for (let i = 0; i < 2; i++) prop.position.addScaledVector(this.body.worldToLocal(this.hands[i].localToWorld(_v.set(0, -GRIP, 0.01))), this.cw[i] / n);
    prop.quaternion.copy(this.cq);
    prop.scale.setScalar(Math.max(0.01, smooth(0.05, 0.4, cw)));
  }

  /** Eases the face toward an expression (player/facedata.js) and runs the blink. */
  express(dt, id) {
    const f = this.face, to = EXPRESSION[id] || EXPRESSION.rest, k = 1 - Math.exp(-FACE_MOVE.ease * dt);
    f.smile += (to.smile - f.smile) * k;
    f.up += (to.up - f.up) * k;
    f.tilt += (to.tilt - f.tilt) * k;
    this.blinkT += dt;
    f.shut = to.shut || (this.blink && BLINK.every.some((e) => this.blinkT % e < BLINK.shut)) ? 1 : 0;
  }

  pose() {
    const p = this.p, f = this.face, on = this.faceOff ? 0 : 1;
    this.eyes.scale.set(on, on * (f.shut ? BLINK.scale : 1), on);
    this.mouth.scale.set(on * (0.82 + 0.18 * f.smile), on * (FACE_MOVE.flat + (1 - FACE_MOVE.flat) * f.smile), on);
    for (let i = 0; i < 2; i++) {
      const b = this.brows[i];
      b.scale.setScalar(on);
      b.position.y = this.browY + f.up * FACE_MOVE.up;
      b.rotation.z = (i ? 1 : -1) * f.tilt;
    }
    this.hips.position.set(0, HIP_Y + p.hipY, p.hipZ);
    this.hips.rotation.set(p.hipX, p.hipYaw, p.hipRoll);
    this.spine.rotation.set(p.spX, p.spY, p.spZ);
    this.chest.rotation.set(p.chX, p.chY, 0);
    this.head.rotation.set(p.hdX, p.hdY, p.hdZ);
    chestFrame(p);
    for (let i = 0; i < 2; i++) {
      this.legs[i].rotation.set(p['thX' + i], p['thY' + i], p['thZ' + i]);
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
