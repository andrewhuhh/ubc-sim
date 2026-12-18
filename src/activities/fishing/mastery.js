import { HOUR } from '../../core/realtime.js';
import { LAND_XP, ROD_LEVELS, PATHS } from './masterydata.js';

export const RESET_MS = 168 * HOUR;
export function masteryRig(rod, build) {
  if (rod?.id !== 'predator' || !build?.rank) return rod;
  const skill = PATHS[build.path]?.[build.rank - 1];
  if (!skill) return rod;
  const { name, effect, epic, ...fight } = skill;
  return { ...rod, fight, ambush: { ...rod.ambush, epic: epic ?? rod.ambush.epic } };
}

export function spendBurst(m) {
  if (!m?.ready || m.run > 0 || m.result || m.spent) return false;
  m.ready = false;
  m.spent = true;
  m.burst = 1;
  return true;
}

/** Credits one landing's rod XP; true when it earned a rod point. */
export function creditLand(rods, line) {
  const id = line.rod ?? 'starter';
  if (line.fx || !Object.hasOwn(LAND_XP, id)) return false;
  const rod = rods[id] ??= { xp: 0, rank: 0 };
  const was = rod.xp;
  rod.xp += LAND_XP[id];
  return ROD_LEVELS.some((n) => was < n && rod.xp >= n);
}

export function masteryView(rods, level, now) {
  const { xp = 0, rank = 0, path = null, resetAt = 0 } = rods.predator ?? {};
  const spent = Object.values(rods).filter((r) => r.rank === 3).length * 2;
  const points = Math.max(0, 2 * (level - 1) - spent);
  const earned = ROD_LEVELS.filter((n) => xp >= n).length;
  return { rank, path, xp, next: ROD_LEVELS[earned], rodPoints: earned - Math.min(rank, 2),
    stack: { k: 'accountpoint', count: points }, resetAt, waiting: resetAt > now };
}

export function masteryAction(rods, level, now, a) {
  const view = () => masteryView(rods, level, now);
  const fail = (err) => ({ ok: false, err, mastery: view() });
  const { rank, path, rodPoints, stack, waiting, resetAt } = view();
  if (a.op === 'read') return { ok: true, mastery: view() };
  if (a.rank !== rank || a.resetAt !== resetAt) return fail('stale');
  if (typeof a.path !== 'string' || !Object.hasOwn(PATHS, a.path) || (path && path !== a.path)) return fail('path');
  if (a.op === 'reset') {
    if (!rank || waiting) return fail('cooldown');
    Object.assign(rods.predator, { rank: 0, path: null, resetAt: now + RESET_MS });
  } else if (a.op === 'learn') {
    if (rank >= PATHS[a.path].length || (rank === 2 ? stack.count < 2 : rodPoints < 1)) return fail('points');
    rods.predator.path = a.path;
    rods.predator.rank++;
  } else return fail('invalid');
  return { ok: true, mastery: view() };
}
