export const TILE = 512;

/** Each district's source data, which tools/bake-world.mjs cuts into data/world/<district>/: the only form the client loads. */
export const SOURCES = { ubc: { campus: 'data/campus.json', lots: 'data/lots.json' }, downtown: { campus: 'data/downtown.json' } };

const TILED = {
  campus: ['buildings', 'areas', 'roads', 'trees', 'pois', 'shops', 'veg.hedges'],
  lots: ['lots', 'barriers'],
};

const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const set = (obj, path, v) => {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((o, k) => o[k], obj)[last] = v;
};

function anchor(rec) {
  if (Array.isArray(rec)) return [rec[0], rec[1]];
  if (Number.isFinite(rec.x)) return [rec.x, rec.z];
  const p = rec.p || rec.ring;
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [x / (p.length / 2), z / (p.length / 2)];
}

export const tileOf = (x, z) => Math.floor(x / TILE) + '_' + Math.floor(z / TILE);

/** Keys of every tile a flat [x, z, ...] polyline or ring's bounding box touches. */
export function tilesTouched(p, pad = 0) {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]);
    minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]);
  }
  const out = [];
  for (let i = Math.floor((minx - pad) / TILE); i <= Math.floor((maxx + pad) / TILE); i++) for (let j = Math.floor((minz - pad) / TILE); j <= Math.floor((maxz + pad) / TILE); j++) out.push(i + '_' + j);
  return out;
}

export function splitWorld(sources) {
  const rest = structuredClone(sources), counts = {}, tiles = {};
  for (const [src, paths] of Object.entries(TILED)) {
    if (!sources[src]) continue;
    for (const path of paths) {
      const list = get(sources[src], path);
      if (!Array.isArray(list)) continue;
      const id = src + ':' + path;
      counts[id] = list.length;
      set(rest[src], path, null);
      list.forEach((rec, i) => {
        const key = tileOf(...anchor(rec));
        const t = (tiles[key] ||= {});
        const slot = (t[id] ||= { i: [], r: [] });
        slot.i.push(i);
        slot.r.push(rec);
      });
    }
  }
  return { rest, counts, tiles };
}

export function joinWorld(rest, counts, tiles) {
  const out = structuredClone(rest);
  for (const [id, n] of Object.entries(counts)) {
    const [src, path] = id.split(':');
    const list = new Array(n);
    for (const t of tiles) {
      const slot = t[id];
      if (slot) slot.i.forEach((at, k) => { list[at] = slot.r[k]; });
    }
    set(out[src], path, list);
  }
  return out;
}
