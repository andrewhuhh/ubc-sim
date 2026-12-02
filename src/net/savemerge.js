// Conflict merging for the cloud save (net/saves.js). Pure: it imports only the protocol, so tests load it.
// mergeSection(name, base, local, server) merges one section three ways against `base`, the copy both sides
// last agreed on: whatever only one side changed is kept, and where both changed, each key's rule decides.
// Without a base (the first sync on a device) counters keep the larger side instead of adding.
import { SECTIONS } from './protocol.js';

const NONE = Symbol('no base');
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const union = (a, b) => {
  const seen = new Set(), out = [];
  for (const x of [...a, ...b]) {
    const k = JSON.stringify(x);
    if (!seen.has(k)) { seen.add(k); out.push(x); }
  }
  return out;
};

/** A best-score record, replaced whole: keeps the side with the better `field`. */
const record = (field, lower = false) => (l, s) => {
  const a = Number(l?.[field]), b = Number(s?.[field]);
  if (!Number.isFinite(a)) return s;
  if (!Number.isFinite(b)) return l;
  return (lower ? a <= b : a >= b) ? l : s;
};
const top = (fn) => (path) => (path.length ? 'local' : fn);

/** An array of objects with an id field: three-way set merge on the ids. */
const keyed = (id) => (l, s, b) => {
  const ids = (a) => new Set((Array.isArray(a) ? a : []).map((x) => x?.[id]));
  const L = ids(l), S = ids(s), B = ids(b);
  return [...s.filter((x) => L.has(x?.[id]) || !B.has(x?.[id])), ...l.filter((x) => !B.has(x?.[id]) && !S.has(x?.[id]))];
};

/** The backpack: items are keyed by their uid `u`; an item added on both sides with the same uid is renumbered. */
function bag(l, s, b) {
  const items = (v) => (Array.isArray(v?.items) ? v.items : []);
  const L = new Set(items(l).map((it) => it.u)), B = new Set(items(b).map((it) => it.u));
  const server = new Map(items(s).map((it) => [it.u, it]));
  const out = items(s).filter((it) => L.has(it.u) || !B.has(it.u));
  let next = Math.max(Number(l?.next) || 1, Number(s?.next) || 1, Number(b?.next) || 1, ...out.map((it) => it.u + 1));
  for (const it of items(l)) {
    if (B.has(it.u)) continue;
    if (!server.has(it.u)) out.push(it);
    else if (!same(server.get(it.u), it)) out.push({ ...it, u: next++ });
  }
  next = Math.max(next, ...out.map((it) => it.u + 1));
  return { ...s, ...l, next, items: out };
}

/**
 * Per-key rules. Each maps a path inside the key's value to how a value both sides changed is merged:
 * 'sum' (counters), 'max'/'min' (bests), 'union' (discoveries), 'local' or 'server', or a function (l, s, b).
 */
export const RULES = {
  // The server wins the balance; anything owned on either side stays owned.
  wallet: top((l, s, b) => ({ cents: b ? s.cents : Math.max(l.cents || 0, s.cents || 0), owned: union(l.owned || [], s.owned || []) })),
  backpack: top(bag),
  stats: (p) => (p.length !== 1 ? 'local' : /\.top$|^shop\.sale$|^photo\.site\./.test(p[0]) ? 'max' : 'sum'),
  fishbook: (p) => (p[0] === 'total' ? 'sum' : p[0] === 'species' && p.length === 3 ? { n: 'sum', s: 'sum', p: 'sum', kg: 'max', cm: 'max', first: 'min', w: 'union', c: 'union' }[p[2]] || 'local' : 'local'),
  fungi: (p) => (p[0] === 'count' ? 'sum' : p[0] === 'best' ? 'max' : 'local'),
  cultivatedFungi: top(keyed('plantId')),
  handbook: (p) => (p.length === 2 && ['found', 'stamps', 'dex'].includes(p[0]) ? 'min' : p[0] === 'unread' ? 'union' : 'local'),
  archery: top(record('total')),
  bluechip: top(record('tips')),
  cairn: top(record('score')),
  dance: top(record('score')),
  gunclub: top(record('total')),
  hackathon: top(record('score')),
  stormwall: top(record('t', true)),
  totempong: (p) => ({ played: 'sum', wins: 'sum', margin: 'max', rally: 'max' })[p[0]] || 'local',
  trail6: (p) => (p.length === 1 && p[0] === 'times' ? (l, s) => union(l, s).sort((a, b) => a.t - b.t).slice(0, 5) : 'local'),
  trials: (p) => (p.length === 1 ? record('t', true) : 'local'),
  hopBest: () => 'min',
  funbest: (p) => (p[0] === 'speed' || p[0] === 'air' ? 'max' : 'local'),
  farm: (p) => (p[0] === 'best' ? 'max' : 'local'),
  wardrobe: (p) => (p[0] === 'owned' ? 'union' : p[0] === 'best' ? 'max' : 'local'),
};

const LOCAL = () => 'local';

function merge3(b, l, s, rule, path) {
  const nb = b === NONE;
  if (same(l, s)) return l;
  if (!nb && same(l, b)) return s;
  if (!nb && same(s, b)) return l;
  if (l === undefined || l === null) return s;
  if (s === undefined || s === null) return l;
  const how = rule(path);
  if (typeof how === 'function') return how(l, s, nb ? undefined : b);
  if (typeof l === 'number' && typeof s === 'number') {
    if (how === 'sum') return nb ? Math.max(l, s) : s + l - (typeof b === 'number' ? b : 0);
    if (how === 'max') return Math.max(l, s);
    if (how === 'min') return Math.min(l, s);
  } else if (Array.isArray(l) && Array.isArray(s)) {
    if (how === 'union') return union(l, s);
  } else if (isObj(l) && isObj(s)) {
    const out = {};
    for (const k of new Set([...Object.keys(s), ...Object.keys(l)])) {
      const v = merge3(nb ? NONE : isObj(b) ? b[k] : undefined, l[k], s[k], rule, [...path, k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return how === 'server' ? s : l;
}

/**
 * Merges one section's keys. `base` is that section's keys as last synced, or null when this device has
 * never synced it.
 * @returns {Record<string, unknown>}
 */
export function mergeSection(name, base, local, server) {
  const out = {};
  for (const k of SECTIONS[name].keys) {
    const v = merge3(base ? base[k] : NONE, local?.[k], server?.[k], RULES[k] || LOCAL, []);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
