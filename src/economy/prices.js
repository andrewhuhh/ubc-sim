import { LOOT, GRADES } from '../activities/fishing/fishloot.js';
import { FABLED } from '../activities/fishing/fableddata.js';
import { EVENT_FISH } from '../activities/fishing/eventfish.js';
import { CROPS, TIERS as TIERS_LABEL } from '../activities/farm/farmloot.js';
import { FUNGI } from '../activities/foraging/fungiloot.js';
import { PRODUCE } from '../activities/farm/farmproduce.js';
import { BOXES, INTRO, PIECE } from '../player/cosmeticdata.js';
import { PHOTO_RATE } from '../activities/fishing/photodata.js';
import { RODS } from '../activities/fishing/roddata.js';
import { HOUR } from '../core/realtime.js';
import { UNIT, UNITS, RESIDENCE } from '../activities/residences/homedata.js';
import { AWARDS } from '../activities/events/eventdata.js';
import { money } from './format.js';

export const CATEGORIES = { fish: 'Fish', shellfish: 'Shellfish', junk: 'Junk', treasure: 'Treasure', produce: 'Produce', flowers: 'Flowers', basket: 'Farm baskets', fungi: 'Mushrooms', seeds: 'Seeds', boxes: 'Boxes', photos: 'Fish photos', trophies: 'Trophies', keys: 'Keys', awards: 'Event awards' };

/**
 * Backpack room: `base` slots, and upgrades bought at the Bookstore (`shop`) add `step` each up to `max`. The first
 * costs `price` cents and each one after costs `rise` more. The save is one JSON blob, which caps `max`.
 */
export const BAG = { base: 500, step: 50, max: 2000, price: 5000, rise: 5000, shop: 'bookstore' };
/** Upgrades a backpack can take. */
export const BAG_UPS = (BAG.max - BAG.base) / BAG.step;
/** A backpack's room: its base plus its upgrades (`up`, saved with it). */
export const bagCap = (bag) => BAG.base + BAG.step * Math.max(0, Math.min(BAG_UPS, Math.floor(bag?.up) || 0));
/** What the next upgrade costs a backpack that has `up` of them, in cents (null once it is full size). */
export const bagPrice = (up = 0) => (up < BAG_UPS ? BAG.price + BAG.rise * up : null);

/** Categories no shop buys back on purpose: boxes are only opened, and a residence key and an event award are bound to their holder. */
export const KEPT = new Set(['boxes', 'keys', 'awards']);
/** Kinds bound to the account: worth nothing, never sold, dropped, stowed or handed in (economy/actions.js). */
export const BOUND = new Set(['key', 'award', 'accountpoint']);

const FISH_TIER = [1.5, 4, 10, 25, 80];
const GARDEN_TIER = [22, 44, 75, 125];
const FUNGI_TIER = [3.5, 9.5, 28, 210];
const SEED_TIER = [0.1, 0.25, 1, 4];
const POINT = 0.08, SHINY = 10, DEEP = 1.4, BASKET = 1.2;
/** A Fabled's trophy mount is worth this share of its bounty (fableddata.js), by size and grade like a catch. */
const MOUNT = 0.6;
/** What landing a Fabled pays (it is released), in cents: its bounty, plus a fifth more per grade. */
export const fabledBounty = (id, g = 0) => Math.round((FABLED.find((f) => f.id === id)?.bounty ?? 0) * (1 + 0.2 * g) * 100);
/** A graded catch's grade (fishloot.js GRADES: Nice, Great, Excellent) multiplies its value. */
export const GRADE_PAY = [1, 1.05, 1.15, 1.3];
/** A grade's sale bonus, such as '+15%', or '' for none. */
export const gradeBonus = (q) => (GRADE_PAY[q] > 1 ? '+' + Math.round((GRADE_PAY[q] - 1) * 100) + '%' : '');

/**
 * Bus fare at a waypoint stop (world/busstops.js), in cents, and the real time the pass it buys lasts: rides on a live
 * pass are free. The fare goes through economy/gear.js fareOf, so a fit's fare discount applies; boxes' intro prices don't.
 */
