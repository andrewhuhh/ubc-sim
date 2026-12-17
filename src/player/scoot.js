import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { stat } from '../core/stats.js';
import { BOOST } from './movedata.js';

// What a Lyme scooter does beyond driving (player/driving.js hands it the driver's input): the stored kicks and the
// boost they leave, sprint, riding up and along building walls, and the web sling in fun mode. Tuning is
// world/vehicledata.js SCOOT. While the scooter is on a wall, swinging or settling back from either, its drawn pose is
// blended here: the vehicle's fields hold the drawn pose between steps and the true one (`phys`) is put back before
// each step, so physics never sees the blend.

/** How fast the drawn pose follows the target (per second) on a wall, on a rope, and settling back to the true pose. */
const RATE = { wall: 16, rope: 9, free: 7 };
/** The deck's distance off a wall it rides, m. */
const OFF = 0.04;
/** A ridden wall ends when following it would move the scooter more than SNAP m (an overhang) or turn it past BEND (cosine; a corner). */
const SNAP = 0.6, BEND = 0.9;
/** Time constant of the drawn position catching up when the scooter lands on a wall, s. */
const LAG = 0.1;
/** The rider's hand above the deck, where the sling's rope pulls, m. */
const HAND = 1.7;
/** How fast a stretched rope pulls the scooter back to its length, per second. */
const TAUT = 12;
/** How far the rope pulls the rider's body toward the anchor, 0 upright to 1 along the rope. */
const HANG = 0.65;
/** A wall must rise at least TALL m above the deck to be ridden. */
const TALL = 2;
/** Seconds the rider's push-off leg takes. */
const PUSH_T = 0.45;

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const taper = (v) => clamp((BOOST.zero - v) / (BOOST.zero - BOOST.full), 0, 1);
const wrap = (v, near) => v + Math.round((near - v) / (2 * Math.PI)) * 2 * Math.PI;

/** The Euler (YXZ: pitch, heading, roll) of q nearest `near`, so a pose passing straight up or down never jumps. */
function nearEuler(q, near, out) {
  _e.setFromQuaternion(q, 'YXZ');
  const a = [_e.x, _e.y, _e.z], b = [Math.PI - _e.x, _e.y + Math.PI, _e.z + Math.PI];
  let best = null, bd = Infinity;
  for (const c of [a, b]) {
    const p = wrap(c[0], near.pitch), h = wrap(c[1], near.a), r = wrap(c[2], near.roll);
    const d = Math.abs(p - near.pitch) + Math.abs(h - near.a) + Math.abs(r - near.roll);
    if (d < bd) { bd = d; best = [p, h, r]; }
  }
  [out.pitch, out.a, out.roll] = best;
  return out;
}

/** The heading a camera should follow for a body drawn at (pitch, a, roll): its nose, or into the surface under it when the nose points up or down. */
export function facingOf(pitch, a, roll) {
  _q.setFromEuler(_e.set(pitch, a, roll, 'YXZ'));
  const f = _z.set(0, 0, 1).applyQuaternion(_q), up = _y.set(0, 1, 0).applyQuaternion(_q), k = Math.abs(f.y);
  const x = f.x - up.x * k, z = f.z - up.z * k;
  return Math.hypot(x, z) < 1e-4 ? a : Math.atan2(x, z);
}

export class Scoot {
  constructor(d) {
    this.d = d;
    this.charges = null;
    this.refillT = 0;
    this.boost = 0;
    this.boostT = 9;
    this.wall = null;
    this.rope = null;
    this.view = null;
    this.again = 9;
    this.lastN = null;
    this.kicks = 0;
    this.pushT = 9;
    this.sprint = false;
    this.fwd = this.side = 0;
  }

  get C() {
    return this.d.S.scoot;
  }

  /** Stored kicks: whole charges ready, the most there can be, and how far the next has refilled (0 to 1; 1 when all are full). */
  get meter() {
    const K = this.C.kick, n = this.charges ?? K.charges;
    return { n, max: K.charges, next: n >= K.charges ? 1 : this.refillT / K.refill };
  }

  mount() {
    this.charges ??= this.C.kick.charges;
    this.wall = this.rope = this.view = null;
    this.boost = 0;
    this.boostT = 9;
    this.pushT = 9;
    this.slingWas = true;
  }

