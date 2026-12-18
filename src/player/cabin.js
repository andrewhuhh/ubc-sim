import * as THREE from 'three';
import { CRAFTS, SHAPE, FLOAT, HELI, FLOWN, PARKED, CABIN, LANDED, toWorld, boardSeat } from '../world/craftdata.js';
import { rests } from '../world/craftfly.js';
import { setControls, SPIN } from '../world/craftmodels.js';
import { craftSit, blankSit, seatRoot, seatEye, POSTURES } from './craftpose.js';

// Seats in the hidden aircraft (world/craftdata.js SHAPE, server/crafts.js holds who sits where). E at either door
// boards: the controls while they are free, else the door's first free seat (the region picks, craftdata boardSeat).
// E in a seat gets out at that door, only once the craft rests on the water or the ground; the passenger key moves to the next free seat. Seated, the player rides rigidly in the seat as the craft
// is drawn here, with their movement state drive = [craft, CABIN, seat, c0, c1, c2] (the pilot's live controls, or a
// passenger's posture), and every other client draws them in the same seat of the craft as it draws it (net.steer).
// Seat 0 hands the keys to player/pilot.js. Coming back after a reload ('cabin' from the region) puts the player back
// in their seat while it is free, or on the nearest open shore.

/** How near a door (m, across and up) a player stands to take a seat. */
export const DOOR = { reach: 1.9, up: 1.6 };
/** At rest: craftdata LANDED, the same for pilot and passengers. */
export const REST = LANDED;
/** The third-person chase camera per kind: distance and height of its target above the origin. */
const CHASE = [{ dist: 13, h: 2.6 }, { dist: 15, h: 2.2 }];
const ASK = 2000;
const r2 = (v) => Math.round(v * 100) / 100;
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), UP = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3();

export class Cabin {
  constructor({ crafts, world, pilot, player, avatar, net, clock, toast, tips, hint, swapHint, teleport, openGround, nearestOpen, turn }) {
    this.ctx = { crafts, world, pilot, player, avatar, net, clock, toast, tips, hint, swapHint, teleport, openGround, nearestOpen, turn };
    /** Who holds each seat (tids, 0 free), per craft, from the region's 'crew'. */
    this.crew = CRAFTS.map((c) => SHAPE[c.kind].seats.map(() => 0));
    /** Where this player sits: { i, seat }, or null. */
    this.on = null;
    this.ask = null;
    this.posture = 0;
    this.sit = blankSit();
    this.spin = CRAFTS.map(() => 0);
    this.steered = new Map();
    this.sits = new Map();
    this.due = null;
    this.played = 0;
    this._w = [0, 0, 0];
  }

  get pilot() {
    return this.ctx.pilot;
  }

  /** At boot, behind the loader: runs the flight model (pilot.warm) and every seat's posing once, so boarding and the first flown frame don't pay for cold code. */
  warm() {
    this.pilot.warm();
    const out = blankSit();
    for (let i = 0; i < CRAFTS.length; i++) {
      const kind = CRAFTS[i].kind, seats = SHAPE[kind].seats, parts = this.ctx.crafts.models[i].parts, was = { ...parts.c, spin: parts.spin, angle: parts.angle };
      for (const spin of [0.2, 0.5, 1]) setControls(parts, { c0: 0.5, c1: -0.5, c2: 0.5, throttle: 0.5, spin });
      setControls(parts, was);
      for (let k = 0; k < seats.length; k++) {
        seatRoot(kind, k, _v);
        seatEye(kind, k, _v);
        this.sitFor(i, k, [i, CABIN, k, 0.5, -0.5, 0.5], out);
      }
    }
  }

  /** Whether this player sits in a craft. */
  get seated() {
    return !!this.on;
  }

  /** Whether craft i has landed on the water or the ground here (craftfly rests: the same test as the pilot's; a parked craft rests wherever it is). */
  resting(i) {
    if (this.pilot.on === i) return this.pilot.resting();
    const { crafts, world } = this.ctx, rec = crafts.recs[i];
    return rests(i, crafts.poses[i], crafts.speed[i], world, !rec || rec[1] === PARKED, (this._sup ||= {}));
  }

