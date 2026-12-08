// Rare sky-event fish and the events' shiny boosts: pure data (fishloot.js LOOT spreads EVENT_FISH in, economy/prices.js prices them).
import { SKY } from '../../core/skydata.js';

/** The rare sky events, as the condition tags fishloot.js conditions() adds while one is live on the server's clock. */
export const SKY_TAGS = Object.keys(SKY.events);

/**
 * Fish that only bite while their sky event is live (`req`: the event's tag), so the server's own conditions decide
 * every roll. Epic, never a frenzy or breach fish (frenzy.js skips `req`), never Fabled. Bioglow is salt water only:
 * its tag is only ever set at a sea spot and the viperfish only swims there.
 */
const item = (id, name, kg, cm, w, diff, model, opts) => ({ id, name, kind: 'fish', tier: 3, kg, cm, w, diff, model, mod: {}, note: '', water: 'sea', where: null, shiny: null, ...opts });

export const EVENT_FISH = [
  item('starryflounder', 'Starry flounder', [1, 9], [30, 75], 10, 0.72, { flat: true, tail: 'round', dorsal: 'fringe', len: 2.1, W: 0.16, back: '#3e3a2e', belly: '#f2efe6', spots: '#1e1c16', finBars: '#e8a030' }, { req: ['meteors'], mod: { sand: 1.5 }, shiny: 'gold', sky: 'meteors', note: 'Star-shaped scales on a flatfish that only rises when the sky is falling.' }),
  item('aurorarockfish', 'Aurora rockfish', [0.4, 1.6], [25, 41], 10, 0.74, { len: 2.4, back: '#e0603a', belly: '#f6c2a0', fin: '#e8402a', spots: '#f6d8c0', dorsal: 'spiny', head: 0.6 }, { req: ['aurora'], mod: { rock: 1.5 }, shiny: 'opal', sky: 'aurora', note: 'A deep-water rockfish named for the dawn, up from the dark while the north glows.' }),
  item('viperfish', 'Pacific viperfish', [0.03, 0.2], [15, 26], 10, 0.76, { len: 5, W: 0.36, back: '#161a26', belly: '#2c3a5a', spots: '#7ad8ff', tail: 'fork', dorsal: 'long', eye: 1.6, teeth: true }, { req: ['bioglow'], shiny: 'opal', sky: 'bioglow', note: 'Fangs and rows of blue lights. It follows the glowing water up from a kilometre down.' }),
  item('bulltrout', 'Bull trout', [1, 8], [40, 80], 10, 0.72, { len: 4.2, W: 0.42, back: '#4e5a4a', belly: '#efe6d0', spots: '#e8a8a0', tail: 'fork', dorsal: 'adipose', head: 0.7 }, { req: ['snowfall'], where: ['fraser', 'southwest', 'wreck'], shiny: 'gold', sky: 'snowfall', note: 'A char from the Fraser that drops down to the estuary when the cold front comes through.' }),
];

/**
 * How much each live sky event raises the shiny chance of a cast (SKY_SHINY) and the chance a Fabled takes a won
 * Legendary or treasure (SKY_FABLED, fabled.js fabledOf), and the cap on each: overlapping events multiply, then the
 * product stops at `cap`. Each event leans one way: meteors and bioglow bring shinies, aurora and snowfall bring Fabled.
 */
export const SKY_SHINY = { meteors: 2, aurora: 1.25, bioglow: 2.5, snowfall: 1.1, cap: 3 };
export const SKY_FABLED = { meteors: 1.5, aurora: 3, bioglow: 1, snowfall: 3, cap: 4 };

const boost = (table, tags) => {
  let m = 1;
  for (const id of SKY_TAGS) if (tags.has(id)) m *= table[id] ?? 1;
  return Math.min(table.cap, m);
};
/** The shiny boost for a cast in conditions `tags` (the server's, fishloot.js conditions): 1 with no event live. */
export const skyShiny = (tags) => boost(SKY_SHINY, tags);
/** The Fabled boost for a catch won in conditions `tags` (the server's): 1 with no event live. */
export const skyFabled = (tags) => boost(SKY_FABLED, tags);
