import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from '../world/terrain.js';
import { STEP } from '../world/physics.js';
import { colliders, SOLID, BIKE_STEP } from '../world/colliders.js';
import { bindings as K } from '../core/bindings.js';
import { boxContact, impulse, nearest } from './impact.js';
import { WADING, DRIFT } from '../world/vehicledata.js';
import { stat } from '../core/stats.js';
import { waterDrag, spray } from './wading.js';
import { GRAVITY as FALL, JUMP } from './movedata.js';
import { score, HOLD as KEEP } from '../core/interact.js';
import { lampsOf, drawnBase } from './vehiclelights.js';
import { HARD } from '../world/bounddata.js';
import { Scoot, facingOf } from './scoot.js';

const MAX_MOVE = 0.25;
const REACH = 1.7;
const GRAVITY = 22;
const CLIMB = 0.45;
const HOLD = 1.6;
const PARKED_BRAKE = 7;
/**
 * Contact grace for wheeled vehicles. Steering and traction stay at full strength for COYOTE s after the wheels leave
 * the ground and while they are within TOUCH m of it, so bumps and crests never cost control. Past that they ease over
 * FADE s down to the airborne share: AIR_STEER of the yaw rate (so landings can be lined up) and no traction. While in
 * contact, the wheels also follow ground that falls away up to STICK m/s faster than gravity allows, so the kinks of the
 * terrain grid on a hill don't launch the car.
 */
const COYOTE = 0.25;
const TOUCH = 0.35;
const FADE = 0.3;
const AIR_STEER = 0.35;
const STICK = 3;
/** A standing rider's head above a scooter's base, for the head check under ceilings. */
const RIDER_H = 1.85;
const _head = new THREE.Vector3();
export const authority = (t, gap, air) => (t <= COYOTE || gap <= TOUCH ? 1 : air + (1 - air) * Math.max(0, 1 - (t - COYOTE) / FADE));
const coast = (s) => 1.5 + 0.012 * s * s;
const CLAIM_MS = 2000;
const RACE = 600;
const CLASH = 3000;
const NEAR = 100;
const r2 = (v) => Math.round(v * 100) / 100;
const tmp = new THREE.Vector3();
const bell = (u) => u * u * Math.exp(2 * (1 - u));
const hullDrag = (B, s) => 0.15 + B.drag[0] * s + B.drag[1] * s * s + (B.plane ? B.hump * bell(s / B.plane) : 0);

export class Driving {
  constructor(ctx) {
    this.ctx = ctx;
    this.it = null;
    this.idx = 0;
    this.pax = null;
    this.remoteSeat = new Map();
    this.S = null;
    this.vx = this.vz = this.vy = 0;
    this.steer = 0;
    this.speed = 0;
    this.spin = 0;
    this.slip = 0;
    this.lean = 0;
    this.loose = new Map();
    this.drowned = new Map();
    this.sinking = new Map();
    this.cand = null;
    this.candD = Infinity;
    this.checkedAt = 0;
    this.net = [0, 0, 0, 0, 0, 0];
    this.remote = new Map();
    this.claims = new Map();
    this.peers = null;
    this.sat = 0;
    this.clashAt = 0;
    this.engine = null;
    this.hornNode = null;
    for (const T of ctx.vehicles.kinds) {
      const r = T.W / 2, n = Math.max(2, Math.ceil((T.z1 - T.z0 - 2 * r) / r) + 1);
      T.circles = Array.from({ length: n }, (_, i) => T.z0 + r + ((T.z1 - T.z0 - 2 * r) * i) / (n - 1));
      T.door = [T.W / 2 + 0.55, T.seat[1]];
      T.wheels ??= T.axles;
      T.inertia = (T.mass * (T.L * T.L + T.W * T.W)) / 12;
    }
    this.boats = ctx.vehicles.items.filter((it) => it.T.spec.boat);
    this.loans = ctx.vehicles.items.filter((it) => it.loan);
    this.turn = 0;
  }

  spec(it) {
    return it.T.spec;
  }

  local(it, lx, lz, out) {
    const c = Math.cos(it.a), s = Math.sin(it.a);
    return out.set(it.x + lx * c + lz * s, it.y, it.z - lx * s + lz * c);
  }

  scan() {
    const { player: P, vehicles } = this.ctx;
    this.cand = this.paxCand = null;
    this.candD = this.paxD = Infinity;
    this.candSeat = this.paxSeat = 0;
    if (P.driving || P.riding || P.seat || !(P.grounded || P.swimming) || this.ctx.busy()) return;
    let drv = null, dd = REACH, ds = Infinity, pax = null, pd = REACH, pss = Infinity, ps = 0;
    const dir = this.ctx.view?.(), prev = this.picked;
    vehicles.near(P.pos.x, P.pos.z, (it) => {
      if (Math.abs(it.y - P.pos.y) > 1.6 || (P.swimming && !it.T.spec.boat)) return;
      it.T.seats.forEach((seat, i) => {
        if (this.taken(it, i) || (i === 0 && it.own && !it.mine)) return;
        const p = this.local(it, seat.board[0], seat.board[1], tmp), d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
        if (d >= REACH) return;
        const s = dir ? score({ x: it.x, z: it.z, r: it.T.W / 2 }, P.pos, dir) - (it === prev ? KEEP : 0) : d;
        if (i === 0 && s < ds) { ds = s; dd = d; drv = it; }
        if (i > 0 && s < pss) { pss = s; pd = d; pax = it; ps = i; }
      });
    });
    this.picked = drv ?? pax;
    this.paxCand = pax;
    this.paxD = pd;
    this.paxSeat = ps;
    this.cand = drv ?? pax;
    this.candSeat = drv || (pax && !this.taken(pax, 0) && !(pax.own && !pax.mine)) ? 0 : ps;
    this.candD = drv ? dd : pd;
  }

  seatOf(d) {
    const T = this.ctx.vehicles.kinds[d?.[1]], seat = T?.seats[d[5] | 0];
    if (!seat) return null;
    const lamps = d[5] | 0 ? null : lampsOf(T);
    return { pose: seat.pose ?? 'sit', tilt: !!T.spec.tilt, floor: seat.floor, lean: seat.lean, foot: !(d[5] | 0) && !!T.spec.lean, lamps, at: lamps && { x: seat.x, y: seat.y + 0.04, z: seat.z } };
  }

  /** The vehicle remote player `id` drives, as this client draws it, or null. */
  driven(id) {
    return this.remote.get(id) ?? null;
  }

  /** The vehicle the local player sits in, as a ride for the lights (player/flashlight.js), or null on foot. */
  lamps() {
    const it = this.it;
    if (!it) return null;
    const driver = this.idx ? it.driver : null, at = drawnBase(it.drawn);
    return { key: it, x: at.x, y: at.y, z: at.z, a: at.a, lamps: lampsOf(it.T), mine: !this.idx, driverLit: driver && driver !== 'self' ? !!this.peers?.get(driver)?.state?.light : null };
  }

  holder(it, i) {
    const c = this.claims.get(it.slot + ':' + i);
    return (i === 0 ? it.driver : it.pax[i]) || (c && performance.now() - c.at < CLAIM_MS ? c.id : null);
  }

  taken(it, i) {
    return !!this.holder(it, i);
  }

  get dist() {
    const now = performance.now();
    if (now - this.checkedAt > 120) {
      this.checkedAt = now;
      this.scan();
    }
    return this.cand ? this.candD : Infinity;
  }

