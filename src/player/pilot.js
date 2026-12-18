import { CRAFTS, FLOAT, FLOWN, PARKED, homePose, turnTo } from '../world/craftdata.js';
import { newCraft, tickCraft, groundOf, place, rests } from '../world/craftfly.js';
import { packCraft, reportEvery, reconcile, easeView } from '../net/craftnet.js';

// The controls of a hidden aircraft (world/craftdata.js, server/crafts.js holds who has them): the pilot's client flies
// the craft itself in the fixed step (world/craftfly.js against world/craftworld.js) and reports it to the region about
// ten times a second in the air and once a second at rest; everyone else draws it from the region's records. A record
// naming this pilot (a grant, or a refused report) puts the craft where the region has it, eased in over 250 ms. A
// record naming anyone else, or none, ends the flight here.
//
// Keys (the movement bindings, shown on the flight card): floatplane W/S elevator (nose down, up), A/D bank (the water
// rudder afloat), Shift/C throttle up and down (it stays where it is left); helicopter W/S cyclic, A/D pedals,
// Space/C collective.

/** How fast the drawn controls (the yoke, stick and pedals, the pilot's hands and feet) follow the keys, 1/s. */
const FOLLOW = 9;
/** How far before now the still pose a pilot lets go of is dated (ms), so it holds the craft where it is until the region's next record, which is always newer. */
const HANDOVER = 1000;
/** Ticks per craft in warm(). */
const WARM = 240;

export class Pilot {
  /** crafts: world/crafts.js; world: world/craftworld.js (the flight model's env); net; clock(): server ms. */
  constructor({ crafts, world, net, clock }) {
    this.ctx = { crafts, world, net, clock };
    /** The flown craft's state (world/craftfly.js), or null. */
    this.s = null;
    this.input = { c0: 0, c1: 0, c2: 0 };
    /** The controls as drawn: they ease toward the input. */
    this.shown = { c0: 0, c1: 0, c2: 0 };
    this.view = { x: 0, y: 0, z: 0, a: 0, left: 0 };
    this.drawn = { i: 0, x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0 };
    /** The flight state's pose before the last tick: the drawn pose blends from it by the fixed step's alpha. */
    this.prev = { x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0 };
    this.sent = 0;
  }

  /** The craft this player flies, or null. */
  get on() {
    return this.s ? this.s.i : null;
  }

  /** Takes the controls of craft i from record rec (null: where it is drawn here). */
  start(i, rec, ms) {
    const { crafts, world } = this.ctx;
    this.s = newCraft(i, crafts.poses[i], world);
    if (rec && rec[12]) {
      reconcile(this.s, rec, ms, null);
      place(this.s, world);
    }
    this.input.c0 = this.input.c1 = this.input.c2 = 0;
    Object.assign(this.view, { x: 0, y: 0, z: 0, a: 0, left: 0 });
    this.sent = 0;
    this.keep();
    this.place();
    crafts.local = this.drawn;
  }

  /** Lets go: the region settles the craft from its last report (server/crafts.js); until its record comes, the craft stays drawn where it was let go. */
  stop(send = true) {
    if (!this.s) return;
    if (send && this.ctx.net.tid) this.report(this.ctx.clock());
    const { crafts } = this.ctx, s = this.s;
    this.s = null;
    if (crafts.local === this.drawn) crafts.local = null;
    const now = this.ctx.clock() || 1, tid = this.ctx.net.tid;
    if (!tid) crafts.apply([s.i, PARKED, s.x, s.y, s.z, s.a, 0, 0, 0, 0, 0, 0, now, 0, groundOf(s, this.ctx.world)]);
    else crafts.apply([s.i, FLOWN, s.x, s.y, s.z, s.a, s.pitch, s.roll, 0, 0, 0, 0, Math.max(1, now - HANDOVER), tid, groundOf(s, this.ctx.world)]);
  }

