import { gameAt, tideState, skyLive } from '../../core/gametime.js';
import { SKY } from '../../core/skydata.js';
import { FABLED } from './fableddata.js';
import { EVENT_FISH, SKY_TAGS, skyShiny } from './eventfish.js';
import { tiersAt, growAt, paceAt, REACH_CAP } from './depth.js';
import { paceOf } from './roddata.js';

export const TIERS = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Fabled'];
/** Each tier's colour, matching the cosmetic rarity bands (player/cosmeticdata.js BANDS) up to Legendary; Fabled is blood red. */
export const TIER_COLORS = ['#b8c0c8', '#5cd65c', '#3e9eff', '#b065ff', '#ffc21a', '#e0213a'];
/** Each tier's text colour in a chat line over the world: the light tier tokens in src/ui/kit/tokens.css (--ui-tier-N). */
export const TIER_INK = TIERS.map((_, i) => 'var(--ui-tier-' + i + ')');
export const SHINY_ODDS = 1 / 128;
export const TREASURE_ODDS = 1 / 1000;
/** Fish sizes roll rand() ** SIZE_ROLL (0 smallest to 1 the species' heaviest) unless a rod sets its own (roddata.js). */
export const SIZE_ROLL = 1.7;

const item = (kind, id, name, tier, kg, cm, w, diff, model, opts = {}) => ({ id, name, kind, tier, kg, cm, w, diff, model, mod: {}, note: '', water: 'sea', where: null, shiny: null, ...opts });
const fish = (...a) => item('fish', ...a);
const junk = (id, name, kg, w, note, model, opts = {}) => item('junk', id, name, 0, kg, null, w, 0.06, model, { note, water: 'both', mod: { rain: 1.3 }, ...opts });
const treasure = (id, name, tier, kg, w, diff, note, model, opts = {}) => item('treasure', id, name, tier, kg, null, w, diff, model, { note, water: 'both', ...opts });

const SALMON = { tail: 'fork', dorsal: 'adipose', len: 4.2, W: 0.42 };
const KOI = { tail: 'fork', dorsal: 'long', len: 3.6, W: 0.5, prof: [0.3, 0.8, 1, 0.9, 0.55, 0.3], barbels: true };
const FLAT = { flat: true, tail: 'round', dorsal: 'fringe', len: 2.1, W: 0.16 };

export const BOTTLE_MSGS = [
  'If found, return to the Nest. We were here, class of 1996.',
  'Day 4 of the thesis. The ocean has more patience than my supervisor. Send help, or coffee.',
  'To whoever finds this: the Pit Pub closes at 1. You have time. Go.',
  'I swore I would pass Calculus II. If you read this, I did. If the bottle is empty, I did not.',
  'Dear future student: the shortcut through Koerner Library is real. Tell no one.',
  'Lost my UBC card here in 2009. If you have it, the bookstore owes me a refund.',
  'Meet me at the Rose Garden at sunset. You know who you are. Bring the thermos.',
  'The crows of Main Mall know what you did. They are patient.',
  'Wreck Beach, August. Bare feet, loud drums, no regrets. Pass it on.',
  'Roses are red, violets are blue, the Chem 121 midterm is coming for you.',
  'Message for the sea: please return my sandal. It was left-footed and irreplaceable.',
  'If the tide brought you this, it brought you luck. Go buy a bubble tea.'
];

