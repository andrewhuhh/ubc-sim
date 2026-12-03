// The economy on this device. The server owns the wallet, the backpack, the shops' memory, the fish and
// mushroom notebooks and the plants in the ground (OWNED in protocol.js) and changes them only through POST /api/econ. This keeps the server's last copy (base, in ubcsim.ledger.base) and
// the actions it hasn't confirmed yet, and shows the game base with them applied by the same rules the server
// runs (economy/actions.js), so a sale or a payout shows at once. Each answer replaces base and drops the
// actions it took; anything the server refused or clipped disappears in that step.
//
// Each tab queues its actions under its own client id (cid), numbered in order, in its own key
// (ubcsim.ledger.q.<cid>), which only the tab that owns the queue writes. A queue whose tab is gone is taken
// over by the next tab and sent under its own cid, so the server's replay check still holds: with
// navigator.locks a queue is free when nobody holds its lock; without it, only when its tab released it on
// pagehide (a tab that crashed keeps its queue in storage rather than risk two writers). The queue of the
// single-queue ledger (ubcsim.ledger, before per-tab queues) is copied into a queue of its own once.
//
// An action that uses an item made by an action still waiting (in any queue) names it '<cid>:<n>' instead of
// by the uid shown for it, which the server resolves from its receipt; a uid always means an item the server
// has confirmed. Without the API the actions wait and are sent on the next connection, where the server checks
// them like any other; nothing the device holds locally is uploaded as is.
import { note } from '../core/diag.js';
import { store } from '../core/store.js';
import { apply, cleanState, fresh, retarget, named } from '../economy/actions.js';
import { seeded } from '../activities/fishing/fishloot.js';
import { OWNED, ECON, ownedKeys } from './protocol.js';
import { account, call, serverNow } from './account.js';
import { saves, owner, savedVersion } from './saves.js';

const MAKES = new Set(['stash', 'pack', 'land', 'forage', 'harvest', 'boxbuy']);
const DELAY = 400, RETRY = [3000, 10000, 30000, 60000], PENDING_MAX = 2000;
const Q = 'ledger.q.', LOCK = 'ubcsim.ledger.';
const locks = typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function' ? navigator.locks : null;
const clone = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const mint = () => Math.random().toString(36).slice(2, 12) + Math.round(serverNow()).toString(36).padStart(8, '0');

const L = store.get('ledger', null) || {};
let base = cleanState(store.get('ledger.base', null) ?? L.base ?? Object.fromEntries(OWNED.map((n) => [n, saves.get(n)])));
const mine = { cid: mint(), n: 0, pending: [] };
const held = new Map();
const refOf = new Map(), uidOf = new Map();
let state = fold();
let live = false, busy = false, stale = false, timer = 0, fails = 0, room = null, gone = false;
const listeners = new Set(), waiters = new Map(), confirms = new Set();
const OFFLINE = { ok: false, err: 'offline' };
hold(mine.cid);
claim();
if (!locks && typeof addEventListener === 'function') {
  addEventListener('pagehide', () => {
    for (const q of queues()) if (q.pending.length) store.set(Q + q.cid, { n: q.n, pending: q.pending, at: Date.now(), free: true, ...(q.legacy ? { legacy: true } : {}) });
    gone = true;
  });
  addEventListener('pageshow', (e) => {
    if (!e.persisted || !gone) return;
    gone = false;
    held.clear();
    Object.assign(mine, { cid: mint(), n: 0, pending: [] });
    claim();
    show(fold());
  });
}

function hold(cid) {
  locks?.request(LOCK + cid, () => new Promise(() => {}));
}

/** Every queue this tab sends: the ones it took over (older) first, then its own. */
function queues() {
  return [...held.values(), mine];
}

/** The action with the items it names by '<cid>:<n>' put on the uids they are shown on. */
function shown(a) {
  return retarget(a, (u) => (typeof u === 'string' ? uidOf.get(u) ?? u : u));
}

/** Applies the queues to the server copy, noting which shown item each waiting action made. */
function fold() {
  const s = clone(base);
  refOf.clear();
  uidOf.clear();
  for (const q of queues()) {
    for (const a of q.pending) {
      const b = shown(a);
      if (named(b)) continue;
      const r = apply(s, b, { now: a.ts, rand: seeded(a.seed) });
      if (r.ok && r.item) made(q.cid + ':' + a.n, r.item.u);
    }
  }
  return s;
}

function made(ref, u) {
  refOf.set(u, ref);
  uidOf.set(ref, u);
}

function write(q) {
  if (gone) return;
  if (q.pending.length) store.set(Q + q.cid, { n: q.n, pending: q.pending, at: Date.now(), ...(q.legacy ? { legacy: true } : {}) });
  else store.del(Q + q.cid);
}

