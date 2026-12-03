// Race rules shared by the Race Durable Object (server/race.js), which is the authority, and the game, which predicts
// with them: the lobby's start time, a route's gates in the order they count, and the gate test. Pure, so the
// server and tools can import it.
import { TRIALS, TRIAL } from './trialroutes.js';

export const lobbyEnd = (opened, allReady, { lobby, rush }) => allReady == null ? opened + lobby : Math.min(opened + lobby, allReady + rush);

/** A route's gates as { x, z } in the order they count: every gate after the start, then the start again on a loop. */
export function course(id) {
  const t = TRIALS.find((r) => r.id === id);
  if (!t) return null;
  const gates = t.gates.map(([x, z, , y]) => ({ x, z, ...(Number.isFinite(y) ? { y } : {}), radius: t.radius || TRIAL.hit }));
  const seq = gates.slice(1);
  if (t.loop) seq.push(gates[0]);
  return { start: gates[0], startRadius: t.startRadius || TRIAL.startRadius, seq, route: t, version: routeVersion(t), speed: t.speedLimit || (t.vehicle === 'car' ? 110 : t.vehicle === 'bike' ? 55 : t.mode === 'fun' ? 100 : 18) };
}

export function routeVersion(t) {
  const rules = JSON.stringify([t.version || 1, t.gates, !!t.loop, t.radius || TRIAL.hit, t.startRadius || TRIAL.startRadius, t.vehicle, t.mode, !!t.firstPerson, t.speedLimit || null]);
  let hash = 2166136261;
  for (let i = 0; i < rules.length; i++) hash = Math.imul(hash ^ rules.charCodeAt(i), 16777619);
  return (t.version || 1) + '-' + (hash >>> 0).toString(16);
}

export function racePolicy(route, mode, mount, firstPerson) {
  return (mode === 'normal' || mode === 'fun') && ['foot', 'bike', 'car', 'bus'].includes(mount)
    && (!route.mode || route.mode === 'any' || route.mode === mode)
    && (!route.vehicle || route.vehicle === 'any' || route.vehicle === mount)
    && (!route.firstPerson || firstPerson === true);
}

/**
 * Where the step from a to b passes gate g, as a fraction of the step (0 to 1), or -1 if it never comes within
 * TRIAL.hit of it. Same test the game runs on the player.
 */
export function crossing(a, b, g) {
  const elevated = Number.isFinite(g.y);
  if (elevated && (!Number.isFinite(a.y) || !Number.isFinite(b.y))) return -1;
  const dx = b.x - a.x, dz = b.z - a.z, dy = elevated ? b.y - a.y : 0;
  const len2 = dx * dx + dy * dy + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((g.x - a.x) * dx + (g.z - a.z) * dz + (elevated ? (g.y - a.y) * dy : 0)) / len2)) : 0;
  return Math.hypot(a.x + dx * t - g.x, a.z + dz * t - g.z, elevated ? a.y + dy * t - g.y : 0) < (g.radius || TRIAL.hit) ? t : -1;
}