export const LOOT = [
  fish('herring', 'Pacific herring', 0, [0.08, 0.3], [15, 28], 10, 0.14, { len: 4.6, back: '#3f6a8f', belly: '#e8eef2', tail: 'fork' }, { mod: { spring: 2.2, snow: 1.5, night: 1.3 }, shiny: 'opal', note: 'Small, silver and the whole Salish Sea runs on them.' }),
  fish('perch', 'Shiner surfperch', 0, [0.1, 0.45], [10, 18], 9, 0.2, { len: 2.4, back: '#6f8a7a', belly: '#e3e9d5', bars: '#c9a24a', dorsal: 'spiny' }, { mod: { sand: 1.4, day: 1.3, night: 0.5 }, shiny: 'opal', note: 'Surfperch give birth to live young. Respect.' }),
  fish('sculpin', 'Staghorn sculpin', 0, [0.1, 0.6], [12, 30], 8, 0.2, { len: 3.4, W: 0.75, head: 1, back: '#6d6a4c', belly: '#e9e2b8', spots: '#3a3722', fin: '#d9b54a', dorsal: 'spiny', tail: 'round', prof: [0.55, 1, 0.9, 0.62, 0.38, 0.24] }, { shiny: 'opal', note: 'All head and antlers. Eats anything, including your bait.' }),
  fish('sanddab', 'Pacific sanddab', 0, [0.1, 0.5], [12, 28], 7, 0.22, { ...FLAT, back: '#8b7357', belly: '#efe8da', spots: '#c26a3a' }, { mod: { sand: 1.8, rock: 0.3 }, shiny: 'opal', note: 'A flatfish that fits in your hand. Speckled orange on top.' }),
  item('crab', 'redrock', 'Red rock crab', 0, [0.3, 0.9], [10, 16], 7, 0.26, { t: 'crab', back: '#b23a2a', belly: '#eab08a', tips: '#1d1f23' }, { mod: { rock: 2, night: 1.4 }, shiny: 'gold', note: 'Black-tipped claws and a short temper.' }),
  fish('stickleback', 'Threespine stickleback', 0, [0.005, 0.02], [4, 8], 10, 0.16, { len: 4, back: '#5f7a4a', belly: '#e9d9b0', dorsal: 'three', throat: '#d8452f' }, { water: 'fresh', shiny: 'opal', note: 'Tiny, spiny and older than the Ice Age ponds it lives in.' }),
  fish('pumpkinseed', 'Pumpkinseed sunfish', 0, [0.05, 0.4], [8, 20], 9, 0.18, { len: 2, back: '#6b7a4a', belly: '#f0a640', spots: '#3f8fb0', dorsal: 'spiny', ear: '#d8352a' }, { water: 'fresh', where: ['garden'], shiny: 'gold', note: 'Not from here. Somebody let their aquarium go.' }),
  fish('chagoi', 'Chagoi koi', 0, [0.8, 4], [30, 60], 7, 0.24, { ...KOI, back: '#8a6a45', belly: '#e9d6b0' }, { water: 'fresh', where: ['nitobe'], shiny: 'gold', release: true, note: 'The friendly brown one. It came over to say hi.' }),

  fish('flounder', 'Starry flounder', 1, [0.5, 3.2], [25, 55], 5, 0.36, { ...FLAT, back: '#6b5a3d', belly: '#efe6d2', spots: '#2f2619', fin: '#e7b13a', finBars: '#1d1f23' }, { mod: { sand: 2, rock: 0.4 }, shiny: 'opal', note: 'Both eyes on one side and orange-striped fins.' }),
  fish('rockfish', 'Copper rockfish', 1, [0.4, 2.4], [25, 50], 5, 0.42, { len: 2.6, back: '#a35a2e', belly: '#ecb47c', spots: '#6b3417', dorsal: 'spiny', head: 0.5 }, { mod: { rock: 2.6, sand: 0.4 }, shiny: 'gold', note: 'Spiny. Hold it carefully.' }),
  fish('greenling', 'Kelp greenling', 1, [0.4, 2], [25, 50], 4, 0.4, { len: 3.4, back: '#7b6b45', belly: '#d9c9a0', spots: '#c25a2a', dorsal: 'long' }, { mod: { rock: 2.4, sand: 0.5 }, shiny: 'opal', note: 'Lives in the kelp. The males are covered in blue spots.' }),
  item('crab', 'dungeness', 'Dungeness crab', 1, [0.6, 1.3], [15, 22], 5, 0.34, { t: 'crab', back: '#9a5a4a', belly: '#ecc79e', tips: '#f3ead8' }, { mod: { sand: 1.8, night: 1.5 }, shiny: 'gold', note: 'Worth a Granville Island price tag.' }),
  fish('cutthroat', 'Coastal cutthroat trout', 1, [0.3, 1.8], [25, 50], 4, 0.46, { len: 4, back: '#5d6b45', belly: '#efe4c4', spots: '#2a2a1e', throat: '#d8452f', tail: 'fork', dorsal: 'adipose' }, { water: 'both', where: ['wreck', 'tower', 'southwest', 'acadia', 'garden'], mod: { rain: 1.6, fresh: 2 }, shiny: 'gold', note: 'Look for the red slash under the jaw.' }),
  fish('pink', 'Pink salmon', 1, [1.2, 2.8], [45, 65], 3, 0.5, { ...SALMON, back: '#5d7180', belly: '#eef0ee', spots: '#22303a' }, { mod: { summer: 2.5, oddYear: 2.5, evenYear: 0.35 }, shiny: 'gold', note: 'Pinks run in odd years, so an even-year one is a stray.' }),
  fish('kohaku', 'Kohaku koi', 1, [1, 5], [35, 70], 6, 0.38, { ...KOI, back: '#fff6ea', belly: '#fffaf2', patches: '#e2421f' }, { water: 'fresh', where: ['nitobe'], shiny: 'gold', release: true, note: 'Red on white, the classic. You gently let it go.' }),
  fish('goldfish', 'Feral goldfish', 1, [0.3, 1.9], [15, 40], 6, 0.36, { len: 2.8, W: 0.5, back: '#f08a2a', belly: '#ffcf8a', tail: 'fork', dorsal: 'long' }, { water: 'fresh', where: ['garden'], shiny: 'gold', note: 'Released as a pet. It got very, very big.' }),
  item('frog', 'bullfrog', 'American bullfrog', 1, [0.2, 0.7], [10, 20], 4, 0.3, { t: 'frog', back: '#5f7a3a', belly: '#e9e3b8', spots: '#3a4a22' }, { water: 'fresh', where: ['garden'], mod: { night: 2, summer: 1.5 }, shiny: 'gold', release: true, note: 'Invasive and very loud. You hand it to the garden staff.' }),

  fish('coho', 'Coho salmon', 2, [2, 6.5], [50, 80], 3, 0.6, { ...SALMON, back: '#3f5f7a', belly: '#e8ecee', spots: '#1d2a33' }, { mod: { fall: 2.2, rain: 1.6 }, shiny: 'gold', note: 'Silvers come into the bays in autumn rain.' }),
  fish('chum', 'Chum salmon', 2, [4, 10], [60, 90], 2.5, 0.62, { ...SALMON, back: '#5f6a4a', belly: '#ddd6b8', bars: '#7c4a7a' }, { mod: { fall: 2.6 }, shiny: 'gold', note: 'Dog salmon, for the teeth. Calico bars for the season.' }),
  fish('quillback', 'Quillback rockfish', 2, [0.6, 3.3], [25, 55], 2.5, 0.6, { len: 2.4, back: '#4a3a2a', belly: '#e9b25a', spots: '#f0b84a', dorsal: 'quill', head: 0.5 }, { where: ['tower', 'tip', 'wreck'], mod: { rock: 2 }, shiny: 'opal', note: 'Those tall spines are for show. Mostly.' }),
  fish('cabezon', 'Cabezon', 2, [1, 10], [30, 80], 2, 0.62, { len: 3, W: 0.7, head: 1, back: '#6a5a3a', belly: '#c9b98a', spots: '#3a2e1c', dorsal: 'spiny', tail: 'round', prof: [0.55, 1, 0.92, 0.66, 0.4, 0.28] }, { mod: { rock: 2.2, sand: 0.5 }, shiny: 'opal', note: 'Spanish for "big head". Accurate.' }),
  fish('ratfish', 'Spotted ratfish', 2, [0.4, 2], [40, 90], 2.5, 0.58, { len: 3.4, W: 0.45, back: '#8a7f8f', belly: '#e7e2ea', spots: '#f3f1ee', tail: 'whip', dorsal: 'spike', eye: 1.8, fins: 'wing', prof: [0.55, 1, 0.85, 0.5, 0.22, 0.08] }, { mod: { night: 4, day: 0.12 }, shiny: 'opal', note: 'Only bites after dark. Big green eyes and a venomous spine.' }),
  fish('dogfish', 'Spiny dogfish', 2, [2, 9], [70, 110], 2, 0.64, { len: 6, W: 0.6, back: '#6a7178', belly: '#e9ecee', spots: '#f3f5f6', tail: 'shark', dorsal: 'shark', fins: 'shark', prof: [0.35, 0.8, 1, 0.8, 0.45, 0.2] }, { shiny: 'opal', note: 'A small shark. They can live for a hundred years.' }),
  fish('showa', 'Showa koi', 2, [2, 7], [45, 80], 3, 0.56, { ...KOI, back: '#1d1f23', belly: '#fffaf2', patches: '#e2421f', patches2: '#fff6ea' }, { water: 'fresh', where: ['nitobe'], shiny: 'gold', release: true, note: 'Black, red and white. Nitobe keeps the good ones.' }),
  fish('rainbow', 'Rainbow trout', 2, [0.5, 3.5], [30, 65], 3, 0.55, { len: 4, back: '#4f6a4a', belly: '#f0ece0', spots: '#1d2a1d', stripe: '#d86a8a', tail: 'fork', dorsal: 'adipose' }, { water: 'fresh', where: ['garden'], mod: { rain: 1.3, twilight: 1.4 }, shiny: 'opal', note: 'Somebody stocked this pond years ago and never told anyone.' }),
  item('turtle', 'slider', 'Red-eared slider', 2, [0.6, 2], [15, 28], 2, 0.4, { t: 'turtle', back: '#4f6a3a', belly: '#e8d98a', ear: '#d8352a' }, { water: 'fresh', where: ['garden'], mod: { day: 1.5, summer: 1.6 }, shiny: 'gold', release: true, note: 'An abandoned pet. Off to the wildlife rescue it goes.' }),
  treasure('bottle', 'Message in a bottle', 2, [0.5, 0.6], 1, 0.3, 'A note sealed inside. Pop the cork and read it.', { t: 'bottle' }, { mod: { sea: 1.6, rain: 1.2 }, msgs: BOTTLE_MSGS }),

  fish('lingcod', 'Lingcod', 3, [2, 18], [50, 120], 3, 0.72, { len: 4.6, W: 0.5, head: 0.8, back: '#6b6a4a', belly: '#d8d0a8', spots: '#3c3a24', dorsal: 'long', tail: 'square', prof: [0.5, 0.95, 1, 0.75, 0.45, 0.25] }, { mod: { rock: 2.2, night: 1.4, rain: 1.2, sand: 0.5 }, shiny: 'opal', note: 'Not a ling and not a cod. All teeth.' }),
  fish('chinook', 'Chinook salmon', 3, [4, 22], [65, 120], 3, 0.78, { ...SALMON, back: '#465e5a', belly: '#eef0ea', spots: '#1b2622' }, { mod: { twilight: 2, summer: 1.5 }, shiny: 'gold', note: 'The king. A "spring" if you ask a local.' }),
  fish('halibut', 'Pacific halibut', 3, [5, 45], [60, 150], 2, 0.8, { ...FLAT, len: 2.5, back: '#4f4a3c', belly: '#f2efe6', spots: '#3a362a', tail: 'moon' }, { where: ['wreck', 'southwest', 'acadia'], mod: { sand: 1.5 }, shiny: 'opal', note: 'A flatfish the size of a door. Hold on.' }),
  fish('wolfeel', 'Wolf eel', 3, [3, 18], [80, 200], 2, 0.76, { len: 9, W: 0.7, head: 0.9, back: '#6f747a', belly: '#b9bcbf', spots: '#2f3338', tail: 'eel', dorsal: 'eel', prof: [0.6, 1, 0.95, 0.8, 0.5, 0.12] }, { where: ['tower', 'tip'], shiny: 'opal', note: 'Not an eel either. A face only its mate could love, and they mate for life.' }),
  fish('carp', 'Mirror carp', 3, [3, 15], [50, 90], 2, 0.72, { len: 3, W: 0.5, back: '#7a6a3a', belly: '#e0c890', spots: '#a8925a', tail: 'fork', dorsal: 'long', barbels: true }, { water: 'fresh', where: ['garden'], shiny: 'gold', note: 'Nobody admits to putting it there.' }),
  fish('tancho', 'Tancho koi', 3, [2, 8], [50, 85], 3, 0.68, { ...KOI, back: '#fffaf2', belly: '#fffaf2', crown: '#e2421f' }, { water: 'fresh', where: ['nitobe'], shiny: 'gold', release: true, note: 'One red circle on a white head, like the flag of Japan.' }),
  treasure('ironring', 'Iron Ring', 3, [0.01, 0.01], 1, 0.5, 'Somebody’s Engineering ring. They are having a very bad week.', { t: 'ring' }),

  fish('sturgeon', 'White sturgeon', 4, [40, 180], [150, 330], 2, 0.95, { len: 6.5, W: 0.7, back: '#5a5f62', belly: '#e9e6de', scutes: '#e9e6de', tail: 'shark', dorsal: 'shark', fins: 'shark', snout: true, barbels: true, prof: [0.2, 0.75, 1, 0.8, 0.5, 0.22] }, { where: ['wreck', 'southwest', 'fraser'], mod: { wreck: 2, fraser: 3, fall: 1.4 }, shiny: 'opal', note: 'Up from the Fraser. This fish might be older than UBC.' }),
  item('octopus', 'octopus', 'Giant Pacific octopus', 4, [10, 40], [150, 300], 2, 0.92, { t: 'octopus', back: '#b4472e', belly: '#f0a68a' }, { where: ['tower', 'tip'], mod: { night: 1.6 }, shiny: 'opal', release: true, note: 'Three arms on your bait, five on the rocks. You let it slip home.' }),
  fish('inazo', 'Old Inazo', 4, [12, 22], [90, 120], 2, 0.9, { ...KOI, back: '#f3d8a0', belly: '#fff6e0', patches: '#c8102e', crown: '#c8102e' }, { water: 'fresh', where: ['nitobe'], shiny: 'gold', release: true, note: 'The garden’s oldest koi. Some say it remembers 1960.' }),
  treasure('thunderbird', 'Golden Thunderbird', 4, [1.5, 1.5], 1, 0.9, 'Tuum est. It is yours.', { t: 'thunderbird' }, { mod: { night: 2.2, fog: 2.5, rain: 1.3 } }),

  fish('sockeye', 'Sockeye salmon', 2, [2, 4.5], [55, 75], 3, 0.6, { ...SALMON, back: '#2f5f8a', belly: '#eef2f2' }, { where: ['wreck', 'fraser'], deep: true, mod: { summer: 2 }, shiny: 'gold', note: 'Bound for the Fraser. You only reach the run out where the river plume meets the sea.' }),
  fish('skate', 'Big skate', 3, [5, 40], [80, 180], 2, 0.76, { ...FLAT, len: 1.6, W: 0.12, back: '#6a5f4a', belly: '#ece6da', spots: '#4a4232', tail: 'whip', fins: 'wing' }, { where: ['wreck', 'southwest', 'fraser'], deep: true, mod: { sand: 1.4 }, shiny: 'opal', note: 'All wings and a whip of a tail. It lives past the drop-off.' }),
  fish('china', 'China rockfish', 2, [0.5, 1.6], [25, 45], 3, 0.6, { len: 2.5, back: '#1d1f23', belly: '#3a3d44', stripe: '#f0c419', spots: '#f0c419', dorsal: 'spiny', head: 0.5 }, { where: ['tower', 'tip'], deep: true, mod: { rock: 1.5 }, shiny: 'gold', note: 'Black and yellow, and it never strays far from its own crack in the reef.' }),
  fish('yelloweye', 'Yelloweye rockfish', 3, [2, 10], [40, 90], 2, 0.74, { len: 2.4, W: 0.55, back: '#e2622a', belly: '#f7b07a', fin: '#1d1f23', dorsal: 'spiny', head: 0.6, eye: 1.4 }, { where: ['tip'], deep: true, shiny: 'gold', release: true, note: 'Can live past a hundred. A threatened species, so it goes back down gently.' }),
  fish('petrale', 'Petrale sole', 2, [0.8, 3.5], [30, 60], 3, 0.58, { ...FLAT, back: '#8a7a5a', belly: '#f2ece0' }, { where: ['acadia', 'spanish'], deep: true, mod: { sand: 1.5 }, shiny: 'opal', note: 'The sole the restaurants want. It sits out on the deep sand.' }),
  fish('sixgill', 'Bluntnose sixgill shark', 4, [80, 400], [250, 480], 2, 0.96, { len: 6.5, W: 0.55, back: '#5a5a52', belly: '#9a9a90', tail: 'shark', dorsal: 'shark', fins: 'shark', eye: 1.3, prof: [0.4, 0.85, 1, 0.8, 0.45, 0.18] }, { where: ['acadia', 'spanish'], deep: true, mod: { night: 1.8 }, shiny: 'opal', release: true, note: 'A deep-water shark that comes up into English Bay at night. Older than the dinosaurs, as a family.' }),
  fish('ogon', 'Ogon koi', 2, [2, 7], [45, 80], 3, 0.56, { ...KOI, back: '#e8b830', belly: '#f6dc7a' }, { water: 'fresh', where: ['nitobe'], deep: true, shiny: 'gold', release: true, note: 'One solid, metallic gold. It keeps to the far end of the pond.' }),
  fish('kumonryu', 'Kumonryu koi', 3, [3, 9], [55, 90], 2, 0.7, { ...KOI, back: '#1d1f23', belly: '#fffaf2', patches: '#fffaf2' }, { water: 'fresh', where: ['nitobe'], deep: true, shiny: 'opal', release: true, note: 'The "nine-crested dragon". Its black and white pattern changes with the seasons.' }),
  fish('crappie', 'Black crappie', 1, [0.2, 1.2], [15, 35], 4, 0.4, { len: 2.2, back: '#3a4a3a', belly: '#d9dcc8', spots: '#1d2a1d', dorsal: 'spiny' }, { water: 'fresh', where: ['garden'], deep: true, mod: { twilight: 1.5 }, shiny: 'opal', note: 'Speckled and schooling out in the open water of the pond.' }),
  fish('bass', 'Largemouth bass', 2, [0.8, 4.5], [30, 60], 3, 0.6, { len: 3, W: 0.45, back: '#4a6a3a', belly: '#e9e6c8', stripe: '#2a3a22', dorsal: 'spiny', head: 0.7 }, { water: 'fresh', where: ['garden'], deep: true, mod: { summer: 1.5 }, shiny: 'gold', note: 'Invasive here, and it knows it. Hits a lure cast right out to the middle.' }),

  fish('tomcod', 'Pacific tomcod', 0, [0.05, 0.4], [15, 30], 9, 0.18, { len: 3.6, back: '#7a7a52', belly: '#ebe6cc', dorsal: 'long', tail: 'round', barbels: true }, { mod: { sand: 1.4, winter: 1.6 }, shiny: 'opal', note: 'A little cod with a chin whisker. Winter schools off the beach.' }),
  fish('sandlance', 'Pacific sand lance', 0, [0.01, 0.06], [10, 20], 9, 0.16, { len: 6, W: 0.3, back: '#6f8a8f', belly: '#eef2f0', tail: 'fork' }, { mod: { sand: 2, day: 1.3 }, shiny: 'opal', note: 'Silver pencils that dive into the sand when the tide drops.' }),
  fish('bluegill', 'Bluegill', 0, [0.05, 0.5], [10, 22], 8, 0.18, { len: 2, back: '#4f6a5a', belly: '#e8a040', bars: '#3a4a52', dorsal: 'spiny', ear: '#1d2a3a' }, { water: 'fresh', where: ['garden'], mod: { summer: 1.5, day: 1.3 }, shiny: 'gold', note: 'The pond sunfish that took over the shallows.' }),
  fish('bullhead', 'Brown bullhead', 0, [0.1, 0.9], [15, 35], 8, 0.16, { len: 3, W: 0.6, head: 0.8, back: '#5a4a32', belly: '#d9c9a0', barbels: true, tail: 'round' }, { water: 'fresh', where: ['garden'], mod: { night: 3, day: 0.4 }, shiny: 'opal', note: 'Whiskered, and only really hungry after dark.' }),
  fish('anchovy', 'Northern anchovy', 0, [0.01, 0.05], [8, 16], 8, 0.14, { len: 4.8, W: 0.3, back: '#3f6a6f', belly: '#eef2f2', tail: 'fork' }, { mod: { summer: 2, night: 1.4 }, shiny: 'opal', note: 'Summer schools that turn the water to silver at night.' }),

  fish('smelt', 'Surf smelt', 1, [0.05, 0.2], [14, 24], 7, 0.3, { len: 4.4, W: 0.34, back: '#6a8a7a', belly: '#f0f2ee', tail: 'fork', dorsal: 'adipose' }, { mod: { spring: 3, sand: 1.8 }, shiny: 'opal', note: 'Spawns on the beach gravel in spring. Fry them whole.' }),
  fish('paintedgreenling', 'Painted greenling', 1, [0.2, 1], [18, 32], 4, 0.36, { len: 3.2, back: '#a8432a', belly: '#f0c9a0', bars: '#f0d06a', dorsal: 'long' }, { where: ['tower', 'tip', 'wreck'], mod: { rock: 2.2 }, shiny: 'gold', note: 'Candy-striped, and tucked in every crack of the reef.' }),
  fish('blackrockfish', 'Black rockfish', 1, [0.5, 3], [30, 55], 4, 0.4, { len: 2.8, back: '#2f3338', belly: '#8a9096', spots: '#1d1f23', dorsal: 'spiny', head: 0.5 }, { mod: { rock: 1.8, twilight: 1.6 }, shiny: 'opal', note: 'Schools up near the surface at dawn and dusk.' }),
  fish('eulachon', 'Eulachon', 1, [0.04, 0.2], [15, 25], 6, 0.3, { len: 4.6, W: 0.34, back: '#4f6a7a', belly: '#f0f2f2', tail: 'fork', dorsal: 'adipose' }, { where: ['fraser', 'wreck', 'spanish'], mod: { spring: 4, snow: 1.5 }, shiny: 'gold', note: 'The candlefish, up to the Fraser by the thousands in early spring.' }),
  fish('sanke', 'Sanke koi', 1, [1.5, 6], [40, 75], 5, 0.36, { ...KOI, back: '#fff6ea', belly: '#fffaf2', patches: '#e2421f', patches2: '#1d1f23' }, { water: 'fresh', where: ['nitobe'], shiny: 'gold', release: true, note: 'Red and white with a few black flecks. You let it go.' }),
  fish('shubunkin', 'Shubunkin', 1, [0.2, 1.1], [15, 30], 5, 0.32, { len: 2.9, W: 0.5, back: '#4a6aa8', belly: '#f0e6d8', spots: '#e2421f', tail: 'fork', dorsal: 'long' }, { water: 'fresh', where: ['garden'], mod: { day: 1.3 }, shiny: 'gold', note: 'A calico goldfish that somebody dumped in the pond.' }),

  fish('steelhead', 'Steelhead', 2, [2, 9], [55, 95], 3, 0.64, { ...SALMON, back: '#4f6a6a', belly: '#eef0ee', spots: '#1d2a2a', stripe: '#d86a8a' }, { where: ['wreck', 'southwest', 'fraser'], mod: { winter: 2.4, rain: 1.8 }, shiny: 'gold', note: 'A sea-run rainbow trout. Winter rain brings it back to the river.' }),
  fish('sunfish', 'Ocean sunfish', 2, [8, 70], [90, 180], 2, 0.6, { len: 1.3, W: 1, back: '#8a929a', belly: '#d9dce0', tail: 'round', dorsal: 'long', prof: [0.7, 1, 1, 0.8, 0.5, 0.3] }, { where: ['tower', 'tip', 'acadia', 'spanish'], mod: { summer: 2.6, day: 1.4 }, shiny: 'opal', release: true, note: 'A drifting head with fins, here for the warm water and the jellyfish.' }),
  fish('bocaccio', 'Bocaccio', 2, [1, 8], [35, 75], 3, 0.58, { len: 3, back: '#9a4a2a', belly: '#f0c090', dorsal: 'spiny', head: 0.7, eye: 1.2 }, { where: ['tower', 'tip'], mod: { rock: 1.8, night: 1.5 }, shiny: 'gold', note: 'A big-mouthed rockfish that hunts shiners along the dark ledge.' }),
  fish('catfish', 'Channel catfish', 2, [1.5, 9], [45, 90], 3, 0.58, { len: 3.6, W: 0.55, head: 0.7, back: '#5a6a72', belly: '#e0e4e2', spots: '#2a3238', barbels: true, tail: 'fork', dorsal: 'adipose' }, { water: 'fresh', where: ['garden'], mod: { night: 3, rain: 1.4 }, shiny: 'gold', note: 'The pond is not supposed to have one of these.' }),
  fish('sablefish', 'Sablefish', 3, [3, 14], [60, 100], 2, 0.72, { len: 3.8, back: '#2f3a44', belly: '#6a7280', dorsal: 'long', tail: 'fork', eye: 1.3 }, { where: ['tower', 'tip', 'acadia'], mod: { night: 2.2 }, shiny: 'opal', note: 'Black cod, buttery and black, drifting up out of the dark.' }),
  fish('butterfly', 'Butterfly koi', 3, [2, 9], [50, 90], 3, 0.68, { ...KOI, back: '#e8b830', belly: '#fff6e0', patches: '#c8102e', fin: '#fff6e0' }, { water: 'fresh', where: ['nitobe'], mod: { day: 1.4 }, shiny: 'gold', release: true, note: 'Long, flowing fins that float behind it like silk.' }),

  fish('tyee', 'Tyee chinook', 4, [30, 45], [110, 135], 2, 0.97, { ...SALMON, back: '#3a5650', belly: '#eef0ea', spots: '#141c18', len: 5 }, { mod: { twilight: 2, summer: 1.5 }, shiny: 'gold', note: 'Over thirty pounds, so the old guides called it a tyee. The chief.' }),
  fish('basking', 'Basking shark', 4, [300, 1500], [400, 800], 2, 0.97, { len: 7, W: 0.6, back: '#5a5e62', belly: '#d8dadc', tail: 'shark', dorsal: 'shark', fins: 'shark', snout: true, prof: [0.35, 0.85, 1, 0.8, 0.45, 0.2] }, { where: ['wreck', 'tower', 'acadia'], mod: { summer: 2.2, day: 1.3 }, shiny: 'opal', release: true, note: 'A harmless giant with its mouth open, filtering the strait.' }),
  fish('sleeper', 'Pacific sleeper shark', 4, [200, 700], [300, 500], 2, 0.96, { len: 6.6, W: 0.6, back: '#4a4e54', belly: '#8a8e94', tail: 'shark', dorsal: 'shark', fins: 'shark', prof: [0.35, 0.85, 1, 0.8, 0.45, 0.18] }, { where: ['tip', 'acadia', 'spanish'], req: ['night'], shiny: 'opal', release: true, note: 'It barely stirs. A slow, cold-water giant, and it only comes up in the dark.' }),
  fish('opah', 'Opah', 4, [20, 90], [80, 150], 2, 0.94, { len: 1.5, W: 1, back: '#4a6aa0', belly: '#e87a6a', spots: '#f3f1ee', fin: '#e2422a', tail: 'fork', dorsal: 'long', prof: [0.6, 1, 1, 0.8, 0.5, 0.3] }, { where: ['wreck', 'tower', 'acadia'], req: ['fog'], shiny: 'gold', release: true, note: 'The moonfish, warm-blooded and far off course. It only surfaces in a thick fog.' }),
  fish('bineel', 'Old Bin Eel', 4, [40, 120], [260, 420], 2, 0.95, { len: 11, W: 0.5, back: '#3d4a32', belly: '#b9b48a', fin: '#c9a23a', tail: 'eel', dorsal: 'eel', head: 0.6, prof: [0.6, 1, 0.95, 0.8, 0.5, 0.12] }, { water: 'both', trash: true, shiny: 'gold', note: 'It lives in the dumpsters of the deep. Only a fisher who keeps hauling up trash will ever meet it.' }),
  fish('oarfish', 'Giant oarfish', 4, [60, 250], [300, 600], 2, 0.97, { len: 12, W: 0.5, back: '#c8ccd0', belly: '#e8eaec', fin: '#d8352a', tail: 'eel', dorsal: 'eel', head: 0.5, prof: [0.6, 1, 0.95, 0.8, 0.5, 0.12] }, { where: ['wreck', 'southwest', 'acadia'], req: ['night', 'rain'], shiny: 'opal', release: true, note: 'A sea serpent in the old stories. Storm nights bring it up from the deep.' }),
  fish('grasscarp', 'Giant grass carp', 4, [25, 45], [100, 140], 2, 0.9, { len: 3.8, W: 0.5, back: '#6a7a4a', belly: '#e0e0c0', tail: 'fork', dorsal: 'long' }, { water: 'fresh', where: ['nitobe', 'garden'], mod: { summer: 1.6 }, shiny: 'gold', note: 'It eats the pond weed and has not stopped growing since the nineties.' }),
  fish('midnightkoi', 'Midnight Kujaku koi', 4, [10, 20], [85, 115], 2, 0.92, { ...KOI, back: '#1d2a44', belly: '#e8eef8', patches: '#c8d4e8', crown: '#f0f4fa' }, { water: 'fresh', where: ['nitobe'], req: ['night'], shiny: 'opal', release: true, note: 'A pale peacock pattern that only shows under the lanterns.' }),
  fish('snowkoi', 'Snow Ghost koi', 4, [8, 18], [80, 110], 2, 0.9, { ...KOI, back: '#f6f8fa', belly: '#fcfdfe', crown: '#dfe8f0' }, { water: 'fresh', where: ['nitobe'], req: ['snow'], shiny: 'opal', release: true, note: 'All white. It only rises in the snow, and you cannot tell it from the ice.' }),
  item('turtle', 'snapper', 'Giant snapping turtle', 4, [20, 35], [45, 70], 2, 0.88, { t: 'turtle', back: '#4a4a32', belly: '#c9c08a', ear: '#6a6a3a' }, { water: 'fresh', where: ['garden'], req: ['rain'], shiny: 'gold', release: true, note: 'Decades old and not from here. It comes up from the mud in the rain.' }),

  fish('englishsole', 'English sole', 0, [0.1, 0.8], [15, 40], 8, 0.2, { ...FLAT, back: '#8a7a5e', belly: '#f2ede2', spots: '#6a5a40' }, { mod: { sand: 1.8, rock: 0.4 }, shiny: 'opal', note: 'A pointy-nosed little flatfish that lives on the muddy sand.' }),
  fish('speckledsanddab', 'Speckled sanddab', 0, [0.02, 0.12], [8, 15], 7, 0.16, { ...FLAT, back: '#9a8a6a', belly: '#f2ece0', spots: '#3a3226' }, { mod: { sand: 1.8, lowTide: 1.6 }, shiny: 'opal', note: 'Barely bigger than your palm, and peppered all over.' }),
  fish('pileperch', 'Pile perch', 0, [0.2, 0.8], [15, 40], 7, 0.22, { len: 2.2, back: '#6f7a80', belly: '#e9ecee', bars: '#3a4248', dorsal: 'spiny' }, { mod: { rock: 1.6, day: 1.3 }, shiny: 'opal', note: 'Hangs around dock pilings, cracking mussels with its teeth.' }),
  fish('stripedperch', 'Striped seaperch', 0, [0.2, 0.7], [15, 35], 7, 0.22, { len: 2.3, back: '#c2643a', belly: '#f0d4a8', stripe: '#3f74a8', dorsal: 'spiny' }, { mod: { rock: 1.6, highTide: 1.5 }, shiny: 'gold', note: 'Copper with blue racing stripes. The flashiest perch on the reef.' }),
  fish('tidepoolsculpin', 'Tidepool sculpin', 0, [0.005, 0.03], [4, 9], 6, 0.12, { len: 3.4, W: 0.7, head: 1, back: '#7a6a4f', belly: '#e9dfc0', spots: '#4a3e2c', dorsal: 'spiny', tail: 'round', prof: [0.55, 1, 0.9, 0.62, 0.38, 0.24] }, { mod: { lowTide: 3, rock: 1.6, highTide: 0.3 }, shiny: 'opal', note: 'Finds its way home to the same tide pool, every tide.' }),
  fish('gunnel', 'Saddleback gunnel', 0, [0.01, 0.05], [10, 25], 6, 0.14, { len: 8, W: 0.45, back: '#a8744a', belly: '#e8c99a', bars: '#3a2a1c', tail: 'eel', dorsal: 'eel', prof: [0.6, 1, 0.95, 0.85, 0.6, 0.2] }, { mod: { lowTide: 3, rock: 1.5, highTide: 0.4 }, shiny: 'opal', note: 'An eel-shaped thing hiding under a rock at low tide. Saddle-spotted.' }),
  fish('sardine', 'Pacific sardine', 0, [0.05, 0.2], [14, 24], 8, 0.16, { len: 4.6, W: 0.34, back: '#2f5a7a', belly: '#eef2f2', spots: '#1d2a33', tail: 'fork' }, { mod: { summer: 2.2, twilight: 1.4, winter: 0.4 }, shiny: 'opal', note: 'Warm summers bring the sardines back up the coast.' }),
  fish('pollock', 'Walleye pollock', 0, [0.3, 1.4], [25, 50], 7, 0.2, { len: 4, back: '#6a6f4f', belly: '#ecebdc', spots: '#4a4e34', dorsal: 'long', tail: 'square', eye: 1.3 }, { mod: { winter: 1.8, night: 1.4 }, shiny: 'opal', note: 'Big-eyed and schooling. Most of the world\u2019s fish sticks start here.' }),
  fish('tubesnout', 'Tubesnout', 0, [0.005, 0.02], [10, 17], 6, 0.14, { len: 8, W: 0.4, back: '#7a7a4a', belly: '#e9e6cc', fin: '#8a6a3a', tail: 'round', snout: true }, { mod: { day: 1.4, highTide: 1.5 }, shiny: 'gold', note: 'A drinking straw with fins that hovers in the eelgrass.' }),

  fish('rocksole', 'Rock sole', 1, [0.3, 2], [25, 50], 5, 0.34, { ...FLAT, back: '#6a5e48', belly: '#f2efe6', spots: '#3a3226' }, { mod: { sand: 1.5, rock: 1.2 }, shiny: 'opal', note: 'A sole that does not mind gravel. Rough-skinned and tasty.' }),
  fish('cosole', 'C-O sole', 1, [0.2, 1.2], [20, 40], 4, 0.32, { ...FLAT, back: '#8a6a4a', belly: '#f2ece0', spots: '#2a221a', fin: '#c98a4a' }, { mod: { sand: 1.6 }, shiny: 'gold', note: 'Two dark rings on its side read C and O. Nobody knows who wrote them.' }),
  fish('redtail', 'Redtail surfperch', 1, [0.3, 1.3], [20, 40], 5, 0.32, { len: 2.4, back: '#8a8f7a', belly: '#e9ecdf', bars: '#a85a3a', fin: '#d8452f', dorsal: 'spiny' }, { mod: { sand: 2, winter: 1.6, spring: 1.6 }, shiny: 'gold', note: 'A surf fish with a red tail. Cast into the breakers.' }),
  fish('whitespotted', 'Whitespotted greenling', 1, [0.3, 1.5], [22, 45], 5, 0.36, { len: 3.3, back: '#5f5a3a', belly: '#d9d0a8', spots: '#f3f1ee', dorsal: 'long' }, { mod: { rock: 2, highTide: 1.3 }, shiny: 'opal', note: 'The everyday greenling of the Strait, freckled with white.' }),
  fish('buffalo', 'Buffalo sculpin', 1, [0.3, 1.8], [20, 37], 4, 0.38, { len: 3, W: 0.75, head: 1, back: '#4a4a32', belly: '#d9d2a8', spots: '#26261a', dorsal: 'spiny', tail: 'round', prof: [0.55, 1, 0.92, 0.64, 0.4, 0.26] }, { mod: { rock: 1.8, winter: 1.6 }, shiny: 'opal', note: 'Guards its egg mass on the rocks all winter, and bites anything that comes near.' }),
  fish('brownrockfish', 'Brown rockfish', 1, [0.3, 2], [25, 50], 5, 0.38, { len: 2.6, back: '#7a5a3a', belly: '#e0c098', spots: '#4a3220', dorsal: 'spiny', head: 0.5 }, { mod: { rock: 2.2, sand: 0.5 }, shiny: 'gold', note: 'Mottled brown and happy in shallow rubble.' }),
  fish('pugetrockfish', 'Puget Sound rockfish', 1, [0.05, 0.3], [10, 18], 5, 0.3, { len: 2.4, back: '#c46a3a', belly: '#f0c9a0', spots: '#e09a6a', dorsal: 'spiny', head: 0.5 }, { where: ['tower', 'tip'], mod: { rock: 1.6, night: 1.6 }, shiny: 'gold', note: 'The smallest rockfish around. It hovers in little orange clouds over the reef.' }),
  fish('pacificcod', 'Pacific cod', 1, [1, 8], [40, 85], 4, 0.4, { len: 3.6, back: '#7a7a5a', belly: '#ecebdc', spots: '#5a5a3c', dorsal: 'long', tail: 'square', barbels: true }, { mod: { winter: 2.2, night: 1.3, summer: 0.4 }, shiny: 'opal', note: 'Grey cod come in close when the water turns cold.' }),
  fish('hake', 'Pacific hake', 1, [0.4, 1.8], [35, 70], 5, 0.36, { len: 4.4, W: 0.38, back: '#7a8288', belly: '#eef0f2', dorsal: 'long', tail: 'square', eye: 1.3 }, { mod: { night: 2.2, day: 0.5 }, shiny: 'opal', note: 'Climbs up out of the deep every night to feed. Soft as butter, so eat it fast.' }),
  fish('blueback', 'Blueback coho', 1, [0.8, 2.4], [35, 55], 4, 0.42, { ...SALMON, back: '#2f5f9a', belly: '#eef2f4', spots: '#1d2a3a' }, { mod: { spring: 2.6, fall: 0.3 }, shiny: 'gold', note: 'A young coho feeding up in the spring before its fall run home.' }),
  fish('midshipman', 'Plainfin midshipman', 1, [0.1, 0.5], [15, 35], 5, 0.34, { len: 3.6, W: 0.6, head: 0.9, back: '#6a5a4a', belly: '#e8d8a8', spots: '#d8c890', dorsal: 'long', tail: 'round', eye: 1.2 }, { mod: { night: 2.6, summer: 1.6, lowTide: 1.5, day: 0.4 }, shiny: 'opal', note: 'Rows of glowing spots on its belly, and it hums all summer night to find a mate.' }),
  fish('pipefish', 'Bay pipefish', 1, [0.005, 0.03], [15, 35], 4, 0.3, { len: 14, W: 0.6, back: '#6a7a3a', belly: '#c9c08a', bars: '#4a5226', tail: 'round', snout: true }, { mod: { sand: 1.5, highTide: 1.8, day: 1.2 }, shiny: 'gold', note: 'A seahorse that stretched out. The dads carry the eggs.' }),

  fish('yellowtail', 'Yellowtail rockfish', 2, [0.6, 3], [30, 55], 3, 0.56, { len: 2.8, back: '#5a6a5a', belly: '#e9e6d8', spots: '#c25a3a', fin: '#e8c830', dorsal: 'spiny', head: 0.5 }, { mod: { rock: 1.8, twilight: 1.6 }, shiny: 'gold', note: 'Schools up off the reef at dusk with bright yellow fins.' }),
  fish('canary', 'Canary rockfish', 2, [1, 4], [35, 70], 3, 0.6, { len: 2.6, back: '#e88a3a', belly: '#f7d2a0', stripe: '#9a9a9a', dorsal: 'spiny', head: 0.5 }, { where: ['tip', 'tower'], deep: true, mod: { rock: 1.6 }, shiny: 'gold', note: 'Bright orange with grey stripes, holding deep off the ledge.' }),
  fish('redirishlord', 'Red Irish lord', 2, [0.3, 2], [20, 50], 3, 0.56, { len: 3, W: 0.75, head: 1, back: '#b23a2a', belly: '#f0c9a0', spots: '#f3f1ee', dorsal: 'spiny', tail: 'round', prof: [0.55, 1, 0.92, 0.64, 0.4, 0.26] }, { mod: { rock: 2.2, lowTide: 2, sand: 0.3 }, shiny: 'opal', note: 'A sculpin dressed for a gala. Bold red, warty, and proud of it.' }),
  fish('blackmouth', 'Blackmouth chinook', 2, [2, 7], [50, 80], 3, 0.62, { ...SALMON, back: '#3a5a5a', belly: '#eef0ea', spots: '#141c18', throat: '#1d1f23' }, { req: ['winter'], mod: { twilight: 1.5, rain: 1.3 }, shiny: 'gold', note: 'A young chinook that stays in the Strait all winter. Black gums gave it the name.' }),
  fish('arrowtooth', 'Arrowtooth flounder', 2, [0.8, 5], [35, 75], 3, 0.58, { ...FLAT, back: '#7a6a52', belly: '#ece6d8', tail: 'square' }, { where: ['acadia', 'spanish', 'southwest'], deep: true, mod: { night: 1.5 }, shiny: 'opal', note: 'A flounder with a mouth full of arrows. It lives out on the deep mud.' }),
  fish('dover', 'Dover sole', 2, [0.5, 3], [30, 60], 3, 0.56, { ...FLAT, back: '#4a3e32', belly: '#d8d0c0' }, { where: ['acadia', 'spanish'], deep: true, mod: { sand: 1.4, winter: 1.4 }, shiny: 'opal', note: 'Slimy, deep and better than it looks. Out past the shelf only.' }),
  fish('lumpsucker', 'Pacific spiny lumpsucker', 2, [0.005, 0.02], [3, 6], 3, 0.4, { len: 1.3, W: 0.95, back: '#6a9a4a', belly: '#d8e8a8', spots: '#3a5a22', dorsal: 'spiny', tail: 'round', eye: 1.4, prof: [0.7, 1, 1, 0.85, 0.55, 0.35] }, { mod: { lowTide: 2.4, rock: 1.8, spring: 1.4 }, shiny: 'gold', release: true, note: 'A green ping-pong ball with a suction cup. Back into its pool it goes.' }),
  fish('grunt', 'Grunt sculpin', 2, [0.005, 0.03], [4, 8], 3, 0.42, { len: 2, W: 0.65, head: 0.6, back: '#d8b86a', belly: '#f0e0b0', bars: '#7a4a2a', fin: '#d8452f', dorsal: 'spiny', tail: 'round', snout: true, prof: [0.5, 1, 1, 0.75, 0.45, 0.3] }, { where: ['tower', 'tip'], mod: { lowTide: 2.6, rock: 1.4 }, shiny: 'opal', release: true, note: 'Walks on its fins and lives in an empty barnacle shell. You set it down gently.' }),
  fish('longnoseskate', 'Longnose skate', 2, [1.5, 9], [60, 120], 3, 0.58, { ...FLAT, len: 1.6, W: 0.12, back: '#7a6a52', belly: '#e8e2d6', tail: 'whip', fins: 'wing', snout: true }, { mod: { sand: 1.8, rock: 0.3, night: 1.3 }, shiny: 'opal', note: 'A pointed snout and wings. Its eggs wash up as mermaid\u2019s purses.' }),
  fish('lamprey', 'Pacific lamprey', 2, [0.2, 0.6], [40, 75], 3, 0.56, { len: 10, W: 0.9, back: '#5a5a62', belly: '#9a9aa2', tail: 'eel', dorsal: 'eel', eye: 0.8, prof: [0.6, 0.95, 1, 0.9, 0.6, 0.15] }, { where: ['fraser', 'southwest'], mod: { rain: 2.2, spring: 1.6, night: 1.4 }, shiny: 'opal', note: 'Older than the dinosaurs, headed up the Fraser. A sucker mouth full of hooks.' }),
  fish('hagfish', 'Pacific hagfish', 2, [0.2, 1], [35, 64], 3, 0.5, { len: 11, W: 0.9, back: '#b08a8a', belly: '#e0c8c0', tail: 'eel', dorsal: 'eel', eye: 0.3, barbels: true, prof: [0.6, 0.95, 1, 0.9, 0.6, 0.15] }, { where: ['tip', 'acadia', 'spanish'], req: ['night'], shiny: 'opal', note: 'Turns a bucket of water into slime in seconds. Do not ask how.' }),

  fish('tiger', 'Tiger rockfish', 3, [1, 4.5], [30, 60], 2, 0.72, { len: 2.4, W: 0.5, back: '#d86a6a', belly: '#f0c0b0', bars: '#5a1a1a', dorsal: 'spiny', head: 0.6 }, { where: ['tip'], deep: true, mod: { rock: 1.6, night: 1.6 }, shiny: 'gold', note: 'Pink with dark bars, wedged into one deep crevice for most of a century.' }),
  fish('vermilion', 'Vermilion rockfish', 3, [1.5, 6.5], [40, 75], 2, 0.7, { len: 2.6, back: '#d8352a', belly: '#f08a6a', spots: '#9a1a1a', fin: '#c82a1a', dorsal: 'spiny', head: 0.6 }, { where: ['tower', 'tip', 'wreck'], mod: { rock: 2, twilight: 1.4 }, shiny: 'gold', note: 'A deep, glowing red rockfish. Worth the trip to the rocks.' }),
  fish('bluelingcod', 'Blue lingcod', 3, [3, 14], [55, 100], 2, 0.74, { len: 4.6, W: 0.5, head: 0.8, back: '#2f6a8a', belly: '#9ad8d8', spots: '#1d3a4a', dorsal: 'long', tail: 'square', prof: [0.5, 0.95, 1, 0.75, 0.45, 0.25] }, { where: ['tower', 'tip', 'wreck'], mod: { rock: 2, lowTide: 1.6, twilight: 1.4 }, shiny: 'opal', note: 'About one lingcod in ten is blue-green right through to the flesh. Nobody is sure why.' }),
  fish('sevengill', 'Broadnose sevengill shark', 3, [20, 80], [150, 250], 1, 0.78, { len: 6.4, W: 0.55, back: '#7a7a72', belly: '#d8d8d0', spots: '#3a3a36', tail: 'shark', dorsal: 'shark', fins: 'shark', prof: [0.38, 0.85, 1, 0.8, 0.45, 0.18] }, { mod: { twilight: 1.8, highTide: 1.6, summer: 1.4 }, shiny: 'opal', release: true, note: 'Seven gill slits and a grin. They cruise the shallows of English Bay in summer.' }),
  fish('soupfin', 'Soupfin shark', 3, [10, 30], [120, 180], 1, 0.76, { len: 6, W: 0.55, back: '#5a6a72', belly: '#e9ecee', tail: 'shark', dorsal: 'shark', fins: 'shark', snout: true, prof: [0.35, 0.8, 1, 0.8, 0.45, 0.2] }, { where: ['acadia', 'spanish', 'southwest'], mod: { summer: 2.2, day: 1.2 }, shiny: 'opal', release: true, note: 'Fished nearly out of the Strait in the 1940s. A species of concern, so it swims away.' }),
  fish('electricray', 'Pacific electric ray', 3, [5, 30], [60, 130], 1, 0.72, { ...FLAT, len: 1.3, W: 0.16, back: '#4a5058', belly: '#e0e4e6', spots: '#2a2e34', tail: 'round', fins: 'wing' }, { where: ['acadia', 'spanish', 'southwest'], mod: { night: 2, sand: 1.6, summer: 1.4 }, shiny: 'opal', release: true, note: 'Packs about 45 volts. You let go of the line very quickly.' }),
  fish('greensturgeon', 'Green sturgeon', 3, [15, 60], [120, 210], 1, 0.8, { len: 6.5, W: 0.7, back: '#4a5a3a', belly: '#d8dcc0', scutes: '#e8e6c8', stripe: '#6a8a4a', tail: 'shark', dorsal: 'shark', fins: 'shark', snout: true, barbels: true, prof: [0.2, 0.75, 1, 0.8, 0.5, 0.22] }, { where: ['fraser', 'wreck'], mod: { summer: 1.8, highTide: 1.5 }, shiny: 'opal', release: true, note: 'A threatened wanderer that visits the Fraser plume in summer. Back it goes.' }),

  fish('kingofsalmon', 'King-of-the-salmon', 4, [2, 8], [100, 180], 2, 0.94, { len: 9, W: 0.35, back: '#d8dce0', belly: '#f0f2f4', spots: '#8a929a', fin: '#d8352a', tail: 'eel', dorsal: 'eel', eye: 1.4, prof: [0.65, 1, 0.95, 0.75, 0.45, 0.12] }, { req: ['highTide'], mod: { fog: 3, twilight: 1.6, summer: 1.4 }, shiny: 'gold', release: true, note: 'A silver ribbon with scarlet fins. The old stories say it leads the salmon home. You let it lead.' }),
  fish('salmonshark', 'Salmon shark', 4, [80, 220], [180, 300], 2, 0.96, { len: 5.2, W: 0.65, back: '#3a3e48', belly: '#f0f0ee', spots: '#5a5e66', tail: 'moon', dorsal: 'shark', fins: 'shark', prof: [0.45, 0.95, 1, 0.75, 0.38, 0.15] }, { req: ['twilight'], mod: { summer: 2, fall: 1.8 }, shiny: 'opal', release: true, note: 'Warm-blooded and fast, chasing the salmon runs in at dusk.' }),
  fish('ironjaw', 'Old Ironjaw', 4, [28, 36], [130, 150], 2, 0.95, { len: 4.6, W: 0.52, head: 0.9, back: '#4a4a32', belly: '#c8c098', spots: '#2a2a1a', fin: '#6a5a3a', dorsal: 'long', tail: 'square', prof: [0.52, 0.98, 1, 0.75, 0.45, 0.25] }, { where: ['tower'], req: ['lowTide', 'night'], shiny: 'gold', note: 'The giant lingcod of Tower Beach, scarred with forty years of broken lines.' }),
  fish('albacore', 'Albacore tuna', 3, [6, 28], [65, 120], 1.4, 0.76, { len: 3.4, W: 0.62, back: '#24345a', belly: '#e6eaf0', fin: '#e8e2c8', tail: 'moon', dorsal: 'long', prof: [0.5, 0.95, 1, 0.72, 0.36, 0.14] }, { mod: { summer: 2, fall: 1.6, day: 1.2 }, shiny: 'gold', note: 'Long pectoral fins and a run that empties the reel. They ride the warm water in late summer.' }),
  fish('blueshark', 'Blue shark', 3, [25, 110], [180, 300], 1.2, 0.78, { len: 7, W: 0.42, back: '#2a5a9a', belly: '#f0f2f6', tail: 'shark', dorsal: 'shark', fins: 'shark', snout: true, prof: [0.32, 0.8, 1, 0.78, 0.42, 0.15] }, { mod: { summer: 1.8, night: 1.3 }, shiny: 'opal', release: true, note: 'Slim, cobalt and curious. It follows the salmon in from the open Pacific.' }),
  fish('bluefin', 'Pacific bluefin tuna', 4, [140, 420], [180, 270], 2, 0.97, { len: 3.6, W: 0.7, back: '#1c2a4a', belly: '#e8ecf0', spots: '#9aa8b8', fin: '#f2c230', tail: 'moon', dorsal: 'long', prof: [0.45, 0.95, 1, 0.72, 0.34, 0.12] }, { mod: { summer: 2, fall: 1.5, day: 1.2 }, shiny: 'gold', note: 'A warm summer pulls one north every few years. Built like a torpedo, and it pulls like one.' }),
  fish('thresher', 'Common thresher shark', 4, [120, 340], [300, 560], 2, 0.96, { len: 8.5, W: 0.5, back: '#5a5a6a', belly: '#ecebf0', tail: 'whip', dorsal: 'shark', fins: 'shark', prof: [0.4, 0.9, 1, 0.72, 0.4, 0.16] }, { mod: { summer: 2.2, day: 1.4 }, shiny: 'opal', release: true, note: 'Half of it is tail. It stuns herring with one crack of it, like a whip.' }),
  fish('swordfish', 'Broadbill swordfish', 4, [90, 330], [200, 360], 2, 0.97, { len: 6, W: 0.55, back: '#3a3a52', belly: '#d8d4dc', tail: 'moon', dorsal: 'shark', snout: true, prof: [0.2, 0.75, 1, 0.78, 0.4, 0.14] }, { mod: { night: 1.8, fall: 1.4, fog: 1.3 }, shiny: 'gold', note: 'It hunts in the dark with a sword for a nose. Most fishers here never see one.' }),
  fish('mako', 'Shortfin mako', 4, [60, 260], [180, 320], 2, 0.97, { len: 5.4, W: 0.62, back: '#2c4a78', belly: '#f2f2f4', tail: 'moon', dorsal: 'shark', fins: 'shark', teeth: true, prof: [0.42, 0.95, 1, 0.74, 0.36, 0.14] }, { mod: { summer: 1.6, twilight: 1.6 }, shiny: 'opal', release: true, note: 'The fastest shark in the sea, and it jumps. Keep your hands clear.' }),
  fish('barndoor', 'Barn-door halibut', 4, [90, 210], [180, 250], 2, 0.95, { ...FLAT, len: 2.5, back: '#3e3a30', belly: '#f4f1e8', spots: '#2a2620', tail: 'moon' }, { mod: { sand: 1.6, winter: 1.5, lowTide: 1.3 }, shiny: 'opal', note: 'A halibut as big as the door it is named for. It takes the bait and the afternoon.' }),

  fish('thornyhead', 'Shortspine thornyhead', 2, [0.4, 3], [20, 75], 3, 0.6, { len: 2.6, W: 0.6, head: 1, back: '#d0341e', belly: '#f2a28a', fin: '#a8281a', dorsal: 'spiny', tail: 'round', eye: 1.5, prof: [0.55, 1, 0.9, 0.62, 0.38, 0.24] }, { band: 2, shiny: 'gold', note: 'Red, spiny and goggle-eyed. It sits on the slope and can live to 100.' }),
  fish('grenadier', 'Pacific grenadier', 2, [0.5, 4], [40, 100], 3, 0.62, { len: 4.8, W: 0.6, head: 1, back: '#5a4e48', belly: '#7a6e66', fin: '#3a302c', tail: 'eel', dorsal: 'eel', eye: 1.8, prof: [0.75, 1, 0.7, 0.4, 0.18, 0.04] }, { band: 2, shiny: 'opal', note: 'A rattail: a big head, huge eyes and a body that tapers to a point.' }),
  fish('prowfish', 'Prowfish', 3, [1, 8], [40, 88], 2, 0.72, { len: 5, W: 0.5, back: '#4e5a62', belly: '#9aa4a8', spots: '#2e363c', fin: '#3e4a52', tail: 'round', dorsal: 'eel', prof: [0.7, 1, 0.95, 0.75, 0.45, 0.25] }, { band: 3, shiny: 'opal', note: 'No spines and no pelvic fins, just one soft fin from head to tail. It eats jellyfish.' }),
  fish('humboldt', 'Humboldt squid', 3, [5, 50], [60, 200], 2.5, 0.8, { t: 'squid', len: 4.5, back: '#b8323a', belly: '#f0b4a8' }, { band: 3, mod: { summer: 1.5 }, shiny: 'opal', note: 'The red devil. It hunts in packs and flashes red and white on the line.' }),
  fish('frilled', 'Frilled shark', 4, [3, 15], [100, 200], 1.5, 0.95, { len: 7.5, W: 0.75, head: 0.3, back: '#5a4a42', belly: '#7a6a60', fin: '#4a3c36', throat: '#c06a6a', tail: 'eel', dorsal: 'eel', fins: 'shark', teeth: true, prof: [0.75, 1, 1, 0.9, 0.6, 0.2] }, { band: 4, shiny: 'opal', note: 'A living fossil: eel-like, with frilled gills and 300 three-pointed teeth.' }),
  fish('giantsquid', 'Giant squid', 4, [80, 275], [600, 1300], 0.8, 0.98, { t: 'squid', len: 7, arms: 0.62, back: '#a8463a', belly: '#f2c4b2' }, { band: 4, shiny: 'gold', note: 'Eyes as big as dinner plates. Seen alive only a handful of times.' }),

  junk('ubccard', 'Lost UBCcard', [0.01, 0.01], 1.4, 'Somebody is locked out of their residence right now.', { t: 'card', color: '#002145' }),
  junk('textbook', 'Soggy MATH 100 textbook', [1.1, 1.6], 1.2, '$189 new. Considerably less now.', { t: 'book' }),
  junk('cookie', 'Blue Chip cookie', [0.08, 0.1], 1.1, 'Still good? Debatable.', { t: 'cookie' }),
  junk('compass', 'Compass card', [0.01, 0.01], 1.2, 'There is $3.15 left on it. Score.', { t: 'card', color: '#1a6fb5' }),
  junk('lock', 'Bike lock', [0.9, 1.4], 1.1, 'Still locked. To nothing.', { t: 'lock' }),
  junk('boot', 'Old boot', [0.6, 1.1], 1.2, 'A classic of the genre.', { t: 'boot' }),
  junk('cone', 'Traffic cone', [1.2, 2], 0.9, 'Engineering students were here.', { t: 'cone' }),
  junk('can', 'Pop can', [0.02, 0.03], 1.4, 'Ten cents at the return-it depot.', { t: 'can' }),
  junk('kelp', 'Bull kelp', [0.5, 3], 1.6, 'Not junk, technically. Smells like it though.', { t: 'kelp' }, { water: 'sea', mod: { rain: 1.2, rock: 1.6 } }),
  ...EVENT_FISH,
];

