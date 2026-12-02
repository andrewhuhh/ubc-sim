import { economy, act, onEconomy } from '../net/ledger.js';

const listeners = new Set();
const GAIN = { earn: 1, sell: 1, spend: -1, buy: -1, ride: -1 };
let shown = economy().wallet.cents;

onEconomy((s, a, r) => {
  const cents = s.wallet.cents, gain = a ? (GAIN[a.t] || 0) * (r.c || 0) : 0;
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

/** Spends cents at `source` (casino stakes name their game). Returns false when the balance is short. */
export const spend = (cents, source = '') => act({ t: 'spend', src: source, c: Math.round(cents) }).ok;

export const owns = (id) => economy().wallet.owned.includes(id);

/** Buys a Bookstore item at its listed price. Returns false when it's owned or the balance is short. */
export const buy = (id) => act({ t: 'buy', id }).ok;

/** Pays the fare to unlock a vehicle of this kind (RIDES). Returns false when the balance is short. */
export const ride = (kind) => act({ t: 'ride', kind }).ok;

export function onWallet(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
