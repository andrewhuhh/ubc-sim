// The economy's rules: what each action does to the wallet, the backpack and the shops' memory of what they
// bought. The Worker (server/econ.js) runs them as the authority, with its own clock, its own meters and
// its own prices; the browser (net/ledger.js) runs the same rules to predict the result before the server
// answers. Pure: it imports only registries, so Node, the Worker and the browser all load it as is.
import { price, category, itemOf } from './prices.js';
import { SHOPS, TIMES } from '../activities/shops/shopdata.js';
import { BOOKSTORE } from '../activities/venues/venuedata.js';

export const WALLET_MAX = 10_000_000;
export const BAG_MAX = 500;
const UID_MAX = 2 ** 31 - 1;

/** How shops' prices drop as you sell them the same thing: half-life, slope and floor (shops.js shows them). */
export const GLUT = { half: 20 * 60e3, slope: 0.15, floor: 0.3 };

/**
 * Money that activities pay out, in cents. `max` caps one payout; the meter is a token bucket per source
 * (`burst` cents, refilling `perMin` a minute) that a payout draws from. Casino games pay from what was
 * staked at them instead (`stake`: the most a payout may return per cent staked since the last payout).
 */
export const PAYOUTS = {
  cairn: { max: 1000, burst: 3000, perMin: 1000 },
  hack: { max: 1000, burst: 3000, perMin: 1000 },
  stormwall: { max: 800, burst: 2400, perMin: 800 },
  pong: { max: 600, burst: 1800, perMin: 600 },
  trail6: { max: 600, burst: 1800, perMin: 600 },
  bluechip: { max: 6000, burst: 12000, perMin: 4000 },
  dance: { max: 4000, burst: 8000, perMin: 3000 },
  paintball: { max: 200, burst: 2000, perMin: 600 },
  blackjack: { stake: 2.5 },
  dice: { stake: 4 },
  roulette: { stake: 36 },
  poker: { stake: 6 },
};

/** Value of items that may be added to the backpack, in cents, per item kind: a token bucket like PAYOUTS. */
export const FINDS = {
  catch: { burst: 80000, perMin: 6000 },
  fungi: { burst: 20000, perMin: 3000 },
  produce: { burst: 5000, perMin: 1500 },
  garden: { burst: 20000, perMin: 3000 },
  seed: { burst: 2000, perMin: 400 },
};

/** Fares for vehicles that charge to unlock, by vehicle kind (world/vehicles.js `fee`), in cents. */
export const RIDES = { scooter: 100 };

const BOOK = Object.fromEntries(BOOKSTORE.items.map((it) => [it.id, it]));
const SHOP = Object.fromEntries(SHOPS.map((s) => [s.id, s]));

/** An empty economy. */
export const fresh = () => ({ wallet: { cents: 0, owned: [] }, backpack: { v: 1, next: 1, items: [] }, shops: { v: 1, sat: {} } });

const int = (v) => (Number.isInteger(v) ? v : NaN);
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
const kindOf = (e) => e.k + ':' + e.id;

/** The time and weather tags a shop's prices react to, from an hour (0 to 24, Vancouver time) and the weather. */
export function shopTags(hour, wet) {
  const out = new Set([wet ? 'wet' : 'dry']);
  for (const [t, [a, b]] of Object.entries(TIMES)) if (a !== b && (a < b ? hour >= a && hour < b : hour >= a || hour < b)) out.add(t);
  return out;
}

export const shopMod = (shop, tags) => Object.entries(shop.mod).reduce((m, [t, v]) => (tags.has(t) ? m * v : m), 1);

/** How much of a kind the shop has bought lately, decayed by GLUT.half. */
export function satOf(shops, shopId, key, now) {
  const s = shops.sat[shopId]?.[key];
  return s ? s[0] * Math.pow(0.5, (now - s[1]) / GLUT.half) : 0;
}

