/** Bytes the world's rebuilds that can wait a frame (near-set geometry swaps, pool growth) may upload in one frame. */
const FRAME_BYTES = 512 * 1024;
let spent = 0;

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
    spent += n * a.itemSize * a.array.BYTES_PER_ELEMENT;
  }
}

/** Starts a frame's upload allowance; the world calls it before its systems update. */
export function uploadFrame() {
  spent = 0;
}

/** Bytes of a new geometry's attributes. */
export function bytesOf(...arrays) {
  return arrays.reduce((n, a) => n + a.byteLength, 0);
}

/**
 * Takes `bytes` from this frame's upload allowance and says whether the rebuild may go ahead: it may when they fit
 * or nothing has been uploaded yet this frame. When false the caller keeps what it shows and asks again next frame.
 */
export function claimUpload(bytes) {
  if (spent && spent + bytes > FRAME_BYTES) return false;
  spent += bytes;
  return true;
}