export const FARE = { cents: 250, pass: 2 * HOUR };

/**
 * A fished Compass card (`catch:compass`) holds a stored balance `bal` in cents, `load` when it's caught. A fare
 * draws from a card that covers it before the wallet, and a card sells for what is left on it.
 */
export const COMPASS = { id: 'compass', load: 315 };
/**
 * Posters (server/posters.js): every account starts with `start` blank posters and buys more at the Bookstore cart
 * (`shop`) for `cents` each, holding at most `max`. Pinning one spends it; taking it down gives nothing back.
 */
export const POSTER = { cents: 400, start: 2, max: 20, shop: 'bookstore' };
/**
 * UBC merch at the UBC Bookstore, in cents by item id: each is bought once (the `buy` act, economy/actions.js) and kept
 * in the wallet's `owned`.
 */
export const MERCH = { cap: 1200, toque: 1000, scarf: 1400, hoodie: 3000 };
/**
 * Counter shifts (activities/venues/shift.js): what each menu item costs the customer, in cents by venue and item id
 * (the tip is a share of the order), and the wage paid per order served.
 */
export const MENU = {
  bluechip: { chip: 275, donut: 300, latte: 525 },
  dabao: { hargow: 725, bao: 425, boba: 650 },
};
export const WAGE = 50;
/**
 * Big Way Hot Pot (activities/venues/bigwaydata.js, hotpot.js): a bowl costs `per100` cents per 100 g, at least `min`
 * grams, and each tongful weighs its ingredient's average give or take up to `vary` of it. Guess the Pot, the chain's own
 * promotion: a price called before the scale shows it, within `guess[k][0]` cents, takes `guess[k][1]` off that bill. It
 * only ever cuts what the bowl costs, so there is nothing to earn from it.
 */
export const HOTPOT = { per100: 389, min: 225, vary: 0.12, guess: [[10, 1], [20, 0.2], [30, 0.1]] };
export const bowlPrice = (g) => Math.round((g * HOTPOT.per100) / 100);
/** The share taken off a bill of `price` cents for a called `guess` (null for none). */
export const guessOff = (price, guess) => (guess == null ? 0 : HOTPOT.guess.find(([w]) => Math.abs(price - guess) <= w)?.[1] ?? 0);
/**
 * Courier jobs (activities/courier/courierdata.js, server/courier.js), in cents: a tier pays `base` plus `perKm` of the
 * straight-line distance. On time adds a tip the server rolls up to `tip` of that; late pays `late` of it and no tip.
 * The first `full` jobs of a Vancouver day pay in full, the rest up to `max` pay `after` of it; PAYOUTS.courier meters it.
 */
export const COURIER = { near: { base: 250, perKm: 300 }, mid: { base: 400, perKm: 400 }, far: { base: 700, perKm: 450 }, tip: 0.3, late: 0.5, full: 15, max: 30, after: 0.5 };
/**
 * Stable route fares for quoted jobs (server/courier.js, COURIER_QUOTES; the stable-fares test with M1 longer fares: a
 * tier missing here keeps COURIER's listed pay, meter and limits): a tier's on-time fare is `base` plus `perKm` of the straight-line distance, fixed by the route, never by the meter while it funds it. The first
 * `full` jobs of a Vancouver day across linked accounts pay it in full, the rest up to `max` pay `after` of it; the
 * tip ceiling and late share stay COURIER's. PAYOUTS.courierq meters them. With the gate off COURIER's terms apply.
 */
export const COURIER_FARES = { near: { base: 1400, perKm: 400 }, mid: { base: 1600, perKm: 300 }, far: { base: 2000, perKm: 300 }, full: 30, max: 40, after: 0.5 };
/** Speed pay on a quoted job (server/courier.js, COURIER_QUOTES): a Gold or Silver medal adds this share of the on-time fare. */
export const COURIER_SPEED = { gold: 0.2, silver: 0.1 };
/**
 * The weekly check-in (economy/checkin.js, server/checkin.js): what each visit of a Vancouver Sunday-to-Saturday week pays,
 * in order. `c` is cents into the wallet from the server-only PAYOUTS.checkin, `box` a box tier (player/boxdata.js TIERS
 * key) put in the backpack in a random seller's theme. The fifth visit is the week's best.
 */