/** The price a shop pays for one item when it has bought `sat` of its kind lately, in cents (0 when it doesn't buy it). */
export function quote(shop, e, m, sat) {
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
  if (it.k === 'catch' || it.k === 'fungi') {
    const kg = def.kg && num(it.kg, def.kg[0], def.kg[1] * (it.k === 'fungi' ? 1.25 : 1));
    if (kg !== undefined) e.kg = Math.round(kg * 1000) / 1000;
    if (it.shiny && def.shiny) e.shiny = true;
    if (typeof it.m === 'string' && def.msgs) e.m = it.m.slice(0, 200);
  }
  if (it.k === 'garden') {
    const v = def.range && num(it.v, def.range[0], def.range[1]);
    if (v !== undefined) e.v = Math.round(v * 100) / 100;
  }
  if (it.k === 'seed' && typeof it.s === 'string') e.s = it.s.slice(0, 40);
  return e;
}

/** Draws `want` from a token bucket kept in `meter[key]` and returns what it allowed. */
function draw(meter, key, { burst, perMin }, want, now) {
  const b = meter[key] || { at: now, left: burst };
  const left = Math.min(burst, b.left + (perMin * Math.max(0, now - b.at)) / 60000);
  const got = Math.max(0, Math.min(want, Math.floor(left)));
  meter[key] = { at: now, left: left - got };
  return got;
}

function place(bag, e, u, at) {
  const uid = Number.isInteger(u) && u > 0 && u <= UID_MAX && !bag.items.some((x) => x.u === u) ? u : bag.next;
  const item = { ...e, u: uid, at };
  bag.items.push(item);
  bag.next = Math.max(bag.next, uid + 1);
  return item;
}

function remove(bag, us) {
  const set = new Set(Array.isArray(us) ? us : []), out = bag.items.filter((x) => set.has(x.u));
  if (out.length) bag.items = bag.items.filter((x) => !set.has(x.u));
  return out;
}

/**
 * Applies one action to an economy state, in place. `ctx.now` is the clock; `ctx.meter` (the server's
 * bookkeeping: payout and find buckets and casino stakes) turns on the limits, which only the server applies.
 * Returns { ok: true, ... } with what happened, or { ok: false, err } and leaves the state as it was.
 *
 * Actions: { t: 'earn', src, c } a payout; { t: 'spend', src, c }; { t: 'buy', id } a Bookstore item; { t: 'ride', kind } a vehicle fare;
 * { t: 'stash', it, u } an item found or grown; { t: 'take', us } items used up; { t: 'pack', us, u } farm
 * produce into a basket; { t: 'sell', shop, us, h, wet } items to a shop at hour h.
 */
