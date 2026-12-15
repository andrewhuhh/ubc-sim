import { HOUR } from '../../core/realtime.js';
import { LAND_XP, ROD_LEVELS, DRAW } from './masterydata.js';

export const RESET_MS = 168 * HOUR;
export const drawWindow = (rank, wet, inFlight) => inFlight ? (rank === 3 ? 2 : 0) : wet || !rank ? 0 : rank === 1 ? 0.75 : 2;

export function creditLand(rods, line) {
  const id = line.rod ?? 'starter';
  if (line.fx || !Object.hasOwn(LAND_XP, id)) return;
  const rod = rods[id] ??= { xp: 0, rank: 0 };
  rod.xp += LAND_XP[id];
}

export function masteryView(rods, level, now) {
  const { xp = 0, rank = 0, resetAt = 0 } = rods.predator ?? {};
  const spent = Object.values(rods).filter((r) => r.rank === DRAW.length).length * 2;
  const points = Math.max(0, 2 * (level - 1) - spent);
  const earned = ROD_LEVELS.filter((n) => xp >= n).length;
  return { rank, xp, next: ROD_LEVELS[earned], rodPoints: earned - Math.min(rank, 2),
    stack: { k: 'accountpoint', count: points }, resetAt, waiting: resetAt > now };
}

export function masteryAction(rods, level, now, a) {
  const view = () => masteryView(rods, level, now);
  const fail = (err) => ({ ok: false, err, mastery: view() });
  const { rank, rodPoints, stack, waiting, resetAt } = view();
  if (a.op === 'read') return { ok: true, mastery: view() };
  if (a.rank !== rank || a.resetAt !== resetAt) return fail('stale');
  if (a.op === 'reset') {
    if (!rank || waiting) return fail('cooldown');
    Object.assign(rods.predator, { rank: 0, resetAt: now + RESET_MS });
  } else if (a.op === 'learn') {
    if (rank >= DRAW.length || (rank === 2 ? stack.count < 2 : rodPoints < 1)) return fail('points');
    rods.predator.rank++;
  } else return fail('invalid');
  return { ok: true, mastery: view() };
}
