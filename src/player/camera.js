import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from '../world/terrain.js';
import { colliders, TOP } from '../world/colliders.js';
import { ADS_ZOOM } from '../activities/clubs/clubgear.js';
import { QUALITY } from '../core/quality.js';
import { drift } from '../render/noise.js';
import { LEVEL } from '../render/speedfx.js';
import { wrap } from './tumble.js';
import { easeHold, seaCamY } from './divedata.js';

export const BASE_FOV = 77;
/** The vertical fov the speed, sprint and slide kicks were tuned at: each widens the view by the zoom it gave there. */
const KICK_FOV = 90;

/**
 * Moves a saved first-person fov left at an old default to BASE_FOV, once per default change (65 before the fov90 flag,
 * 90 before fov77); a value the player picked stays. Returns whether the settings changed.
 */
export function migrateFov(s) {
  if (s.fov77) return false;
  if (s.fov === 90 || (!s.fov90 && s.fov === 65)) s.fov = BASE_FOV;
  s.fov90 = s.fov77 = true;
  return true;
}
const VIEW_TIME = 0.32;
const AIM_TIME = 0.25;
const SHOULDER_TIME = 0.3;
const HIDE_R = 0.9;
const FP_NEAR = 0.05;
const ROLL_R = 0.3;
const ROLL_DIP = 0.5;
const INDOOR_HOLD = 250;
const CAM_R = 0.28;
const CAST_STEP = 0.25;
const ARM_OUT = 4;
const FLOOR_UP = 22;
const FLOOR_DOWN = 5;
const FLOOR_R = 0.6;
const LIFT = 0.35;
const PIVOT_RATE = 14;
const PIVOT_LAG = 0.5;
const EYE = new THREE.Vector3(0, 0.11, 0.12);
const NECK = 0.12;
const LEAN_BACK = 0.25;
const WALL_CAM = 0.6;
const FOLLOW_RATE = 3;
const FOLLOW_MAX = 0.6;
const SWIM_REACH = 0.35;
const TUMBLE_MAX = 0.35;
const SWAY = 0.02;
const LEAN = 0.025;
const JOLT = 4;
/** A seated craft's chase camera: at or below `slow` m/s it turns with the craft, and swings behind it while the craft yaws faster than `yaw` rad/s (above `slow` it swings behind at any heading change, as a vehicle's does). */
const CRAFT_CAM = { slow: 3, yaw: 0.05 };
/**
 * Flips, tumbles and ragdolls in first person: a trick roll, a body tipped past `start` rad or spinning faster than
 * `spin` rad/s pins the eye to the root at eye height and hides the whole body (colour pass only, so the shadow stays)
 * until it is within `settle` rad of upright, still and grounded for `hold` s, then, once the eye is back within `back` m
 * of its usual place, fades it back over `fade` s. `eye` is the eye spring's rate (1/s, critically damped); `tilt` the
 * most the view leans into the spin (rad), `tiltRate` that lean's spring, `rate` the spin that gives the whole lean (rad/s).
 */
const AWAY = { start: 0.6, spin: 3, settle: 0.25, hold: 0.12, back: 0.03, fade: 0.25, ease: 18, eye: 24, tilt: 0.05, tiltRate: 10, rate: 12 };
const DOLLY = { widen: 9, narrow: 6, accel: 8, rate: 4, calm: 2, ease: 4, step: 0.012, reach: 0.1 };
/**
 * The Closet app's portrait view of your own avatar: a long lens from the front three-quarter (yaw past the heading),
 * a little above, backed off so a body of `height` m fills `fill` of the screen area the app leaves free, but no further
 * than `far` m (a small free area widens the lens instead, as does a wall that stops the camera short); `mid` is the
 * body's middle below the head pivot, `time` the move in and out.
 */
