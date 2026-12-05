import { economy, act, preview, onEconomy, postersOpen } from '../net/ledger.js';

export { postersOpen };
import { BAG, POSTER, bagCap, bagPrice, boxPrice, boxesPrice, introLeft } from './prices.js';
import { postersOf } from './actions.js';

const listeners = new Set();
let shown = economy().backpack.items;

onEconomy((s, a, r) => {
  if (s.backpack.items === shown || JSON.stringify(s.backpack.items) === JSON.stringify(shown)) return;
  shown = s.backpack.items;
  for (const fn of listeners) fn(shown, r?.item ?? null);
});

export const items = () => economy().backpack.items;

/** The backpack's room, with its upgrades. */
export const room = () => bagCap(economy().backpack);

/** What the next backpack upgrade costs, in cents, or null once it is full size. */
export const nextBag = () => bagPrice(economy().backpack.up || 0);

/** What a full backpack says, everywhere one refuses an item. */
export const FULL = [{ text: 'Backpack full', intent: 'warn' }, ' · more room at the Bookstore'];

/** Buys the next backpack upgrade at the Bookstore. Returns { ok, c, cap } or { ok: false, err }. */
export const buyBag = () => act({ t: 'bagbuy', shop: BAG.shop });

/** Blank posters held (economy/actions.js postersOf). */
export const postersLeft = () => postersOf(economy().wallet);

/** Buys one blank poster at the Bookstore. Returns { ok, c, posters } or { ok: false, err }. */
export const buyPoster = () => act({ t: 'posterbuy', shop: POSTER.shop });

export const has = (u) => items().some((it) => it.u === u);

/** Puts a found or grown item in the backpack. Returns the stored item (with its uid `u`), or null if refused. */
export const add = (it) => act({ t: 'stash', it }).item ?? null;

/** Uses up items. Returns the ones that were there. */
export const take = (uids) => (items().some((it) => uids.includes(it.u)) ? act({ t: 'take', us: uids }).items : []);

/** Packs farm produce into a UBC Farm basket. Returns the basket, or null. */
export const pack = (uids) => act({ t: 'pack', us: uids }).item ?? null;

/** Sells items to a shop at the game's hour and weather. Returns { ok, c } with the cents paid. */
export const sell = (shop, uids) => act({ t: 'sell', shop, us: uids });

/** What this account pays for a box now, in cents, and how many more of its tier it gets at the intro price. */
export const boxCost = (box) => boxPrice(box, economy().closet);
export const boxIntroLeft = (box) => introLeft(box, economy().closet);

/** Buys one of a seller's boxes into the backpack. Returns { ok, c, item } or { ok: false, err }. */
export const buyBox = (shop, id) => act({ t: 'boxbuy', shop, id });

/** What n of a box cost this account now, across the end of its tier's intro price. */
export const boxesCost = (box, n) => boxesPrice(box, economy().closet, n);

/** How many of a box, up to n, this account can buy now: as many as the backpack has room for and the wallet covers, priced across the intro. */
export function boxesFit(box, n) {
  const s = economy();
  let k = Math.min(n, bagCap(s.backpack) - s.backpack.items.length);
  while (k > 0 && boxesPrice(box, s.closet, k) > s.wallet.cents) k--;
  return Math.max(0, k);
}

/**
 * Buys n of a seller's boxes as n boxbuy acts, which the ledger sends to the server in one batch, each priced in turn.
 * Checks the money and the backpack's room for all n first, so it buys all of them or none.
 * Returns { ok, c, n } or { ok: false, err, c, room }.
 */
export function buyBoxes(shop, box, n) {
  const s = economy(), c = boxesCost(box, n), free = bagCap(s.backpack) - s.backpack.items.length;
  if (free < n) return { ok: false, err: 'full', c, room: Math.max(0, free) };
  if (c > s.wallet.cents) return { ok: false, err: 'funds', c };
  let paid = 0, got = 0;
  for (let i = 0; i < n; i++) {
    const r = act({ t: 'boxbuy', shop, id: box.id });
    if (!r.ok) return got ? { ok: true, c: paid, n: got } : { ...r, c };
    paid += r.c;
    got++;
  }
  return { ok: true, c: paid, n: got };
}

/** Sells closet pieces (by instance id) to a shopkeeper; off takes worn ones off. Returns { ok, c } with the cents paid. */
export const sellPieces = (shop, us, off) => act({ t: 'piecesell', shop, us, ...(off ? { off: true } : {}) });

/** What selling items to a shop would pay now, glut and worn gear included, or { ok: false, err } (a locked one: 'locked'). */
export const sellQuote = (shop, uids) => preview({ t: 'sell', shop, us: uids });

/** Locks (on) or unlocks backpack items by uid and closet pieces by id; a locked one can't be sold. */
export const lock = (uids, pieces, on) => act({ t: 'lock', us: uids, ps: pieces, on: !!on });

/** The backpack's auto-lock rules (economy/locks.js), and setting them; a rule switched on locks what already matches. */
export const autoRules = () => economy().backpack.auto || [];
export const setAutoRules = (rules) => act({ t: 'autolock', rules });

export function onBag(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
