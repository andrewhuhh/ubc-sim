export const LAND_XP = { starter: 13, surf: 14, jig: 12, redline: 18, heavy: 15, twin: 16, dredge: 8, glass: 15, predator: 20, deep: 26 };
export const ROD_LEVELS = [300, 1200, 2700, 4500, 7200, 10800];
export const PATHS = {
  risk: [
    { name: 'Big bait', trophyBar: 0.98, epic: 0.57, effect: 'More Legendary ambushers on small catches. Legendary catch bar 2% shorter.' },
    { name: 'Heavy bait', trophyBar: 0.97, epic: 0.54, effect: 'More Legendary ambushers again. Legendary catch bar 3% shorter.' },
    { name: 'Call the deep', trophyBar: 0.95, epic: 0.5, effect: 'Half of small-catch ambush rolls target Legendaries. Legendary catch bar 5% shorter.' },
  ],
  comfort: [
    { name: 'Steady grip', bar: 1.05, effect: 'Track catches with a 5% taller bar.' },
    { name: 'Head start', bar: 1.05, start: 0.04, effect: 'Start each ordinary fight with 4 extra points of progress.' },
    { name: 'Easy haul', bar: 1.05, start: 0.04, ease: 0.04, effect: 'Let go for a whole run to gain 4 points of progress once. Excludes breaches.' },
  ],
  momentum: [
    { name: 'Build charge', burst: 0.15, charge: 2, effect: 'Track for 2 s below 85% tension. A miss resets charge. Spend once for a 1 s reel burst.' },
    { name: 'Quick charge', burst: 0.15, charge: 1.5, effect: 'Charge in 1.5 s. Spend now or save it for later in the fight.' },
    { name: 'Power surge', burst: 0.25, charge: 1.5, effect: 'Boost reeling by 25% for 1 s. Spend once per fight, outside a run.' },
  ],
};