/** Every catch by id: LOOT and the Fabled (fableddata.js), which never bite on their own. */
export const BY_ID = Object.fromEntries([...LOOT, ...FABLED].map((it) => [it.id, it]));

/**
 * The conditions at a spot at game time `at` (ms on the server's clock, see core/gametime.js) in the given weather. A
 * rare sky event live at `at` (gametime.js skyLive: 'meteors', 'aurora', 'bioglow', 'snowfall') adds its id; a `sea`
 * one ('bioglow') only at a sea spot.
 */
export function conditions(zone, weather, at = Date.now()) {
  const { hour, season, year } = gameAt(at);
  const tags = new Set([zone.id, zone.kind, weather, season]);
  tags.add(zone.fresh ? 'fresh' : 'sea');
  if (hour < 5.5 || hour >= 21) tags.add('night');
  else tags.add('day');
  if (hour >= 5 && hour < 8) tags.add('twilight').add('dawn');
  if (hour >= 17 && hour < 20.5) tags.add('twilight').add('dusk');
  tags.add(year % 2 ? 'oddYear' : 'evenYear');
  const tide = tideState(at);
  if (tide) tags.add(tide + 'Tide');
  for (const id of skyLive(at)) if (!SKY.events[id].sea || !zone.fresh) tags.add(id);
  return tags;
}