export const CHECKIN = [{ c: 500 }, { box: 'cloth' }, { c: 1000 }, { box: 'style' }, { box: 'reserve', c: 2000 }, { c: 1000 }, { box: 'style' }];
export const courierPay = (tier, dist) => (COURIER[tier] ? Math.round(COURIER[tier].base + (COURIER[tier].perKm * dist) / 1000) : 0);
export const courierFare = (tier, dist) => (COURIER_FARES[tier] ? Math.round(COURIER_FARES[tier].base + (COURIER_FARES[tier].perKm * dist) / 1000) : 0);

export const isCompass = (e) => e?.k === 'catch' && e.id === COMPASS.id;
export const cardBalance = (e) => (Number.isInteger(e?.bal) ? Math.max(0, Math.min(COMPASS.load, e.bal)) : COMPASS.load);

/**
 * Residences (activities/residences/homedata.js): a rented unit's rent per real week in cents, prepaid at most
 * `ahead` weeks past now; a bought unit's price, and the share of it the leasing office pays to buy it back; repainting a unit's walls.
 * Rooms follow UBC's room-only rates per month (Winter Session over 8 months, year-round over 12), scaled so a Totem Park
 * single ($7,935 a Winter Session) is $45 a week; Brock stays the premium studio.
 */
export const HOME = {
  week: 7 * 24 * HOUR, ahead: 4, resale: 0.8, paint: 2000,
  rent: { totem: 4500, hemlesem: 5100, vanier: 4500, vaniershared: 3600, orchard: 5500, orchardshared: 4700, gage: 5000, fairview: 4600, ponderosa: 6500, saltwater: 7100, brock: 14000 },
  buy: { wesbrook: 650000 },
};
/** Rent for `weeks` of a rented unit, in cents (null for a unit that isn't rented). */
export const rentOf = (unit, weeks = 1) => (UNIT[unit]?.deal === 'rent' && HOME.rent[unit] ? HOME.rent[unit] * weeks : null);
/** What a bought unit costs, in cents (null for a unit that isn't sold). */
export const homePrice = (unit) => (UNIT[unit]?.deal === 'buy' && HOME.buy[unit] ? HOME.buy[unit] : null);
/** What the leasing office pays to buy a unit back, in cents. */
export const homeResale = (unit) => Math.round((homePrice(unit) || 0) * HOME.resale);

/**
 * Decor (activities/residences/decordata.js), in cents: a few dollars for a poster or string lights, up to the TV and stand at
 * $120, set against rent of $36 to $140 a week. Bought from the phone's Decor app; it isn't a backpack item and doesn't resell.
 */
export const DECOR = {
  rug: 2400, runner: 1200, plant: 1400, floorlamp: 2800, bookshelf: 5500, beanbag: 3500, desklamp: 900, poster: 500, art: 1500,
  fridge: 9000, tv: 12000, lights: 800, ledstrip: 1100, gamechair: 7500, duvetforest: 1600, duvetsunset: 1600, duvetubc: 2000,
  /** A print of your own poster (decordata.js PRINT_PIECE): never sold, it is worth the blank poster it was made from. */
  print: POSTER.cents,
};
/**
 * Marketplace-only furniture (decordata.js pieces with `store: 'market'`), in cents: bought only in the Marketplace app
 * (the `mktbuy` act), above the Decor app's range so they read as something to save up for.
 */
