import { economy, confirmed, act, actWithReceipt, request, sync, onEconomy, onConfirmed } from '../net/ledger.js';

const listeners = new Set();
const GAIN = { earn: 1, sell: 1, spend: -1, buy: -1, fare: -1, rodbuy: -1, lease: -1, homebuy: -1, homesell: 1, homepaint: -1, decorbuy: -1, decorbuyplace: -1, mktbuy: -1 };
let shown = economy().wallet.cents;

onEconomy((s, a, r) => {
  const sign = GAIN[a?.t] || 0;
  const cents = s.wallet.cents, gain = a ? sign * (r.c || 0) : 0;
  if (!a && cents === shown) return;
  shown = cents;
  if (a && (!gain || r.pending)) return;
  const source = !a ? 'sync' : a.t === 'sell' ? 'shop' : a.src || '';
  for (const fn of listeners) fn(cents, gain, source);
});

export { money } from './format.js';

export const balance = () => economy().wallet.cents;

/** Pays out from an activity (a source in PAYOUTS, economy/actions.js). */
export function earn(dollars, source = '') {
  const c = Math.round(Number(dollars) * 100);
  if (c > 0) act({ t: 'earn', src: source, c });
  return balance();
}

export async function shiftPay(cents, source) {
  const result = await actWithReceipt({ t: 'earn', src: source, c: cents });
  if (result?.ok && result.c > 0) {
    for (const fn of listeners) fn(balance(), result.c, source);
  }
  return result;
}

/** Spends cents at `source`. Returns false when the balance is short. */
export const spend = (cents, source = '') => act({ t: 'spend', src: source, c: Math.round(cents) }).ok;

export const owns = (id) => economy().wallet.owned.includes(id);

/** Buys a Bookstore item at its listed price. Returns false when it's owned or the balance is short. */
export const buy = (id) => act({ t: 'buy', id }).ok;

/** Buys a fish buyer's specialty rod (activities/fishing/roddata.js). Returns { ok, c } or { ok: false, err }. */
export const buyRod = (shop, id) => act({ t: 'rodbuy', shop, id });

/**
 * Weighs and pays for a bowl at Big Way Hot Pot (economy/actions.js `hotpot`), with the price called for it in cents or
 * null. Resolves with the server's { ok, g, price, off, c }, or { ok: false, err }.
 */
export const weighBowl = (picks, guess) => request({ t: 'hotpot', picks, guess });

/** Pays the bus fare (prices.js FARE) unless a pass is live: { ok, c, fare, card, free, until } or { ok: false, err }. */
export const fare = () => act({ t: 'fare' });

/** When the bus pass runs out, in server ms (0 for none). */
export const passUntil = () => economy().wallet.pass || 0;

/** Picks up money the server paid on its own. */
export const collect = () => sync();


const holds = new Set(), holdFns = new Set();
let heldCents = 0;

/**
 * Holds the wallet the HUD and the table rail show at its current value while a casino round plays out on screen,
 * so a settled win or loss shows when the spin, roll or deal lands. Returns release(); the shown wallet then counts
 * to the server's value. A hold lets go on its own after ms. With `spending`, money going out waits too.
 */
export function holdWallet(ms = 15000, { spending = false } = {}) {
  if (!holds.size) heldCents = confirmed().wallet.cents;
  const h = { spending };
  holds.add(h);
  const release = () => {
    clearTimeout(h.t);
    if (!holds.delete(h) || holds.size) return;
    for (const fn of holdFns) fn();
  };
  h.t = setTimeout(release, ms);
  for (const fn of holdFns) fn();
  return release;
}

/** The held balance while a hold is on, else null. A hold keeps back only money coming in, unless it is `spending`: stakes taken during it show at once. */
export const heldBalance = () => (!holds.size ? null : [...holds].some((h) => h.spending) ? heldCents : Math.min(heldCents, confirmed().wallet.cents));

/** Calls fn() when a wallet hold starts or ends. */
export function onHold(fn) {
  holdFns.add(fn);
  return () => holdFns.delete(fn);
}

/**
 * The balance every wallet display shows (the HUD wallet, the phone's Bank widget and the Bank app): the server's last
 * confirmed balance, or the held one while a casino round plays out. Purchase checks use balance(), the shown economy.
 */
export const shownBalance = () => heldBalance() ?? confirmed().wallet.cents;

const shownFns = new Set();
let showing = shownBalance();
const reshow = () => {
  const cents = shownBalance(), was = showing;
  if (cents === was) return;
  showing = cents;
  for (const fn of shownFns) fn(cents, was);
};
onConfirmed(reshow);
onHold(reshow);

/** Calls fn(cents, was) whenever shownBalance() changes. */
export function onBalance(fn) {
  shownFns.add(fn);
  return () => shownFns.delete(fn);
}

export function onWallet(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
