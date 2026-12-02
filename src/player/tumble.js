const TURN = Math.PI * 2;
const ROPE = { k: 40, c: 9, lean: 0.02, leanMax: 0.35 };
const WHIP = { base: 1.4, extra: 1.3, from: 10, to: 30 };
const AIR = { k: 20, c: 6, drag: 0.3, roll: 8 };
const TUCK = { inertia: 0.45, torque: 9 };
const KICK = { L: 6.5, tuck: 0.55 };
const RECOVER = { time: 0.6, k: 140, c: 24, coast: 0.6 };
const LAND = { clean: 0.7, roll: 4, side: 1.2 };
const SHAPES = ['tuck', 'dive', 'spread'];
const DIVE_MAX = 1.35;

export const wrap = (a) => a - TURN * Math.round(a / TURN);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const ease = (dt, k) => 1 - Math.exp(-k * dt);

// Whole-body pitch and roll for the player on foot, about the hips.
// Pitch is positive leaning forward (a front flip); roll is positive tipping to the player's right.
// Both are unwrapped, so a flip carries the angle on by 2π, and the spin is angular momentum (lp, lr)
// over an inertia that the tuck shrinks.
export class Tumble {
  constructor() {
    this.pitch = 0;
    this.roll = 0;
    this.lp = 0;
    this.lr = 0;
    this.tuck = 0;
    this.dive = 0;
    this.spread = 0;
    this.kickT = 9;
    this.fallT = 0;
    this.heading = null;
  }

  get inertia() {
    return 1 - TUCK.inertia * this.tuck;
  }

  get wp() {
    return this.lp / this.inertia;
  }

  get wr() {
    return this.lr / this.inertia;
  }

  // Keeps the body's tilt fixed in the world when the rope swings the heading around.
  reframe(h) {
    const d = this.heading == null ? 0 : wrap(h - this.heading);
    this.heading = h;
    if (Math.abs(d) < 1e-4) return;
    const c = Math.cos(d), s = Math.sin(d), turn = (a, b) => [a * c - b * s, a * s + b * c];
    const p = wrap(this.pitch), r = wrap(this.roll);
    const [np, nr] = turn(p, r);
    this.pitch += np - p;
    this.roll += nr - r;
    [this.lp, this.lr] = turn(this.lp, this.lr);
  }

  rope(dt, P, R) {
    const h = P.heading, fx = Math.sin(h), fz = Math.cos(h), xx = Math.cos(h), xz = -Math.sin(h);
    this.reframe(h);
    const ax = R.x - P.pos.x, ay = R.y - P.pos.y - 1.2, az = R.z - P.pos.z, d = Math.hypot(ax, ay, az) || 1;
    const lf = (ax * fx + az * fz) / d, lx = (ax * xx + az * xz) / d, ly = ay / d;
    const tp = Math.atan2(lf, ly) - clamp(P.vel.y * ROPE.lean, -ROPE.leanMax, ROPE.leanMax);
    const tr = Math.atan2(-lx, Math.hypot(lf, ly));
    this.lp += (ROPE.k * wrap(tp - this.pitch) - ROPE.c * this.wp) * dt;
    this.lr += (ROPE.k * wrap(tr - this.roll) - ROPE.c * this.wr) * dt;
    this.shape(dt, 0, 0, 0);
    this.turn(dt);
    this.fallT = 0;
  }

  // Letting go whips the legs through, so a fast release keeps (and adds to) the swing's own rotation.
  release(speed) {
    const k = WHIP.base + WHIP.extra * smooth(WHIP.from, WHIP.to, speed);
    this.lp *= k;
    this.lr *= k;
    this.heading = null;
  }

  // A flip on the trick key or a double jump: back input flips backwards, side input cartwheels.
  kick(fwdIn, sideIn) {
    const side = Math.abs(sideIn) > Math.abs(fwdIn);
    if (side) this.lr += Math.sign(sideIn) * KICK.L;
    else this.lp += (fwdIn < 0 ? -1 : 1) * KICK.L;
    this.kickT = 0;
  }

  // Joins a ground roll that runs off a ledge: the roll's angle and spin carry on as a flip.
  carry(angle, rate) {
    this.pitch += angle;
    this.lp += rate * this.inertia;
  }

