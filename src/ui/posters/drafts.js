// Saved poster drafts, kept on this device in IndexedDB per account: the finished image (what placing sends), the paint
// layer and the text boxes (what the editor reopens). A draft goes once the server takes it as a poster.
const DB = 'ubcsim-posters', STORE = 'drafts';
/** Drafts one account keeps on a device. */
export const DRAFTS_MAX = 12;

let db = null;
const opened = () => (db ||= new Promise((resolve, reject) => {
  const req = indexedDB.open(DB, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('owner', 'owner');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
}).catch((e) => {
  db = null;
  throw e;
}));

const run = async (mode, fn) => {
  const tx = (await opened()).transaction(STORE, mode), store = tx.objectStore(STORE);
  const req = fn(store);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
};

/** An account's drafts, newest first: [{ id, owner, at, image, paint, texts }]. */
export async function listDrafts(owner) {
  const all = (await run('readonly', (s) => s.index('owner').getAll(owner))) || [];
  return all.sort((a, b) => b.at - a.at);
}

/** Saves a draft (a new one when `d.id` is absent). Resolves with the saved draft, or null when the account already keeps DRAFTS_MAX. */
export async function saveDraft(owner, d) {
  if (!d.id && (await listDrafts(owner)).length >= DRAFTS_MAX) return null;
  const draft = { id: d.id || crypto.randomUUID(), owner, at: Date.now(), image: d.image, paint: d.paint, texts: d.texts || [] };
  await run('readwrite', (s) => s.put(draft));
  return draft;
}

export const deleteDraft = (id) => run('readwrite', (s) => s.delete(id));
