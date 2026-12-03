// Light emitters: every light source in the world (lamps, lanterns, string-light runs, stall lamps, fires) registers
// here, and render/lightpool.js lights the nearest ones at night with a fixed pool of real lights plus cheap glow fill.
// Pure (imports only the ownership scope), so any feature can register without touching the renderer.

import { currentOwner, owned } from '../world/owner.js';

export const EMITTERS = new Set();

/**
 * Register a light source and get its handle back (move it, dim it with `on`, `remove()` it).
 * x, y, z: where the light sits. color: hex string. power: real-light strength (1 is a stall lamp, 0 makes it glow-only).
 * range: metres the real light reaches. floor: ground height under it for the light pool (null for none).
 * pool: pool radius in metres (0 for none). halo: glow sprite size in metres (0 for none).
 * rank: pick weight against nearer emitters (2 wins over a nearer 1). flicker: 0 steady, 1 a fire.
 * on: 0 to 1, the owner's own switch (a market that closes, a fire that's out); the sky's darkness multiplies it.
 */
export function addEmitter({ x, y, z, color = '#ffcf8f', power = 1, range = 9, floor = null, pool = 0, halo = 0, rank = 1, flicker = 0, on = 1 }) {
  const e = { x, y, z, color, power, range, floor, pool, halo, rank, flicker, on, seed: EMITTERS.size * 1.7, live: true };
  e.remove = () => {
    e.live = false;
    EMITTERS.delete(e);
  };
  EMITTERS.add(e);
  const o = currentOwner();
  if (o) owned(o, 'emitters', e.remove);
  return e;
}

/**
 * Register a string-light run as a few emitters along it rather than one per bulb: `points` is the run's polyline
 * ([x, y, z] each), with an emitter every `every` metres (at least one per run). `floor` may be a function of (x, z).
 * Returns the emitters.
 */
export function addRun(points, opts = {}, every = 7) {
  const segs = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, az] = points[i - 1], [bx, by, bz] = points[i], len = Math.hypot(bx - ax, by - ay, bz - az);
    segs.push([ax, ay, az, bx, by, bz, len, total]);
    total += len;
  }
  const n = Math.max(1, Math.round(total / every)), out = [];
  for (let k = 0; k < n; k++) {
    const d = ((k + 0.5) / n) * total, s = segs.find((g) => d <= g[7] + g[6]) || segs[segs.length - 1];
    const u = s[6] ? (d - s[7]) / s[6] : 0;
    const x = s[0] + (s[3] - s[0]) * u, z = s[2] + (s[5] - s[2]) * u;
    out.push(addEmitter({ ...opts, x, y: s[1] + (s[4] - s[1]) * u, z, floor: typeof opts.floor === 'function' ? opts.floor(x, z) : opts.floor }));
  }
  return out;
}

/** Set `on` for a list of emitters, e.g. a venue fading its lights with its own schedule. */
export function setOn(list, v) {
  for (const e of list) e.on = v;
}
