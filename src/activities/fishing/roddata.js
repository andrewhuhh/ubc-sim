// The specialty rods, one stocked by each of five fish buyers (activities/shops/shopdata.js), bought once with
// economy/actions.js 'rodbuy' and kept in the wallet's `owned` list. Pure data: the economy rules, the fight
// (fishloot.js), the stalls and the Worker all load it. Each rod changes one part of fishing; a part a rod leaves
// out plays as the starter rod does.
//
// cast: the power bar runs `speed` times faster and a perfect cast needs `perfect`. A perfect cast flies `far` m,
//   its junk chance is multiplied by `junk` and sizes roll rand() ** `size`; any other cast winds in at `miss` speed.
//   On every rod but the Dredge Rod a perfect cast rolls no Common fish (fishloot.js noCommons).
// bite: bite waits times `wait`, hook windows times `win`. A hook within `fast.ms` of the bite starts the fight
//   `fast.prog` further along with `fast.stamina` knocked off the fish.
// fight: the catch bar times `bar`, progress loss times `loss`. With `red`, run tension rises `rise` times faster
//   and drains `drain` times as fast (not at all while held between runs); inside the red band [lo, hi) the bar fills
//   `gain` times faster and stamina burns `burn` more a second, and near-snaps don't cost grade. A `rise` under 1 is a
//   stronger line: a Fabled wears it that much less (fableddata.js STRAIN).
// ambush: the ambush chance is `p` and the Epic share of ambushes on Common and Uncommon catches `epic` (fishloot.js
//   AMBUSH); hidden windows' multipliers are raised to `hidden`; an ambusher starts at `tension` with runs `runs` times
//   as far apart. Common and Uncommon sizes roll rand() ** `small`.
// streak: STREAK's `step` and `max` for this rod; its shiny odds are `base` (SHINY_ODDS without it), and from `from` in a row
//   they climb to `shiny` at `max` (economy/actions.js shinyOdds; the fish that ambush its catch roll the same odds).
//   `legend`: a Legendary's shiny odds climb to this instead, over the same streak; off a streak they are the rod's own.
//   `peak`: a Legendary's shiny odds over the last streaks instead, one per streak, the last at `max`.
// strict: what wipes the streak besides a lost fight or a catch under Great: 'nibble' (striking a nibble or too early)
//   or 'any' (any missed or bad hook).
// salt: the rod can't be cast in fresh water (the ponds). reach: every cast flies this many times as far.
// tackle: what the line ends in and how it fishes (activities/fishing/tackle.js runs it). `lure` names the model
//   (rodmodel.js lureGeometry); without tackle a rod keeps the starter's bobber. A lure with `sit` sinks or drags along
//   the bottom and snags after `sit` ms unworked on rock (longer on kelp, pond mud and sand; `tide` drags it faster as
//   the tide runs). A tap on the reel works it `hop` m back. `drop`: a jig falls for this many ms after each tap and
//   fish take it only on the drop. `snag`: the chance a cast over rock snags before the bite on its own. `rip`: the
//   braid can be ripped out of a snag by holding the tension in the rod's red band. `beat`: taps this many ms apart,
//   each within `even` of the last, fill a hot hand of `full`, and a full hand at the bite adds one more to the streak of the catch
//   it hooks and starts its fight (a Legendary's or Fabled's first round) at fishloot.js HOT_START; a beat off the rhythm empties it and digs the lure `jerk` of the way into a snag (scaled by the bottom).
//   `wander`: the free-lined live bait swims about this many m around where it landed. `line`: the line's colour.
// par: the share of par a landing may not beat (economy/actions.js LINE.par), for rods that land fish faster or slower.
// fight.pace: the catch bar fills this many times as fast, one value or one per tier (Common to Legendary; a Fabled takes the last);
//   par stretches to match (economy/actions.js land).
// twin: split hooks. A landed fish of any tier (an ambusher too, never a Fabled) comes up with a second of the same fish
//   with chance `p`; the second counts for nothing but the bag.
// deep: casts only from a boat at least `off` m from the coast (offshore.js coastDist); fish sizes roll rand() ** `size`
//   up to `over` times the species' heaviest (paid for by weight, economy/prices.js), up to `cap` times from a deep drop
//   (depth.js growAt), and the spot's deep-water fish bite
//   without a perfect cast. Out there its junk chance is multiplied by `junk`, its tier weights by `tiers` (Common up to
//   Legendary), the big-game species in `game` weigh `big` times as much (fishloot.js roll) and bites wait `bite` times as
//   long (fishloot.js bitePlan).
// legend: Legendary bites weigh this many times as much (fishloot.js roll).
// sea: what the rod does in the deep sea (depth.js seaOf): it fishes at `band` and a hooked fish may part its line
//   (`snap` times depth.js SNAP); false where it can't be cast out there. The starter rod plays depth.js STARTER_SEA.
// scrap: catches no fish, only junk and treasure, treasure with chance `treasure` a cast.
export const RODS = [
  { id: 'surf', name: 'Long-Cast Surf Rod', short: 'Surf Rod', shop: 'searchlight', price: 18000, colors: ['#d9dde0', '#2a6fdb'], cast: { speed: 1.4, perfect: 0.975, far: 60, junk: 0, size: 1.2, miss: 0.7 }, sea: { band: 1, snap: 1 }, tackle: { lure: 'sinker', sit: 4500, tide: true, hop: 0.3 } },
  { id: 'jig', name: 'Hair-Trigger Jig Rod', short: 'Jig Rod', shop: 'jetty', price: 15000, colors: ['#2b2f36', '#f2a900'], bite: { wait: 0.6, win: 0.58 }, fast: { ms: 190, prog: 0.15, stamina: 0.3 }, par: 0.45, sea: { band: 2, snap: 0.6 }, tackle: { lure: 'jig', sit: 2200, drop: 900, hop: 0.5 } },
  { id: 'redline', name: 'Redline Braid Rod', short: 'Redline Rod', shop: 'booming', price: 24000, colors: ['#8f1d1d', '#f4efe2'], fight: { bar: 0.8, rise: 1.35, drain: 0.4, red: [0.7, 0.95], gain: 1.5, burn: 0.35 }, par: 0.45, sea: { band: 1, snap: 0.4 }, tackle: { lure: 'lead', snag: 0.35, rip: true, line: '#b3202a' } },
  { id: 'predator', name: 'Predator Live-Bait Rig', short: 'Predator Rig', shop: 'landsend', price: 69900, colors: ['#3d4a2c', '#c8783a'], salt: true, reach: 1.5, ambush: { p: 0.13, epic: 0.3, hidden: 1.2, tension: 0.35, runs: 0.7, small: 2.4 }, tackle: { lure: 'livebait', wander: 1.4 } },
  { id: 'heavy', name: 'Hawser Heavy-Line Rod', short: 'Heavy-Line Rod', shop: 'booming', price: 52000, colors: ['#2f3a4a', '#e8dcc0'], reach: 0.85, legend: 2.5, bite: { wait: 1.35 }, fight: { rise: 0.5, drain: 1.3 }, sea: { band: 2, snap: 0 }, tackle: { line: '#e8dcc0' } },
  { id: 'twin', name: 'Split-Hook Twin Rig', short: 'Twin Rig', shop: 'jetty', price: 42000, colors: ['#4a3a2a', '#3fa38a'], twin: { p: 0.5 }, fight: { bar: 0.85, loss: 1.15 }, sea: { band: 0, snap: 1.2 }, tackle: { lure: 'twin' } },
  { id: 'deep', name: 'Bluewater Deep-Sea Rod', short: 'Deep-Sea Rod', shop: 'searchlight', price: 89900, colors: ['#10284a', '#d4af37'], salt: true, deep: { off: 250, size: 0.4, over: 1.3, cap: 2.5, junk: 0, bite: 0.75, tiers: [0, 0, 2.1, 1.5, 2.5], big: 2, game: ['bluefin', 'swordfish', 'thresher', 'mako', 'sixgill', 'sleeper', 'opah', 'oarfish', 'barndoor', 'basking', 'salmonshark', 'blueshark', 'albacore', 'sevengill', 'halibut', 'sablefish', 'yelloweye'] }, fight: { pace: [1, 1, 0.7, 0.55, 0.5], loss: 0.6 }, tackle: { lure: 'sinker', line: '#2a6fdb' } },
  { id: 'dredge', name: 'Harbour Dredge Rod', short: 'Dredge Rod', shop: 'curio', price: 30000, colors: ['#5a4a2a', '#ffb000'], bite: { wait: 0.25, win: 1.4 }, scrap: { treasure: 0.005 }, tackle: { lure: 'grapnel', line: '#8a8f94' } },
  { id: 'glass', name: 'Glass Hot-Hand Rod', short: 'Glass Rod', shop: 'fish', price: 28000, colors: ['#b8e3e0', '#c8102e'], fight: { bar: 0.92, loss: 1.15 }, streak: { step: 0.08, max: 8, base: 1 / 80, from: 3, shiny: 1 / 32, legend: 1 / 12, peak: [1 / 11, 1 / 8, 1 / 6] }, strict: 'any', sea: false, tackle: { lure: 'spoon', beat: [380, 1100], even: 0.22, full: 6, jerk: 0.55, hop: 0.35 } },
];

export const ROD = Object.fromEntries(RODS.map((r) => [r.id, r]));

/** How fast `rod`'s catch bar fills on a fish of `tier` (fight.pace). */
export const paceOf = (rod, tier) => {
  const p = rod?.fight?.pace ?? 1;
  return Array.isArray(p) ? p[Math.max(0, Math.min(p.length - 1, tier))] : p;
};
