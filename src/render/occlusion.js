import * as THREE from 'three';

/** Contact-occlusion strength per QUALITY.ao (0 off, 1 baked, 2 and up baked plus the screen-space pass). */
export const AO_STRENGTH = [0, 0.85, 1, 1.1];

/** Side of one baked tile in metres, and the window of tiles kept around the camera (AO_SPAN x AO_SPAN slots). */
export const AO_TILE = 512, AO_SPAN = 3;

function* boxBlur(a, n, r) {
  const line = new Float32Array(n), w = 1 / (2 * r + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let dir = 0; dir < 2; dir++) {
      const step = dir ? n : 1, lineStep = dir ? 1 : n;
      for (let l = 0; l < n; l++) {
        if ((l & 15) === 15) yield;
        const o = l * lineStep;
        for (let i = 0; i < n; i++) line[i] = a[o + i * step];
        let s = line[0] * r;
        for (let i = 0; i <= r; i++) s += line[Math.min(i, n - 1)];
        for (let i = 0; i < n; i++) {
          a[o + i * step] = s * w;
          s += line[Math.min(i + r + 1, n - 1)] - line[Math.max(i - r, 0)];
        }
      }
    }
  }
}

function fillRings(a, n, x0, z0, cell, rings) {
  const xs = [];
  let zmin = Infinity, zmax = -Infinity;
  for (const p of rings) for (let k = 1; k < p.length; k += 2) { zmin = Math.min(zmin, p[k]); zmax = Math.max(zmax, p[k]); }
  const j0 = Math.max(0, Math.ceil((zmin - z0) / cell - 0.5)), j1 = Math.min(n - 1, Math.floor((zmax - z0) / cell - 0.5));
  for (let j = j0; j <= j1; j++) {
    const z = z0 + (j + 0.5) * cell;
    xs.length = 0;
    for (const p of rings) {
      for (let k = 0, m = p.length; k < m; k += 2) {
        const ax = p[k], az = p[k + 1], bx = p[(k + 2) % m], bz = p[(k + 3) % m];
        if ((az > z) !== (bz > z)) xs.push(ax + ((z - az) / (bz - az)) * (bx - ax));
      }
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - x0) / cell - 0.5)), i1 = Math.min(n - 1, Math.floor((xs[k + 1] - x0) / cell - 0.5));
      for (let i = i0; i <= i1; i++) a[j * n + i] = 1;
    }
  }
}

/**
 * Bakes one tile of the top-down contact-occlusion field: a pure function of its inputs that returns `res` x `res` bytes.
 * It is a generator that yields every fraction of a millisecond, so a caller can spread one tile over frames.
 * `rings` are footprints (outer ring then holes, flat x,z arrays) that are rasterised and softened into wall-base and
 * corner darkening. `shapes` are small solids `{ x, z, ux, uz, hx, hz, r, h }` (r > 0 for a cylinder) stamped with a
 * reach that grows with their height, and `discs` `{ x, z, r, k }` are broad soft shade such as tree canopies. Pass
 * everything within MARGIN metres of the tile so blur and stamps match across tile edges.
 */
