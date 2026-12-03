// How busy the roads are through the game day, for the scheduled traffic: the game clock (core/gametime.js) reads the
// hour and weekday from the server's clock, so every client agrees. Kept apart from world/traffic.js and
// world/trafficplan.js, which run on real time only (docs/TIME.md). Pure, so tools can load it in Node.
import { gameAt } from '../core/gametime.js';
import { DENSITY } from './trafficdata.js';

/** The share of the cars that drive at server time `ms` (0 to 1), eased between the hours of DENSITY. */
export function busyAt(ms) {
  const g = gameAt(ms), D = g.weekday === 0 || g.weekday === 6 ? DENSITY.weekend : DENSITY.weekday, h = Math.floor(g.hour), u = g.hour - h;
  return D[h % 24] + (D[(h + 1) % 24] - D[h % 24]) * u;
}
