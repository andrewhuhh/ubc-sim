// Hidden fish schools in the deep sea (AGA-544). Unlike a deep-sea frenzy (deepfrenzy.js), nothing marks one: no
// birds, no dark water, no map pin. The schedule comes from a seed only the Worker holds (the SCHOOL_SEED secret), so
// no client can derive where they are. The region (server/hulls.js) sends whoever holds a charter's helm a sonar
// reading toward the nearest one, and the Worker (server/econ.js) checks each cast against it. Pure, like the registries.
import { seeded } from './fishloot.js';
import { DEEP_FRENZY_AT } from './deepwater.js';
import { deepFrenzies } from './deepfrenzy.js';
import { deepSea } from './offshore.js';

/**
 * `lanes` lanes of schools, each lane slot / lanes behind the one before; each lane has one school per `slot` min,
 * starting with it and lasting `min` to `max` min. A school circles a spot up to `spread` m from one of the deep-sea
 * points (DEEP_FRENZY_AT), so the points alone don't give it away, `orbit` m out at `drift` m/s, its whole circle in the deep sea, and never comes within `gap` m (edge to edge) of a frenzy live in its time. A cast
 * landing within `r` m of a live one, outside any frenzy, multiplies its tier weights by `tiers` and its shiny odds by
 * `shiny`. Sonar reads one out to `range` m, every `ping` ms at most.
 */
export const SCHOOL = { r: 60, orbit: 60, drift: 0.3, spread: 300, lanes: 3, slot: 60, min: 45, max: 90, gap: 200, range: 400, ping: 1000, tiers: [1, 1, 1.15, 1.25, 1.15], shiny: 1.25 };

const SLOT = SCHOOL.slot * 60000;
const POINTS = Object.entries(DEEP_FRENZY_AT).flatMap(([zone, pts]) => pts.map(([x, z]) => ({ zone, x, z })));
const CLEAR = SCHOOL.gap + SCHOOL.orbit + SCHOOL.r;

/** The seed a secret string stands for (0 for none, which turns schools off). */
export function seedOf(secret) {
  if (typeof secret !== 'string' || !secret) return 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < secret.length; i++) h = Math.imul(h ^ secret.charCodeAt(i), 0x01000193);
  return h >>> 0 || 1;
}

const mix = (seed, ...v) => {
  let h = seed;
  for (const x of v) {
    h = Math.imul(h ^ x, 0x9e3779b1);
    h ^= h >>> 15;
  }
  return h >>> 0;
};

/** The frenzies live at any moment between start and end (ms), sampled every 5 min. */
function frenzySpots(start, end) {
  const out = [];
  for (let t = start; t <= end; t += 300000) for (const f of deepFrenzies(t)) if (!out.some((o) => o.x === f.x && o.z === f.z)) out.push(f);
  return out;
}

/** A spot within `spread` m of point p whose whole swept circle is deep sea and clear of the point's frenzy circle, else p. */
function spotNear(p, rand) {
  const reach = SCHOOL.orbit + SCHOOL.r;
  for (let k = 0; k < 12; k++) {
    const a = rand() * Math.PI * 2, d = rand() * SCHOOL.spread, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    let ok = true;
    for (let j = 0; j < 16 && ok; j++) ok = deepSea(x + Math.cos((j * Math.PI) / 8) * reach, z + Math.sin((j * Math.PI) / 8) * reach);
    if (ok) return { x, z };
  }
  return { x: p.x, z: p.z };
}

const lanes = new Map();
/** Lane `lane`'s school in slot `s` for `seed`, or null when every point is too near a frenzy. */
function laneOf(seed, lane, s) {
  const key = seed + ':' + lane + ':' + s;
  if (lanes.has(key)) return lanes.get(key);
  const rand = seeded(mix(seed, lane, s));
  const start = s * SLOT + (lane * SLOT) / SCHOOL.lanes, end = start + Math.round((SCHOOL.min + rand() * (SCHOOL.max - SCHOOL.min)) * 60000);
  const busy = frenzySpots(start, end), first = Math.floor(rand() * POINTS.length);
  let p = null, c = null;
  for (let k = 0; k < POINTS.length && !c; k++) {
    p = POINTS[(first + k) % POINTS.length];
    const at = spotNear(p, rand);
    if (busy.every((f) => Math.hypot(at.x - f.x, at.z - f.z) >= CLEAR + f.r)) c = at;
  }
  const sc = c && { id: 's' + lane + '.' + s, zone: p.zone, cx: c.x, cz: c.z, phase: rand() * Math.PI * 2, turn: rand() < 0.5 ? -1 : 1, start, end };
  if (lanes.size > 64) lanes.clear();
  lanes.set(key, sc);
  return sc;
}

/** Where school `sc` is at wall time t (ms): { x, z }. */
export function schoolPos(sc, t) {
  const a = sc.phase + (sc.turn * SCHOOL.drift * (t - sc.start)) / 1000 / SCHOOL.orbit;
  return { x: sc.cx + Math.cos(a) * SCHOOL.orbit, z: sc.cz + Math.sin(a) * SCHOOL.orbit };
}

/** The schools live at wall time t (ms) for `seed` (none for seed 0). */
export function schoolsAt(seed, t) {
  if (!seed) return [];
  const s = Math.floor(t / SLOT), out = [];
  for (let lane = 0; lane < SCHOOL.lanes; lane++)
    for (const k of [s - 1, s]) {
      const sc = laneOf(seed, lane, k);
      if (sc && t >= sc.start && t < sc.end) out.push(sc);
    }
  return out;
}

/** The live school a cast landing at (x, z) at time t is over, or null. */
export function schoolAt(seed, t, x, z) {
  if (!seed || !deepSea(x, z)) return null;
  return (
    schoolsAt(seed, t).find((sc) => {
      const p = schoolPos(sc, t);
      return Math.hypot(x - p.x, z - p.z) <= SCHOOL.r;
    }) || null
  );
}

/**
 * A helm's sonar reading from a hull at (x, z) heading `a` (charterdata.js: the bow points along (sin a, cos a)):
 * [s, b] for the strongest school in range, s the signal (1 within `r`, falling to 0 at `range`, two decimals) and b
 * its bearing from the bow in eighths, clockwise seen from above (0 ahead, 2 to starboard, 4 astern, 6 to port); null
 * outside the deep sea or with none in range.
 */
export function sonarAt(seed, t, x, z, a) {
  if (!seed || !deepSea(x, z)) return null;
  let best = null;
  for (const sc of schoolsAt(seed, t)) {
    const p = schoolPos(sc, t), d = Math.hypot(p.x - x, p.z - z);
    if (d >= SCHOOL.range) continue;
    const s = Math.max(0.01, Math.round(Math.min(1, (SCHOOL.range - d) / (SCHOOL.range - SCHOOL.r)) * 100) / 100);
    if (best && best.s >= s) continue;
    const rel = (((a - Math.atan2(p.x - x, p.z - z)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    best = { s, b: Math.round(rel / (Math.PI / 4)) % 8 };
  }
  return best && [best.s, best.b];
}
