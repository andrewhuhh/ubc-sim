// Deep-sea frenzies: bird piles over bait balls out in the deep sea. Like frenzy.js, a schedule every device and the
// Worker derive from one seed and the wall clock, so every player sees the same birds and the server checks each cast
// against it (economy/actions.js). Pure, like the registries: they sit on DEEP_FRENZY_AT points (deepwater.js).
import { seeded } from './fishloot.js';
import { DEEP_FRENZY_AT } from './deepwater.js';

const SEED = 0xb1d5ea;
const SLOT = 30 * 60000;
/**
 * Two lanes of frenzies, the second half a slot (`slot` min) behind the first; each lane has one per slot, starting
 * with it and lasting `min` to `max` min, so one or two are live at any time. A cast landing within `r` m of a live one
 * multiplies its tier weights by `tiers` and its shiny odds by `shiny`. Points keep `inset` m inside the safe rect.
 */
export const DEEP_FRENZY = { r: 40, inset: 150, slot: SLOT / 60000, min: 15, max: 30, tiers: [1, 1, 1.3, 1.5, 1.3], shiny: 2 };

const mix = (...v) => {
  let h = SEED;
  for (const x of v) {
    h = Math.imul(h ^ x, 0x9e3779b1);
    h ^= h >>> 15;
  }
  return h >>> 0;
};
const GROUPS = Object.entries(DEEP_FRENZY_AT).map(([zone, pts]) => pts.map(([x, z]) => ({ zone, x, z })));

/** Lane `lane`'s frenzy in slot `s` (counted from the epoch), in a coast zone other than those in `avoid`. */
function laneOf(lane, s, avoid = []) {
  const rand = seeded(mix(lane, s)), groups = GROUPS.filter((g) => !avoid.includes(g[0].zone));
  const g = groups[Math.floor(rand() * groups.length)], p = g[Math.floor(rand() * g.length)];
  const start = s * SLOT + (lane * SLOT) / 2, len = Math.round((DEEP_FRENZY.min + rand() * (DEEP_FRENZY.max - DEEP_FRENZY.min)) * 60000);
  return { id: 'd' + lane + '.' + s, zone: p.zone, x: p.x, z: p.z, r: DEEP_FRENZY.r, start, end: start + len };
}
const first = (s) => laneOf(0, s);
const second = (s) => laneOf(1, s, [first(s).zone, first(s + 1).zone]);

/** Deep-sea frenzies live at wall time t (ms). */
export function deepFrenzies(t) {
  const s = Math.floor(t / SLOT);
  return [first(s), second(s - 1), second(s)].filter((f) => t >= f.start && t < f.end);
}

/** The live deep-sea frenzy a cast landing at (x, z) at time t is inside, or null. */
export const deepFrenzyAt = (t, x, z) => deepFrenzies(t).find((f) => Math.hypot(x - f.x, z - f.z) <= f.r) || null;

/**
 * A frenzy builds and winds down instead of popping (s): the dark water fades in over `seaIn` and out over the last
 * `seaOut`; the boil ramps up between `boilIn` s in and thins from `boilOut[0]` to `boilOut[1]` s before the end; birds
 * fly in from `far` m one by one between `arrive` s, `fly` s each, and leave the same way between `leave` s before the end,
 * so the sea is empty when the schedule drops the frenzy (birdpile.js draws it).
 */
export const FADE = { seaIn: 60, seaOut: 90, boilIn: [10, 60], boilOut: [85, 15], arrive: [2, 42], leave: [90, 30], fly: 16, far: 140 };

const sm = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};

/** How far frenzy `f` ({ start, end }, ms) has built at wall time `now`: `el` and `left` (s), the dark water's `sea` and the boil's `boil` (0 to 1). */
export function envelope(f, now) {
  const el = (now - f.start) / 1000, left = (f.end - now) / 1000;
  return {
    el,
    left,
    sea: sm(el / FADE.seaIn) * sm(left / FADE.seaOut),
    boil: sm((el - FADE.boilIn[0]) / (FADE.boilIn[1] - FADE.boilIn[0])) * sm((left - FADE.boilOut[1]) / (FADE.boilOut[0] - FADE.boilOut[1])),
  };
}
