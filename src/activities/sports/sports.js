import * as THREE from 'three';
import { BALLS, KIT, SURFACE, KICK, DRIBBLE, HEADER, RESET, NET, NUDGE } from './sportsdata.js';
import { makeBall, launch, stepBall, kickVelocity } from './sportball.js';
import { colliders, STEP_UP } from '../../world/colliders.js';
import { heightAt, GROUND } from '../../world/terrain.js';
import { pointInRing } from '../../world/physics.js';
import { facing } from '../../core/interact.js';
import { serverClock } from '../../core/realtime.js';
import { bindings as K } from '../../core/bindings.js';
import { TOUCH } from '../../core/quality.js';

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const HOME = 1;
const turn = new THREE.Quaternion();

/** Walkable height under a point: the terrain, or a top a ball at y could rest on. */
const floor = (x, z, y) => colliders.top(x, z, y - STEP_UP + 0.05, heightAt(x, z) + GROUND);
const from = { x: 0, y: 0, z: 0 }, to = { x: 0, y: 0, z: 0 }, hit = { t: 1, nx: 0, ny: 0, nz: 0 };
function ray(ax, ay, az, bx, by, bz) {
  Object.assign(from, { x: ax, y: ay, z: az });
  Object.assign(to, { x: bx, y: by, z: bz });
  const t = colliders.ray(from, to);
  if (t >= 1) return null;
  const h = colliders.hit;
  hit.t = t; hit.nx = h.nx; hit.ny = h.ny; hit.nz = h.nz;
  return hit;
}

/** Distance from a point to a venue's box, zero inside it. */
function outside(v, x, z) {
  const dx = x - v.x, dz = z - v.z, s = Math.abs(dx * v.ux + dz * v.uz) - v.L / 2, t = Math.abs(-dx * v.uz + dz * v.ux) - v.W / 2;
  return Math.hypot(Math.max(0, s), Math.max(0, t));
}

function soccerTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f2f0ea';
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#23272b';
  for (const [x, y, r] of [[16, 32, 8], [48, 14, 7], [48, 50, 7], [80, 32, 8], [112, 14, 7], [112, 50, 7], [0, 6, 5], [128, 6, 5], [64, 2, 6], [64, 62, 6]]) {
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.9);
    }
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Pickup balls on the real pitches (KIT in sportsdata.js). Run into a ball to dribble, left mouse (or the Kick
 * action) to kick, jump into it for a header. Each ball is simulated by every client; the last player to touch it
 * owns it, decides goals and resets, and broadcasts its state ('sportball') while it moves.
 */