export const MARKET_DECOR = {
  pennant: 2500, cactus: 3500, lavalamp: 4500, lantern: 4000, terrarium: 5500, fig: 6000, barstools: 6000, trunk: 6500,
  ladder: 7000, skaterack: 7000, canopy: 7500, sunsetprint: 8000, clockprint: 8000, papasan: 8500, opensign: 9000, shagrug: 9000,
  recordwall: 9500, hammock: 11000, arclamp: 12000, espresso: 12000, drafting: 13000, futon: 15000, retrofridge: 15000, surfboard: 14000,
  console: 18000, neonbird: 22000, chesterfield: 24000, aquarium: 26000, piano: 30000, eggchair: 32000, pcdesk: 38000, arcade: 48000,
  succulents: 3000, candles: 2800, diffuser: 3500, teaset: 4000, corkboard: 4500, saltlamp: 5000, globe: 5500, neonmoon: 18000,
  duvetwreck: 6000, duvetpier: 6000, duvetblossom: 6000, pouf: 6500, campusmap: 7000, bonsai: 7500, tapestry: 8500, plantstand: 8500,
  speaker: 9000, roundrug: 9000, mirror: 9500, sidetable: 9500, paddle: 11000, tatami: 11000, cattree: 11000, easel: 12000,
  rocker: 16000, turntable: 16000, guitar: 18000, armchair: 21000, fixie: 26000, rower: 29000, drumkit: 34000,
};
/**
 * Personal vehicles (the Marketplace's Cars, `mktbuy` with `car`), in cents, by DRIVE kind (world/vehicledata.js): bought
 * once in one of the kind's first `CAR_PAINTS` paints, and never sold back or listed.
 */
export const VEHICLES = { motorcycle: 300000, compact: 400000, sedan: 600000, minivan: 700000, pickup: 900000, suv: 1000000, ev: 1750000, coupe: 3000000 };
export const CAR_PAINTS = 5;
/** What a vehicle costs, in cents (null for one the Marketplace doesn't sell). */
export const vehiclePrice = (id) => (Object.hasOwn(VEHICLES, id) ? VEHICLES[id] : null);
/** What a decor piece costs, in cents, in the Decor app or the Marketplace (null for no such piece). */
export const decorPrice = (id) => (Object.hasOwn(DECOR, id) ? DECOR[id] : Object.hasOwn(MARKET_DECOR, id) ? MARKET_DECOR[id] : null);
/**
 * Player listings (server/market.js): what may be listed and between which prices. A backpack item lists for its shop
 * base (`price`, before time, weather, glut and fit) up to `ceil` times that; a packed decor piece for `decor[0]` to
 * `decor[1]` times its store price, a print of your own poster ({ print }) for `print` cents. The seller pays `fee` of
 * the sale price, the market's money sink. A print bought on the Marketplace resells ({ print, m }) in the same band, and
 * its artist gets `royalty` of the price out of the reseller's proceeds.
 */
export const MARKET = { fee: 0.1, royalty: 0.1, ceil: 10, decor: [0.5, 3], print: [500, 20000], kinds: ['catch', 'photo', 'trophy', 'fungi'] };
/** Whether a backpack item may be listed: a listable kind, priced, not bound, not locked, and not a Compass card (stored cash). */
export const listable = (e) => MARKET.kinds.includes(e?.k) && !BOUND.has(e.k) && !e.lk && !isCompass(e) && price(e) > 0;
/** A listing's floor and ceiling in cents, as [lo, hi], for a backpack item, ({ decor: id }) a decor piece or ({ piece: id }) a closet piece (its Shop price up to MARKET.ceil times it); null for none or a bound piece. */
export function marketBand(e) {
  if (e?.print) return [...MARKET.print];
  if (e?.piece) {
    const p = PIECE[e.piece];
    return !p || pieceBound(p) ? null : [pieceShopPrice(p), pieceShopPrice(p) * MARKET.ceil];
  }
  if (e?.decor) {
    const c = decorPrice(e.decor);
    return c == null ? null : [Math.round(c * MARKET.decor[0]), Math.round(c * MARKET.decor[1])];
  }
  if (!listable(e)) return null;
  const lo = price(e);
  return [lo, lo * MARKET.ceil];
}
/** The fee on a sale of c cents. */
export const marketFee = (c) => Math.round(c * MARKET.fee);
/** The artist's royalty on a resale of their print for c cents, out of the reseller's proceeds. */
export const marketRoyalty = (c) => Math.round(c * MARKET.royalty);

