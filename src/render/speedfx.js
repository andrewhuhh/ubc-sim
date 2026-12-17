import * as THREE from 'three';

export const LEVEL = { full: 1, low: 0.5, off: 0 };
const KICK = 12;
const MIN_KMH = 90, MAX_KMH = 400;
/** A burst (a scooter kick): the amount it adds at its peak, and the time constant it fades with, s. */
const BURST = { amt: 0.6, fade: 0.35 };

export class SpeedFx {
  constructor() {
    this.at = new THREE.Vector3();
    this.init = false;
    this.speed = 0;
    this.base = 0;
    this.pulse = 0;
    this.amt = 0;
  }

  /** A short surge of speed lines and a wider view on top of the speed's own (a scooter kick). */
  burst() {
    this.pulse = 1;
  }

  update(dt, pos, { on, level }) {
    const moved = this.init ? this.at.distanceTo(pos) / Math.max(dt, 1e-3) : 0;
    this.at.copy(pos);
    this.init = true;
    if (moved < 150) this.speed += (moved - this.speed) * (1 - Math.exp(-4 * dt));
    const lvl = on ? LEVEL[level] ?? 1 : 0;
    const want = THREE.MathUtils.clamp((this.speed * 3.6 - MIN_KMH) / (MAX_KMH - MIN_KMH), 0, 1) * lvl;
    this.base += (want - this.base) * (1 - Math.exp(-(want > this.base ? 2.5 : 1.5) * dt));
    if (this.base < 0.002) this.base = 0;
    this.pulse *= Math.exp(-dt / BURST.fade);
    if (this.pulse < 0.01) this.pulse = 0;
    this.amt = Math.min(1, this.base + BURST.amt * this.pulse * lvl);
  }

  get fov() {
    return KICK * this.amt;
  }
}