export const AO_MARGIN = 8;
export function* bakeOcclusionTile({ x0, z0, size = AO_TILE, res, rings = [], shapes = [], discs = [] }) {
  const cell = size / res, pad = Math.ceil(AO_MARGIN / cell), n = res + 2 * pad, ox = x0 - pad * cell, oz = z0 - pad * cell;
  const a = new Float32Array(n * n);
  for (let i = 0; i < rings.length; i++) {
    fillRings(a, n, ox, oz, cell, rings[i]);
    if ((i & 3) === 3) yield;
  }
  yield* boxBlur(a, n, Math.max(1, Math.round(1 / cell)));
  const stamp = (x, z, reach, f) => {
    const i0 = Math.max(0, Math.floor((x - reach - ox) / cell)), i1 = Math.min(n - 1, Math.ceil((x + reach - ox) / cell));
    const j0 = Math.max(0, Math.floor((z - reach - oz) / cell)), j1 = Math.min(n - 1, Math.ceil((z + reach - oz) / cell));
    for (let j = j0; j <= j1; j++) {
      const pz = oz + (j + 0.5) * cell - z;
      for (let i = i0; i <= i1; i++) {
        const v = f(ox + (i + 0.5) * cell - x, pz);
        if (v > 0) a[j * n + i] = 1 - (1 - a[j * n + i]) * (1 - v);
      }
    }
  };
  for (let i = 0; i < shapes.length; i++) {
    if ((i & 15) === 15) yield;
    const s = shapes[i];
    const size = s.r > 0 ? 2 * s.r : Math.min(s.hx, s.hz) * 2;
    const reach = 0.45 + 0.3 * Math.min(s.h, 4), k = Math.min(0.85, 0.25 + 0.16 * Math.min(s.h, 4)) * Math.min(1, 0.35 + size * 1.5);
    stamp(s.x, s.z, reach + Math.max(s.r, s.hx, s.hz), (px, pz) => {
      let d;
      if (s.r > 0) d = Math.hypot(px, pz) - s.r;
      else {
        const lx = Math.abs(px * s.ux + pz * s.uz) - s.hx, lz = Math.abs(pz * s.ux - px * s.uz) - s.hz;
        d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
      }
      const t = 1 - Math.min(1, Math.max(d, 0) / reach);
      return k * t * t;
    });
  }
  for (let i = 0; i < discs.length; i++) {
    if ((i & 127) === 127) yield;
    const c = discs[i];
    stamp(c.x, c.z, c.r, (px, pz) => {
      const t = Math.min(1, Math.max(0, (c.r - Math.hypot(px, pz)) / (0.6 * c.r)));
      return c.k * t * t * (3 - 2 * t);
    });
  }
  const out = new Uint8Array(res * res);
  for (let j = 0; j < res; j++) {
    if ((j & 63) === 63) yield;
    for (let i = 0; i < res; i++) out[j * res + i] = Math.min(255, a[(j + pad) * n + i + pad] * 255 + 0.5);
  }
  return out;
}

/** A generator that samples `heightAt` at the centres of a `res` x `res` grid over one tile, as half floats, so shaders can tell how high a fragment stands above the ground. */
export function* bakeHeightTile({ x0, z0, size = AO_TILE, res, heightAt }) {
  const cell = size / res, out = new Uint16Array(res * res);
  for (let j = 0; j < res; j++) {
    if ((j & 7) === 7) yield;
    for (let i = 0; i < res; i++) out[j * res + i] = THREE.DataUtils.toHalfFloat(heightAt(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell));
  }
  return out;
}

/** The slot array textures a window of AO_SPAN x AO_SPAN tiles lives in; a tile (tx, tz) always sits in slot (tx mod AO_SPAN, tz mod AO_SPAN). */
export function occlusionSlots(res, heightRes) {
  const layers = AO_SPAN * AO_SPAN;
  const ao = new THREE.DataArrayTexture(new Uint8Array(res * res * layers), res, res, layers);
  ao.format = THREE.RedFormat;
  ao.type = THREE.UnsignedByteType;
  ao.magFilter = THREE.LinearFilter;
  ao.minFilter = THREE.LinearMipmapLinearFilter;
  ao.generateMipmaps = true;
  const height = new THREE.DataArrayTexture(new Uint16Array(heightRes * heightRes * layers), heightRes, heightRes, layers);
  height.format = THREE.RedFormat;
  height.type = THREE.HalfFloatType;
  height.magFilter = height.minFilter = THREE.LinearFilter;
  return {
    ao,
    height,
    put(slot, aoBytes, heights) {
      ao.image.data.set(aoBytes, slot * res * res);
      height.image.data.set(heights, slot * heightRes * heightRes);
      ao.addLayerUpdate(slot);
      height.addLayerUpdate(slot);
      ao.needsUpdate = height.needsUpdate = true;
    },
    dispose() {
      ao.dispose();
      height.dispose();
    },
  };
}
