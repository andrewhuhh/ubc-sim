// Ownership scopes for streamed tiles (docs/STREAMING.md): whatever a builder registers in a shared registry while it
// runs inside own(key, fn) (ungrouped colliders, light emitters) is recorded under key, so release(key) removes all of
// it together. Pure, so registries can import it.

const stack = [];
const owners = new Map();

export function own(key, fn) {
  let o = owners.get(key);
  if (!o) owners.set(key, (o = { key, undo: [], once: new Set(), counts: {} }));
  stack.push(o);
  try {
    return fn();
  } finally {
    stack.pop();
  }
}

/** The scope a registry should record into, or null outside own(). */
export const currentOwner = () => stack[stack.length - 1] || null;

/** Called by a registry: count one registration of `kind` and remember how to undo it (once per onceKey if given). */
export function owned(o, kind, undo, onceKey = null) {
  o.counts[kind] = (o.counts[kind] || 0) + 1;
  if (onceKey != null) {
    if (o.once.has(onceKey)) return;
    o.once.add(onceKey);
  }
  if (undo) o.undo.push(undo);
}

export function release(key) {
  const o = owners.get(key);
  if (!o) return;
  owners.delete(key);
  for (let i = o.undo.length - 1; i >= 0; i--) o.undo[i]();
}

/** Registrations per owner, e.g. { 'world:lamps': { colliders: 2082, emitters: 2082 } }. */
export function ownerCounts() {
  return Object.fromEntries([...owners.values()].map((o) => [o.key, { ...o.counts }]));
}
