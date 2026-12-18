import { CHARTER as C, HELM, HELMED, COASTING, hullPose, homeHull } from '../world/charterdata.js';
import { SHIP } from '../world/shipdata.js';
import { seaAt } from '../activities/fishing/offshore.js';

// A charter's helm (server/hulls.js holds who has it). The holder stands at the flybridge console and steers: forward
// opens the throttle, back brakes and then backs her down, side to side turns her. Their client moves the hull itself
// (world/charters.js `local`) and sends it to the region, about ten a second under way and once a second at rest;
// everyone else draws it from the region's records. Letting go (E, stepping off, a teleport) leaves her coasting to rest,
// where she anchors.

/** The console on the flybridge, hull-local: where the holder stands (lz) and how near a claim must be. */
export const STATION = { lz: C.cabin[1] - 1.35, ly: C.deck + C.cabin[3], reach: 1.4 };
/**
 * The foot of the flybridge ladder, hull-local, where the helm is also taken (the climb up is part of taking it): a
 * normal-gait jump doesn't reach the cabin roof, and away from her anchorage a deck walker has the normal gait.
 */
export const LADDER = { lz: C.cabin[0] - 0.6, reach: 1.1 };
/** The hull under the helm: m/s per s to speed up, to brake, and to slow with the throttle closed, astern top speed, and rad/s per s for the rudder. */
export const ENGINE = { accel: 1.4, brake: 2.2, drag: 0.25, astern: 2.5, rudder: 0.9, steer: 4 };
const SEND = { moving: 100, rest: 1000 };
const ASK = 2000;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Steps steered hull s ({ x, z, a, v, w }: centre, heading, speed along it and turn rate) dt s with throttle fwd and
 * rudder side (each -1 to 1). She stays on the sea: a step that would take her bow or centre off it, or her bow into
 * a ship (`clear`, (x, z) => false where a ship's hull stands), stops her there.
 */
export function steerHull(s, dt, fwd, side, clear = null) {
  const E = ENGINE, top = HELM.top;
  if (fwd > 0) s.v = s.v < 0 ? Math.min(0, s.v + E.brake * dt) : Math.min(top * fwd, s.v + E.accel * dt);
  else if (fwd < 0) s.v = s.v > 0 ? Math.max(0, s.v - E.brake * dt) : Math.max(-E.astern, s.v - E.accel * dt);
  else s.v = Math.sign(s.v) * Math.max(0, Math.abs(s.v) - E.drag * dt);
  s.v = Math.max(-E.astern, Math.min(top, s.v));
  const bite = Math.min(1, 0.25 + Math.abs(s.v) / E.steer) * (s.v < -0.1 ? -1 : 1);
  const want = -side * HELM.turn * bite, dw = want - s.w;
  s.w = Math.abs(dw) <= E.rudder * dt ? want : s.w + Math.sign(dw) * E.rudder * dt;
  s.w = Math.max(-HELM.turn, Math.min(HELM.turn, s.w));
  s.a += s.w * dt;
  const fx = Math.sin(s.a), fz = Math.cos(s.a), nx = s.x + fx * s.v * dt, nz = s.z + fz * s.v * dt;
  const ahead = Math.sign(s.v || 1) * (C.L / 2 + 2);
  if (seaAt(nx, nz) && seaAt(nx + fx * ahead, nz + fz * ahead) && (!clear || clear(nx + fx * ahead, nz + fz * ahead))) {
    s.x = nx;
    s.z = nz;
  } else s.v = 0;
  return s;
}

export class Helm {
  constructor({ charters, ships = null, aboard, player, avatar, net, clock, toast, tips, hint }) {
    this.ctx = { charters, ships, aboard, player, avatar, net, clock, toast, tips, hint };
    this.clear = (x, z) => !ships || ships.over(x, z, 2) < 0;
    /** The steered hull while this player holds a helm: { i, x, z, a, v, w }, or null. */
    this.s = null;
    this.ask = null;
    this.fwd = 0;
    this.side = 0;
    this.sent = 0;
    this.at = 0;
    this.off = 0;
    this._w = [0, 0, 0];
  }

  /** The charter whose helm this player holds, or null. */
  get on() {
    return this.s ? this.s.i : null;
  }

  /** The charter whose console or ladder foot the player stands at, free to claim, or -1. */
  near() {
    const on = this.ctx.aboard.on;
    if (this.s || !on || on.mark === SHIP) return -1;
    const up = on.ly >= STATION.ly - 0.6;
    return Math.hypot(on.lx, on.lz - (up ? STATION.lz : LADDER.lz)) <= (up ? STATION.reach : LADDER.reach) ? on.i : -1;
  }

  /** The console, or the ladder up to it, as a faced-pick target for E, or null. */
  target() {
    const i = this.near();
    if (i < 0) return null;
    const up = this.ctx.aboard.on.ly >= STATION.ly - 0.6;
    const [x, , z] = up ? this.ctx.charters.world(i, 0, STATION.ly, STATION.lz + 0.5, this._w) : this.ctx.charters.world(i, 0, C.deck, C.cabin[0] - 0.15, this._w);
    return { key: 'helm', x, z, r: 0.5, prompt: this.ctx.hint() + ' Take the helm', act: () => this.claim(i) };
  }

  /**
   * With the rod out (the rod's prompt has no E of its own): the helm, when the player stands where it is taken, with
   * the rod's line beside it; E puts the rod away (stow) and claims. Null elsewhere.
   */
  rodTarget(rodPrompt, stow) {
    const t = this.target();
    if (!t) return null;
    const act = t.act;
    return { ...t, prompt: [t.prompt, rodPrompt].filter(Boolean).join(' · '), act: () => { stow(); act(); } };
  }

  get prompt() {
    return this.s ? this.ctx.hint() + ' Leave the helm' : null;
  }

  /** Asks the region for charter i's helm; with no region (offline), takes it. */
  claim(i) {
    const { net, clock } = this.ctx;
    if (this.ask && performance.now() - this.ask.at < ASK) return;
    if (!net.tid) return this.take(this.ctx.charters.recs[i] || null, i, clock());
    this.ask = { i, at: performance.now() };
    net.send('helm', [i, 1]);
  }

  /** Starts steering charter i from record rec (where the region has her; null: where she is drawn). */
  take(rec, i, ms) {
    const p = rec ? hullPose(rec, ms, {}) : this.ctx.charters.poses[i];
    const v = rec ? Math.hypot(rec[5], rec[6]) * Math.sign(rec[5] * Math.sin(p.a) + rec[6] * Math.cos(p.a) || 1) : 0;
    this.s = { i, x: p.x, z: p.z, a: p.a, v, w: rec ? rec[7] : 0 };
    this.sent = this.at = ms;
    this.off = 0;
    this.ctx.charters.local = this.s;
    this.ctx.tips?.show('helm');
  }

  /** A record from the region (net 'hull' event): a grant, a refusal to snap to, or news of another hull. */
  heard(rec, ms) {
    if (!Array.isArray(rec) || rec.length !== 10 || !rec.every(Number.isFinite)) return;
    const i = rec[0], mine = rec[1] === HELMED && rec[9] === this.ctx.net.tid && rec[9] > 0;
    if (this.ask?.i === i) {
      this.ask = null;
      if (mine) return this.take(rec, i, ms);
      if (rec[1] === HELMED) this.ctx.toast?.('Someone else has the helm');
    }
    if (this.s?.i === i) {
      if (mine) return this.take(rec, i, ms);
      this.drop();
    }
    this.ctx.charters.apply(rec, ms);
  }

  /** Every helm back to nobody's and every hull home: a new connection, before the region's hulls. */
  reset() {
    this.drop();
    this.ask = null;
    this.ctx.charters.reset();
  }

  drop() {
    this.s = null;
    if (this.ctx.charters.local) this.ctx.charters.local = null;
  }

  /** Lets go of the helm: she coasts on from here and anchors where she comes to rest. */
  release() {
    const s = this.s;
    if (!s) return;
    const { net, clock, charters } = this.ctx, ms = clock();
    if (net.tid) {
      this.send(ms);
      net.send('helm', [s.i, 0]);
    }
    this.drop();
    const vx = Math.sin(s.a) * s.v, vz = Math.cos(s.a) * s.v, moving = Math.abs(s.v) > 0.01 || Math.abs(s.w) > 0.001;
    charters.apply([s.i, moving ? COASTING : 0, s.x, s.z, s.a, moving ? vx : 0, moving ? vz : 0, moving ? s.w : 0, ms, 0], ms);
  }

  /** Out of bounds (world/bounds.js): lets go of the helm and the charter is home at once, as the region sends her. */
  home() {
    const s = this.s;
    if (!s) return;
    this.drop();
    this.ctx.charters.apply(homeHull(s.i), this.ctx.clock());
  }

  act() {
    if (this.s) this.release();
  }

  /** In the fixed step: while holding, takes the throttle and rudder and keeps the player at the console; a jump lets go. Returns whether it held them. */
  hold(fwd, side, jump) {
    if (!this.s) return false;
    if (jump) {
      this.release();
      return false;
    }
    this.fwd = fwd;
    this.side = side;
    const { player: P, avatar, charters } = this.ctx, a = charters.poses[this.s.i].a;
    const [x, y, z] = charters.world(this.s.i, 0, STATION.ly, STATION.lz, this._w);
    P.pos.set(x, y, z);
    P.vel.set(0, 0, 0);
    P.grounded = true;
    P.air = 0;
    P.heading = a;
    P.sprinting = false;
    avatar.queue('idle');
    avatar.root.position.copy(P.pos);
    avatar.root.rotation.set(0, a, 0);
    return true;
  }

  /** Once a frame, before charters.update: steps the steered hull to server time ms and sends it. */
  frame(ms) {
    const s = this.s;
    if (this.ask && performance.now() - this.ask.at > ASK) this.ask = null;
    if (!s) return;
    const { aboard, net } = this.ctx;
    this.off = aboard.on?.i === s.i && aboard.on.mark !== SHIP ? 0 : this.off + 1;
    if (this.off > 3 || (net.kind === 'relay' && !net.tid)) return this.off > 3 ? this.release() : this.drop();
    steerHull(s, Math.min(0.1, Math.max(0, (ms - this.at) / 1000)), this.fwd, this.side, this.clear);
    this.at = ms;
    const moving = Math.abs(s.v) > 0.05 || Math.abs(s.w) > 0.005;
    if (net.tid && ms - this.sent >= (moving ? SEND.moving : SEND.rest)) this.send(ms);
  }

  send(ms) {
    const s = this.s;
    this.sent = ms;
    this.ctx.net.send('hull', [s.i, r2(s.x), r2(s.z), r3(s.a), r2(Math.sin(s.a) * s.v), r2(Math.cos(s.a) * s.v), r3(s.w)]);
  }
}
