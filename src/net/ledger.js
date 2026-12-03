// The economy on this device. The server owns the wallet, the backpack, the shops' memory, the fish and
// mushroom notebooks and the plants in the ground (OWNED in protocol.js) and changes them only through POST /api/econ. This keeps the server's last copy (`base`) and
// the actions it hasn't confirmed yet (`pending`), and shows the game `base` with `pending` applied by the
// same rules the server runs (economy/actions.js), so a sale or a payout shows at once. Each answer replaces
// `base` and drops the actions it took; anything the server refused or clipped disappears in that step.
// Without the API the actions wait in localStorage (ubcsim.ledger) and are sent on the next connection,
// where the server checks them like any other; nothing the device holds locally is uploaded as is.
import { note } from '../core/diag.js';
import { store } from '../core/store.js';
import { apply, cleanState, fresh } from '../economy/actions.js';
import { seeded } from '../activities/fishing/fishloot.js';
import { OWNED, ECON, ownedKeys } from './protocol.js';
import { account, call } from './account.js';
import { saves, owner, savedVersion } from './saves.js';

const MAKES = new Set(['stash', 'pack', 'land', 'forage', 'harvest', 'boxbuy']);
const DELAY = 400, RETRY = [3000, 10000, 30000, 60000], PENDING_MAX = 500;
const clone = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const L = store.get('ledger', null) || {};
let base = L.base ? cleanState(L.base) : cleanState(Object.fromEntries(OWNED.map((n) => [n, saves.get(n)])));
let pending = Array.isArray(L.pending) ? L.pending : [];
const cid = typeof L.cid === 'string' ? L.cid : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
let n = Number(L.n) || 0;
let gear = () => null;
let state = fold();
let live = false, busy = false, stale = false, timer = 0, fails = 0, room = null;
const listeners = new Set(), waiters = new Map(), confirms = new Set();
const OFFLINE = { ok: false, err: 'offline' };

function fold() {
  const s = clone(base);
  for (const a of pending) apply(s, a, { now: a.ts, rand: seeded(a.seed), gear: gear() });
  return s;
}

function keep() {
  store.set('ledger', { cid, n, base, pending });
  for (const k of OWNED) saves.local(k, state[k]);
  confirm();
}

function confirm() {
  for (const fn of confirms) fn(confirmed());
}

function show(next, a = null, r = null) {
  state = next;
  keep();
  for (const fn of listeners) fn(state, a, r);
}

/** What the worn clothing adds up to (economy/gear.js), so predictions match the server. The server applies its own. */
export const setGear = (fn) => { gear = fn; };

/** The multiplayer room this device is in, sent with each batch so the server can announce catches and wins there. */
export const setRoom = (r) => { room = r; };

/** The economy as the game shows it. Read only; change it with act(). */
export const economy = () => state;

