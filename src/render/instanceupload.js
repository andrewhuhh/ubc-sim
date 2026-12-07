import { spendUpload } from '../core/framebudget.js';

/**
 * Marks only an InstancedMesh's drawn instances for upload: three.js uploads a BufferAttribute's update ranges, and
 * the whole array (every instance it has room for) when it has none. For pools refilled by distance as the player
 * moves (trees, lamps, plants, banners), so a refill uploads what is drawn and not the pool's capacity. `attrs` are
 * other per-instance attributes. With nothing drawn nothing is uploaded.
 */
export function uploadUsed(mesh, ...attrs) {
  const n = mesh.count;
  if (!n) return;
  for (const a of [mesh.instanceMatrix, mesh.instanceColor, ...attrs]) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = true;
    spendUpload(n * a.itemSize * a.array.BYTES_PER_ELEMENT);
  }
}
