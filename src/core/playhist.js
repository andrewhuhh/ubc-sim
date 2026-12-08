// The play sampler's fixed frame-gap histogram and percentile helpers (core/playsample.js): pure, allocation-free per frame.

/** Upper bounds (ms) of the frame-gap buckets: fine below 50 ms, coarse above. */
export const EDGES = [4, 6, 8, 10, 12, 14, 16, 17, 18, 20, 22, 25, 28, 30, 33, 36, 40, 45, 50, 60, 70, 85, 100, 125, 150, 200, 250, 300, 500, 1000, 2000, Infinity];
const LUT = new Uint8Array(2001);
for (let ms = 0, b = 0; ms <= 2000; ms++) {
  while (ms >= EDGES[b]) b++;
  LUT[ms] = b;
}
/** The bucket of a frame gap of ms. */
export const bucket = (ms) => (ms >= 2000 ? EDGES.length - 1 : LUT[ms > 0 ? ms | 0 : 0]);

/** The q quantile of the n frames counted in hist, interpolated within its bucket and never above max. */
export function histPct(hist, n, q, max) {
  if (!n) return 0;
  const want = q * n;
  let seen = 0;
  for (let b = 0; b < hist.length; b++) {
    if (!hist[b]) continue;
    if (seen + hist[b] >= want) {
      const lo = b ? EDGES[b - 1] : 0, hi = Math.min(EDGES[b], max);
      return Math.min(max, lo + (Math.max(0, hi - lo) * (want - seen)) / hist[b]);
    }
    seen += hist[b];
  }
  return max;
}

/** The q quantile (nearest rank) of the first n values of a reservoir, sorted in scratch. */
export function resPct(res, n, q, scratch) {
  if (!n) return null;
  for (let i = 0; i < n; i++) scratch[i] = res[i];
  const s = scratch.subarray(0, n).sort();
  return s[Math.min(n - 1, Math.floor(q * n))];
}

/** The crowd bucket of a count of people around. */
export const crowdBucket = (n) => (n <= 0 ? '0' : n <= 5 ? '1-5' : n <= 20 ? '6-20' : '21+');
