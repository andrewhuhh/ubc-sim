// Race rules shared by the Race Durable Object (server/race.js), which is the authority, and the game, which predicts
// with them: the lobby's start time, a course's gates in the order they count, and the gate test. Pure, so the
// server and tools can import it.
import { COURSES, GATE } from './coursedata.js';

/** When a lobby opened at `opened` starts: `lobby` ms later, or `rush` ms after everyone got ready (`allReady`) if sooner. */
export const lobbyEnd = (opened, allReady, { lobby, rush }) => (allReady == null ? opened + lobby : Math.min(opened + lobby, allReady + rush));

/** A course's gates as { x, z } in the order they count: every gate after the start, then the start again on a loop. */
export function course(id) {
  const t = COURSES.find((r) => r.id === id);
  if (!t) return null;
  const gates = t.gates.map(([x, z]) => ({ x, z }));
  const seq = gates.slice(1);
  if (t.loop) seq.push(gates[0]);
  return { start: gates[0], seq };
}

/**
 * Where the step from a to b passes gate g, as a fraction of the step (0 to 1), or -1 if it never comes within
 * GATE.hit of it. Same test the game runs on the player.
 */
export function crossing(a, b, g) {
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((g.x - a.x) * dx + (g.z - a.z) * dz) / len2)) : 0;
  return Math.hypot(a.x + dx * t - g.x, a.z + dz * t - g.z) < GATE.hit ? t : -1;
}
