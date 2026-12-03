// The specialty rods, one stocked by each of five fish buyers (activities/shops/shopdata.js), bought once with
// economy/actions.js 'rodbuy' and kept in the wallet's `owned` list. Pure data: the economy rules, the fight
// (fishloot.js), the stalls and the Worker all load it. Each rod changes one part of fishing; a part a rod leaves
// out plays as the starter rod does.
//
// cast: the power bar runs `speed` times faster and a perfect cast needs `perfect`. A perfect cast flies `far` m,
//   its junk chance is multiplied by `junk` and sizes roll rand() ** `size`; any other cast winds in at `miss` speed.
// bite: bite waits times `wait`, hook windows times `win`. A hook within `fast.ms` of the bite starts the fight
//   `fast.prog` further along with `fast.stamina` knocked off the fish.
// fight: the catch bar times `bar`, progress loss times `loss`. With `red`, run tension rises `rise` times faster
//   and drains `drain` times as fast (not at all while held between runs); inside the red band [lo, hi) the bar fills
//   `gain` times faster and stamina burns `burn` more a second, and near-snaps don't cost grade.
// ambush: the Legendary ambush chance is `p` and hidden windows' multipliers are raised to `hidden`; an ambushing
//   Legendary starts at `tension` with runs `runs` times as far apart. Common and Uncommon sizes roll rand() ** `small`.
// streak: STREAK's `step` and `max` for this rod; from `from` in a row the shiny odds climb to `shiny` at `max`.
// strict: what wipes the streak besides a lost fight or a catch under Great: 'nibble' (striking a nibble or too early)
//   or 'any' (any missed or bad hook).
// salt: the rod can't be cast in fresh water (the ponds). reach: every cast flies this many times as far.
// par: the share of par a landing may not beat (economy/actions.js LINE.par), for rods that land fish faster.
export const RODS = [
  { id: 'surf', name: 'Long-Cast Surf Rod', short: 'Surf Rod', shop: 'searchlight', price: 18000, colors: ['#d9dde0', '#2a6fdb'], cast: { speed: 1.4, perfect: 0.975, far: 60, junk: 0, size: 1.2, miss: 0.7 } },
  { id: 'jig', name: 'Hair-Trigger Jig Rod', short: 'Jig Rod', shop: 'jetty', price: 15000, colors: ['#2b2f36', '#f2a900'], bite: { wait: 0.6, win: 0.58 }, fast: { ms: 190, prog: 0.15, stamina: 0.3 }, strict: 'nibble', par: 0.45 },
  { id: 'redline', name: 'Redline Braid Rod', short: 'Redline Rod', shop: 'booming', price: 24000, colors: ['#8f1d1d', '#f4efe2'], fight: { bar: 0.8, rise: 1.35, drain: 0.4, red: [0.7, 0.95], gain: 1.5, burn: 0.35 }, par: 0.45 },
  { id: 'predator', name: 'Predator Live-Bait Rig', short: 'Predator Rig', shop: 'landsend', price: 69900, colors: ['#3d4a2c', '#c8783a'], salt: true, reach: 1.5, ambush: { p: 0.13, hidden: 1.2, tension: 0.35, runs: 0.7, small: 2.4 } },
  { id: 'glass', name: 'Glass Hot-Hand Rod', short: 'Glass Rod', shop: 'fish', price: 28000, colors: ['#b8e3e0', '#c8102e'], fight: { bar: 0.92, loss: 1.15 }, streak: { step: 0.08, max: 8, from: 4, shiny: 1 / 48 }, strict: 'any' },
];

export const ROD = Object.fromEntries(RODS.map((r) => [r.id, r]));
