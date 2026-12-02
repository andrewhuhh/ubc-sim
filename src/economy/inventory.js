import { saves } from '../net/saves.js';

const VERSION = 1;
const listeners = new Set();

function load(v) {
  if (v?.v === VERSION && Array.isArray(v.items)) {
    const items = v.items.filter((it) => it && typeof it.k === 'string' && typeof it.id === 'string' && Number.isFinite(it.u));
    return { v: VERSION, next: Math.max(Number(v.next) || 1, ...items.map((it) => it.u + 1)), items };
  }
  return { v: VERSION, next: 1, items: [] };
}

let state = load(saves.get('backpack'));

function save(added = null) {
  saves.set('backpack', state);
  for (const fn of listeners) fn(state.items, added);
}

saves.onReplace('backpack', (v) => {
  state = load(v);
  for (const fn of listeners) fn(state.items, null);
});

export const items = () => state.items;

export const has = (u) => state.items.some((it) => it.u === u);

export function add(it) {
  const e = { ...it, u: state.next++, at: Date.now() };
  state.items.push(e);
  save(e);
  return e;
}

export function take(uids) {
  const set = new Set(uids), out = state.items.filter((it) => set.has(it.u));
  if (!out.length) return out;
  state.items = state.items.filter((it) => !set.has(it.u));
  save();
  return out;
}

export function onBag(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
