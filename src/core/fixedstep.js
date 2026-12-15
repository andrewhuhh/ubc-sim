/** Seconds one simulation step advances. Physics runs at this rate on every display, so 30, 60 and 144 Hz play the same. */
export const STEP = 1 / 60;
/** Most steps one frame may run. A longer hitch drops the rest (brief slow motion) instead of snowballing into a spiral of death. */
export const MAX_STEPS = 5;
/** A tracked thing that moves farther than this (metres) in one step teleported or changed parent, so it shows the new state at once. */
const SNAP = 3;

/** Accumulates frame time and hands out whole fixed steps; `alpha` is how far the clock sits between the last two steps. */
export class FixedStep {
  constructor(step = STEP, max = MAX_STEPS) {
    this.step = step;
    this.max = max;
    this.acc = 0;
    this.alpha = 0;
  }

  /** Adds a frame's elapsed seconds and returns how many steps to run now. */
  advance(elapsed) {
    this.acc += Math.max(0, elapsed);
    let n = Math.floor(this.acc / this.step + 1e-6);
    if (n > this.max) {
      n = this.max;
      this.acc = n * this.step;
    }
    this.acc -= n * this.step;
    this.alpha = Math.min(1, Math.max(0, this.acc / this.step));
    return n;
  }
}

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * The state one rendered thing had after the last two steps, blended at draw time.
 * `read(out)` fills an array of numbers (position first, so a jump can be spotted) and `write(values)` shows them.
 * `angles` lists indices that wrap at 2π; `quat` is the index of an x, y, z, w quaternion.
 */
export class Track {
  constructor(read, write, { angles = [], quat = -1 } = {}) {
    this.read = read;
    this.write = write;
    this.angles = angles;
    this.quat = quat;
    this.prev = [];
    this.curr = [];
    this.shown = [];
    this.now = [];
    this.began = false;
    this.ready = false;
  }

  /** Call before the last step of a frame. */
  begin() {
    this.read(this.prev);
    this.began = true;
  }

  /** Call after the last step of a frame. */
  end() {
    this.read(this.curr);
    this.ready = this.began && this.prev.length === this.curr.length;
    this.began = false;
  }

  /** The state `alpha` of the way from the step before last to the last step. */
  at(alpha) {
    const { prev: a, curr: b, shown: s } = this;
    s.length = b.length;
    if (!this.ready || Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > SNAP) {
      for (let i = 0; i < b.length; i++) s[i] = b[i];
      return s;
    }
    for (let i = 0; i < b.length; i++) {
      const d = this.angles.includes(i) ? Math.atan2(Math.sin(b[i] - a[i]), Math.cos(b[i] - a[i])) : b[i] - a[i];
      s[i] = a[i] + d * alpha;
    }
    const q = this.quat;
    if (q >= 0) {
      const flip = a[q] * b[q] + a[q + 1] * b[q + 1] + a[q + 2] * b[q + 2] + a[q + 3] * b[q + 3] < 0 ? -1 : 1;
      let n = 0;
      for (let i = q; i < q + 4; i++) {
        s[i] = a[i] + (flip * b[i] - a[i]) * alpha;
        n += s[i] * s[i];
      }
      n = Math.sqrt(n) || 1;
      for (let i = q; i < q + 4; i++) s[i] /= n;
    }
    return s;
  }

  /** True while the thing still holds `values`, so nothing outside the step has moved it since. */
  holds(values) {
    this.read(this.now);
    return same(this.now, values);
  }

  /** Move both steps with a platform before simulating, so only motion relative to it is blended. */
  carry(dx, dy, dz, yaw, write = true) {
    if (!this.ready || !this.holds(this.curr)) return;
    const a = this.prev, b = this.curr, x = a[0] - b[0], z = a[2] - b[2];
    b[0] += dx;
    b[1] += dy;
    b[2] += dz;
    a[0] = b[0] + x * Math.cos(yaw) + z * Math.sin(yaw);
    a[1] += dy;
    a[2] = b[2] - x * Math.sin(yaw) + z * Math.cos(yaw);
    if (this.quat >= 0) {
      const q = this.quat, c = Math.cos(yaw / 2), s = Math.sin(yaw / 2);
      for (const v of [a, b]) {
        const x = v[q], y = v[q + 1], z = v[q + 2], w = v[q + 3];
        v[q] = c * x + s * z;
        v[q + 1] = c * y + s * w;
        v[q + 2] = c * z - s * x;
        v[q + 3] = c * w - s * y;
      }
    } else if (this.angles.length) {
      a[this.angles[0]] += yaw;
      b[this.angles[0]] += yaw;
    }
    if (write) this.write(b);
  }

  /** Shows the blend until `restore`. Skipped when something moved the thing after the step (a bike mount reparents the avatar), so a stale blend never lands on it. */
  show(alpha) {
    if (this.ready && this.holds(this.curr)) this.write(this.at(alpha));
  }

  /** Puts back the last step's state unless something else has moved the thing since `show`. */
  restore() {
    if (this.ready && this.holds(this.shown)) this.write(this.curr);
  }

  /** Runs `fn` with the blend written into the thing, then puts its real state back. Skipped when something moved it after the step. */
  lend(alpha, fn) {
    if (!this.ready || !this.holds(this.curr)) return fn();
    const real = this.now.slice();
    this.write(this.at(alpha));
    try {
      return fn();
    } finally {
      this.write(real);
    }
  }
}