const CHAR = { fov: 30, wide: 90, far: 8, yaw: 0.3, pitch: 0.06, height: 1.85, fill: 0.7, mid: 0.72, time: 0.6 };
const UP = new THREE.Vector3(0, 1, 0);
const FLAT = new THREE.Quaternion();
/** A first-person rider's share of a boat's tilt (vehicles.view): the Shake setting's strength, so Shake off keeps the horizon level while the hull still sways. Cars keep their whole tilt. */
export const hullShare = (tilt, it, shake) => (it.T.spec.boat ? tilt.slerp(FLAT, 1 - shake) : tilt);
const tanHalf = (deg) => Math.tan(THREE.MathUtils.degToRad(deg) / 2);
/** fov widened by a kick of deg tuned at KICK_FOV: the same zoom out at any fov. */
const widen = (fov, deg) => (deg ? 2 * THREE.MathUtils.radToDeg(Math.atan((tanHalf(fov) * tanHalf(KICK_FOV + deg)) / tanHalf(KICK_FOV))) : fov);
const ramp = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const clamp = (x, m) => Math.max(-m, Math.min(m, x));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const damp = (x, v, to, w, dt) => {
  const k = w * dt, e = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k), c = x - to, t = (v + w * c) * dt;
  return [to + (c + t) * e, (v - w * t) * e];
};
const turn = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

/** The view after `at` in the view cycle; on touch it skips the views marked `noTouch`. */
export function nextView(views, at, touch) {
  for (let i = 1; i <= views.length; i++) {
    const n = (at + i) % views.length;
    if (!(touch && views[n].noTouch)) return n;
  }
  return at;
}

/** `at`, or on touch the next view when `at` is one touch skips (a view saved on desktop or from before the skip). */
export const startView = (views, at, touch) => (touch && views[at]?.noTouch ? nextView(views, at, touch) : at);

export class CameraRig {
  constructor(ctx) {
    this.ctx = ctx;
    this.mode = null;
    this.aiming = false;
    this.t = 1;
    this.dur = VIEW_TIME;
    this.curve = easeInOut;
    this.from = { off: new THREE.Vector3(), dir: new THREE.Vector3(), fov: ctx.baseFov, yaw: 0 };
    this.insideAt = -Infinity;
    this.eye = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.goal = new THREE.Vector3();
    this.goalDir = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.pivot = new THREE.Vector3();
    this.off = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.qt = new THREE.Quaternion();
    this.tilt = new THREE.Quaternion();
    this.heading = null;
    this.arm = null;
    this.floor = null;
    this.ty = null;
    this.side = new THREE.Vector3();
    this.probe = new THREE.Vector3();
    this.last = new THREE.Vector3();
    this.d = new THREE.Vector3();
    this.at = null;
    this.lp = [new THREE.Vector3(), new THREE.Vector3()];
    this.rp = [new THREE.Vector3(), new THREE.Vector3()];
    this.r = new THREE.Vector3();
    this.sway = new THREE.Vector3();
    this.so = new THREE.Vector3();
    this.sv = new THREE.Vector3();
    this.lag = 0;
    this.away = 0;
    this.out = false;
    this.calm = 0;
    this.shown = 1;
    this.lean = [0, 0];
    this.leanV = [0, 0];
    this.lastFlip = 0;
    this.felt = 0;
    this.he = new THREE.Euler(0, 0, 0, 'YXZ');
    this.hq = new THREE.Quaternion();
    this.hw = new THREE.Quaternion();
    this.vel = null;
    this.trauma = 0;
    this.kick = 0;
    this.clock = 0;
    this.near = ctx.camera.near;
    this.hold = 1;
    this.shoulder = { from: ctx.cam.shoulder, to: ctx.cam.shoulder, t: 1, dur: SHOULDER_TIME, at: ctx.cam.shoulder };
  }

  get indoors() {
    return performance.now() - this.insideAt < INDOOR_HOLD;
  }

  get firstPerson() {
    return this.mode === 'fp';
  }

