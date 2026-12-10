// The camera mode's drone: a free camera on the movement keys that stays within REACH of the player's
// body, slows as it nears the edge, and keeps MARGIN off walls, roofs, terrain and water. The body is the
// origin, so the drone only ever sees what the player's own position already streams.
import * as THREE from 'three';

/** Hard range from the body, in metres. Inside the 40 m voice range and well inside the 160 m that
 *  multiplayer, the crowd and wildlife stream around the body, and close enough that the avatar stays
 *  a readable subject at the default lens. */
export const REACH = 32;
const SOFT = 24;
const MARGIN = 0.35;
const SPEED = 4.5;
const FAST = 12;
const ROLL_RATE = 1.1;
const HEAD = 1.2;
export const FOV = { min: 15, max: 100, start: 55 };
/** The portrait framing: how far in front of the body the drone stands, its lens, how far round from straight on, and the eye and aim heights. */
export const PORTRAIT = { dist: 3.4, fov: 26, yaw: 0.45, eye: 1.62, aim: 1.5, near: 0.9 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = THREE.MathUtils.degToRad;

export class Drone {
  constructor(ctx) {
    this.ctx = ctx;
    this.on = false;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.fov = FOV.start;
    this.dist = 0;
    this.edge = 0;
    this.home = null;
    this.body = new THREE.Vector3();
    this.want = new THREE.Vector3();
    this.next = new THREE.Vector3();
    this.probe = new THREE.Vector3();
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  start(camera) {
    this.on = true;
    this.pos.copy(camera.position);
    const dir = camera.getWorldDirection(this.probe);
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(clamp(dir.y, -1, 1));
    this.home = { pos: this.pos.clone(), yaw: this.yaw, pitch: this.pitch };
    this.reset();
  }

  stop() {
    this.on = false;
  }

  /** Back to where the drone took off, level and at the starting lens. */
  reset() {
    this.pos.copy(this.home.pos);
    this.yaw = this.home.yaw;
    this.pitch = this.home.pitch;
    this.roll = 0;
    this.fov = FOV.start;
    this.vel.set(0, 0, 0);
    this.bound(1);
  }

  /**
   * Frames the body as a portrait: in front of it and a little round to one side, at eye level, on a long lens. A wall
   * in the way brings the drone closer and widens the lens to keep the framing.
   */
  portrait() {
    const P = this.ctx.player, a = P.heading + PORTRAIT.yaw, sx = Math.sin(a), cz = Math.cos(a);
    this.probe.set(P.pos.x, P.pos.y + PORTRAIT.eye, P.pos.z);
    this.next.set(P.pos.x + sx * PORTRAIT.dist, P.pos.y + PORTRAIT.eye, P.pos.z + cz * PORTRAIT.dist);
    const free = this.ctx.rig().blocked(this.probe, this.next), d = free < 1 ? Math.max(PORTRAIT.near, PORTRAIT.dist * free - MARGIN) : PORTRAIT.dist;
    this.pos.set(P.pos.x + sx * d, P.pos.y + PORTRAIT.eye, P.pos.z + cz * d);
    this.yaw = a;
    this.pitch = Math.atan2(PORTRAIT.aim - PORTRAIT.eye, d);
    this.roll = 0;
    this.fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(rad(PORTRAIT.fov) / 2) * PORTRAIT.dist) / d)), FOV.min, FOV.max);
    this.vel.set(0, 0, 0);
    this.bound(1);
  }

  /** Mouse or touch look, in the rolled frame and slower as the lens narrows. */
  turn(dx, dy, k) {
    const s = (k * Math.tan(rad(this.fov) / 2)) / Math.tan(rad(FOV.start) / 2);
    const c = Math.cos(this.roll), n = Math.sin(this.roll);
    this.yaw -= (dx * c + dy * n) * s;
    this.pitch = clamp(this.pitch - (dy * c - dx * n) * s, -1.5, 1.5);
  }

  zoom(f) {
    this.fov = clamp(this.fov * f, FOV.min, FOV.max);
  }

  /** input: { fwd, side, up, fast, roll, zoom }, each axis from -1 to 1. */
  fly(dt, input) {
    if (!this.on) return;
    if (input.roll) this.roll = clamp(this.roll + input.roll * ROLL_RATE * dt, -Math.PI / 4, Math.PI / 4);
    if (input.zoom) this.zoom(Math.exp(-input.zoom * 1.4 * dt));
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    this.want.set(fx * input.fwd - fz * input.side, input.up, fz * input.fwd + fx * input.side);
    if (this.want.lengthSq() > 1) this.want.normalize();
    this.want.multiplyScalar(input.fast ? FAST : SPEED);
    this.vel.lerp(this.want, 1 - Math.exp(-6 * dt));
    this.origin();
    this.probe.subVectors(this.pos, this.body);
    const d = this.probe.length();
    if (d > SOFT) {
      this.probe.divideScalar(d);
      const out = this.vel.dot(this.probe), t = clamp((d - SOFT) / (REACH - SOFT), 0, 1);
      if (out > 0) this.vel.addScaledVector(this.probe, -out * t * t * (3 - 2 * t));
    }
    this.move(dt);
    this.bound(1 - Math.exp(-4 * dt));
  }

  origin() {
    const P = this.ctx.player;
    this.body.set(P.pos.x, P.pos.y + HEAD, P.pos.z);
  }

  /** Moves one axis at a time, so the drone slides along a wall instead of sticking to it. */
  move(dt) {
    const rig = this.ctx.rig();
    for (const ax of ['x', 'z', 'y']) {
      const v = this.vel[ax] * dt;
      if (!v) continue;
      this.next.copy(this.pos);
      this.next[ax] += v + Math.sign(v) * MARGIN;
      if (rig.blocked(this.pos, this.next) < 1) this.vel[ax] = 0;
      else this.pos[ax] += v;
    }
    const floor = rig.ground(this.pos.x, this.pos.z, this.pos.y + MARGIN) + MARGIN;
    if (this.pos.y < floor) {
      this.pos.y = floor;
      this.vel.y = Math.max(0, this.vel.y);
    }
  }

  /** Pulls the drone back inside REACH, blended by k (the body can move while the drone is out). */
  bound(k) {
    this.origin();
    this.probe.subVectors(this.pos, this.body);
    const d = this.probe.length();
    if (d > REACH) this.pos.lerp(this.next.copy(this.body).addScaledVector(this.probe, REACH / d), k);
    this.dist = this.pos.distanceTo(this.body);
    this.edge = clamp((this.dist - SOFT) / (REACH - SOFT), 0, 1);
  }

  aim(camera) {
    camera.position.copy(this.pos);
    camera.quaternion.setFromEuler(this.euler.set(this.pitch, this.yaw, this.roll));
    if (Math.abs(camera.fov - this.fov) > 0.001) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
  }
}
