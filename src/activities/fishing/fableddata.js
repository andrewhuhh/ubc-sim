// The Fabled tier (tier 5, above Legendary): three creatures of local legend. After a won fight against a Legendary on
// any rod, a Fabled that can appear at that spot right now takes it with
// chance FABLED_ODDS.p and a third fight starts (fabled.js rolls it, economy/actions.js runs it on the server).
// They never bite on their own and never join LOOT, so no spot's odds, frenzy or notebook page counts them until one
// is caught. Pure data: fishloot.js (BY_ID), the rules, the price table and the Worker all load it.
//
// Each has the fishloot.js item fields, plus: `when`, the condition sets any one of which lets it appear (every tag
// in a set must hold); `sign`, its signature stage (fabled.js SIGNS); `trophy`, the mount's name; `bounty`, the
// cash reward in dollars before grade (economy/prices.js). `cm` is the full length (the Kraken's is its arm span).
const fabled = (id, name, kg, cm, where, when, sign, trophy, bounty, model, note) => ({ id, name, kind: 'fish', tier: 5, kg, cm, w: 1, diff: 1, model, mod: {}, note, water: 'sea', where, shiny: null, release: true, fabled: true, when, sign, trophy, bounty });

export const FABLED = [
  fabled('caddy', 'Cadborosaurus', [1200, 2200], [1500, 2000], ['tower', 'tip'], [['fog'], ['night']], 'coils', 'Caddy trophy mount', 2500,
    { t: 'serpent', len: 22, back: '#3d4a3a', belly: '#c2b88e', mane: '#7a3426', humps: 4 },
    'Ninety years of sightings off these cliffs. It looked at you like a horse would, then sank out of sight.'),
  fabled('kraken', 'English Bay Kraken', [2400, 3600], [2200, 2700], ['acadia', 'spanish'], [['night', 'highTide']], 'ink', 'Kraken trophy mount', 3000,
    { t: 'kraken', back: '#7a2a36', belly: '#e9947c' },
    'An octopus older than the city. Every arm had its own opinion. Then it was simply gone.'),
  fabled('oldjaws', 'Old Jaws of the Strait', [30000, 50000], [1400, 1800], ['wreck', 'southwest'], [['rain'], ['summer', 'dusk']], 'bite', 'Old Jaws trophy mount', 3500,
    { len: 3.4, W: 0.72, head: 0.35, back: '#4a525c', belly: '#ebe8e0', spots: '#c9c2b6', tail: 'moon', dorsal: 'shark', fins: 'shark', teeth: true, prof: [0.5, 0.95, 1, 0.78, 0.4, 0.16] },
    'Every broken line in the Strait has a story. This one had teeth the size of your hand, and it let you go first.'),
];

/**
 * The chance a Fabled takes a won Legendary, on any rod. Off the rod named here (roddata.js) the line gives way after
 * each of the fight's first four stages with chance `snap`, so a Fabled off the Predator rig is seldom landed.
 */
export const FABLED_ODDS = { p: 0.01, rod: 'predator', snap: 0.5 };
