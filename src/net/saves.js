// The cloud save. Holds the one in-memory copy of every saved key (SECTIONS in protocol.js) that the game's
// systems read and write, mirrors it to localStorage, and syncs it with the account's server save: writes are
// debounced (DEBOUNCE) and flushed on pagehide or when the tab is hidden, a version conflict (412) is merged
// per section (net/savemerge.js) and retried, and while the API is unreachable the changed sections wait in a
// queue kept in localStorage (ubcsim.cloud) that syncs on the next connection. The OWNED sections (the
// economy) are the server's: this module never writes them back except for the one-time import, and hands
// what it reads of them to net/ledger.js through `owner`.
import { note } from '../core/diag.js';
import { SECTIONS, SECTION_OF, SAVE_KEYS, SAVE_SHAPE, OWNED } from './protocol.js';
import { mergeSection } from './savemerge.js';
import { account, call } from './account.js';

const PREFIX = 'ubcsim.';
const DEBOUNCE = 2000, RETRY = [5000, 15000, 60000, 120000], CONFLICTS = 3, STALE = 30000;

const read = (k) => {
  try {
    const v = localStorage.getItem(PREFIX + k);
    return v == null ? undefined : JSON.parse(v);
  } catch {
    return undefined;
  }
};
const write = (k, v) => {
  try {
    if (v === undefined || v === null) localStorage.removeItem(PREFIX + k);
    else localStorage.setItem(PREFIX + k, JSON.stringify(v));
  } catch {}
};
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const mem = Object.fromEntries(SAVE_KEYS.map((k) => [k, read(k)]));
const meta = { account: null, version: 0, dirty: {}, at: 0, ...read('cloud') };
let base = read('cloud.base') ?? null;
let live = false, busy = false, timer = 0, fails = 0, conflicts = 0, hiddenAt = 0;
const listeners = new Map(), watchers = new Set();

/** Sync state for the account indicator: `at` is the last successful sync, `pending` the sections still to send. */
export const sync = { live: false, at: meta.at || 0, pending: Object.keys(meta.dirty).length, error: false };
const status = (patch) => {
  Object.assign(sync, patch, { live, pending: Object.keys(meta.dirty).length });
  for (const fn of watchers) fn(sync);
};
const keep = () => write('cloud', meta);

const sectionKeys = (name) => Object.fromEntries(SECTIONS[name].keys.filter((k) => mem[k] !== undefined && mem[k] !== null).map((k) => [k, mem[k]]));
const hasData = (name) => SECTIONS[name].keys.some((k) => mem[k] !== undefined && mem[k] !== null);

function schedule(ms = DEBOUNCE) {
  if (!live || timer) return;
  timer = setTimeout(flush, ms);
}

function mark(name) {
  meta.dirty[name] = (meta.dirty[name] || 0) + 1;
  keep();
  status({});
}

/** Replaces a key's value from the server or a merge and tells the system that owns it. */
function apply(k, v) {
  mem[k] = v;
  write(k, v);
  for (const fn of listeners.get(k) || []) {
    try { fn(v); } catch (err) { note('warn', 'saves: reload failed', { key: k, error: String(err?.message || err) }); }
  }
}

/**
 * The hooks net/ledger.js fills in. `serverHas` is whether the account has an economy on the server yet;
 * until it does, the device's own economy is sent once as the import.
 */
export const owner = { serverHas: false, receive() {}, seq: () => 0, reset() {}, start() {}, stop() {}, importNow: () => importNow() };

function importNow() {
  if (owner.serverHas) return;
  for (const name of OWNED) if (!meta.dirty[name]) mark(name);
  schedule(0);
}

/** Moves to the server's new version when an economy action was the only write since the one this device saw. */
export function savedVersion(from, version) {
  if (meta.version !== from) return;
  meta.version = version;
  keep();
}

const ownedOf = (sections) => Object.fromEntries(OWNED.filter((n) => sections?.[n]).map((n) => [n, sections[n]]));

/** Takes the server's OWNED sections, if it has any, for the ledger. */
function receiveOwned(sections, importedUpTo = null) {
  const own = ownedOf(sections);
  if (!Object.keys(own).length) return;
  owner.serverHas = true;
  for (const name of OWNED) delete meta.dirty[name];
  owner.receive(own, importedUpTo);
}

export const saves = {
  /** The key's value, or `d` when there is none. Systems may keep and mutate it, then pass it back to set. */
  get(k, d) {
    const v = mem[k];
    return v === undefined || v === null ? d : v;
  },
  /** Stores the key's new value locally and queues it for the server (OWNED keys only go through net/ledger.js). */
  set(k, v) {
    mem[k] = v;
    write(k, v);
    const name = SECTION_OF[k];
    if (!name || OWNED.includes(name)) return;
    if (!meta.dirty[name]) mark(name);
    else meta.dirty[name]++;
    schedule();
  },
  /** Stores the key on this device only: the ledger's copy of the economy. */
  local(k, v) {
    mem[k] = v;
    write(k, v);
  },
  /** Calls fn(value) when the key is replaced by the account's copy (on sign-in or after a merge). */
  onReplace(k, fn) {
    if (!listeners.has(k)) listeners.set(k, new Set());
    listeners.get(k).add(fn);
    return () => listeners.get(k).delete(fn);
  },
};