  /** Puts the scooter back on its wheels below where it is (getting off on a wall or a rope). */
  dismount() {
    const d = this.d, it = d.it, W = this.wall;
    this.restore();
    if (W) {
      it.x += W.nx * 0.6;
      it.z += W.nz * 0.6;
      it.a = Math.atan2(W.nx, W.nz);
    }
    if (W || this.rope || this.view) {
      it.pitch = it.roll = 0;
      it.y = d.ctx.physics.groundAt(it.x, it.z, it.y + 0.5, heightAt(it.x, it.z));
    }
    this.wall = this.rope = this.view = null;
  }

  /** Puts the true pose back into the vehicle's fields before a step. */
  restore() {
    const v = this.view, it = this.d.it;
    if (v?.phys.length) [it.x, it.y, it.z, it.a, it.pitch, it.roll] = v.phys;
  }

  /**
   * The driver's input for one step, before the scooter moves: the refill and boost clocks, sprint, a kick, the sling
   * and the jump key on a wall or a rope. Returns true when it used the jump (Driving then doesn't hop).
   */
  input(dt, { fwd, side, sprint, jump, kick, sling, anchor }) {
    const K = this.C.kick;
    this.sprint = sprint;
    this.fwd = fwd;
    this.side = side;
    this.boostT += dt;
    this.pushT += dt;
    this.again += dt;
    if (this.charges < K.charges && (this.refillT += dt) >= K.refill) {
      this.charges++;
      this.refillT = this.charges < K.charges ? this.refillT - K.refill : 0;
    }
    if (kick) this.kick();
    if (sling && !this.rope && !this.slingWas) {
      const a = anchor?.();
      if (a) this.attach(a);
    }
    if (!sling && this.rope) this.release(true);
    this.slingWas = sling;
    if (!jump) return false;
    if (this.rope) {
      this.release(true);
      return true;
    }
    if (this.wall) {
      this.leave('jump');
      return true;
    }
    return false;
  }

  /** The share of the last kick's boost still lifting the top speed: all of it for `hold` s, then easing out over `fade` s. */
  get lift() {
    const K = this.C.kick, t = this.boostT;
    if (t <= K.hold) return 1;
    const u = clamp(1 - (t - K.hold) / K.fade, 0, 1);
    return u * u * (3 - 2 * u);
  }

  /** Speed a kick still adds to the top speed, m/s. */
  get extra() {
    return this.boost * this.lift;
  }

  /** The top speed without a kick's boost, cruising or sprinting; `cap` is the share rough ground or a climb leaves. */
  top(cap = 1, sprint = this.sprint) {
    return this.d.S.top * cap * (sprint ? 1 : this.C.cruise);
  }

  /** A kick: `pct` of the current speed added along the deck (on the ground or a wall), and the top speed lifted to match. */
  kick() {
    const d = this.d, K = this.C.kick, it = d.it;
    if (this.charges < 1 || d.stalled || (d.air && !this.wall)) return false;
    let v;
    if (this.wall) {
      const W = this.wall, s = Math.hypot(W.vu, W.vw) || 1, add = clamp(Math.max(K.min, K.pct * s), 0, K.max - s);
      if (add <= 0.1) return false;
      W.vu *= (s + add) / s;
      W.vw *= (s + add) / s;
      v = s + add;
      this.moved();
    } else {
      const fx = Math.sin(it.a), fz = Math.cos(it.a), vl = d.vx * fx + d.vz * fz, add = clamp(Math.max(K.min, K.pct * Math.max(0, vl)), 0, K.max - vl);
      if (add <= 0.1) return false;
      d.vx += fx * add;
      d.vz += fz * add;
      v = vl + add;
    }
    this.boost = Math.max(this.extra, v - this.top(d.cap ?? 1));
    this.boostT = 0;
    this.charges--;
    this.kicks++;
    this.pushT = 0;
    d.ctx.sound.land?.(0.35, 'pave');
    d.ctx.kicked?.();
    stat('scooter.kick');
    return true;
  }

  /** The rider's push-off leg, 0 to 1 and back, for the avatar. */
  get push() {
    return this.pushT < PUSH_T ? Math.sin((Math.PI * this.pushT) / PUSH_T) : 0;
  }