  get prompt() {
    if (this.it) return K.hint('interact') + ' Get out' + (this.it.T.seats.length > 1 ? ' · ' + K.hint('passenger') + ' Switch seat' : '');
    if (this.dist === Infinity) return '';
    if (this.candSeat && this.cand.driver) return K.hint('passenger') + ' Ride along';
    const ride = this.paxCand && this.candSeat === 0 ? ' · ' + K.hint('passenger') + ' Ride along' : '';
    return K.hint('interact') + ' ' + (this.candSeat === 0 ? this.spec(this.cand).label : 'Take a seat') + ride;
  }

  press() {
    if (this.it) return this.ctx.locked?.() ? false : this.exit();
    this.checkedAt = 0;
    if (this.dist === Infinity) return false;
    this.enter(this.cand, this.candSeat);
    return true;
  }

  dock(it) {
    const { vehicles } = this.ctx;
    let best = null, bd = 6;
    for (const d of vehicles.docks) {
      const dist = Math.hypot(d.x - it.x, d.z - it.z);
      if (dist >= bd || vehicles.items.some((o) => o !== it && o.T === it.T && Math.hypot(o.x - d.x, o.z - d.z) < 0.45)) continue;
      bd = dist;
      best = d;
    }
    if (!best) return;
    [it.x, it.z, it.a] = [best.x, best.z, best.a];
    this.ground({ it, vx: 0, vz: 0, vy: 0 }, 1);
    it.roll = it.T.spec.kickstand;
    this.vx = this.vz = this.spin = 0;
    this.ctx.send('veh', [it.slot, r2(it.x), r2(it.z), Math.round(it.a * 1000) / 1000]);
    this.ctx.toast('Docked', 1200);
  }

  ride() {
    this.checkedAt = 0;
    if (this.dist === Infinity || !this.paxCand) return false;
    this.enter(this.paxCand, this.paxSeat);
    return true;
  }

  free() {
    const it = this.it, n = it.T.seats.length;
    for (let k = 1; k < n; k++) {
      const j = (this.idx + k) % n;
      if (!this.taken(it, j)) return j;
    }
    return -1;
  }

  swap() {
    if (!this.it) return false;
    if (this.ctx.locked?.()) {
      this.ctx.toast('Not during a race', 1200);
      return false;
    }
    const j = this.free();
    if (j < 0) return false;
    this.release();
    this.sit(this.it, j);
    this.ctx.sound.land?.(0.2, 'indoor');
    return true;
  }

  bounce() {
    this.ctx.toast('Seat taken', 1200);
    const j = this.free();
    if (j < 0) return this.exit();
    this.release();
    this.sit(this.it, j);
  }

  tell(it, i, op) {
    for (const [id, p] of this.peers || []) {
      const s = p.state;
      if (s && Math.hypot(s.x - it.x, s.z - it.z) < NEAR) this.ctx.send('seat', [it.slot, i, op], id);
    }
  }

  claim(d, from) {
    if (!Array.isArray(d)) return;
    const [slot, i, op] = d, it = this.ctx.vehicles.at(slot);
    if (!it || !Number.isInteger(i) || i < 0 || i >= it.T.seats.length) return;
    const key = slot + ':' + i, now = performance.now(), mine = this.it === it && this.idx === i;
    if (op === 0) {
      if (this.claims.get(key)?.id === from) this.claims.delete(key);
      return;
    }
    if (op < 0) {
      if (mine) this.bounce();
      return;
    }
    if (it.driver === 'self' || (mine && (!it.driver || it.driver === from))) {
      const h = this.holder(it, i);
      if (h && h !== from && (h !== 'self' || now - this.sat > RACE || this.ctx.selfId < from)) return this.ctx.send('seat', [slot, i, -1], from);
      if (mine) this.bounce();
    }
    this.claims.set(key, { id: from, at: now });
  }

  release() {
    const it = this.it;
    if (this.idx === 0) {
      this.horn(false);
      it.driver = null;
      this.roll(it, this.vx, this.vz, this.spin);
      this.vx = this.vz = 0;
      if (!this.loose.has(it.slot)) this.report(it);
    } else it.pax[this.idx] = null;
    this.tell(it, this.idx, 0);
  }

  /** Tells the region where your own personal vehicle stands now that nobody drives it (server/cars.js park). */
  report(it) {
    if (it.own && it.mine) this.ctx.send('car', [2, r2(it.x), r2(it.z), Math.round(it.a * 1000) / 1000]);
  }

  roll(it, vx, vz, spin = 0) {
    it.vx = vx;
    it.vz = vz;
    if (Math.hypot(vx, vz) > 0.3) this.loose.set(it.slot, { it, vx, vz, vy: 0, spin, slip: 0, S: it.T.spec, sent: 0, coast: true });
  }

  sit(it, idx) {
    const { avatar } = this.ctx, lb = idx ? null : this.loose.get(it.slot);
    this.it = it;
    this.idx = idx;
    this.S = this.spec(it);
    if (idx === 0) {
      it.driver = 'self';
      this.loose.delete(it.slot);
    } else it.pax[idx] = 'self';
    this.claims.delete(it.slot + ':' + idx);
    this.sat = performance.now();
    this.tell(it, idx, 1);
    this.vx = idx ? it.vx || 0 : lb?.vx || 0;
    this.vz = idx ? it.vz || 0 : lb?.vz || 0;
    this.pvx = this.vx;
    this.pvz = this.vz;
    this.vy = this.airT = this.gap = 0;
    this.steer = this.speed = this.spin = this.slip = this.lean = 0;
    this.still = false;
    this.scoot = this.S.scoot && !idx ? (this.scooter ??= new Scoot(this)) : null;
    this.scoot?.mount();
    this.net[0] = it.slot;
    this.net[1] = this.ctx.vehicles.kinds.indexOf(it.T);
    this.net[2] = it.paint;
    this.net[5] = idx;
    this.sync();
  }

  enter(it, idx = 0) {
    const { player: P, clubGear, onEnter } = this.ctx;
    if (clubGear.active && clubGear.toggle(false) === false) return false;
    P.driving = this;
    P.vel.set(0, 0, 0);
    onEnter?.();
    this.sit(it, idx);
    this.ctx.sound.land?.(0.3, 'indoor');
  }

  exit(thrown = false) {
    const { player: P, physics, vehicles, open, water } = this.ctx;
    const it = this.it;
    if (!it) return false;
    this.horn(false);
    this.scoot?.dismount();
    this.scoot = null;
    vehicles.solid(it, true);
    if (!this.idx && it.T.spec.lean) it.roll = it.T.spec.kickstand;
    if (!this.idx && it.T.spec.dock) this.dock(it);
    if (!this.idx || !it.driver) vehicles.pose(it);
    const vx = this.idx ? it.vx || 0 : this.vx, vz = this.idx ? it.vz || 0 : this.vz, fast = Math.hypot(vx, vz) > 4;
    const T = it.T, [bx, bz] = T.seats[this.idx].board, spots = [[bx, bz], [-bx, bz], [0, T.z1 + 0.8], [0, T.z0 - 0.8], [bx + Math.sign(bx), bz]];
    let pick = null;
    for (const [lx, lz] of spots) {
      const p = this.local(it, lx, lz, new THREE.Vector3());
      p.y = physics.groundAt(p.x, p.z, it.y + 0.6, heightAt(p.x, p.z));
      const q = water(p.x, p.z);
      if (!open(p.x, p.z) && (!q || p.y < q.level + 0.1)) continue;
      tmp.copy(p);
      physics.resolve(tmp, 0.4, 1.7);
      if (Math.abs(tmp.x - p.x) + Math.abs(tmp.z - p.z) < 1e-4) { pick = p; break; }
      pick ??= tmp.clone();
    }
    if (!pick) {
      pick = this.local(it, T.door[0], T.door[1], new THREE.Vector3());
      physics.resolve(pick, 0.4, 1.7);
      pick.y = physics.groundAt(pick.x, pick.z, it.y + 0.6, heightAt(pick.x, pick.z));
      if (T.spec.boat) pick.y = Math.max(pick.y, it.y);
    }
    P.pos.copy(pick);
    P.vel.set(fast ? vx * 0.6 : 0, 0, fast ? vz * 0.6 : 0);
    P.heading = it.a;
    P.grounded = true;
    P.air = 0;
    P.driving = null;
    this.ctx.avatar.root.rotation.order = 'XYZ';
    this.release();
    this.it = this.S = null;
    this.idx = 0;
    this.net[5] = 0;
    this.speed = 0;
    this.checkedAt = 0;
    this.engineOff();
    if (fast && !thrown) this.ctx.bail?.();
    return true;
  }

