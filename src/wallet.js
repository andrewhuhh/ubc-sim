const KEY = 'ubcsim.wallet';
const listeners = new Set();

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return { cents: Math.max(0, Math.round(Number(v?.cents) || 0)), owned: Array.isArray(v?.owned) ? v.owned.filter((x) => typeof x === 'string') : [] };
  } catch {
    return { cents: 0, owned: [] };
  }
}

const state = load();

function save(gain = 0, source = '') {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  for (const fn of listeners) fn(state.cents, gain, source);
}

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
