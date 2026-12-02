import { saves } from '../net/saves.js';

const listeners = new Set();

const load = (v) => ({ cents: Math.max(0, Math.round(Number(v?.cents) || 0)), owned: Array.isArray(v?.owned) ? v.owned.filter((x) => typeof x === 'string') : [] });

let state = load(saves.get('wallet'));

function save(gain = 0, source = '') {
  saves.set('wallet', state);
  for (const fn of listeners) fn(state.cents, gain, source);
}

saves.onReplace('wallet', (v) => {
  state = load(v);
  for (const fn of listeners) fn(state.cents, 0, 'sync');
});

export const money = (cents) => '$' + (cents / 100).toFixed(2);

export const balance = () => state.cents;

export function earn(dollars, source = '') {
  const cents = Math.round(Number(dollars) * 100);
  if (!(cents > 0)) return state.cents;
  state.cents += cents;
  save(cents, source);
  return state.cents;
}

export function spend(cents) {
  if (cents > state.cents) return false;
  state.cents -= cents;
  save(-cents);
  return true;
}

export const owns = (id) => state.owned.includes(id);

export function own(id) {
  if (owns(id)) return;
  state.owned.push(id);
  save();
}

export function onWallet(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