  solid(a, b, t) {
    const { physics, interiors } = this.ctx;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
    if (physics.solidAt(x, y, z)) return true;
    if (interiors.inside) return false;
    return !!interiors.holds?.(x, y, z);
  }

  blocked(a, b) {
    const end = colliders.ray(a, b, TOP);
    const n = Math.min(160, Math.ceil((a.distanceTo(b) * end) / CAST_STEP));
    let lo = 0;
    for (let i = 1; i <= n; i++) {
      let hi = (end * i) / n;
      if (!this.solid(a, b, hi)) {
        lo = hi;
        continue;
      }
      for (let k = 0; k < 6; k++) {
        const m = (lo + hi) / 2;
        if (this.solid(a, b, m)) hi = m;
        else lo = m;
      }
      return lo;
    }
    return end;
  }

  ground(x, z, y) {
    const { physics } = this.ctx;
    let g = -Infinity;
    for (const [dx, dz] of [[0, 0], [FLOOR_R, 0], [-FLOOR_R, 0], [0, FLOOR_R], [0, -FLOOR_R]]) g = Math.max(g, physics.groundAt(x + dx, z + dz, y, heightAt(x + dx, z + dz)));
    return this.hold >= 1 ? Math.max(g, WATER_LEVEL) : g + Math.max(0, WATER_LEVEL - g) * this.hold;
  }

  /** Tracks AWAY: `away` eases to 1 through a flip, tumble or ragdoll and back once it ends; `shown` is the first-person body's fade. */
  aerial(dt) {
    const { player: P, avatar } = this.ctx, T = this.ctx.tumble?.(), flip = this.ctx.flip() || 0;
    const off = T ? Math.hypot(wrap(T.pitch), wrap(T.roll)) : 0, w = T ? Math.abs(T.wp) + Math.abs(T.wr) : 0;
    if (flip || avatar.rag || off > AWAY.start || w > AWAY.spin) {
      this.out = true;
      this.calm = 0;
    } else if (this.out && off < AWAY.settle && w < 1 && (P.grounded || P.swimming || P.climbing || P.seat)) {
      this.calm += dt;
      if (this.calm > AWAY.hold) this.out = false;
    }
    this.away += ((this.out ? 1 : 0) - this.away) * (1 - Math.exp(-AWAY.ease * dt));
    this.shown = this.out || this.lag > AWAY.back ? 0 : Math.min(1, this.shown + dt / AWAY.fade);
    const fr = dt ? wrap(flip - this.lastFlip) / dt : 0, rates = [fr + (T ? T.wp : 0), T ? T.wr : 0];
    this.lastFlip = flip;
    for (let i = 0; i < 2; i++) [this.lean[i], this.leanV[i]] = damp(this.lean[i], this.leanV[i], AWAY.tilt * clamp(rates[i] / AWAY.rate, 1), AWAY.tiltRate, dt);
  }