  /** The door of craft i whose step the player stands by, with the seat boarding there takes (boardSeat): { i, door, seat }, or null. */
  near() {
    if (this.on) return null;
    const { crafts, player: P } = this.ctx;
    for (let i = 0; i < CRAFTS.length; i++) {
      const p = crafts.poses[i], S = SHAPE[CRAFTS[i].kind];
      if (!crafts.models[i].root.visible || Math.hypot(P.pos.x - p.x, P.pos.z - p.z) > S.L || crafts.speed[i] > REST.speed * 2) continue;
      for (const d of S.doors) {
        const [x, y, z] = toWorld(p, d.lx, d.ly, d.lz, this._w);
        if (Math.hypot(P.pos.x - x, P.pos.z - z) > DOOR.reach || Math.abs(P.pos.y - y) > DOOR.up) continue;
        const seat = boardSeat(this.crew[i], d.seats.find((k) => !this.crew[i][k]) ?? -1);
        if (seat >= 0) return { i, door: d, seat, x, z };
      }
    }
    return null;
  }

  /** The door as a faced-pick target for E, or null. */
  target() {
    const n = this.near();
    if (!n) return null;
    return { key: 'craft', x: n.x, z: n.z, r: 0.6, prompt: this.ctx.hint() + (n.seat === 0 ? ' Fly the ' : ' Board the ') + CRAFTS[n.i].name.toLowerCase(), act: () => this.claim(n.i, n.seat, true) };
  }

  get prompt() {
    if (!this.on) return null;
    const { i, seat } = this.on, swap = this.ctx.swapHint?.();
    const out = this.resting(i) ? this.ctx.hint() + ' Get out' : 'Land to get out';
    return this.free(i, seat) >= 0 && swap ? out + ' · ' + swap + ' Change seat' : out;
  }

  /** The next free seat of craft i after seat, or -1. */
  free(i, seat) {
    const c = this.crew[i];
    for (let k = 1; k < c.length; k++) {
      const n = (seat + k) % c.length;
      if (!c[n]) return n;
    }
    return -1;
  }

  /** Asks the region for seat `seat` of craft i (board: boarding from outside, the region picks the seat); offline, takes it. */
  claim(i, seat, board = false) {
    const { net, clock } = this.ctx;
    if (this.ask && performance.now() - this.ask.at < ASK) return;
    if (!net.tid) {
      this.crew[i][seat] = -1;
      if (this.on) this.crew[this.on.i][this.on.seat] = 0;
      return this.take(i, seat, null, clock());
    }
    this.ask = { i, seat, board, at: performance.now() };
    net.send('seat', [i, seat, board ? 2 : 1]);
  }

  /** E while seated: gets out once the craft rests. */
  act() {
    if (!this.on) return;
    if (!this.resting(this.on.i)) return this.ctx.toast?.('Land first');
    this.leave(true);
  }

  /** The passenger key while seated: the next free seat. */
  swap() {
    if (!this.on) return false;
    const n = this.free(this.on.i, this.on.seat);
    if (n < 0) return false;
    this.claim(this.on.i, n);
    return true;
  }

  /** Sits in seat `seat` of craft i (seat 0 takes the controls from record rec). */
  take(i, seat, rec, ms) {
    const { player: P, tips } = this.ctx, was = this.on;
    if (was && was.seat === 0 && (was.i !== i || seat !== 0)) this.pilot.stop();
    this.on = { i, seat };
    this.ctx.crafts.own = i;
    this.posture = seat === 0 ? 0 : (seat * 7 + i) % POSTURES.length;
    P.seat = { craft: i, seat };
    P.vel.set(0, 0, 0);
    if (seat === 0) {
      this.pilot.start(i, rec || this.ctx.crafts.recs[i], ms);
      tips?.show(CRAFTS[i].kind === FLOAT ? 'floatplane' : 'helicopter');
    }
  }

