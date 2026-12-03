import { joinWorld } from './tiledata.js';
import { fetchJSON, fetchRelease, setProgress } from '../core/loading.js';

const TILES = new URLSearchParams(location.search).get('tiles') === '1';

async function fromTiles(base, from, to) {
  const index = await (await fetchRelease(base + 'index.json')).json();
  const files = Object.values(index.tiles);
  let done = 0;
  const tiles = await Promise.all(files.map(async (f) => {
    const res = await fetchRelease(base + f);
    if (!res.ok) throw new Error(base + f + ' ' + res.status);
    const t = await res.json();
    setProgress(from + (to - from) * (++done / files.length));
    return t;
  }));
  const out = joinWorld(index.rest, index.counts, tiles);
  return [out.campus, out.lots ?? null];
}

export async function loadWorldData(district, from, to) {
  if (TILES && district.world) {
    try {
      return await fromTiles(district.world, from, to);
    } catch (e) {
      console.warn('tiles: falling back to ' + district.data, e);
    }
  }
  return Promise.all([fetchJSON(district.data, from, to), district.lots && fetchRelease(district.lots).then((r) => r.json()).catch(() => null)]);
}