/**
 * How a species takes the bait. `wait` is the median (s) and log spread of the bite wait, held to `clamp`; `nib` the
 * range of test nibbles before it commits; `win` the hook window (s); `tell` how far the bobber goes under on a
 * nibble and on the bite; `drag` pulls the bobber sideways on the bite instead of under.
 */
export const TEMPERS = {
  striker: { wait: [3.6, 0.45], clamp: [1.2, 12], nib: [0, 1], win: 0.6, tell: [0.3, 1.6] },
  nibbler: { wait: [5.4, 0.4], clamp: [2, 16], nib: [2, 4], win: 0.85, tell: [0.45, 1] },
  runner: { wait: [5.2, 0.45], clamp: [2, 18], nib: [0, 2], win: 0.9, tell: [0.3, 0.4], drag: true },
  cautious: { wait: [8.5, 0.65], clamp: [2.5, 32], nib: [1, 3], win: 0.95, tell: [0.14, 0.5] },
};
const TEMPER = Object.fromEntries(Object.entries({
  striker: 'thornyhead humboldt mako blueshark sculpin tidepoolsculpin cabezon redirishlord rockfish blackrockfish brownrockfish pugetrockfish quillback bocaccio yellowtail canary tiger vermilion lingcod bluelingcod ironjaw wolfeel dogfish pacificcod hake midshipman bass snapper salmonshark',
  runner: 'albacore bluefin thresher swordfish pink coho chum sockeye chinook blackmouth tyee steelhead cutthroat rainbow blueback kingofsalmon sturgeon greensturgeon sevengill soupfin grasscarp carp',
  nibbler: 'grenadier ratfish hagfish lamprey catfish petrale dover arrowtooth showa ogon tancho kumonryu butterfly midnightkoi snowkoi',
}).flatMap(([k, ids]) => ids.split(' ').map((id) => [id, k])));
/** A species' temperament: its own, or Nibbler below Rare and Cautious from Rare up. */
export const temperOf = (it) => TEMPER[it.id] || (it.tier >= 2 ? 'cautious' : 'nibbler');
/** Frenzy fish bite within this many s; nibbles stop NIB_GAP s before the bite, so a hook on one is clearly early. */
const FRENZY_BITE = [0.4, 1.6], NIB_GAP = 0.8;

