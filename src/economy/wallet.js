import { economy, confirmed, act, request, sync, onEconomy } from '../net/ledger.js';

const listeners = new Set();
const GAIN = { earn: 1, sell: 1, spend: -1, buy: -1, ride: -1 };
let shown = economy().wallet.cents;

onEconomy((s, a, r) => {
  const sign = a?.t === 'poker' ? (a.op === 'out' ? 1 : -1) : GAIN[a?.t] || 0;
  const cents = s.wallet.cents, gain = a ? sign * (r.c || 0) : 0;
  if (!a && cents === shown) return;
  shown = cents;
  if (a && !gain) return;
  const source = !a ? 'sync' : a.t === 'sell' ? 'shop' : a.src || '';
  for (const fn of listeners) fn(cents, gain, source);
});

export const money = (cents) => '$' + (cents / 100).toFixed(2);

export const balance = () => economy().wallet.cents;

/** Pays out from an activity (a source in PAYOUTS, economy/actions.js). */
export function earn(dollars, source = '') {
  const c = Math.round(Number(dollars) * 100);
  if (c > 0) act({ t: 'earn', src: source, c });
  return balance();
}

/** Spends cents at `source`. Returns false when the balance is short. */
export const spend = (cents, source = '') => act({ t: 'spend', src: source, c: Math.round(cents) }).ok;

export const owns = (id) => economy().wallet.owned.includes(id);

/** Buys a Bookstore item at its listed price. Returns false when it's owned or the balance is short. */
export const buy = (id) => act({ t: 'buy', id }).ok;

/** Pays the fare to unlock a vehicle of this kind (RIDES). Returns false when the balance is short. */
export const ride = (kind) => act({ t: 'ride', kind }).ok;

/** Picks up money the server paid on its own (a paintball knockout it confirmed). */
export const collect = () => sync();

/** Plays a casino move ({ t: 'roulette' | 'dice' | 'bj', ... }) on the server. Resolves with its result and outcome. */
export const play = (action) => request(action);

/** Buys chips at poker table `tb` ('in') or cashes them out ('out'). Returns false when the balance is short. */
export const chips = (op, tb, cents) => act({ t: 'poker', op, tb, c: Math.round(cents) }).ok;

const holds = new Set(), holdFns = new Set();
let heldCents = 0;

/**
 * Holds the wallet the HUD and the table rail show at its current value while a casino round plays out on screen,
 * so a settled win or loss shows when the spin, roll or deal lands. Returns release(); the shown wallet then counts
 * to the server's value. A hold lets go on its own after ms.
 */
export function holdWallet(ms = 15000) {
  if (!holds.size) heldCents = confirmed().wallet.cents;
  const h = {};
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

/** The held balance while a hold is on, else null. */
export const heldBalance = () => (holds.size ? heldCents : null);

/** Calls fn() when a wallet hold starts or ends. */
export function onHold(fn) {
  holdFns.add(fn);
  return () => holdFns.delete(fn);
}

export function onWallet(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