export const OVERRIDES = {
  'catch:ubccard': 0.5, 'catch:textbook': 2, 'catch:cookie': 0.25, 'catch:compass': COMPASS.load / 100, 'catch:lock': 4, 'catch:boot': 0.3, 'catch:cone': 1, 'catch:can': 0.1, 'catch:kelp': 0.6,
  'catch:bottle': 15, 'catch:ironring': 60, 'catch:thunderbird': 500,
};

/** A sky-event fish (eventfish.js) is worth this many times its tier's base: it only bites a few hours a week. */
export const SKY_PREMIUM = 1.6;

export const SPECIES = {
  ...Object.fromEntries(EVENT_FISH.map((it) => ['catch:' + it.id, SKY_PREMIUM])),
  'catch:dungeness': 1.6, 'catch:chinook': 1.3, 'catch:halibut': 1.25, 'catch:sockeye': 1.2, 'catch:dogfish': 0.6, 'catch:ratfish': 0.5, 'catch:goldfish': 0.4, 'catch:carp': 0.6, 'catch:sculpin': 0.6,
  'catch:blackmouth': 1.25, 'catch:pacificcod': 1.1, 'catch:dover': 1.1, 'catch:bluelingcod': 1.15, 'catch:hake': 0.7, 'catch:pollock': 0.8, 'catch:tidepoolsculpin': 0.6, 'catch:gunnel': 0.5, 'catch:tubesnout': 0.5, 'catch:pipefish': 0.6, 'catch:lamprey': 0.6, 'catch:hagfish': 0.4, 'catch:buffalo': 0.7, 'catch:redirishlord': 0.8, 'catch:thornyhead': 1.5,
  'produce:garlic': 1.3, 'produce:strawberries': 1.2, 'produce:pumpkin': 1.2,
  'garden:pumpkin': 1.2, 'garden:dogwood': 0.9,
  'fungi:matsutake': 1.8, 'fungi:chanterelle': 1.4, 'fungi:lion': 1.3, 'fungi:amanita': 0.5, 'fungi:turkey': 0.6, 'fungi:conk': 0.7,
};

const FARM = Object.fromEntries(Object.entries(PRODUCE).flatMap(([kind, list]) => list.map(([id, , pts]) => [id, { id, kind, pts, name: id.charAt(0).toUpperCase() + id.slice(1) }])));
const by = (list) => Object.fromEntries(list.map((it) => [it.id, it]));
const span = (v, [lo, hi], cap = 1) => (hi > lo && Number.isFinite(v) ? Math.max(0, Math.min(cap, (v - lo) / (hi - lo))) : 0.5);
/**
 * Release-only fish leave a photo instead of the fish. Fish buyers and the curio pay `shop` of the fish's value, from
 * the commonest species to the rarest by how often each lands (fishing/photodata.js); researchers (shops/researchdata.js)
 * pay `research` for photos of Epic and Legendary fish. One flat rate wherever a photo sells.
 */
export const PHOTO = { shop: [0.6, 0.8], research: [1.2, 1.5], researchTier: 3 };
const RATES = Object.values(PHOTO_RATE).map(Math.log), HI = Math.max(...RATES), LO = Math.min(...RATES);
/** How rare a release-only species is, from 0 (the commonest) to 1 (the rarest). */
export const photoRarity = (id) => (id in PHOTO_RATE && HI > LO ? (HI - Math.log(PHOTO_RATE[id])) / (HI - LO) : 0);
const lerp = ([a, b], t) => a + (b - a) * t;
const fishBase = (it) => (it.kind === 'junk' ? 0.25 : FISH_TIER[it.tier] * (it.deep ? DEEP : 1)) * (SPECIES['catch:' + it.id] ?? 1);
/** A fish over its species' heaviest (the deep-sea rod's `over`, or its `cap` from a deep drop, roddata.js) keeps paying for its size up to this share of the range. */
const TROPHY = Math.max(1, ...RODS.map((r) => r.deep?.cap ?? r.deep?.over ?? 1));
/** What a fish or crab's size (0 to 1 of its species' weight range, up to TROPHY over it) does to its price. */
export const sizePay = (size) => 0.7 + 0.8 * Math.max(0, Math.min(TROPHY, size));
const fishSize = (it, e) => (it.kind === 'fish' || it.kind === 'crab' ? sizePay(span(e.kg, it.kg, TROPHY)) : 1) * (e.shiny ? SHINY : 1) * (GRADE_PAY[e.q] ?? 1);
export const fmtKg = (kg) => (kg < 0.1 ? Math.round(kg * 1000) + ' g' : kg >= 1000 ? (kg / 1000).toFixed(1) + ' t' : kg.toFixed(1) + ' kg');
const catchDetail = (it, e) => [e.kg ? fmtKg(e.kg) : '', gradeBonus(e.q), e.shiny ? 'shiny' : ''].filter(Boolean).join(' · ');