  /** Gets up from the seat (told: tell the region) and steps out at its door. */
  leave(tell) {
    const on = this.on;
    if (!on) return;
    const { net, player: P, crafts } = this.ctx;
    if (on.seat === 0) this.pilot.stop();
    if (tell && net.tid) net.send('seat', [on.i, on.seat, 0]);
    if (!net.tid) this.crew[on.i][on.seat] = 0;
    this.on = null;
    crafts.own = -1;
    P.seat = null;
    P.deck = null;
    const S = SHAPE[CRAFTS[on.i].kind], d = S.doors.find((o) => o.seats.includes(on.seat)) || S.doors[0], p = crafts.poses[on.i];
    const [x, y, z] = toWorld(p, d.lx + Math.sign(d.lx) * 0.35, d.ly + 0.05, d.lz, this._w);
    P.pos.set(x, Math.max(y, this.ctx.world.surface(x, z).h), z);
    P.heading = p.a + (d.lx > 0 ? Math.PI / 2 : -Math.PI / 2);
    P.grounded = false;
  }

  /**
   * The region's 'crew' for a craft: [i, tid of seat 0, ...]. The seat it gives this player is the one they sit in (a
   * board the region seated elsewhere, a change of seat); an ask stays open until answered or ASK ms old, as another
   * seat's news can arrive before its answer.
   */
  heardCrew(d, ms) {
    if (!Array.isArray(d) || !Number.isInteger(d[0]) || !this.crew[d[0]]) return;
    const i = d[0], c = this.crew[i], tid = this.ctx.net.tid;
    for (let k = 0; k < c.length; k++) c[k] = Number(d[k + 1]) || 0;
    const mine = tid ? c.indexOf(tid) : -1, a = this.ask?.i === i && performance.now() - this.ask.at < ASK ? this.ask : null;
    if (a) {
      const got = a.board ? mine >= 0 : mine === a.seat, lost = !got && (a.board ? c.every(Boolean) : c[a.seat] > 0);
      if (got || lost) this.ask = null;
      if (lost) this.ctx.toast?.(a.board ? 'No free seat' : 'That seat is taken');
    }
    if (mine >= 0 && (this.on ? this.on.i === i && this.on.seat !== mine : !!a)) return this.take(i, mine, null, ms);
    if (this.on?.i === i && tid && mine < 0) this.leave(false);
  }

  /** A craft record from the region (net 'craft' event). */
  heardCraft(rec, ms) {
    if (this.pilot.on === rec[0] && !this.pilot.heard(rec, ms)) {
      if (this.on?.seat === 0) this.leave(false);
      this.ctx.crafts.apply(rec);
      return;
    }
    if (this.pilot.on !== rec[0]) this.ctx.crafts.apply(rec);
  }

  /** A new connection: every seat free and every craft home, before the region's records. */
  reset() {
    if (this.on) this.leave(false);
    this.ask = null;
    for (const c of this.crew) c.fill(0);
    this.ctx.crafts.reset();
  }

  /** The region's 'cabin' after a reload: [i, seat] back in that seat, or [-1, x, z] the nearest shore. */
  heardBack(d) {
    if (this.played > 15) return;
    if (Array.isArray(d) && Number.isInteger(d[0]) && (d[0] >= 0 ? Number.isInteger(d[1]) : Number.isFinite(d[1]) && Number.isFinite(d[2]))) this.due = d;
  }

  /** In the fixed step: keeps a seated player in their seat; the pilot's keys fly the craft. Returns whether it held them. */
  hold(fwd, side, sprint, jump, crouch) {
    const on = this.on;
    if (!on) return false;
    const { player: P, avatar, crafts } = this.ctx;
    let c0 = this.posture, c1 = 0, c2 = 0;
    if (on.seat === 0 && this.pilot.on === on.i) {
      const kind = CRAFTS[on.i].kind;
      this.pilot.tick(fwd, side, (kind === HELI ? (jump ? 1 : 0) : jump || sprint ? 1 : 0) - (crouch ? 1 : 0));
      const D = this.pilot.shown;
      c0 = D.c0;
      c1 = D.c1;
      c2 = D.c2;
    }
    const p = this.pilot.on === on.i ? this.pilot.s : crafts.poses[on.i];
    const r = seatRoot(CRAFTS[on.i].kind, on.seat, _v);
    const [x, y, z] = toWorld(p, r.x, r.y, r.z, this._w);
    P.pos.set(x, y, z);
    P.vel.set(0, 0, 0);
    P.grounded = true;
    P.air = 0;
    P.heading = p.a;
    P.sprinting = false;
    const d = (this.net ||= [0, CABIN, 0, 0, 0, 0]);
    d[0] = on.i;
    d[2] = on.seat;
    d[3] = r2(c0);
    d[4] = r2(c1);
    d[5] = r2(c2);
    P.deck = d;
    avatar.queue('sit', 0, { craft: this.sitFor(on.i, on.seat, d) });
    return true;
  }