  /** A passenger whose vehicle has no driver. */
  get alone() {
    return !!this.it && this.idx > 0 && !this.it.driver;
  }

  /** Gets out, and sends the vehicle back where the world parked it when nobody is left aboard (the bounds return, world/bounds.js). */
  abandon() {
    const it = this.it;
    if (!it) return;
    this.exit();
    this.park(it);
  }

  /** Puts a vehicle nobody is aboard back where the world parked it, for everyone. */
  park(it) {
    if (it.driver || it.pax.some(Boolean)) return;
    this.loose.delete(it.slot);
    [it.x, it.z, it.a] = [it.home.x, it.home.z, it.home.a];
    it.vx = it.vz = 0;
    if (it.T.spec.boat) this.float((it.rest ||= { it, vx: 0, vz: 0, vy: 0 }), 1);
    else {
      it.roll = it.T.spec.kickstand ?? 0;
      this.ground({ it, vx: 0, vz: 0, vy: 0 }, 1);
    }
    this.ctx.vehicles.pose(it);
    if (it.own) this.report(it);
    else this.ctx.send('veh', [it.slot, r2(it.x), r2(it.z), Math.round(it.a * 1000) / 1000]);
  }

  eject(vx, vz) {
    const { player: P } = this.ctx;
    this.exit(true);
    P.vel.set(vx * 0.35, 4, vz * 0.35);
    P.grounded = false;
    this.ctx.bail?.();
  }

  /**
   * One fixed step for the driver's seat (a passenger follows the driver). `sprint` holds a scooter's sprint, `jump` and
   * `kick` are fresh presses, `sling` holds the web sling and `anchor()` returns its target (player/scoot.js).
   */
  step(dt, fwd, side, hand, sprint = false, jump = false, kick = false, sling = false, anchor = null) {
    const it = this.it;
    if (!it) return false;
    const { vehicles } = this.ctx;
    if (this.idx) {
      const s = it.driver && it.driver !== 'self' ? this.peers?.get(it.driver)?.state : null;
      if (s?.mode === 'drive' && s.drive?.[0] === it.slot && !(s.drive[5] | 0)) this.follow(it, s);
      this.vx = it.vx || 0;
      this.vz = it.vz || 0;
      if (this.thrown()) return true;
      this.speed = this.vx * Math.sin(it.a) + this.vz * Math.cos(it.a);
      this.sync();
      return true;
    }
    const C = this.scoot;
    if (C) {
      kick ||= this.kickPress;
      this.kickPress = false;
      C.restore();
      if (!C.input(dt, { fwd, side, sprint, jump, kick, sling, anchor })) this.hop(jump && !C.rope);
      hand = false;
    }
    vehicles.solid(it, false);
    if (C?.wall) C.wallStep(dt);
    else {
      const n = Math.min(12, Math.max(1, Math.ceil((Math.hypot(this.vx, this.vz) * dt) / MAX_MOVE)));
      for (let i = 0; i < n && !C?.wall; i++) this.integrate(dt / n, fwd, side, hand);
      if (this.thrown()) {
        vehicles.solid(it, true);
        return true;
      }
      if (!C?.wall) this.ground(this, dt);
      if (C?.rope) C.swing(dt);
    }
    C?.present(dt);
    vehicles.solid(it, true);
    vehicles.pose(it);
    this.sync();
    return true;
  }

  /** Queues a kick for the next step while driving a scooter (the kick key, left mouse or the touch button: ui/kickmeter.js). */
  pressKick() {
    if (this.scoot) this.kickPress = true;
  }

  /** The heading the camera follows: the vehicle's, or on a scooter riding a wall, along and into the wall. */
  get facing() {
    const it = this.it;
    return it ? (this.scoot?.view ? facingOf(it.pitch, it.a, it.roll) : it.a) : 0;
  }

  /**
   * A scooter's jump, the bike's (player/traverse.js move) scaled by SCOOT.hop: the jump key hops it off the ground or
   * just after leaving it, and in fun mode once more in the air. The key never brakes a scooter.
   */
  hop(jump) {
    const C = this.S.scoot, { fun, doubled } = this.ctx;
    if (!this.air) this.jumps = 1;
    if (!jump || this.stalled) return;
    if (!this.air || (!this.hopped && this.airT < JUMP.coyote)) {
      this.vy = Math.max(0, this.vy) + JUMP.bike * C.hop;
      this.air = this.hopped = true;
      this.airT = 0;
    } else if (this.jumps > 0 && fun?.()) {
      this.jumps--;
      this.vy = Math.max(this.vy, JUMP.double * C.hop);
      doubled?.(this.ctx.player.pos);
    }
  }

  /** A scooter's top speed here (vehicledata.js SCOOT): cruising or sprinting, cut off pavement and uphill, raised while a kick's boost lasts. */
  topSpeed(S, it) {
    const C = S.scoot;
    if (!C) return S.top;
    const rough = C.rough[this.ctx.surface?.(it.x, it.z)] ?? 1, up = Math.max(0, -Math.sin(it.pitch || 0));
    this.cap = rough * Math.max(C.floor, 1 - C.climb * up);
    const K = this.scoot;
    return K ? K.top(this.cap) + K.extra : S.top * this.cap;
  }

  thrown() {
    const { pvx = this.vx, pvz = this.vz } = this, eject = this.it.T.spec.eject;
    this.pvx = this.vx;
    this.pvz = this.vz;
    if (!eject || Math.hypot(this.vx - pvx, this.vz - pvz) < eject) return false;
    this.eject(pvx, pvz);
    return true;
  }

