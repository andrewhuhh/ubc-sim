import * as THREE from 'three';

export class Splash {
  constructor(scene, n = 72) {
    this.n = n;
    this.next = 0;
    this.alive = 0;
    this.pos = new Float32Array(n * 3).fill(-1e4);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: '#e4f4fb', size: 0.12, transparent: true, opacity: 0.85, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  burst(x, y, z, count, strength = 1) {
    for (let c = 0; c < count; c++) {
      const i = this.next, a = Math.random() * Math.PI * 2, r = (0.4 + Math.random() * 0.8) * strength;
      this.next = (this.next + 1) % this.n;
      if (this.life[i] <= 0) this.alive++;
      this.life[i] = 0.35 + Math.random() * 0.35;
      this.pos.set([x + Math.cos(a) * 0.15, y + 0.02, z + Math.sin(a) * 0.15], i * 3);
      this.vel.set([Math.cos(a) * r, (1.6 + Math.random() * 1.6) * strength, Math.sin(a) * r], i * 3);
    }
    this.points.visible = true;
  }

  update(dt) {
    if (!this.alive) return;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alive--;
        this.pos[i * 3 + 1] = -1e4;
        continue;
      }
      this.vel[i * 3 + 1] -= 9.8 * dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.visible = this.alive > 0;
  }
}
