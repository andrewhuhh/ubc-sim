// Terrain mesh error pass, shared by the game (world/terrain.js) and the deploy bake (tools/bake-terrain.mjs), which
// stores which RTIN midpoints split at each preset's terrainError so a phone skips this pass at boot.

export const MAX_LEG = 16;

/** terrain.bin, ungzipped: a JSON header behind its uint32 length, then each level's int16 centimetre deltas by row. */
export function decodeTerrain(buf, base) {
  const view = new DataView(buf);
  const len = view.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
  let off = 4 + len;
  const levels = head.levels.map((lv) => {
    const n = lv.n, h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      let acc = 0;
      for (let i = 0; i < n; i++, off += 2) {
        acc += view.getInt16(off, true);
        h[j * n + i] = base + acc * head.unit;
      }
    }
    return { ...lv, h, x1: lv.x0 + (n - 1) * lv.step, z1: lv.z0 + (n - 1) * lv.step };
  });
  return { head, levels };
}

/** Per grid point, the largest RTIN error of any triangle with its hypotenuse midpoint there (Martini). */
export function rtinErrors(lv) {
  const g = lv.n, t = g - 1, h = lv.h;
  const errors = new Float32Array(g * g);
  const count = t * t * 2 - 2, parents = count - t * t;
  for (let i = count - 1; i >= 0; i--) {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) { bx = by = cx = t; } else { ax = ay = cy = t; }
    while ((id >>= 1) > 1) {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; }
      cx = mx; cy = my;
    }
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, mid = my * g + mx;
    cx = mx + my - ay; cy = my + ax - mx;
    let err = Math.abs((h[ay * g + ax] + h[by * g + bx]) / 2 - h[mid]);
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > MAX_LEG) err = Infinity;
    if (i < parents) err = Math.max(err, errors[((ay + cy) >> 1) * g + ((ax + cx) >> 1)], errors[((by + cy) >> 1) * g + ((bx + cx) >> 1)]);
    errors[mid] = Math.max(errors[mid], err);
  }
  return errors;
}

/** One bit per grid point: whether its error is over maxError. */
export function splitBits(errors, maxError) {
  const bits = new Uint8Array((errors.length + 7) >> 3);
  for (let k = 0; k < errors.length; k++) if (errors[k] > maxError) bits[k >> 3] |= 1 << (k & 7);
  return bits;
}

/** Where the bake keeps the split bits for terrain file `url` at `maxError`. */
export const splitPath = (url, maxError) => 'data/world/split/' + url.split('/').pop().replace(/\.bin$/, '') + '-' + maxError + '.bin';

/** The split file: a JSON header ({ src: SHA-1 of the terrain file, err, n }) behind its uint32 length, then the bits. */
export function packSplit(head, bits) {
  const json = new TextEncoder().encode(JSON.stringify(head)), out = new Uint8Array(4 + json.length + bits.length);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4);
  out.set(bits, 4 + json.length);
  return out;
}

export function unpackSplit(buf) {
  const len = new DataView(buf).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), bits: new Uint8Array(buf, 4 + len) };
}
