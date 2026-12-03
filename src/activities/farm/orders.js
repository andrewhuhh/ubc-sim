import { BY_ID as CROP, hash, random } from './farmloot.js';
import { pickable } from './farmproduce.js';
import { price } from '../../economy/prices.js';
import { gameAt } from '../../core/gametime.js';

const MIN = 60_000;

/** The market's four standing orders. Each slot has its own window on the server's clock and pays `mult` times what the items would sell for. */
export const SLOTS = [
  { id: 'pick', title: 'Market stall', len: 10 * MIN, mult: 3.5 },
  { id: 'basket', title: 'Packed basket', len: 15 * MIN, mult: 3.5 },
  { id: 'grow', title: 'Grower', len: 20 * MIN, mult: 3 },
  { id: 'prize', title: 'Prize crop', len: 60 * MIN, mult: 3.5 },
];

/** Where the money for orders comes from: a token bucket in cents like PAYOUTS, kept apart so orders never starve other payouts. */
export const ORDER_PAY = { burst: 60000, perMin: 3000 };

export const windowOf = (slot, now) => Math.floor(now / SLOTS[slot].len);
export const endsAt = (slot, win) => (win + 1) * SLOTS[slot].len;
export const keyOf = (slot, win) => slot + ':' + win;

/**
 * The order in a slot's window, the same for everyone. 'produce' wants picked produce by id (only what is ripe in that
 * window's game month), 'basket' a packed basket with enough items and kinds, 'garden' a grown crop of a category
 * (any when `cat` is null) at `tier` or above.
 */
export function orderAt(slot, win) {
  const rand = random(hash('order:' + slot + ':' + win));
  if (slot === 0) {
    const pool = pickable(gameAt(win * SLOTS[0].len).month + 1), a = pool[Math.floor(rand() * pool.length)];
    const rest = pool.filter((id) => id !== a), b = rest[Math.floor(rand() * rest.length)];
    return { slot, win, kind: 'produce', need: [a, b].filter(Boolean).map((id) => ({ id, n: 10 + Math.floor(rand() * 5) })) };
  }
  if (slot === 1) {
    const pool = pickable(gameAt(win * SLOTS[1].len).month + 1);
    return { slot, win, kind: 'basket', min: 8 + Math.floor(rand() * 3), kinds: Math.min(pool.length, 3 + Math.floor(rand() * 2)) };
  }
  if (slot === 2) return { slot, win, kind: 'garden', cat: rand() < 0.67 ? 'Vegetables' : 'Flowers', tier: 0 };
  return { slot, win, kind: 'garden', cat: null, tier: 2 };
}

const fitsCrop = (o, e) => e.k === 'garden' && CROP[e.id] && (!o.cat || CROP[e.id].category === o.cat) && CROP[e.id].tier >= o.tier;
const fitsBasket = (o, e) => e.k === 'basket' && e.id === 'farm' && e.items.length >= o.min && new Set(e.items).size >= o.kinds;

/** Whether exactly these backpack items fill the order. */
export function satisfies(o, list) {
  if (o.kind === 'produce') {
    const want = Object.fromEntries(o.need.map((x) => [x.id, x.n]));
    return list.length === o.need.reduce((s, x) => s + x.n, 0) && list.every((e) => e.k === 'produce' && want[e.id]-- > 0);
  }
  if (list.length !== 1) return false;
  return o.kind === 'basket' ? fitsBasket(o, list[0]) : fitsCrop(o, list[0]);
}

/** The items to hand over for an order, or null: the held one if it fits, else the cheapest that does. `held` is a backpack uid. */
export function pickFor(o, items, held) {
  if (o.kind === 'produce') {
    const out = o.need.flatMap((x) => items.filter((e) => e.k === 'produce' && e.id === x.id).slice(0, x.n));
    return satisfies(o, out) ? out : null;
  }
  const fits = items.filter((e) => (o.kind === 'basket' ? fitsBasket(o, e) : fitsCrop(o, e)));
  const best = fits.find((e) => e.u === held) || fits.sort((a, b) => price(a) - price(b))[0];
  return best ? [best] : null;
}

/** What the market pays for these items, in cents. */
export const payOf = (o, list) => Math.round(list.reduce((s, e) => s + price(e), 0) * SLOTS[o.slot].mult);
