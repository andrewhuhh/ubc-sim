// The world's data as the client loads it: the district's tile index and its 512 m tiles (tools/bake-world.mjs,
// docs/STREAMING.md), put back together into the campus and lots objects the builders read.
import { joinWorld } from './tiledata.js';
import { fetchRelease, setProgress } from '../core/loading.js';

/** [campus, lots] for the district, from data/world/<district>/ (lots is null where the district has none). */
export async function loadWorldData(district, from, to) {
  const base = district.world;
  const res = await fetchRelease(base + 'index.json');
  if (!res.ok) throw new Error(base + 'index.json ' + res.status + ': bake the world tiles first (node tools/bake-world.mjs)');
  const index = await res.json();
  const files = Object.values(index.tiles);
  let done = 0;
  const tiles = await Promise.all(files.map(async (f) => {
    const r = await fetchRelease(base + f);
    if (!r.ok) throw new Error(base + f + ' ' + r.status);
    const t = await r.json();
    setProgress(from + (to - from) * (++done / files.length));
    return t;
  }));
  const out = joinWorld(index.rest, index.counts, tiles);
  return [out.campus, out.lots ?? null];
}
