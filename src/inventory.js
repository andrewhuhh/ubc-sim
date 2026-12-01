const KEY = 'ubcsim.backpack';
const VERSION = 1;
const listeners = new Set();

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (v?.v === VERSION && Array.isArray(v.items)) {
      const items = v.items.filter((it) => it && typeof it.k === 'string' && typeof it.id === 'string' && Number.isFinite(it.u));
      return { v: VERSION, next: Math.max(Number(v.next) || 1, ...items.map((it) => it.u + 1)), items };
    }
  } catch {}
  return { v: VERSION, next: 1, items: [] };
}

const state = load();

function save(added = null) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  for (const fn of listeners) fn(state.items, added);
}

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
