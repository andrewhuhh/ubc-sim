import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { rng } from '../buildings/buildkit.js';
import { heightAt, GROUND } from '../world/terrain.js';
import { pointInRing } from '../world/physics.js';
import { isClear } from '../world/clear.js';

const COUNT = 8, RANGE = 150, NEAR = 18, GAP = 24, CELL = 50, REACH = 1.3;
const LAWNS = new Set(['grass', 'park', 'pitch']);

function crate() {
  const parts = [];
  const add = (geo, hex) => parts.push([geo.index ? geo.toNonIndexed() : geo, hex]);
  add(new THREE.BoxGeometry(0.62, 0.4, 0.42), '#f2a900');
  add(new THREE.BoxGeometry(0.64, 0.06, 0.44).translate(0, 0.17, 0), '#1f2a44');
  for (const x of [-0.2, 0.2]) add(new THREE.BoxGeometry(0.06, 0.41, 0.44).translate(x, 0, 0), '#1f2a44');
  add(new THREE.BoxGeometry(0.2, 0.05, 0.43).translate(0, -0.04, 0), '#ff2d6f');
  for (const x of [-0.1, 0.1]) add(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8).translate(x, 0.28, 0), '#2ec4b6');
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (const [g, hex] of parts) {
    g.computeVertexNormals();
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 214, 102, 0.9)');
  grad.addColorStop(0.45, 'rgba(242, 169, 0, 0.45)');
  grad.addColorStop(1, 'rgba(242, 169, 0, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AmmoPacks {
  constructor(ctx) {
    this.ctx = ctx;
    this.grid = new Map();
    const put = (x, z) => {
      if (!isClear(x, z, 0.8)) return;
      const k = Math.floor(x / CELL) * 100000 + Math.floor(z / CELL);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(x, z);
    };
    for (const r of ctx.roads || []) {
      if (r.t !== 'path') continue;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, len = Math.hypot(dx, dz) || 1;
        const n = Math.max(1, Math.round(len / 12));
        for (let j = 0; j < n; j++) {
          const o = (r.w / 2 + 1.4) * (j % 2 ? 1 : -1);
          put(ax + (dx * (j + 0.5)) / n - (dz / len) * o, az + (dz * (j + 0.5)) / n + (dx / len) * o);
        }
      }
    }
    const rand = rng(911);
    for (const a of ctx.areas || []) {
      if (!LAWNS.has(a.t)) continue;
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (let i = 0; i < a.p.length; i += 2) {
        minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
        minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
      }
      const rings = [a.p, ...(a.h || [])];
      const tries = Math.min(60, Math.ceil(((maxx - minx) * (maxz - minz)) / 700));
      for (let i = 0; i < tries; i++) {
        const x = minx + rand() * (maxx - minx), z = minz + rand() * (maxz - minz);
        if (rings.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false)) put(x, z);
      }
    }
    this.packs = Array.from({ length: COUNT }, (_, i) => ({ x: 0, z: 0, alive: false, wait: i * 0.15, phase: Math.random() * Math.PI * 2 }));
    this.mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, flatShading: true, emissive: '#f2a900', emissiveIntensity: 0.25 }));
    this.crates = new THREE.InstancedMesh(crate(), this.mat, COUNT);
    this.crates.castShadow = true;
    this.crates.frustumCulled = false;
    this.crates.count = 0;
    this.glow = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      COUNT,
    );
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 2;
    this.glow.count = 0;
    ctx.scene.add(this.crates, this.glow);
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.s = new THREE.Vector3();
    this.p = new THREE.Vector3();
    this.e = new THREE.Euler();
    this.time = 0;
  }

  place(pack) {
    const P = this.ctx.player.pos;
    const list = [];
    const x0 = Math.floor((P.x - RANGE) / CELL), x1 = Math.floor((P.x + RANGE) / CELL);
    const z0 = Math.floor((P.z - RANGE) / CELL), z1 = Math.floor((P.z + RANGE) / CELL);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const cell = this.grid.get(ix * 100000 + iz);
      if (cell) list.push(cell);
    }
    if (!list.length) return false;
    for (let i = 0; i < 24; i++) {
      const cell = list[Math.floor(Math.random() * list.length)];
      const j = Math.floor(Math.random() * (cell.length / 2)) * 2;
      const x = cell[j], z = cell[j + 1];
      const d = Math.hypot(x - P.x, z - P.z);
      if (d < NEAR || d > RANGE) continue;
      if (this.packs.some((o) => o !== pack && o.alive && Math.hypot(o.x - x, o.z - z) < GAP)) continue;
      if (!this.ctx.open(x, z, 0.8)) continue;
      pack.x = x;
      pack.z = z;
      pack.alive = true;
      return true;
    }
    return false;
  }

  update(dt, on, want) {
    this.crates.visible = this.glow.visible = on;
    if (!on) return false;
    this.time += dt;
    const P = this.ctx.player.pos;
    let picked = false;
    for (const pack of this.packs) {
      if (!pack.alive) {
        pack.wait -= dt;
        if (pack.wait <= 0 && !this.place(pack)) pack.wait = 1;
        continue;
      }
      const d = Math.hypot(pack.x - P.x, pack.z - P.z);
      if (d > RANGE + 40) {
        pack.alive = false;
        pack.wait = 0;
        continue;
      }
      if (!picked && want && d < REACH && Math.abs(P.y - heightAt(P.x, P.z) - GROUND) < 2) {
        pack.alive = false;
        pack.wait = 20 + Math.random() * 15;
        picked = true;
      }
    }
    let n = 0;
    this.mat.emissiveIntensity = 0.28 + 0.1 * Math.sin(this.time * 3);
    for (const pack of this.packs) {
      if (!pack.alive) continue;
      const t = this.time + pack.phase;
      const gy = heightAt(pack.x, pack.z) + GROUND;
      this.p.set(pack.x, gy + 0.5 + Math.sin(t * 2) * 0.07, pack.z);
      this.q.setFromEuler(this.e.set(0, t * 0.6, 0));
      this.m4.compose(this.p, this.q, this.s.setScalar(1.3));
      this.crates.setMatrixAt(n, this.m4);
      this.p.set(pack.x, gy + 0.06, pack.z);
      this.m4.compose(this.p, this.q.identity(), this.s.setScalar(0.9 + 0.15 * Math.sin(t * 2)));
      this.glow.setMatrixAt(n, this.m4);
      n++;
    }
    this.crates.count = this.glow.count = n;
    this.crates.instanceMatrix.needsUpdate = true;
    this.glow.instanceMatrix.needsUpdate = true;
    return picked;
  }
}
