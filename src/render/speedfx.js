import * as THREE from 'three';

export const LEVEL = { full: 1, low: 0.5, off: 0 };
const KICK = 12;
const MIN_KMH = 90, MAX_KMH = 400;

export class SpeedFx {
  constructor() {
    this.at = new THREE.Vector3();
    this.init = false;
    this.speed = 0;
    this.amt = 0;
  }

  update(dt, pos, { on, level }) {
    const moved = this.init ? this.at.distanceTo(pos) / Math.max(dt, 1e-3) : 0;
    this.at.copy(pos);
    this.init = true;
    if (moved < 150) this.speed += (moved - this.speed) * (1 - Math.exp(-4 * dt));
    const want = on ? THREE.MathUtils.clamp((this.speed * 3.6 - MIN_KMH) / (MAX_KMH - MIN_KMH), 0, 1) * (LEVEL[level] ?? 1) : 0;
    this.amt += (want - this.amt) * (1 - Math.exp(-(want > this.amt ? 2.5 : 1.5) * dt));
    if (this.amt < 0.002) this.amt = 0;
  }

  get fov() {
    return KICK * this.amt;
  }
}
