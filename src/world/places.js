import { centroid } from './world.js';

/** Where a new arrival (no saved spot, no bus arrival) appears: scattered around the Main Mall fountain. */
export const FIRST_SPAWN = [['Martha Piper Fountain', 'Martha Piper Fountain']];

export const SPAWN_POINTS = [
  ['Martha Piper Fountain', 'Martha Piper Fountain'],
  ['Ladner Clock Tower', 'Main Mall'],
  ['Nest Outdoor Basketball Court', 'the Nest'],
  ['Walter C. Koerner Library', 'Koerner Library'],
  ['Rose Garden', 'the Rose Garden'],
  ['Museum of Anthropology', 'MOA'],
  ['Brock Commons - Tallwood House', 'Brock Commons'],
  ['War Memorial Gym', 'War Memorial Gym'],
];

export function placeIndex() {
  const list = [];
  const seen = new Set();
  const find = (name) => list.find((p) => p.name === name);
  return {
    list,
    find,
    add(p) {
      if (!p.name || seen.has(p.name)) return;
      seen.add(p.name);
      list.push(p);
    },
    sort() { list.sort((a, b) => a.name.localeCompare(b.name)); },
    resolve: (pairs) => pairs.map(([key, label]) => ({ ...find(key), label })).filter((p) => p.x != null),
  };
}

export function addMapPlaces(places, data, world) {
  for (const l of world.labels) places.add({ name: l.name, x: l.x, z: l.z, kind: 'building', size: l.size });
  for (const p of data.pois) places.add({ name: p.n, x: p.x, z: p.z, kind: p.t });
  for (const a of data.areas) if (a.n) { const [x, z] = centroid(a.p); places.add({ name: a.n, x, z, kind: a.t, poly: a.p }); }
  for (const s of data.sites || []) places.add({ name: s.n, x: s.x, z: s.z, kind: s.t, poly: s.p });
}

export function addShopPlaces(places, world, physics) {
  const count = new Map();
  for (const f of [...world.storefronts.fronts, ...(world.storefronts.indoor || [])]) count.set(f.shop.n, (count.get(f.shop.n) || 0) + 1);
  for (const f of world.storefronts.fronts) {
    const where = count.get(f.shop.n) > 1 ? f.b.n || physics.nearestNamed(f.x, f.z, 80)?.name : null;
    places.add({ name: f.shop.n + (where ? ' (' + where + ')' : ''), x: f.x + f.nx * 2.5, z: f.z + f.nz * 2.5, kind: 'shop', cat: f.shop.t });
  }
  for (const it of world.storefronts.indoor || []) {
    const where = count.get(it.shop.n) > 1 ? it.b.n || physics.nearestNamed(it.x, it.z, 80)?.name : null;
    places.add({ name: it.shop.n + (where ? ' (' + where + ')' : ''), x: it.x, z: it.z, kind: 'shop', cat: it.shop.t });
  }
}