export function onSync(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

/** Takes in the server's sections: merges each one with local changes, or adopts it when there are none. */
function receive(version, sections) {
  receiveOwned(sections);
  for (const name of Object.keys(SECTIONS)) {
    const server = sections[name]?.keys;
    if (!server || OWNED.includes(name)) continue;
    const local = sectionKeys(name);
    const dirty = !!meta.dirty[name];
    const merged = dirty ? mergeSection(name, base ? base[name] ?? null : null, local, server) : server;
    for (const k of SECTIONS[name].keys) if (!same(merged[k], mem[k])) apply(k, clone(merged[k]));
    if (dirty && same(merged, server)) delete meta.dirty[name];
  }
  base = Object.fromEntries(Object.entries(sections).map(([name, s]) => [name, s.keys]));
  meta.version = version;
  write('cloud.base', base);
  keep();
}

async function pull() {
  const r = await call('GET', '/save');
  if (!r.ok) throw new Error('save ' + r.status);
  receive(r.data.version, r.data.data?.sections || {});
}

/** Sends the changed sections now. The game calls it through the debounce, pagehide and visibility. */
export async function flush() {
  clearTimeout(timer);
  timer = 0;
  if (!live || busy) return;
  if (owner.serverHas) for (const name of OWNED) delete meta.dirty[name];
  const sent = { ...meta.dirty };
  if (!Object.keys(sent).length) return;
  busy = true;
  const importing = OWNED.some((name) => sent[name]), upTo = importing ? owner.seq() : null;
  const sections = Object.fromEntries(Object.keys(sent).map((name) => [name, { v: SECTIONS[name].v, keys: clone(sectionKeys(name)) }]));
  let retry = 0, again = false;
  try {
    const r = await call('PUT', '/save', { v: SAVE_SHAPE, sections }, { 'If-Match': '"' + meta.version + '"' });
    if (r.ok) {
      meta.version = r.data.version;
      base = { ...base };
      for (const [name, s] of Object.entries(sections)) base[name] = s.keys;
      for (const [name, gen] of Object.entries(sent)) if (meta.dirty[name] === gen) delete meta.dirty[name];
      receiveOwned(r.data.adjusted, r.data.imported ? upTo : null);
      meta.at = Date.now();
      write('cloud.base', base);
      keep();
      fails = conflicts = 0;
      status({ at: meta.at, error: false });
    } else if (r.status === 412 && ++conflicts <= CONFLICTS) {
      await pull();
      again = true;
    } else if (r.status === 401) {
      live = false;
      owner.stop();
      status({ error: true });
    } else {
      throw new Error('save ' + r.status);
    }
  } catch (err) {
    retry = RETRY[Math.min(fails++, RETRY.length - 1)];
    if (fails === 1) note('warn', 'saves: sync failed, keeping changes on this device', { error: String(err?.message || err) });
    status({ error: true });
  } finally {
    busy = false;
  }
  if (again) return flush();
  if (Object.keys(meta.dirty).length) schedule(retry || DEBOUNCE);
}

/**
 * Starts syncing once the account is online (net/account.js connect()). On a new device, or the first time
 * this device syncs, local progress is merged with the account's. Signing in to a different account replaces
 * the local copy with that account's (the previous one is kept in ubcsim.saveBackup). Never rejects.
 */
export async function startSaves() {
  if (!account.online || live) return;
  try {
    const r = await call('GET', '/save');
    if (!r.ok) throw new Error('save ' + r.status);
    const sections = r.data.data?.sections || {};
    if (meta.account && meta.account !== account.id) {
      write('saveBackup', { account: meta.account, at: Date.now(), keys: mem });
      base = null;
      meta.dirty = {};
      owner.serverHas = false;
      owner.reset();
      if (r.data.version) for (const k of SAVE_KEYS) if (!sections[SECTION_OF[k]]?.keys?.[k] && mem[k] !== undefined) apply(k, undefined);
    }
    owner.serverHas = OWNED.some((n) => sections[n]);
    if (!base) for (const name of Object.keys(SECTIONS)) if (hasData(name) && !meta.dirty[name]) meta.dirty[name] = 1;
    meta.account = account.id;
    receive(r.data.version, sections);
    live = true;
    status({ at: meta.at || (r.data.version ? Date.now() : 0), error: false });
    await flush();
    owner.start();
  } catch (err) {
    note('warn', 'saves: offline, progress stays on this device', { error: String(err?.message || err) });
    status({ error: true });
  }
}

const away = () => {
  if (timer || Object.keys(meta.dirty).length) flush();
};
addEventListener('pagehide', away);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    away();
  } else if (live && !busy && hiddenAt && Date.now() - hiddenAt > STALE) {
    pull().then(() => schedule(), () => {});
  }
});
addEventListener('online', () => { if (live) schedule(0); });
