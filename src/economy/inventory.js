import { economy, act, preview, onEconomy } from '../net/ledger.js';
import { BAG, bagCap, bagPrice, boxPrice, introLeft } from './prices.js';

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
