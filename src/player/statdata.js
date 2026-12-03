// Clothing stats: what each worn piece rolls, the set bonuses of each theme and the signature of its legendary
// outfits. Pure data: economy/gear.js rolls and adds them up, the server applies them (economy/actions.js) and the
// UI only shows them. Income stats are percent on a payment and share one cap per activity; timing stats change
// bites and the hook window. Nothing here touches box odds, box prices or fishing tier odds.

/** Total income bonus gear can add to one payment, per activity, in percent. */
export const INCOME_CAP = 20;

/** Earn sources gear never touches: timed runs and paintball (races and time trials pay nothing through the economy). */
export const STAT_FREE = ['stormwall', 'trail6', 'paintball', 'pvp'];

/**
 * Stats: label, unit, Common roll range, and for income stats the activity whose cap they share and what they pay
 * on (item categories from economy/prices.js, or the act). `max` caps the worn total of a timing stat.
 */
export const STATS = {
  fishSell: { name: 'Fish sale', unit: '%', range: [0.5, 1.5], act: 'fishing', cats: ['fish', 'shellfish'] },
  findSell: { name: 'Junk and treasure sale', unit: '%', range: [0.6, 1.8], act: 'fishing', cats: ['junk', 'treasure'] },
  cropSell: { name: 'Produce sale', unit: '%', range: [0.5, 1.5], act: 'farm', cats: ['produce', 'flowers', 'basket'] },
  orderPay: { name: 'Order pay', unit: '%', range: [0.6, 1.8], act: 'farm', on: 'order' },
  fungiSell: { name: 'Mushroom sale', unit: '%', range: [0.5, 1.5], act: 'foraging', cats: ['fungi'] },
  gamePay: { name: 'Game payouts', unit: '%', range: [0.5, 1.5], act: 'games', on: 'earn' },
  biteWait: { name: 'Bite wait', unit: '%', range: [1, 2.5], neg: true, max: 30 },
  hookWindow: { name: 'Hook window', unit: 'ms', range: [10, 30], max: 200 },
};

/** The stats each slot can roll. A legendary outfit rolls from the slots it fills. */
export const SLOT_POOL = {
  top: ['fishSell', 'cropSell', 'fungiSell', 'findSell', 'gamePay'],
  bottom: ['fishSell', 'cropSell', 'fungiSell', 'orderPay'],
  shoes: ['hookWindow', 'fungiSell', 'gamePay', 'orderPay'],
  head: ['biteWait', 'orderPay', 'findSell', 'gamePay'],
  eyes: ['hookWindow', 'findSell', 'fungiSell'],
  bag: ['orderPay', 'cropSell', 'fungiSell', 'fishSell'],
  acc: ['hookWindow', 'biteWait', 'gamePay', 'findSell'],
};

/** Stats a band rolls per piece (Common to Legendary) and how far it stretches the roll range. */
export const BAND_STATS = [1, 1, 2, 2, 3, 6];
export const BAND_SCALE = [1, 1.2, 1.45, 1.75, 2.1, 2.6];
/** Roll quality: this share of each roll comes from the piece's wear (Pristine best), the rest from its own seed. */
export const QUALITY_SHARE = 0.6;
/** A set stat weighs this much more than an off-theme one when a piece of that set picks its stats. */
export const SET_WEIGHT = 3;

/**
 * Set bonuses per theme. `stats` are the theme's own stats. `two`: 2 worn pieces of Uncommon or better add a stat.
 * `four`: 4 worn pieces of Rare or better add a modifier. `sig`: a legendary outfit worn alone has both bonuses
 * and this signature. Modifier fields: snaps (near-snaps forgiven when grading), seed (chance a harvest returns its
 * seed), rain (hours rain-only mushrooms stay pickable after rain), glut (shop glut half-life multiplier), big (percent
 * for top-size catches at the beach), fresh ([percent, minutes] for fresh fish and produce at the chef), ride (free
 * scooter rides: 'hour' for one an hour, 'all'), reel (no wind-in hold after a cast), bite (percent sooner bites).
 */
export const SETS = {
  tidewater: { stats: ['fishSell', 'biteWait', 'hookWindow'], two: ['fishSell', 3], four: { id: 'steady', name: 'Steady hands', text: 'One near-snap per fight is forgiven', snaps: 1 }, sig: { id: 'quickbite', name: 'Quick bite', text: 'Bites come 15% sooner', bite: 15 } },
  harvest: { stats: ['cropSell', 'orderPay'], two: ['cropSell', 3], four: { id: 'seedback', name: 'Seed saver', text: '1 in 4 harvests returns the seed', seed: 0.25 }, sig: { id: 'seedall', name: 'Green thumb', text: 'Every harvest returns the seed', seed: 1 } },
  understory: { stats: ['fungiSell'], two: ['fungiSell', 3], four: { id: 'linger', name: 'Damp ground', text: 'Rain-only mushrooms stay 1 h longer', rain: 1 }, sig: { id: 'linger2', name: 'Mycelial', text: 'Rain-only mushrooms stay 2 h longer', rain: 2 } },
  curio: { stats: ['findSell'], two: ['findSell', 4], four: { id: 'haggle', name: 'Haggler', text: 'Shops forget your sales 30% faster', glut: 0.7 }, sig: { id: 'haggle2', name: 'Regular', text: 'Shops forget your sales twice as fast', glut: 0.5 } },
  tideline: { stats: ['findSell', 'hookWindow'], two: ['hookWindow', 40], four: { id: 'trophy', name: 'Trophy', text: 'Top-size catches sell 10% more at the beach', big: 10 }, sig: { id: 'reel', name: 'Quick reel', text: 'No wait to recast', reel: true } },
  kitchen: { stats: ['orderPay', 'fishSell', 'cropSell'], two: ['orderPay', 4], four: { id: 'fresh', name: 'Fresh catch', text: 'Fish and produce under 10 min old sell 12% more to the chef', fresh: [12, 10] }, sig: { id: 'fresh2', name: 'Head chef', text: 'Fish and produce under 30 min old sell 12% more to the chef', fresh: [12, 30] } },
  thunderbird: { stats: ['gamePay'], two: ['gamePay', 3], four: { id: 'pass', name: 'Bus pass', text: 'One free scooter ride an hour', ride: 'hour' }, sig: { id: 'pass2', name: 'Campus pass', text: 'Scooter rides are free', ride: 'all' } },
};

/** Bands that count toward a set: 2-piece from Uncommon, 4-piece from Rare. */
export const SET_FROM = { two: 1, four: 2 };
