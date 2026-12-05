// The sea's tiling textures, computed off the main thread at boot (core/bootworker.js) as RGBA bytes, 256 px square.
// Pure math with no imports, so the worker bundle stays small.

const fract = (x) => x - Math.floor(x);
const mod = (a, n) => ((a % n) + n) % n;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Hash adapted from David Hoskins, Hash without Sine (MIT). See THIRD_PARTY_NOTICES.md.
function hash12(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.1031), c = fract(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fract((a + b) * c);
}

function hash22(x, y, out) {
  let a = fract(x * 0.1031), b = fract(y * 0.103), c = fract(x * 0.0973);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  out[0] = fract((a + b) * c);
  out[1] = fract((a + c) * b);
  return out;
}

function noiseP(x, y, nx, ny, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = mod(ix, nx) + seed, x1 = mod(ix + 1, nx) + seed, y0 = mod(iy, ny) + seed * 1.7, y1 = mod(iy + 1, ny) + seed * 1.7;
  return lerp(lerp(hash12(x0, y0), hash12(x1, y0), fx), lerp(hash12(x0, y1), hash12(x1, y1), fx), fy);
}

function fbmP(u, v, nx, ny, seed) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < 4; o++) {
    sum += amp * noiseP(u * nx, v * ny, nx, ny, seed + o * 13);
    norm += amp;
    nx *= 2; ny *= 2; amp *= 0.5;
  }
  return sum / norm;
}

// Voronoi border distance after Inigo Quilez's two-pass nearest-cell and bisector search (MIT), as used by
// glsl-studies foams/lib/02_breaking_sea_foam_lace_web.glsl; wrapped so the bake tiles.
const h2 = [0, 0];
function voronoiEdgeP(x, y, nx, ny, jitter, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const off = (i, j) => {
    hash22(mod(ix + i, nx) + seed, mod(iy + j, ny) + seed * 1.3, h2);
    return [i + h2[0] * jitter + (1 - jitter) * 0.5 - fx, j + h2[1] * jitter + (1 - jitter) * 0.5 - fy];
  };
  let md = 8, mr = [0, 0], mg = [0, 0];
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const r = off(i, j), d = r[0] * r[0] + r[1] * r[1];
      if (d < md) { md = d; mr = r; mg = [i, j]; }
    }
  }
  let edge = 8;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const r = off(mg[0] + i, mg[1] + j);
      const dx = r[0] - mr[0], dy = r[1] - mr[1], l = Math.hypot(dx, dy);
      if (l * l > 1e-5) edge = Math.min(edge, (0.5 * (mr[0] + r[0]) * dx + 0.5 * (mr[1] + r[1]) * dy) / l);
    }
  }
  return [edge, Math.sqrt(md)];
}

// Breaking-foam lace baked once to a tiling texture. Adapted from glsl-studies foams/lib/02_breaking_sea_foam_lace_web.glsl
// (MIT, https://github.com/gokayfem/glsl-studies/blob/main/foams/lib/02_breaking_sea_foam_lace_web.glsl).
// R: lace web strength (a higher threshold thins the web), G: where windows tear open first, B: plain tiling fbm.
export function laceData() {
  const S = 256, open = 0.35;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u0 = (x + 0.5) / S, v0 = (y + 0.5) / S;
      const u = u0 + 0.16 * (fbmP(u0, v0, 3, 3, 3) - 0.5), v = v0 + 0.16 * (fbmP(u0, v0, 3, 3, 41) - 0.5);
      const v1 = voronoiEdgeP(u * 6, v * 9, 6, 9, 0.92, 7);
      const v2 = voronoiEdgeP(u * 13, v * 19, 13, 19, 0.9, 19);
      const vb = voronoiEdgeP(u * 3, v * 5, 3, 5, 0.85, 31);
      const clump = fbmP(u, v, 11, 11, 53), burstNoise = fbmP(u, v, 7, 7, 67);
      const jit = (clump - 0.5) * 0.032;
      const node = smooth(0.3, 0, v1[0]) * smooth(0.36, 0.8, v1[1]) * lerp(0.065, 0.032, open);
      const d1 = v1[0] - (lerp(0.115, 0.052, open) + jit + node);
      const burst = smooth(lerp(0.18, 0.44, open), lerp(0.55, 0.82, open), vb[1] * 0.65 + burstNoise * 0.55);
      const tearField = vb[1] * 0.72 + (1 - clump) * 0.42;
      const tear = smooth(lerp(0.96, 0.52, open), lerp(1.18, 0.86, open), tearField);
      const rib1 = smooth(0.075, -0.045, d1) * (1 - 0.85 * tear);
      const rib2 = smooth(0.065, -0.035, v2[0] - (lerp(0.072, 0.032, open) + jit * 0.4)) * (1 - 0.92 * burst);
      const web = Math.max(rib1, rib2 * 0.78) + (clump - 0.5) * 0.14;
      const i = (y * S + x) * 4;
      data[i] = Math.min(1, Math.max(0, web)) * 255;
      data[i + 1] = (1 - smooth(0.45, 1.05, tearField)) * 255;
      data[i + 2] = fbmP(u0, v0, 8, 8, 89) * 255;
      data[i + 3] = 255;
    }
  }
  return data;
}

// Capillary chop riding on the swell, after smallWaves() in glsl-studies liquids/lib/12_deep_water_swell.glsl
// (MIT, https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-liquids-lib-12-deep-water-swell), baked as tiling slopes.
export function rippleData() {
  const S = 256;
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) h[y * S + x] = 0.045 * fbmP(x / S, y / S, 5, 10, 5) + 0.009 * noiseP((x / S) * 24, (y / S) * 34, 24, 34, 71);
  }
  const sx = new Float32Array(S * S), sy = new Float32Array(S * S);
  let max = 1e-6;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      sx[i] = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)];
      sy[i] = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
      max = Math.max(max, Math.abs(sx[i]), Math.abs(sy[i]));
    }
  }
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    data[i * 4] = (0.5 + 0.5 * sx[i] / max) * 255;
    data[i * 4 + 1] = (0.5 + 0.5 * sy[i] / max) * 255;
    data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 255;
  }
  return data;
}
