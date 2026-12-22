// The economy's rules: what each action does to the wallet, the backpack, the shops' memory of what they
// bought, the fish and mushroom notebooks and the plants in the ground. The Worker (server/econ.js) runs them as the authority, with its own clock, its own meters and
// its own prices; the browser (net/ledger.js) runs the same rules to predict the result before the server
// answers. The casino tables are dealt by server/casino.js, so the browser
// never predicts them. Pure: it imports only registries and the house rules, so Node, the Worker and the
// browser all load it as is.
import { price, category, itemOf, piecePrice, researchPrice, BAG, BAG_UPS, bagCap, bagPrice, boxesPrice, BOX_PACK, introLeft, fabledBounty, FARE, POSTER, MERCH, isCompass, cardBalance, HOME, rentOf, homePrice, homeResale, decorPrice, BOUND, vehiclePrice, CAR_PAINTS, pieceBound, pieceShopPrice, HOTPOT, bowlPrice, guessOff } from './prices.js';
import { onSale, bundlesOnSale, bundlePrice } from './shopdrop.js';
import { UNIT, BUILDING, LOCKER_MAX, PAINTS, RECALL, buildingFor } from '../activities/residences/homedata.js';
import { UNIT_PLANS } from '../activities/residences/unitplan.js';
import { DECOR_PIECE, DECOR_OWN, PRINT } from '../activities/residences/decordata.js';
import { seat, fits, decorCap, bearing, stockOf, stockFits } from '../activities/residences/decorfit.js';
import { POSTERS_OPEN, CARS_OPEN, SHOP_OPEN } from '../core/flags.js';
import { PARKADES } from '../world/parkingdata.js';
import { BOX, PIECE } from '../player/cosmeticdata.js';
import { freshCloset, cleanCloset, rollBox, receive, roomFor, PIECES_MAX } from './closet.js';
import { earnPct, sellPct, incomePct, tuneBite, fareOf } from './gear.js';
import { AUTO_DEFAULT, cleanRules, autoMatch } from './locks.js';
import { HOUR } from '../core/realtime.js';
import { eventId } from '../activities/events/eventdata.js';
import { SHOPS, TIMES } from '../activities/shops/shopdata.js';
import { INGREDIENT, PICKS_MAX, fillOf } from '../activities/venues/bigwaydata.js';
import { researchShop } from '../activities/shops/researchdata.js';
import { BY_ID as FISH, LOOT, LEARN, TEMPERS, AMBUSH, SHINY_ODDS, conditions, roll, recordCatch, bitePlan, catchOf, parOf, gradeParts, temperOf, ambushOf, rangeOf } from '../activities/fishing/fishloot.js';
import { ZONES } from '../activities/fishing/fishzones.js';
import { BREACH, frenzyAt, breachAt } from '../activities/fishing/frenzy.js';
import { DEEP_FRENZY, deepFrenzyAt } from '../activities/fishing/deepfrenzy.js';
import { SCHOOL } from '../activities/fishing/schools.js';
import { BOAT_FISH, seaAt, offshoreZone, coastDist, saltCastFrom, deepSea } from '../activities/fishing/offshore.js';
import { charterAt } from '../world/charterdata.js';
import { shipAt } from '../world/shipdata.js';
import { ROD, RODS, paceOf } from '../activities/fishing/roddata.js';
import { SNAG, workOf, snagAt, biteAt, fullHand, rollSnag, freeMs } from '../activities/fishing/tackle.js';
import { fabledOf, fabledPar, strainOf, snapAt } from '../activities/fishing/fabled.js';
import { masteryRig } from '../activities/fishing/mastery.js';
import { DROP_END, SPOOL, spoolOf, holdsOf, waitAt, stretchAt, afterDrop, seaOf, snapMs } from '../activities/fishing/depth.js';
import { FUNGI, SPAWN_WINDOW } from '../activities/foraging/fungiloot.js';
import { hourAt, weatherAt, rainedBetween } from '../core/gametime.js';
import { BY_ID as CROP, STAGES, TEND_MS, MAX_PLANTS } from '../activities/farm/farmloot.js';
import { SLOTS, ORDER_PAY, windowOf, keyOf, orderAt, satisfies, payOf } from '../activities/farm/orders.js';

export const WALLET_MAX = 1_000_000_000;
const UID_MAX = 2 ** 31 - 1;
/** The lowest grade (2, Great) a catch lands at when the Glass Rod's hot hand was full at the bite. */
const HOT_HAND_FLOOR = 2;
/** Items one lock act may name. */
const LOCK_MAX = 4000;

/** How shops' prices drop as you sell them the same thing: half-life, slope and floor (shops.js shows them). */
export const GLUT = { half: 20 * 60e3, slope: 0.15, floor: 0.3 };

/**
 * Money that activities pay out, in cents. `max` caps one payout; the meter is a token bucket per source
 * (`burst` cents, refilling `perMin` a minute) that a payout draws from. Casino tables pay through their
 * own acts instead (see apply). A source marked `server` is paid only by server code through grant()
 * (server/econ.js), never from POST /api/econ: `courier` is a delivery's pay (server/courier.js, paid once per job by
 * grantOnce): $40 at once, then $30 an hour, under COURIER's daily job caps; `courierq` pays quoted jobs (COURIER_QUOTES,
 * COURIER_FARES): $300 at once, then $14 a minute, at most $45 a drop (above the longest Far route's Gold fare with its whole tip); `fight` is a ball fight round's placing
 * (server/fightpay.js), its meter a token bucket, not a daily cap ($75 burst refilling 52¢ a minute, up to $748.80 over 24 h).
 */
export const PAYOUTS = {
  cairn: { max: 2800, burst: 8400, perMin: 2800 },
  stormwall: { max: 1800, burst: 5400, perMin: 2700 },
  pong: { max: 2000, burst: 6000, perMin: 3000 },
  trail6: { max: 2000, burst: 6000, perMin: 3000 },
  bluechip: { max: 6000, burst: 12000, perMin: 4000 },
  dance: { max: 4000, burst: 8000, perMin: 3000 },
  dabao: { max: 6000, burst: 12000, perMin: 4000 },
  spin: { max: 4000, burst: 8000, perMin: 3000 },
  choir: { max: 4000, burst: 8000, perMin: 3000 },
  fight: { max: 2500, burst: 7500, perMin: 52, server: true },
  courier: { max: 3000, burst: 4000, perMin: 50, server: true },
  courierq: { max: 4500, burst: 30000, perMin: 1400, server: true },
  checkin: { max: 2000, burst: 4500, perMin: 5, server: true },
};

/**
 * Value of what may be found, in cents, per item kind: a token bucket like PAYOUTS. Produce and seeds are
 * stashed as is; mushrooms are rolled by forage. Fish and grown crops come only from cast/land and harvest.
 */
export const FINDS = {
  fungi: { burst: 60000, perMin: 7000 },
  produce: { burst: 5000, perMin: 1500 },
  seed: { burst: 2000, perMin: 400 },
};
const STASH = new Set(['produce', 'seed']);

/** Fishing: the least time between casts, and from a cast to landing its catch, in ms. A line that isn't landed
 * has to be reeled in first: near/far are the cast range in m, reel the wind-in speed in m/s, slack the share of
 * that wind-in time the server holds a new cast back for. A hook may come `lag` ms before the bite the server rolled
 * (clock and network error) and up to `slow` ms after its window; a catch can't be landed in under `par` of its par
 * (fishloot.js parOf, stretched by a slow rod's 1 / fight.pace for the fish's tier). */
export const LINE = { gap: 1500, land: 1000, near: 4, far: 32, bar: 24, reel: 8, slack: 0.85, aim: 1.5, late: 1500, lag: 250, slow: 2500, par: 0.6 };

/** Great or better catches in a row raise the odds of Rare and rarer bites on the next cast by `step` each, up to `max` in a row (the count itself keeps going; the odds stop at `max`). A rod may set its own (roddata.js). */
export const STREAK = { step: 0.05, max: 5 };

/** How far over a species' heaviest a catch may be: the deep-sea rod's `over` (roddata.js). */
const OVERSIZE = Math.max(1, ...RODS.map((r) => r.deep?.cap ?? r.deep?.over ?? 1));

/**
 * Rolls a cast's catch onto `line`: the fish, its bite plan, the ambusher or Fabled waiting behind it and a snag. A
 * Deep-Sea line (`line.dp`) bites after its drop, which reached `depth` and stopped `at` ms after the cast (depth.js);
 * another rod in the deep sea fishes at its own band (depth.js seaOf). The depth weights the roll and lengthens the bite.
 */
function fillLine(line, s, rod, zone, tags, real, rand, { fz = null, br = null, sk = 0, range = 0, deep = false, gear = null, dev = false, amb = false, depth = 0, at = 0, dz = false, sc = false }) {
  const S = rod?.streak ?? STREAK, lift = dz ? DEEP_FRENZY.shiny : sc ? SCHOOL.shiny : 1;
  const c = roll(zone, tags, rand, { real, force: fz?.item, boost: br && { item: br.item, p: BREACH.boost[br.tier] }, luck: Math.min(sk, S.max) * S.step, rod, range, shiny: shinyOdds(rod, sk) * lift, legend: shinyOdds(rod, sk, true) * lift, deepSea: deep, depth, tiers: dz ? DEEP_FRENZY.tiers : sc ? SCHOOL.tiers : null }), it = c.item;
  Object.assign(line, { id: it.id, kg: c.kg, shiny: c.shiny });
  if (it.msgs) line.m = Math.floor(rand() * it.msgs.length);
  else delete line.m;
  const b = tuneBite(bitePlan(it, tags, rand, !!fz, rod, deep, waitAt(depth)), gear);
  line.b = line.dp ? afterDrop(b, at) : b;
  const am = ambushOf(zone, tags, it, s.fishbook.total, rand, amb, rod?.ambush?.p, rod?.ambush?.epic, shinyOdds(rod, sk), shinyOdds(rod, sk, true)) || ((s.fishbook.total >= AMBUSH.after || dev) && fabledOf(zone, real, it, rod, rand, dev)) || null;
  if (am) line.am = am;
  else delete line.am;
  const sn = rollSnag(rod, zone, line.b.at, rand);
  if (sn != null) line.sn = sn;
  else delete line.sn;
}

/**
 * Whether a split-hook rod's landed catch on `line` comes up with a second fish (roddata.js twin): any fish or crab of
 * any tier, an ambusher too, but never a Fabled, junk or treasure. The second only goes in the bag: the notebook,
 * records, news and ambush rolls see one catch.
 */
export const twinOf = (rod, line, rand) => {
  const it = FISH[line.id];
  return !!rod?.twin && (it.kind === 'fish' || it.kind === 'crab') && it.tier < 5 && rand() < rod.twin.p;
};

/**
 * The shiny chance on a cast with `sk` in a row on `rod`: the rod's `streak.base` (else SHINY_ODDS), climbing to its
 * `streak.shiny` at its max; for a Legendary (`legend`) on a rod with `streak.legend`, climbing to that instead, and
 * over its last streaks to `streak.peak` (one odds per streak, the last at the max) where it has one.
 */
