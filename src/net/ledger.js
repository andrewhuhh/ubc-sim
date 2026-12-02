// The economy on this device. The server owns the wallet, the backpack and the shops' memory (OWNED in
// protocol.js) and changes them only through POST /api/econ. This keeps the server's last copy (`base`) and
// the actions it hasn't confirmed yet (`pending`), and shows the game `base` with `pending` applied by the
// same rules the server runs (economy/actions.js), so a sale or a payout shows at once. Each answer replaces
// `base` and drops the actions it took; anything the server refused or clipped disappears in that step.
// Without the API the actions wait in localStorage (ubcsim.ledger) and are sent on the next connection.
import { note } from '../core/diag.js';
import { store } from '../core/store.js';
import { apply, cleanState, fresh } from '../economy/actions.js';
import { OWNED, ECON } from './protocol.js';
import { account, call } from './account.js';
import { saves, owner, savedVersion } from './saves.js';

const DELAY = 400, RETRY = [3000, 10000, 30000, 60000], PENDING_MAX = 500;
const clone = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fromSections = (sec) => cleanState(Object.fromEntries(OWNED.map((n) => [n, sec[n]?.keys?.[n]])));

const L = store.get('ledger', null) || {};
let base = L.base ? cleanState(L.base) : cleanState(Object.fromEntries(OWNED.map((n) => [n, saves.get(n)])));
let pending = Array.isArray(L.pending) ? L.pending : [];
const cid = typeof L.cid === 'string' ? L.cid : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
let n = Number(L.n) || 0;
let state = fold();
let live = false, busy = false, timer = 0, fails = 0;
const listeners = new Set();

function fold() {
  const s = clone(base);
  for (const a of pending) apply(s, a, { now: a.at });
  return s;
}

function keep() {
  store.set('ledger', { cid, n, base, pending });
  for (const k of OWNED) saves.local(k, state[k]);
}

function show(next, a = null, r = null) {
  state = next;
  keep();
  for (const fn of listeners) fn(state, a, r);
}

/** The economy as the game shows it. Read only; change it with act(). */
export const economy = () => state;

/** Calls fn(state, action, result) after every action, and with no action when the server's copy replaces it. */
export function onEconomy(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Runs an action (see apply in economy/actions.js) on the shown economy and queues it for the server.
 * Returns the result; a refused action ({ ok: false }) changes nothing and isn't sent.
 */
export function act(action) {
  const a = { ...action, n: ++n, at: Date.now() };
  if ((a.t === 'stash' || a.t === 'pack') && a.u == null) a.u = state.backpack.next;
  const next = clone(state), r = apply(next, a, { now: a.at });
  if (!r.ok) {
    n--;
    return r;
  }
  pending.push(a);
  while (pending.length > PENDING_MAX) apply(base, pending.shift(), { now: Date.now() });
  show(next, a, r);
  schedule(DELAY);
  return r;
}

function schedule(ms) {
  if (!live || timer || busy) return;
  timer = setTimeout(send, ms);
}

/** Sends the queued actions. While the account has no economy on the server, the import (net/saves.js) goes first. */
async function send() {
  clearTimeout(timer);
  timer = 0;
  if (!live || busy || !pending.length) return;
  if (!owner.serverHas && !same(base, fresh())) {
    owner.importNow();
    return;
  }
  busy = true;
  const acts = pending.slice(0, ECON.actsMax).map(({ at, ...a }) => a);
  let retry = 0;
  try {
    const r = await call('POST', ECON.path, { cid, acts });
    if (r.ok) {
      fails = 0;
      take(r.data.sections, r.data.seen);
      savedVersion(r.data.from, r.data.version);
      for (const x of r.data.results) if (x.err && x.err !== 'funds') note('warn', 'economy: server refused ' + (acts.find((a) => a.n === x.n)?.t || '?') + ' (' + x.err + ')');
    } else if (r.status === 400) {
      note('warn', 'economy: dropped a batch the server could not read');
      pending = pending.slice(acts.length);
      keep();
    } else if (r.status === 401) {
      live = false;
    } else throw new Error('econ ' + r.status);
  } catch (err) {
    retry = RETRY[Math.min(fails++, RETRY.length - 1)];
    if (fails === 1) note('warn', 'economy: offline, actions wait on this device', { error: String(err?.message || err) });
  } finally {
    busy = false;
  }
  if (pending.length) schedule(retry || DELAY);
}

/** Takes the server's copy: drops the actions it has seen and shows what is left on top of it. */
function take(sections, seen = null) {
  base = fromSections(sections);
  if (seen != null) pending = pending.filter((a) => a.n > seen);
  const next = fold();
  if (same(next, state)) return keep();
  show(next);
}

// net/saves.js hands this module the OWNED sections it reads from the server, and asks it for the import.
owner.receive = (sections, importedUpTo) => {
  if (importedUpTo != null) pending = pending.filter((a) => a.n > importedUpTo);
  take(sections);
  schedule(DELAY);
};
owner.seq = () => n;
owner.reset = () => {
  base = fresh();
  pending = [];
  show(fold());
};
owner.start = () => {
  if (!account.online) return;
  live = true;
  schedule(0);
};
owner.stop = () => { live = false; };