/** A cast from the deep sea (offshore.js deepSea) waits this many s longer for its bite, after every other modifier but the Deep-Sea Rod's own (roddata.js deep.bite). */
export const DEEP_BITE = 3;

/**
 * Rolls when a catch bites, from its temperament: `at` ms after the cast, test nibbles `nib` (ms after the cast) and
 * the hook window `win` (ms). Rain, dawn and dusk, and a perfect cast shorten the wait; a frenzy fish strikes at once.
 * A cast from the deep sea (`deepSea`) waits DEEP_BITE s more, all of it times the rod's `deep.bite` there; `slow` (a
 * Deep-Sea drop's depth) multiplies the whole wait.
 */
export function bitePlan(it, tags, rand = Math.random, frenzy = false, rod = null, deepSea = false, slow = 1) {
  const k = frenzy ? 'striker' : temperOf(it), T = TEMPERS[k], ms = (s) => Math.round(s * 1000), win = ms(T.win * (rod?.bite?.win ?? 1));
  if (frenzy) return { k, at: ms(FRENZY_BITE[0] + rand() * (FRENZY_BITE[1] - FRENZY_BITE[0])), nib: [], win };
  const z = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const base = clamp(T.wait[0] * Math.exp(T.wait[1] * z), ...T.clamp) * (tags.has('rain') ? 0.85 : 1) * (tags.has('twilight') ? 0.8 : 1) * (tags.has('perfect') ? 0.6 : 1) * (rod?.bite?.wait ?? 1);
  const wait = (deepSea ? (base + DEEP_BITE) * (rod?.deep?.bite ?? 1) : base) * slow;
  const n = T.nib[0] + Math.floor(rand() * (T.nib[1] - T.nib[0] + 1)), room = wait - NIB_GAP - 0.6, nib = [];
  for (const t of Array.from({ length: room > 0 ? n : 0 }, () => 0.6 + rand() * room).sort((a, b) => a - b)) if (!nib.length || t - nib.at(-1) > 0.4) nib.push(t);
  return { k, at: ms(wait), nib: nib.map(ms), win };
}

