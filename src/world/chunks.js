// ?baked=1: world geometry baked at deploy (tools/bake-chunks.mjs) and streamed per tile instead of built at boot.
// data/world/<district>/chunks.json maps tier, kind, builder and tile key to a chunk file, used only when the booted
// terrain detail and decor match the tier's preset; files load through Cache Storage
// (core/chunkcache.js) and decode on the boot worker (world/chunkcodec.js).
import { fetchRelease, releaseUrl } from '../core/loading.js';
import { offThread } from '../core/offthread.js';
import { cachedFetch, cachedOnly, prune } from '../core/chunkcache.js';
import { decodeChunk } from './chunkcodec.js';
import { BOOT } from '../core/quality.js';

export const BAKED = new URLSearchParams(location.search).get('baked') === '1';
let index = null, all = null, base = '', trees = null, treesLoad = null;

/** Load the district's chunk index (only with ?baked=1 where DecompressionStream exists). Without it every builder builds on the device as before. */
export async function loadChunkIndex(district) {
  if (!BAKED || !district.world || typeof DecompressionStream === 'undefined') return null;
  try {
    const res = await fetchRelease(district.world + 'chunks.json', true);
    all = res.ok ? await res.json() : null;
    const tier = all?.tiers?.[BOOT.tier];
    base = district.world;
    if (tier && tier.terrainError === BOOT.terrainError && tier.decor === BOOT.decor) index = tier;
  } catch {}
  return index;
}

export const chunked = () => !!index;

/** The campus trees as world/trees.js plantCampus leaves them, baked for this tier, or null to plant them here. */
export const bakedTrees = () => trees;

/**
 * Starts reading this tier's baked trees (once) and settles when they have loaded or failed. Only a copy already in
 * Cache Storage is used: on a first visit the trees are planted here and pruneChunks fetches the file after ready, so
 * it never adds to the boot downloads.
 */
export function loadBakedTrees() {
  if (!treesLoad && index?.trees) treesLoad = cachedOnly(releaseUrl(chunkPath(index.trees))).then((res) => (res?.ok ? res.json() : null)).then((t) => { trees = t; }, () => {});
  return treesLoad;
}

const chunkPath = (f) => (f[0] === '/' ? f : base + f);

/** The chunk file for one builder's tile, or null when it was not baked. */
export const chunkFile = (kind, builder, key) => {
  const f = index?.[kind]?.[builder]?.[key];
  return f ? chunkPath(f) : null;
};

/** Fetch and decode one chunk: [{ name, index, attrs, sizes }]. */
export async function loadChunk(file) {
  const res = await cachedFetch(releaseUrl(file));
  if (!res.ok) throw new Error(file + ' ' + res.status);
  const bytes = await res.arrayBuffer();
  return offThread('chunk', () => decodeChunk(bytes), bytes);
}

/** Drop cached chunks this release no longer lists (any tier), and fetch this tier's baked trees for the next visit. */
export function pruneChunks() {
  if (!all) return;
  if (index?.trees && !trees) cachedFetch(releaseUrl(chunkPath(index.trees))).catch(() => {});
  const keep = new Set();
  for (const tier of Object.values(all.tiers || {})) for (const kind of Object.values(tier)) if (kind && typeof kind === 'object') for (const b of Object.values(kind)) for (const f of Object.values(b)) keep.add(new URL(releaseUrl(chunkPath(f)), location.href).pathname);
  for (const tier of Object.values(all.tiers || {})) if (tier.trees) keep.add(new URL(releaseUrl(chunkPath(tier.trees)), location.href).pathname);
  prune(keep);
}