export function shinyOdds(rod, sk, legend = false) {
  const S = rod?.streak, base = S?.base ?? SHINY_ODDS, top = legend && S?.legend ? S.legend : S?.shiny;
  if (!top || sk < S.from) return base;
  const k = Math.min(sk, S.max), hi = legend && S.legend && S.peak ? S.peak[k - S.max + S.peak.length - 1] : undefined;
  return hi ?? base + ((top - base) * (k - S.from + 1)) / (S.max - S.from + 1);
}
const FUNGUS = Object.fromEntries(FUNGI.map((f) => [f.id, f]));

const SHOP = Object.fromEntries(SHOPS.map((s) => [s.id, s]));

/** An empty economy. */
export const fresh = () => ({ wallet: { cents: 0, owned: [] }, backpack: { v: 1, next: 1, items: [], auto: [...AUTO_DEFAULT] }, shops: { v: 1, sat: {} }, fishbook: { v: 1, total: 0, species: {} }, fungi: { count: 0, best: {} }, plots: {}, orders: { done: {} }, closet: freshCloset(), home: freshHome(), garage: { cars: [] } });

/** No residence: an empty locker and no unit. */
/** The blank posters a wallet holds: POSTER.start until it first buys or pins one. */
export const postersOf = (w) => w?.posters ?? POSTER.start;

export const freshHome = () => ({ v: 1, unit: null, items: [] });

/** Whether the home's key opens its door at `now`: a bought unit always, a rented one until its lease runs out. */
export const keyLive = (home, now) => !!UNIT[home?.unit] && (home.own || home.until > now);

const int = (v) => (Number.isInteger(v) ? v : NaN);
const point = (v) => (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e5) ? v : null);
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
const kindOf = (e) => e.k + ':' + e.id;

/** The time and weather tags a shop's prices react to, from an game hour (0 to 24, gametime.js hourAt) and the weather. */
export function shopTags(hour, wet) {
  const out = new Set([wet ? 'wet' : 'dry']);
  for (const [t, [a, b]] of Object.entries(TIMES)) if (a !== b && (a < b ? hour >= a && hour < b : hour >= a || hour < b)) out.add(t);
  return out;
}

export const shopMod = (shop, tags) => Object.entries(shop.mod).reduce((m, [t, v]) => (tags.has(t) ? m * v : m), 1);

/** How much of a kind the shop has bought lately, decayed by GLUT.half. */
export function satOf(shops, shopId, key, now, half = GLUT.half) {
  const s = shops.sat[shopId]?.[key];
  return s ? s[0] * Math.pow(0.5, (now - s[1]) / half) : 0;
}

/** Whether a shop (or a researcher, researchdata.js) buys an item: researchers only take Epic and Legendary photos. */
export const buysItem = (shop, e) => !!itemOf(e) && !!shop.buys[category(e)] && (!shop.research || researchPrice(e) > 0);

/**
 * The price a shop pays for one item when it has bought `sat` of its kind lately, in cents (0 when it doesn't buy it).
 * Photos sell at one flat rate (prices.js PHOTO), with no time, weather or glut change.
 */
export function quote(shop, e, m, sat) {
  if (!buysItem(shop, e)) return 0;
  if (e.k === 'photo') return shop.research ? researchPrice(e) : price(e);
  const mult = shop.buys[category(e)];
  return mult ? Math.max(1, Math.round(price(e) * mult * m * Math.max(GLUT.floor, 1 / (1 + GLUT.slope * sat)))) : 0;
}

/**
 * Checks an item that is about to go in the backpack against its registry and keeps only the fields its kind
 * uses, with sizes held to the item's range. Baskets are only made by packing. Returns null for anything else.
 */
