// Baked world geometry (on unless ?baked=0): built at deploy (tools/bake-chunks.mjs) and read per tile instead of
// built at boot.
// data/world/<district>/chunks.json maps tier, kind, builder and tile key to a chunk file, used only when the booted
// terrain detail and decor match the tier's preset; files load through Cache Storage
// (core/chunkcache.js) and decode on the boot worker (world/chunkcodec.js).
import { fetchRelease, releaseUrl } from '../core/loading.js';
import { offThread } from '../core/offthread.js';
import { cachedOnly, prune, store } from '../core/chunkcache.js';
import { decodeChunk } from './chunkcodec.js';
import { BOOT } from '../core/quality.js';
import { residentTiles } from './tilestream.js';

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
 * Cache Storage is used: on a first visit the trees are planted here and pruneChunks fetches the file during the
 * warm-up for the next visit.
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
 * (the caller builds it here). Like the trees, chunks never hold up the first frame: pruneChunks fetches them during
 * the warm-up for the next visit.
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

const stop = new AbortController();
let pruning = null;

/**
 * Drop cached chunks this release no longer lists (any tier), then fetch this tier's chunks and trees for the next
 * visit, the ground first, FETCHES at a time; a streaming tier (world/tilestream.js) fetches only its trees, since it
 * drapes its ground and paint tiles itself. Boot starts it during the warm-up and ends it with endPrefetch before
 * play unlocks, so nothing downloads in play.
 */
export function pruneChunks() {
  pruning ??= (async () => {
    if (!all) return;
    const keep = new Set();
    for (const tier of Object.values(all.tiers || {})) for (const url of filesOf(tier)) keep.add(new URL(url, location.href).pathname);
    await prune(keep);
    if (!index) return;
    const todo = filesOf(residentTiles() ? { ground: index.ground, ...index } : { trees: index.trees });
    const lane = async () => {
      for (let url; !stop.signal.aborted && (url = todo.shift());) await store(url, stop.signal);
    };
    await Promise.all(Array.from({ length: FETCHES }, lane));
  })();
  return pruning;
}

/** Waits up to `ms` for pruneChunks to finish, then aborts what is left (the next visit drapes those tiles itself). */
export async function endPrefetch(ms = 8000) {
  await Promise.race([pruning, new Promise((r) => setTimeout(r, ms))]);
  stop.abort();
  await pruning;
}
