import * as THREE from 'three';
import { SHAPE } from '../world/craftdata.js';
import { pilotGrips, grabHandle } from '../world/craftmodels.js';

// Bodies in the hidden aircraft's seats (world/craftdata.js SHAPE, world/craftmodels.js): the pilot's hands on the
// live yoke or cyclic and the throttle or collective, feet on the pedals following their travel, the torso and head
// leaning into a turn; and passengers' postures by index. craftSit fills the targets avatar.js's sit pose takes as
// o.craft, in the avatar root's space, from where the seat puts the root.

/** How far a seated root sits below SHAPE's hip point (the sitting pose's hips are 0.47 m over the root). */
export const SEAT_DROP = 0.47;
/** Passenger postures by index (a passenger's c0 in the movement state's drive). */
export const POSTURES = ['upright', 'knees', 'window', 'handle'];

/** Seat i of craft kind's root position, craft-local (the root turns with the craft, plus the seat's yaw). */
export const seatRoot = (kind, i, out = new THREE.Vector3()) => {
  const s = SHAPE[kind].seats[i];
  return out.set(s.lx, s.ly - SEAT_DROP, s.lz);
};

/** Seat i's first-person eye, craft-local: SHAPE's eye above the hip point. */
export const seatEye = (kind, i, out = new THREE.Vector3()) => {
  const S = SHAPE[kind], s = S.seats[i];
  return out.set(s.lx, s.ly + S.eye, s.lz);
};

const _root = new THREE.Vector3(), _g = { hands: [new THREE.Vector3(), new THREE.Vector3()], feet: [new THREE.Vector3(), new THREE.Vector3()] };

/** Craft-local p (a Vector3 or [x, y, z]) in the space of a root at r turned yaw. */
function toRoot(p, r, yaw, out) {
  const x = p.isVector3 ? p.x : p[0], y = p.isVector3 ? p.y : p[1], z = p.isVector3 ? p.z : p[2];
  const dx = x - r.x, dz = z - r.z, c = Math.cos(yaw), s = Math.sin(yaw);
  return out.set(dx * c - dz * s, y - r.y, dx * s + dz * c);
}

/** A reusable o.craft object for craftSit. */
export const blankSit = () => ({ hands: [null, null], feet: [null, null], wrist: [0.2, 0.2], h: [new THREE.Vector3(), new THREE.Vector3()], f: [new THREE.Vector3(), new THREE.Vector3()], bend: 0, turn: 0, bank: 0, tilt: 0, nod: 0, look: null });

/**
 * The o.craft targets (avatar.js craftSit) for seat i of a craft model's parts (world/craftmodels.js buildCraft's
 * parts, already posed by setControls): the pilot's seat follows the live controls (c0, c1, c2: bank and look go with
 * c1 and c2); any other seat takes passenger posture `posture` (a POSTURES index). out is reused.
 */
export function craftSit(parts, i, { posture = 0, c0 = 0, c1 = 0, c2 = 0 } = {}, out = blankSit()) {
  const s = SHAPE[parts.kind].seats[i], r = seatRoot(parts.kind, i, _root), yaw = s.yaw || 0, [h0, h1] = out.h;
  out.hands[0] = h0;
  out.hands[1] = h1;
  out.feet[0] = out.feet[1] = null;
  out.bend = out.turn = out.bank = out.tilt = out.nod = 0;
  out.look = null;
  if (s.pilot) {
    pilotGrips(parts, _g);
    for (let k = 0; k < 2; k++) {
      toRoot(_g.hands[k], r, yaw, out.h[k]);
      out.feet[k] = toRoot(_g.feet[k], r, yaw, out.f[k]);
    }
    out.bend = 0.12 + 0.05 * c0;
    out.bank = -0.1 * c1;
    out.tilt = 0.06 * c1;
    out.look = 0.22 * c1 + 0.12 * c2;
    out.nod = 0.04;
    out.wrist[0] = out.wrist[1] = 0.1;
    return out;
  }
  const dir = Math.sign(s.lx) || s.side || 1, w = dir > 0 ? 1 : 0, p = POSTURES[posture] ?? POSTURES[0];
  h0.set(-0.13, 0.56, 0.42);
  h1.set(0.13, 0.56, 0.42);
  out.wrist[0] = out.wrist[1] = 0.5;
  if (p === 'upright') {
    h0.set(-0.09, 0.55, 0.2);
    h1.set(0.09, 0.55, 0.2);
    out.wrist[0] = out.wrist[1] = 0.3;
    out.bend = 0.05;
  } else if (p === 'knees') {
    out.bend = 0.08;
    out.nod = 0.05;
  } else if (p === 'window') {
    out.h[w].set(dir * 0.24, 0.67, 0.12);
    out.turn = dir * 0.15;
    out.bank = -dir * 0.05;
    out.look = dir * 0.95;
    out.nod = -0.08;
  } else {
    toRoot(grabHandle(parts, i), r, yaw, out.h[w]);
    out.wrist[w] = -0.2;
    out.turn = dir * 0.06;
    out.look = dir * 0.35;
  }
  return out;
}
