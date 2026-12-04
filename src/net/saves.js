// The cloud save. Holds the one in-memory copy of every saved key (SECTIONS in protocol.js) that the game's
// systems read and write, mirrors it to localStorage, and syncs it with the account's server save: writes are
// debounced (DEBOUNCE) and flushed on pagehide or when the tab is hidden, a version conflict (412) is merged
// per section (net/savemerge.js) and retried (after CONFLICTS in a row, with a backoff), a write whose answer
// was lost is recognised by this device's entry in the server's `writes`, and while the API is unreachable the
// changed sections wait in a queue kept in localStorage (ubcsim.cloud) that syncs on the next connection. The
// OWNED keys (the economy and its collections) are the server's: this module never writes them, and hands what
// it reads of them to net/ledger.js through `owner`.
import { note } from '../core/diag.js';
import { SECTIONS, SECTION_OF, SAVE_KEYS, SAVE_SHAPE, OWNED, ownedKeys } from './protocol.js';
import { mergeSection } from './savemerge.js';
import { account, call, logout } from './account.js';

const PREFIX = 'ubcsim.';
const DEBOUNCE = 2000, RETRY = [5000, 15000, 60000, 120000], CONFLICTS = 3, STALE = 30000, ACKS_MAX = 64;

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
const rid = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
/** This page's writer id for Save-Write: per page, so two tabs never overwrite each other's entry in `writes`. */
const WRITER = rid();

const mem = Object.fromEntries(SAVE_KEYS.map((k) => [k, read(k)]));
const meta = { account: null, version: 0, dirty: {}, at: 0, out: null, acks: [], ...read('cloud') };
let base = read('cloud.base') ?? null;
let live = false, closed = false, busy = false, timer = 0, fails = 0, conflicts = 0, hiddenAt = 0;
const listeners = new Map(), watchers = new Set();

/** Sync state for the account indicator: `at` is the last successful sync, `pending` the sections still to send. */
export const sync = { live: false, at: meta.at || 0, pending: Object.keys(meta.dirty).length, error: false };
const status = (patch) => {
  Object.assign(sync, patch, { live, pending: Object.keys(meta.dirty).length });
  for (const fn of watchers) fn(sync);
};
const keep = () => { if (!closed) write('cloud', meta); };

const synced = (name) => SECTIONS[name].keys.filter((k) => !OWNED.includes(k));
const FULL = Object.keys(SECTIONS).filter((name) => !synced(name).length);
const sectionKeys = (name) => Object.fromEntries(synced(name).filter((k) => mem[k] !== undefined && mem[k] !== null).map((k) => [k, mem[k]]));
const hasData = (name) => synced(name).some((k) => mem[k] !== undefined && mem[k] !== null);
const unowned = (keys) => keys && Object.fromEntries(Object.entries(keys).filter(([k]) => !OWNED.includes(k)));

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

/** The hooks net/ledger.js fills in. */
export const owner = { receive() {}, reset() {}, start() {}, stop() {}, unsent: () => 0 };

/** Moves to the server's new version when an economy action was the only write since the one this device saw. */
export function savedVersion(from, version) {
  if (meta.version !== from) return;
  meta.version = version;
  keep();
}

/** Hands the server's OWNED keys to the ledger; none means the account's economy is still empty. */
function receiveOwned(sections) {
  for (const name of FULL) delete meta.dirty[name];
  owner.receive(ownedKeys(sections));
}