/** Calls fn(state, action, result) after every action, and with no action when the server's copy replaces it. */
export function onEconomy(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The economy as the server last confirmed it, without the predictions it hasn't answered yet; the shown economy while there is no server to confirm it. */
export const confirmed = () => (live ? base : state);

/** Calls fn(confirmed()) whenever the confirmed economy may have changed. */
export function onConfirmed(fn) {
  confirms.add(fn);
  return () => confirms.delete(fn);
}

/**
 * Runs an action (see apply in economy/actions.js) on the shown economy and queues it for the server.
 * Returns the result; a refused action ({ ok: false }) changes nothing and isn't sent.
 */
export function act(action) {
  return run(action).r;
}

/**
 * Like act(), for actions the server rolls (a cast, a mushroom, a harvest): sends at once and resolves with
 * the server's result, or with the local prediction when the server can't be reached. Actions only the server
 * can run (opening a box, refused locally with 'server_only') are sent with no prediction and resolve
 * { ok: false, err: 'offline' } when the server can't be reached; they are then dropped, never sent later.
 */
export function request(action) {
  const { a, r } = run(action, true);
  const only = r.err === 'server_only';
  if (!r.ok && !only) return Promise.resolve(r);
  if (!live) {
    if (only) drop(a.n);
    return Promise.resolve(only ? OFFLINE : r);
  }
  return new Promise((resolve) => {
    waiters.set(a.n, { resolve, r: only ? OFFLINE : r, only });
    clearTimeout(timer);
    timer = 0;
    schedule(0);
  });
}

function run(action, unpredicted = false) {
  const a = { ...action, n: ++n, ts: Date.now(), seed: Math.floor(Math.random() * 2 ** 31) };
  if (MAKES.has(a.t) && a.u == null) a.u = state.backpack.next;
  const next = clone(state), r = apply(next, a, { now: a.ts, rand: seeded(a.seed), gear: gear() });
  if (unpredicted && r.err === 'server_only') {
    pending.push(a);
    keep();
    return { a, r };
  }
  if (!r.ok) {
    n--;
    return { a, r };
  }
  pending.push(a);
  while (pending.length > PENDING_MAX) {
    const old = pending.shift();
    apply(base, old, { now: old.ts, rand: seeded(old.seed), gear: gear() });
  }
  show(next, a, r);
  schedule(DELAY);
  return { a, r };
}

function settle(results) {
  for (const [k, w] of waiters) {
    const x = results?.find((x) => x.n === k);
    if (results && !x) continue;
    waiters.delete(k);
    if (!x && w.only) drop(k);
    w.resolve(x && !x.dup ? x : w.r);
  }
}

function drop(k) {
  pending = pending.filter((a) => a.n !== k);
  keep();
}

/** Fetches the server's copy now, after the server changed the economy on its own (a paintball bounty it credited). */
export function sync() {
  stale = true;
  schedule(0);
}

function schedule(ms) {
  if (!live || timer || busy) return;
  timer = setTimeout(send, ms);
}

/** Sends the queued actions. */
async function send() {
  clearTimeout(timer);
  timer = 0;
  if (!live || busy || (!pending.length && !stale)) return;
  busy = true;
  const acts = pending.slice(0, ECON.actsMax).map(({ ts, seed, ...a }) => a);
  let retry = 0;
  try {
    const r = await call('POST', ECON.path, { cid, acts, room });
    if (r.ok) {
      fails = 0;
      stale = false;
      take(ownedKeys(r.data.sections), r.data.seen);
      savedVersion(r.data.from, r.data.version);
      settle(r.data.results);
      for (const x of r.data.results) if (x.err && x.err !== 'funds') note('warn', 'economy: server refused ' + (acts.find((a) => a.n === x.n)?.t || '?') + ' (' + x.err + ')');
    } else if (r.status === 400) {
      note('warn', 'economy: dropped a batch the server could not read');
      pending = pending.slice(acts.length);
      keep();
    } else if (r.status === 401) {
      live = false;
      settle(null);
    } else throw new Error('econ ' + r.status);
  } catch (err) {
    retry = RETRY[Math.min(fails++, RETRY.length - 1)];
    settle(null);
    if (fails === 1) note('warn', 'economy: offline, actions wait on this device', { error: String(err?.message || err) });
  } finally {
    busy = false;
  }
  if (pending.length || stale) schedule(retry || (waiters.size ? 0 : DELAY));
}

/** Takes the server's copy (OWNED keys): drops the actions it has seen and shows what is left on top of it. */
function take(keys, seen = null) {
  base = cleanState(keys);
  if (seen != null) pending = pending.filter((a) => a.n > seen);
  const next = fold();
  if (same(next, state)) return keep();
  show(next);
}

// net/saves.js hands this module the OWNED keys it reads from the server.
owner.receive = (keys) => {
  take(keys);
  schedule(DELAY);
};
owner.reset = () => {
  base = fresh();
  pending = [];
  show(fold());
};
owner.start = () => {
  if (!account.online) return;
  live = true;
  confirm();
  schedule(0);
};
owner.stop = () => {
  live = false;
  settle(null);
  confirm();
};