  follow(dt, y, k) {
    const { player: P, avatar, cam } = this.ctx;
    const ref = this.eye.set(P.pos.x, y, P.pos.z);
    const T = this.ctx.tumble?.();
    const spin = Math.max(this.away, T ? Math.min(1, (Math.abs(T.pitch) + Math.abs(T.roll)) / 0.5) : 0);
    const rolled = this.ctx.rolling() && this.ctx.flip();
    const w = 1 + (k - 1) * avatar.w.ground;
    const a = 1 - Math.exp(-FOLLOW_RATE * dt);
    const head = avatar.head;
    head.updateWorldMatrix(true, false);
    const d = this.d.copy(EYE).applyMatrix4(head.matrixWorld).sub(ref).applyAxisAngle(UP, -P.heading);
    this.hq.setFromAxisAngle(UP, -P.heading).multiply(head.getWorldQuaternion(this.hw));
    this.he.setFromQuaternion(this.hq, 'YXZ');
    const r = this.r.set(this.he.x, this.he.y, this.he.z);
    const [l0, l1] = this.lp, [r0, r1] = this.rp;
    if (!this.at || this.at.distanceToSquared(P.pos) > 16) {
      this.at = P.pos.clone();
      for (const v of this.lp) v.copy(d);
      for (const v of this.rp) v.copy(r);
      this.so.copy(d);
      this.sv.set(0, 0, 0);
    }
    this.at.copy(P.pos);
    l0.lerp(d, a);
    l1.lerp(l0, a);
    if (spin < 1) {
      r0.lerp(r, a);
      r1.lerp(r0, a);
    }
    const fade = 1 - spin, rw = k * 0.5;
    this.sway.set(clamp((r.x - r1.x) * rw, SWAY) * fade, clamp((r.y - r1.y) * rw, SWAY) * fade, clamp(r1.z * 0.4 + (r.z - r1.z) * rw, LEAN) * fade);
    d.sub(l1).multiplyScalar(w).add(l1);
    const bow = Math.max(0, Math.sin(cam.pitch));
    d.z += NECK * bow - LEAN_BACK * avatar.w.climb;
    d.y -= 0.05 * bow;
    this.probe.copy(d);
    d.multiplyScalar(1 - this.away);
    for (const c of ['x', 'y', 'z']) [this.so[c], this.sv[c]] = damp(this.so[c], this.sv[c], d[c], AWAY.eye, dt);
    this.lag = this.so.distanceTo(this.probe);
    d.copy(this.so);
    const max = rolled ? 0 : spin > 0 ? TUMBLE_MAX : FOLLOW_MAX + SWIM_REACH * avatar.w.swim;
    if (d.length() > max) d.setLength(max);
    this.probe.copy(d.applyAxisAngle(UP, P.heading)).add(ref);
    const b = this.blocked(ref, this.probe);
    if (b < 1) this.probe.lerpVectors(ref, this.probe, Math.max(0, b - 0.15));
    if (P.swimming && this.hold > 0) {
      const y = Math.max(this.probe.y, Math.min(ref.y, WATER_LEVEL + 0.25));
      this.probe.y = this.hold >= 1 ? y : this.probe.y + (y - this.probe.y) * this.hold;
    }
    this.eye.copy(this.probe);
  }

  /** A slow, small wander of the view while the player stands still, eased in over a few seconds (off on Low). */
  /** Moves offset a e of the way to b around the body (angle, radius and height eased apart), not through it. */
  swing(a, b, e) {
    const a0 = Math.atan2(a.x, a.z), r0 = Math.hypot(a.x, a.z), r = r0 + (Math.hypot(b.x, b.z) - r0) * e;
    const t = turn(a0, Math.atan2(b.x, b.z), e);
    a.set(Math.sin(t) * r, a.y + (b.y - a.y) * e, Math.cos(t) * r);
  }

  /** Turns the portrait view's aim so the avatar sits at the middle of the free screen area (selfie(), in NDC) at fov. */
  aimBeside(fov) {
    const F = this.ctx.selfie(), t = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    this.goalDir.applyAxisAngle(UP, Math.atan((F.x || 0) * t * this.ctx.camera.aspect));
    this.side.crossVectors(this.goalDir, UP).normalize();
    this.goalDir.applyAxisAngle(this.side, -Math.atan((F.y || 0) * t));
  }

  idle(dt, still) {
    this.still = Math.max(0, Math.min(1, (this.still || 0) + (still ? dt / 3 : -dt * 2)));
    this.idleT = ((this.idleT || 0) + dt) % 3600;
    const k = this.still * Math.min(1, QUALITY.ambient || 0);
    if (!k) return;
    const { camera } = this.ctx, t = this.idleT * 0.15;
    camera.rotateY((drift(1, t) - 0.5) * 0.014 * k);
    camera.rotateX((drift(2, t) - 0.5) * 0.009 * k);
  }

  /** Pulls the near plane in while the camera sits in your own body, so the collar and shoulders aren't cut open. */
  clip(fp) {
    const { camera } = this.ctx, near = fp ? FP_NEAR : this.near;
    if (camera.near === near) return;
    camera.near = near;
    camera.updateProjectionMatrix();
  }