  /** The wall outline the scooter rides at height y: a tower drawn back from its podium above the podium's roof. */
  ring(b, y) {
    return b.tower && y >= b.ledge - 0.05 ? b.tower : b;
  }

  /**
   * The scooter ran into building b, whose wall faces (nx, nz), moving (vx, vz) before the hit: it starts riding the
   * wall when the approach is fast and square enough and forward is held.
   */
  meet(b, nx, nz, vx, vz) {
    const d = this.d, it = d.it, W = this.C.wall, P = d.ctx.physics;
    if (this.wall || !W || b.open || !(this.fwd > 0) || d.stalled || !P?.closest) return false;
    if (this.again < W.again && this.lastN && this.lastN[0] * nx + this.lastN[1] * nz > 0.9) return false;
    const s = Math.hypot(vx, vz), into = -(vx * nx + vz * nz);
    if (s < W.enter || into < W.angle * s || (Math.sin(it.a) * vx + Math.cos(it.a) * vz) / s < W.face) return false;
    if (P.topAt(b, it.x - nx * 0.3, it.z - nz * 0.3) - it.y < TALL) return false;
    const [cx, cz] = P.closest(this.ring(b, it.y), it.x, it.z);
    if (this.rope) this.release(false);
    this.keep();
    this.wall = { b, nx, nz, vu: vx * nz - vz * nx, vw: into * W.carry + (d.air ? d.vy : 0), t: 0, last: null };
    this.view.off.set(it.x - cx - nx * OFF, 0, it.z - cz - nz * OFF);
    it.x = cx + nx * OFF;
    it.z = cz + nz * OFF;
    d.air = false;
    d.airT = d.gap = 0;
    this.moved();
    d.ctx.sound.land?.(0.3, 'pave');
    stat('scooter.wall');
    return true;
  }

  /** One step on the wall: steer, throttle, gravity, then follow the wall's face, leaving it where the ride ends. */
  wallStep(dt) {
    const d = this.d, it = d.it, W = this.wall, C = this.C.wall, P = d.ctx.physics, S = d.S;
    const n = Math.min(12, Math.max(1, Math.ceil((Math.hypot(W.vu, W.vw) * dt) / 0.25)));
    for (let i = 0; i < n; i++) {
      const h = dt / n;
      let s = Math.hypot(W.vu, W.vw);
      if (s > 0.5 && this.side) {
        const a = Math.atan2(W.vw, W.vu) - this.side * C.turn * h;
        W.vu = s * Math.cos(a);
        W.vw = s * Math.sin(a);
      }
      const top = this.top() + this.extra;
      let to = s - C.drag * h;
      if (this.fwd > 0 && s < top) to = Math.min(top, s + C.push * this.fwd * h);
      else if (this.fwd < 0) to = s - S.brake * -this.fwd * h;
      to = Math.max(0, to);
      if (s > 1e-3) {
        W.vu *= to / s;
        W.vw *= to / s;
      }
      W.vw -= C.g * h;
      it.x += W.nz * W.vu * h;
      it.z -= W.nx * W.vu * h;
      it.y += W.vw * h;
      W.t += h;
      const ring = this.ring(W.b, it.y), [cx, cz, d2] = P.closest(ring, it.x, it.z), dist = Math.sqrt(d2);
      const k = P.contains(ring, it.x, it.z) ? -1 : 1;
      if (dist < 1e-6 || (k > 0 && dist > SNAP)) return this.leave('off');
      const nx = (k * (it.x - cx)) / dist, nz = (k * (it.z - cz)) / dist;
      if (nx * W.nx + nz * W.nz < BEND) return this.leave('off');
      W.nx = nx;
      W.nz = nz;
      it.x = cx + nx * OFF;
      it.z = cz + nz * OFF;
      const lip = P.topAt(W.b, it.x - nx * 0.3, it.z - nz * 0.3);
      if (it.y >= lip - 0.05) {
        if (W.vw > 0) return this.leave('over', lip);
        it.y = lip - 0.05;
      }
      const gx = it.x + nx * 0.6, gz = it.z + nz * 0.6, ground = P.groundAt(gx, gz, it.y + 0.5, heightAt(gx, gz));
      if (W.vw <= 0 && it.y <= ground) return this.leave('down', ground);
      s = Math.hypot(W.vu, W.vw);
      if (s < C.min && W.t > 0.25) return this.leave('peel');
    }
    this.moved();
  }

