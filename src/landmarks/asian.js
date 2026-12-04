import * as THREE from 'three';
import { baseOf } from '../world/terrain.js';
import { obb, T } from './shapes.js';

const ROOF = { base: 4.6, eave: 1.6, pitch: 0.72, lantern: 3.2 };

export function prepareAsianCentre(data) {
  const b = data.buildings.find((r) => r.n === 'Asian Centre');
  if (!b) return null;
  const o = obb(b.p), side = Math.max(o.L, o.W) + ROOF.eave * 2, rise = (side / 2) * ROOF.pitch;
  Object.assign(b, { H: ROOF.base, l: 1, st: 'glass', lh: ROOF.base + rise + ROOF.lantern + 2 });
  return { o: { ...o, y: baseOf(b) }, side, rise };
}

export function addAsianCentre(plan, { merge, M, mats }) {
  const { o, side, rise } = plan, F = T(o.x, o.y, o.z, -o.a);
  const at3 = (x, y, z, ry = 0) => F.clone().multiply(T(x, y, z, ry));
  const Rf = merge(M('#85817a', { roughness: 0.6, flatShading: true })), Fa = merge(M('#4a4038', { roughness: 0.85 }));
  const pyramid = new THREE.ConeGeometry(side / Math.SQRT2, rise, 4, 1);
  Rf.add(pyramid, at3(0, ROOF.base + 0.9 + rise / 2, 0, Math.PI / 4));
  Fa.add(new THREE.BoxGeometry(side, 0.9, side), at3(0, ROOF.base + 0.45, 0));
  const top = ROOF.base + 0.9 + rise, Gl = merge(mats.glulam), w = side * 0.14, post = 0.35;
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) Gl.add(new THREE.BoxGeometry(post, ROOF.lantern, post), at3(sx * w / 2, top - 0.6 + ROOF.lantern / 2, sz * w / 2));
  for (const s of [-1, 1]) {
    Gl.add(new THREE.BoxGeometry(w + 1.2, 0.3, 0.3), at3(0, top - 0.6 + ROOF.lantern, s * w / 2));
    Gl.add(new THREE.BoxGeometry(0.3, 0.3, w + 1.2), at3(s * w / 2, top - 0.6 + ROOF.lantern, 0));
  }
  merge(mats.glass).add(new THREE.ConeGeometry((w + 1.6) / Math.SQRT2, w * 0.3, 4, 1), at3(0, top - 0.45 + ROOF.lantern + w * 0.15, 0, Math.PI / 4));
}
