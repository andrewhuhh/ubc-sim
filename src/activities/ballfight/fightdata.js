// The seasonal ball fight as plain data: the rules, the zones (baked into fightzones.js by tools/fight-zones.mjs) and
// the seasonal skins. The client (activities/ballfight/) and the Region Durable Object (server/region.js, which keeps
// the score) both read it. Pure: imports only the baked zones and the game clock.
import { ZONES, EXCLUDE } from './fightzones.js';
import { gameAt, SEASON_DAYS } from '../../core/gametime.js';

export { ZONES, EXCLUDE };

/**
 * Rules. `pips` hits knock a player out; health comes back one pip every `regenEvery` s from `regenAfter` s after the
 * last hit. Each of the `charges` balls reloads on its own `reload` s after it is thrown, and throws are at least
 * `cadence` s apart. A click throws at once: the ball flies at `speed` m/s, falling at `gravity` times the world's, and
 * is gone after `life` s; the swing bonks within `reach` m. A ball meets a fighter it passes within `body` m of, up to
 * `height` m above their feet. A knockout shows `knock` s of the knock screen; the region brings the player back at
 * their respawn point `respawn` s after it (`downMax` s is the most a knocked-out player stays down), and respawn gives
 * `shield` s with no hits taken and no throws or swings. Leaving is
 * refused for `exitLock` s after a throw or a hit; outside the zone a player has `outside` s to get back, and a player
 * removed from a fight can't rejoin for `rejoin` s. With `interiorsInBounds` an interior inside the zone is part of it
 * (joining, staying and fighting there); off, being in an interior counts as outside the zone. Peers' pips show within
 * the zone's radius plus `labelReach` m, at `labelIdle` opacity while full. Marks left by a ball last `markLife` s.
 */
export const FIGHT = {
  pips: 3, regenAfter: 5, regenEvery: 1.5,
  charges: 5, reload: 2, cadence: 0.2,
  speed: 180, gravity: 0.1, life: 0.8, size: 0.11,
  reach: 2.4, body: 0.45, height: 1.8,
  knock: 0.5, respawn: 0.5, downMax: 15, shield: 0.5,
  exitLock: 5, outside: 4, rejoin: 5,
  labelReach: 20, labelIdle: 0.6,
  markLife: 5,
  interiorsInBounds: true,
};

/**
 * Rounds, per zone (server/fightround.js): `count` s after a 2nd fighter joins, a round runs `live` s or until someone
 * reaches `first` KOs. Through the countdown each fighter holds a start spot (startSpot: the zone's respawn points,
 * then rings of `ring` m around them) with throws and hits off; the region ignores positions more than `spot` m off it.
 * The round starts everyone with full health and charges and `shield` s of shield.
 * Down to one fighter, the clock stops for `grace` s and then the round ends with no contest. `results` s of results
 * (the podium) follow, then the next countdown when 2 or more are still fighting. A round with `feedAt` or more fighters
 * placed is a room news line.
 */
export const ROUND = { count: 10, live: 300, first: 20, shield: 2, grace: 30, results: 12, feedAt: 3, spot: 3, ring: 2.5 };

/** How far a ball flies before it is gone, in metres. */
export const RANGE = FIGHT.speed * FIGHT.life;

/**
 * What a finished round pays (server/fightpay.js, PAYOUTS.fight), in cents by place: `big` with `bigAt` or more
 * fighters placed, `small` with `min` to bigAt - 1. A round pays only when it ran `roundMs` and ended on the score or
 * the clock. A payee needs an account `ageMs` old, `inMs` in the round, `throws` throws and knockouts on `opps`
 * distinct real opponents: each `oppMs` in the round with `oppThrows` throws, and not an alt (no shared device, nor a
 * shared IP on a network ipBlockable() trusts, in sessions from the last `altMs`). The opponent a payee knocked out
 * most is their pair: a pair is paid at most `pairRounds` rounds per `pairMs`. A paid win is shouted to every room
 * at most once per room every `shoutRoomMs` and once per winner every `shoutWinnerMs`.
 */
export const PAY = {
  big: [2500, 1200, 600], small: [1500, 500], bigAt: 5, min: 3,
  roundMs: 90e3, ageMs: 24 * 3600e3, inMs: 90e3, throws: 5, opps: 2, oppMs: 60e3, oppThrows: 5,
  altMs: 30 * 24 * 3600e3, pairRounds: 2, pairMs: 24 * 3600e3,
  shoutRoomMs: 10 * 60e3, shoutWinnerMs: 3600e3,
};

const inRing = (p, x, z) => {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};

/** Whether (x, z) is inside zone `zone`: in its circle and not on a cut (a beach). */
export const inZone = (zone, x, z) => !!zone && (x - zone.x) ** 2 + (z - zone.z) ** 2 <= zone.r * zone.r && !zone.cut.some((p) => inRing(p, x, z));