/** Every catch that can bite at `zone` in `tags`, with its weight. A species with a `band` bites only at that depth band (depth.js) or deeper. */
export function pool(zone, tags, depth = 0) {
  const water = zone.fresh ? 'fresh' : 'sea';
  return LOOT.filter((it) => (it.water === 'both' || it.water === water) && !it.trash && (!it.where || it.where.includes(zone.id)) && (!it.deep || tags.has('perfect') || tags.has('deep')) && (!it.req || it.req.every((t) => tags.has(t))) && (!it.band || depth >= it.band)).map((it) => {
    let w = it.w;
    for (const [tag, m] of Object.entries(it.mod)) if (tags.has(tag)) w *= m;
    return [it, w];
  });
}

/**
 * Cast range: the further out the line lands, the bigger and rarer the fish. `rangeOf` runs from 0 at `from` m to 1 at
 * `to` m. Rare, Epic and Legendary weigh 1 + `tier` × range times as much, junk (1 − `junk` × range) as much, and sizes
 * roll with their exponent times (1 − `size` × range). A perfect cast adds `perfect` on top, which is what's left of its
 * old flat bonus once the range of the starter's perfect cast (`ref` m) is counted, so that cast plays as before; a
 * shorter perfect cast keeps the old flat bonus (BONUS). The server (economy/actions.js cast) counts the rod's own cast:
 * a `reach` past 1 flies further without counting, a missed cast counts no further than the power bar can throw it, and
 * ponds and deep-sea casts count no further than `ref`.
 */
export const RANGE = { from: 20, to: 60, ref: 32, tier: [0, 0, 0.4, 0.7, 1], junk: 1, size: 0.3 };
export const rangeOf = (d) => Math.max(0, Math.min(1, (d - RANGE.from) / (RANGE.to - RANGE.from)));
const REF = rangeOf(RANGE.ref), BONUS = { tier: [1, 1, 1.4, 1.7, 2], junk: 0.5 };
const PERFECT = { tier: BONUS.tier.map((m, t) => m / (1 + RANGE.tier[t] * REF)), junk: BONUS.junk / (1 - RANGE.junk * REF) };

/**
 * Tier weights for a bite. `real` holds the conditions a spot's `hidden` windows are checked against: the server passes
 * its own clock's. `amp` raises the windows' boosts to that power (roddata.js ambush.hidden). `range` is the cast's (rangeOf).
 */
export function tierWeights(zone, tags, real = tags, luck = 0, amp = 1, range = 0) {
  const tw = zone.tiers.slice();
  for (let t = 2; t < 5; t++) tw[t] *= 1 + luck;
  for (const [when, k] of zone.hidden || []) if (when.every((t) => real.has(t))) k.forEach((m, i) => (tw[i] *= m > 1 ? m ** amp : m));
  if (tags.has('night')) { tw[3] *= 1.25; tw[4] *= 1.5; }
  if (tags.has('twilight')) { tw[2] *= 1.25; tw[3] *= 1.25; }
  if (tags.has('rain')) tw[1] *= 1.15;
  for (let t = 2; t < 5; t++) tw[t] *= tags.has('perfect') ? Math.max(BONUS.tier[t], (1 + RANGE.tier[t] * range) * PERFECT.tier[t]) : 1 + RANGE.tier[t] * range;
  return tw;
}

/**
 * Whether a cast keeps Common fish off the line: a perfect cast with a specialty rod (roddata.js), but not the Dredge
 * Rod (`scrap`), which catches no fish. roll() then picks the tier from the others, reweighted; a spot with nothing
 * but Commons bites as before.
 */
export const noCommons = (rod, tags) => !!rod && !rod.scrap && tags.has('perfect');

