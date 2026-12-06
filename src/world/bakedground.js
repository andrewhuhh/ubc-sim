// Baked chunks (on unless ?baked=0): the campus ground (areas and roads draped on the terrain, world.js drawGround),
// baked at deploy by tools/bake-chunks.mjs for each tier, so the device loads it instead of draping it at boot.
import * as THREE from 'three';
import { chunkFile, loadChunk } from './chunks.js';

/** The ground geometry as built on this device, for tools/bake-chunks.mjs. */
export const GROUND = { geo: null };

let load = Promise.resolve(null);

/** Starts reading this tier's baked ground from Cache Storage, if this device has it, while the steps before it build. */
export function prefetchGround() {
  const f = chunkFile('ground', 'campus', 'all');
  load = f ? loadChunk(f).catch(() => null) : Promise.resolve(null);
}

/** The ground geometry: the baked chunk when it loaded, else build() here. */
export async function groundGeometry(build) {
  const [c] = (await load) || [];
  if (!c) return (GROUND.geo = build());
  const g = new THREE.BufferGeometry();
  for (const [a, arr] of Object.entries(c.attrs)) g.setAttribute(a, new THREE.BufferAttribute(arr, c.sizes[a]));
  g.setIndex(new THREE.BufferAttribute(c.index, 1));
  g.computeBoundingSphere();
  return g;
}
