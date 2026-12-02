import { WADING } from '../world/vehicledata.js';

/** Speed factor for a vehicle moving at s m/s through water depth m deep for dt s; ford is where it stalls. */
export function waterDrag(s, depth, ford, dt) {
  const k = depth >= ford ? WADING.stall + WADING.stallQuad * s : (WADING.lin + WADING.quad * s) * (depth / ford);
  return 1 / (1 + k * dt);
}

/** Spray off a vehicle moving at s m/s through water at level; returns the seconds until the next burst. */
export function spray(splash, x, level, z, s, size = 1) {
  if (s < 1.5) return 0.2;
  splash.burst(x, level, z, Math.round(Math.min(14, 3 + s * 0.5) * size), Math.min(2.2, 0.4 + s * 0.07) * size);
  return Math.max(0.06, 0.4 / s);
}
