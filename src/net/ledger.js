// The economy on this device. The server owns the wallet, the backpack, the shops' memory, the fish and
// mushroom notebooks and the plants in the ground (OWNED in protocol.js) and changes them only through POST /api/econ. This keeps the server's last copy (base, in ubcsim.ledger.base) and
// the actions it hasn't confirmed yet, and shows the game base with them applied by the same rules the server
// runs (economy/actions.js), so a sale or a payout shows at once. Each answer replaces base and drops the
// actions it took; anything the server refused or clipped disappears in that step.
//
// Each tab numbers its actions under its own client id (cid) and stores each one as a record of its own,
// ubcsim.ledger.a.<cid>.<n>, written once and never changed. Any tab may send any record: the server keeps
// every cid's last act number for as long as the account (server/econ.js), so a record sent twice, late, or by
// two tabs applies once, and a record is deleted only after an answer shows the server took it. A tab sends its
// own records and those of tabs that are gone (navigator.locks: nobody holds the cid's lock; without it, the cid's
// newest record is ORPHAN ms old), so work left by a closed or crashed tab is never lost. The single-queue
// ledger of older versions (ubcsim.ledger) is read, never written: its actions past the last ones copied
// (ubcsim.ledger.legacy) become records too.
//
// An action that uses an item made by an action still waiting names it '<cid>:<n>' instead of by the uid shown
// for it; answers teach this device the uid each such item got (ubcsim.ledger.uids), and the server resolves
// the rest from its receipts. A uid always means an item the server has confirmed.
import { note } from '../core/diag.js';
import { store } from '../core/store.js';
import { POSTERS_OPEN } from '../core/flags.js';
import { apply, cleanState, fresh, retarget, named } from '../economy/actions.js';
import { parcelGate } from '../economy/parcelgate.js';
import { seeded } from '../activities/fishing/fishloot.js';
import { OWNED, ECON, ownedKeys } from './protocol.js';
import { account, call } from './account.js';
import { saves, owner, savedVersion } from './saves.js';

const MAKES = new Set(['stash', 'pack', 'land', 'forage', 'harvest', 'boxbuy']);
const DELAY = 400, RETRY = [3000, 10000, 30000, 60000], PENDING_MAX = 2000, ORPHAN = 30000, UIDS_MAX = 500;
const A = 'ledger.a.', LOCK = 'ubcsim.ledger.';
const locks = typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function' ? navigator.locks : null;
const clone = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const keyOf = (cid, n) => A + cid + '.' + n;

const L = store.get('ledger', null) || {};
let base = cleanState(store.get('ledger.base', null) ?? L.base ?? Object.fromEntries(OWNED.map((n) => [n, saves.get(n)])));
const mine = { cid: Math.random().toString(36).slice(2, 12) + Date.now().toString(36), n: 0 };
/** Every record this tab knows, by storage key: { cid, a }. */
const recs = new Map();
/** Items made by acts the server has answered, '<cid>:<n>' to the uid they got. */
const learned = new Map(Object.entries(store.get('ledger.uids', null) || {}));
/** Other tabs' cids this tab holds the lock of, with the function that releases it. */
const claimed = new Map();
const refOf = new Map(), uidOf = new Map();
let gear = () => null;
let posters = POSTERS_OPEN;
let state = fold();
let live = false, busy = false, stale = false, timer = 0, fails = 0, room = null;
const listeners = new Set(), waiters = new Map(), confirms = new Set();
const OFFLINE = { ok: false, err: 'offline' };
locks?.request(LOCK + mine.cid, () => new Promise(() => {}));
if (typeof addEventListener === 'function') addEventListener('storage', (e) => { if (e.key?.startsWith('ubcsim.' + A) && scan()) sync(); });

/** Reads the records in storage: adds new ones, forgets other tabs' records deleted there, keeps all of its own. */
function scan() {
  legacy();
  const keys = new Set(store.keys(A)), size = recs.size;
  let added = false;
  for (const k of keys) {
    if (recs.has(k)) continue;
    const a = store.get(k, null), cid = k.slice(A.length, k.lastIndexOf('.'));
    if (a && Number.isSafeInteger(a.n)) added = !!recs.set(k, { cid, a });
  }
  for (const [k, r] of recs) if (r.cid !== mine.cid && !keys.has(k)) recs.delete(k);
  return added || recs.size !== size;
}

/** The records by cid, each in act order, the cid whose first record is oldest first and this tab's last. */
function queues() {
  const by = new Map();
  for (const r of recs.values()) (by.get(r.cid) || by.set(r.cid, []).get(r.cid)).push(r.a);
  for (const list of by.values()) list.sort((x, y) => x.n - y.n);
  return [...by].map(([cid, pending]) => ({ cid, pending })).sort((x, y) => (x.cid === mine.cid) - (y.cid === mine.cid) || x.pending[0].ts - y.pending[0].ts);
}

/** The action with the items it names by '<cid>:<n>' put on uids: the shown ones while their maker waits, else the ones learned. */
function shown(a) {
  return retarget(a, (u) => (typeof u === 'string' ? uidOf.get(u) ?? learned.get(u) ?? u : u));
}

