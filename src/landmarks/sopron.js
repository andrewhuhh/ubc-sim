import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { obb } from './shapes.js';

// The Sopron Gate: the timber gate given by the Sopron forestry students and faculty who came to UBC in 1957, a pair of squared posts under a
// carved lintel and a small shingled roof. The OSM footprint is a 6.5 x 0.6 m strip, which sets its place, width and axis.
const NAME = 'Sopron Gate';
const GROUP = 'landmark:sopron';

export function prepareSopron(data) {
  const b = data.buildings.find((x) => x.n === NAME);
  if (b) b.skip = true;
}

export function addSopron({ data, M, merge, box, T }) {
  const b = data.buildings.find((x) => x.n === NAME);
  if (!b) return;
  const o = obb(b.p), long = o.L >= o.W ? 0 : Math.PI / 2;
  const a = o.a + long, L = Math.max(o.L, o.W), ux = Math.cos(a), uz = Math.sin(a);
  const y = Math.max(...[-L / 2, 0, L / 2].map((s) => heightAt(o.x + ux * s, o.z + uz * s)));
  const yaw = -a;
  const wood = merge(M('#7a5436', { roughness: 0.9 })), dark = merge(M('#4f3622', { roughness: 0.9 })), roof = merge(M('#5d5149', { roughness: 0.95 })), gold = merge(M('#c9a24a', { roughness: 0.6 }));
  const P = (s, h, t = 0) => T(o.x + ux * s - uz * t, y + h, o.z + uz * s + ux * t, yaw);
  const post = 0.55, span = L - post, H = 4;
  for (const s of [-span / 2, span / 2]) {
    wood.add(box(post, H - 0.6, post), P(s, (H - 0.6) / 2));
    dark.add(box(post + 0.2, 0.25, post + 0.2), P(s, 0.12));
    gold.add(box(post * 0.45, 0.9, 0.04), P(s, 2.1, 0.3));
    gold.add(box(post * 0.45, 0.9, 0.04), P(s, 2.1, -0.3));
    colliders.obb(o.x + ux * s, o.z + uz * s, ux, uz, post / 2 + 0.1, post / 2 + 0.1, y - 0.3, y + H, ARCH, GROUP);
  }
  wood.add(box(L, 0.55, 0.5), P(0, H - 0.9));
  dark.add(box(L - 0.4, 0.2, 0.52), P(0, H - 1.28));
  gold.add(box(L * 0.6, 0.22, 0.04), P(0, H - 0.9, 0.27));
  gold.add(box(L * 0.6, 0.22, 0.04), P(0, H - 0.9, -0.27));
  for (const t of [-1, 1]) roof.add(box(L + 0.6, 0.12, 0.9), T(o.x - uz * t * 0.4, y + H - 0.1, o.z + ux * t * 0.4, yaw).multiply(new THREE.Matrix4().makeRotationX(t * 0.5)));
  wood.add(box(L + 0.5, 0.14, 0.1), P(0, H + 0.3));
}
