import * as THREE from 'three';

const LEVEL = { full: 1, low: 0.5, off: 0 };
const KICK = 3;
const MIN_KMH = 90, MAX_KMH = 400;

export class SpeedFx {
  constructor() {
    this.at = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.init = false;
    this.speed = 0;
    this.amt = 0;
    this.accel = 0;
    this.turn = 0;
    this.kick = 0;
  }

  update(dt, pos, { on, level, velocity, reduced = false }) {
    if (!(dt > 0)) return;
    const speed = velocity.length(), previous = this.velocity.length(), scale = on && !reduced ? LEVEL[level] ?? 1 : 0;
    const warp = this.init && this.at.distanceTo(pos) > 3 + Math.max(speed, previous) * dt * 2;
    const reset = !this.init || warp || dt > 0.15 || !scale;
    if (reset) {
      this.accel = this.turn = this.kick = this.amt = 0;
      this.speed = speed;
    } else {
      const change = speed - previous, delta = this.velocity.distanceToSquared(velocity);
      const a = 1 - Math.exp(-8 * dt);
      this.accel += (change / dt - this.accel) * a;
      this.turn += (Math.sqrt(Math.max(0, delta - change * change)) / dt - this.turn) * a;
      const want = KICK * Math.tanh((this.accel + this.turn * 0.25) / 12) * scale;
      this.kick += (want - this.kick) * (1 - Math.exp(-10 * dt));
      this.speed += (speed - this.speed) * (1 - Math.exp(-4 * dt));
    }
    this.at.copy(pos);
    this.velocity.copy(velocity);
    this.init = true;
    const want = reset ? 0 : THREE.MathUtils.clamp((this.speed * 3.6 - MIN_KMH) / (MAX_KMH - MIN_KMH), 0, 1) * scale;
    this.amt += (want - this.amt) * (1 - Math.exp(-(want > this.amt ? 2.5 : 1.5) * dt));
    if (!want && this.amt < 0.002) this.amt = 0;
  }

  get fov() {
    return this.kick;
  }
}
