// Traffic that yields to players: a vehicle with a player, a player's car or a held vehicle in its lane ahead brakes
// and holds, falling behind its timetable (world/trafficplan.js) by a local lag, then runs YIELD.catchUp faster until
// the lag is gone. Past YIELD.cap s it drives on (through a player, with a soft nudge) so it always rejoins poseNow().
// Each client steps it in fixed ticks of server time from the positions it already has, so clients with the same
// inputs agree; nothing is sent. Pure, so tools can load it in Node.
import { poseAt } from './trafficplan.js';
import { light } from './signals.js';

/**
 * Tick (s), catch-up (share faster), lag cap (s), brake and pull-away times (s from full speed), the lane half-width
 * margin (m), how long a player blocks it before it honks (s), and the mass (kg) a slow vehicle nudges people with.
 */
export const YIELD = { tick: 0.1, catchUp: 0.15, cap: 20, brake: 1.2, pull: 2, margin: 0.4, horn: 3, nudge: 400 };

/** A vehicle's yield state: `lag` s behind its timetable, `rate` timetable seconds per real second, `held` s blocked by a player, `through` once it gave up waiting at the cap (until its lane clears). */
export const fresh = () => ({ lag: 0, rate: 1, held: 0, through: false });

/** How far ahead (m) of its front a vehicle at `speed` m/s looks: what it covers braking, plus a gap. */
export const lookAhead = (speed) => (speed * YIELD.brake) / 2 + 3;

/**
 * Advances state `s` by `dt` real seconds. `stop` is what holds it this tick: 0 nothing, 1 a vehicle or a light,
 * 2 a player. Held, it eases to a stop and its lag grows; clear (or capped), it eases back, faster while it lags.
 */
export function step(s, dt, stop) {
  s.through = !!stop && (s.through || s.lag >= YIELD.cap);
  const target = s.through ? 1 : stop ? 0 : s.lag > 0 ? 1 + YIELD.catchUp : 1;
  s.rate = target < s.rate ? Math.max(target, s.rate - dt / YIELD.brake) : Math.min(target, s.rate + dt / YIELD.pull);
  s.lag = Math.min(YIELD.cap, Math.max(0, s.lag + (1 - s.rate) * dt));
  if (!s.lag && s.rate > 1) s.rate = 1;
  s.held = stop === 2 ? s.held + dt : 0;
  return s;
}

/**
 * Whether anything in `obstacles` ({ x, z, r }) is in the lane of a vehicle at pose `p` (x, z, unit dx, dz) of
 * length `len` and width `wide`: ahead of its front by at most `look` m and within its half-width plus the
 * obstacle's radius.
 */
export function inLane(p, len, wide, look, obstacles) {
  for (const o of obstacles) {
    const rx = o.x - p.x, rz = o.z - p.z, along = rx * p.dx + rz * p.dz - len / 2, lat = rx * p.dz - rz * p.dx;
    if (along > -0.5 && along < look + o.r && Math.abs(lat) < wide / 2 + o.r + YIELD.margin) return true;
  }
  return false;
}

/**
 * One fixed tick at server time `t` (s) for the whole fleet: `states` (one fresh() per vehicle) step from where each
 * vehicle is on its lagged timetable. `players` are bodies and players' cars as { x, z, r }; `out(V)` says whether a
 * car is out on the roads. A vehicle holds for a player in its lane; for another vehicle in its lane when either of
 * them lags (so a queue forms behind a held one and a late one never runs into one on time); and, while it lags,
 * for a signal ahead that isn't green, since its timetable only waits for the lights it was planned against.
 * Returns the poses it read, null for vehicles off the map.
 */
export function tick(fleet, states, t, players, out = () => true) {
  const poses = fleet.map((V, i) => (out(V) ? poseAt(V, t + V.offset - states[i].lag, {}) : null));
  const bodies = poses.map((p, i) => {
    if (!p) return null;
    const V = fleet[i], r = V.wide / 2, k = Math.max(0, V.len / 2 - r);
    return [-k, 0, k].map((a) => ({ x: p.x + p.dx * a, z: p.z + p.dz * a, r }));
  });
  const stops = poses.map((p, i) => {
    if (!p) return 0;
    const V = fleet[i], s = states[i], look = lookAhead(p.speed * s.rate);
    if (inLane(p, V.len, V.wide, look, players)) return 2;
    for (let k = 0; k < fleet.length; k++) if (k !== i && bodies[k] && (s.lag > 0 || states[k].lag > 0) && inLane(p, V.len, V.wide, look, bodies[k])) return 1;
    if (!s.lag) return 0;
    const brake = (p.speed * s.rate * YIELD.brake) / 2;
    for (const g of p.leg.lights) {
      const d = g.j * p.leg.ds - p.s;
      if (d > brake && d < look + 2 && light(g.J, g.axis, t) !== 0) return 1;
    }
    return 0;
  });
  states.forEach((s, i) => step(s, YIELD.tick, poses[i] ? stops[i] : 0));
  return poses;
}