  /**
   * At boot, behind the loader: flies a scratch copy of each craft from its home for WARM ticks with every control
   * moving, so the first tick a player flies runs warm code instead of paying for it in a frame. Touches nothing shown.
   */
  warm() {
    const { world } = this.ctx, I = { c0: 0, c1: 0, c2: 0 };
    for (let i = 0; i < CRAFTS.length; i++) {
      const s = newCraft(i, homePose(i), world);
      for (let k = 0; k < WARM; k++) {
        I.c0 = Math.sin(k * 0.21);
        I.c1 = Math.sin(k * 0.13);
        I.c2 = k < WARM / 2 ? 1 : -Math.sin(k * 0.17);
        tickCraft(s, I, world);
      }
      groundOf(s, world);
      packCraft(s);
    }
  }

  /** In the fixed step: one tick of the flight model from the keys (each −1..1). */
  tick(fwd, side, up) {
    const s = this.s;
    if (!s) return;
    const I = this.input;
    I.c0 = fwd;
    I.c1 = side;
    I.c2 = up;
    this.keep();
    tickCraft(s, I, this.ctx.world);
  }

  /** Keeps the flight state's pose as the one the drawn pose blends from. */
  keep() {
    const s = this.s, q = this.prev;
    q.x = s.x;
    q.y = s.y;
    q.z = s.z;
    q.a = s.a;
    q.pitch = s.pitch;
    q.roll = s.roll;
  }

  /** A record from the region for the flown craft. Returns false when it ends the flight here. */
  heard(rec, ms) {
    const s = this.s;
    if (!s || rec[0] !== s.i) return true;
    if (rec[1] !== FLOWN || rec[13] !== this.ctx.net.tid) {
      this.stop(false);
      return false;
    }
    const q = this.prev, x = s.x, y = s.y, z = s.z, a = s.a, pitch = s.pitch, roll = s.roll;
    reconcile(s, rec, ms, this.view);
    q.x += s.x - x;
    q.y += s.y - y;
    q.z += s.z - z;
    q.a += turnTo(a, s.a);
    q.pitch += s.pitch - pitch;
    q.roll += s.roll - roll;
    return true;
  }

  /** Once a frame before crafts.update, with the fixed step's alpha: eases the drawn controls and any correction, poses the craft between its last two ticks, and reports the craft. */
  frame(ms, dt, alpha = 1) {
    const s = this.s;
    if (!s) return;
    const k = 1 - Math.exp(-FOLLOW * dt), I = this.input, D = this.shown;
    D.c0 += (I.c0 - D.c0) * k;
    D.c1 += (I.c1 - D.c1) * k;
    D.c2 += (CRAFTS[s.i].kind === FLOAT ? s.throttle * 2 - 1 - D.c2 : I.c2 - D.c2) * k;
    easeView(this.view, dt);
    this.place(alpha);
    if (this.ctx.net.tid && ms - this.sent >= reportEvery(s)) this.report(ms);
  }

  /** The drawn pose: the flight state alpha of the way from its last tick's start (as main.js draws cars), with the correction still easing in. */
  place(alpha = 1) {
    const s = this.s, q = this.prev, v = this.view, d = this.drawn, k = Math.min(1, Math.max(0, alpha));
    d.i = s.i;
    d.x = q.x + (s.x - q.x) * k + v.x;
    d.y = q.y + (s.y - q.y) * k + v.y;
    d.z = q.z + (s.z - q.z) * k + v.z;
    d.a = q.a + turnTo(q.a, s.a) * k + v.a;
    d.pitch = q.pitch + (s.pitch - q.pitch) * k;
    d.roll = q.roll + (s.roll - q.roll) * k;
  }

  report(ms) {
    this.sent = ms;
    this.ctx.net.send('craft', packCraft(this.s, groundOf(this.s, this.ctx.world)));
  }

  /** Whether the flown craft is at rest on the water or the ground (its occupants may get out). */
  resting() {
    const s = this.s;
    return !!s && (s.onWater || s.onGround) && rests(s.i, s, Math.hypot(s.vx, s.vy, s.vz), this.ctx.world, false, (s.sup ||= {}));
  }
}
