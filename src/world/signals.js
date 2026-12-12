// Traffic signal phases as a pure function of the server's clock (core/realtime.js), so every client shows the same
// light, and the scheduled traffic (world/trafficplan.js) and the crowd (npc/crowd.js) wait for the same green. A
// controller has two axes: 0 along its main road, 1 across it. Axis 0 is green for GREEN s, amber for AMBER s, then
// all red until axis 1 takes the second half of the cycle. People cross a road with the green of the other axis:
// WALK s of walk, then flashing don't-walk until that green ends. Pure, so tools can load it in Node.

export const CYCLE = 60, GREEN = 24, AMBER = 3.5, WALK = 8;
const HALF = CYCLE / 2;

const mod = (v, m) => ((v % m) + m) % m;

function hash(n) {
  let h = Math.imul(n ^ 0x5bd1e995, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** A signal leg's road-class width: leg[6] where the road is drawn narrower or wider than its class (tools/road_fit.py), else its drawn width. */
export const classWidth = (l) => l[6] ?? l[4];

/**
 * Signal controllers from campus.json's `ctl`: one per signalled junction (main road from its widest leg by class,
 * `r` the distance from the centre to the stop lines), plus one per pedestrian signal that isn't part of a junction.
 */
export function controllers(ctl) {
  const out = [];
  for (const s of ctl?.sig || []) {
    const main = s.legs.reduce((a, l) => (classWidth(l) > classWidth(a) ? l : a), s.legs[0]);
    const spread = Math.max(0, ...s.legs.map((l) => Math.hypot(l[0] - s.x, l[1] - s.z)));
    out.push({ x: s.x, z: s.z, id: s.id, ax: main[2], az: main[3], phase: hash(s.id) * CYCLE, legs: s.legs, r: spread + main[4] / 2 + 3.5, ped: false });
  }
  const P = ctl?.ped || [];
  for (let i = 0; i + 4 < P.length; i += 5) {
    const x = P[i], z = P[i + 1], ux = P[i + 2], uz = P[i + 3], w = P[i + 4];
    if (out.some((J) => Math.hypot(J.x - x, J.z - z) < (J.ped ? 15 : J.r + 15))) continue;
    const id = (Math.round(x * 10) * 7919) ^ Math.round(z * 10);
    out.push({ x, z, id, ax: ux, az: uz, phase: hash(id) * CYCLE, legs: [[x, z, ux, uz, w, 1], [x, z, -ux, -uz, w, 1]], r: 4, ped: true });
  }
  return out;
}

/**
 * Squared distance of (x, z) from J's centre as traffic meets it: straight-line at a junction; at a pedestrian signal
 * the distance along the road, for any lane across it, and Infinity off the road.
 */
export function reach2(J, x, z) {
  const dx = x - J.x, dz = z - J.z;
  if (!J.ped) return dx * dx + dz * dz;
  const along = dx * J.ax + dz * J.az;
  return Math.abs(dx * J.az - dz * J.ax) < J.legs[0][4] / 2 + 1 ? along * along : Infinity;
}

/** Which of J's axes a road direction belongs to: 0 along its main road, 1 across it. */
export const axisOf = (J, ux, uz) => (Math.abs(ux * J.ax + uz * J.az) >= 0.7071 ? 0 : 1);

const local = (J, axis, t) => mod(t + J.phase - axis * HALF, CYCLE);

/** The light for traffic on `axis` at server time `t` (s): 0 green, 1 amber, 2 red. */
export function light(J, axis, t) {
  const c = local(J, axis, t);
  return c < GREEN ? 0 : c < GREEN + AMBER ? 1 : 2;
}

/** Seconds from `t` until `axis` is green with at least `margin` s of it left (0 if it already is). */
export function untilGreen(J, axis, t, margin = 0) {
  const c = local(J, axis, t);
  return c < GREEN - margin ? 0 : CYCLE - c;
}

/** The pedestrian head for crossing a road on `axis` at `t`: 0 walk, 1 flashing don't walk, 2 don't walk. */
export function walk(J, axis, t) {
  const c = local(J, 1 - axis, t);
  return c < WALK ? 0 : c < GREEN ? 1 : 2;
}

/** Seconds from `t` until someone may start across a road on `axis` (0 during the walk). */
export function untilWalk(J, axis, t) {
  const c = local(J, 1 - axis, t);
  return c < WALK - 1 ? 0 : CYCLE - c;
}

/** The controller whose junction holds (x, z), or null. */
export function controllerAt(list, x, z, pad = 0) {
  for (const J of list) if (Math.hypot(J.x - x, J.z - z) < J.r + pad) return J;
  return null;
}
