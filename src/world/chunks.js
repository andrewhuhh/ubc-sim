// ?baked=1: world geometry baked at deploy (tools/bake-chunks.mjs) and streamed per tile instead of built at boot.
// data/world/<district>/chunks.json maps tier, kind, builder and tile key to a chunk file, used only when the booted
// terrain detail and decor match the tier's preset; files load through Cache Storage
// (core/chunkcache.js) and decode on the boot worker (world/chunkcodec.js). The far-shell facade atlas is baked too, but
// committed (data/facades/, tools/bake-facades.mjs), as Chromium draws it and Workers Builds has no browser.
import { fetchRelease, releaseUrl } from '../core/loading.js';
import { offThread } from '../core/offthread.js';
import { cachedFetch, prune } from '../core/chunkcache.js';
import { decodeChunk } from './chunkcodec.js';
import { BOOT } from '../core/quality.js';
import { FACADES, FACADE_SIZE, STYLES } from '../buildings/facadeatlas.js';

export const BAKED = new URLSearchParams(location.search).get('baked') === '1';
let index = null, all = null, base = '', facades = null;

/** Load the district's chunk index and the facade atlas (only with ?baked=1). Without it every builder builds on the device as before. */
export async function loadChunkIndex(district) {
  if (!BAKED) return null;
  await Promise.all([loadFacades(), district.world && loadTiers(district)]);
  return index;
}

async function loadTiers(district) {
  try {
    const res = await fetchRelease(district.world + 'chunks.json', true);
    all = res.ok ? await res.json() : null;
    const tier = all?.tiers?.[BOOT.tier];
    base = district.world;
    if (tier && tier.terrainError === BOOT.terrainError && tier.decor === BOOT.decor) index = tier;
  } catch {}
}

export const chunked = () => !!index;

/** The far-shell facade atlas (buildings/facadeatlas.js) drawn at bake time by tools/bake-facades.mjs: gzip of the maps then the lits layers. */
async function loadFacades() {
  try {
    const res = await cachedFetch(releaseUrl(FACADES));
    if (!res.ok) return;
    const bytes = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const S = FACADE_SIZE, n = STYLES.length + 1, half = S * S * 4 * n;
    if (bytes.length === half * 2) facades = { S, n, maps: bytes.subarray(0, half), lits: bytes.subarray(half) };
  } catch {}
}

/** The baked facade atlas, or null to draw it on the device. */
export const bakedFacades = () => facades;

/** The chunk file for one builder's tile, or null when it was not baked. */
export const chunkFile = (kind, builder, key) => {
  const f = index?.[kind]?.[builder]?.[key];
  return f ? (f[0] === '/' ? f : base + f) : null;
};

/** Fetch and decode one chunk: [{ name, index, attrs, sizes }]. */
export async function loadChunk(file) {
  const res = await cachedFetch(releaseUrl(file));
  if (!res.ok) throw new Error(file + ' ' + res.status);
  const bytes = await res.arrayBuffer();
  return offThread('chunk', () => decodeChunk(bytes), bytes);
}

/** Drop cached chunks this release no longer lists (any tier), keeping the facade atlas. */
export function pruneChunks() {
  if (!all) return;
  const keep = new Set();
  const add = (f) => keep.add(new URL(releaseUrl(f), location.href).pathname);
  for (const tier of Object.values(all.tiers || {})) for (const kind of Object.values(tier)) if (kind && typeof kind === 'object') for (const b of Object.values(kind)) for (const f of Object.values(b)) add(f[0] === '/' ? f : base + f);
  add(FACADES);
  prune(keep);
}
