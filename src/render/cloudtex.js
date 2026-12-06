// Cloud noise for render/clouds.js. Pure math with no imports, so the boot worker can compute it.

export const N3 = 32, N2 = 128;

function hash(i) {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Random lattice values or feature points for a tileable grid of cells³ (cells² when flat). */
function lattice(cells, seed, flat, points) {
  const n = cells * cells * (flat ? 1 : cells), out = new Float32Array(n * (points ? 3 : 1));
  for (let i = 0; i < out.length; i++) out[i] = hash(seed * 1000.17 + i * 1.37);
  return out;
}

/** Tileable value noise, 0 to 1, at a point given in cells. */
function value(L, cells, fx, fy, fz) {
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  const s = (t) => t * t * (3 - 2 * t), u = s(fx - ix), v = s(fy - iy), w = s(fz - iz);
  const x0 = ix % cells, x1 = (ix + 1) % cells, y0 = (iy % cells) * cells, y1 = ((iy + 1) % cells) * cells;
  const c2 = cells * cells, z0 = (iz % cells) * c2, z1 = ((iz + 1) % cells) * c2;
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(L[x0 + y0 + z0], L[x1 + y0 + z0], u), l(L[x0 + y1 + z0], L[x1 + y1 + z0], u), v),
    l(l(L[x0 + y0 + z1], L[x1 + y0 + z1], u), l(L[x0 + y1 + z1], L[x1 + y1 + z1], u), v), w);
}

/** Tileable inverted Worley (1 at a feature point), at a point given in cells. */
function worley(F, cells, fx, fy, fz) {
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  let best = 9;
  for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const cx = ix + a, cy = iy + b, cz = iz + c;
    const k = (((cx + cells) % cells) + ((cy + cells) % cells) * cells + ((cz + cells) % cells) * cells * cells) * 3;
    const dx = cx + F[k] - fx, dy = cy + F[k + 1] - fy, dz = cz + F[k + 2] - fz;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < best) best = d;
  }
  return 1 - Math.min(1, Math.sqrt(best));
}

/** Stretches a channel to the full 0 to 255 range. */
function stretch(v, d, ch, stride) {
  let lo = Infinity, hi = -Infinity;
  for (const x of v) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  for (let i = 0; i < v.length; i++) d[i * stride + ch] = ((v[i] - lo) / (hi - lo)) * 255;
}

/** R: billowy base shape (value fbm carved by Worley), G: Worley detail. */
export function noiseVolumeData() {
  const n = N3 ** 3, d = new Uint8Array(n * 4), shape = new Float32Array(n), detail = new Float32Array(n);
  const V = [4, 8, 16].map((c, i) => lattice(c, 1 + i)), W = [4, 8, 16].map((c, i) => lattice(c, 11 + i, false, true));
  for (let z = 0, i = 0; z < N3; z++) for (let y = 0; y < N3; y++) for (let x = 0; x < N3; x++, i++) {
    const at = (c) => [(x / N3) * c, (y / N3) * c, (z / N3) * c];
    const v = value(V[0], 4, ...at(4)) * 0.6 + value(V[1], 8, ...at(8)) * 0.3 + value(V[2], 16, ...at(16)) * 0.1;
    const w = worley(W[0], 4, ...at(4)) * 0.65 + worley(W[1], 8, ...at(8)) * 0.35;
    shape[i] = Math.max(0, w * 0.55 + v * 0.65 - 0.12);
    detail[i] = worley(W[1], 8, ...at(8)) * 0.6 + worley(W[2], 16, ...at(16)) * 0.4;
  }
  stretch(shape, d, 0, 4);
  stretch(detail, d, 1, 4);
  return d;
}

/** Where clouds may form: tileable fbm, so cover thresholds it into scattered or broken fields. */
export function coverMapData() {
  const d = new Uint8Array(N2 * N2 * 4), v = new Float32Array(N2 * N2);
  const V = [4, 8, 16, 32].map((c, i) => lattice(c, 31 + i, true));
  const flat = (L, c, x, y) => {
    const fx = (x / N2) * c, fy = (y / N2) * c, ix = Math.floor(fx), iy = Math.floor(fy);
    const s = (t) => t * t * (3 - 2 * t), u = s(fx - ix), w = s(fy - iy);
    const x1 = (ix + 1) % c, y0 = iy * c, y1 = ((iy + 1) % c) * c;
    return (L[ix + y0] * (1 - u) + L[x1 + y0] * u) * (1 - w) + (L[ix + y1] * (1 - u) + L[x1 + y1] * u) * w;
  };
  for (let y = 0, i = 0; y < N2; y++) for (let x = 0; x < N2; x++, i++) {
    v[i] = flat(V[0], 4, x, y) * 0.45 + flat(V[1], 8, x, y) * 0.3 + flat(V[2], 16, x, y) * 0.17 + flat(V[3], 32, x, y) * 0.08;
  }
  stretch(v, d, 0, 4);
  for (let i = 0; i < N2 * N2; i++) d[i * 4 + 3] = 255;
  return d;
}