export function apply(s, a, { now, meter = null }) {
  const w = s.wallet, bag = s.backpack;
  switch (a?.t) {
    case 'earn': {
      const def = PAYOUTS[a.src], want = int(a.c);
      if (!def) return { ok: false, err: 'bad_source' };
      if (!(want > 0)) return { ok: false, err: 'bad_amount' };
      let c = want;
      if (meter && def.stake) {
        const st = (meter.stake ||= {});
        c = Math.min(c, Math.floor((st[a.src] || 0) * def.stake));
        st[a.src] = 0;
      } else if (meter) c = draw((meter.pay ||= {}), a.src, def, Math.min(c, def.max), now);
      c = Math.min(c, WALLET_MAX - w.cents);
      w.cents += c;
      return { ok: true, c, clipped: c < want };
    }
    case 'spend': {
      const c = int(a.c);
      if (!(c > 0)) return { ok: false, err: 'bad_amount' };
      if (c > w.cents) return { ok: false, err: 'funds' };
      w.cents -= c;
      if (meter && PAYOUTS[a.src]?.stake) (meter.stake ||= {})[a.src] = ((meter.stake || {})[a.src] || 0) + c;
      return { ok: true, c };
    }
    case 'buy': {
      const it = BOOK[a.id];
      if (!it) return { ok: false, err: 'bad_item' };
      if (w.owned.includes(it.id)) return { ok: false, err: 'owned' };
      if (it.price > w.cents) return { ok: false, err: 'funds' };
      w.cents -= it.price;
      w.owned.push(it.id);
      return { ok: true, c: it.price };
    }
    case 'ride': {
      const c = RIDES[a.kind];
      if (!c) return { ok: false, err: 'bad_item' };
      if (c > w.cents) return { ok: false, err: 'funds' };
      w.cents -= c;
      return { ok: true, c };
    }
    case 'stash': {
      const e = cleanItem(a.it);
      if (!e) return { ok: false, err: 'bad_item' };
      if (bag.items.length >= BAG_MAX) return { ok: false, err: 'full' };
      if (meter) {
        const v = price(e);
        if (draw((meter.find ||= {}), e.k, FINDS[e.k], v, now) < v) return { ok: false, err: 'too_fast' };
      }
      return { ok: true, item: place(bag, e, a.u, now) };
    }
    case 'take':
      return { ok: true, items: remove(bag, a.us) };
    case 'pack': {
      const us = Array.isArray(a.us) ? a.us : [];
      const list = bag.items.filter((x) => us.includes(x.u));
      if (!list.length || list.some((x) => x.k !== 'produce')) return { ok: false, err: 'bad_item' };
      remove(bag, us);
      return { ok: true, item: place(bag, { k: 'basket', id: 'farm', items: list.map((x) => x.id) }, a.u, now) };
    }
    case 'sell': {
      const shop = SHOP[a.shop], us = Array.isArray(a.us) ? a.us : [];
      if (!shop) return { ok: false, err: 'bad_shop' };
      const list = us.map((u) => bag.items.find((x) => x.u === u));
      if (!list.length || new Set(us).size < us.length || list.some((e) => !e || !shop.buys[category(e)] || !itemOf(e))) return { ok: false, err: 'bad_item' };
      const m = shopMod(shop, shopTags(num(a.h, 0, 24) ?? 12, !!a.wet)), sat = (s.shops.sat[shop.id] ||= {});
      let c = 0;
      for (const e of list) {
        const k = kindOf(e), n = satOf(s.shops, shop.id, k, now);
        c += quote(shop, e, m, n);
        sat[k] = [n + 1, now];
      }
      remove(bag, us);
      c = Math.min(c, WALLET_MAX - w.cents);
      w.cents += c;
      return { ok: true, c, n: list.length };
    }
  }
  return { ok: false, err: 'bad_action' };
}

/**
 * Sorts a saved economy into a state the rules can run on: an item that isn't in a registry is dropped and
 * sizes are held to range (cleanItem), and the balance is held to `cap`. Used for the one-time import of a
 * device's local progress and for every state the server reads.
 */
export function cleanState(src, cap = WALLET_MAX) {
  const s = fresh();
  const w = src?.wallet;
  s.wallet.cents = Math.max(0, Math.min(cap, Math.round(Number(w?.cents) || 0)));
  s.wallet.owned = Array.isArray(w?.owned) ? [...new Set(w.owned.filter((id) => BOOK[id]))] : [];
  const items = Array.isArray(src?.backpack?.items) ? src.backpack.items : [];
  for (const it of items.slice(0, BAG_MAX)) {
    const e = it?.k === 'basket' && it.id === 'farm' && Array.isArray(it.items)
      ? { k: 'basket', id: 'farm', items: it.items.filter((id) => itemOf({ k: 'produce', id })).slice(0, 40) }
      : cleanItem(it);
    if (e) place(s.backpack, e, it.u, Number.isFinite(it.at) ? it.at : 0);
  }
  s.backpack.next = Math.max(s.backpack.next, Math.min(UID_MAX, Math.round(Number(src?.backpack?.next) || 1)));
  const sat = src?.shops?.sat;
  if (sat && typeof sat === 'object') {
    for (const id of Object.keys(sat)) {
      if (!SHOP[id] || !sat[id] || typeof sat[id] !== 'object') continue;
      for (const [k, v] of Object.entries(sat[id])) if (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1])) (s.shops.sat[id] ||= {})[k.slice(0, 64)] = [Math.max(0, Math.min(1e4, v[0])), v[1]];
    }
  }
  return s;
}