function keep() {
  if (gone) return;
  store.set('ledger.base', base);
  for (const q of queues()) write(q);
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

/**
 * Copies the actions the single-queue ledger (ubcsim.ledger, written by tabs from before per-tab queues) holds
 * past the last ones copied into a queue of their own, released for any tab to take. Never writes ubcsim.ledger,
 * which such a tab may still be using.
 */
function legacy() {
  const old = store.get('ledger', null);
  if (typeof old?.cid !== 'string' || !Array.isArray(old.pending) || store.get(Q + old.cid, null)) return;
  const w = store.get('ledger.legacy', null), done = w?.cid === old.cid ? Number(w.n) || 0 : 0;
  const pending = old.pending.filter((a) => a && Number.isSafeInteger(a.n) && a.n > done);
  if (!pending.length) return;
  store.set(Q + old.cid, { n: Math.max(...pending.map((a) => a.n)), pending, at: 0, free: true, legacy: true });
  store.set('ledger.legacy', { cid: old.cid, n: Math.max(...pending.map((a) => a.n)) });
}

/** Takes over the queues of tabs that are gone so they reach the server. */
function claim() {
  legacy();
  for (const k of store.keys(Q)) {
    const cid = k.slice(Q.length);
    if (cid === mine.cid || held.has(cid)) continue;
    if (locks) locks.request(LOCK + cid, { ifAvailable: true }, (l) => (l ? new Promise((release) => adopt(cid, release)) : null));
    else if (store.get(k, null)?.free) adopt(cid, null);
  }
}

function adopt(cid, release) {
  if (held.has(cid) || gone) return release?.();
  const q = store.get(Q + cid, null), pending = Array.isArray(q?.pending) ? q.pending.filter((a) => a && Number.isSafeInteger(a.n)) : [];
  if (!pending.length) {
    store.del(Q + cid);
    return release?.();
  }
  const h = { cid, n: Number(q.n) || 0, pending, release, legacy: !!q.legacy };
  held.set(cid, h);
  write(h);
  show(fold());
  schedule(0);
}

function letGo(q) {
  if (q === mine || q.pending.length) return;
  held.delete(q.cid);
  store.del(Q + q.cid);
  q.release?.();
}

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
 * Returns the result; a refused action ({ ok: false }) changes nothing and isn't sent. While PENDING_MAX
 * actions wait for the server, new ones are refused with 'queue_full' rather than old ones being dropped.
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
  if (queues().reduce((sum, q) => sum + q.pending.length, 0) >= PENDING_MAX) return { a: action, r: { ok: false, err: 'queue_full' } };
  const a = retarget({ ...action, n: mine.n + 1, ts: Date.now(), seed: Math.floor(Math.random() * 2 ** 31) }, (u) => refOf.get(u) ?? u);
  if (MAKES.has(a.t) && a.u == null) a.u = state.backpack.next;
  const next = clone(state), r = apply(next, shown(a), { now: a.ts, rand: seeded(a.seed) });
  if (!r.ok && !(unpredicted && r.err === 'server_only')) return { a, r };
  mine.n++;
  mine.pending.push(a);
  if (!r.ok) {
    keep();
    return { a, r };
  }
  if (r.item) made(mine.cid + ':' + a.n, r.item.u);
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
  mine.pending = mine.pending.filter((a) => a.n !== k);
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

/** Sends the next batch of the oldest queue with actions waiting. */
async function send() {
  clearTimeout(timer);
  timer = 0;
  const q = queues().find((q) => q.pending.length) || mine;
  if (!live || busy || gone || (!q.pending.length && !stale)) return;
  busy = true;
  const acts = q.pending.slice(0, ECON.actsMax).map(({ ts, seed, ...a }) => a);
  let retry = 0;
  try {
    const r = await call('POST', ECON.path, { cid: q.cid, acts, room, ...(q.legacy ? {} : { refs: 1 }) });
    if (r.ok) {
      if (fails) claim();
      fails = 0;
      stale = false;
      take(ownedKeys(r.data.sections), q, r.data.seen, r.data.results);
      savedVersion(r.data.from, r.data.version);
      if (q === mine) settle(r.data.results);
      for (const x of r.data.results) if (x.err && x.err !== 'funds') note('warn', 'economy: server refused ' + (acts.find((a) => a.n === x.n)?.t || '?') + ' (' + x.err + ')');
    } else if (r.status === 400 || r.data?.error === 'stale_cid') {
      note('warn', r.status === 400 ? 'economy: dropped a batch the server could not read' : 'economy: dropped a queue the server no longer knows', { n: q.pending.length });
      q.pending = r.status === 400 ? q.pending.slice(acts.length) : [];
      if (q === mine && !q.pending.length) {
        settle(null);
        Object.assign(mine, { cid: mint(), n: 0 });
        hold(mine.cid);
      }
      letGo(q);
      show(fold());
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
  if (queues().some((q) => q.pending.length) || stale) schedule(retry || (waiters.size ? 0 : DELAY));
}

/**
 * Takes the server's copy (OWNED keys) and shows what is left of the queues on top of it. With the server's
 * answer to queue q, drops the actions it has seen and names the items its acts made by the uids they got.
 */
function take(keys, q = null, seen = null, results = null) {
  base = cleanState(keys);
  if (q && seen != null) {
    const got = new Map();
    for (const x of results || []) {
      const u = x.item?.u ?? x.u;
      if (Number.isInteger(u)) got.set(q.cid + ':' + x.n, u);
    }
    q.pending = q.pending.filter((a) => a.n > seen);
    if (got.size) for (const p of queues()) p.pending = p.pending.map((a) => retarget(a, (u) => got.get(u) ?? u));
    letGo(q);
  }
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
  for (const q of held.values()) {
    q.pending = [];
    letGo(q);
  }
  mine.pending = [];
  show(fold());
};
owner.start = () => {
  if (!account.online) return;
  live = true;
  claim();
  confirm();
  schedule(0);
};
owner.stop = () => {
  live = false;
  settle(null);
  confirm();
};
