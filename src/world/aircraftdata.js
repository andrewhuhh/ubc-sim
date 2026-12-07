// Aircraft over and around the campus (world/aircraft.js): high jets with contrails, helicopters on the Helijet and
// coastal routes, and floatplanes landing on and taking off from English Bay off Spanish Banks. Every flight is a pure
// function of the server's clock (seconds), so all players see the same sky with nothing sent or stored. Pure data and
// maths, so tools/aircraft-check.mjs can check the schedule and the routes against the terrain in Node.
// World axes: +x east, -z north, metres; the water plane is at WATER_LEVEL (-1.1).

/** Water plane height, a copy of terrain.js WATER_LEVEL (registries import no world modules); the check keeps them equal. */
export const WATER = -1.1;

/** A number in [0, 1) from an integer slot and a salt: the same on every client. */
export function hash(k, salt) {
  let h = Math.imul(k | 0, 0x9e3779b1) ^ Math.imul((salt | 0) + 0x632be5ab, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

/**
 * High jets crossing on the airways over Vancouver: one may start every `slot` s (with `chance`), `start` of the slot
 * in, at cruise (`alt` m, `speed` m/s) on one of AIRWAYS, flying `reach` m either side of its closest point. Its
 * contrail persists `life` s and drifts with the high wind (`wind` m/s toward `windTo` degrees). On the Low preset only
 * the jets with `low` set show, about half. `pool` bounds how many are up at once (tools/aircraft-check.mjs).
 * The sky is drawn shrunk by `scale` about the camera so a jet 50 km off fits the 7 km far plane at its true angle.
 */
export const JETS = {
  slot: 180, chance: 0.75, start: 0.3, low: 0.5, speed: [225, 255], alt: [9300, 11900], reach: 46000, life: [55, 150],
  wind: [6, 16], windTo: 75, pool: 4, scale: 1 / 9, size: 1.5, points: 48, lowPoints: 24,
};

/** Compass heading (degrees) and cross-track offset range (m) of each airway: Alaska and Asia overflights, transcontinental and coastal. */
export const AIRWAYS = [
  { heading: 325, offset: [-26000, 14000] },
  { heading: 145, offset: [-14000, 26000] },
  { heading: 292, offset: [-20000, 20000] },
  { heading: 112, offset: [-20000, 20000] },
  { heading: 162, offset: [-24000, 18000] },
];

/** The jet of slot k into out, or null when the slot is empty. Times in s on the server clock. */
export function jet(k, out) {
  if (hash(k, 1) >= JETS.chance) return null;
  const J = JETS, way = AIRWAYS[Math.floor(hash(k, 2) * AIRWAYS.length)], speed = lerp(...J.speed, hash(k, 6));
  out.k = k;
  out.start = (k + hash(k, 3) * J.start) * J.slot;
  out.heading = (way.heading + (hash(k, 4) - 0.5) * 8) * DEG;
  out.offset = lerp(...way.offset, hash(k, 5));
  out.speed = speed;
  out.alt = lerp(...J.alt, hash(k, 7));
  out.life = lerp(...J.life, hash(k, 8));
  out.wind = lerp(...J.wind, hash(k, 9));
  out.low = hash(k, 10) < J.low;
  out.fly = (2 * J.reach) / speed;
  out.end = out.start + out.fly + out.life;
  return out;
}

/** Where jet j is t s after its start (t may run past either end; the track is straight). */
export function jetAt(j, t, out) {
  const s = -JETS.reach + j.speed * t, dx = Math.sin(j.heading), dz = -Math.cos(j.heading);
  out.x = dz * -j.offset + dx * s;
  out.z = dx * j.offset + dz * s;
  out.y = j.alt;
  return out;
}

/**
 * Helicopters: one may fly every `slot` s (with `chance`) along one of ROUTES, either way, at `speed` m/s and the
 * route's `alt` m; `round` m of the polyline either side of a corner is averaged into a turn.
 */
export const HELI = { slot: 1200, chance: 0.3, speed: 62, round: 450 };

/** Helicopter routes: Helijet from Vancouver Harbour over English Bay and past Point Grey to Victoria; a coastal patrol from the Strait past Wreck Beach to the Fraser's North Arm and YVR. */
export const ROUTES = [
  { name: 'helijet', alt: 330, pts: [[9000, -3700], [2600, -2900], [-1900, -1900], [-9500, 4600]] },
  { name: 'coast', alt: 240, pts: [[-8500, -1200], [-2900, 600], [-1300, 2900], [1500, 4300], [6500, 6200]] },
];

for (const r of ROUTES) {
  r.legs = r.pts.slice(1).map((p, i) => Math.hypot(p[0] - r.pts[i][0], p[1] - r.pts[i][1]));
  r.len = r.legs.reduce((a, b) => a + b, 0);
}

/** The helicopter of slot k into out, or null. */
export function heli(k, out) {
  if (hash(k, 21) >= HELI.chance) return null;
  const route = ROUTES[Math.floor(hash(k, 22) * ROUTES.length)], fly = route.len / HELI.speed;
  out.k = k;
  out.route = route;
  out.back = hash(k, 23) < 0.5;
  out.fly = fly;
  out.start = k * HELI.slot + hash(k, 24) * (HELI.slot - fly);
  out.end = out.start + fly;
  return out;
}

function along(r, s, out) {
  const pts = r.pts;
  if (s <= 0) return (out.x = pts[0][0]), (out.z = pts[0][1]), out;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = r.legs[i - 1];
    if (s <= d || i === pts.length - 1) {
      const t = s / d;
      out.x = a[0] + (b[0] - a[0]) * t;
      out.z = a[1] + (b[1] - a[1]) * t;
      return out;
    }
    s -= d;
  }
  return out;
}

const _a = { x: 0, z: 0 };
/** Where helicopter h is t s after its start: the route at constant speed, corners rounded by a 5-sample average. */
export function heliAt(h, t, out) {
  const r = h.route, s0 = (h.back ? h.fly - t : t) * HELI.speed;
  let x = 0, z = 0;
  for (let i = -2; i <= 2; i++) {
    along(r, Math.max(0, Math.min(r.len, s0 + (i / 2) * HELI.round)), _a);
    x += _a.x;
    z += _a.z;
  }
  out.x = x / 5;
  out.z = z / 5;
  out.y = r.alt + 25 * Math.sin(t * 0.05);
  return out;
}

/**
 * Floatplanes on English Bay: one may come every `slot` s (with `chance`), an arrival or a departure. The lane runs
 * from the touchdown point `at` along `heading` degrees (east-north-east, toward Coal Harbour) on open water about
 * 650 m off Spanish Banks. An arrival comes in over the Strait north of Point Grey, lands at `at`, runs out and
 * step-taxis east into the haze; a departure is the same flight backwards: it taxis in from the east, takes off at
 * `at` and climbs out west. PHASES are its legs: s long, speed from v0 to v1 m/s, height from y0 to y1 m above the water.
 */
export const SEAPLANE = { slot: 1200, chance: 0.5, at: [700, -2550], heading: 75, keep: 90, final: 700 };
export const PHASES = [
  { name: 'approach', s: 95, v0: 56, v1: 50, y0: 430, y1: 60 },
  { name: 'flare', s: 22, v0: 50, v1: 32, y0: 60, y1: 0, ease: true },
  { name: 'runout', s: 28, v0: 32, v1: 9, y0: 0, y1: 0 },
  { name: 'taxi', s: 400, v0: 9, v1: 9, y0: 0, y1: 0 },
];
{
  let d = 0, t = 0;
  for (const p of PHASES) {
    p.t = t;
    p.d = d;
    p.len = ((p.v0 + p.v1) / 2) * p.s;
    t += p.s;
    d += p.len;
  }
  SEAPLANE.fly = t;
  SEAPLANE.touch = PHASES[0].len + PHASES[1].len;
  SEAPLANE.total = d;
}

/** The floatplane of slot k into out, or null. */
export function seaplane(k, out) {
  if (hash(k, 41) >= SEAPLANE.chance) return null;
  out.k = k;
  out.arrive = hash(k, 42) < 0.5;
  out.fly = SEAPLANE.fly;
  out.start = k * SEAPLANE.slot + hash(k, 43) * (SEAPLANE.slot - SEAPLANE.fly);
  out.end = out.start + SEAPLANE.fly;
  return out;
}

/** An arrival's leg at t s: distance flown along the lane (m), height above the water (m) and speed (m/s). */
function arrival(t, out) {
  let p = PHASES[0];
  for (const q of PHASES) if (t >= q.t) p = q;
  const u = Math.max(0, Math.min(p.s, t - p.t)), a = (p.v1 - p.v0) / p.s, f = u / p.s;
  out.d = p.d + p.v0 * u + 0.5 * a * u * u;
  out.v = p.v0 + a * u;
  out.h = lerp(p.y0, p.y1, p.ease ? 1 - (1 - f) * (1 - f) : f);
  out.on = out.h <= 0.01;
  return out;
}

const _leg = { d: 0, v: 0, h: 0, on: false };
/** Where floatplane p is t s after its start, and whether it is on the water (out.on) at what speed (out.v). */
export function seaplaneAt(p, t, out) {
  arrival(p.arrive ? t : p.fly - t, _leg);
  const S = SEAPLANE, h = S.heading * DEG, s = _leg.d - S.touch;
  out.x = S.at[0] + Math.sin(h) * s;
  out.z = S.at[1] - Math.cos(h) * s;
  out.y = WATER + _leg.h;
  out.on = _leg.on;
  out.v = _leg.v;
  return out;
}

/** Whether (x, z) is within m metres of the floatplane lane (`keep` m either side, from `final` m short of touchdown to the taxi's end): boats keep out of it. */
export function inLane(x, z, m = 0) {
  const S = SEAPLANE, h = S.heading * DEG, dx = Math.sin(h), dz = -Math.cos(h), rx = x - S.at[0], rz = z - S.at[1];
  const s = rx * dx + rz * dz, off = Math.abs(rx * dz - rz * dx);
  return s > -S.final - m && s <= S.total - S.touch + m + 1 && off < S.keep + m;
}