export function cleanItem(it) {
  if (!it || typeof it !== 'object' || typeof it.k !== 'string' || typeof it.id !== 'string') return null;
  const def = it.k !== 'basket' && itemOf(it);
  if (!def) return null;
  const e = { k: it.k, id: it.id };
  if (it.k === 'catch' || it.k === 'fungi' || it.k === 'photo' || it.k === 'trophy') {
    const kg = def.kg && num(it.kg, def.kg[0], def.kg[1] * (it.k === 'fungi' ? 1.25 : it.k === 'catch' || it.k === 'photo' ? OVERSIZE : 1));
    if (kg !== undefined) e.kg = Math.round(kg * 1000) / 1000;
    if (it.shiny && def.shiny) e.shiny = true;
    if (def.msgs && Number.isInteger(it.m) && it.m >= 0 && it.m < def.msgs.length) e.m = it.m;
    if (it.k !== 'fungi' && Number.isInteger(it.q) && it.q >= 1 && it.q <= 3) e.q = it.q;
  }
  if (it.k === 'garden') {
    const v = def.range && num(it.v, def.range[0], def.range[1]);
    if (v !== undefined) e.v = Math.round(v * 100) / 100;
  }
  if (it.k === 'seed' && typeof it.s === 'string') e.s = it.s.slice(0, 40);
  if (isCompass(e) && Number.isInteger(it.bal)) e.bal = cardBalance(it);
  if (it.k === 'award') {
    e.ev = eventId(it.ev);
    if (!e.ev) return null;
    if (typeof it.t === 'string') e.t = it.t.replace(/[^\w '.&-]/g, '').slice(0, 40);
    if (Number.isSafeInteger(it.d) && it.d > 0) e.d = it.d;
    if (it.id === 'trophy' && FISH[it.sp]) {
      e.sp = it.sp;
      if (Number.isFinite(it.kg) && it.kg > 0) e.kg = Math.round(it.kg * 1000) / 1000;
    }
  }
  return e;
}

/** Draws `want` from a token bucket kept in `meter[key]` and returns what it allowed. */
/** Stamps a line coming in at `at`: the next cast waits the wind-in for the `left` m still out (the whole cast unless said), from then. Returns when it may go. */
function windIn(meter, at, left) {
  const full = meter.wind || 0, ms = Number.isFinite(left) && meter.wm != null ? Math.min(full, meter.wm * Math.max(0, left)) : full;
  return (meter.free = Math.max(meter.free || 0, at + ms));
}

function draw(meter, key, { burst, perMin }, want, now) {
  const b = meter[key] || { at: now, left: burst };
  const left = Math.min(burst, b.left + (perMin * Math.max(0, now - b.at)) / 60000);
  const got = Math.max(0, Math.min(want, Math.floor(left)));
  meter[key] = { at: now, left: left - got };
  return got;
}

/** Puts an item in the bag on uid `u` when it is free and, for a new item (not `old`), not below `bag.next`, so a uid is never used twice. */
function place(bag, e, u, at, old = false) {
  const uid = Number.isInteger(u) && u > 0 && u <= UID_MAX && (old || u >= bag.next) && !bag.items.some((x) => x.u === u) ? u : bag.next;
  const item = { ...e, u: uid, at };
  if (!old && autoMatch(bag.auto, item)) item.lk = 1;
  bag.items.push(item);
  bag.next = Math.max(bag.next, uid + 1);
  return item;
}

/** Puts an item that arrives from outside the economy's acts (a marketplace purchase or return, server/market.js) in the bag on a new uid. */
export const receiveItem = (bag, e, at) => place(bag, e, 0, at);

const USES = new Set(['take', 'pack', 'sell', 'order', 'stow', 'unstow', 'lock']);

/**
 * The action with each backpack item it uses (`us` of take, pack, sell and order, `u` of open) passed through
 * `to`. An item is named by its uid, or, while the act that makes it hasn't been confirmed, by that act as
 * `'<cid>:<n>'` (net/ledger.js). Returns the action itself when nothing changes.
 */
export function retarget(a, to) {
  if (USES.has(a?.t) && Array.isArray(a.us)) {
    const us = a.us.map(to);
    return us.some((u, i) => u !== a.us[i]) ? { ...a, us } : a;
  }
  if (a?.t === 'open' && a.u != null) {
    const u = to(a.u);
    return u !== a.u ? { ...a, u } : a;
  }
  return a;
}

/** Whether the action still names an item by the act that makes it instead of by its uid. */
export const named = (a) => (USES.has(a?.t) && Array.isArray(a.us) ? a.us.some((u) => typeof u === 'string') : a?.t === 'open' && typeof a.u === 'string');

function remove(bag, us) {
  const set = new Set(Array.isArray(us) ? us : []), out = bag.items.filter((x) => set.has(x.u));
  if (out.length) bag.items = bag.items.filter((x) => !set.has(x.u));
  return out;
}

/**
 * Applies one action to an economy state, in place. `ctx.now` is the clock and `ctx.rand` the random source
 * for rolls; `ctx.meter` (the server's bookkeeping: payout and find buckets and the fish on the line) turns on
 * the limits and makes the rolls binding, which only the server does. Without it, the action's own fields (the
 * catch, the mushroom's mass, the crop's size) stand in for the server's roll as a prediction. `ctx.server` lets the
 * server-only act (box openings) run; only the server passes it. `ctx.worn` (server only) is the set of piece ids
 * the account's look wears, which a piece sale refuses unless it says `off`. `ctx.trusted`
 * lets an `earn` from a server-only source (PAYOUTS `server`) through; only the server's own credits set it.
 * The hour and weather come from `ctx.now` (core/gametime.js), so a cast, a sale or a forage can't claim its own;
 * rain-only mushrooms need rain in their spawn window.
 * `ctx.fix` (server only) is where the region last placed the player, { x, z, mode, at, deck? }, or null when it
 * hasn't; a cast checks its thrower against it. `ctx.schools` (server only) is (t, x, z) => whether a hidden school
 * (fishing/schools.js) is under a cast landing there: a deep-sea cast over one, outside any frenzy, rolls with SCHOOL's multipliers.
 * `ctx.gear` is what the worn clothing adds up to (economy/gear.js gearOf): the server passes the saved look's, the
 * browser its own as a prediction. It raises payouts, sales and order pay (held to INCOME_CAP per payment), times
 * bites and the hook window, and runs the set modifiers; it never touches boxes, paintball or timed runs.
 * Returns { ok: true, ... } with what happened, or { ok: false, err } and leaves the state as it was.
 *
 * Actions: { t: 'earn', src, c } a payout; { t: 'spend', src, c }; { t: 'buy', id } a Bookstore item; { t: 'fare' } the bus fare
 * (prices.js FARE): free while the wallet's pass (`pass`, the real ms it runs out) is live, else paid from a Compass card
 * in the backpack that covers it (its `bal`, lowest first) or the wallet, and starts a new pass;
 * { t: 'stash', it, u } an item found or grown; { t: 'take', us } items used up; { t: 'pack', us, u } farm
 * produce into a basket; { t: 'sell', shop, us } items to a shop or the researcher out at `now` (researchdata.js), priced at the hour of `now`; { t: 'cast', zone,
 * perfect, d, at, p } rolls the catch and when it bites, refused with a full backpack (`at` where it landed and `p` where it was thrown from, [x, z],
 * which a live frenzy, a live deep-sea frenzy (deepfrenzy.js: rarer tiers and shinies) or a fresh breach checks; `rod` names an owned specialty rod (roddata.js) the line keeps; `dr` marks a client that plays the Deep-Sea drop (one without it gets an ordinary line, so a client loaded before the drop never holds a line it can't play); `boat` marks a cast from a boat, which must be thrown from the sea in its
 * nearest coast zone, offshore.js, and any coast cast must be thrown from the sea or its shore in reach of its zone (offshore.js saltCastFrom, else `far_coast`); one thrown
 * from the deep sea (offshore.js deepSea) rolls no junk, and the dredge rod is refused there; `amb` forces an ambush only where no server runs the act, the `?ambush` dev hook, and `fab`
 * forces the Legendary ambush and then a Fabled one the same way, the `?fabled` dev hook, marking the line `fx`);
 * A cast waits LINE.gap and its last line's wind-in after that cast, and a line given up (miss, a failed hook, reelin) is
 * stamped as coming in: the next cast waits the wind-in for its `left` m still out (the whole cast unless said) from
 * then, returned as `free` (server ms) on that act and on a refused cast; a line left on the water with none of those acts
 * (the rod put away by a reload) is charged the whole wind-in from when its bite closed, or from the next cast if hooked or still waiting;
 * { t: 'hook', r, w, left } hooks it `r` ms after the bite (`w`: the lure's work taps, ms after the cast, on a rod with tackle,
 * fishing/tackle.js: a jig's bite comes on the drop, and a jig hooked up to one drop before the server's bite counts as
 * hooked that far late, never early; a lure that snagged first can't be hooked, and a full hot hand is
 * kept on the line); { t: 'miss', nib, left } gives up the line after a missed bite (`nib`: a struck nibble),
 * which a strict rod counts against the streak; { t: 'reelin', w, how, left } gives up a line that had no bite, or one hooked when the rod is put away: a snagged lure
 * only with `how` 'cut' (the next cast waits SNAG.cut) or 'free' (worked free, no sooner than freeMs after the snag),
 * and a cast is refused while the last line sits snagged, until SNAG.cut after its snag; { t: 'land', won,
 * line, q, seen } lands it (`seen`: a lost fish breached, so the room may name a lost Fabled), graded from `q` ({ r, f, s, l, t }: hook ms, share of the fight in the bar, near-snaps, slack
 * stretches, reel ms, `u` a Fabled's missed coils and `w` its line wear by stage), where the server's own clock stands in for r and t; a cast's line may carry `am`, a Legendary
 * rolled to ambush it (fishloot.js ambushOf), and landing that line won puts the Legendary on the line, already hooked
 * `AMBUSH.beat` ms from now, and returns it as `ambush` instead of the first catch, which is gone; a release-only fish goes back and lands as its photo (`k: 'photo'`). A Legendary's line
 * on any rod may carry a Fabled as `am` the same way (fabled.js fabledOf, rolled at the cast for a Legendary
 * that bit and when an ambushing Legendary goes on the line, with the spot's conditions then); off the Predator rig its
 * line carries `sr`, the line's tests (fabled.js strainOf), and landing it is refused as `snapped` when the reported wear
 * `q.w` fails one (snapAt). `ctx.tel` (server only), when given, is called with what server/fishstats.js keeps of each
 * land of a graded species, won, lost or snapped: the grade's inputs and gradeParts, and where it was (the line's zone,
 * `sea`: 0 shore, 1 offshore from a boat, 2 deep sea, set at the cast) and whether it was shiny. A Fabled is released:
 * landing it won pays its bounty (economy/prices.js fabledBounty) as `c` and puts its trophy mount in the backpack; { t: 'forage', id, kg, rain } picks a mushroom;
 * { t: 'plant', id, crop }, { t: 'tend', id } and { t: 'harvest', id, v } grow a crop; { t: 'order', slot, us } hands items to the farm market's standing order in a slot (activities/farm/orders.js), once per window.
 * { t: 'hotpot', picks, guess } weighs and pays for a bowl at Big Way (bigwaydata.js): `picks` its tongfuls by ingredient id, whose weights
 * are rolled here, and `guess` the price called in cents (none: null). Answers `g` grams, `price`, `off` the share the guess took off
 * and `c` paid; refused `light` under HOTPOT.min grams and `funds` when the full price is past the balance. Nothing goes in the backpack.
 * Rods: { t: 'rodbuy', shop, id } buys a specialty rod from its fish buyer into the wallet's `owned` list.
 * Backpack: { t: 'bagbuy', shop } buys the next backpack upgrade (prices.js BAG) at the Bookstore; every `full` check reads the backpack's own room (bagCap).
 * Posters: { t: 'posterbuy', shop } buys one blank poster (prices.js POSTER) at the Bookstore into the wallet's `posters`; refused as `closed` unless `posters` (POSTERS_OPEN, or the Worker's POSTERS_OPEN var).
 * Residences (activities/residences/homedata.js, prices.js HOME): { t: 'lease', unit, weeks, b } rents a unit or extends its lease by
 * whole real weeks, prepaid at most HOME.ahead weeks past now; signing another unit forfeits unused rent and moves the locker,
 * refused when it won't fit (`room`) or a bought unit is held (`owned`); { t: 'homebuy', unit, b } buys one outright; { t: 'homesell' }
 * sells a bought unit back at homeResale, only with an empty locker. `b` is the building in the unit's residence (`bad_building`
 * otherwise): left out, a renewal keeps the home's and a new unit takes its default. { t: 'homemove', b } moves the home to
 * another building of its residence for nothing, keeping the unit, lease, locker, paint and decor, with a live key (`locked`). { t: 'stow', us } moves backpack items to the locker and
 * { t: 'unstow', us } moves them back, keeping each uid, both only while the key is live (keyLive, else `locked`);
 * { t: 'homepaint', c } repaints the unit's walls in PAINTS[c] for HOME.paint, also only with a live key. { t: 'recall' }
 * stamps home.recall: the home key's recall to the room, refused without a live key (`locked`) or the key in the backpack
 * (`no_key`) and within RECALL.cooldown of the last (`cooldown`, with `wait` ms).
 * { t: 'homelights', on } switches the room's ceiling light (home.dark when off) and { t: 'decorlight', i, on } a lamp
 * piece's light (decor[i].o 0 when off, kept through moves), both with a live key.
 * Each of lease, homebuy and homesell keeps the backpack's residence key in step with the home (syncKey); the key is
 * bound (prices.js BOUND), so sell, take, stow, pack and order never move it.
 * Decor (activities/residences/decordata.js, decorfit.js, prices.js DECOR), all with a live key: { t: 'decorbuy', id } buys a
 * piece into home.decor, packed away, at most DECOR_OWN; { t: 'decorplace', i, at: [s, t, r] } puts piece i out (or moves it)
 * where decorfit.js seat() puts it, refused unless fits() (`blocked`, `path`, `out`, `bed`) and at most decorCap pieces out
 * (`full`), and new bedding packs the old away; { t: 'decorbuyplace', id, at } buys a piece and puts it out at once by the
 * same rules, charging only when it goes down (`own` at DECOR_OWN); { t: 'decorclear', i } packs piece i away. Marketplace-only
 * pieces (decordata.js `store`) are bought only by { t: 'mktbuy', id }, as decorbuy buys the rest; each refuses the other's. `at` may
 * add k (scale, decorfit.js scaleOf) and y (a wall piece's height): [s, t, r, k, y]; a piece stands on the highest
 * surface under it, at most STACK high (`stack`), and one holding another up can't move or pack away (`under`).
 * Prints (decordata.js PRINT_PIECE): only the server's print route adds or drops one, trusted: { t: 'printadd', poster }
 * adds a print of poster row `poster`, packed away (`hung` when one already shows it, `prints` past PRINT.own), and
 * { t: 'printdrop', i } throws print i out; at most PRINT.out are out in a room (`prints`), and decorbuy never sells one.
 * { t: 'stockaway', n } puts the plan's stock chair n (decorfit.js stockOf) away into home.gone and { t: 'stockback', n }
 * brings it back where it stood, refused while a piece is there (`blocked`). Moving to another unit or selling
 * packs every piece away and keeps it, and brings the stock back.
 * Personal vehicles (prices.js VEHICLES), refused as `closed` unless `cars` (CARS_OPEN, or the Worker's CARS_OPEN var):
 * { t: 'mktbuy', car, paint, at? } buys one into garage.cars as { id, paint, got, keys: 0, spot }, at most one of a kind (`owned`),
 * `spot` the parkade (world/parkingdata.js PARKADES) nearest `fix` on the server, else `at` ([x, z]); { t: 'carkeys', id }
 * hands its keys over at that parkade (keys: 1, spot dropped), on the server only within CAR_PICKUP m of it (`far`).
 * Cosmetics: { t: 'boxbuy', shop, id, u, qty } buys a box from its seller into the backpack (shop 'phone', the Shop app, only
 * while the Shop is open), or with qty BOX_PACK (server only) that many at once, charged once and all or none; { t: 'open', u } opens one (server
 * only, rolled in economy/closet.js) into a new piece; { t: 'piecesell', shop, us, off } sells pieces by id to any
 * shopkeeper at piecePrice, taking off worn ones only with `off`. { t: 'piecebuy', id, c } buys a piece the Shop has on sale
 * (economy/shopdrop.js) at pieceShopPrice into the closet (server only, while the Shop is open), refusing one already
 * owned in that colourway. { t: 'outfitbuy', id } buys an outfit on sale (economy/bundledata.js): its pieces not owned in
 * their colourway, at bundlePrice.
 * Locks (economy/locks.js): { t: 'lock', us, ps, on } locks (or with `on` false unlocks) backpack items by uid and closet
 * pieces by id; sell and piecesell refuse a locked one (`locked`). { t: 'autolock', rules } sets the backpack's auto-lock
 * rules (`auto`), which lock new items and pieces that match as they arrive; a rule switched on also locks what already
 * matches, and one switched off unlocks nothing. A backpack saved before rules starts on AUTO_DEFAULT, Fabled locked once.
 */
/** The building a lease or purchase of `unit` names: `b`, else the home's own for its unit, else the unit's default; undefined when `b` isn't in its residence. */
const pickBuilding = (home, unit, b) => (b == null ? (home.unit === unit ? home.b : null) ?? UNIT[unit].b : BUILDING[b]?.res === UNIT[unit].res ? b : undefined);

/** Moves the home to `unit` in building `b` (the locker comes along), or refuses when the locker won't fit or a bought unit is still held. */
function move(home, unit, b) {
  if (home.unit === unit) {
    home.b = b;
    return null;
  }
  if (home.own) return 'owned';
  if (home.items.length > UNIT[unit].locker) return 'room';
  home.unit = unit;
  home.b = b;
  delete home.until;
  delete home.own;
  delete home.paint;
  delete home.gone;
  if (home.decor) home.decor = packed(home.decor);
  return null;
}

/** Whether a backpack item is bound to the account (prices.js BOUND): the residence key. */
export const bound = (e) => BOUND.has(e?.k);

/**
 * Keeps the residence key in step with the home: one key item for the home's unit carrying its lease start (`since`)
 * and end (`until`), or `own` for a bought unit, and none without a home. A key for another unit is replaced; the
 * one for this unit keeps its uid. It goes in even when the backpack is full. Returns the key, or null.
 */
export function syncKey(s, at = 0, u) {
  const bag = s.backpack, home = s.home, old = bag.items.find((x) => x.k === 'key' && x.id === home.unit);
  bag.items = bag.items.filter((x) => x.k !== 'key' || x === old);
  if (!UNIT[home.unit]) return null;
  const key = { k: 'key', id: home.unit, ...(home.since ? { since: home.since } : {}), ...(home.own ? { own: 1 } : { until: home.until }) };
  if (old) {
    for (const f of ['since', 'until', 'own']) delete old[f];
    return Object.assign(old, key);
  }
  return place(bag, key, u, at, u != null);
}

/** Event awards a backpack keeps, outside its room. */
const AWARDS_MAX = 200;

/**
 * Gives an event award (eventdata.js AWARDS): the item as cleanItem keeps it. Like the residence key it is bound and
 * goes in even when the backpack is full. An award the bag already holds for the same event, kind and species is not
 * given twice. Returns the item, or null when it was malformed or already held.
 */
export function giveAward(s, it, at = 0) {
  const e = it?.k === 'award' ? cleanItem(it) : null;
  if (!e || s.backpack.items.filter((x) => x.k === 'award').length >= AWARDS_MAX || s.backpack.items.some((x) => x.k === 'award' && x.id === e.id && x.ev === e.ev && (x.sp || null) === (e.sp || null))) return null;
  return place(s.backpack, e, null, at);
}

/** Every decor piece packed away: owned, not out in the room. */
const packed = (decor) => decor.map(keep);
/** A decor entry with nothing out: its piece, the poster a print shows and the Marketplace listing it was bought from (m). */
const keep = (e) => ({ id: e.id, ...(e.poster ? { poster: e.poster } : {}), ...(e.poster && listingId(e.m) ? { m: e.m } : {}) });
/** A Marketplace listing id (server/market.js). */
const listingId = (v) => (typeof v === 'string' && /^[0-9a-f]{16}$/.test(v) ? v : null);
/** A poster row id a print may name (server/posters.js ids are UUIDs). */
export const posterId = (v) => (typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v) ? v : null);
/** The home's pieces out in the room as decorfit.js fits() reads them, but piece `skip`. */
/**
 * Where piece (going in as home.decor[i]) sits for a requested `at` ([s, t, r, k, y]: k its scale, y a wall piece's
 * height): { at } where seat() and fits() allow it and the room holds another, else { err }; `under` while a piece
 * that is out holds up another (decorfit.js bearing).
 */
function decorSpot(home, piece, i, req) {
  const P = UNIT_PLANS[home.unit], others = placed(home, i), gone = home.gone || [];
  const at = Array.isArray(req) && req.length <= 5 ? seat(piece, P, Number(req[0]), Number(req[1]), req[2], { k: req[3], y: req[4], placed: others, gone }) : null;
  if (!at) return { err: 'bad_spot' };
  if (holding(home, i)) return { err: 'under' };
  if (piece.print && others.filter((o) => o.piece.print).length >= PRINT.out) return { err: 'prints' };
  const out = (home.decor || []).filter((x, j) => j !== i && x.s != null && !(piece.kind === 'bed' && DECOR_PIECE[x.id].kind === 'bed'));
  if (out.length >= decorCap(home.unit)) return { err: 'full' };
  const why = fits(P, others, piece, at, gone);
  return why ? { err: why } : { at };
}
/** Whether home.decor[i] is out with another piece standing on it. */
function holding(home, i) {
  const e = home.decor?.[i], piece = DECOR_PIECE[e?.id];
  return !!piece && e.s != null && bearing(UNIT_PLANS[home.unit], placed(home, i), piece, e);
}
/** Puts home.decor[i] out at `at`; new bedding packs the old away. */
function putDecor(home, piece, i, at) {
  if (piece.kind === 'bed') home.decor.forEach((x, j) => { if (j !== i && DECOR_PIECE[x.id].kind === 'bed') home.decor[j] = { id: x.id }; });
  const e = home.decor[i];
  home.decor[i] = { ...keep(e), ...(e.o === 0 ? { o: 0 } : {}), ...at };
}
const placed = (home, skip = -1) => (home.decor || []).flatMap((e, i) => (i !== skip && e.s != null ? [{ piece: DECOR_PIECE[e.id], at: e }] : []));

/** How near the parkade, in m, the region must have placed a player for `carkeys`. */
export const CAR_PICKUP = 15;
const PARKADE = Object.fromEntries(PARKADES.map((p) => [p.id, p]));
const garageOf = (s) => (s.garage ||= { cars: [] });
/** The parkade nearest a point ([x, z]), or the first for none. */
export const parkadeNear = (at) => (at ? PARKADES.reduce((b, p) => (Math.hypot(p.x - at[0], p.z - at[1]) < Math.hypot(b.x - at[0], b.z - at[1]) ? p : b)) : PARKADES[0]);

function buyCar(s, a, now, fix, cars) {
  if (!cars) return { ok: false, err: 'closed' };
  const c = vehiclePrice(a.car), paint = int(a.paint), w = s.wallet, g = garageOf(s);
  if (c == null || !(paint >= 0 && paint < CAR_PAINTS)) return { ok: false, err: 'bad_item' };
  if (g.cars.some((x) => x.id === a.car)) return { ok: false, err: 'owned' };
  if (c > w.cents) return { ok: false, err: 'funds' };
  const spot = parkadeNear(fix ? [fix.x, fix.z] : point(a.at)).id;
  w.cents -= c;
  g.cars.push({ id: a.car, paint, got: now, keys: 0, spot });
  return { ok: true, c, spot };
}

export function apply(s, a, { now, meter = null, rand = Math.random, server = false, trusted = false, worn = null, fix = null, gear = null, posters = POSTERS_OPEN, cars = CARS_OPEN, shop = SHOP_OPEN, tel = null, schools = null, rig = null }) {
  const w = s.wallet, bag = s.backpack, weather = weatherAt(now).kind;
  switch (a?.t) {
    case 'mastery': return { ok: false, err: 'server_only' };
    case 'earn': {
      const def = PAYOUTS[a.src], want = int(a.c);
      if (!def) return { ok: false, err: 'bad_source' };
      if (def.server && !trusted) return { ok: false, err: 'server_only' };
      if (!(want > 0)) return { ok: false, err: 'bad_amount' };
      let c = want;
      if (meter) c = draw((meter.pay ||= {}), a.src, def, Math.min(c, def.max), now);
      const clipped = c < want;
      if (gear) c += Math.floor((c * earnPct(gear, a.src)) / 100);
      c = Math.min(c, WALLET_MAX - w.cents);
      w.cents += c;
      return { ok: true, c, clipped };
    }
    case 'spend': {
      const c = int(a.c);
      if (!(c > 0)) return { ok: false, err: 'bad_amount' };
      if (c > w.cents) return { ok: false, err: 'funds' };
      w.cents -= c;
      return { ok: true, c };
    }
    case 'buy': {
      const c = Object.hasOwn(MERCH, a.id) ? MERCH[a.id] : null;
      if (!c) return { ok: false, err: 'bad_item' };
      if (w.owned.includes(a.id)) return { ok: false, err: 'owned' };
      if (c > w.cents) return { ok: false, err: 'funds' };
      w.cents -= c;
      w.owned.push(a.id);
      return { ok: true, c };
    }
    case 'hotpot': {
      const picks = Array.isArray(a.picks) && a.picks.length <= PICKS_MAX ? a.picks : [], guess = a.guess == null ? null : int(a.guess);
      if (!picks.length || picks.some((id) => typeof id !== 'string' || !Object.hasOwn(INGREDIENT, id)) || fillOf(picks) > 1 + 1e-9) return { ok: false, err: 'bad_item' };
      if (guess != null && !(guess > 0)) return { ok: false, err: 'bad_amount' };
      const g = picks.reduce((sum, id) => sum + Math.round(INGREDIENT[id].g * (1 + HOTPOT.vary * (rand() - rand()))), 0);
      if (g < HOTPOT.min) return { ok: false, err: 'light', g };
      const price = bowlPrice(g), off = guessOff(price, guess), c = price - Math.round(price * off);
      if (price > w.cents) return { ok: false, err: 'funds', price };
      w.cents -= c;
      return { ok: true, c, g, price, off };
    }
    case 'fare': {
      if (w.pass > now) return { ok: true, c: 0, free: true, until: w.pass };
      const fare = fareOf(gear, FARE.cents);
      const card = bag.items.filter((e) => isCompass(e) && cardBalance(e) >= fare).sort((x, y) => cardBalance(x) - cardBalance(y))[0];
      if (!card && fare > w.cents) return { ok: false, err: 'funds' };
      if (card) card.bal = cardBalance(card) - fare;
      else w.cents -= fare;
      w.pass = now + FARE.pass;
      return { ok: true, c: card ? 0 : fare, fare, ...(card ? { card: card.u } : {}), until: w.pass };
    }
    case 'stash': {
      const e = cleanItem(a.it);
      if (!e || !STASH.has(e.k)) return { ok: false, err: 'bad_item' };
      if (bag.items.length >= bagCap(bag)) return { ok: false, err: 'full' };
      if (meter) {
        const v = price(e);
        if (draw((meter.find ||= {}), e.k, FINDS[e.k], v, now) < v) return { ok: false, err: 'too_fast' };
      }
      return { ok: true, item: place(bag, e, a.u, now) };
    }
    case 'take':
      return { ok: true, items: remove(bag, (Array.isArray(a.us) ? a.us : []).filter((u) => !bag.items.some((x) => x.u === u && bound(x)))) };
    case 'pack': {
      const us = Array.isArray(a.us) ? a.us : [];
      const list = bag.items.filter((x) => us.includes(x.u));
      if (!list.length || list.some((x) => x.k !== 'produce')) return { ok: false, err: 'bad_item' };
      remove(bag, us);
      return { ok: true, item: place(bag, { k: 'basket', id: 'farm', items: list.map((x) => x.id) }, a.u, now) };
    }
    case 'sell': {
      const shop = SHOP[a.shop] ?? researchShop(a.shop, now), us = Array.isArray(a.us) ? a.us : [];
      if (!shop) return { ok: false, err: 'bad_shop' };
      const list = us.map((u) => bag.items.find((x) => x.u === u));
      if (!list.length || new Set(us).size < us.length || list.some((e) => !e || bound(e) || !buysItem(shop, e))) return { ok: false, err: 'bad_item' };
      if (list.some((e) => e.lk)) return { ok: false, err: 'locked' };
      const m = shopMod(shop, shopTags(hourAt(now), weather === 'rain' || weather === 'snow')), sat = (s.shops.sat[shop.id] ||= {});
      let c = 0;
      const half = GLUT.half * (gear?.mods?.glut ?? 1);
      for (const e of list) {
        const k = kindOf(e), n = satOf(s.shops, shop.id, k, now, half), q = quote(shop, e, m, n);
        c += gear ? Math.round(q * (1 + sellPct(gear, shop.id, e, now) / 100)) : q;
        sat[k] = [n + 1, now];
      }
      remove(bag, us);
      c = Math.min(c, WALLET_MAX - w.cents);
      w.cents += c;
      return { ok: true, c, n: list.length };
    }
    case 'boxbuy': {
      const box = BOX[a.id];
      if (!box) return { ok: false, err: 'bad_item' };
      if (a.shop === 'phone' ? !shop : a.shop !== box.shop) return { ok: false, err: a.shop === 'phone' ? 'closed' : 'bad_shop' };
      const qty = a.qty ?? 1;
      if (qty !== 1 && qty !== BOX_PACK) return { ok: false, err: 'bad_qty' };
      if (qty > 1 && !server) return { ok: false, err: 'server_only' };
      if (bag.items.length + qty > bagCap(bag)) return { ok: false, err: 'full' };
      const c = boxesPrice(box, s.closet, qty), intro = Math.min(qty, introLeft(box, s.closet));
      if (c > w.cents) return { ok: false, err: 'funds' };
      w.cents -= c;
      if (intro) (s.closet.intro ||= {})[box.tier] = (s.closet.intro[box.tier] || 0) + intro;
      if (qty === 1) return { ok: true, c, item: place(bag, { k: 'box', id: box.id }, a.u, now) };
      return { ok: true, c, boxes: Array.from({ length: qty }, () => place(bag, { k: 'box', id: box.id }, 0, now)) };
    }
    case 'bagbuy': {
      if (a.shop !== BAG.shop) return { ok: false, err: 'bad_shop' };
      const c = bagPrice(bag.up || 0);
      if (c == null) return { ok: false, err: 'max' };
      if (c > w.cents) return { ok: false, err: 'funds' };
      w.cents -= c;
      bag.up = (bag.up || 0) + 1;
      return { ok: true, c, cap: bagCap(bag) };
    }
    case 'posterbuy': {
      if (!posters) return { ok: false, err: 'closed' };
      if (a.shop !== POSTER.shop) return { ok: false, err: 'bad_shop' };
      if (postersOf(w) >= POSTER.max) return { ok: false, err: 'max' };
      if (POSTER.cents > w.cents) return { ok: false, err: 'funds' };
      w.cents -= POSTER.cents;
      w.posters = postersOf(w) + 1;
      return { ok: true, c: POSTER.cents, posters: w.posters };
    }
    case 'lease': {
      const unit = UNIT[a.unit], weeks = int(a.weeks), home = s.home, b = unit && pickBuilding(home, unit.id, a.b);
      if (!unit || unit.deal !== 'rent') return { ok: false, err: 'bad_unit' };
      if (!b) return { ok: false, err: 'bad_building' };
      if (!(weeks >= 1 && weeks <= HOME.ahead)) return { ok: false, err: 'bad_amount' };
      const from = home.unit === unit.id && home.until > now ? home.until : now, until = from + weeks * HOME.week;
      if (until > now + HOME.ahead * HOME.week) return { ok: false, err: 'ahead' };
      const c = rentOf(unit.id, weeks);
      if (c > w.cents) return { ok: false, err: 'funds' };
      const err = move(home, unit.id, b);
      if (err) return { ok: false, err };
      w.cents -= c;
      if (from === now) home.since = now;
      home.until = until;
      return { ok: true, c, until, since: home.since, key: syncKey(s, now) };
    }
    case 'homebuy': {
      const unit = UNIT[a.unit], home = s.home, c = homePrice(a.unit), b = unit && pickBuilding(home, unit.id, a.b);
      if (!unit || c == null) return { ok: false, err: 'bad_unit' };
      if (!b) return { ok: false, err: 'bad_building' };
      if (home.unit === unit.id && home.own) return { ok: false, err: 'owned' };
      if (c > w.cents) return { ok: false, err: 'funds' };
      const err = move(home, unit.id, b);
      if (err) return { ok: false, err };
      w.cents -= c;
      delete home.until;
      home.own = true;
      home.since = now;
      return { ok: true, c, key: syncKey(s, now) };
    }
    case 'homesell': {
      const home = s.home;
      if (!home.own) return { ok: false, err: 'not_owned' };
      if (home.items.length) return { ok: false, err: 'not_empty' };
      const c = Math.min(homeResale(home.unit), WALLET_MAX - w.cents);
      w.cents += c;
      s.home = freshHome();
      if (home.decor?.length) s.home.decor = packed(home.decor);
      syncKey(s);
      return { ok: true, c };
    }
    case 'homemove': {
      const home = s.home;
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (BUILDING[a.b]?.res !== UNIT[home.unit].res) return { ok: false, err: 'bad_building' };
      if (a.b === home.b) return { ok: false, err: 'same' };
      home.b = a.b;
      return { ok: true, c: 0, b: home.b };
    }
    case 'homepaint': {
      const home = s.home, c = int(a.c);
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (!(c >= 0 && c < PAINTS.length)) return { ok: false, err: 'bad_item' };
      if (c === (home.paint || 0)) return { ok: false, err: 'same' };
      if (HOME.paint > w.cents) return { ok: false, err: 'funds' };
      w.cents -= HOME.paint;
      if (c) home.paint = c;
      else delete home.paint;
      return { ok: true, c: HOME.paint };
    }
    case 'recall': {
      const home = s.home;
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (!bag.items.some((e) => e.k === 'key' && e.id === home.unit)) return { ok: false, err: 'no_key' };
      const wait = home.recall ? home.recall + RECALL.cooldown - now : 0;
      if (wait > 0) return { ok: false, err: 'cooldown', wait };
      home.recall = now;
      return { ok: true };
    }
    case 'decorbuy':
    case 'mktbuy': {
      if (a.t === 'mktbuy' && a.car !== undefined) return buyCar(s, a, now, fix, cars);
      const home = s.home, c = decorPrice(a.id);
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (DECOR_PIECE[a.id]?.print) return { ok: false, err: 'bad_item' };
      if (!DECOR_PIECE[a.id] || c == null || (a.t === 'mktbuy') !== !!DECOR_PIECE[a.id].store) return { ok: false, err: 'bad_item' };
      if ((home.decor?.length || 0) >= DECOR_OWN) return { ok: false, err: 'full' };
      if (c > w.cents) return { ok: false, err: 'funds' };
      w.cents -= c;
      (home.decor ||= []).push({ id: a.id });
      return { ok: true, c, i: home.decor.length - 1 };
    }
    case 'carkeys': {
      if (!cars) return { ok: false, err: 'closed' };
      const car = garageOf(s).cars.find((c) => c.id === a.id), spot = PARKADE[car?.spot];
      if (!car || car.keys) return { ok: false, err: 'bad_item' };
      if (server && !(fix && spot && Math.hypot(fix.x - spot.x, fix.z - spot.z) <= CAR_PICKUP)) return { ok: false, err: 'far' };
      car.keys = 1;
      delete car.spot;
      return { ok: true, id: car.id };
    }
    case 'decorplace': {
      const home = s.home, i = int(a.i), e = home.decor?.[i], piece = DECOR_PIECE[e?.id];
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (!piece) return { ok: false, err: 'bad_item' };
      const spot = decorSpot(home, piece, i, a.at);
      if (spot.err) return { ok: false, err: spot.err };
      putDecor(home, piece, i, spot.at);
      return { ok: true, at: spot.at };
    }
    case 'decorbuyplace': {
      const home = s.home, piece = DECOR_PIECE[a.id], c = decorPrice(a.id);
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (DECOR_PIECE[a.id]?.print) return { ok: false, err: 'bad_item' };
      if (!piece || c == null || piece.store) return { ok: false, err: 'bad_item' };
      if ((home.decor?.length || 0) >= DECOR_OWN) return { ok: false, err: 'own' };
      if (c > w.cents) return { ok: false, err: 'funds' };
      home.decor ||= [];
      const i = home.decor.length, spot = decorSpot(home, piece, i, a.at);
      if (spot.err) return { ok: false, err: spot.err };
      w.cents -= c;
      home.decor.push({ id: a.id });
      putDecor(home, piece, i, spot.at);
      return { ok: true, c, i, at: spot.at };
    }
    case 'homelights': {
      const home = s.home;
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (a.on) delete home.dark;
      else home.dark = 1;
      return { ok: true };
    }
    case 'decorlight': {
      const home = s.home, i = int(a.i), e = home.decor?.[i];
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (!e || !DECOR_PIECE[e.id]?.glow) return { ok: false, err: 'bad_item' };
      if (a.on) delete e.o;
      else e.o = 0;
      return { ok: true };
    }
    case 'decorclear': {
      const home = s.home, i = int(a.i), e = home.decor?.[i];
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (!e || e.s == null) return { ok: false, err: 'bad_item' };
      if (holding(home, i)) return { ok: false, err: 'under' };
      home.decor[i] = keep(e);
      return { ok: true };
    }
    case 'printadd': {
      const home = s.home, poster = posterId(a.poster);
      if (!trusted) return { ok: false, err: 'server_only' };
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (!poster) return { ok: false, err: 'bad_item' };
      if ((home.decor || []).some((e) => e.poster === poster)) return { ok: false, err: 'hung' };
      if ((home.decor || []).filter((e) => DECOR_PIECE[e.id]?.print).length >= PRINT.own) return { ok: false, err: 'prints' };
      if ((home.decor?.length || 0) >= DECOR_OWN) return { ok: false, err: 'own' };
      (home.decor ||= []).push({ id: 'print', poster });
      return { ok: true, i: home.decor.length - 1 };
    }
    case 'printdrop': {
      const home = s.home, i = int(a.i), e = home.decor?.[i];
      if (!trusted) return { ok: false, err: 'server_only' };
      if (!e || !DECOR_PIECE[e.id]?.print) return { ok: false, err: 'bad_item' };
      if (holding(home, i)) return { ok: false, err: 'under' };
      home.decor.splice(i, 1);
      return { ok: true, poster: e.poster };
    }
    case 'stockaway': {
      const home = s.home, n = int(a.n), P = UNIT_PLANS[home.unit];
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (!P || !stockOf(P)[n] || home.gone?.includes(n)) return { ok: false, err: 'bad_item' };
      home.gone = [...(home.gone || []), n].sort((x, y) => x - y);
      return { ok: true };
    }
    case 'stockback': {
      const home = s.home, n = int(a.n), P = UNIT_PLANS[home.unit];
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      if (!P || !home.gone?.includes(n)) return { ok: false, err: 'bad_item' };
      const why = stockFits(P, placed(home), n);
      if (why) return { ok: false, err: why };
      home.gone = home.gone.filter((x) => x !== n);
      if (!home.gone.length) delete home.gone;
      return { ok: true };
    }
    case 'stow': {
      const home = s.home, us = Array.isArray(a.us) ? a.us : [];
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      const list = us.map((u) => bag.items.find((x) => x.u === u));
      if (!list.length || new Set(us).size < us.length || list.some((e) => !e || bound(e))) return { ok: false, err: 'bad_item' };
      if (home.items.length + list.length > UNIT[home.unit].locker) return { ok: false, err: 'room' };
      home.items.push(...remove(bag, us));
      return { ok: true, n: list.length };
    }
    case 'unstow': {
      const home = s.home, us = Array.isArray(a.us) ? a.us : [];
      if (!keyLive(home, now)) return { ok: false, err: 'locked' };
      const set = new Set(us), list = home.items.filter((x) => set.has(x.u));
      if (!list.length || set.size < us.length || list.length < us.length) return { ok: false, err: 'bad_item' };
      if (bag.items.length + list.length > bagCap(bag)) return { ok: false, err: 'full' };
      home.items = home.items.filter((x) => !set.has(x.u));
      for (const e of list) place(bag, e, e.u, e.at, true);
      return { ok: true, n: list.length };
    }
    case 'rodbuy': {
      const rod = ROD[a.id];
      if (!rod) return { ok: false, err: 'bad_item' };
      if (a.shop !== rod.shop) return { ok: false, err: 'bad_shop' };
      if (w.owned.includes(rod.id)) return { ok: false, err: 'owned' };
      if (rod.price > w.cents) return { ok: false, err: 'funds' };
      w.cents -= rod.price;
      w.owned.push(rod.id);
      return { ok: true, c: rod.price };
    }
    case 'open': {
      if (!server) return { ok: false, err: 'server_only' };
      const it = bag.items.find((x) => x.u === a.u && x.k === 'box' && BOX[x.id]);
      if (!it) return { ok: false, err: 'no_box' };
      if (!roomFor(s.closet)) return { ok: false, err: 'full' };
      remove(bag, [it.u]);
      const got = receive(s.closet, rollBox(BOX[it.id], rand, s.closet), now, rand);
      if (autoMatch(bag.auto, got.piece, true)) got.piece.lk = 1;
      return { ok: true, out: { box: it.id, ...got } };
    }
    case 'piecebuy': {
      if (!server) return { ok: false, err: 'server_only' };
      if (!shop) return { ok: false, err: 'closed' };
      const p = PIECE[a.id], n = p?.ways?.length || p?.chroma?.length || 0;
      if (!p || !onSale(a.id, now)) return { ok: false, err: 'bad_item' };
      if (a.c != null && !(n && Number.isInteger(a.c) && a.c >= 0 && a.c < n)) return { ok: false, err: 'bad_item' };
      const c = a.c ?? (p.chroma ? 0 : undefined);
      if (s.closet.pieces.some((x) => x.id === a.id && x.c === c)) return { ok: false, err: 'owned' };
      if (!roomFor(s.closet)) return { ok: false, err: 'full' };
      const cost = pieceShopPrice(p);
      if (cost > w.cents) return { ok: false, err: 'funds' };
      w.cents -= cost;
      const got = receive(s.closet, { id: a.id, ...(c !== undefined ? { c } : {}), s: Math.floor(rand() * 1000) }, now, rand);
      if (autoMatch(bag.auto, got.piece, true)) got.piece.lk = 1;
      return { ok: true, c: cost, out: got };
    }
    case 'outfitbuy': {
      if (!server) return { ok: false, err: 'server_only' };
      if (!shop) return { ok: false, err: 'closed' };
      const b = bundlesOnSale(now).find((x) => x.id === a.id);
      if (!b) return { ok: false, err: 'bad_item' };
      const { missing, c: cost } = bundlePrice(b, s.closet);
      if (!missing.length) return { ok: false, err: 'owned' };
      if (s.closet.pieces.filter((x) => !x.q).length + missing.length > PIECES_MAX) return { ok: false, err: 'full' };
      if (cost > w.cents) return { ok: false, err: 'funds' };
      w.cents -= cost;
      const got = missing.map(([id, c]) => receive(s.closet, { id, ...(c !== undefined ? { c } : {}), s: Math.floor(rand() * 1000) }, now, rand).piece);
      for (const p of got) if (autoMatch(bag.auto, p, true)) p.lk = 1;
      return { ok: true, c: cost, out: { pieces: got } };
    }
    case 'lock': {
      const us = Array.isArray(a.us) ? a.us : [], ps = Array.isArray(a.ps) ? a.ps : [];
      const list = [...us.map((u) => bag.items.find((x) => x.u === u)), ...ps.map((u) => s.closet.pieces.find((x) => x.u === u))];
      if (!list.length || list.length > LOCK_MAX || new Set(us).size < us.length || new Set(ps).size < ps.length || list.some((x) => !x)) return { ok: false, err: 'bad_item' };
      for (const x of list) {
        if (a.on) x.lk = 1;
        else delete x.lk;
      }
      return { ok: true, n: list.length };
    }
    case 'autolock': {
      const rules = cleanRules(a.rules);
      if (!rules) return { ok: false, err: 'bad_rules' };
      const added = rules.filter((r) => !bag.auto.includes(r));
      bag.auto = rules;
      let n = 0;
      for (const x of bag.items) if (!x.lk && autoMatch(added, x)) { x.lk = 1; n++; }
      for (const x of s.closet.pieces) if (!x.lk && autoMatch(added, x, true)) { x.lk = 1; n++; }
      return { ok: true, n };
    }
    case 'piecesell': {
      const us = Array.isArray(a.us) ? a.us : [];
      if (!SHOP[a.shop]) return { ok: false, err: 'bad_shop' };
      const list = us.map((u) => s.closet.pieces.find((x) => x.u === u));
      if (!list.length || new Set(us).size < us.length || list.some((x) => !x || !PIECE[x.id])) return { ok: false, err: 'bad_item' };
      if (list.some((x) => x.lk)) return { ok: false, err: 'locked' };
      if (list.some((x) => pieceBound(PIECE[x.id]))) return { ok: false, err: 'bound' };
      if (!a.off && worn && us.some((u) => worn.has(u))) return { ok: false, err: 'worn' };
      const set = new Set(us), c = Math.min(list.reduce((sum, x) => sum + piecePrice(PIECE[x.id], x.c), 0), WALLET_MAX - w.cents);
      s.closet.pieces = s.closet.pieces.filter((x) => !set.has(x.u));
      w.cents += c;
      return { ok: true, c, n: list.length };
    }
    case 'cast': {
      if (!ZONES[a.zone]) return { ok: false, err: 'bad_zone' };
      if (bag.items.length >= bagCap(bag)) return { ok: false, err: 'full' };
      const rod = ROD[a.rod] && w.owned.includes(a.rod) ? masteryRig(ROD[a.rod], rig) : null;
      if (rod?.salt && ZONES[a.zone].fresh) return { ok: false, err: 'salt' };
      const old = meter?.line, stuck = old?.b && !old.hk ? snagAt(old, ROD[old.rod], ZONES[old.zone], old.w || []) : Infinity;
      if (stuck <= now - old?.at && now - old.at - stuck < SNAG.cut) return { ok: false, err: 'snagged' };
      const k = rod?.reach ?? 1, d = a.perfect ? (rod?.cast?.far ?? LINE.far) * k : num(a.d, LINE.near * k, LINE.far * k) ?? LINE.far * k;
      const at = point(a.at), from = point(a.p);
      if (a.boat && (!from || !seaAt(...from) || offshoreZone(...from) !== a.zone)) return { ok: false, err: 'bad_spot' };
      if (at && shipAt(at[0], at[1], now / 1000) >= 0) return { ok: false, err: 'bad_spot' };
      const thrown = at && from && Math.abs(Math.hypot(at[0] - from[0], at[1] - from[1]) - d) <= LINE.aim;
      const fz = thrown && !ZONES[a.zone].fresh && !rod?.scrap ? frenzyAt(now, ...at) : null;
      const dz = thrown && !ZONES[a.zone].fresh ? deepFrenzyAt(now, ...at) : null;
      if (from && !ZONES[a.zone].fresh && !saltCastFrom(...from, fz ? fz.zone : a.zone)) return { ok: false, err: 'far_coast' };
      if (rod?.deep && (!a.boat || coastDist(...from, rod.deep.off) < rod.deep.off)) return { ok: false, err: 'shallow' };
      const deep = !!from && !ZONES[a.zone].fresh && deepSea(...from);
      const sc = !!schools && deep && thrown && !dz && !fz && !!schools(now, ...at);
      if (deep && !seaOf(rod)) return { ok: false, err: 'deep_sea' };
      if (meter && a.boat && !(fix && (fix.mode === 'drive' || fix.mode === 'sit' || (fix.deck ?? charterAt(fix.x, fix.z, fix.at / 1000, BOAT_FISH.deck)) >= 0 || shipAt(fix.x, fix.z, fix.at / 1000, BOAT_FISH.deck) >= 0) && now - fix.at <= BOAT_FISH.fresh)) return { ok: false, err: 'no_fix' };
      if (meter && fix && from && Math.hypot(from[0] - fix.x, from[1] - fix.z) > (a.boat ? BOAT_FISH.near : BOAT_FISH.reach)) return { ok: false, err: 'bad_spot' };
      if (meter) {
        const wound = (meter.cast || 0) + Math.max(LINE.gap, meter.wind || 0);
        if (now >= wound && old && !(stuck <= now - old.at)) windIn(meter, (old.in ??= old.hk ? now : Math.min(now, old.at + biteAt(old, ROD[old.rod], old.w || []) + old.b.win + LINE.slow)));
        const free = Math.max(wound, meter.free || 0);
        if (now < free) return { ok: false, err: 'too_fast', free };
        const wm = gear?.mods?.reel ? 0 : (1000 * LINE.slack) / (LINE.reel * (!a.perfect && rod?.cast ? rod.cast.miss : 1));
        meter.cast = now;
        meter.wm = wm;
        meter.wind = wm * d;
      }
      const br = thrown && !fz && !rod?.scrap ? breachAt(now, ...at, meter ? LINE.late : 0) : null;
      const zone = ZONES[fz ? fz.zone : a.zone];
      const tags = conditions(zone, weather, now), real = new Set(tags), sk = meter?.sk || 0;
      const perfect = !!a.perfect && !(rod?.deep && deep);
      if (perfect) tags.add('perfect');
      if (rod?.deep) tags.add('deep');
      const far = perfect ? d : Math.min(d, (LINE.near + LINE.bar) * k), range = rangeOf(Math.min(far / Math.max(1, k), ZONES[a.zone].fresh || rod?.deep ? LINE.far : Infinity));
      const dp = rod?.deep && deep && !fz && !br && a.dr ? { r: range, t: [...tags], q: [...real] } : null;
      const dev = !meter && !!a.fab;
      const sea = deep && !rod?.deep ? seaOf(rod) : null, dd = sea?.band || 0;
      const line = { zone: zone.id, tags: LEARN.filter((t) => tags.has(t)), at: now, ...(sk ? { sk } : {}), ...(rod ? { rod: rod.id } : {}), ...(fz ? { fz: fz.id } : br ? { br: br.id } : {}), ...(dp ? { dp } : {}), ...(dd ? { dd } : {}), ...(sea?.snap ? { ds: 1 } : {}), ...(dz ? { dz: dz.id } : sc ? { sc: 1 } : {}), ...(a.boat ? { sea: deep ? 2 : 1 } : {}) };
      if (rod?.id === 'predator' && rig?.rank) line.rig = { path: rig.path, rank: rig.rank };
      fillLine(line, s, rod, zone, tags, real, rand, { fz, br, sk, range, deep, gear, dev, amb: !meter && (!!a.amb || dev), depth: dd, at: dp ? DROP_END : 0, dz: !!dz, sc });
      if (dev) line.fx = 1;
      if (meter) meter.line = line;
      return { ok: true, line: meter && dp ? { zone: line.zone, tags: line.tags, at: now, ...(sk ? { sk } : {}), rod: rod.id, dp: 1 } : line };
    }
    case 'drop': {
      const line = meter ? meter.line : a.line;
      if (!meter && !line) return { ok: true };
      if (!line?.dp || line.hk || line.dd != null) return { ok: false, err: 'no_line' };
      const el = now - line.at, sp = el > DROP_END + LINE.lag ? null : spoolOf(holdsOf(a.h, el), el), stop = sp ? sp.stop : el;
      if (meter && stop > el + LINE.lag) return { ok: false, err: 'early' };
      line.dd = sp?.band ?? 0;
      if (sp) {
        const tags = new Set(line.dp.t), perfect = sp.band >= SPOOL.perfect;
        if (perfect) {
          tags.add('perfect');
          if (!line.tags.includes('perfect')) line.tags.push('perfect');
        }
        fillLine(line, s, ROD[line.rod], ZONES[line.zone], tags, new Set(line.dp.q), rand, { sk: line.sk || 0, range: perfect ? rangeOf(LINE.far) : line.dp.r, deep: true, gear, dev: !!line.fx, depth: sp.band, at: Math.max(0, Math.min(el, stop)), dz: !!line.dz, sc: !!line.sc });
      }
      return { ok: true, line };
    }
    case 'hook': {
      if (!meter) return { ok: true };
      const line = meter.line;
      if (!line?.b || line.hk) return { ok: false, err: 'no_line' };
      const rod = ROD[line.rod], zone = ZONES[line.zone], w = rod?.tackle ? workOf(a.w, now - line.at) : [], bite = biteAt(line, rod, w);
      if (snagAt(line, rod, zone, w) < Math.min(bite, now - line.at)) {
        line.w = w;
        return { ok: false, err: 'snagged' };
      }
      if (fullHand(rod, zone, w, bite)) line.hh = 1;
      const t = now - line.at - bite, early = t < -LINE.lag;
      if ((early && !(t >= -LINE.lag - (rod?.tackle?.drop ?? 0))) || t > line.b.win + LINE.slow) {
        delete meter.line;
        const strict = rod?.strict;
        if (strict === 'any' || (strict === 'nibble' && t < 0)) meter.sk = 0;
        return { ok: false, err: t < 0 ? 'early' : 'late', free: windIn(meter, now, a.left) };
      }
      line.hk = now;
      line.hr = Math.max(num(a.r, 0, LINE.slow) ?? 0, t - LINE.lag, early ? -t - LINE.lag : 0);
      const ls = line.ds ? snapMs(rod, FISH[line.id].kind === 'junk' ? 0 : FISH[line.id].tier, rand) : null;
      if (ls != null) line.ls = ls;
      return { ok: true, ...(line.hh ? { hh: 1 } : {}), ...(ls != null ? { ls } : {}) };
    }
    case 'miss': {
      if (!meter) return { ok: true };
      const line = meter.line;
      if (!line?.b || line.hk) return { ok: false, err: 'no_line' };
      delete meter.line;
      const strict = ROD[line.rod]?.strict;
      if (strict === 'any' || (strict === 'nibble' && a.nib)) meter.sk = 0;
      return { ok: true, sk: meter.sk || 0, free: windIn(meter, now, a.left) };
    }
    case 'reelin': {
      if (!meter) return { ok: true };
      const line = meter.line;
      if (!line?.b) return { ok: false, err: 'no_line' };
      const rod = ROD[line.rod], el = now - line.at, sn = line.hk ? Infinity : snagAt(line, rod, ZONES[line.zone], workOf(a.w, el)), snag = sn <= el;
      if (snag && a.how !== 'cut' && a.how !== 'free') return { ok: false, err: 'snagged' };
      if (snag && a.how === 'free' && el - sn < freeMs(rod)) return { ok: false, err: 'too_fast' };
      delete meter.line;
      if (a.how === 'cut') {
        meter.cast = now;
        meter.wind = SNAG.cut;
        return { ok: true, snag };
      }
      return { ok: true, snag, free: windIn(meter, now, a.left) };
    }
    case 'land': {
      const line = meter ? meter.line : a.line;
      if (meter) delete meter.line;
      if (!line || !FISH[line.id] || !ZONES[line.zone]) return { ok: false, err: 'no_line' };
      if (meter && now - line.at < LINE.land) return { ok: false, err: 'too_fast' };
      const sp = FISH[line.id], graded = sp.kind !== 'junk' && sp.kind !== 'treasure';
      const where = { zone: line.zone, sea: line.sea ?? 0, shiny: line.shiny ? 1 : 0 };
      const lost = () => tel && graded && tel({ fish: line.id, tier: sp.tier, rod: line.rod ?? null, ...where, won: 0, hook: line.hk ? line.hr / 1000 : null, win: line.b?.win ? line.b.win / 1000 : null });
      if (!a.won) {
        if (meter) meter.sk = 0;
        lost();
        return { ok: true, sk: 0 };
      }
      if (meter && line.b && !line.hk) return { ok: false, err: 'no_hook' };
      const q = a.q && typeof a.q === 'object' ? a.q : {};
      if (meter && snapAt(line, q.w)) {
        meter.sk = 0;
        lost();
        return { ok: false, err: 'snapped' };
      }
      const c = catchOf(line.id, line.kg), rod = masteryRig(ROD[line.rod], line.rig) || null, fab = c.item.tier === 5;
      const reel = (meter && line.hk ? now - line.hk : num(q.t, 0, 6e5) ?? 6e5) / 1000, par = fab ? fabledPar(!!line.hh) : (parOf(c, !!line.hh) / paceOf(rod, c.item.kind === 'junk' ? 0 : c.item.tier)) * stretchAt(line.dd);
      if (meter && line.hk && reel < par * (rod?.par ?? LINE.par)) return { ok: false, err: 'too_fast' };
      if (meter && line.hk && line.ls != null && reel * 1000 > line.ls) {
        meter.sk = 0;
        lost();
        return { ok: false, err: 'snapped' };
      }
      const x = line.am && FISH[line.am.id];
      if (x && x.tier > c.item.tier && x.tier >= 3) {
        const k = temperOf(x), zone = ZONES[line.zone];
        const next = { id: x.id, kg: line.am.kg, shiny: !!line.am.shiny, zone: line.zone, tags: line.tags, at: now, b: { k, at: 0, nib: [], win: TEMPERS[k].win * 1000 }, hk: now + AMBUSH.beat, hr: 0, amb: line.id, ...(line.sea ? { sea: line.sea } : {}), ...(rod ? { rod: rod.id } : {}), ...(line.hh ? { hh: 1 } : {}), ...(line.dd ? { dd: line.dd } : {}), ...(line.ds ? { ds: 1 } : {}), ...(line.fx ? { fx: 1 } : {}) };
        if (line.rig) next.rig = line.rig;
        const ls = line.ds ? snapMs(rod, x.tier, rand) : null;
        if (ls != null) next.ls = ls;
        const fb = x.tier === 4 && fabledOf(zone, conditions(zone, weather, now), x, rod, rand, !meter && !!line.fx);
        if (fb) next.am = fb;
        const sr = x.tier === 5 && strainOf(rod, rand);
        if (sr) next.sr = sr;
        if (meter) meter.line = next;
        return { ok: true, ambush: next };
      }
      const gi = { hook: (meter && line.hk ? line.hr : num(q.r, 0, LINE.slow) ?? LINE.slow) / 1000, win: (line.b?.win ?? 0) / 1000, fight: num(q.f, 0, 1) ?? 0, snaps: rod?.fight?.red ? 0 : Math.max(0, (num(q.s, 0, 99) ?? 99) - (gear?.mods?.snaps || 0)), slack: num(q.l, 0, 99) ?? 99, miss: fab ? num(q.u, 0, 99) ?? 99 : 0, reel, par };
      const parts = gradeParts(c, gi), g = parts ? (line.hh && rod?.id === 'glass' ? Math.max(parts.g, HOT_HAND_FLOOR) : parts.g) : 0;
      if (tel && parts) tel({ fish: line.id, tier: c.item.tier, rod: rod?.id ?? null, ...where, won: 1, ...gi, ...parts, grade: g });
      if (meter) {
        meter.wind = 0;
        if (c.item.kind !== 'junk' && c.item.kind !== 'treasure') meter.sk = g >= 2 ? (meter.sk || 0) + 1 + (line.hh ? 1 : 0) : 0;
      }
      const tags = Array.isArray(line.tags) ? line.tags : [];
      const rec = recordCatch(s.fishbook, line, ZONES[line.zone].name, tags, now, g);
      const e = bag.items.length < bagCap(bag) && (fab ? cleanItem({ k: 'trophy', id: line.id, kg: line.kg, q: g || undefined }) : cleanItem({ k: FISH[line.id].release ? 'photo' : 'catch', id: line.id, kg: line.kg, shiny: line.shiny, m: line.m, q: g || undefined }));
      const pay = fab ? Math.min(fabledBounty(line.id, g), WALLET_MAX - w.cents) : 0;
      w.cents += pay;
      const item = e ? place(bag, e, a.u, now) : null;
      const two = item && twinOf(rod, line, rand) && bag.items.length < bagCap(bag) ? place(bag, cleanItem({ ...e }), null, now) : null;
      return { ok: true, line, g, ...(meter ? { sk: meter.sk || 0 } : {}), ...rec, ...(fab ? { c: pay } : {}), ...(item ? { item } : {}), ...(two ? { twin: two } : {}) };
    }
    case 'forage': {
      const spec = FUNGUS[a.id];
      if (!spec) return { ok: false, err: 'bad_item' };
      if (spec.rainOnly && !rainedBetween(Math.floor(now / SPAWN_WINDOW) * SPAWN_WINDOW - HOUR * (1 + (gear?.mods?.rain || 0)), now)) return { ok: false, err: 'no_rain' };
      if (bag.items.length >= bagCap(bag)) return { ok: false, err: 'full' };
      const [lo, hi] = spec.kg;
      const mass = meter || !Number.isFinite(a.kg) ? Math.min(hi * 1.25, (lo + (hi - lo) * Math.pow(rand(), 1.5)) * (weather === 'rain' ? 1.2 : 1)) : num(a.kg, lo, hi * 1.25);
      const kg = mass < 0.1 ? Math.round(mass * 1000) / 1000 : Math.round(mass * 10) / 10;
      const e = { k: 'fungi', id: spec.id, kg };
      if (meter) {
        const v = price(e);
        if (draw((meter.find ||= {}), 'fungi', FINDS.fungi, v, now) < v) return { ok: false, err: 'too_fast' };
      }
      const prev = s.fungi.best[spec.id] ?? null;
      s.fungi.count++;
      if (prev == null || kg > prev) s.fungi.best[spec.id] = kg;
      return { ok: true, kg, prev, item: place(bag, e, a.u, now) };
    }
    case 'plant': {
      const crop = CROP[a.crop], id = typeof a.id === 'string' && /^[\w-]{1,40}$/.test(a.id) ? a.id : null;
      if (!crop || !id || s.plots[id]) return { ok: false, err: 'bad_item' };
      if (Object.keys(s.plots).length >= MAX_PLANTS) return { ok: false, err: 'full' };
      const seed = bag.items.filter((x) => x.k === 'seed' && x.id === crop.id).sort((x, y) => x.at - y.at || String(x.s).localeCompare(String(y.s)))[0];
      if (!seed) return { ok: false, err: 'no_seed' };
      remove(bag, [seed.u]);
      s.plots[id] = { crop: crop.id, stage: 0, at: now };
      return { ok: true, seed };
    }
    case 'order': {
      if (!SLOTS[a.slot]) return { ok: false, err: 'bad_item' };
      const win = windowOf(a.slot, now), key = keyOf(a.slot, win), us = Array.isArray(a.us) ? a.us : [];
      if (s.orders.done[key]) return { ok: false, err: 'done' };
      const list = us.map((u) => bag.items.find((x) => x.u === u));
      if (new Set(us).size < us.length || list.some((e) => !e || bound(e)) || !satisfies(orderAt(a.slot, win), list)) return { ok: false, err: 'bad_item' };
      const c = payOf(orderAt(a.slot, win), list);
      if (meter && draw((meter.pay ||= {}), 'order', ORDER_PAY, c, now) < c) return { ok: false, err: 'too_fast' };
      remove(bag, us);
      const paid = c + (gear ? Math.floor((c * incomePct(gear, 'orderPay')) / 100) : 0);
      for (const k of Object.keys(s.orders.done)) if (Number(k.split(':')[1]) < windowOf(Number(k[0]), now)) delete s.orders.done[k];
      s.orders.done[key] = 1;
      w.cents += Math.min(paid, WALLET_MAX - w.cents);
      return { ok: true, c: paid, n: list.length, slot: a.slot };
    }
    case 'tend': {
      const p = s.plots[a.id];
      if (!p) return { ok: false, err: 'no_plot' };
      if (p.stage >= STAGES[CROP[p.crop].tier]) return { ok: false, err: 'ripe' };
      if (meter && now - p.at < TEND_MS - 5000) return { ok: false, err: 'too_soon' };
      p.stage++;
      p.at = now;
      return { ok: true, stage: p.stage };
    }
    case 'harvest': {
      const p = s.plots[a.id], crop = p && CROP[p.crop];
      if (!p) return { ok: false, err: 'no_plot' };
      if (p.stage < STAGES[crop.tier]) return { ok: false, err: 'not_ripe' };
      if (bag.items.length >= bagCap(bag)) return { ok: false, err: 'full' };
      const [lo, hi] = crop.range;
      const v = meter || !Number.isFinite(a.v) ? lo + (hi - lo) * (0.15 + rand() * 0.85) : num(a.v, lo, hi);
      delete s.plots[a.id];
      const item = place(bag, { k: 'garden', id: crop.id, v: Math.round(v * 100) / 100 }, a.u, now);
      const back = meter && gear?.mods?.seed && bag.items.length < bagCap(bag) && rand() < gear.mods.seed ? place(bag, { k: 'seed', id: crop.id }, null, now) : null;
      return { ok: true, v, item, ...(back ? { back } : {}) };
    }
  }
  return { ok: false, err: 'bad_action' };
}

/**
 * Sorts a saved economy into a state the rules can run on: an item that isn't in a registry is dropped and
 * sizes are held to range (cleanItem), and the balance is held to `cap`. Used for the one-time import of a
 * device's local progress and for every state the server reads.
 */
/** A saved backpack or locker item as the rules keep it (a basket keeps its produce list), or null. */
function keptItem(it) {
  const e = it?.k === 'basket' && it.id === 'farm' && Array.isArray(it.items)
    ? { k: 'basket', id: 'farm', items: it.items.filter((id) => itemOf({ k: 'produce', id })).slice(0, 40) }
    : cleanItem(it);
  if (e && it.lk) e.lk = 1;
  return e;
}

export function cleanState(src, cap = WALLET_MAX) {
  const s = fresh();
  const w = src?.wallet;
  s.wallet.cents = Math.max(0, Math.min(cap, Math.round(Number(w?.cents) || 0)));
  s.wallet.owned = Array.isArray(w?.owned) ? [...new Set(w.owned.filter((id) => Object.hasOwn(MERCH, id) || ROD[id]))] : [];
  if (Number.isSafeInteger(w?.pass) && w.pass > 0) s.wallet.pass = w.pass;
  if (Number.isInteger(w?.posters)) s.wallet.posters = Math.max(0, Math.min(POSTER.max, w.posters));
  const items = Array.isArray(src?.backpack?.items) ? src.backpack.items : [];
  const up = Math.max(0, Math.min(BAG_UPS, Math.floor(Number(src?.backpack?.up)) || 0));
  if (up) s.backpack.up = up;
  const auto = cleanRules(src?.backpack?.auto);
  for (const it of items.filter((x) => !bound(x)).slice(0, bagCap(s.backpack))) {
    const e = keptItem(it);
    if (e && !auto && autoMatch(AUTO_DEFAULT, e)) e.lk = 1;
    if (e) place(s.backpack, e, it.u, Number.isFinite(it.at) ? it.at : 0, true);
  }
  for (const it of items.filter((x) => x?.k === 'award').slice(0, AWARDS_MAX)) {
    const e = cleanItem(it);
    if (e) place(s.backpack, e, it.u, Number.isFinite(it.at) ? it.at : 0, true);
  }
  if (auto) s.backpack.auto = auto;
  const h = src?.home;
  if (UNIT[h?.unit]) {
    s.home.unit = h.unit;
    s.home.b = buildingFor(h.unit, h.b);
    if (h.own === true && UNIT[h.unit].deal === 'buy') s.home.own = true;
    else if (Number.isSafeInteger(h.until) && h.until > 0) s.home.until = h.until;
    if (Number.isInteger(h.paint) && h.paint > 0 && h.paint < PAINTS.length) s.home.paint = h.paint;
    if (Number.isSafeInteger(h.recall) && h.recall > 0) s.home.recall = h.recall;
    if (h.dark === 1) s.home.dark = 1;
    if (Number.isSafeInteger(h.since) && h.since > 0) s.home.since = h.since;
    else if (s.home.until > HOME.week) s.home.since = s.home.until - HOME.week;
    const key = items.find((x) => x?.k === 'key' && x.id === h.unit);
    syncKey(s, Number.isFinite(key?.at) ? key.at : 0, Number.isInteger(key?.u) ? key.u : undefined);
  }
  const posters = new Set();
  const decor = (Array.isArray(h?.decor) ? h.decor : []).filter((e) => DECOR_PIECE[e?.id] && (!DECOR_PIECE[e.id].print || (posterId(e.poster) && !posters.has(e.poster) && posters.add(e.poster).size <= PRINT.own)))
    .slice(0, DECOR_OWN).map((e) => ({ ...keep(e), at: e }));
  const stock = stockOf(UNIT_PLANS[s.home.unit]).length, gone = [...new Set((Array.isArray(h?.gone) ? h.gone : []).filter((n) => Number.isInteger(n) && n >= 0 && n < stock))].sort((x, y) => x - y);
  if (gone.length) s.home.gone = gone;
  if (decor.length) {
    s.home.decor = packed(decor);
    const P = UNIT_PLANS[s.home.unit], cap = decorCap(s.home.unit), low = (e) => (Number.isFinite(e.at.y) ? e.at.y : 0);
    decor.map((e, i) => [e, i]).sort(([a], [b]) => low(a) - low(b)).forEach(([{ id, at }, i]) => {
      const piece = DECOR_PIECE[id], out = placed(s.home), spot = P && at.s != null ? seat(piece, P, Number(at.s), Number(at.t), at.r, { k: at.k, y: at.y, placed: out, gone }) : null;
      if (!spot || out.length >= cap || (piece.kind === 'bed' && out.some((o) => o.piece.kind === 'bed')) || (piece.print && out.filter((o) => o.piece.print).length >= PRINT.out)) return;
      if (!fits(P, out, piece, spot, gone)) s.home.decor[i] = { ...s.home.decor[i], ...(piece.glow && at.o === 0 ? { o: 0 } : {}), ...spot };
    });
  }
  const taken = new Set(s.backpack.items.map((x) => x.u));
  for (const it of (Array.isArray(h?.items) ? h.items : []).filter((x) => !bound(x)).slice(0, LOCKER_MAX)) {
    const e = keptItem(it), u = Number.isInteger(it?.u) && it.u > 0 && it.u <= UID_MAX && !taken.has(it.u) ? it.u : null;
    if (!e || !u) continue;
    taken.add(u);
    s.home.items.push({ ...e, u, at: Number.isFinite(it.at) ? it.at : 0 });
  }
  s.backpack.next = Math.max(s.backpack.next, ...s.home.items.map((x) => x.u + 1), Math.min(UID_MAX, Math.round(Number(src?.backpack?.next) || 1)));
  const sat = src?.shops?.sat;
  if (sat && typeof sat === 'object') {
    for (const id of Object.keys(sat)) {
      if (!SHOP[id] || !sat[id] || typeof sat[id] !== 'object') continue;
      for (const [k, v] of Object.entries(sat[id])) if (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1])) (s.shops.sat[id] ||= {})[k.slice(0, 64)] = [Math.max(0, Math.min(1e4, v[0])), v[1]];
    }
  }
  const fb = src?.fishbook;
  if (fb?.species && typeof fb.species === 'object') {
    for (const [id, e] of Object.entries(fb.species)) if (FISH[id] && e && typeof e === 'object' && Number.isFinite(e.n)) s.fishbook.species[id] = e;
    s.fishbook.total = Math.max(0, Math.round(Number(fb.total) || 0));
  }
  const fg = src?.fungi;
  s.fungi.count = Math.max(0, Math.round(Number(fg?.count) || 0));
  if (fg?.best && typeof fg.best === 'object') for (const [id, kg] of Object.entries(fg.best)) if (FUNGUS[id] && Number.isFinite(kg)) s.fungi.best[id] = kg;
  if (src?.plots && typeof src.plots === 'object') {
    for (const [id, p] of Object.entries(src.plots).slice(0, MAX_PLANTS)) if (CROP[p?.crop] && Number.isInteger(p.stage) && Number.isFinite(p.at)) s.plots[id.slice(0, 40)] = { crop: p.crop, stage: Math.max(0, Math.min(STAGES[CROP[p.crop].tier], p.stage)), at: p.at };
  }
  for (const k of Object.keys(src?.orders?.done || {}).slice(0, 8)) if (/^[0-3]:\d{1,9}$/.test(k)) s.orders.done[k] = 1;
  s.closet = cleanCloset(src?.closet);
  for (const car of Array.isArray(src?.garage?.cars) ? src.garage.cars : []) {
    if (vehiclePrice(car?.id) == null || s.garage.cars.some((x) => x.id === car.id)) continue;
    const keys = car.keys ? 1 : 0, spot = PARKADE[car.spot] ? car.spot : parkadeNear(null).id;
    s.garage.cars.push({ id: car.id, paint: Number.isInteger(car.paint) && car.paint >= 0 && car.paint < CAR_PAINTS ? car.paint : 0, got: Number.isSafeInteger(car.got) ? car.got : 0, keys, ...(keys ? {} : { spot }) });
  }
  if (!auto) for (const x of s.closet.pieces) if (autoMatch(AUTO_DEFAULT, x, true)) x.lk = 1;
  return s;
}
