import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from '../world/terrain.js';
import { ADS_ZOOM } from '../combat/paintball.js';

const VIEW_TIME = 0.32;
const AIM_TIME = 0.25;
const SHOULDER_TIME = 0.3;
const HIDE_R = 0.9;
const ROLL_R = 0.3;
const ROLL_DIP = 0.5;
const INDOOR_HOLD = 250;
const SHELL_STEPS = 14;
const UP = new THREE.Vector3(0, 1, 0);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const turn = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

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
    this.shoulder = { from: ctx.cam.shoulder, to: ctx.cam.shoulder, t: 1, dur: SHOULDER_TIME, at: ctx.cam.shoulder };
  }

  get indoors() {
    return performance.now() - this.insideAt < INDOOR_HOLD;
  }

  get firstPerson() {
    return this.mode === 'fp';
  }

  blocked(a, b) {
    const { physics, interiors } = this.ctx;
    const hit = physics.segmentBlocked(a, b, 0);
    if (interiors.inside) return hit;
    for (let i = 1; i <= SHELL_STEPS && i / SHELL_STEPS <= hit; i++) {
      const t = i / SHELL_STEPS, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
      for (const rec of interiors.open.keys()) if (y < rec.H + 0.3 && y > rec.m - 0.3 && physics.contains(rec, x, z)) return (i - 1) / SHELL_STEPS;
    }
    return hit;
  }

  update(dt) {
    const { camera, cam, views, player: P, bike, avatar, interiors, paintball, settings, baseFov, killcam } = this.ctx;
    if (killcam.active) {
      killcam.aim(camera);
      this.mode = null;
      cam.fpView = false;
      this.ctx.vehicles.cockpit(null);
      return;
    }
    const state = this.ctx.state();
    if (interiors.inside) this.insideAt = performance.now();
    const v = views[cam.view];
    const D = P.driving;
    if (D && v.fp && this.heading !== null) cam.yaw = turn(cam.yaw, cam.yaw + D.it.a - this.heading, 1);
    this.heading = D ? D.it.a : null;
    if ((P.riding && Math.abs(bike.speed) > 1) || (D && Math.abs(D.speed) > 1)) {
      if (performance.now() - cam.lastMouse > 900) cam.yaw = turn(cam.yaw, P.heading + Math.PI, 1 - Math.exp(-2.2 * dt));
    }
    const headY = P.pos.y + (P.vis || 0) - (P.dip || 0) + (D ? 1 : P.riding ? 1.75 : P.swimming ? 1.5 : 1.55 - 0.62 * (P.crouch || 0) - 0.18 * (P.slide || 0));
    const q = -cam.pitch;
    if (D) this.ctx.vehicles.view(D.it, this.eye, this.tilt, D.idx);
    else this.eye.set(P.pos.x, headY + 0.12, P.pos.z);
    this.look.set(-Math.sin(cam.yaw) * Math.cos(q), Math.sin(q), -Math.cos(cam.yaw) * Math.cos(q));

    const aiming = paintball.aiming;
    const mode = this.ctx.selfie() ? 'char' : D ? (v.fp ? 'fp' : 'drive' + cam.view) : v.fp || aiming || this.indoors ? 'fp' : 'tp' + cam.view;
    if (mode !== this.mode) {
      if (this.mode !== null) {
        const ads = aiming !== this.aiming;
        this.from.off.subVectors(camera.position, this.eye);
        camera.getWorldDirection(this.from.dir);
        this.from.fov = camera.fov;
        this.from.yaw = cam.yaw;
        this.t = 0;
        this.dur = ads ? AIM_TIME : VIEW_TIME;
        this.curve = ads ? easeOut : easeInOut;
      }
      if (mode !== 'fp' && mode !== 'char' && !paintball.active) cam.pitch = Math.max(-0.45, cam.pitch);
      this.mode = mode;
    }
    this.aiming = aiming;

    const sh = this.shoulder;
    if (cam.shoulder !== sh.to) {
      sh.from = sh.at;
      sh.to = cam.shoulder;
      sh.t = 0;
      sh.dur = Math.max(0.08, SHOULDER_TIME * Math.abs(sh.to - sh.from) / 2);
    }
    sh.t = Math.min(1, sh.t + dt / sh.dur);
    sh.at = sh.from + (sh.to - sh.from) * easeInOut(sh.t);

    cam.ads += ((paintball.zoomed ? 1 : 0) - cam.ads) * (1 - Math.exp(-14 * dt));
    let fov = baseFov;
    if (mode === 'fp') {
      fov = settings.fov + (THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(settings.fov) / 2) * ADS_ZOOM)) - settings.fov) * cam.ads;
      this.goal.copy(this.eye);
      this.goalDir.copy(this.look);
    } else {
      let yaw = cam.yaw, pitch = Math.max(cam.pitch, v.minPitch ?? (paintball.active ? -1.35 : -0.45)), dist = v.dist ?? views[0].dist, side = (v.side ?? views[0].side) * sh.at;
      if (interiors.inside) dist = Math.min(dist, 3.2);
      if (mode === 'char') {
        yaw = P.heading + 0.35;
        pitch = 0.1;
        dist = 3.4;
        side = 0.9;
      }
      if (D) {
        pitch = Math.max(cam.pitch, v.minPitch ?? 0.06);
        dist = cam.view === 0 ? D.S.camDist : Math.max(v.dist, D.S.camDist * 1.6);
        side = 0;
      }
      const target = D ? this.target.set(D.it.x, D.it.y + D.S.camH, D.it.z) : this.target.set(P.pos.x, headY - (mode === 'char' ? 0.5 : 0), P.pos.z);
      if (side) {
        this.pivot.copy(target);
        target.x += Math.cos(yaw) * side;
        target.z -= Math.sin(yaw) * side;
        const s = this.blocked(this.pivot, target);
        if (s < 1) target.lerpVectors(this.pivot, target, Math.max(0, s - 0.1));
      }
      const desired = this.goal.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
      const t = this.blocked(target, desired);
      if (t < 1) desired.lerpVectors(target, desired, Math.max(0.08, t - 0.04));
      desired.y = Math.max(desired.y, Math.max(heightAt(desired.x, desired.z), WATER_LEVEL) + 0.35);
      this.goalDir.subVectors(target, desired).normalize();
    }

    this.t = Math.min(1, this.t + dt / this.dur);
    if (this.t >= 1) {
      camera.position.copy(this.goal);
      this.dir.copy(this.goalDir);
    } else {
      const e = this.curve(this.t), dyaw = cam.yaw - this.from.yaw;
      this.off.copy(this.from.off).applyAxisAngle(UP, dyaw).lerp(this.goal.sub(this.eye), e);
      camera.position.addVectors(this.eye, this.off);
      const b = this.blocked(this.eye, camera.position);
      if (b < 1) camera.position.lerpVectors(this.eye, camera.position, Math.max(0, b - 0.04));
      this.dir.copy(this.from.dir).applyAxisAngle(UP, dyaw);
      this.q.setFromUnitVectors(this.dir, this.goalDir);
      this.dir.applyQuaternion(this.qt.identity().slerp(this.q, e));
      fov = this.from.fov + (fov - this.from.fov) * e;
    }
    fov += 7 * (P.slide || 0);
    fov = Math.max(fov, Math.min(fov + this.ctx.speedFov() * (1 - cam.ads), 120));
    const zoom = this.ctx.photo?.().lens || 1;
    if (zoom > 1.001) fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) / zoom));
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    cam.fpView = (mode === 'fp' || this.t < 1) && camera.position.distanceToSquared(this.eye) < HIDE_R * HIDE_R;
    const table = this.ctx.focus?.();
    const focus = table || (this.ctx.selfie?.() ? null : this.ctx.held?.());
    avatar.setVisible(table ? !cam.fpView && !(table.k > 0.4) : !cam.fpView || focus?.k > 0.4);
    if (this.ctx.photo?.().active) avatar.tag.visible = false;
    this.ctx.vehicles.cockpit(D && cam.fpView ? D.it : null, D?.steer, D?.idx);
    const flip = mode === 'fp' && !D ? this.ctx.flip() : 0;
    if (flip && this.ctx.rolling()) {
      const r = ROLL_R * Math.sin(flip);
      camera.position.x += Math.sin(P.heading) * r;
      camera.position.z += Math.cos(P.heading) * r;
      camera.position.y -= ROLL_DIP * (1 - Math.cos(flip));
    }
    camera.lookAt(this.dir.add(camera.position));
    if (D && mode === 'fp') camera.quaternion.premultiply(this.tilt);
    if (flip) camera.rotateX(-flip);
    if (!focus) return;
    const e = easeInOut(focus.k);
    this.q.copy(camera.quaternion);
    camera.position.lerp(focus.eye, e);
    camera.lookAt(focus.at);
    camera.quaternion.copy(this.qt.copy(this.q).slerp(camera.quaternion, e));
  }
}