  /** The o.craft targets for a body in seat `seat` of craft i with drive d. */
  sitFor(i, seat, d, out = this.sit) {
    const parts = this.ctx.crafts.models[i].parts;
    return seat === 0 ? craftSit(parts, 0, { c0: d[3], c1: d[4], c2: d[5] }, out) : craftSit(parts, seat, { posture: d[3] | 0 }, out);
  }

  /** players.js: a remote body's seat in a craft ({ craft }), or null when its state isn't in one. */
  seatOf(d) {
    if (d?.[1] !== CABIN || !this.crew[d[0]] || !SHAPE[CRAFTS[d[0]].kind].seats[d[2]]) return null;
    let out = this.sits.get(d);
    if (!out) this.sits.set(d, (out = { craft: blankSit() }));
    this.sitFor(d[0], d[2], d, out.craft);
    return out;
  }

  /** Once a frame after the steps, with the fixed step's alpha: flies the pilot's craft on (pilot.frame, drawn between its ticks), poses every craft (crafts.update) and its moving parts, seats this player's body, and lands a heard restore once the game plays. */
  frame(ms, dt, playing, peers, focus, hidden, alpha = 1) {
    if (playing) this.played += dt;
    const { crafts, player: P } = this.ctx;
    const stand = this.on || P.driving || P.swimming || P.riding ? null : crafts.at(P.pos.x, P.pos.y, P.pos.z);
    if (stand) this.held = { i: stand.i, a: crafts.poses[stand.i].a };
    this.pilot.frame(ms, dt, alpha);
    crafts.update(ms, focus, hidden);
    if (stand) this.carry(stand);
    for (let i = 0; i < CRAFTS.length; i++) {
      const m = crafts.models[i];
      if (!m.root.visible) continue;
      let c = null;
      if (this.pilot.on === i) c = this.pilot.shown;
      else for (const [, peer] of peers) {
        const d = peer.state?.drive;
        if (d?.[1] === CABIN && d[0] === i && d[2] === 0) c = { c0: d[3], c1: d[4], c2: d[5] };
      }
      const flown = crafts.flown(i), kind = CRAFTS[i].kind, want = !flown ? 0 : kind === FLOAT ? 0.35 + 0.65 * Math.max(0, ((c?.c2 ?? -1) + 1) / 2) : 1;
      this.spin[i] += (want - this.spin[i]) * (1 - Math.exp(-dt / (want > this.spin[i] ? 2.5 : 5)));
      setControls(m.parts, { c0: c?.c0 || 0, c1: c?.c1 || 0, c2: kind === FLOAT ? 0 : c?.c1 || 0, throttle: kind === FLOAT ? Math.max(0, ((c?.c2 ?? -1) + 1) / 2) : Math.max(0, ((c?.c2 ?? 0) + 1) / 2), spin: this.spin[i], dt });
    }
    this.restore(playing);
    if (!this.on) return;
    const { avatar } = this.ctx, on = this.on, p = crafts.poses[on.i], r = seatRoot(CRAFTS[on.i].kind, on.seat, _v);
    const [x, y, z] = toWorld(p, r.x, r.y, r.z, this._w);
    avatar.root.position.set(x, y, z);
    avatar.root.rotation.set(p.pitch, p.a, p.roll, 'YXZ');
  }

