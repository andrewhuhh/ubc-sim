import * as THREE from 'three';

const LEVEL = { full: 1, low: 0.5, off: 0 };
const KICK = 12;
const ease = (v, a, b) => THREE.MathUtils.smoothstep(v, a, b);

export class SpeedFx {
  constructor() {
    this.at = new THREE.Vector3();
    this.init = false;
    this.speed = 0;
    this.amt = 0;
  }

  update(dt, pos, { ref, on, level }) {
    const moved = this.init ? this.at.distanceTo(pos) / Math.max(dt, 1e-3) : 0;
    this.at.copy(pos);
    this.init = true;
    if (moved < 150) this.speed += (moved - this.speed) * (1 - Math.exp(-4 * dt));
    const v = this.speed;
    const want = on ? Math.max(0.6 * ease(v, 0.7 * ref, 1.8 * ref), ease(v, 20, 90)) * (LEVEL[level] ?? 1) : 0;
    this.amt += (want - this.amt) * (1 - Math.exp(-(want > this.amt ? 2.5 : 1.5) * dt));
    if (this.amt < 0.002) this.amt = 0;
  }

  get fov() {
    return KICK * this.amt;
  }
}