  /** Copies the wall velocity into the vehicle's, as the rest of the game reads it (multiplayer, camera, speedometer). */
  moved() {
    const d = this.d, W = this.wall;
    d.vx = W.nz * W.vu;
    d.vz = -W.nx * W.vu;
    d.vy = W.vw;
    d.speed = Math.hypot(W.vu, W.vw);
  }

  /** Ends a wall ride: over the lip onto the roof, down onto the ground, peeling or leaping off, or off its edge. */
  leave(how, y) {
    const d = this.d, it = d.it, W = this.wall, C = this.C.wall;
    let vx = W.nz * W.vu, vz = -W.nx * W.vu, vy = W.vw;
    if (how === 'over') {
      vx -= W.nx * (C.over + W.vw * C.roll);
      vz -= W.nz * (C.over + W.vw * C.roll);
      vy = W.vw * C.keep;
      it.y = y + 0.05;
    } else if (how === 'down') {
      vx -= W.nx * W.vw * C.out;
      vz -= W.nz * W.vw * C.out;
      vy = 0;
      it.y = y;
    } else if (how === 'peel' || how === 'jump') {
      const push = how === 'jump' ? C.leap : C.peel;
      vx += W.nx * push;
      vz += W.nz * push;
      if (how === 'jump') vy = Math.max(vy, 0) + C.lift;
    }
    if (how !== 'down' && how !== 'over') {
      it.x += W.nx * 0.3;
      it.z += W.nz * 0.3;
    }
    d.vx = vx;
    d.vz = vz;
    d.vy = vy;
    d.air = how !== 'down';
    d.hopped = true;
    d.airT = d.air ? 0.6 : 0;
    d.gap = 0;
    d.steer = d.spin = 0;
    it.a = Math.hypot(vx, vz) > 0.5 ? Math.atan2(vx, vz) : Math.atan2(W.nx, W.nz);
    it.pitch = it.roll = 0;
    d.speed = Math.hypot(vx, vz);
    this.lastN = [W.nx, W.nz];
    this.again = 0;
    this.wall = null;
    if (how === 'jump') d.ctx.doubled?.(d.ctx.player.pos);
  }

  /** Throws the web at anchor { i, x, y, z } (Traverse.anchor): zips toward it and lifts a grounded scooter. */
  attach(A) {
    const d = this.d, it = d.it, L0 = this.C.sling;
    if (this.wall) this.leave('off');
    const dx = A.x - it.x, dy = A.y - it.y - HAND, dz = A.z - it.z, L = Math.hypot(dx, dy, dz) || 1;
    this.rope = { i: A.i, x: A.x, y: A.y, z: A.z, L, min: Math.max(L0.min, Math.min(L * L0.short, A.y - heightAt(A.x, A.z) - 3.5)), ground: 0 };
    const ux = dx / L, uy = dy / L, uz = dz / L, away = -(d.vx * ux + d.vy * uy + d.vz * uz), k = Math.max(0, away) + L0.zip * taper(Math.hypot(d.vx, d.vy, d.vz));
    d.vx += ux * k;
    d.vy += uy * k;
    d.vz += uz * k;
    if (!d.air) {
      d.vy = Math.max(d.vy, L0.lift);
      d.air = true;
    }
    d.hopped = true;
    d.airT = Math.max(d.airT || 0, 0.6);
    this.keep();
    d.ctx.thwip?.();
  }

  /** Lets go of the web, flinging forward and up while in the air. */
  release(fling) {
    const d = this.d, L = this.C.sling;
    if (fling && d.air) {
      const hs = Math.hypot(d.vx, d.vz) || 1, t = taper(Math.hypot(d.vx, d.vy, d.vz)), k = 1 + (L.fling - 1 + L.fwd / hs) * t;
      d.vx *= k;
      d.vz *= k;
      d.vy = Math.max(d.vy, 0) + L.up * t;
      d.ctx.fling?.();
    }
    this.rope = null;
  }

