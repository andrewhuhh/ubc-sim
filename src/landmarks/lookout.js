import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { mean } from './shapes.js';

// The Botanical Garden Centre lookout tower, which is Ting Lookout (a viewpoint point sits beside it): a four-post timber tower with a railed
// deck and a pitched shingle roof, drawn on the OSM footprint's centre. The OSM block is skipped in prepare. Its height and layout are approximate.
const NAME = 'Botanical Garden Centre - Lookout Tower';
const GROUP = 'landmark:lookout';
const DECK = 6, SIDE = 4.2;

export function prepareLookout(data) {
  const b = data.buildings.find((x) => x.n === NAME);
  if (b) b.skip = true;
}

export function addLookout({ data, M, merge, box, T }) {
  const b = data.buildings.find((x) => x.n === NAME);
  if (!b) return;
  const [x, z] = mean(b.p);
  let y = -Infinity;
  for (const s of [-1, 0, 1]) for (const t of [-1, 0, 1]) y = Math.max(y, heightAt(x + s * SIDE / 2, z + t * SIDE / 2));
  const wood = merge(M('#8a6a45', { roughness: 0.9 })), dark = merge(M('#5a4129', { roughness: 0.9 })), roof = merge(M('#4d5a52', { roughness: 0.9 }));
  const q = SIDE / 2 - 0.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    wood.add(box(0.35, DECK + 3, 0.35), T(x + sx * q, y + (DECK + 3) / 2, z + sz * q));
    colliders.obb(x + sx * q, z + sz * q, 1, 0, 0.25, 0.25, y - 0.3, y + DECK + 3, ARCH, GROUP);
  }
  for (const h of [1.5, 3.2, 4.6]) for (const k of [0, 1]) {
    dark.add(box(SIDE - 0.2, 0.12, 0.12), T(x, y + h, z + (k ? q : -q)));
    dark.add(box(0.12, 0.12, SIDE - 0.2), T(x + (k ? q : -q), y + h, z));
  }
  wood.add(box(SIDE + 0.6, 0.25, SIDE + 0.6), T(x, y + DECK, z));
  for (const k of [0, 1]) {
    dark.add(box(SIDE + 0.6, 0.1, 0.1), T(x, y + DECK + 1, z + (k ? 1 : -1) * (SIDE / 2 + 0.25)));
    dark.add(box(0.1, 0.1, SIDE + 0.6), T(x + (k ? 1 : -1) * (SIDE / 2 + 0.25), y + DECK + 1, z));
  }
  for (const s of [-1, 1]) roof.add(box(SIDE + 1, 0.12, SIDE / 2 + 0.7), T(x, y + DECK + 3.2, z + s * SIDE / 4).multiply(new THREE.Matrix4().makeRotationX(s * 0.5)));
  wood.add(box(0.15, 0.15, SIDE + 1), T(x, y + DECK + 3.7, z));
  for (let h = 0.4; h < DECK; h += 0.35) dark.add(box(0.9, 0.1, 0.35), T(x + q - 0.45, y + h, z - SIDE / 2 - 0.3, 0, 0, 0));
}
