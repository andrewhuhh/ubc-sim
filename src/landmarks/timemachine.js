import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { obb, at } from './shapes.js';

// Rodney Graham's Millennial Time Machine (2003): a small cedar-boarded hut on the OSM footprint (about 7 x 12 m) under a low shed roof, with a dark
// doorway and a round brass dial on its front. Its block is skipped in prepare and redrawn here; the details are an approximation.
const NAME = 'Millennial Time Machine';
const GROUP = 'landmark:timemachine';
const H = 3.4;

export function prepareTimeMachine(data) {
  const b = data.buildings.find((x) => x.n === NAME);
  if (b) b.skip = true;
}

export function addTimeMachine({ data, M, merge, box, T }) {
  const b = data.buildings.find((x) => x.n === NAME);
  if (!b) return;
  const o = obb(b.p), { L, W } = o;
  let y = -Infinity;
  for (const s of [-L / 2, 0, L / 2]) for (const t of [-W / 2, 0, W / 2]) y = Math.max(y, heightAt(...at(o, s, t)));
  const yaw = -o.a;
  const P = (s, h, t = 0, rx = 0) => { const [x, z] = at(o, s, t); return T(x, y + h, z, yaw).multiply(new THREE.Matrix4().makeRotationX(rx)); };
  const cedar = merge(M('#8b6a4a', { roughness: 0.95 })), dark = merge(M('#1f1a17', { roughness: 0.9 })), roof = merge(M('#3a3d40', { roughness: 0.7, metalness: 0.3 })), brass = merge(M('#c9a24a', { roughness: 0.4, metalness: 0.5 }));
  cedar.add(box(L, H, W), P(0, H / 2));
  for (let k = 1; k < 10; k++) dark.add(box(0.05, H, W + 0.06), P(-L / 2 + (L * k) / 10, H / 2));
  dark.add(box(1.4, 2.3, 0.08), P(0, 1.15, W / 2 + 0.02));
  brass.add(new THREE.CylinderGeometry(0.6, 0.6, 0.1, 24).rotateX(Math.PI / 2), P(L * 0.28, 2.4, W / 2 + 0.05));
  dark.add(box(0.05, 0.9, 0.06), P(L * 0.28, 2.55, W / 2 + 0.12));
  roof.add(box(L + 0.6, 0.15, W + 0.6), P(0, H + 0.3, 0, Math.atan2(0.6, W)));
  colliders.obb(o.x, o.z, Math.cos(o.a), Math.sin(o.a), L / 2, W / 2, y - 0.3, y + H + 0.6, ARCH, GROUP);
}