  /**
   * Carries a player standing on a float with the craft from the pose the walk physics saw to this frame's (a taxiing
   * floatplane), body and view together, as player/aboard.js does on a charter's deck.
   */
  carry(on) {
    const { crafts, player: P, avatar, turn } = this.ctx, p = crafts.poses[on.i];
    const [x, y, z] = toWorld(p, on.lx, on.ly, on.lz, this._w), dx = x - P.pos.x, dy = y - P.pos.y, dz = z - P.pos.z;
    const da = Math.atan2(Math.sin(p.a - this.held.a), Math.cos(p.a - this.held.a));
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) + Math.abs(da) < 1e-6) return;
    P.pos.set(x, y, z);
    avatar.root.position.x += dx;
    avatar.root.position.y += dy;
    avatar.root.position.z += dz;
    P.heading += da;
    turn?.(da);
  }

  restore(playing) {
    const d = this.due;
    if (!d || !playing) return;
    this.due = null;
    const { teleport, openGround, nearestOpen } = this.ctx;
    if (d[0] >= 0 && CRAFTS[d[0]] && SHAPE[CRAFTS[d[0]].kind].seats[d[1]]) return this.take(d[0], d[1], this.ctx.crafts.recs[d[0]], this.ctx.clock());
    const at = nearestOpen(d[1], d[2], openGround);
    if (at) teleport(at.x, at.z, true);
  }

  /** Draws every other seated player in their seat of the craft as drawn here (net.steer, applied after interpolation). */
  sync(net) {
    for (const [id, peer] of net.peers) {
      if (peer.state?.drive?.[1] !== CABIN || this.steered.has(id)) continue;
      const out = { x: 0, y: 0, z: 0, heading: 0 };
      this.steered.set(id, out);
      net.steer(id, () => this.place(peer, out));
    }
    for (const id of this.steered.keys()) {
      if (net.peers.get(id)?.state?.drive?.[1] === CABIN) continue;
      net.steer(id, null);
      this.steered.delete(id);
    }
  }

  place(peer, out) {
    const d = peer.state?.drive;
    if (d?.[1] !== CABIN || !CRAFTS[d[0]] || !SHAPE[CRAFTS[d[0]].kind].seats[d[2]]) return null;
    const p = this.ctx.crafts.poses[d[0]], r = seatRoot(CRAFTS[d[0]].kind, d[2], _v);
    const [x, y, z] = toWorld(p, r.x, r.y, r.z, this._w);
    out.x = x;
    out.y = y;
    out.z = z;
    out.heading = p.a;
    return out;
  }

  /** After players.update: tilts each remote seated body with its craft. */
  attach(players) {
    for (const id of this.steered.keys()) {
      const e = players.entries?.get?.(id), d = e && this.ctx.net.peers.get(id)?.state?.drive;
      if (!e || d?.[1] !== CABIN) continue;
      const p = this.ctx.crafts.poses[d[0]];
      e.avatar.root.rotation.set(p.pitch, p.a, p.roll, 'YXZ');
    }
  }

  /** The camera's ride while seated (player/camera.js ctx.craft), or null. */
  view() {
    const on = this.on;
    if (!on) return null;
    const { crafts } = this.ctx, p = crafts.poses[on.i], kind = CRAFTS[on.i].kind, eye = seatEye(kind, on.seat, _v);
    const v = (this.cam ||= { a: 0, x: 0, y: 0, z: 0, speed: 0, camDist: 0, camH: 0, eye: [0, 0, 0], view: (e, tilt) => {
      e.fromArray(this.cam.eye);
      const q = crafts.poses[this.on.i];
      tilt.setFromEuler(_e.set(q.pitch, q.a, q.roll, 'YXZ')).multiply(_q.setFromAxisAngle(UP, -q.a));
    } });
    toWorld(p, eye.x, eye.y, eye.z, v.eye);
    v.a = p.a;
    v.x = p.x;
    v.y = p.y;
    v.z = p.z;
    v.speed = crafts.speed[on.i];
    v.camDist = CHASE[kind].dist;
    v.camH = CHASE[kind].h;
    return v;
  }
}
