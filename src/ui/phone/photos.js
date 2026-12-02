export const PHOTO_CAP = 120;

const subs = new Set();
let db = null;

function open() {
  if (db) return db;
  db = new Promise((resolve) => {
    try {
      const req = indexedDB.open('ubcsim', 2);
      req.onupgradeneeded = (e) => {
        if (e.oldVersion < 1) return req.result.createObjectStore('photos', { keyPath: 'id', autoIncrement: true });
        req.transaction.objectStore('photos').openCursor().onsuccess = (c) => {
          const cur = c.target.result;
          if (!cur) return;
          if (!cur.value.pinned) cur.update({ ...cur.value, pinned: true });
          cur.continue();
        };
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return db;
}

async function run(mode, fn, fallback) {
  const d = await open();
  if (!d) return fallback;
  return new Promise((resolve) => {
    try {
      const tx = d.transaction('photos', mode);
      const req = fn(tx.objectStore('photos'));
      tx.oncomplete = () => resolve(req.result ?? fallback);
      tx.onerror = tx.onabort = () => resolve(fallback);
    } catch {
      resolve(fallback);
    }
  });
}

const changed = () => { for (const fn of subs) fn(); };
const lite = ({ blob, ...rest }) => rest;

export const available = async () => !!(await open());
export const count = () => run('readonly', (s) => s.count(), 0);
export const get = (id) => run('readonly', (s) => s.get(id), null);

export async function list() {
  const all = await run('readonly', (s) => s.getAll(), []);
  return all.map(lite).sort((a, b) => b.at - a.at);
}

export async function add(rec) {
  if (!(await available()) || (await count()) >= PHOTO_CAP) return null;
  const id = await run('readwrite', (s) => s.add({ pinned: true, ...rec }), null);
  if (id == null) return null;
  changed();
  return { ...rec, id };
}

export async function update(id, patch) {
  const rec = await get(id);
  if (!rec) return null;
  const next = { ...rec, ...patch, id };
  await run('readwrite', (s) => s.put(next), null);
  changed();
  return next;
}

export async function remove(id) {
  await run('readwrite', (s) => s.delete(id), null);
  changed();
}

export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