export const REGISTRY = {
  catch: { list: LOOT.filter((it) => !it.release), cat: (it) => ({ fish: 'fish', junk: 'junk', treasure: 'treasure' })[it.kind] || 'shellfish', base: (it) => (it.kind === 'junk' ? 0.25 : FISH_TIER[it.tier] * (it.deep ? DEEP : 1)), size: (it, e) => (isCompass(e) ? cardBalance(e) / COMPASS.load : fishSize(it, e)), detail: (it, e) => (isCompass(e) ? money(cardBalance(e)) + ' left' : catchDetail(it, e)) },
  photo: { list: LOOT.filter((it) => it.release).map((it) => ({ ...it, name: it.name + ' photo' })), cat: () => 'photos', base: (it) => fishBase(it) * lerp(PHOTO.shop, photoRarity(it.id)), size: fishSize, detail: catchDetail },
  produce: { list: Object.values(FARM), cat: (it) => (it.kind === 'flowers' ? 'flowers' : 'produce'), base: (it) => it.pts * POINT, size: () => 1, detail: () => 'UBC Farm' },
  basket: { list: [{ id: 'farm', name: 'UBC Farm basket' }], cat: () => 'basket', base: () => 1, size: (it, e) => BASKET * (1 + 0.04 * (new Set(e.items).size - 1)) * (e.items || []).reduce((s, id) => s + (FARM[id] ? price({ k: 'produce', id }) : 0), 0) / 100, detail: (it, e) => (e.items?.length || 0) + ' items' },
  garden: { list: CROPS, cat: (it) => (it.category === 'Flowers' ? 'flowers' : 'produce'), base: (it) => GARDEN_TIER[it.tier], size: (it, e) => 0.7 + 0.8 * span(e.v, it.range), detail: (it, e) => (Number.isFinite(e.v) ? (it.unit === 'cm' ? e.v.toFixed(1) + ' cm' : fmtKg(e.v)) : '') },
  seed: { list: CROPS.map((it) => ({ ...it, name: it.name + ' seed' })), cat: () => 'seeds', base: (it) => SEED_TIER[it.tier], size: () => 1, detail: (it) => TIERS_LABEL[it.tier] + ' packet' },
  box: { list: BOXES, cat: () => 'boxes', base: (it) => it.price / 100, size: () => 1, detail: () => 'Open in Parcels' },
  trophy: { list: FABLED.map((f) => ({ id: f.id, name: f.trophy, kg: f.kg, bounty: f.bounty })), cat: () => 'trophies', base: (it) => it.bounty * MOUNT, size: (it, e) => (0.8 + 0.4 * span(e.kg, it.kg)) * (GRADE_PAY[e.q] ?? 1), detail: (it, e) => [e.kg ? fmtKg(e.kg) : '', gradeBonus(e.q)].filter(Boolean).join(' · ') },
  key: { list: UNITS.map((u) => ({ id: u.id, name: RESIDENCE[u.res].name + ' key' })), cat: () => 'keys', base: () => 0, size: () => 1, detail: (it) => UNIT[it.id]?.name || '' },
  award: { list: AWARDS, cat: () => 'awards', base: () => 0, size: () => 1, detail: (it, e) => [e.t, e.sp && LOOT.find((f) => f.id === e.sp)?.name, e.kg ? fmtKg(e.kg) : ''].filter(Boolean).join(' · ') },
  fungi: { list: FUNGI, cat: () => 'fungi', base: (it) => FUNGI_TIER[it.tier], size: (it, e) => 0.7 + 0.8 * span(e.kg, it.kg, 1.25), detail: (it, e) => (e.kg ? fmtKg(e.kg) : '') },
};
const BY = Object.fromEntries(Object.entries(REGISTRY).map(([k, r]) => [k, by(r.list)]));