  /** The rope after the scooter moved: reel in, steer and pump the swing, and hold the rider to the rope's length. */
  swing(dt) {
    const d = this.d, it = d.it, R = this.rope, L = this.C.sling;
    R.ground = d.air ? 0 : R.ground + dt;
    if (R.ground > 0.4 || Math.hypot(it.x - R.x, it.z - R.z) > R.L + 20) return this.release(false);
    R.L = Math.max(R.min, R.L - Math.max(L.reel, (R.L - R.min) * 5) * dt);
    let hs = Math.hypot(d.vx, d.vz);
    if (hs > 1 && this.side) {
      const a = Math.atan2(d.vx, d.vz) - this.side * L.turn * dt;
      d.vx = Math.sin(a) * hs;
      d.vz = Math.cos(a) * hs;
    }
    if (this.fwd > 0 && hs > 0.5) {
      const p = L.pump * this.fwd * taper(Math.hypot(d.vx, d.vy, d.vz)) * dt;
      d.vx += (d.vx / hs) * p;
      d.vz += (d.vz / hs) * p;
    }
    const dx = it.x - R.x, dy = it.y + HAND - R.y, dz = it.z - R.z, dist = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / dist, uy = dy / dist, uz = dz / dist, excess = dist - R.L;
    if (excess > -0.05) {
      const out = d.vx * ux + d.vy * uy + d.vz * uz + Math.min(L.pullMax, Math.max(0, excess) * L.pull) * taper(Math.hypot(d.vx, d.vy, d.vz));
      if (out > 0) {
        d.vx -= ux * out;
        d.vy -= uy * out;
        d.vz -= uz * out;
      }
      if (excess > 0) {
        const k = excess * (1 - Math.exp(-TAUT * dt));
        it.x -= ux * k;
        it.y -= uy * k;
        it.z -= uz * k;
      }
    }
    hs = Math.hypot(d.vx, d.vz);
    if (hs > 1) it.a = Math.atan2(d.vx, d.vz);
  }

  /** Starts drawing the pose here, keeping the true pose aside, unless it already is. */
  keep() {
    const it = this.d.it;
    this.view ??= { q: new THREE.Quaternion().setFromEuler(_e.set(it.pitch, it.a, it.roll, 'YXZ')), off: new THREE.Vector3(), phys: [], shown: { a: it.a, pitch: it.pitch, roll: it.roll } };
  }

  /** The pose to draw: on a wall, standing off its face; on the rope, hung toward the anchor; null for the true pose. */
  target(out) {
    const it = this.d.it, W = this.wall, R = this.rope;
    if (W) {
      _y.set(W.nx, 0, W.nz);
      const s = Math.hypot(W.vu, W.vw);
      if (s < 0.5 && W.last) _z.copy(W.last);
      else _z.set(W.nz * W.vu, W.vw, -W.nx * W.vu).divideScalar(s || 1);
      (W.last ??= new THREE.Vector3()).copy(_z);
    } else if (R) {
      _y.set(R.x - it.x, R.y - it.y - HAND, R.z - it.z).normalize().multiplyScalar(HANG).addScaledVector(UP, 1 - HANG).normalize();
      _z.set(Math.sin(it.a), 0, Math.cos(it.a));
      _z.addScaledVector(_y, -_z.dot(_y)).normalize();
    } else return null;
    _x.crossVectors(_y, _z).normalize();
    return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }

  /** After a step: blends the drawn pose toward the target and writes it, keeping the true pose for the next step. */
  present(dt) {
    const it = this.d.it, goal = this.target(_q);
    if (!goal && !this.view) return;
    this.keep();
    const v = this.view;
    v.phys = [it.x, it.y, it.z, it.a, it.pitch, it.roll];
    const want = goal ?? _q.setFromEuler(_e.set(it.pitch, it.a, it.roll, 'YXZ'));
    v.q.slerp(want, 1 - Math.exp(-(this.wall ? RATE.wall : this.rope ? RATE.rope : RATE.free) * dt));
    v.off.multiplyScalar(Math.exp(-dt / LAG));
    if (!goal && v.q.angleTo(want) < 0.01 && v.off.lengthSq() < 1e-4) {
      this.view = null;
      return;
    }
    nearEuler(v.q, v.shown, v.shown);
    it.x += v.off.x;
    it.y += v.off.y;
    it.z += v.off.z;
    it.a = v.shown.a;
    it.pitch = v.shown.pitch;
    it.roll = v.shown.roll;
  }
}