  integrate(dt, fwd, side, hand) {
    const it = this.it, S = this.S, T = it.T, { physics } = this.ctx;
    if (S.boat) return this.sail(dt, fwd, side);
    const fx = Math.sin(it.a), fz = Math.cos(it.a), lx = Math.cos(it.a), lz = -Math.sin(it.a);
    this.wade(this, dt);
    let vl = this.vx * fx + this.vz * fz, vs = this.vx * lx + this.vz * lz;
    const t = this.air ? this.airT || 0 : 0, gap = this.air ? this.gap || 0 : 0;
    const hold = this.stalled ? 0 : authority(t, gap, 0), yaw = this.stalled ? 0 : authority(t, gap, AIR_STEER);
    if (hold > 0) {
      const vl0 = vl, vs0 = vs, top = this.topSpeed(S, it);
      const K = this.scoot, glide = K ? 1 - (1 - S.scoot.kick.drag) * (K.boost > 0 ? K.lift : 0) : 1;
      if (fwd > 0) vl = vl < -0.3 ? Math.min(0, vl + S.brake * fwd * dt) : Math.min(Math.max(vl, top * fwd), vl + S.acc * fwd * Math.max(0.25, 1 - vl / top) * dt);
      else if (fwd < 0) vl = vl > 0.3 ? Math.max(0, vl + S.brake * fwd * dt) : Math.max(Math.min(vl, S.rev * fwd), vl + S.revAcc * fwd * dt);
      else vl -= Math.sign(vl) * Math.min(Math.abs(vl), (0.8 + 0.012 * vl * vl) * glide * dt);
      if (hand) vl -= Math.sign(vl) * Math.min(Math.abs(vl), 5 * dt);
      if (S.scoot && vl > top) vl = Math.max(top, vl - (K && vl <= K.top(this.cap, true) + K.extra ? S.scoot.ease : S.scoot.scrub) * dt);
      vl += 9.8 * Math.sin(it.pitch) * 0.7 * dt;
      vs *= Math.exp(-(hand ? 1.4 : S.grip) * (1 - 0.85 * this.slip) * dt);
      vl = vl0 + (vl - vl0) * hold;
      vs = vs0 + (vs - vs0) * hold;
    }
    const goal = (side * S.steer) / (1 + (vl / S.v0) ** 2);
    this.steer += (goal - this.steer) * (1 - Math.exp(-10 * dt));
    const wb = T.axles[0] - T.axles[1], w = yaw * (-vl * Math.tan(this.steer) / wb) * (hand ? 1.4 : 1);
    if (S.lean) this.lean += (Math.max(-S.lean, Math.min(S.lean, Math.atan2(-vl * w, 9.8))) - this.lean) * (1 - Math.exp(-6 * dt));
    this.still = !!S.lean && !fwd && !side && Math.abs(vl) < 0.2;
    this.vx = fx * vl + lx * vs;
    this.vz = fz * vl + lz * vs;
    const ra = T.axles[1], px = it.x, pz = it.z;
    const rx = it.x + fx * ra + this.vx * dt, rz = it.z + fz * ra + this.vz * dt;
    it.a += (w + this.spin) * dt;
    this.spin *= Math.exp(-(0.5 + 3.5 * hold) * dt);
    this.slip *= Math.exp(-2.5 * dt);
    it.x = rx - Math.sin(it.a) * ra;
    it.z = rz - Math.cos(it.a) * ra;
    const wvx = this.vx, wvz = this.vz;
    this.wallHit = null;
    this.collide(this);
    const W = this.wallHit;
    if (W && this.scoot?.meet(W.b, W.nx, W.nz, wvx, wvz)) return;
    if (!this.allowed()) {
      it.x = px;
      it.z = pz;
      this.vx = this.vz = 0;
    }
  }

  sail(dt, fwd, side) {
    const it = this.it, S = this.S, B = S.boat, fx = Math.sin(it.a), fz = Math.cos(it.a), lx = Math.cos(it.a), lz = -Math.sin(it.a);
    const t = this.keel(this, dt), drive = Math.min(...t) < B.draft, held = 1 - this.aground;
    let vl = this.vx * fx + this.vz * fz, vs = this.vx * lx + this.vz * lz;
    if (drive && fwd > 0) vl += S.acc * fwd * Math.max(0, 1 - Math.max(0, vl / S.top) ** 3) * dt;
    else if (drive && fwd < 0) vl += (vl > 0 ? S.brake : S.revAcc * Math.max(0, 1 - (vl / S.rev) ** 2)) * fwd * dt;
    vl -= Math.sign(vl) * Math.min(Math.abs(vl), hullDrag(B, Math.abs(vl)) * dt);
    vs *= Math.exp(-S.grip * dt);
    this.steer += (side - this.steer) * (1 - Math.exp(-6 * dt));
    this.turn = drive ? -this.steer * S.steer * (B.turn + (1 - B.turn) * Math.min(1, Math.abs(vl) / S.v0)) * (vl < -0.2 ? -1 : 1) * (B.carve ? Math.min(1, B.carve / (S.steer * Math.abs(vl))) : 1) * held : 0;
    this.vx = fx * vl + lx * vs;
    this.vz = fz * vl + lz * vs;
    const px = it.x, pz = it.z, pa = it.a;
    it.a += (this.turn + this.spin) * dt;
    this.spin *= Math.exp(-1.5 * dt);
    it.x += this.vx * dt;
    it.z += this.vz * dt;
    this.collide(this);
    if (!this.allowed() || this.beached(this)) {
      if (Math.hypot(this.vx, this.vz) > 2) this.bump(Math.hypot(this.vx, this.vz));
      [it.x, it.z, it.a] = [px, pz, pa];
      this.vx = this.vz = this.spin = 0;
    }
  }

  /** How far the sea floor rises above a floating keel at the bow, middle and stern, in m (negative where the hull floats clear). */
  touch(it) {
    const B = it.T.spec.boat, fx = Math.sin(it.a), fz = Math.cos(it.a), half = (it.T.z1 - it.T.z0) / 2 - 0.3;
    return [half, 0, -half].map((o) => {
      const x = it.x + fx * o, z = it.z + fz * o, q = this.ctx.water(x, z);
      return heightAt(x, z) + B.draft - (q ? q.level : WATER_LEVEL);
    });
  }

  /** Grounding drag on a boat's hull from the end leading its motion, light when it backs into deeper water; returns the touch at bow, middle and stern. */
  keel(b, dt) {
    const it = b.it, B = it.T.spec.boat, t = this.touch(it), vl = b.vx * Math.sin(it.a) + b.vz * Math.cos(it.a);
    const [lead, tail] = vl >= 0 ? [t[0], t[2]] : [t[2], t[0]], f = Math.min(1, Math.max(0, lead / 0.15)) * (lead > tail ? 1 : 0.2), s = Math.hypot(b.vx, b.vz);
    b.keelT = t;
    b.aground = f;
    b.stalled = false;
    if (f > 0 && s > 0) {
      const k = Math.max(0, s - f * (B.ground + B.groundV * s) * dt) / s;
      b.vx *= k;
      b.vz *= k;
      b.spin *= Math.exp(-4 * f * dt);
    }
    return t;
  }

  /** True once a boat's move has pushed either end further up a beach that rises `beach` m out of the water. */
  beached(b) {
    const it = b.it, B = it.T.spec.boat, t = this.touch(it), was = b.keelT ?? t;
    return [0, 2].some((i) => t[i] > B.draft + B.beach && t[i] > was[i] + 1e-4);
  }

  wade(b, dt) {
    if (b.it.T.spec.boat) return this.keel(b, dt);
    const it = b.it, T = it.T, mz = (T.z1 + T.z0) / 2, ford = T.spec.ford ?? WADING.ford;
    const w = this.ctx.water(it.x + Math.sin(it.a) * mz, it.z + Math.cos(it.a) * mz);
    b.water = w && it.y < w.level + 0.05 ? w : null;
    b.stalled = !!b.water && b.water.depth >= ford;
    if (!b.water) return;
    const f = waterDrag(Math.hypot(b.vx, b.vz), b.water.depth, ford, dt);
    b.vx *= f;
    b.vz *= f;
    b.spin *= f;
  }