  // o: { vel, tuck (held), fwdIn, sideIn, impact (seconds to the ground) }
  air(dt, o) {
    const v = o.vel, hs = Math.hypot(v.x, v.z), sp = Math.abs(this.wp), sr = Math.abs(this.wr);
    this.kickT += dt;
    this.heading = null;
    this.fallT = v.y < 0 ? this.fallT + dt : 0;
    const rec = smooth(RECOVER.time, 0.15, o.impact);
    const align = smooth(5, 12, -v.y) * smooth(0.2, 0.6, this.fallT) * (1 - smooth(2.5, 6, Math.max(sp, sr))) * (1 - rec);
    const flat = 1 - smooth(3, 9, hs), slope = Math.atan2(Math.max(0, -v.y), hs);
    const tp = Math.PI / 2 + Math.min(slope * (1 - flat), DIVE_MAX);
    const held = o.tuck && rec < 0.5;
    let tp_ = AIR.k * align * wrap(tp - this.pitch) - (AIR.c * align + AIR.drag) * this.wp;
    let tr_ = AIR.roll * align * wrap(-this.roll) - (AIR.c * align + AIR.drag) * this.wr;
    if (held) {
      tp_ += o.fwdIn * TUCK.torque;
      tr_ += o.sideIn * TUCK.torque;
    }
    if (rec > 0) {
      const up = (a, w) => TURN * Math.round((a + w * o.impact * RECOVER.coast) / TURN);
      tp_ += rec * (RECOVER.k * (up(this.pitch, this.wp) - this.pitch) - RECOVER.c * this.wp);
      tr_ += rec * (RECOVER.k * (up(this.roll, this.wr) - this.roll) - RECOVER.c * this.wr);
    }
    this.lp += tp_ * dt;
    this.lr += tr_ * dt;
    this.shape(dt, held || this.kickT < KICK.tuck ? 1 - rec : 0, align * (1 - flat), align * flat);
    this.turn(dt);
  }

  shape(dt, tuck, dive, spread) {
    this.tuck += (tuck - this.tuck) * ease(dt, 12);
    this.dive += (dive - this.dive) * ease(dt, 6);
    this.spread += (spread - this.spread) * ease(dt, 6);
  }

  turn(dt) {
    const wp = this.wp, wr = this.wr;
    this.pitch += wp * dt;
    this.roll += wr * dt;
  }

  // Touchdown: 'clean' (and 'trick' after a whole flip or cartwheel) when the body came down close to upright,
  // otherwise a forgiving 'roll' when moving or a 'stumble' when not.
  land(hs) {
    const p = wrap(this.pitch), r = wrap(this.roll), off = Math.hypot(p, r), flips = Math.abs(Math.round(this.pitch / TURN)) + Math.abs(Math.round(this.roll / TURN));
    this.pitch = p;
    this.roll = r;
    this.lp = this.lr = 0;
    this.fallT = 0;
    this.kickT = 9;
    if (off < LAND.clean) return flips ? 'trick' : 'clean';
    return hs > LAND.roll && Math.abs(r) < LAND.side ? 'roll' : 'stumble';
  }

  // On the ground, swimming, climbing or riding: settle upright.
  settle(dt) {
    this.lp = this.lr = 0;
    this.fallT = 0;
    this.kickT = 9;
    this.heading = null;
    const k = Math.exp(-16 * dt);
    this.pitch = Math.abs(this.pitch) < 1e-3 ? 0 : wrap(this.pitch) * k;
    this.roll = Math.abs(this.roll) < 1e-3 ? 0 : wrap(this.roll) * k;
    this.shape(dt, 0, 0, 0);
  }

  get still() {
    return !this.pitch && !this.roll && this.tuck < 0.01 && this.dive < 0.01 && this.spread < 0.01;
  }

  // 16 bits for the relay: pitch in 8, roll in 6, and the dominant pose in 2 (0 when upright and plain).
  pack() {
    if (this.still) return 0;
    const q = (a, bits) => Math.round((wrap(a) / TURN) * (1 << bits)) & ((1 << bits) - 1);
    const w = [this.tuck, this.dive, this.spread], i = w.indexOf(Math.max(...w));
    return q(this.pitch, 8) | (q(this.roll, 6) << 8) | ((w[i] > 0.35 ? i + 1 : 0) << 14);
  }
}

export function unpackTumble(n) {
  const shape = SHAPES[((n >> 14) & 3) - 1];
  return { pitch: wrap(((n & 255) / 256) * TURN), roll: wrap((((n >> 8) & 63) / 64) * TURN), tuck: shape === 'tuck' ? 1 : 0, dive: shape === 'dive' ? 1 : 0, spread: shape === 'spread' ? 1 : 0 };
}
