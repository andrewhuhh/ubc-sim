import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { heightAt } from './terrain.js';

const SLABS = ['#a29e96', '#918e88', '#6a6c6f', '#b2ab9f', '#7d7a75'].map((c) => new THREE.Color(c));
const LIFT = 0.09, VERGE = 1.8;

/** Lot dressing from data/lots.json: driveways for now, one merged mesh draped on the terrain. */
export function addYards({ lots, group }) {
  const pos = [], col = [];
  const vert = (x, z, c) => { pos.push(x, heightAt(x, z) + LIFT, z); col.push(c.r, c.g, c.b); };
  lots.list.forEach((lot, i) => {
    const d = lot.drive;
    if (!d) return;
    const c = SLABS[(i * 7 + lot.ring.length) % SLABS.length], p = d.p.slice(), hw = d.w / 2;
    const L0 = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1;
    p[0] -= ((p[2] - p[0]) / L0) * VERGE;
    p[1] -= ((p[3] - p[1]) / L0) * VERGE;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = p[k], az = p[k + 1], L = Math.hypot(p[k + 2] - ax, p[k + 3] - az);
      if (L < 0.05) continue;
      const ux = (p[k + 2] - ax) / L, uz = (p[k + 3] - az) / L, nx = -uz * hw, nz = ux * hw, n = Math.ceil(L / 2);
      for (let s = 0; s < n; s++) {
        const x0 = ax + ux * (L * s) / n, z0 = az + uz * (L * s) / n, x1 = ax + ux * (L * (s + 1)) / n, z1 = az + uz * (L * (s + 1)) / n;
        for (const [x, z] of [[x0 - nx, z0 - nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz], [x0 + nx, z0 + nz], [x1 + nx, z1 + nz]]) vert(x, z, c);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const mesh = new THREE.Mesh(g, paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })));
  mesh.receiveShadow = true;
  mesh.name = 'driveways';
  group.add(mesh);
  return { mesh };
}