/** Applies every waiting record to the server copy, noting which shown item each made. */
function fold() {
  scan();
  const s = clone(base);
  refOf.clear();
  uidOf.clear();
  for (const q of queues()) {
    for (const a of q.pending) {
      const b = shown(a);
      if (named(b)) continue;
      const r = apply(s, b, { now: a.ts, rand: seeded(a.seed), gear: gear(), posters });
      if (r.ok && r.item) made(q.cid + ':' + a.n, r.item.u);
    }
  }
  return s;
}

function made(ref, u) {
  refOf.set(u, ref);
  uidOf.set(ref, u);
}

function forget(cid, n, result) {
  recs.get(keyOf(cid, n))?.receipt?.(result);
  recs.delete(keyOf(cid, n));
  store.del(keyOf(cid, n));
}

function keep() {
  store.set('ledger.base', base);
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
 * Makes records of the actions the single-queue ledger (ubcsim.ledger, written by tabs of older versions) holds
 * past the last ones copied. Never writes ubcsim.ledger, which such a tab may still be using. Its records name
 * items by the uids that ledger showed, so they are sent without refs.
 */
function legacy() {
  const old = store.get('ledger', null);
  if (typeof old?.cid !== 'string' || !/^[\w-]{1,40}$/.test(old.cid) || !Array.isArray(old.pending)) return;
  const w = store.get('ledger.legacy', null), done = w?.cid === old.cid ? Number(w.n) || 0 : 0;
  const acts = old.pending.filter((a) => a && Number.isSafeInteger(a.n) && a.n > done);
  if (!acts.length) return;
  for (const a of acts) store.set(keyOf(old.cid, a.n), { ...a, old: 1 });
  store.set('ledger.legacy', { cid: old.cid, n: Math.max(...acts.map((a) => a.n)) });
}

/** Whether this tab sends cid's records: its own, and those of tabs that are gone. */
function sends(q) {
  if (q.cid === mine.cid || claimed.has(q.cid)) return true;
  if (locks) {
    locks.request(LOCK + q.cid, { ifAvailable: true }, (l) => {
      if (!l) return null;
      return new Promise((release) => {
        claimed.set(q.cid, release);
        clearTimeout(timer);
        timer = 0;
        schedule(0);
      });
    });
    return false;
  }
  return Date.now() - Math.max(...q.pending.map((a) => Number(a.ts) || 0)) > ORPHAN;
}

function letGo(cid) {
  if (queues().some((q) => q.cid === cid)) return;
  claimed.get(cid)?.();
  claimed.delete(cid);
}

/** What the worn clothing adds up to (economy/gear.js), so predictions match the server. The server applies its own. */
export const setGear = (fn) => { gear = fn; };

/** The multiplayer room this device is in, sent with each batch so the server can announce catches and wins there. */
export const setRoom = (r) => { room = r; };

/** Takes the OWNED sections another route answered with (pinning a poster spends one), as a batch's answer is taken. */
export function absorb(sections, from, version) {
  take(ownedKeys(sections));
  savedVersion(from, version);
}

/** Lets this device predict poster purchases while posters are open here (dev ?posters before POSTERS_OPEN). */
export const setPosters = (on) => { posters = on; };
/** Whether posters are open on this device. */
export const postersOpen = () => posters;

/** The economy as the game shows it. Read only; change it with act(). */
export const economy = () => state;

/** Calls fn(state, action, result) after every action, and with no action when the server's copy replaces it. */
export function onEconomy(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The economy as the server last confirmed it, without the predictions it hasn't answered yet; the shown economy while there is no server to confirm it. */
export const confirmed = () => (live ? base : state);

let streak = null, asked = false;

/** The fishing streak (economy/actions.js meter.sk) in the server's last answer, or null before one or offline, where nothing keeps a streak. */
export const fishStreak = () => streak;

/** Asks the server once a session for the fishing streak when this tab hasn't heard it yet (after a reload). */
export function askStreak() {
  if (streak !== null || asked || !live) return;
  asked = true;
  sync();
}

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

export function actWithReceipt(action) {
  return new Promise((resolve) => {
    const { r } = run(action, false, resolve);
    if (!r.ok) resolve(r);
  });
}

/** What an action would do to the shown economy now, without running or sending it (a sale's total before you confirm it). */
export const preview = (action) => apply(clone(state), action, { now: Date.now(), rand: Math.random, gear: gear(), posters, parcels: parcelGate.open });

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
    if (only) forget(mine.cid, a.n);
    return Promise.resolve(only ? OFFLINE : r);
  }
  return new Promise((resolve) => {
    waiters.set(a.n, { resolve, r: only ? OFFLINE : r, only });
    clearTimeout(timer);
    timer = 0;
    schedule(0);
  });
}

