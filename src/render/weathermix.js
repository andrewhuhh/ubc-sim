import { weatherAt } from '../core/gametime.js';

export const EASE_MS = 90000;

/**
 * The weather the world looks like at ms: weights per kind ({ cloudy: 0.7, rain: 0.3 }) that ease from one scheduled
 * spell to the next over EASE_MS, centred on the switch, so the look is halfway there at the scheduled time. It is a
 * pure function of the clock like weatherAt, so every client sees the same blend. Gameplay keeps the discrete kind.
 */
export function weatherMix(ms) {
  const w = weatherAt(ms);
  let a = w, b = w, t = 0;
  if (ms > w.end - EASE_MS / 2) {
    b = weatherAt(w.end + 1);
    t = (ms - w.end + EASE_MS / 2) / EASE_MS;
  } else if (ms < w.start + EASE_MS / 2) {
    a = weatherAt(w.start - 1);
    t = (ms - w.start + EASE_MS / 2) / EASE_MS;
  }
  const s = Math.max(0, Math.min(1, t)), k = s * s * (3 - 2 * s), mix = {};
  mix[a.kind] = 1 - k;
  mix[b.kind] = (mix[b.kind] || 0) + k;
  return mix;
}

/** A kind name or a mix, as a mix. */
export const mixOf = (w) => (typeof w === 'string' ? { [w]: 1 } : w || {});

/** The mix-weighted average of a per-kind table, with d for kinds it lacks. */
export function blend(w, table, d = 0) {
  let v = 0;
  for (const [k, x] of Object.entries(mixOf(w))) v += x * (table[k] ?? d);
  return v;
}
