// Frenzies and breaches: a schedule every device and the Worker derive from one seed and the wall clock, so every
// player sees the same fish in the same place and the server checks each cast against it (economy/actions.js).
// Pure, like the registries: frenzies sit on FRENZY_AT points, breaches on BREACH_AT points (fishwater.js).
import { LOOT, seeded } from './fishloot.js';
import { ZONES } from './fishzones.js';
import { FRENZY_AT, BREACH_AT } from './fishwater.js';

const SEED = 0x5eaf15;
const HOUR = 3600000;
/** Frenzy tiers are picked by `tiers` (Uncommon to Epic); each lasts `min` to `max` minutes and its fish leap every `leap` s. */
export const FRENZY = { r: 9, tiers: [0, 6, 3, 1, 0], min: [0, 10, 6, 2, 0], max: [0, 15, 10, 5, 0], leap: [0, 3.5, 2.2, 1.1, 0] };
/** Each breach point has a breach every `every` ms on average. A cast within `r` m and `window` ms after one gets `boost[tier]` of that fish. */
export const BREACH = { r: 6, window: 10000, slot: 20000, every: 180000, boost: [0.05, 0.1, 0.17, 0.24, 0.3] };

const mix = (...v) => {
  let h = SEED;
  for (const x of v) {
    h = Math.imul(h ^ x, 0x9e3779b1);
    h ^= h >>> 15;
  }
  return h >>> 0;
};
const pick = (list, rand) => {
  let r = rand() * list.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of list) if (w > 0 && (r -= w) <= 0) return v;
  return list.findLast(([, w]) => w > 0)?.[0];
};
const swims = (zone, it) => it.kind === 'fish' && !it.req && (it.water === 'both' || it.water === (zone.fresh ? 'fresh' : 'sea')) && (!it.where || it.where.includes(zone.id));
const tierOf = (fish, weights, rand) => pick(weights.map((w, t) => [t, fish.some((it) => it.tier === t) ? w : 0]), rand);
const speciesOf = (fish, tier, rand) => pick(fish.filter((it) => it.tier === tier).map((it) => [it, it.w]), rand);

const SCHOOLS = Object.fromEntries(Object.keys(FRENZY_AT).map((id) => [id, LOOT.filter((it) => swims(ZONES[id], it) && !it.release && it.tier >= 1 && it.tier <= 3)]));
const SINGLES = Object.fromEntries(Object.keys(BREACH_AT).map((id) => [id, LOOT.filter((it) => swims(ZONES[id], it) && !it.deep)]));
const FRENZY_POINTS = Object.entries(FRENZY_AT).flatMap(([zone, pts]) => pts.map(([x, z]) => ({ zone, x, z })));
const BREACH_POINTS = Object.entries(BREACH_AT).flatMap(([zone, pts]) => pts.map(([x, z]) => ({ zone, x, z }))).map((p, k) => ({ ...p, k }));

/** The one or two frenzies of an hour (counted from the epoch). Each fits inside its hour. */
function hourly(h) {
  const rand = seeded(mix(1, h)), n = rand() < 0.5 ? 1 : 2, out = [];
  for (let i = 0; i < n; i++) {
    const at = FRENZY_POINTS[Math.floor(rand() * FRENZY_POINTS.length)], fish = SCHOOLS[at.zone];
    const tier = tierOf(fish, FRENZY.tiers, rand), item = speciesOf(fish, tier, rand);
    const len = Math.round((FRENZY.min[tier] + rand() * (FRENZY.max[tier] - FRENZY.min[tier])) * 60000);
    const start = h * HOUR + Math.floor(rand() * (HOUR - len));
    out.push({ id: h + '.' + i, zone: at.zone, x: at.x, z: at.z, r: FRENZY.r, item, tier, start, end: start + len });
  }
  return out;
}

/** Frenzies live at wall time t (ms). */
export const frenzies = (t) => hourly(Math.floor(t / HOUR)).filter((f) => t >= f.start && t < f.end);

/** The live frenzy a cast landing at (x, z) at time t is inside, or null. */
export const frenzyAt = (t, x, z) => frenzies(t).find((f) => Math.hypot(x - f.x, z - f.z) <= f.r) || null;

function breachOf(p, s) {
  const rand = seeded(mix(2, s, p.k));
  if (rand() >= BREACH.slot / BREACH.every) return null;
  const fish = SINGLES[p.zone], zone = ZONES[p.zone];
  const tier = tierOf(fish, zone.tiers, rand), item = speciesOf(fish, tier, rand);
  const a = rand() * Math.PI * 2, d = rand() * 3;
  return { id: s + '.' + p.k, zone: p.zone, x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, t: s * BREACH.slot + Math.floor(rand() * BREACH.slot), item, tier };
}

/** Breaches within `range` m of (x, z) between times t0 and t1. */
export function breaches(x, z, range, t0, t1) {
  const near = BREACH_POINTS.filter((p) => Math.hypot(p.x - x, p.z - z) <= range + 3), out = [];
  for (let s = Math.floor(t0 / BREACH.slot); s <= Math.floor(t1 / BREACH.slot); s++) {
    for (const p of near) {
      const b = breachOf(p, s);
      if (b && b.t >= t0 && b.t <= t1) out.push(b);
    }
  }
  return out;
}

/** The newest breach a cast landing at (x, z) at time t falls on: within BREACH.r m and BREACH.window (plus `late`) ms after it. */
export function breachAt(t, x, z, late = 0) {
  const hits = breaches(x, z, BREACH.r, t - BREACH.window - late, t).filter((b) => Math.hypot(b.x - x, b.z - z) <= BREACH.r);
  return hits.sort((a, b) => b.t - a.t)[0] || null;
}