const pick = (list, rand) => {
  let r = rand() * list.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of list) if (w > 0 && (r -= w) <= 0) return v;
  return list.findLast(([, w]) => w > 0)?.[0];
};

/**
 * Rolls a catch. `real` holds the conditions hidden windows are checked against; `force` (a frenzy's fish) is
 * always the catch and `boost` ({ item, p }, a breach) is the catch with chance p before the normal roll. `luck` (a
 * streak, STREAK) raises the weight of Rare and rarer bites. `rod` (roddata.js) changes junk, sizes, hidden windows and Legendary bites,
 * and `shiny` is the shiny chance (`legend` a Legendary's, `shiny` without it), raised by the sky events live in `real`
 * (eventfish.js skyShiny). `deepSea` (a cast from the deep sea, offshore.js deepSea) rolls no junk; `depth`, the band a
 * Deep-Sea drop reached or another rod's deep-sea band (depth.js), weights the tiers and grows the fish (growAt); only a drop opens the species of its band (pool).
 * `tiers` (a deep-sea frenzy, deepfrenzy.js) multiplies the tier weights. A perfect cast with a specialty rod rolls no
 * Common (noCommons).
 */
export function roll(zone, tags, rand = Math.random, { real = tags, force = null, boost = null, luck = 0, rod = null, range = 0, shiny: odds = SHINY_ODDS, legend = odds, deepSea = false, depth = 0, tiers = null } = {}) {
  const long = tags.has('perfect') && rod?.cast, sky = skyShiny(real), D = tags.has('deep') ? rod?.deep : null;
  const all = pool(zone, tags, D ? depth : 0).map(([it, w]) => [it, D?.game?.includes(it.id) ? w * D.big : w]);
  const treasure = all.filter(([it, w]) => it.kind === 'treasure' && w > 0);
  let list;
  if (rod?.scrap) list = rand() < rod.scrap.treasure && treasure.length ? treasure : all.filter(([it]) => it.kind === 'junk');
  else if (force) list = [[force, 1]];
  else if (boost && rand() < boost.p) list = [[boost.item, 1]];
  else if (rand() < TREASURE_ODDS && treasure.length) list = treasure;
  else if (!deepSea && rand() < zone.junk * (tags.has('rain') ? 1.3 : 1) * (tags.has('perfect') ? Math.min(BONUS.junk, (1 - RANGE.junk * range) * PERFECT.junk) : 1 - RANGE.junk * range) * (long ? long.junk : 1) * (D?.junk ?? 1)) list = all.filter(([it]) => it.kind === 'junk');
  else {
    const tw = tierWeights(zone, tags, real, luck, rod?.ambush?.hidden ?? 1, range);
    if (rod?.legend) tw[4] *= rod.legend;
    D?.tiers?.forEach((m, t) => (tw[t] *= m));
    if (depth && (D || deepSea)) tiersAt(depth).forEach((m, t) => (tw[t] *= m));
    tiers?.forEach((m, t) => (tw[t] *= m));
    const bites = all.filter(([it]) => it.kind !== 'junk' && it.kind !== 'treasure');
    const open = tw.map((w, t) => [t, bites.some(([it, iw]) => it.tier === t && iw > 0) ? w : 0]);
    if (noCommons(rod, tags) && open.some(([t, w]) => t > 0 && w > 0)) open[0][1] = 0;
    const tier = pick(open, rand);
    list = bites.filter(([it]) => it.tier === tier);
  }
  const it = pick(list, rand);
  const small = rod?.ambush && it.tier <= 1 && (it.kind === 'fish' || it.kind === 'crab');
  const deep = rod?.deep && (it.kind === 'fish' || it.kind === 'crab');
  const rolled = Math.pow(rand(), (long ? long.size : small ? rod.ambush.small : deep ? rod.deep.size : SIZE_ROLL) * (1 - RANGE.size * range)) * (deep ? rod.deep.over : 1);
  const grows = depth && (deep || (deepSea && (it.kind === 'fish' || it.kind === 'crab')));
  const size = grows ? growAt(depth, rolled, rand(), deep ? rod.deep.over : 1, deep ? rod.deep.cap : REACH_CAP) : rolled, kg = kgOf(it, size);
  const shiny = !!it.shiny && rand() < (it.tier === 4 ? legend : odds) * sky;
  return { item: it, kg, cm: lengthOf(it, kg), size, shiny, diff: Math.min(1, it.diff + (it.kind === 'fish' ? size * 0.12 : 0)) };
}

const kgOf = (it, size) => {
  const [lo, hi] = it.kg, raw = lo + (hi - lo) * size;
  return raw < 0.1 ? Math.round(raw * 1000) / 1000 : Math.round(raw * 10) / 10;
};

/**
 * The ambush ladder: after a won fight, a bigger predator that can bite at the spot right now may take the catch, and
 * a second fight starts `beat` ms later. A Common or Uncommon catch is taken with chance `p`, by an Epic predator
 * (PREDATORS) with chance `epic` and a Legendary otherwise; a Rare or Epic one only by a Legendary, with chance `p`; a
 * Legendary only by a Fabled (fabled.js). Never in a player's first `after` catches. A rod's `ambush` (roddata.js)
 * sets its own `p` and `epic`.
 */
export const AMBUSH = { p: 0.01, after: 10, beat: 1600, epic: 0.5 };

/** The Epic fish that ambush: the hunters among them, not the koi, rays or bottom grazers. */
export const PREDATORS = new Set(['lingcod', 'bluelingcod', 'chinook', 'halibut', 'yelloweye', 'sablefish', 'tiger', 'vermilion', 'sevengill', 'soupfin', 'albacore', 'blueshark']);

/** The trash ambush: a won junk catch is taken by the Bin Eel (never in a pool, never by treasure) with chance `p`, in the same player-catch window as AMBUSH. */
export const TRASH_AMBUSH = { p: 0.02 };

/** The spot's fish of `tier` that could take a hooked fish in `tags`, with their weights: its Legendaries (no junk or treasure), or its Epic PREDATORS. */
export const ambushers = (zone, tags, tier = 4) => pool(zone, tags).filter(([it, w]) => it.tier === tier && it.kind !== 'junk' && it.kind !== 'treasure' && (tier === 4 || PREDATORS.has(it.id)) && w > 0);

/**
 * Rolls whether a predator ambushes the hooked `it` once it is won, for a player with `caught` catches in their
 * notebook: { id, kg, shiny } of the Epic or Legendary, or null. `p` is the chance and `epic` the Epic share of
 * ambushes on Common and Uncommon catches (a Predator rig raises both), and `shiny` the
 * ambusher's shiny chance (the cast's streak odds, economy/actions.js shinyOdds; `legend` a Legendary's). `force` skips
 * the chance and the first-catches rule (dev only).
 */
export function ambushOf(zone, tags, it, caught, rand = Math.random, force = false, p = AMBUSH.p, epic = AMBUSH.epic, shiny = SHINY_ODDS, legend = shiny) {
  if (it?.kind === 'junk') {
    if (!force && (caught < AMBUSH.after || !(rand() < TRASH_AMBUSH.p))) return null;
    const x = LOOT.find((l) => l.trash);
    return { id: x.id, kg: kgOf(x, Math.pow(rand(), 1.7)), shiny: !!x.shiny && rand() < SHINY_ODDS };
  }
  if (!it || it.kind === 'treasure' || it.tier > 3) return null;
  if (!force && (caught < AMBUSH.after || !(rand() < p))) return null;
  const list = ambushers(zone, tags, it.tier <= 1 && rand() < epic ? 3 : 4);
  if (!list.length) return null;
  const x = pick(list, rand), kg = kgOf(x, Math.pow(rand(), 1.7));
  return { id: x.id, kg, shiny: !!x.shiny && rand() < (x.tier === 4 ? legend : shiny) };
}

/** A catch rolled elsewhere (the server's roll) in the shape roll() returns. */
export function catchOf(id, kg, shiny = false) {
  const it = BY_ID[id];
  if (!it) return null;
  const [lo, hi] = it.kg, size = hi > lo ? Math.max(0, Math.min(1, (kg - lo) / (hi - lo))) : 0.5;
  return { item: it, kg, cm: lengthOf(it, kg), size, shiny: !!shiny && !!it.shiny, diff: Math.min(1, it.diff + (it.kind === 'fish' ? size * 0.12 : 0)) };
}

/** Whether a catch can hold a spot's records (fishing signboards): anything alive, so no junk or treasure. */
export const recordable = (it) => !!it && it.kind !== 'junk' && it.kind !== 'treasure';

/** How rare a catch is, for a spot's rarest record: its tier, then a shiny, then how seldom the species bites within its tier (its weight `w`). */
export const rarityOf = (it, shiny = false) => it.tier * 100 + (shiny ? 50 : 0) + 10 / Math.max(1, it.w);

/** Conditions a notebook entry learns about a species. */
export const LEARN = ['day', 'night', 'twilight', 'rain', 'fog', 'snow', 'lowTide', 'highTide', 'spring', 'summer', 'fall', 'winter', 'sand', 'rock', 'perfect', ...SKY_TAGS];

/** Excellent catches of one species that master it (the second star), which unlocks its rod finish. */
export const MASTERY = 5;
/** A notebook entry's mastery stars: one for the first Excellent catch, two at MASTERY. */
export const starsOf = (e) => (e?.x >= MASTERY ? 2 : e?.x ? 1 : 0);

/**
 * Adds a catch to a fish notebook ({ v, total, species }) in place, with its grade `g` (gradeOf). Returns whether it
 * was a first or a record.
 */
export function recordCatch(book, c, at, tags, now, g = 0) {
  const prev = book.species[c.id];
  const e = prev || { n: 0, s: 0, kg: 0, cm: null, first: now, at };
  const prevKg = prev ? e.kg : null;
  e.n++;
  if (c.shiny) e.s++;
  if (tags.includes('perfect')) e.p = (e.p || 0) + 1;
  if (g > (e.g || 0)) e.g = g;
  if (g === 3) e.x = (e.x || 0) + 1;
  e.w = [...new Set([...(e.w || (e.at ? [e.at] : [])), at])].slice(0, 40);
  e.c = [...new Set([...(e.c || []), ...LEARN.filter((t) => tags.includes(t))])];
  if (c.kg > e.kg) e.kg = c.kg;
  const cm = lengthOf(BY_ID[c.id], c.kg);
  if (cm && cm > (e.cm || 0)) e.cm = cm;
  book.species[c.id] = e;
  book.total++;
  return { first: !prev, record: !!prev && c.kg > prevKg, prevKg };
}

/** Whether a lost catch may be named: its species is in the fishbook `book`, or it breached (`seen`) during the fight. */
export const namedLoss = (book, id, seen) => !!seen || Object.hasOwn(book?.species ?? {}, id);

export function lengthOf(it, kg) {
  if (!it.cm) return null;
  const [lo, hi] = it.kg, [a, b] = it.cm;
  const u = hi > lo ? (Math.cbrt(kg) - Math.cbrt(lo)) / (Math.cbrt(hi) - Math.cbrt(lo)) : 0.5;
  return Math.round(a + (b - a) * Math.max(0, Math.min(1, u)));
}

export function fmtKg(kg) {
  return kg < 0.1 ? Math.round(kg * 1000) + ' g' : kg >= 1000 ? (kg / 1000).toFixed(1) + ' t' : kg.toFixed(1) + ' kg';
}

export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIGHT = [
  { gain: 0.34, loss: 0.13, speed: 0.2, turn: 0.1 },
  { gain: 0.27, loss: 0.14, speed: 0.28, turn: 0.4 },
  { gain: 0.26, loss: 0.14, speed: 0.32, turn: 0.45, runs: [5, 8], stamina: 0.5 },
  { gain: 0.25, loss: 0.11, speed: 0.32, turn: 0.45, runs: [3.5, 6], stamina: 1 },
  { gain: 0.46, loss: 0.09, speed: 0.3, turn: 0.5, runs: [3, 5], stamina: 1, phases: 3 },
];
export const PHASES = ['', 'Hooked', 'Breaching', 'Final pull'];
const WARN = 0.7;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const gainOf = (F, d, stamina, final) => F.gain * (1 - d * 0.3) * (F.stamina ? 1 - F.stamina * 0.45 * stamina : 1) * (final ? 1.2 : 1);

