// Race rules shared by the Race Durable Object (server/race.js), which is the authority, and the game, which predicts
// with them: the lobby's start time, a course's gates in the order they count with its time cap and finish grace, and
// the gate test. Pure, so the server and tools can import it.
import { COURSES, GATE } from './coursedata.js';

/** The cap is about twice par, kept between these; the grace after the first finish is a quarter of par, at least GRACE. */
export const CAP = { min: 600000, max: 1200000, k: 2 };
export const GRACE = { min: 60000, k: 0.25 };

/** When a lobby opened at `opened` starts: `lobby` ms later, or `rush` ms after everyone got ready (`allReady`) if sooner. */
export const lobbyEnd = (opened, allReady, { lobby, rush }) => (allReady == null ? opened + lobby : Math.min(opened + lobby, allReady + rush));

const gate = (g, r) => {
  const o = Array.isArray(g) ? { x: g[0], z: g[1] } : { ...g };
  o.r ??= r ?? GATE.hit;
  return o;
};

/** A short hash of the gates in order, so a leaderboard resets when a course's geometry changes. */
const version = (seq) => {
  let h = 2166136261;
  for (const c of JSON.stringify(seq.map((g) => [Math.round(g.x), Math.round(g.z), g.y ?? null, g.band ?? null, g.floor ?? null, g.r]))) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
};

/**
 * A course's gates as { x, z, r, y?, band?, floor? } in the order they count, with its time cap and finish grace (ms,
 * unscaled; the course's own `cap` and `grace` win over the ones sized from par), its player limit and geometry version. A loop adds the start back at the end of each lap; passes alternate out and back.
 */
export function course(id) {
  const t = COURSES.find((c) => c.id === id);
  if (!t) return null;
  const gates = t.gates.map((g) => gate(g, t.r));
  let seq;
  if (t.passes) {
    const out = gates.slice(1), back = gates.slice(0, -1).reverse();
    seq = Array.from({ length: t.passes }, (_, i) => (i % 2 ? back : out)).flat();
  } else {
    const lap = t.loop ? [...gates.slice(1), gates[0]] : gates.slice(1);
    seq = Array.from({ length: t.laps || 1 }, () => lap).flat();
  }
  const cap = t.cap ?? (t.par ? Math.min(CAP.max, Math.max(CAP.min, t.par * CAP.k)) : null), grace = t.grace ?? (t.par ? Math.max(GRACE.min, Math.round(t.par * GRACE.k)) : null);
  return { start: gates[0], seq, cap, grace, max: t.max ?? null, version: version(seq), per: seq.length / (t.passes || t.laps || 1) };
}

/**
 * Where the step from a to b passes gate g, as a fraction of the step (0 to 1), or -1 if it never comes within g.r of
 * its centre, or passes it outside its height: within g.band of g.y for an aerial gate, at or above g.floor for a gate
 * that has one (a wall top). Same test the game runs on the player.
 */
export function crossing(a, b, g) {
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((g.x - a.x) * dx + (g.z - a.z) * dz) / len2)) : 0;
  if (Math.hypot(a.x + dx * t - g.x, a.z + dz * t - g.z) >= (g.r ?? GATE.hit)) return -1;
  const y = (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * t;
  if (g.band != null && g.y != null && !(Math.abs(y - g.y) <= g.band)) return -1;
  if (g.floor != null && !(y >= g.floor)) return -1;
  return t;
}