export const saves = {
  /** The key's value, or `d` when there is none. Systems may keep and mutate it, then pass it back to set. */
  get(k, d) {
    const v = mem[k];
    return v === undefined || v === null ? d : v;
  },
  /** Stores the key's new value locally and queues it for the server (OWNED keys only go through net/ledger.js). */
  set(k, v) {
    if (closed) return;
    mem[k] = v;
    write(k, v);
    const name = SECTION_OF[k];
    if (!name || OWNED.includes(k)) return;
    if (!meta.dirty[name]) mark(name);
    else meta.dirty[name]++;
    schedule();
  },
  /** Stores the key on this device only: the ledger's copy of the economy. */
  local(k, v) {
    if (closed) return;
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

/** Queues a writer whose outcome this device has seen, to retire its entry in the server's `writes`. */
const acknowledge = (writer) => {
  meta.acks = [...meta.acks.filter((a) => a !== writer), writer].slice(-ACKS_MAX);
};

/**
 * Takes in the server's sections: merges each one with local changes, or adopts it when there are none.
 * `writes` holds each writer's last landed write until it is acknowledged. When this device's one unanswered write
 * (`meta.out`) is its writer's entry, what it sent becomes the base, so its changes aren't counted again; when it
 * isn't, the write never landed. Either way the writer is acknowledged with the next write. Only if `floor` shows
 * the entry was dropped (more than 512 writers never acknowledged theirs) can't it tell: the local copy of those
 * sections is kept in ubcsim.saveConflict and they merge without a base, which never adds a counter twice.
 */
function receive(version, sections, writes = {}, floor = 0) {
  const w = meta.out;
  if (w && writes[w.writer]?.[0] === w.id) base = { ...base, ...w.sections };
  else if (w && floor > w.from) {
    write('saveConflict', { at: Date.now(), version, sections: Object.fromEntries(Object.keys(w.sections).map((name) => [name, sectionKeys(name)])) });
    note('warn', 'saves: could not tell whether a write landed, local copy kept in saveConflict', { sections: Object.keys(w.sections) });
    base = { ...base, ...Object.fromEntries(Object.keys(w.sections).map((name) => [name, null])) };
  }
  if (w) acknowledge(w.writer);
  meta.out = null;
  receiveOwned(sections);
  for (const name of Object.keys(SECTIONS)) {
    const server = unowned(sections[name]?.keys);
    if (!server || FULL.includes(name)) continue;
    const local = sectionKeys(name);
    const dirty = !!meta.dirty[name];
    const merged = dirty ? mergeSection(name, base ? base[name] ?? null : null, local, server) : server;
    for (const k of synced(name)) if (!same(merged[k], mem[k])) apply(k, clone(merged[k]));
    if (dirty && same(merged, server)) delete meta.dirty[name];
  }
  base = Object.fromEntries(Object.entries(sections).map(([name, s]) => [name, unowned(s.keys)]));
  meta.version = version;
  write('cloud.base', base);
  keep();
}

async function pull() {
  const r = await call('GET', '/save');
  if (!r.ok) throw new Error('save ' + r.status);
  receive(r.data.version, r.data.data?.sections || {}, r.data.writes, r.data.writesFloor);
}

/**
 * Sends the changed sections now. The game calls it through the debounce, pagehide and visibility. A write whose
 * answer never came is settled first (pull), so there is never more than one write this device can't account for.
 */
export async function flush() {
  clearTimeout(timer);
  timer = 0;
  if (!live || busy) return;
  for (const name of FULL) delete meta.dirty[name];
  if (!Object.keys(meta.dirty).length) return;
  busy = true;
  let retry = 0, again = false;
  try {
    if (meta.out) await pull();
    const sent = { ...meta.dirty };
    if (!Object.keys(sent).length) return;
    const sections = Object.fromEntries(Object.keys(sent).map((name) => [name, { v: SECTIONS[name].v, keys: clone(sectionKeys(name)) }]));
    meta.out = { writer: WRITER, id: rid(), from: meta.version, sections: Object.fromEntries(Object.entries(sections).map(([name, s]) => [name, s.keys])) };
    keep();
    const acks = meta.acks;
    const r = await call('PUT', '/save', { v: SAVE_SHAPE, sections }, { 'If-Match': '"' + meta.version + '"', 'Save-Write': WRITER + ':' + meta.out.id, ...(acks.length ? { 'Save-Ack': acks.join(',') } : {}) });
    if (r.status < 500) meta.out = null;
    if (r.ok) {
      meta.version = r.data.version;
      meta.acks = meta.acks.filter((a) => !acks.includes(a));
      acknowledge(WRITER);
      base = { ...base };
      for (const [name, s] of Object.entries(sections)) base[name] = s.keys;
      for (const [name, gen] of Object.entries(sent)) if (meta.dirty[name] === gen) delete meta.dirty[name];
      meta.at = Date.now();
      write('cloud.base', base);
      keep();
      fails = conflicts = 0;
      status({ at: meta.at, error: false });
    } else if (r.status === 412) {
      await pull();
      if (++conflicts <= CONFLICTS) again = true;
      else {
        conflicts = 0;
        retry = RETRY[Math.min(fails++, RETRY.length - 1)];
      }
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
      meta.out = null;
      meta.acks = [];
      owner.reset();
      if (r.data.version) for (const k of SAVE_KEYS) if (!sections[SECTION_OF[k]]?.keys?.[k] && mem[k] !== undefined) apply(k, undefined);
    }
    if (!base) for (const name of Object.keys(SECTIONS)) if (hasData(name) && !meta.dirty[name]) meta.dirty[name] = 1;
    meta.account = account.id;
    receive(r.data.version, sections, r.data.writes, r.data.writesFloor);
    live = true;
    status({ at: meta.at || (r.data.version ? Date.now() : 0), error: false });
    await flush();
    owner.start();
  } catch (err) {
    note('warn', 'saves: offline, progress stays on this device', { error: String(err?.message || err) });
    status({ error: true });
  }
}

/**
 * Signs this browser out once everything has synced: ends the session (net/account.js logout), then clears the
 * account's copy here (kept in ubcsim.saveBackup) and stops saving, so the reload starts as an empty guest.
 * Resolves 'ok', 'unsynced' (offline or writes still waiting) or 'failed'.
 */
export async function signOut() {
  await flush();
  if (!live || busy || meta.out || Object.keys(meta.dirty).length || owner.unsent()) return 'unsynced';
  if (!(await logout())) return 'failed';
  closed = true;
  live = false;
  clearTimeout(timer);
  owner.stop();
  owner.reset();
  write('saveBackup', { account: meta.account, at: Date.now(), keys: mem });
  for (const k of SAVE_KEYS) write(k, undefined);
  for (const k of ['cloud', 'cloud.base', 'ledger', 'ledger.base']) write(k, undefined);
  return 'ok';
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