  shake(dt, k, fp) {
    const { player: P, camera, avatar } = this.ctx;
    this.vel ??= P.vel.clone();
    const v = this.vel, dx = P.vel.x - v.x, dy = P.vel.y - v.y, dz = P.vel.z - v.z, s = v.length();
    const hit = s < 1 ? Math.hypot(dx, dz) : Math.max(0, -(dx * v.x + dy * v.y + dz * v.z) / s);
    v.copy(P.vel);
    if (hit > JOLT) this.trauma = Math.min(1, this.trauma + (hit - JOLT) / 10);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.clock = (this.clock + dt) % 1000;
    if (!k) return;
    const fast = Math.max(this.ctx.speed?.() || 0, ramp(12, 40, P.vel.length()));
    const amp = k * (0.03 * this.trauma * this.trauma + 0.005 * fast);
    const nod = fp ? 0.05 * k * avatar.land * avatar.w.ground : 0;
    const t = this.clock, n = (f, o) => Math.sin(t * f + o) * 0.6 + Math.sin(t * f * 2.3 + o * 1.7) * 0.4;
    camera.rotateY(amp * n(31, 0));
    camera.rotateX(amp * n(37, 1.3) - nod);
    camera.rotateZ(amp * 0.7 * n(23, 2.1));
  }

