const MAX = 2, GAP = 9000, CHANCE = 0.3;
export const REST = 45000;
const live = [];
let next = 0;

export function ambient(ms, now = performance.now(), roll = Math.random()) {
  for (let i = live.length; i--;) if (live[i] <= now) live.splice(i, 1);
  if (live.length >= MAX || now < next) return false;
  if (roll >= CHANCE) {
    next = now + GAP / 3;
    return false;
  }
  live.push(now + ms);
  next = now + GAP;
  return true;
}
