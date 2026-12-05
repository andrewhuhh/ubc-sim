// Baked world geometry (on unless ?baked=0): built at deploy (tools/bake-chunks.mjs) and read per tile instead of
// built at boot.
// data/world/<district>/chunks.json maps tier, kind, builder and tile key to a chunk file, used only when the booted
// terrain detail and decor match the tier's preset; files load through Cache Storage
// (core/chunkcache.js) and decode on the boot worker (world/chunkcodec.js).
import { fetchRelease, releaseUrl } from '../core/loading.js';
import { offThread } from '../core/offthread.js';
import { cachedFetch, cachedOnly, prune } from '../core/chunkcache.js';
import { decodeChunk } from './chunkcodec.js';
import { BOOT } from '../core/quality.js';

export const BAKED = new URLSearchParams(location.search).get('baked') !== '0';
let index = null, all = null, base = '', trees = null, treesLoad = null;

/** Load the district's chunk index (unless ?baked=0, where DecompressionStream exists). Without it every builder builds on the device. */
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

/**
 * Decode one chunk from Cache Storage: [{ name, index, attrs, sizes }], or null when this device hasn't fetched it yet
 * (the caller builds it here). Like the trees, chunks never add to the boot downloads: pruneChunks fetches them after
 * ready for the next visit.
 */
export async function loadChunk(file) {
  const res = await cachedOnly(releaseUrl(file));
  if (!res?.ok) return null;
  const bytes = await res.arrayBuffer();
  return offThread('chunk', () => decodeChunk(bytes), bytes);
}

const FETCHES = 4;

const filesOf = (tier) => {
  const out = [];
  for (const kind of Object.values(tier)) if (kind && typeof kind === 'object') for (const b of Object.values(kind)) out.push(...Object.values(b));
  if (tier.trees) out.push(tier.trees);
  return out.map((f) => releaseUrl(chunkPath(f)));
};

/** Drop cached chunks this release no longer lists (any tier), then fetch this tier's chunks and trees for the next visit, the ground first, FETCHES at a time. */
export async function pruneChunks() {
  if (!all) return;
  const keep = new Set();
  for (const tier of Object.values(all.tiers || {})) for (const url of filesOf(tier)) keep.add(new URL(url, location.href).pathname);
  await prune(keep);
  if (!index) return;
  const todo = filesOf({ ground: index.ground, ...index });
  const lane = async () => {
    for (let url; (url = todo.shift());) if (!(await cachedOnly(url))) await cachedFetch(url).then((r) => r.arrayBuffer(), () => {});
  };
  await Promise.all(Array.from({ length: FETCHES }, lane));
}
