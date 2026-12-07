// Content-hashed release files (tools/pin-release.mjs names them <name>.<12 hex>.<ext>) kept in Cache Storage, so a
// return visit reads them from disk even after the HTTP cache lets them go. A deploy only renames the files whose bytes
// changed, so a returning player downloads just those; prune() drops entries the running release no longer lists.
const NAME = 'ubc-chunks';
const HASHED = /\.[0-9a-f]{12}\.[a-z]+$/;

/** Downloads a hashed release file into the cache unless it is there; settles once it is stored, failed or `signal` aborted it. */
export async function store(url, signal) {
  if (!HASHED.test(url) || !globalThis.caches) return;
  try {
    const cache = await caches.open(NAME);
    if (await cache.match(url)) return;
    const res = await fetch(url, { signal });
    if (res.ok) await cache.put(url, res);
  } catch {}
}

/** The cached response for a hashed release file, or null (never touches the network). */
export async function cachedOnly(url) {
  if (!HASHED.test(url) || !globalThis.caches) return null;
  try {
    return (await (await caches.open(NAME)).match(url)) || null;
  } catch {
    return null;
  }
}

/** Delete cached files whose path is not in keep (a Set of site paths). */
export async function prune(keep) {
  if (!globalThis.caches) return;
  try {
    const cache = await caches.open(NAME);
    for (const req of await cache.keys()) if (!keep.has(new URL(req.url).pathname)) await cache.delete(req);
  } catch {}
}