/** The index of the zone holding (x, z), or -1. */
export function zoneAt(x, z) {
  for (let i = 0; i < ZONES.length; i++) if (inZone(ZONES[i], x, z)) return i;
  return -1;
}

/** Whether (x, z) is inside an excluded area (a school, childcare, the hospital or a residence). */
export const excluded = (x, z) => EXCLUDE.some((e) => inRing(e.p, x, z));

/** The respawn point [x, y, z] of a zone farthest from `from` ({ x, z }, or null for any). */
export function farthestSpawn(zone, from) {
  if (!from) return zone.spawns[0];
  let best = zone.spawns[0], d = -1;
  for (const s of zone.spawns) {
    const e = (s[0] - from.x) ** 2 + (s[2] - from.z) ** 2;
    if (e > d) {
      d = e;
      best = s;
    }
  }
  return best;
}

/** Start spot i [x, y, z] of a zone for the countdown: its respawn points first, then rings of ROUND.ring m around them. */
export function startSpot(zone, i) {
  const n = zone.spawns.length, s = zone.spawns[i % n], k = Math.floor(i / n);
  if (!k) return s;
  const a = (i % n) * 1.7 + k * 2.4;
  return [s[0] + Math.cos(a) * ROUND.ring * k, s[1], s[2] + Math.sin(a) * ROUND.ring * k];
}

/** Whether (x, z) is within ROUND.spot m of start spot `spot`. */
export const onSpot = (spot, x, z) => Math.hypot(x - spot[0], z - spot[2]) <= ROUND.spot;

/**
 * The four looks of the ball by season (seasonYear: 0 spring, 1 summer, 2 fall, 3 winter): its name in the join
 * prompt, its colours, and the rim players wear in a fight.
 */
export const SKINS = [
  { id: 'petal', name: 'petal', ball: '#f6b8cf', mark: '#f2d64b', rim: '#ff8fbf' },
  { id: 'balloon', name: 'water balloon', ball: '#3fb6ff', mark: '#2a3a4a', rim: '#5fe3ff' },
  { id: 'leaf', name: 'leaf', ball: '#c8642a', mark: '#6b4a22', rim: '#ffa040' },
  { id: 'snow', name: 'snowball', ball: '#f4f8ff', mark: '#e8f0ff', rim: '#bfe6ff' },
];

/** Blend weights of the four skins at year position y: a season holds its look and cross-fades over `edge` seasons. */
export function skinWeights(y, edge = 0.125) {
  const t = (((y % 4) + 4) % 4) - 0.5;
  const w = [0, 0, 0, 0];
  const i = Math.floor(t), f = t - i;
  const k = Math.max(0, Math.min(1, (f - 0.5 + edge / 2) / edge));
  const s = k * k * (3 - 2 * k);
  w[(i + 4) % 4] += 1 - s;
  w[(i + 5) % 4] += s;
  return w;
}

/** The skin that names the season at year position y (switches at the midpoint of the blend). */
export const skinAt = (y) => {
  const w = skinWeights(y);
  return SKINS[w.indexOf(Math.max(...w))];
};

/** The skin of the season at server time ms. */
export const seasonSkin = (ms) => {
  const g = gameAt(ms);
  return skinAt((g.dayOfYear + g.hour / 24) / SEASON_DAYS);
};

/**
 * Announce in Global (server/fight.js call, server/presence.js fightCall): before a round (waiting for a 2nd fighter or
 * counting down) and with fewer than `full` fighters in the zone, a fighter may call others to it, once per `accountMs`
 * per account and once per `zoneMs` per zone and room. The line is built on the server from the fighter's name, the
 * zone and the season's ball. A call lives `zoneMs`: until then any other player in the caller's room may answer it
 * once with On my way (server/fight.js go, server/presence.js fightGo), up to `goMax` players per call, at most one
 * try per `goGapMs` per connection.
 */
export const CALL = { accountMs: 5 * 60e3, zoneMs: 10 * 60e3, full: 8, goMax: 24, goGapMs: 2000 };

/** The On my way tail on a call: `names` newest first (muted ones left out), `n` everyone on their way. */
export const goLine = (names, n) => {
  if (!names.length) return n + ' on their way';
  if (n === 1) return names[0] + ' is on their way';
  if (n === 2 && names.length > 1) return names[0] + ' and ' + names[1] + ' are on their way';
  return names[0] + ' +' + (n - 1) + ' on their way';
};

/** The announcement's parts: the name and the place are the two links in chat. */
export const callParts = (name, place, ball) => ['Join ', name, ' at ', place, ' for a ' + ball + ' fight'];

/** The announcement as one line. */
export const callLine = (name, place, ball) => callParts(name, place, ball).join('');
