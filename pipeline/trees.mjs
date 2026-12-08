// Rebuild the small GPS-inventory overlay. No provider API is called by the game.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { nearLine } from '../src/activities/races/racerules.js';

const revision = 'c259a74b3008b902dbce0cdd24b2fb3dbda6d5bb';
const source = 'https://raw.githubusercontent.com/UBCGeodata/ubc-geospatial-opendata/' + revision + '/ubcv/landscape/geojson/ubcv_campus_trees.geojson';
const digest = 'c12c5b3dfdf57bc8c4013310cd78974baf1a6a514d6d2b8ad9d1411c9e4a25c0';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const here = (name) => new URL('../' + name, import.meta.url);
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const download = async () => {
  const response = await fetch(source, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw Error('Tree inventory: HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
};
const raw = file ? fs.readFileSync(file) : await download();
assert.equal(sha256(raw), digest, 'Expected the pinned UBC inventory snapshot');
const inventory = JSON.parse(raw), campus = JSON.parse(fs.readFileSync(here('data/campus.json')));
await import('../tools/browserish.mjs');
const { pointInRing } = await import('../src/world/physics.js');
const lawns = campus.areas.filter((a) => ['grass', 'garden', 'park'].includes(a.t)).map((a) => {
  const xs = a.p.filter((_, i) => i % 2 === 0), zs = a.p.filter((_, i) => i % 2 === 1);
  return { ...a, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
});
const onLawn = (x, z) => lawns.some((a) => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 &&
  pointInRing(a.p, x, z) && !a.h?.some((hole) => pointInRing(hole, x, z)));
const { lat, lon, kx, kz } = campus.origin;
const maxDistance = 2.5;
const cell = (i, j) => i * 65536 + j;
const grid = new Map(), points = [];
const insert = (x, z, layer) => {
  const key = cell(Math.floor(x / maxDistance), Math.floor(z / maxDistance));
  if (!grid.has(key)) grid.set(key, []);
  const p = { x, z, layer, distance: Infinity, second: Infinity };
  grid.get(key).push(p);
  points.push(p);
};
for (const [x, z] of campus.trees) insert(x, z, 'base');
const crowns = Buffer.from(campus.veg.trees, 'base64');
assert.equal(crowns.length % 5, 0);
for (let i = 0; i < crowns.length; i += 5) {
  insert(Math.floor(campus.bounds[0]) + crowns.readUInt16LE(i) / 10,
    Math.floor(campus.bounds[1]) + crowns.readUInt16LE(i + 2) / 10, 'canopy');
}

// The five game silhouettes are approximations. Keep unrecognised taxa on the old path.
const genera = [
  ['quercus', 'ulmus', 'platanus', 'fagus', 'tilia', 'fraxinus'],
  ['acer', 'betula', 'liquidambar'],
  ['cercidiphyllum', 'prunus', 'malus', 'magnolia', 'cornus'],
  ['pseudotsuga', 'abies', 'picea', 'pinus', 'tsuga'],
  ['thuja', 'chamaecyparis', 'cupressus', 'sequoiadendron'],
];
const valid = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi;
const stats = { sourceRecords: inventory.features.length, baseCandidates: campus.trees.length,
  canopyCandidates: crowns.length / 5, reciprocal: 0, excludedNearParkour: 0, baseMatched: 0,
  canopyMatched: 0, withHeight: 0, withBothCrownAxes: 0, byForm: [0, 0, 0, 0, 0], ambiguous: 0 };
const candidates = [], windows = new Map();
const attributes = (p) => {
  if (p.TREE_STATUS || p.LIVE_TREE === 'Dead') return null;
  const taxon = (p.TAXA || '').toLowerCase().trim();
  const form = /^acer (palmatum|circinatum)\b/.test(taxon) ? 2 : genera.findIndex((g) => g.includes(taxon.split(/\s+/)[0]));
  if (form < 0) return null;
  const h = valid(p.THEIGHT, 2.5, 55) ? Math.round(p.THEIGHT * 10) : 0;
  const w = valid(p.CROWNWIDTH1, 1, 30) && valid(p.CROWNWIDTH2, 1, 30)
    ? Math.round(5 * (p.CROWNWIDTH1 + p.CROWNWIDTH2)) : 0;
  return [form, h, w];
};
for (const { geometry, properties: p } of inventory.features) {
  assert.equal(geometry.type, 'Point');
  const [lng, latitude] = geometry.coordinates;
  const x = (lng - lon) * kx, z = (lat - latitude) * kz;
  assert.ok(Number.isFinite(x) && Number.isFinite(z));
  const ix = Math.floor(x / maxDistance), iz = Math.floor(z / maxDistance);
  let nearest = null, distance = Infinity, second = Infinity;
  for (let i = ix - 3; i <= ix + 3; i++) for (let j = iz - 3; j <= iz + 3; j++) {
    for (const game of grid.get(cell(i, j)) || []) {
      const d = Math.hypot(game.x - x, game.z - z);
      if (d < distance) { second = distance; nearest = game; distance = d; }
      else if (d < second) second = d;
      if (d < game.distance) { game.second = game.distance; game.nearest = p; game.distance = d; }
      else if (d < game.second) game.second = d;
    }
  }
  if (distance <= maxDistance) Object.assign(p, { game: nearest, x, z, second });
  else if (distance >= 6.1 && p.LIVE_TREE === 'Live' && !nearLine(x, z, 63)) {
    const att = attributes(p);
    const dx = Math.round(x * 10), dz = Math.round(z * 10);
    if (att?.[1] && att[2] && onLawn(dx / 10, dz / 10)) candidates.push([dx, dz, ...att]);
  }
}
const rows = [], distances = [];
for (const game of points) {
  const { x, z, nearest: p } = game;
  if (p?.game !== game) continue;
  stats.reciprocal++;
  if (Math.min(game.second, p.second) < game.distance + 0.5) { stats.ambiguous++; continue; }
  const att = attributes(p);
  if (!att) continue;
  const [form, h, w] = att;
  // The existing clearance pass can move a trunk by up to 3 m.
  if (nearLine(x, z, 63)) { stats.excludedNearParkour++; continue; }
  const windowKey = cell(Math.floor(x / 250), Math.floor(z / 250));
  if (!windows.has(windowKey)) windows.set(windowKey, { dx: 0, dz: 0, n: 0 });
  const win = windows.get(windowKey);
  win.n++; win.dx += p.x - x; win.dz += p.z - z;
  stats.byForm[form]++;
  stats[game.layer + 'Matched']++;
  if (h) stats.withHeight++;
  if (w) stats.withBothCrownAxes++;
  distances.push(game.distance);
  rows.push([cell(Math.round(x * 10), Math.round(z * 10)), form, h, w]);
}
assert.ok(rows.length > 0);
assert.equal(new Set(rows.map(([id]) => id)).size, rows.length);
rows.sort((a, b) => a[0] - b[0]);
distances.sort((a, b) => a - b);
const percentile = (q) => +distances[Math.floor((distances.length - 1) * q)].toFixed(3);
const offsets = [...windows.values()].filter((w) => w.n >= 10).map((w) => Math.hypot(w.dx, w.dz) / w.n);
const encode = (name, list) => 'export const ' + name + ' = [\n' + list.map((r) => '  [' + r.join(',') + '],').join('\n') + '\n];\n';
const js = '// Generated by pipeline/trees.mjs. Decimetre position key, game form, height and mean crown width (dm, 0 = missing).\n' +
  encode('INVENTORY', rows) + '// GPS candidates: x and z in dm, form, height and mean crown width in dm.\n' + encode('GPS_TREES', candidates);
const manifest = {
  dataset: 'UBC Vancouver campus trees', source, revision, sha256: digest, snapshotDate: '2026-06-03',
  license: 'PDDL-1.0', licenseUrl: 'https://opendatacommons.org/licenses/pddl/1-0/',
  metadata: 'https://github.com/UBCGeodata/ubc-geospatial-opendata/tree/' + revision + '/ubcv/landscape',
  coverage: 'UBC Vancouver campus inventory, incomplete', resolution: 'Individual GPS points, source precision unspecified',
  units: 'WGS84 longitude/latitude, tree height above ground and crown diameters in metres',
  use: 'Enrich existing tree positions and locate additional measured trees on mapped lawns before gameplay and quality filters',
  maxDistanceM: maxDistance, ...stats, matched: rows.length, medianOffsetM: percentile(0.5), p95OffsetM: percentile(0.95),
  cells250mWithTenMatches: offsets.length, maxCellMeanDisplacementM: +Math.max(...offsets).toFixed(3),
  gpsCandidatesBeforeClearance: candidates.length,
  assetBytes: Buffer.byteLength(js), assetSha256: sha256(js),
};
for (const [path, content] of [['src/world/treeinventory.js', js], ['docs/tree-inventory.json', JSON.stringify(manifest, null, 2) + '\n']]) {
  if (args.includes('--check')) assert.equal(fs.readFileSync(here(path), 'utf8').replaceAll('\r\n', '\n'), content, 'Stale ' + path);
  else fs.writeFileSync(here(path), content);
}
console.log({ ...stats, matched: rows.length, bytes: manifest.assetBytes, gzipBytes: gzipSync(js).length });
