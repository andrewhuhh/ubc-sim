import * as THREE from 'three';
import { baseOf } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { mean, T } from './shapes.js';

const KEY = 'landmark:buchanan';
const TOWER = { floors: 12, bay: 3.3, sill: 1.25, depth: 0.75 };

export function prepareBuchanan(data) {
  const b = data.buildings.find((r) => r.n === 'Buchanan Tower');
  if (!b) return null;
  Object.assign(b, { st: 'modern', c: '#c9c5bb', l: TOWER.floors });
  return { p: b.p, H: b.H, y: baseOf(b) };
}

export function addBuchanan(plan, { merge, M, mats }) {
  const { p, H, y } = plan, [cx, cz] = mean(p), n = p.length / 2;
  const C = merge(M('#d4cfc4', { roughness: 0.95 })), G = merge(mats.darkGlass);
  const fh = H / TOWER.floors, d = TOWER.depth;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len, uz = dz / len, mx = ax + dx / 2, mz = az + dz / 2;
    let nx = -uz, nz = ux;
    if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; }
    const ry = Math.atan2(-uz, ux);
    const put = (s, yy, off) => T(mx + ux * s + nx * off, y + yy, mz + uz * s + nz * off, ry);
    colliders.obb(mx + nx * d / 2, mz + nz * d / 2, ux, uz, len / 2 + d, d / 2, y, y + H, ARCH, KEY);
    if (len < 25) {
      C.add(new THREE.BoxGeometry(len + 2 * d, H + 0.3, d), put(0, (H + 0.3) / 2, d / 2));
      continue;
    }
    G.add(new THREE.BoxGeometry(len, H, 0.05), put(0, H / 2, 0.03));
    const bays = Math.max(1, Math.round(len / TOWER.bay));
    const top = H - fh;
    for (let k = 0; k <= bays; k++) C.add(new THREE.BoxGeometry(0.55, top, d), put(-len / 2 + (k * len) / bays, top / 2, d / 2));
    for (let f = 0; f < TOWER.floors - 1; f++) C.add(new THREE.BoxGeometry(len + 0.55, TOWER.sill, d), put(0, f * fh + TOWER.sill / 2, d / 2));
    C.add(new THREE.BoxGeometry(len + 0.55, fh + 0.3, d), put(0, top + (fh + 0.3) / 2, d / 2));
  }
}