export const itemOf = (e) => BY[e.k]?.[e.id] || null;
export const sellable = (e) => !!itemOf(e) && !BOUND.has(e.k);
export const category = (e) => REGISTRY[e.k].cat(itemOf(e));
export const nameOf = (e) => itemOf(e)?.name || e.id;
export const detailOf = (e) => REGISTRY[e.k].detail(itemOf(e), e);
/** A graded catch's grade name (Nice, Great, Excellent), or ''. */
export const gradeName = (e) => ((e.k === 'catch' || e.k === 'photo' || e.k === 'trophy') && GRADES[e.q]) || '';
export const baseOf = (k, id) => (OVERRIDES[k + ':' + id] ?? REGISTRY[k].base(BY[k][id])) * (SPECIES[k + ':' + id] ?? 1);

/** What a photo's fish would be worth as a catch, in cents: the value its photo prices scale. */
export const fishValue = (e) => { const it = itemOf(e); return it ? Math.max(1, Math.round(fishBase(it) * fishSize(it, e) * 100)) : 0; };

/** What a researcher pays for a photo, in cents: 0 below PHOTO.researchTier. */
export function researchPrice(e) {
  const it = e.k === 'photo' && itemOf(e);
  if (!it || it.tier < PHOTO.researchTier) return 0;
  return Math.max(1, Math.round(fishBase(it) * lerp(PHOTO.research, photoRarity(it.id)) * fishSize(it, e) * 100));
}

export function price(e) {
  const it = itemOf(e);
  if (!it || BOUND.has(e.k)) return 0;
  return Math.max(1, Math.round(baseOf(e.k, e.id) * REGISTRY[e.k].size(it, e) * 100));
}

/**
 * What every shopkeeper pays for a cosmetic piece (economy/closet.js), in dollars by band, half again for a chromatic variant. One
 * rate everywhere, with no shop, time, weather or glut modifier. A box's expected resale stays far below its price.
 */
export const PIECE_BAND = [1, 3, 10, 35, 120, 500];

/** What an account pays for a box: its tier's intro price while the closet has bought fewer than INTRO of that tier (at any seller), the list price after. */
export const boxPrice = (box, cl) => ((cl?.intro?.[box.tier] || 0) < INTRO ? box.intro : box.price);

/** How many more boxes of the box's tier this closet gets at the intro price. */
export const introLeft = (box, cl) => Math.max(0, INTRO - (cl?.intro?.[box.tier] || 0));

/** How many boxes the Shop's multi-buy takes at once. */
export const BOX_PACK = 10;

/** What n boxes bought one after another cost: the intro price for those left on the tier's intro meter, the list price for the rest. */
export const boxesPrice = (box, cl, n) => {
  const cheap = Math.min(n, introLeft(box, cl));
  return cheap * box.intro + (n - cheap) * box.price;
};
/** Whether a cosmetic piece is bound to the account that got it: a quest reward (src 'quest') unless it says trade. Shopkeepers and the Marketplace refuse it and it is worth nothing. */
export const pieceBound = (p) => p?.src === 'quest' && !p.trade;

/** What the Shop app charges for a cosmetic piece, in dollars by band (economy/shopdrop.js says what is on sale). Always above PIECE_BAND's buyback, chroma included. */
export const SHOP_BAND = [5, 10, 25, 60, 180, 600];

/** A piece's Shop price in cents (SHOP_BAND). Every colourway costs the same. */
export const pieceShopPrice = (p) => SHOP_BAND[p.band] * 100;

/** A piece's shopkeeper price in cents (PIECE_BAND), for catalog piece p in chromatic variant c. */
export const piecePrice = (p, c) => Math.max(1, Math.round(PIECE_BAND[p.band] * (p.chroma && Number.isInteger(c) ? 1.5 : 1) * 100));