function run(action, unpredicted = false, receipt) {
  if (recs.size >= PENDING_MAX) return { a: action, r: { ok: false, err: 'queue_full' } };
  const a = retarget({ ...action, n: mine.n + 1, ts: Date.now(), seed: Math.floor(Math.random() * 2 ** 31) }, (u) => refOf.get(u) ?? u);
  if (MAKES.has(a.t) && a.u == null) a.u = state.backpack.next;
  const next = clone(state), r = apply(next, shown(a), { now: a.ts, rand: seeded(a.seed), gear: gear(), posters, parcels: parcelGate.open });
  if (!r.ok && !(unpredicted && r.err === 'server_only')) return { a, r };
  mine.n++;
  recs.set(keyOf(mine.cid, a.n), { cid: mine.cid, a, receipt });
  store.set(keyOf(mine.cid, a.n), a);
  if (!r.ok) return { a, r };
  if (r.item) made(mine.cid + ':' + a.n, r.item.u);
  show(next, a, receipt ? { ...r, pending: true } : r);
  schedule(DELAY);
  return { a, r };
}

function settle(results) {
  for (const [k, w] of waiters) {
    const x = results?.find((x) => x.n === k);
    if (results && !x) continue;
    waiters.delete(k);
    if (!x && w.only) forget(mine.cid, k);
    w.resolve(x && !x.dup ? x : w.r);
  }
}

/** Fetches the server's copy now, after the server changed the economy on its own . */
export function sync() {
  stale = true;
  schedule(0);
}

function schedule(ms) {
  if (!live || timer || busy) return;
  timer = setTimeout(send, ms);
}

/** Sends the next batch of the oldest queue this tab sends. */
async function send() {
  clearTimeout(timer);
  timer = 0;
  if (!live || busy) return;
  if (scan()) {
    stale = true;
    take(base);
  }
  const q = queues().find((q) => sends(q)) || { cid: mine.cid, pending: [] };
  if (!q.pending.length && !stale) {
    if (recs.size) schedule(ORPHAN / 3);
    return;
  }
  busy = true;
  const old = q.pending[0]?.old;
  const acts = q.pending.filter((a) => !!a.old === !!old).slice(0, ECON.actsMax).map(({ ts, seed, old, ...a }) => retarget(a, (u) => learned.get(u) ?? u));
  let retry = 0;
  try {
    const r = await call('POST', ECON.path, { cid: q.cid, acts, room, ...(old ? {} : { refs: 1 }) });
    if (r.ok) {
      fails = 0;
      stale = false;
      if (Number.isInteger(r.data.sk)) streak = r.data.sk;
      take(ownedKeys(r.data.sections), q.cid, r.data.seen, r.data.results);
      savedVersion(r.data.from, r.data.version);
      if (q.cid === mine.cid) settle(r.data.results);
      if (r.data.results.some((x) => x.err === 'level')) parcelGate.refused();
      for (const x of r.data.results) if (x.err && x.err !== 'funds') note('warn', 'economy: server refused ' + (acts.find((a) => a.n === x.n)?.t || '?') + ' (' + x.err + ')');
    } else if (r.status === 400) {
      note('warn', 'economy: dropped a batch the server could not read');
      for (const a of acts) forget(q.cid, a.n, { ok: false, err: 'bad_batch' });
      letGo(q.cid);
      take(base);
    } else if (r.status === 401) {
      live = false;
      streak = null;
      asked = false;
      settle(null);
    } else throw new Error('econ ' + r.status);
  } catch (err) {
    retry = RETRY[Math.min(fails++, RETRY.length - 1)];
    settle(null);
    if (fails === 1) note('warn', 'economy: offline, actions wait on this device', { error: String(err?.message || err) });
  } finally {
    busy = false;
  }
  if (recs.size || stale) schedule(retry || (waiters.size || stale ? 0 : queues().some((q) => sends(q)) ? DELAY : ORPHAN / 3));
}

/**
 * Takes the server's copy (OWNED keys) and shows the waiting records on top of it. With the server's answer to
 * cid's batch, deletes the records it has taken and learns the uids its acts' items got.
 */
function take(keys, cid = null, seen = null, results = null) {
  base = cleanState(keys);
  if (cid && seen != null) {
    for (const x of results || []) {
      const u = x.item?.u ?? x.u;
      if (Number.isInteger(u)) learned.set(cid + ':' + x.n, u);
    }
    if (learned.size > UIDS_MAX) for (const k of [...learned.keys()].slice(0, learned.size - UIDS_MAX)) learned.delete(k);
    store.set('ledger.uids', Object.fromEntries(learned));
    for (const r of [...recs.values()]) {
      if (r.cid === cid && r.a.n <= seen) forget(cid, r.a.n, r.receipt && results?.find((x) => x.n === r.a.n));
    }
    letGo(cid);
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
  streak = null;
  asked = false;
  scan();
  for (const r of [...recs.values()]) forget(r.cid, r.a.n);
  learned.clear();
  store.del('ledger.uids');
  show(fold());
};
owner.unsent = () => recs.size;
owner.start = () => {
  if (!account.online) return;
  live = true;
  confirm();
  schedule(0);
};
owner.stop = () => {
  live = false;
  streak = null;
  asked = false;
  settle(null);
  confirm();
};
