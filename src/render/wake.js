import * as THREE from 'three';

const TRAILS = 8, PTS = 64, LIFE = 7, GAP = 1, VERTS = TRAILS * (PTS - 1) * 3 * 12;
const ANGLE = Math.tan((19.5 * Math.PI) / 180);

/** Foam wakes behind moving boats: a V of two arms spreading at the Kelvin angle plus the churned water right behind the stern. */
export class Wake {
  constructor(scene) {
    this.trails = new Map();
    this.pos = new Float32Array(VERTS * 3);
    this.col = new Float32Array(VERTS * 4);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    this.mesh.name = 'wake';
    scene.add(this.mesh);
  }

  /** Feed the stern of boat `id` at (x, y, z) heading a, moving at speed m/s with a hull half-beam of w m. */
  add(id, x, y, z, a, speed, w) {
    let t = this.trails.get(id);
    if (!t) {
      if (speed < 0.8 || this.trails.size >= TRAILS) return;
      this.trails.set(id, (t = { pts: [], head: null }));
    }
    const last = t.pts[t.pts.length - 1];
    t.head = speed < 0.8 ? null : { x, y, z, lx: Math.cos(a), lz: -Math.sin(a), w, v: speed, age: 0 };
    if (!t.head || (last && Math.hypot(last.x - x, last.z - z) < Math.max(GAP, (speed * LIFE) / (PTS - 1)))) return;
    t.pts.push({ ...t.head });
    if (t.pts.length > PTS - 1) t.pts.shift();
  }

  update(dt) {
    const pos = this.pos, col = this.col;
    let n = 0;
    const vert = ([x, z], y, alpha) => {
      pos[n * 3] = x;
      pos[n * 3 + 1] = y;
      pos[n * 3 + 2] = z;
      col.set([0.93, 0.97, 1, alpha], n * 4);
      n++;
    };
    for (const [id, t] of this.trails) {
      for (const p of t.pts) p.age += dt;
      while (t.pts.length && t.pts[0].age > LIFE) t.pts.shift();
      if (!t.pts.length && !t.head) {
        this.trails.delete(id);
        continue;
      }
      const list = t.head ? [...t.pts, t.head] : t.pts;
      for (let i = 0; i + 1 < list.length; i++) {
        const P = [list[i], list[i + 1]];
        for (const arm of [-1, 0, 1]) {
          const e = P.map((p) => {
            if (!arm) return { o: 0, h: p.w * 0.7 + p.age * 0.3, a: Math.max(0, 1 - p.age / 2.5) * Math.min(1, p.v / 3) * 0.7 };
            const k = 1 - p.age / LIFE;
            return { o: arm * (p.w + p.age * p.v * ANGLE), h: 0.35 + p.age * 0.25, a: k * k * Math.min(1, p.v / 5) * 0.6 };
          });
          const at = (j, s) => { const p = P[j], o = e[j].o + s * e[j].h; return [p.x + p.lx * o, p.z + p.lz * o]; };
          for (const s of [-1, 1]) {
            vert(at(0, s), P[0].y, 0);
            vert(at(0, 0), P[0].y, e[0].a);
            vert(at(1, 0), P[1].y, e[1].a);
            vert(at(0, s), P[0].y, 0);
            vert(at(1, 0), P[1].y, e[1].a);
            vert(at(1, s), P[1].y, 0);
          }
        }
      }
      t.head = null;
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    this.mesh.visible = n > 0;
  }
}