/** Where the catch bar starts on a line hooked with a full hot hand (tackle.js fullHand, the server's line.hh): the first round or stage only. */
export const HOT_START = 0.5;

/** Where a fight's catch bar starts for tier `tier`, `hot` with a full hot hand. */
export const startOf = (tier, hot = false) => (hot ? HOT_START : tier >= 3 ? 0.4 : 0.33);

/**
 * A fight for catch `c`. `rod` (roddata.js) shapes it: `fast` marks a hook quick enough for the rod's headstart,
 * `ambush` a Legendary that took the first catch, `hot` a full hot hand at the bite (its first round starts at HOT_START)
 * and `depth` the band a Deep-Sea drop reached, which slows the catch bar (depth.js paceAt).
 * `hs` is what a full hand adds to the start, so a client can settle it with the server's word (fishing.js).
 */
export function newFight(c, rand = Math.random, { rod = null, fast = false, ambush = false, hot = false, depth = 0 } = {}) {
  const it = c.item, tier = it.kind === 'junk' ? 0 : it.tier, F = FIGHT[tier], R = rod?.fight || null, A = ambush ? rod?.ambush : null, runs = A?.runs ?? 1, head = fast && rod?.fast;
  const bar = tier === 4 && R?.trophyBar ? R.trophyBar : R?.bar ?? 1;
  return { tier, d: tier >= 3 ? c.diff * 0.75 : c.diff, kind: it.kind, F, R, pace: paceOf(rod, tier) * paceAt(depth), runs, zoneH: ((it.kind === 'junk' ? 0.4 : 0.36) - 0.1 * c.diff) * bar, zone: 0, zv: 0, fish: 0.25, fv: 0, target: 0.5, next: 0.4, prog: startOf(tier, hot) + (head ? head.prog : R?.start ?? 0), hot: !!hot, hs: HOT_START - startOf(tier), tension: A?.tension ?? 0, stamina: 1 - (head ? head.stamina : 0), run: 0, runIn: F.runs ? (F.runs[0] + rand() * (F.runs[1] - F.runs[0])) * runs : Infinity, phase: F.phases ? 1 : 0, warn: false, inside: false, red: false, t: 0 };
}

/** Moves the catch bar: holding lifts it, letting go drops it, and it bounces off the bottom. */
export function moveZone(m, dt, hold) {
  m.zv += (hold ? 2.8 : -2.3) * dt;
  m.zone += m.zv * dt;
  if (m.zone < 0) { m.zone = 0; m.zv = m.zv < -0.5 ? -m.zv * 0.3 : 0; }
  if (m.zone > 1 - m.zoneH) { m.zone = 1 - m.zoneH; m.zv = Math.min(0, m.zv); }
}

/** Moves the fish on the bar: it darts and drifts, swims up hard on a run (`burst` times as fast) and slows as it tires. */
export function moveFish(m, dt, rand, ev, burst) {
  const F = m.F;
  m.next -= dt;
  if (m.run > 0) m.target = 0.98;
  else if (m.next <= 0) {
    const dart = rand() < F.turn * (0.5 + m.d);
    m.target = dart ? (m.fish > 0.5 ? 0.04 + rand() * 0.3 : 0.66 + rand() * 0.3) : clamp(m.fish + (rand() - 0.5) * 0.45, 0.04, 0.96);
    m.next = (m.kind === 'crab' ? 0.35 : 0.6) + rand() * (1.7 - m.d);
    if (dart && m.tier >= 1) ev.push('turn');
  }
  const tired = F.stamina ? 0.7 + 0.4 * m.stamina : 1;
  const base = m.kind === 'junk' ? 0.1 : m.kind === 'crab' && m.next < 0.25 && m.run <= 0 ? 0 : (F.speed + m.d * 0.25) * tired;
  const speed = m.run > 0 ? base * burst : base;
  const want = clamp((m.target - m.fish) * (3 + m.d * 4), -speed, speed);
  m.fv += (want - m.fv) * (1 - Math.exp(-(4 + m.d * 6 + (m.run > 0 ? 8 : 0)) * dt));
  m.fish = clamp(m.fish + m.fv * dt, 0.02, 0.98);
  m.inside = m.fish >= m.zone && m.fish <= m.zone + m.zoneH;
}

export function stepFight(m, dt, hold, rand = Math.random) {
  const F = m.F, R = m.R, rise = R?.rise ?? 1, drain = R?.drain ?? 1, ev = [];
  m.t += dt;
  moveZone(m, dt, hold);
  const breaching = m.phase === 2;
  if (F.runs) {
    if (m.run > 0) {
      m.run -= dt;
      m.tension += hold ? dt * (breaching ? 2.4 : 1.25 + 0.2 * m.tier) * rise : -dt * 1.6 * drain;
      if (hold) m.pulled = true;
      if (m.run <= 0) {
        m.run = 0;
        if (breaching && !m.pulled) {
          m.prog = Math.min(0.999, m.prog + 0.14);
          ev.push('clean');
        } else if (R?.ease && !breaching && !m.pulled && !m.eased) {
          m.prog = Math.min(0.999, m.prog + R.ease);
          m.eased = true;
        }
        m.runIn = breaching ? 2.4 + rand() * 1.6 : (F.runs[0] + rand() * (F.runs[1] - F.runs[0])) * m.runs;
        m.target = clamp(m.fish + (rand() - 0.5) * 0.4, 0.1, 0.9);
        m.next = 0.6;
        ev.push('calm');
      }
    } else {
      m.tension -= R?.red && hold ? 0 : dt * 0.9 * drain;
      m.runIn -= dt;
      if (m.runIn < WARN && m.runIn + dt >= WARN) ev.push('warn');
      if (m.runIn <= 0) {
        m.run = breaching ? 0.85 : 0.9 + rand() * 0.5 + m.tier * 0.15;
        m.pulled = false;
        if (breaching) m.seen = true;
        ev.push(breaching ? 'breach' : 'run');
      }
    }
    m.tension = clamp(m.tension, 0, 1);
    if (m.tension >= 1) {
      m.result = 'snap';
      return ev;
    }
  }
  m.warn = m.run <= 0 && m.runIn < WARN;
  moveFish(m, dt, rand, ev, breaching ? 3 : 2.2);
  m.red = !!R?.red && m.run <= 0 && m.tension >= R.red[0] && m.tension < R.red[1];
  if (F.stamina) m.stamina = clamp(m.stamina + ((m.inside ? -0.2 : 0.04) - (m.red ? R.burn : 0)) * dt, 0, 1);
  const final = m.phase === 3;
  if (R?.charge && !m.spent && !m.ready) {
    m.chain = m.inside && m.tension < 0.85 ? (m.chain ?? 0) + dt : 0;
    m.ready = m.chain >= R.charge;
  }
  let gain = gainOf(F, m.d, m.stamina, final) * (m.red ? R.gain : 1) * m.pace;
  if (m.burst > 0) {
    gain *= 1 + R.burst * Math.min(1, m.burst / dt);
    m.burst = Math.max(0, m.burst - dt);
  }
  const loss = (F.loss + m.d * 0.06) * (final ? 1.15 : 1) * (R?.loss ?? 1);
  if (m.run <= 0) m.prog = clamp(m.prog + (m.inside ? gain : -loss) * dt, 0, 1);
  if (m.prog <= 0) {
    m.result = 'lost';
    return ev;
  }
  if (m.prog >= 1) {
    if (!F.phases || m.phase >= F.phases) {
      m.result = 'won';
      return ev;
    }
    m.phase++;
    m.prog = 0.55;
    m.stamina = m.phase === 3 ? 0.5 : 0.85;
    m.run = 0;
    m.runIn = m.phase === 2 ? 1.2 : 2.5;
    m.tension *= 0.5;
    if (m.phase === 3) m.zoneH *= 0.82;
    ev.push('phase');
  }
  return ev;
}

/** The time an expert takes to land a catch, in s: the bar filled with the fish inside it the whole way, before runs; `hot` with a full hot hand's head start on the first round. */
export function parOf(c, hot = false) {
  const it = c.item, tier = it.kind === 'junk' ? 0 : it.tier, F = FIGHT[tier], d = tier >= 3 ? c.diff * 0.75 : c.diff, dt = 1 / 30;
  let t = 0, prog = startOf(tier, hot), stamina = 1, phase = F.phases ? 1 : 0;
  for (; t < 120; t += dt) {
    prog += gainOf(F, d, stamina, phase === 3) * dt;
    if (F.stamina) stamina = Math.max(0, stamina - 0.2 * dt);
    if (prog < 1) continue;
    if (!F.phases || phase >= F.phases) break;
    phase++;
    prog = 0.55;
    stamina = phase === 3 ? 0.5 : 0.85;
  }
  return t;
}

/** A graded catch's grade names, by its `q`; economy/prices.js GRADE_PAY prices each. */
export const GRADES = ['', 'Nice', 'Great', 'Excellent'];

/**
 * How catches are graded, by tier: `hook` the reaction (s) that still scores full marks (a person's, over the network),
 * `fight` the share of the fight inside the bar that does (rarer fish fight harder and leave slack, so this drops
 * faster than they do), `par` the reel time over par that does and `slow` the reel time over par that scores nothing
 * (Rare and up run, Legendaries breach too, and parOf leaves both out). `at` is the [score, lowest part] each grade
 * needs. Tuned with tools/fishsim.mjs so competent play lands Great at every tier (docs/FISHING-BALANCE.md).
 */
export const GRADE = { hook: [0.25, 0.24, 0.23, 0.22, 0.21, 0.21], fight: [0.98, 0.97, 0.88, 0.8, 0.56, 0.8], par: [1.08, 1.06, 1.45, 2.2, 3.4, 1.6], slow: [2, 2, 3.1, 4.2, 6.4, 2], snap: 0.15, slack: 0.06, miss: 0.12, at: [[0.65, 0.3], [0.85, 0.6], [0.96, 0.9]] };

/**
 * Grades a landed catch: 0 (none), Nice, Great or Excellent. `hook` is the time from the bite to the hook (s) in a
 * window `win` (s), `fight` the share of the fight (runs aside) the fish spent inside the bar, `snaps` the times the
 * line nearly snapped, `slack` the long stretches the fish spent outside the bar, `reel` the time from the hook
 * to landing (s), `miss` a Fabled's missed signature moves (a coil left wound) and `par` the catch's par when it
 * isn't parOf's (a Fabled's, fabled.js fabledPar). Junk and treasure aren't graded.
 */
export function gradeOf(c, q) {
  return gradeParts(c, q)?.g ?? 0;
}

/**
 * gradeOf's working: the hook `h`, fight `f` and reel `r` parts (0-1), the weighted score `s` and the grade `g`, or null
 * for a catch that isn't graded. server/fishstats.js keeps them per land.
 */
export function gradeParts(c, { hook, win, fight, snaps = 0, slack = 0, miss = 0, reel, par = parOf(c) }) {
  const it = c.item;
  if (it.kind === 'junk' || it.kind === 'treasure' || !(win > 0)) return null;
  const t = it.tier, G = GRADE;
  const h = clamp((win - hook) / Math.max(0.05, win - G.hook[t]), 0, 1);
  const f = clamp(fight / G.fight[t] - G.snap * snaps - G.slack * slack - G.miss * miss, 0, 1);
  const r = clamp((G.slow[t] - reel / par) / (G.slow[t] - G.par[t]), 0, 1);
  const s = 0.3 * h + 0.4 * f + 0.3 * r, lo = Math.min(h, f, r);
  return { h, f, r, s, g: G.at.findLastIndex(([need, floor]) => s >= need && lo >= floor) + 1 };
}