  collide(b) {
    const it = b.it, T = it.T, r = T.W / 2, { physics } = this.ctx;
    this.hit = null;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      const fx = Math.sin(it.a), fz = Math.cos(it.a);
      for (const oz of T.circles) {
        const cx = it.x + fx * oz, cz = it.z + fz * oz;
        tmp.set(cx, it.y, cz);
        if (!this.walls(physics, tmp, r, T.H)) continue;
        moved = this.push(b, tmp.x - cx, tmp.z - cz) || moved;
      }
      moved = this.props(b) || moved;
      if (b === this) moved = this.riders() || moved;
      if (!moved) break;
    }
  }

  walls(physics, pos, r, height) {
    let hit = false;
    physics.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r, (b) => {
      if (b.open || b.top <= pos.y + CLIMB || pos.y + height <= b.m) return;
      const [cx, cz, d2] = physics.closest(b, pos.x, pos.z);
      const inside = physics.contains(b, pos.x, pos.z);
      if (!inside && d2 >= r * r) return;
      const d = Math.sqrt(d2);
      if (d < 1e-6) return;
      const nx = inside ? (cx - pos.x) / d : (pos.x - cx) / d, nz = inside ? (cz - pos.z) / d : (pos.z - cz) / d;
      pos.x = cx + nx * r;
      pos.z = cz + nz * r;
      this.hit = b;
      this.wallHit ??= { b, nx, nz };
      hit = true;
    });
    for (const e of physics.extra) if (e.resolve(pos, r, height)) hit = true;
    return hit;
  }

  props(b) {
    const it = b.it, T = it.T, C = colliders, ux = Math.cos(it.a), uz = -Math.sin(it.a), fx = -uz, fz = ux;
    const hx = T.W / 2, hz = (T.z1 - T.z0) / 2, mz = (T.z1 + T.z0) / 2, cx = it.x + fx * mz, cz = it.z + fz * mz;
    const ex = Math.abs(ux) * hx + Math.abs(fx) * hz, ez = Math.abs(uz) * hx + Math.abs(fz) * hz;
    const n = C.gather(cx - ex, cz - ez, cx + ex, cz + ez, SOLID), buf = C.buf, lo = it.y + BIKE_STEP + 0.05, hi = it.y + T.H;
    let moved = false;
    for (let i = 0; i < n; i++) {
      const s = buf[i];
      if (s.y1 <= lo || s.y0 >= hi || s.d?.veh === it) continue;
      const dx = s.x - cx, dz = s.z - cz;
      let px = 0, pz = 0;
      if (s.k === 1) {
        const lx = dx * ux + dz * uz, lz = dx * fx + dz * fz, qx = Math.max(-hx, Math.min(hx, lx)), qz = Math.max(-hz, Math.min(hz, lz));
        const ox = lx - qx, oz = lz - qz, d2 = ox * ox + oz * oz;
        let nx, nz, depth;
        if (d2 > 1e-9) {
          if (d2 >= s.r * s.r) continue;
          const d = Math.sqrt(d2);
          nx = -ox / d; nz = -oz / d; depth = s.r - d;
        } else if (hx - Math.abs(lx) < hz - Math.abs(lz)) {
          nx = lx > 0 ? -1 : 1; nz = 0; depth = hx - Math.abs(lx) + s.r;
        } else {
          nx = 0; nz = lz > 0 ? -1 : 1; depth = hz - Math.abs(lz) + s.r;
        }
        px = (ux * nx + fx * nz) * depth;
        pz = (uz * nx + fz * nz) * depth;
      } else {
        const vx = s.ux, vz = s.uz, wx = -s.uz, wz = s.ux;
        let best = Infinity, bx = 0, bz = 0;
        for (let k = 0; k < 4; k++) {
          const ax = k === 0 ? ux : k === 1 ? fx : k === 2 ? vx : wx, az = k === 0 ? uz : k === 1 ? fz : k === 2 ? vz : wz;
          const ra = hx * Math.abs(ux * ax + uz * az) + hz * Math.abs(fx * ax + fz * az);
          const rb = s.hx * Math.abs(vx * ax + vz * az) + s.hz * Math.abs(wx * ax + wz * az);
          const dist = dx * ax + dz * az, o = ra + rb - Math.abs(dist);
          if (o <= 0) { best = -1; break; }
          if (o < best) { best = o; bx = dist > 0 ? -ax : ax; bz = dist > 0 ? -az : az; }
        }
        if (best <= 0) continue;
        px = bx * best;
        pz = bz * best;
      }
      const pd = Math.hypot(px, pz) || 1, prop = s.c && !s.d?.veh && this.ctx.props?.contact(s, 'car', b.vx, b.vz, px / pd, pz / pd);
      if (s.d?.veh) {
        if (this.crash(b, s.d.veh, px * 1.001, pz * 1.001)) moved = true;
      } else if (prop) {
        b.vx = prop.vx;
        b.vz = prop.vz;
        if (prop.push) {
          it.x += px * 1.001;
          it.z += pz * 1.001;
          this.hit = s;
          moved = true;
        }
      } else if (this.push(b, px * 1.001, pz * 1.001)) {
        this.hit = s;
        moved = true;
      }
    }
    return moved;
  }

  push(b, dx, dz) {
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return false;
    const it = b.it;
    it.x += dx;
    it.z += dz;
    const nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz;
    if (vn < 0) {
      b.vx -= (1 + b.S.bounce) * vn * nx;
      b.vz -= (1 + b.S.bounce) * vn * nz;
      if (-vn > 3 && b === this) this.bump(-vn);
    }
    return true;
  }

  body(o) {
    if (o === this.it) return this;
    if (o.driver) return null;
    let b = this.loose.get(o.slot);
    if (!b) this.loose.set(o.slot, (b = { it: o, vx: 0, vz: 0, vy: 0, spin: 0, slip: 1, S: o.T.spec, sent: 0 }));
    return b;
  }

  crash(b, o, px, pz) {
    const d = Math.hypot(px, pz);
    if (d < 1e-6) return false;
    const it = b.it, ob = o.kinematic ? null : this.body(o), nx = px / d, nz = pz / d, mb = it.T.mass, mo = o.kinematic ? o.push : o.T.mass;
    const [ax, az] = nearest(it, o.x, o.z), [qx, qz] = nearest(o, it.x, it.z), cx = (ax + qx) / 2, cz = (az + qz) / 2;
    const A = { m: mb, I: it.T.inertia, vx: b.vx, vz: b.vz, w: b.spin, rx: cx - it.x, rz: cz - it.z };
    const B = { m: mo, I: o.kinematic ? 0 : o.T.inertia, vx: ob ? ob.vx : o.vx || 0, vz: ob ? ob.vz : o.vz || 0, w: ob ? ob.spin : 0, rx: cx - o.x, rz: cz - o.z };
    const j = impulse(A, B, nx, nz, (b.S.bounce + o.T.spec.bounce) / 2), share = mo / (mb + mo);
    it.x += px * share;
    it.z += pz * share;
    b.vx = A.vx;
    b.vz = A.vz;
    b.spin = A.w;
    b.slip = Math.max(b.slip, Math.min(1, j / mb / 4));
    if (ob) {
      o.x -= px * (1 - share);
      o.z -= pz * (1 - share);
      ob.vx = B.vx;
      ob.vz = B.vz;
      ob.spin = B.w;
      ob.slip = Math.max(ob.slip, Math.min(1, j / mo / 4));
      this.ctx.vehicles.pose(o);
    }
    if (b === this && j / mb > 1.5) this.bump(j / mb);
    this.hit = o;
    return true;
  }

  riders() {
    const it = this.it, T = it.T;
    let moved = false;
    this.ctx.riders((x, y, z, vx, vz, r, m) => {
      if (y < it.y - 1 || y > it.y + T.H) return;
      const c = boxContact(it, x, z, r);
      if (!c) return;
      const A = { m: T.mass, I: T.inertia, vx: this.vx, vz: this.vz, w: this.spin, rx: c.cx - it.x, rz: c.cz - it.z }, B = { m, vx, vz };
      impulse(A, B, -c.nx, -c.nz, 0.1);
      const share = m / (T.mass + m);
      it.x -= c.nx * c.depth * share;
      it.z -= c.nz * c.depth * share;
      this.vx = A.vx;
      this.vz = A.vz;
      this.spin = A.w;
      moved = true;
    });
    return moved;
  }

  tick(dt) {
    const { vehicles } = this.ctx, now = performance.now(), [minX, minZ, maxX, maxZ] = HARD;
    for (const k of this.ctx.kinematic?.() ?? []) {
      if (k.vx * k.vx + k.vz * k.vz < 0.04) continue;
      vehicles.near(k.x + Math.sin(k.a) * k.T.L * 0.5, k.z + Math.cos(k.a) * k.T.L * 0.5, (o) => { if (!o.driver && !o.T.spec.boat) this.body(o); });
    }
    for (const [slot, b] of this.loose) {
      const it = b.it;
      if (it.driver) {
        this.loose.delete(slot);
        continue;
      }
      const n = Math.min(12, Math.max(1, Math.ceil((Math.hypot(b.vx, b.vz) * dt) / MAX_MOVE)));
      for (let i = 0; i < n; i++) {
        const h = dt / n, s = Math.hypot(b.vx, b.vz), dec = b.S.boat ? hullDrag(b.S.boat, s) : b.coast ? coast(s) : PARKED_BRAKE, k = s > 0 ? Math.max(0, s - dec * h) / s : 0, px = it.x, pz = it.z, pa = it.a;
        b.vx *= k;
        b.vz *= k;
        b.spin *= Math.exp(-5 * h);
        this.wade(b, h);
        it.x += b.vx * h;
        it.z += b.vz * h;
        it.a += b.spin * h;
        this.collide(b);
        if (it.x < minX + 5 || it.x > maxX - 5 || it.z < minZ + 5 || it.z > maxZ - 5 || (b.S.boat && this.beached(b))) {
          it.x = px;
          it.z = pz;
          it.a = pa;
          b.vx = b.vz = b.spin = 0;
        }
      }
      this.ground(b, dt);
      vehicles.pose(it);
      const rest = Math.hypot(b.vx, b.vz) < 0.05 && Math.abs(b.spin) < 0.02;
      it.vx = rest ? 0 : b.vx;
      it.vz = rest ? 0 : b.vz;
      if (it.own) {
        if (rest) this.report(it);
      } else if (rest || now - b.sent > 100) {
        b.sent = now;
        this.ctx.send('veh', [slot, r2(it.x), r2(it.z), Math.round(it.a * 1000) / 1000]);
      }
      if (rest) this.loose.delete(slot);
    }
    for (const [slot, d] of this.drowned) {
      const it = d.it, q = this.ctx.water(it.x, it.z);
      if (!q || q.depth < (it.T.spec.ford ?? WADING.ford) || it.y > q.level) {
        this.drowned.delete(slot);
        continue;
      }
      if (it.driver || it.pax.some(Boolean)) d.t = 0;
      else if ((d.t += dt) >= WADING.respawn) {
        this.ctx.send('sunk', [slot]);
        this.sink(it, true);
      }
    }
    for (const [slot, s] of this.sinking) {
      const it = s.it;
      if (it.driver) {
        this.sinking.delete(slot);
        continue;
      }
      s.t += dt;
      it.y -= 1.2 * s.t * dt;
      it.pitch += (0.5 - it.pitch) * (1 - Math.exp(-dt));
      s.bubble -= dt;
      if (s.bubble <= 0 && this.ctx.splash) {
        s.bubble = 0.3;
        const q = this.ctx.water(it.x, it.z);
        if (q) this.ctx.splash.burst(it.x, q.level, it.z, 6, 0.5);
      }
      vehicles.pose(it);
      if (s.t < WADING.sinkTime) continue;
      this.sinking.delete(slot);
      [it.x, it.z, it.a] = [it.home.x, it.home.z, it.home.a];
      it.vx = it.vz = 0;
      it.roll = it.T.spec.kickstand ?? 0;
      this.ground({ it, vx: 0, vz: 0, vy: 0 }, 1);
      vehicles.pose(it);
      if (s.mine) this.ctx.send('veh', [slot, r2(it.x), r2(it.z), Math.round(it.a * 1000) / 1000]);
    }
    for (const it of this.loans) {
      if (it.driver || it.pax.some(Boolean) || this.loose.has(it.slot) || Math.hypot(it.x - it.home.x, it.z - it.home.z) < DRIFT.range) it.idle = 0;
      else if ((it.idle = (it.idle || 0) + dt) >= DRIFT.idle) {
        it.idle = 0;
        [it.x, it.z, it.a] = [it.home.x, it.home.z, it.home.a];
        it.vx = it.vz = it.roll = 0;
        this.ground({ it, vx: 0, vz: 0, vy: 0 }, 1);
        vehicles.pose(it);
        this.ctx.send('veh', [it.slot, r2(it.x), r2(it.z), Math.round(it.a * 1000) / 1000]);
      }
    }
    for (const it of this.boats) {
      const rest = (it.rest ||= { it, vx: 0, vz: 0, vy: 0 });
      if (it.driver || it.pax.some(Boolean) || this.loose.has(it.slot) || Math.hypot(it.x - it.home.x, it.z - it.home.z) < DRIFT.range || this.ctx.moored?.(it.x, it.z)) it.adrift = 0;
      else if ((it.adrift = (it.adrift || 0) + dt) >= DRIFT.idle) {
        it.adrift = 0;
        [it.x, it.z, it.a] = [it.home.x, it.home.z, it.home.a];
        it.vx = it.vz = 0;
        this.float(rest, 1);
        vehicles.pose(it);
        this.ctx.send('veh', [it.slot, r2(it.x), r2(it.z), Math.round(it.a * 1000) / 1000]);
      }
      if (!it.on || it.driver || this.loose.has(it.slot)) continue;
      this.float(rest, dt);
      vehicles.pose(it);
    }
    this.ctx.wake?.update(dt);
  }

  /** Adds the shown boats bobbing at their moorings, which tick moves in fixed steps, so main.js draws them through render interpolation like loose cars. */
  moving(list) {
    for (const it of this.boats) if (it.on && !it.driver && !this.loose.has(it.slot) && !list.includes(it)) list.push(it);
    return list;
  }

  sink(it, mine) {
    if (it.T.spec.boat) return;
    this.loose.delete(it.slot);
    this.drowned.delete(it.slot);
    this.sinking.set(it.slot, { it, t: 0, bubble: 0, mine });
  }

  sunk(d) {
    const it = Array.isArray(d) ? this.ctx.vehicles.items[d[0]] : null;
    if (it && !it.driver && !this.sinking.has(it.slot)) this.sink(it, false);
  }

  placed(d) {
    if (!Array.isArray(d) || !d.slice(0, 4).every(Number.isFinite)) return;
    const it = this.ctx.vehicles.items[d[0]];
    if (!it || it.driver) return;
    this.loose.delete(it.slot);
    const now = performance.now(), dt = (now - (it.placedAt || 0)) / 1000;
    if (dt > 0.05) {
      it.vx = dt < 0.5 ? (d[1] - it.x) / dt : 0;
      it.vz = dt < 0.5 ? (d[2] - it.z) / dt : 0;
      it.placedAt = now;
    }
    [, it.x, it.z, it.a] = d;
    this.ground({ it, vx: 0, vz: 0, vy: 0 }, 1);
    this.ctx.vehicles.pose(it);
  }

  /** Puts the vehicle this player drives at x, z facing a, at rest (a race's starting grid). */
  place(x, z, a) {
    const it = this.it, { vehicles } = this.ctx;
    if (!it || this.idx) return;
    this.scoot?.mount();
    vehicles.solid(it, false);
    it.x = x;
    it.z = z;
    it.a = a;
    it.y = heightAt(x, z);
    this.vx = this.vy = this.vz = this.speed = this.spin = this.steer = 0;
    this.ground(this, 1);
    vehicles.solid(it, true);
    vehicles.pose(it);
    this.sync();
  }

  allowed() {
    const it = this.it, [minX, minZ, maxX, maxZ] = HARD;
    return !(it.x < minX + 5 || it.x > maxX - 5 || it.z < minZ + 5 || it.z > maxZ - 5);
  }

  float(b, dt) {
    const it = b.it, T = it.T, B = T.spec.boat, t = this.touch(it), half = (T.z1 - T.z0) / 2 - 0.3, fx = Math.sin(it.a), fz = Math.cos(it.a);
    const q = this.ctx.water(it.x, it.z), level = q ? q.level : WATER_LEVEL, bow = level + Math.max(0, t[0]), stern = level + Math.max(0, t[2]);
    const free = 1 - Math.min(1, Math.max(0, ...t) / 0.1), now = (it.wave = dt >= 1 ? it.wave || 0 : ((it.wave || 0) + dt) % 3600), ph = it.slot * 1.37, [hb, pb, rb] = B.bob;
    const vl = b.vx * fx + b.vz * fz, speed = Math.hypot(b.vx, b.vz), w = b === this ? this.turn : b.spin || 0;
    const u = Math.max(0, vl) / (B.plane || T.spec.top), rise = B.plane ? Math.max(bell(u), (B.trim / B.rise) * Math.min(1, u)) : u;
    const y = Math.max((bow + stern) / 2, level + Math.max(0, t[1])) + hb * free * Math.sin(now * 1.3 + ph);
    const pitch = -B.rise * rise - Math.atan2(bow - stern, 2 * half) + pb * free * Math.sin(now * 0.9 + ph * 1.7);
    const roll = B.bank * Math.atan2(-vl * w, 9.8) + rb * free * Math.sin(now * 0.75 + ph * 0.6);
    const k = dt >= 1 ? 1 : 1 - Math.exp(-6 * dt), kr = dt >= 1 ? 1 : 1 - Math.exp(-3 * dt);
    it.y += (y - it.y) * k;
    it.pitch += (pitch - it.pitch) * kr;
    it.roll += (roll - it.roll) * kr;
    b.vy = 0;
    b.air = false;
    if (b === this) this.speed = vl;
    if (dt >= 1 || !free) return;
    this.wash(it, speed, level);
    const { splash } = this.ctx;
    b.sprayT = (b.sprayT || 0) - dt;
    if (splash && speed > 3 && b.sprayT <= 0) b.sprayT = spray(splash, it.x + fx * half, level, it.z + fz * half, Math.min(speed, 20) * 0.45, Math.min(1.2, T.W / 1.6));
  }

  wash(it, speed, level) {
    const back = it.T.z0 + 0.2;
    this.ctx.wake?.add(it.slot, it.x + Math.sin(it.a) * back, level + 0.1, it.z + Math.cos(it.a) * back, it.a, speed, it.T.W / 2);
  }

  ground(b, dt) {
    const it = b.it, T = it.T, { physics } = this.ctx;
    if (T.spec.boat) return this.float(b, dt);
    const c = Math.cos(it.a), s = Math.sin(it.a), hx = T.track / 2;
    let front = 0, rear = 0, left = 0, right = 0;
    for (let k = 0; k < 4; k++) {
      const lx = k & 1 ? -hx : hx, lz = k < 2 ? T.wheels[0] : T.wheels[1];
      const x = it.x + lx * c + lz * s, z = it.z - lx * s + lz * c;
      const h = physics.groundAt(x, z, it.y + CLIMB - STEP, heightAt(x, z));
      if (k < 2) front += h / 2; else rear += h / 2;
      if (k & 1) right += h / 2; else left += h / 2;
    }
    const mz = (T.z1 + T.z0) / 2, wx = it.x + s * mz, wz = it.z + c * mz, q = this.ctx.water(wx, wz);
    const float = q ? q.level - T.H * WADING.sink : -Infinity, target = Math.max((front + rear) / 2, float), wb = T.wheels[0] - T.wheels[1];
    const speed = Math.hypot(b.vx, b.vz), fall = b.air ? b.vy : 0, afloat = target === float, g = T.spec.scoot ? FALL * (b.vy < 0 ? JUMP.fall : 1) : GRAVITY;
    if (!b.air && target >= it.y + (b.vy - STICK) * dt - 0.5 * GRAVITY * HOLD * dt * dt) {
      it.y = target;
      b.vy = afloat ? 0 : ((b.vx * s + b.vz * c) * (front - rear)) / wb;
      b.airT = b.gap = 0;
    } else {
      if (!b.air) b.airT = 0;
      b.air = true;
      b.airT += dt;
      b.vy -= g * dt;
      if (q && it.y < q.level) b.vy *= Math.exp(-5 * dt);
      const fromY = it.y;
      it.y += b.vy * dt;
      if (physics.headroom?.(_head.set(it.x, it.y, it.z), fromY, T.spec.scoot ? Math.max(T.H, RIDER_H) : T.H)) {
        it.y = _head.y;
        b.vy = Math.min(0, b.vy);
      }
      b.gap = it.y - target;
      if (it.y <= target) {
        it.y = target;
        b.vy = afloat ? 0 : Math.min(0, ((b.vx * s + b.vz * c) * (front - rear)) / wb);
        b.airT = b.gap = 0;
        b.air = b.hopped = false;
        if (b === this && T.spec.scoot && fall < -4 && !afloat) this.ctx.sound.land?.(Math.min(1, -fall / 14), this.ctx.surface?.(it.x, it.z) || 'pave');
      }
    }
    const k = 1 - Math.exp(-10 * dt);
    if (!b.air) {
      it.pitch += ((afloat ? 0.06 : Math.atan2(rear - front, wb)) - it.pitch) * k;
      it.roll += ((afloat ? 0 : T.spec.lean ? (b === this ? this.lean - (T.spec.footLean || 0) * (this.ctx.avatar?.footDown || 0) : it.T.spec.kickstand) : Math.atan2(left - right, T.track)) - it.roll) * k;
    }
    const wet = !!q && it.y < q.level + 0.05, { splash, sound } = this.ctx;
    if (wet && dt < 1 && splash) {
      const size = Math.min(2, T.W / 1.6);
      if (!b.wet && (speed > 3 || fall < -3)) {
        splash.burst(wx, q.level, wz, Math.round(16 * size), Math.min(3, 0.8 + (speed - fall) * 0.06));
        sound.land?.(Math.min(1, (speed - fall) / 14), 'water');
      }
      b.sprayT = (b.sprayT || 0) - dt;
      if (b.sprayT <= 0) b.sprayT = spray(splash, wx, q.level, wz, speed, size);
    }
    b.wet = wet;
    if (afloat && dt < 1 && !it.own && !this.drowned.has(it.slot) && !this.sinking.has(it.slot)) this.drowned.set(it.slot, { it, t: 0 });
    if (b === this) this.speed = this.vx * Math.sin(it.a) + this.vz * Math.cos(it.a);
  }

  sync() {
    const it = this.it, T = it.T, { player: P, avatar } = this.ctx;
    const seat = T.seats[this.idx];
    this.ctx.vehicles.seatAt(it, seat, P.pos);
    P.vel.set(this.vx, this.vy, this.vz);
    P.heading = it.a;
    P.grounded = true;
    P.air = 0;
    P.climbing = P.swimming = false;
    P.wallrun = 0;
    const rod = this.ctx.rod?.();
    const C = this.idx ? null : this.scoot;
    avatar.queue(seat.pose ?? 'sit', 0, { vy: 0, floor: seat.floor, lean: seat.lean, still: !this.idx && this.still, kick: C?.push || 0, rope: !!C?.rope });
    avatar.root.position.copy(P.pos);
    avatar.root.rotation.set(it.pitch, rod ? rod.yaw : it.a, it.roll, 'YXZ');
    this.net[3] = Math.round(it.pitch * 1000) / 1000;
    this.net[4] = Math.round(it.roll * 1000) / 1000;
  }

  bump(v) {
    const { sound } = this.ctx;
    if (!sound.live() || performance.now() - (this.bumpAt || 0) < 250) return;
    this.bumpAt = performance.now();
    sound.thump(sound.ctx.currentTime, this.it.T.cls === 'bus' ? 55 : 80, Math.min(0.5, 0.08 + v * 0.03), 0.25, sound.out(0));
  }

  audio(dt, throttle) {
    const { sound } = this.ctx;
    if (!this.it || this.idx || this.stalled || !this.S.engine || this.ctx.rod?.() || !sound.live()) return this.engineOff();
    const ac = sound.ctx, t = ac.currentTime, [base, k] = this.S.engine;
    if (!this.engine) {
      const out = sound.out(0), g = ac.createGain(), f = ac.createBiquadFilter(), a = ac.createOscillator(), b = ac.createOscillator();
      a.type = 'sawtooth';
      b.type = 'square';
      f.type = 'lowpass';
      f.Q.value = 2;
      g.gain.value = 0;
      a.connect(f);
      b.connect(f);
      f.connect(g).connect(out);
      a.start();
      b.start();
      this.engine = { a, b, f, g, out };
    }
    const e = this.engine, v = Math.abs(this.speed), gear = this.S.geared ? v % 7.5 + v * 0.35 : v;
    const freq = base + gear * k;
    e.a.frequency.setTargetAtTime(freq, t, 0.08);
    e.b.frequency.setTargetAtTime(freq * 0.501, t, 0.08);
    const x = Math.min(1, v / this.S.top);
    e.f.frequency.setTargetAtTime(Math.min(1400, 200 + freq * 3 + throttle * 250), t, 0.1);
    e.g.gain.setTargetAtTime(0.009 + throttle * 0.003 + 0.008 * (1 - (1 - x) ** 2), t, 0.1);
  }

  engineOff() {
    const e = this.engine;
    if (!e) return;
    this.engine = null;
    const t = e.a.context.currentTime;
    e.g.gain.setTargetAtTime(0, t, 0.08);
    e.a.stop(t + 0.5);
    e.b.stop(t + 0.5);
    setTimeout(() => e.out.disconnect(), 700);
  }

  horn(on) {
    const { sound } = this.ctx;
    if (this.hornNode) {
      const h = this.hornNode, t = h.g.context.currentTime;
      this.hornNode = null;
      h.g.gain.setTargetAtTime(0, t, 0.03);
      for (const o of h.o) o.stop(t + 0.2);
      setTimeout(() => h.out.disconnect(), 400);
    }
    if (!on || !this.it || this.idx || !this.S.horn || !sound.live()) return;
    const ac = sound.ctx, t = ac.currentTime, out = sound.out(0), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 0.8;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.02);
    const o = this.S.horn.map((hz) => {
      const osc = ac.createOscillator();
      osc.type = 'square';
      osc.frequency.value = hz;
      osc.connect(f);
      osc.start(t);
      osc.stop(t + 3);
      return osc;
    });
    f.connect(g).connect(out);
    this.hornNode = { o, g, out };
  }

  syncRemote(peers) {
    const { vehicles, selfId } = this.ctx, now = performance.now();
    this.peers = peers;
    for (const [id, [it, i]] of this.remoteSeat) if (it.pax[i] === id) it.pax[i] = null;
    this.remoteSeat.clear();
    for (const [id, it] of this.remote) {
      const s = peers.get(id)?.state;
      if (s?.mode === 'drive' && s.drive?.[0] === it.slot && !(s.drive[5] | 0)) continue;
      it.driver = null;
      if (peers.has(id)) it.vx = it.vz = 0;
      else this.roll(it, it.vx || 0, it.vz || 0);
      this.remote.delete(id);
    }
    let clash = false;
    for (const [id, peer] of peers) {
      const s = peer.state, d = s?.drive;
      if (s?.mode !== 'drive' || !d) continue;
      const it = vehicles.at(d[0]), seat = d[5] | 0;
      if (!it || vehicles.kinds[d[1]] !== it.T || it.paint !== d[2] || seat >= it.T.seats.length) continue;
      if (this.it === it && this.idx === seat && selfId > id) clash = true;
      if (seat > 0) {
        if (!it.pax[seat]) {
          it.pax[seat] = id;
          this.remoteSeat.set(id, [it, seat]);
        }
        continue;
      }
      if (it.driver === 'self') continue;
      if (!it.driver) {
        it.driver = id;
        this.remote.set(id, it);
      }
      if (it.driver === id) this.follow(it, s);
    }
    this.clashAt = clash ? this.clashAt || now : 0;
    if (clash && now - this.clashAt > CLASH) this.bounce();
  }

  follow(it, s) {
    const d = s.drive;
    it.a = s.heading;
    it.vx = s.vx || 0;
    it.vz = s.vz || 0;
    this.loose.delete(it.slot);
    it.pitch = Number(d[3]) || 0;
    it.roll = Number(d[4]) || 0;
    it.x = it.y = it.z = 0;
    this.ctx.vehicles.seatAt(it, it.T.seats[0], tmp);
    it.x = s.x - tmp.x;
    it.y = s.y - tmp.y;
    it.z = s.z - tmp.z;
    this.ctx.vehicles.pose(it);
    if (it.T.spec.boat) this.wash(it, Math.hypot(it.vx, it.vz), this.ctx.water(it.x, it.z)?.level ?? WATER_LEVEL);
  }

  /** Seats the player and every remote rider on their vehicle as it is drawn this frame (after render interpolation and remote cars move), so nobody leads or lags the body. */
  attach() {
    const { vehicles, players, avatar } = this.ctx;
    const rod = this.ctx.rod?.();
    if (this.it) vehicles.sitIn(this.it, this.idx, avatar.root, rod ? rod.yaw - this.it.a : 0);
    const seat = (id, it, i) => {
      const s = this.peers?.get(id)?.state, av = players?.avatarOf(id);
      if (av && s?.mode === 'drive' && s.drive?.[0] === it.slot && (s.drive[5] | 0) === i) vehicles.sitIn(it, i, av.root);
    };
    for (const [id, it] of this.remote) seat(id, it, 0);
    for (const [id, [it, i]] of this.remoteSeat) seat(id, it, i);
  }
}