export class Sports {
  constructor(ctx) {
    this.ctx = ctx;
    this.balls = [];
    this.sent = 0;
    this.time = 0;
    this.charging = null;
    this.headed = 0;
    const geo = new THREE.SphereGeometry(1, 16, 12), skins = { soccer: soccerTexture() };
    for (const [i, kit] of KIT.entries()) {
      const v = kit.venue ? ctx.venues.find((o) => o.name === kit.venue) : ctx.venues.reduce((best, o) => (Math.hypot(o.x - kit.at[0], o.z - kit.at[1]) < Math.hypot((best?.x ?? Infinity) - kit.at[0], (best?.z ?? Infinity) - kit.at[1]) ? o : best), null);
      if (!v || (kit.at && Math.hypot(v.x - kit.at[0], v.z - kit.at[1]) > 15)) continue;
      const K = BALLS[kit.kind];
      const b = makeBall(K, v.x, floor(v.x, v.z, Infinity) + K.r, v.z);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: skins[kit.kind], roughness: 0.55, transparent: true }));
      mesh.scale.setScalar(K.r);
      mesh.castShadow = true;
      mesh.visible = false;
      ctx.scene.add(mesh);
      Object.assign(b, { id: i, venue: v, surface: SURFACE[v.surface] || 'grass', home: { x: b.x, y: b.y, z: b.z }, mesh, owner: null, epoch: 0, stamp: 0, last: 0, goalT: 0, fade: 0, fadeIn: 0, outT: 0, idleT: 0, off: new THREE.Vector3(), sx: b.x, sy: b.y, sz: b.z, axis: new THREE.Vector3(1, 0, 0), drawn: 0, moving: false });
      this.balls.push(b);
    }
    const { net } = ctx;
    net.on('sportball', (d, id) => this.placed(d, id));
    net.on('sportgoal', (d) => this.goalSeen(d));
    net.on('join', (peer) => { for (const b of this.balls) if (b.owner === 'self' && (!b.asleep || this.away(b))) this.send(b, 0, peer.id); });
    net.on('leave', (peer) => {
      for (const b of this.balls) if (b.owner === peer.id) b.owner = Math.hypot(b.x - ctx.player.pos.x, b.z - ctx.player.pos.z) < NET.adopt ? 'self' : null;
    });
    const canvas = ctx.canvas;
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement) this.press(); });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.release(); });
    addEventListener('keydown', (e) => { if (!e.repeat && K.is(e, 'kick')) this.press(); });
    addEventListener('keyup', (e) => { if (K.is(e, 'kick')) this.release(); });
  }

  away(b) {
    return Math.hypot(b.x - b.home.x, b.z - b.home.z) > 1;
  }

  /** The player can play the ball: on foot, nothing else in hand, in play. */
  free() {
    const P = this.ctx.player;
    return this.ctx.state() === 'play' && !this.ctx.busy() && !P.riding && !P.swimming && !P.climbing;
  }

  /** The ball at the player's feet, if any. */
  atFeet(reach = KICK.reach) {
    const P = this.ctx.player;
    let best = null, bd = reach;
    for (const b of this.balls) {
      if (b.fade || b.goalT) continue;
      const d = Math.hypot(b.x - P.pos.x, b.z - P.pos.z);
      if (d < bd && b.y - floor(b.x, b.z, b.y) < KICK.high + b.K.r) { bd = d; best = b; }
    }
    return best;
  }

  press() {
    if (this.charging || !this.free() || !this.atFeet(KICK.reach + 1)) return;
    this.charging = { at: performance.now() };
  }

  release() {
    const c = this.charging;
    this.charging = null;
    if (!c || !this.free()) return;
    const b = this.atFeet(KICK.reach + 0.4);
    if (!b) return;
    const { player: P, camera } = this.ctx, dir = facing(camera, { x: 0, z: -1 }), look = camera.getWorldDirection(new THREE.Vector3());
    const v = kickVelocity(b, dir, Math.asin(Math.max(-1, Math.min(1, look.y))), (performance.now() - c.at) / 1000 / KICK.charge, Math.hypot(P.vel.x, P.vel.z), b.venue.goals);
    b.y = Math.max(b.y, floor(b.x, b.z, b.y) + b.K.r + 0.02);
    launch(b, v.x, v.y, v.z);
    this.claim(b);
    this.ctx.avatar.kick?.();
    this.ctx.sound.land?.(0.35, 'grass');
    this.ctx.tips?.hide('kick');
  }

  /** Takes ownership of a ball after touching it and tells the players who can see it. */
  claim(b) {
    if (b.owner !== 'self') {
      b.owner = 'self';
      b.epoch++;
    }
    b.stamp = serverClock.now();
    this.send(b);
  }

  send(b, st = 0, to) {
    b.last = this.time;
    this.ctx.net.send('sportball', [b.id, b.epoch, b.stamp, r2(b.x), r2(b.y), r2(b.z), r3(b.vx), r3(b.vy), r3(b.vz), st], to);
  }

  placed(d, id) {
    if (!Array.isArray(d) || d.length < 10 || !d.every(Number.isFinite)) return;
    const [i, epoch, stamp, x, y, z, vx, vy, vz, st] = d, b = this.balls.find((o) => o.id === i);
    if (!b || Math.hypot(vx, vy, vz) > NET.maxSpeed || outside(b.venue, x, z) > RESET.lost) return;
    const mine = b.owner === 'self';
    if (epoch < b.epoch || (epoch === b.epoch && (stamp < b.stamp || (stamp === b.stamp && mine && this.ctx.selfId < id)))) {
      if (mine) this.send(b, 0, id);
      return;
    }
    const jump = Math.hypot(x - b.x, y - b.y, z - b.z);
    if (st === HOME) b.fadeIn = RESET.fade;
    else if (jump < NET.snap) b.off.set(b.x - x + b.off.x, b.y - y + b.off.y, b.z - z + b.off.z);
    Object.assign(b, { owner: id, epoch, stamp, x, y, z, sx: x, sy: y, sz: z, px: x, py: y, pz: z, goalT: 0, fade: 0 });
    if (st === HOME || jump >= NET.snap) b.off.set(0, 0, 0);
    launch(b, vx, vy, vz);
    b.rolling = vy === 0 && y - floor(x, z, y) < b.K.r + 0.05;
    b.asleep = !vx && !vy && !vz;
  }

  goalSeen(d) {
    const b = Array.isArray(d) ? this.balls.find((o) => o.id === d[0]) : null;
    if (b) this.nudge(b);
  }

  nudge(b) {
    const P = this.ctx.player.pos;
    if (Math.hypot(b.x - P.x, b.z - P.z) < NET.near) this.ctx.toast(NUDGE.goal, NUDGE.ms);
  }

  /** Player contact on one fixed step: run into a low ball to dribble it, meet a high one in the air to head it. */
  touch(b, dt) {
    if (!this.free() || b.fade || b.goalT) return;
    const P = this.ctx.player, r = b.K.r, dx = b.x - P.pos.x, dz = b.z - P.pos.z, d = Math.hypot(dx, dz), up = b.y - P.pos.y;
    this.headed = Math.max(0, this.headed - dt);
    if (!P.grounded && !this.headed && Math.hypot(dx, up - HEADER.head, dz) < HEADER.reach) {
      const look = this.ctx.camera.getWorldDirection(new THREE.Vector3()), l = Math.hypot(look.x, look.z) || 1;
      const s = Math.max(HEADER.min, Math.hypot(b.vx, b.vy, b.vz) * HEADER.keep), lift = Math.max(HEADER.lift, look.y);
      launch(b, (look.x / l) * s * (1 - lift), s * lift, (look.z / l) * s * (1 - lift));
      this.headed = 0.3;
      this.claim(b);
      this.ctx.sound.land?.(0.2, 'grass');
      return;
    }
    const R = DRIBBLE.body + r;
    if (d >= R || d < 1e-4 || up > HEADER.head || up < -0.3) return;
    const nx = dx / d, nz = dz / d, pvx = P.vel.x, pvz = P.vel.z, ps = Math.hypot(pvx, pvz);
    b.x = P.pos.x + nx * R;
    b.z = P.pos.z + nz * R;
    if (up > DRIBBLE.legs) {
      const vn = b.vx * nx + b.vz * nz;
      if (vn < 0) launch(b, b.vx - 1.5 * vn * nx, b.vy, b.vz - 1.5 * vn * nz);
    } else if (ps > DRIBBLE.minSpeed && pvx * nx + pvz * nz > 0) {
      const fx = pvx / ps, fz = pvz / ps, lat = (b.x - P.pos.x) * -fz + (b.z - P.pos.z) * fx, s = ps * DRIBBLE.carry + DRIBBLE.pop, steer = lat / DRIBBLE.steer;
      launch(b, fx * s + fz * steer, Math.min(b.vy, 0), fz * s - fx * steer);
      b.rolling = true;
    } else if (b.vx * nx + b.vz * nz < 0.5) launch(b, b.vx + nx * 0.8, b.vy, b.vz + nz * 0.8);
    else return;
    if (b.owner !== 'self' || this.time - b.last > 0.08) this.claim(b);
  }

  /** One fixed step (core/fixedstep.js) for every ball near the player. */
  physics(dt) {
    this.time += dt;
    const P = this.ctx.player.pos;
    for (const b of this.balls) {
      b.sx = b.x; b.sy = b.y; b.sz = b.z;
      if (Math.hypot(b.x - P.x, b.z - P.z) > NET.range) continue;
      this.touch(b, dt);
      const out = outside(b.venue, b.x, b.z);
      const goal = stepBall(b, dt, { floor, ray, surface: out > 2 ? 'grass' : b.surface }, b.venue.goals);
      if (b.thud > 2 && Math.hypot(b.x - P.x, b.z - P.z) < 30) this.ctx.sound.land?.(Math.min(0.3, b.thud / 40), 'grass');
      const runs = b.owner === 'self' || b.owner === null;
      if (goal && runs && !b.goalT) {
        b.goalT = RESET.goal;
        this.nudge(b);
        if (b.owner === 'self') this.ctx.net.send('sportgoal', [b.id]);
      }
      if (runs) this.referee(b, dt, out);
      if (b.owner === 'self' && !b.fade && (b.asleep ? b.moving : this.time - b.last >= 1 / NET.rate)) this.send(b);
      b.moving = !b.asleep;
    }
  }

  /** The owner's reset rules: after a goal, out of play, left alone, lost, or taken too far from the pitch. */
  referee(b, dt, out) {
    if (b.goalT && (b.goalT -= dt) <= 0) {
      b.goalT = 0;
      b.fade = RESET.fade;
    }
    if (b.fade) {
      if ((b.fade -= dt) > 0) return;
      b.fade = 0;
      return this.home(b);
    }
    const lost = out > RESET.lost || b.y < floor(b.x, b.z, b.y) - 3 || this.ctx.water?.(b.x, b.z);
    if (lost) return this.home(b);
    if (!b.asleep) {
      b.outT = b.idleT = 0;
      return;
    }
    if (out > RESET.leash) return (b.fade = RESET.fade);
    const inside = pointInRing(b.venue.ring, b.x, b.z) || out < RESET.margin;
    b.outT = inside ? 0 : b.outT + dt;
    const company = this.near(b, RESET.alone);
    b.idleT = this.away(b) && !company ? b.idleT + dt : 0;
    if (b.outT >= RESET.out || b.idleT >= RESET.idle) b.fade = RESET.fade;
  }

  near(b, d) {
    const P = this.ctx.player.pos;
    if (Math.hypot(b.x - P.x, b.z - P.z) < d) return true;
    for (const p of this.ctx.peers()) if (p.state && Math.hypot(p.state.x - b.x, p.state.z - b.z) < d) return true;
    return false;
  }

  home(b) {
    Object.assign(b, { x: b.home.x, y: b.home.y, z: b.home.z, vx: 0, vy: 0, vz: 0, asleep: true, rolling: true, net: null, goalT: 0, outT: 0, idleT: 0, fadeIn: RESET.fade });
    b.off.set(0, 0, 0);
    if (b.owner === 'self') {
      b.stamp = serverClock.now();
      this.send(b, HOME);
    }
  }

  /** Draws each ball between its last two steps, eases out network corrections and fades. */
  update(dt, alpha) {
    const P = this.ctx.player.pos, ease = Math.exp(-dt / NET.blend);
    let close = false;
    for (const b of this.balls) {
      const m = b.mesh, d = Math.hypot(b.x - P.x, b.z - P.z);
      m.visible = d < NET.range;
      if (!m.visible) continue;
      b.off.multiplyScalar(ease);
      if (b.off.lengthSq() < 1e-6) b.off.set(0, 0, 0);
      m.position.set(b.sx + (b.x - b.sx) * alpha + b.off.x, b.sy + (b.y - b.sy) * alpha + b.off.y, b.sz + (b.z - b.sz) * alpha + b.off.z);
      const s = Math.hypot(b.vx, b.vz);
      if (s > 0.05) b.axis.set(b.vz / s, 0, -b.vx / s);
      m.quaternion.premultiply(turn.setFromAxisAngle(b.axis, b.spin - b.drawn));
      b.drawn = b.spin;
      if (b.fadeIn) b.fadeIn = Math.max(0, b.fadeIn - dt);
      m.material.opacity = b.fade ? b.fade / RESET.fade : 1 - b.fadeIn / RESET.fade;
      m.material.depthWrite = m.material.opacity > 0.99;
      if (d < KICK.reach + 1 && !b.fade) close = true;
    }
    if (close && !TOUCH && this.free()) this.ctx.tips?.show('kick');
  }
}
