import * as THREE from 'three';
import { BALLS, KIT, SURFACE, KICK, DRIBBLE, HEADER, RESET, NET, NUDGE, SHOOT, HOLD, BOUNCE, CONTEST } from './sportsdata.js';
import { makeBall, launch, stepBall, kickVelocity, softAim, shotMark, shotVelocity } from './sportball.js';
import { colliders, STEP_UP } from '../../world/colliders.js';
import { heightAt, GROUND } from '../../world/terrain.js';
import { pointInRing } from '../../world/physics.js';
import { facing } from '../../core/interact.js';
import { serverClock } from '../../core/realtime.js';
import { bindings as K } from '../../core/bindings.js';
import { stat } from '../../core/stats.js';
import { mapIcon } from '../../ui/maptiles.js';
import { pingPong } from '../../ui/kit/meter.js';
import { ChargeRing } from './chargering.js';

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const HOME = 1, HELD = 2;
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

function basketballTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#c8642c';
  g.fillRect(0, 0, 128, 64);
  g.strokeStyle = '#2a1d16';
  g.lineWidth = 2;
  for (const x of [0, 32, 64, 96, 128]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
  g.beginPath(); g.moveTo(0, 32); g.lineTo(128, 32); g.stroke();
  for (const x of [16, 80]) { g.beginPath(); g.ellipse(x + 16, 32, 10, 30, 0, 0, Math.PI * 2); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Pickup balls on the real pitches (KIT in sportsdata.js). Run into a ball to dribble, left mouse (or the Kick
 * action) to kick, jump into it for a header. Basketballs are picked up and put down with E, bounced while moving on the
 * court, and shot by holding left mouse while a charge ring around the crosshair fills, soft-aimed at a hoop near the view's centre. Each ball is
 * simulated by every client; the last player to touch it owns it, decides goals and resets, and broadcasts its state
 * ('sportball') while it moves. Contests (CONTEST) go to the owner as 'sportsteal' and it answers the winner with 'sportgive'.
 */
export class Sports {
  constructor(ctx) {
    this.ctx = ctx;
    this.balls = [];
    this.sent = 0;
    this.time = 0;
    this.charging = null;
    this.headed = 0;
    this.held = null;
    this.hands = new THREE.Object3D();
    this.pose = null;
    this.bouncing = false;
    this.running = false;
    this.tryT = 0;
    this.tries = new Map();
    this.gotAt = -Infinity;
    this.ring = new ChargeRing();
    const geo = new THREE.SphereGeometry(1, 16, 12), skins = { soccer: soccerTexture(), basketball: basketballTexture() };
    this.places = [];
    for (const [i, kit] of KIT.entries()) {
      const v = kit.venue ? ctx.venues.find((o) => o.name === kit.venue) : ctx.venues.reduce((best, o) => (Math.hypot(o.x - kit.at[0], o.z - kit.at[1]) < Math.hypot((best?.x ?? Infinity) - kit.at[0], (best?.z ?? Infinity) - kit.at[1]) ? o : best), null);
      if (!v || (kit.at && Math.hypot(v.x - kit.at[0], v.z - kit.at[1]) > 15)) continue;
      const K = BALLS[kit.kind];
      this.places.push({ name: (kit.kind === 'soccer' ? 'Pickup soccer' : 'Pickup basketball') + (v.name ? ' · ' + v.name : ''), x: v.x, z: v.z, kind: 'club' });
      mapIcon(ctx.mapTiles, v.x, v.z, (g, x, y) => {
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.fillStyle = kit.kind === 'soccer' ? '#ffffff' : '#e07a2e';
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = '#2b2e31';
        g.stroke();
        g.beginPath();
        g.moveTo(x - 6, y);
        g.lineTo(x + 6, y);
        g.stroke();
      }, { badge: false });
      const [hx, hz] = v.spot || [v.x, v.z];
      const b = makeBall(K, hx, floor(hx, hz, Infinity) + K.r, hz);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: skins[kit.kind], roughness: 0.55, transparent: true }));
      mesh.scale.setScalar(K.r);
      mesh.castShadow = true;
      mesh.visible = false;
      ctx.scene.add(mesh);
      Object.assign(b, { id: i, venue: v, shooter: null, bounceT: 0, surface: SURFACE[v.surface] || 'grass', home: { x: b.x, y: b.y, z: b.z }, mesh, owner: null, epoch: 0, stamp: 0, last: 0, goalT: 0, fade: 0, fadeIn: 0, outT: 0, idleT: 0, off: new THREE.Vector3(), sx: b.x, sy: b.y, sz: b.z, axis: new THREE.Vector3(1, 0, 0), drawn: 0, moving: false, holder: null, thrown: -Infinity });
      this.balls.push(b);
    }
    const { net } = ctx;
    net.on('sportball', (d, id) => this.placed(d, id));
    net.on('sportgoal', (d) => this.goalSeen(d));
    net.on('sportsteal', (d, id) => this.contested(d, id));
    net.on('sportgive', (d, id) => this.given(d, id));
    net.on('join', (peer) => { for (const b of this.balls) if (b.owner === 'self' && (!b.asleep || this.away(b))) this.send(b, b.holder === 'self' ? HELD : 0, peer.id); });
    net.on('leave', (peer) => {
      for (const b of this.balls) {
        if (b.holder === peer.id) Object.assign(b, { holder: null, asleep: false, rolling: false });
        if (b.owner === peer.id) b.owner = Math.hypot(b.x - ctx.player.pos.x, b.z - ctx.player.pos.z) < NET.adopt ? 'self' : null;
      }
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
      if (b.fade || b.goalT || b.holder || b.K.hold) continue;
      const d = Math.hypot(b.x - P.pos.x, b.z - P.pos.z);
      if (d < bd && b.y - floor(b.x, b.z, b.y) < KICK.high + b.K.r) { bd = d; best = b; }
    }
    return best;
  }

  /** A kick or a shot is possible now: a basketball in hand, or a ball at the player's feet. */
  ready() {
    return !!this.held || (this.free() && !!this.atFeet(KICK.reach + 1));
  }

  press() {
    if (this.charging || !this.free() || (!this.held && !this.atFeet(KICK.reach + 1))) return;
    this.charging = { at: performance.now() };
  }

  release() {
    const c = this.charging;
    this.charging = null;
    if (!c || !this.free()) return;
    if (this.held) {
      const power = pingPong((performance.now() - c.at) / 1000, SHOOT.fill), mark = this.markFor(this.held);
      this.ring.flash(!!mark && Math.abs(power - mark.at) <= mark.tol);
      return this.shoot(power);
    }
    const b = this.atFeet(KICK.reach + 0.4);
    if (!b) return;
    this.ring.flash(false);
    const { player: P, camera } = this.ctx, dir = facing(camera, { x: 0, z: -1 }), look = camera.getWorldDirection(new THREE.Vector3());
    const v = kickVelocity(b, dir, Math.asin(Math.max(-1, Math.min(1, look.y))), (performance.now() - c.at) / 1000 / KICK.charge, Math.hypot(P.vel.x, P.vel.z), b.venue.goals);
    b.y = Math.max(b.y, floor(b.x, b.z, b.y) + b.K.r + 0.02);
    launch(b, v.x, v.y, v.z);
    this.claim(b);
    this.ctx.avatar.kick?.();
    this.ctx.sound.land?.(0.35, 'grass');
    this.ctx.tips?.hide('kick');
  }

/** The E target: put down the held ball, or the nearest loose basketball within reach to pick up. */
  target(hint) {
    if (this.held) return { prompt: hint + ' Put down', act: () => this.putDown() };
    if (!this.free()) return null;
    const P = this.ctx.player.pos;
    let best = null, bd = HOLD.reach;
    for (const b of this.balls) {
      const d = Math.hypot(b.x - P.x, b.z - P.z);
      if (!b.K.hold || b.holder || b.fade || this.time - b.thrown < HOLD.regrab || d >= bd || Math.abs(b.y - P.y) > 2.2) continue;
      bd = d;
      best = b;
    }
    return best && { key: best, x: best.x, z: best.z, prompt: hint + ' Pick up', act: () => this.pickUp(best) };
  }

  pickUp(b) {
    if (b.holder || this.held) return;
    this.ctx.clearHands?.();
    Object.assign(b, { holder: 'self', vx: 0, vy: 0, vz: 0, asleep: true, goalT: 0 });
    this.held = b;
    this.gotAt = this.time;
    this.claim(b, HELD);
    this.ctx.sound.pickup?.();
    this.ctx.tips?.show('shoot');
  }

  /** Lets go of the held ball at the player's feet, or drops it where it is when `drop`. */
  putDown(drop = false) {
    const b = this.held;
    if (!b) return;
    this.charging = null;
    this.letGo();
    const P = this.ctx.player, f = facing(this.ctx.camera, { x: 0, z: -1 });
    if (!drop) Object.assign(b, { x: P.pos.x + f.x * 0.5, z: P.pos.z + f.z * 0.5 });
    b.y = drop ? b.y : floor(b.x, b.z, P.pos.y + 1) + b.K.r;
    Object.assign(b, { holder: null, sx: b.x, sy: b.y, sz: b.z, px: b.x, py: b.y, pz: b.z, thrown: this.time });
    launch(b, 0, drop ? -0.5 : 0, 0);
    b.rolling = !drop;
    this.claim(b);
    this.ctx.tips?.hide('shoot');
  }

  /** The best release on the charge ring for a held ball soft-aimed at a hoop, or null. */
  markFor(b) {
    const hoop = this.aimed(b);
    return hoop && shotMark(Math.hypot(hoop.x - b.x, hoop.z - b.z));
  }

  /** The hoop the view is soft-aimed at for the held ball, if any. */
  aimed(b) {
    const cam = this.ctx.camera;
    return softAim(cam.getWorldPosition(new THREE.Vector3()), cam.getWorldDirection(new THREE.Vector3()), b, b.venue.hoops, SHOOT.cone, SHOOT.tilt, SHOOT.range);
  }

  shoot(power) {
    const b = this.held, P = this.ctx.player, look = this.ctx.camera.getWorldDirection(new THREE.Vector3()), hoop = this.aimed(b);
    const v = shotVelocity({ x: b.x, y: b.y, z: b.z }, facing(this.ctx.camera, { x: 0, z: -1 }), Math.asin(Math.max(-1, Math.min(1, look.y))), power, hoop, b.K);
    const run = hoop ? 0 : 0.3;
    this.letGo();
    Object.assign(b, { holder: null, sx: b.x, sy: b.y, sz: b.z, px: b.x, py: b.y, pz: b.z, thrown: this.time, shooter: 'self' });
    launch(b, v.x + P.vel.x * run, v.y, v.z + P.vel.z * run);
    b.rolling = false;
    this.claim(b);
    this.ctx.avatar.shoot?.();
    this.ctx.tips?.hide('shoot');
  }

  letGo() {
    this.held = null;
    this.pose = null;
    this.bouncing = false;
    this.ctx.avatar.prop === this.hands && this.ctx.avatar.detachFromHands();
  }

  /** Puts the held ball in the hands each frame; a busy player or one past the leash lets go. */
  carry(dt) {
    const b = this.held, av = this.ctx.avatar;
    if (!b) return;
    if (!this.free() || outside(b.venue, b.x, b.z) > RESET.leash) return this.putDown(true);
    const P = this.ctx.player, speed = Math.hypot(P.vel.x, P.vel.z);
    this.running = speed > BOUNCE.minSpeed;
    this.bouncing = !this.charging && P.grounded && this.time - this.gotAt > BOUNCE.gather && pointInRing(b.venue.ring, P.pos.x, P.pos.z);
    const pose = this.bouncing ? 'dribble' : 'showTwo';
    if (this.pose !== pose) av.prop === this.hands && av.detachFromHands();
    this.pose = pose;
    av.attachToHands(this.hands, pose, 1);
    this.hands.updateWorldMatrix(true, false);
    const at = this.hands.getWorldPosition(new THREE.Vector3()), f = facing(this.ctx.camera, { x: 0, z: -1 });
    if (this.bouncing) {
      if (this.bounce(b, at, f, speed, dt)) this.ctx.sound.land?.(0.12, 'grass');
    } else Object.assign(b, { x: at.x + f.x * b.K.r, y: at.y, z: at.z + f.z * b.K.r });
    Object.assign(b, { sx: b.x, sy: b.y, sz: b.z });
    b.off.set(0, 0, 0);
  }

  /** Bounces ball b between the hand at `at` and the floor while its holder moves along `f` at `speed`; true on the frame it meets the floor. */
  bounce(b, at, f, speed, dt) {
    const was = Math.floor(b.bounceT);
    b.bounceT += dt * (speed < BOUNCE.minSpeed ? BOUNCE.still : BOUNCE.rate + (BOUNCE.fast - BOUNCE.rate) * Math.min(1, speed / BOUNCE.fastAt));
    const u = Math.abs(Math.sin(Math.PI * b.bounceT)), lead = BOUNCE.ahead * (1 - u) * Math.min(1, speed / BOUNCE.minSpeed), x = at.x + f.x * lead, z = at.z + f.z * lead, low = floor(x, z, at.y) + b.K.r;
    Object.assign(b, { x, y: low + (Math.max(low, at.y - b.K.r) - low) * u, z });
    return Math.floor(b.bounceT + 0.5) !== Math.floor(was + 0.5) && u < 0.3;
  }

  /** A ball another player holds rides in front of their chest, or bounces beside them while they move on the court. */
  ride(b, dt) {
    const av = this.ctx.avatarOf?.(b.holder);
    if (!av) return;
    const r = av.root, a = r.rotation.y, f = { x: Math.sin(a), z: Math.cos(a) }, speed = this.peerAt(b.holder)?.speed ?? 0;
    if (pointInRing(b.venue.ring, r.position.x, r.position.z)) this.bounce(b, { x: r.position.x + f.x * 0.3 - f.z * 0.3, y: r.position.y + 1, z: r.position.z + f.z * 0.3 + f.x * 0.3 }, f, speed, dt);
    else Object.assign(b, { x: r.position.x + f.x * 0.4, y: r.position.y + 1.26, z: r.position.z + f.z * 0.4 });
    Object.assign(b, { sx: b.x, sy: b.y, sz: b.z });
    b.off.set(0, 0, 0);
  }

  /** Takes ownership of a ball after touching it and tells the players who can see it. */
  claim(b, st = 0) {
    if (b.owner !== 'self') {
      b.owner = 'self';
      b.epoch++;
    }
    b.stamp = serverClock.now();
    this.send(b, st);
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
    if (this.held === b) {
      this.charging = null;
      this.letGo();
    }
    Object.assign(b, { owner: id, epoch, stamp, x, y, z, sx: x, sy: y, sz: z, px: x, py: y, pz: z, goalT: 0, fade: 0, holder: st === HELD ? id : null });
    if (st === HOME || st === HELD || jump >= NET.snap) b.off.set(0, 0, 0);
    launch(b, vx, vy, vz);
    b.rolling = vy === 0 && y - floor(x, z, y) < b.K.r + 0.05;
    b.asleep = !vx && !vy && !vz;
  }

  goalSeen(d) {
    const b = Array.isArray(d) ? this.balls.find((o) => o.id === d[0]) : null;
    if (b) this.nudge(b, d[1] ? NUDGE.basket : NUDGE.goal);
  }

  nudge(b, text, own = false) {
    if (!own && !this.ctx.nearbyScores()) return;
    const P = this.ctx.player.pos;
    if (Math.hypot(b.x - P.x, b.z - P.z) < NET.near) this.ctx.toast(text, NUDGE.ms);
  }

  /** Player contact on one fixed step: run into a low ball to dribble it, meet a high one in the air to head it. */
  touch(b, dt) {
    if (!this.free() || b.fade || b.goalT || b.holder) return;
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

  peerAt(id) {
    for (const p of this.ctx.peers()) if (p.id === id) return p.state;
    return null;
  }

  /** This player's contact with a ball someone else holds (a steal) or one in flight (a block or catch), at most once per CONTEST.cooldown. */
  contest(b) {
    const P = this.ctx.player;
    if (this.tryT || !b.K.hold || this.held || !this.free() || b.fade || b.goalT) return;
    if (b.holder) {
      const at = b.holder !== 'self' && this.peerAt(b.holder);
      if (at && Math.hypot(at.x - P.pos.x, at.z - P.pos.z) < CONTEST.reach && Math.abs(at.y - P.pos.y) < 1.5 && Math.hypot(P.vel.x, P.vel.z) > CONTEST.minSpeed) this.attempt(b, 0);
    } else if (!P.grounded && !b.rolling && !b.asleep && !(b.shooter === 'self' && this.time - b.thrown < CONTEST.own) && Math.hypot(b.x - P.pos.x, b.y - P.pos.y - CONTEST.hands, b.z - P.pos.z) < CONTEST.block) this.attempt(b, 1);
  }

  /** Sends a try to the ball's owner, or settles it here when nobody else runs the ball. */
  attempt(b, kind) {
    this.tryT = CONTEST.cooldown;
    const to = b.holder || b.owner;
    if (to && to !== 'self') return this.ctx.net.send('sportsteal', [b.id, b.epoch, kind], to);
    const k = kind ? this.roll(b, kind, this.ctx.player.pos) : 0;
    if (k) this.given([b.id, b.epoch, k], b.owner);
  }

  /** The owner's roll for a try from a player at `at`: 0 for nothing, 1 when they take the ball, 2 when they knock it away. */
  roll(b, kind, at) {
    const r = Math.random();
    if (!kind) return this.held === b && this.time - this.gotAt >= CONTEST.grace && Math.hypot(at.x - b.x, at.z - b.z) < CONTEST.reach + 1.5 && r < (this.running ? CONTEST.steal : CONTEST.still) ? 1 : 0;
    if (b.holder || b.rolling || b.asleep || Math.hypot(at.x - b.x, at.y + CONTEST.hands - b.y, at.z - b.z) > CONTEST.block + 1.5) return 0;
    return r < CONTEST.catch ? 1 : r < CONTEST.catch + CONTEST.deflect ? 2 : 0;
  }

  /** The owner settles tries in the order they arrive, so the first contact wins; each player's own tries are spaced by the cooldown. */
  contested(d, id) {
    if (!Array.isArray(d) || d.length < 3 || !d.every(Number.isFinite)) return;
    const [i, epoch, kind] = d, b = this.balls.find((o) => o.id === i), at = this.peerAt(id);
    if (!b || !at || b.owner !== 'self' || epoch !== b.epoch || this.time - (this.tries.get(id) ?? -Infinity) < CONTEST.cooldown * 0.8) return;
    this.tries.set(id, this.time);
    const k = this.roll(b, kind ? 1 : 0, at);
    if (!k) return;
    if (this.held === b) {
      this.charging = null;
      this.letGo();
    }
    Object.assign(b, { owner: id, holder: k === 1 && !kind ? id : null });
    this.ctx.net.send('sportgive', [b.id, b.epoch, k], id);
  }

  /** The owner gave this player the ball (1) or let them knock it away (2); either way they touch it last and own it. */
  given(d, id) {
    if (!Array.isArray(d) || d.length < 3 || !d.every(Number.isFinite)) return;
    const [i, epoch, k] = d, b = this.balls.find((o) => o.id === i);
    if (!b || epoch !== b.epoch || b.owner !== id) return;
    const P = this.ctx.player.pos;
    b.holder = null;
    if (k === 1 && this.free() && !this.held) return this.pickUp(b);
    const dx = b.x - P.x, dz = b.z - P.z, l = Math.hypot(dx, dz) || 1, f = l > 0.05 ? { x: dx / l, z: dz / l } : facing(this.ctx.camera, { x: 0, z: -1 });
    Object.assign(b, { sx: b.x, sy: b.y, sz: b.z, px: b.x, py: b.y, pz: b.z, thrown: this.time, shooter: null });
    launch(b, f.x * CONTEST.knock, Math.max(1, -b.vy * 0.3), f.z * CONTEST.knock);
    b.rolling = false;
    this.claim(b);
    this.ctx.sound.land?.(0.25, 'grass');
  }

  /** One fixed step (core/fixedstep.js) for every ball near the player. */
  physics(dt) {
    this.time += dt;
    this.tryT = Math.max(0, this.tryT - dt);
    const P = this.ctx.player.pos;
    for (const b of this.balls) {
      b.sx = b.x; b.sy = b.y; b.sz = b.z;
      if (Math.hypot(b.x - P.x, b.z - P.z) < NET.near) this.contest(b);
      if (b.holder || Math.hypot(b.x - P.x, b.z - P.z) > NET.range) continue;
      this.touch(b, dt);
      const out = outside(b.venue, b.x, b.z);
      const goal = stepBall(b, dt, { floor, ray, surface: out > 2 ? 'grass' : b.surface }, b.venue.goals, b.venue.hoops);
      if (b.thud > 2 && Math.hypot(b.x - P.x, b.z - P.z) < 30) this.ctx.sound.land?.(Math.min(0.3, b.thud / 40), 'grass');
      const runs = b.owner === 'self' || b.owner === null;
      if (goal && runs && !b.goalT) {
        const hoop = !!goal.board;
        if (hoop && b.shooter === 'self' && this.time - b.thrown < NUDGE.cheer) {
          this.ctx.avatar.cheer?.();
          this.ring.tick(true);
        }
        if (!hoop) b.goalT = RESET.goal;
        this.nudge(b, hoop ? NUDGE.basket : NUDGE.goal, b.owner === 'self');
        if (b.owner === 'self') {
          this.ctx.net.send('sportgoal', [b.id, hoop ? 1 : 0]);
          stat(hoop ? 'sports.basket' : 'sports.goal');
        }
      }
      if (runs) this.referee(b, dt, out);
      if (b.owner === 'self' && !b.holder && !b.fade && (b.asleep ? b.moving : this.time - b.last >= 1 / NET.rate)) this.send(b);
      b.moving = !b.asleep;
    }
  }

  /** The owner's reset rules: after a goal, out of play, left alone, lost, or taken too far from the pitch. */
  referee(b, dt, out) {
    if (b.holder) return;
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
    this.carry(dt);
    for (const b of this.balls) {
      if (b.holder && b.holder !== 'self') this.ride(b, dt);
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
      if (d < KICK.reach + 1 && !b.fade && !b.K.hold) close = true;
    }
    if (close && this.free()) this.ctx.tips?.show('kick');
    const c = this.charging, held = (c && performance.now() - c.at) / 1000, b = c && (this.held || this.atFeet(KICK.reach + 1));
    if (b) this.ring.show(this.held ? pingPong(held, SHOOT.fill) : Math.min(1, held / KICK.charge), this.held && this.markFor(b));
    this.ring.update(dt);
  }
}