  update(dt) {
    const { camera, cam, views, player: P, bike, avatar, interiors, clubGear, settings, baseFov, knockcam } = this.ctx;
    const podium = this.ctx.fight?.podium;
    if (knockcam.active || podium?.active) {
      this.clip(false);
      if (knockcam.active) knockcam.aim(camera);
      else {
        avatar.hide(0);
        podium.aim(camera);
      }
      this.mode = null;
      cam.fpView = false;
      this.ctx.vehicles.cockpit(null);
      return;
    }
    const drone = this.ctx.drone?.();
    if (drone?.on) {
      this.clip(false);
      drone.aim(camera);
      this.mode = null;
      cam.fpView = false;
      this.ctx.vehicles.cockpit(null);
      avatar.setVisible(true);
      avatar.hide(0);
      avatar.tag.visible = false;
      return;
    }
    this.hold = easeHold(this.hold, !!P.diving, dt);
    const state = this.ctx.state();
    if (interiors.inside) this.insideAt = performance.now();
    const v = views[cam.view];
    const D = P.driving, C = D ? null : this.ctx.craft?.() || null, facing = D ? D.facing ?? D.it.a : C ? C.a : null;
    const yawed = this.heading !== null && facing !== null ? turn(0, facing - this.heading, 1) : 0;
    if ((D || C) && v.fp && this.heading !== null && facing !== null) cam.yaw = turn(cam.yaw, cam.yaw + facing - this.heading, 1);
    else if (C && C.speed <= CRAFT_CAM.slow) cam.yaw += yawed;
    this.heading = facing;
    if ((P.riding && Math.abs(bike.speed) > 1) || (D && Math.abs(D.speed) > 1) || (C && (C.speed > CRAFT_CAM.slow || Math.abs(yawed) > CRAFT_CAM.yaw * dt))) {
      if (performance.now() - cam.lastMouse > 900) cam.yaw = turn(cam.yaw, (D || C ? facing : P.heading) + Math.PI, 1 - Math.exp(-2.2 * dt));
    }
    const headY = P.pos.y + (P.vis || 0) - (P.dip || 0) + (D ? 1 : P.riding ? 1.75 : P.swimming ? 1.5 : 1.55 - 0.62 * (P.crouch || 0) - 0.18 * (P.slide || 0));
    const q = -cam.pitch;
    const shake = settings.shake ? settings.shakeAmt / 100 : 0;
    const steady = 1 - cam.ads;
    if (D) this.ctx.vehicles.view(D.it, this.eye, this.tilt, D.idx);
    else if (C) C.view(this.eye, this.tilt);
    else {
      this.aerial(dt);
      this.follow(dt, headY + 0.12, shake * steady);
    }
    this.look.set(-Math.sin(cam.yaw) * Math.cos(q), Math.sin(q), -Math.cos(cam.yaw) * Math.cos(q));

    const aiming = clubGear.aiming;
    const mode = this.ctx.selfie() ? 'char' : D || C ? (v.fp ? 'fp' : 'drive' + cam.view) : v.fp || aiming || this.indoors || this.ctx.fight?.active ? 'fp' : 'tp' + cam.view;
    if (mode !== this.mode) {
      if (this.mode === 'char') cam.yaw = this.charYaw;
      if (mode === 'char') this.charYaw = cam.yaw;
      if (this.mode !== null) {
        const ads = aiming !== this.aiming;
        this.from.off.subVectors(camera.position, this.eye);
        camera.getWorldDirection(this.from.dir);
        this.from.fov = camera.fov;
        this.from.yaw = cam.yaw;
        this.t = 0;
        this.dur = ads ? AIM_TIME : mode === 'char' || this.mode === 'char' ? CHAR.time : VIEW_TIME;
        this.curve = ads ? easeOut : easeInOut;
        this.orbit = mode === 'char' || this.mode === 'char';
      }
      if (mode !== 'fp' && mode !== 'char' && !clubGear.active && !this.ctx.fight?.active) cam.pitch = Math.max(-0.45, cam.pitch);
      this.mode = mode;
      this.arm = this.floor = this.ty = null;
    }
    this.aiming = aiming;
    const table = this.ctx.focus?.();
    const focus = table || (this.ctx.selfie?.() ? null : this.ctx.held?.());
    const raw = !D && !C && !P.riding && mode !== 'char' && !focus ? this.ctx.surge?.() || 0 : 0;
    this.felt += (raw - this.felt) * (1 - Math.exp(-DOLLY.ease * dt));
    const surge = (LEVEL[settings.speedFx] ?? 1) * Math.tanh(Math.sign(this.felt) * Math.max(0, Math.abs(this.felt) - DOLLY.calm) / DOLLY.accel);
    this.kick += ((surge > 0 ? DOLLY.widen : DOLLY.narrow) * surge - this.kick) * (1 - Math.exp(-DOLLY.rate * dt));

    const sh = this.shoulder;
    if (cam.shoulder !== sh.to) {
      sh.from = sh.at;
      sh.to = cam.shoulder;
      sh.t = 0;
      sh.dur = Math.max(0.08, SHOULDER_TIME * Math.abs(sh.to - sh.from) / 2);
    }
    sh.t = Math.min(1, sh.t + dt / sh.dur);
    sh.at = sh.from + (sh.to - sh.from) * easeInOut(sh.t);

    cam.ads += ((clubGear.zoomed ? 1 : 0) - cam.ads) * (1 - Math.exp(-14 * dt));
    const kick = this.kick * (1 - cam.ads);
    let fov = baseFov;
    if (mode === 'fp') {
      fov = settings.fov + (THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(settings.fov) / 2) * ADS_ZOOM)) - settings.fov) * cam.ads;
      this.goal.copy(this.eye);
      this.goalDir.copy(this.look);
      if (kick) {
        this.probe.copy(this.eye).addScaledVector(this.look, clamp(kick * DOLLY.step, DOLLY.reach));
        const b = this.blocked(this.eye, this.probe);
        this.goal.lerpVectors(this.eye, this.probe, b < 1 ? Math.max(0, b - 0.15) : 1);
      }
    } else {
      let yaw = cam.yaw, pitch = Math.max(cam.pitch, v.minPitch ?? (clubGear.active || this.ctx.fight?.active ? -1.35 : -0.45)), dist = v.dist ?? views[0].dist, side = (v.side ?? views[0].side) * sh.at;
      if (interiors.inside) dist = Math.min(dist, 3.2);
      if (mode === 'char') {
        const span = CHAR.height / (2 * CHAR.fill * (this.ctx.selfie().h || 1));
        dist = Math.min(CHAR.far, span / Math.tan(THREE.MathUtils.degToRad(CHAR.fov) / 2));
        fov = this.charFov = 2 * THREE.MathUtils.radToDeg(Math.atan(span / dist));
        yaw = P.heading + CHAR.yaw + cam.yaw - this.charYaw;
        pitch = CHAR.pitch;
        side = 0;
      }
      if (D || C) {
        const far = D ? D.S.camDist : C.camDist;
        pitch = Math.max(cam.pitch, v.minPitch ?? 0.06);
        dist = cam.view === 0 ? far : Math.max(v.dist, far * 1.6);
        side = 0;
      }
      dist *= tanHalf(fov) / tanHalf(widen(fov, kick));
      const pivotY = mode === 'char' ? headY - CHAR.mid : headY;
      if (this.last.distanceToSquared(P.pos) > 16) this.arm = this.floor = this.ty = null;
      this.last.copy(P.pos);
      if (D || C || this.ty === null) this.ty = pivotY;
      else {
        this.ty += (pivotY - this.ty) * (1 - Math.exp(-(P.grounded ? PIVOT_RATE : 4 * PIVOT_RATE) * dt));
        this.ty = Math.min(pivotY + PIVOT_LAG, Math.max(pivotY - PIVOT_LAG, this.ty));
      }
      const target = D ? this.target.set(D.it.x, D.it.y + D.S.camH, D.it.z) : C ? this.target.set(C.x, C.y + C.camH, C.z) : this.target.set(P.pos.x, this.ty, P.pos.z);
      if (side) {
        this.pivot.copy(target);
        target.x += Math.cos(yaw) * side;
        target.z -= Math.sin(yaw) * side;
        const s = this.blocked(this.pivot, target);
        if (s < 1) target.lerpVectors(this.pivot, target, Math.max(0, s - 0.1));
      }
      const wr = D || C ? 0 : avatar.w.wallrun;
      this.wallSide = P.wallrun || this.wallSide || 1;
      if (wr > 0.01) {
        target.x += Math.cos(P.heading) * WALL_CAM * wr * this.wallSide;
        target.z -= Math.sin(P.heading) * WALL_CAM * wr * this.wallSide;
      }
      const desired = this.goal.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
      const floor = this.ground(desired.x, desired.z, desired.y);
      if (this.floor === null) this.floor = floor;
      else this.floor += (floor - this.floor) * (1 - Math.exp(-(floor > this.floor ? FLOOR_UP : FLOOR_DOWN) * dt));
      desired.y = Math.max(desired.y, this.floor + LIFT);
      const len = target.distanceTo(desired);
      this.side.set(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(CAM_R);
      let clear = this.blocked(target, desired);
      for (const s of [1, -1]) clear = Math.min(clear, this.blocked(target, this.probe.copy(desired).addScaledVector(this.side, s)));
      clear = Math.min(clear, this.blocked(target, this.probe.copy(desired).setY(desired.y + CAM_R)));
      const room = Math.max(0.3, clear * len - CAM_R);
      if (this.arm === null || room < this.arm) this.arm = room;
      else this.arm += (room - this.arm) * (1 - Math.exp(-ARM_OUT * dt));
      desired.lerpVectors(target, desired, Math.min(1, this.arm / len));
      if (mode === 'char') fov = Math.min(Math.max(CHAR.wide, this.charFov), 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(this.charFov) / 2) * len / Math.max(0.3, Math.min(len, this.arm)))));
      const lift = this.ctx.physics.terrainAt(desired.x, desired.z, desired.y) + 0.15;
      desired.y = seaCamY(desired.y, lift, this.hold, target.y);
      this.goalDir.subVectors(target, desired).normalize();
      if (mode === 'char') this.aimBeside(fov);
    }

    this.t = Math.min(1, this.t + dt / this.dur);
    if (this.t >= 1) {
      camera.position.copy(this.goal);
      this.dir.copy(this.goalDir);
    } else {
      const e = this.curve(this.t), dyaw = cam.yaw - this.from.yaw;
      this.off.copy(this.from.off).applyAxisAngle(UP, dyaw);
      if (this.orbit) this.swing(this.off, this.goal.sub(this.eye), e);
      else this.off.lerp(this.goal.sub(this.eye), e);
      camera.position.addVectors(this.eye, this.off);
      const from = mode === 'fp' ? this.eye : this.target;
      const b = this.blocked(from, camera.position);
      if (b < 1) camera.position.lerpVectors(from, camera.position, Math.max(0, b - 0.04));
      this.dir.copy(this.from.dir).applyAxisAngle(UP, dyaw);
      this.q.setFromUnitVectors(this.dir, this.goalDir);
      this.dir.applyQuaternion(this.qt.identity().slerp(this.q, e));
      if (this.orbit) {
        this.probe.subVectors(this.target, camera.position).normalize();
        this.q.setFromUnitVectors(this.dir, this.probe);
        this.dir.applyQuaternion(this.qt.identity().slerp(this.q, Math.sin(Math.PI * e)));
      }
      fov = this.from.fov + (fov - this.from.fov) * e;
    }
    fov = widen(fov, 7 * (P.slide || 0));
    fov = Math.min(Math.max(fov, 120), widen(fov, kick + (D || C || P.riding ? this.ctx.speedFov() * (1 - cam.ads) : 0)));
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    cam.fpView = (mode === 'fp' || this.t < 1) && camera.position.distanceToSquared(this.eye) < HIDE_R * HIDE_R;
    this.clip(cam.fpView);
    const body = cam.fpView && !D, close = body && !(focus?.k > 0.4);
    avatar.setVisible(!(table?.k > 0.4) && (!cam.fpView || body || focus?.k > 0.4));
    avatar.hide(close ? (this.ctx.fpArms?.() ? 3 : 1) : 0);
    avatar.show(close ? this.shown : 1);
    if (close) avatar.tag.visible = false;
    this.ctx.vehicles.cockpit(D && cam.fpView ? D.it : null, D?.steer, D?.idx);
    const flip = mode === 'fp' && !D && !C ? this.ctx.flip() : 0;
    if (flip && this.ctx.rolling()) {
      const r = ROLL_R * Math.sin(flip);
      camera.position.x += Math.sin(P.heading) * r;
      camera.position.z += Math.cos(P.heading) * r;
      camera.position.y -= ROLL_DIP * (1 - Math.cos(flip));
    }
    camera.lookAt(this.dir.add(camera.position));
    if (D && mode === 'fp') camera.quaternion.premultiply(hullShare(this.tilt, D.it, shake));
    else if (C && mode === 'fp') camera.quaternion.premultiply(this.tilt.slerp(FLAT, 1 - shake));
    if (mode === 'fp' && !D) {
      camera.rotateX(-this.lean[0]);
      camera.rotateZ(-this.lean[1]);
      camera.rotateY(this.sway.y * steady);
      camera.rotateX(-this.sway.x * steady);
      camera.rotateZ(-this.sway.z * steady);
    }
    this.shake(dt, shake * steady, mode === 'fp' && !D);
    this.idle(dt, !D && !cam.ads && P.vel.lengthSq() < 0.04);
    if (!focus) return;
    const e = easeInOut(focus.k);
    this.q.copy(camera.quaternion);
    camera.position.lerp(focus.eye, e);
    camera.lookAt(focus.at);
    camera.quaternion.copy(this.qt.copy(this.q).slerp(camera.quaternion, e));
    if (!focus.fov) return;
    camera.fov += (focus.fov - camera.fov) * e;
    camera.updateProjectionMatrix();
  }
}
