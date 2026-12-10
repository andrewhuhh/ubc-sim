// Bakes world geometry into per-tile chunks, used unless ?baked=0 (docs/STREAMING.md): for each quality tier (the terrain mesh
// and so every draped mesh depends on it) runs the real boot chain and buildWorld in Node (tools/browserish.mjs), then
// writes each paint builder's tile mesh and each 512 m tile of the campus ground (world/groundtiles.js), on the tiers that keep
// them resident (world/tilestream.js residentTiles: High and Ultra), losslessly (src/world/chunkcodec.js)
// to data/world/<district>/c/<tier>/ and an index, data/world/<district>/chunks.json, which also names the tier's campus
// trees as planted by plantCampus (world/trees.js), c/<tier>/trees.json. Run before tools/pin-release.mjs.
// node tools/bake-chunks.mjs [--check]: --check also decodes every chunk and compares it with the build, bit for bit, and
// fails if a baked tree stands off clear ground (world/clear.js) where clearNear would find a clear spot within 3 m.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MeshoptEncoder } from 'meshoptimizer';
import { gzipSync } from 'node:zlib';

const CHECK = process.argv.includes('--check'), TIER = process.env.BAKE_TIER;
if (!TIER) {
  const { TIERS, PRESETS } = await import('../src/core/quality.js');
  const { district } = await import('../src/core/district.js');
  const dir = path.join(ROOT, district.world), t0 = Date.now();
  fs.rmSync(path.join(dir, 'c'), { recursive: true, force: true });
  const index = { v: 1, tiers: {} };
  for (const tier of TIERS) {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, BAKE_TIER: tier } });
    const part = path.join(dir, 'chunks-' + tier + '.json');
    index.tiers[tier] = { terrainError: PRESETS[tier].terrainError, decor: PRESETS[tier].decor, ...JSON.parse(fs.readFileSync(part, 'utf8')) };
    fs.rmSync(part);
  }
  fs.writeFileSync(path.join(dir, 'chunks.json'), JSON.stringify(index));
  console.log('chunks ubc: ' + TIERS.length + ' tiers in ' + (Date.now() - t0) + ' ms');
  process.exit(0);
}
location.search = '?quality=' + TIER;
const { loadTerrain } = await import('../src/world/terrain.js');
const { plantRealTrees } = await import('../src/world/vegetation.js');
const { prepareFarm } = await import('../src/activities/farm/farm.js');
const { prepareArchery } = await import('../src/activities/clubs/clubdata.js');
const { keepClear } = await import('../src/world/clear.js');
const { stormKeep } = await import('../src/activities/rec/stormrules.js');
const { nearLine, raceKeep } = await import('../src/activities/races/racerules.js');
const { buildWorld } = await import('../src/world/world.js');
const { PAINTED } = await import('../src/world/painttiles.js');
const { GROUND_TILES } = await import('../src/world/groundtiles.js');
const { encodeChunk, decodeChunk } = await import('../src/world/chunkcodec.js');
const { district: d } = await import('../src/core/district.js');
const { SOURCES } = await import('../src/world/tiledata.js');
await MeshoptEncoder.ready;

const caps = { maxTextureSize: 4096, isWebGL2: true, getMaxAnisotropy: () => 4, getMaxPrecision: () => 'highp', maxSamples: 4 };
const renderer = new Proxy({ capabilities: caps, extensions: { has: () => false, get: () => null }, info: { programs: [] }, getRenderTarget: () => null, getClearColor: (c) => c, getClearAlpha: () => 1, getPixelRatio: () => 1, getSize: (v) => v.set(1280, 720) }, { get: (t, k) => (k in t ? t[k] : () => {}) });

const t0 = Date.now();
await loadTerrain(d.terrain);
const data = JSON.parse(fs.readFileSync(path.join(ROOT, SOURCES.ubc.campus), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, SOURCES.ubc.lots), 'utf8'));
plantRealTrees(data, nearLine);
prepareArchery(data);
prepareFarm(data);
keepClear([...stormKeep(), ...raceKeep()]);
await buildWorld(data, renderer);

const dir = path.join(ROOT, d.world);
const index = { paint: {}, ground: {} };
let bytes = 0, files = 0, raw = 0;
const flat = (g) => {
  const attrs = {}, sizes = {};
  for (const a of ['position', 'normal', 'color']) {
    const at = g.attributes[a];
    attrs[a] = at.array instanceof Float32Array ? at.array : Float32Array.from(at.array);
    sizes[a] = at.itemSize;
  }
  return { attrs, sizes };
};
const write = async (kind, name, key, geo) => {
  const mesh = { name, ...flat(geo) };
  const buf = gzipSync(encodeChunk([mesh], MeshoptEncoder), { level: 9 }), file = 'c/' + TIER + '/' + kind + '/' + name + '/' + key + '.bin';
  fs.mkdirSync(path.join(dir, 'c', TIER, kind, name), { recursive: true });
  fs.writeFileSync(path.join(dir, file), buf);
  (index[kind][name] ??= {})[key] = file;
  bytes += buf.length;
  raw += Object.values(mesh.attrs).reduce((s, a) => s + a.byteLength, 0);
  files++;
  if (CHECK) {
    const [c] = await decodeChunk(buf);
    for (const a of Object.keys(mesh.attrs)) {
      const s = c.sizes[a], src = new Uint32Array(mesh.attrs[a].buffer, mesh.attrs[a].byteOffset, mesh.attrs[a].length), got = new Uint32Array(c.attrs[a].buffer);
      if (c.index.length * s !== src.length) throw new Error(name + ' ' + key + ' ' + a + ': length');
      for (let v = 0; v < c.index.length; v++) for (let k = 0; k < s; k++) if (got[c.index[v] * s + k] !== src[v * s + k]) throw new Error(name + ' ' + key + ' ' + a + ': vertex ' + v + ' differs');
    }
  }
};
// Streaming tiers drape their ground and paint tiles on the device as they come in range and never read these chunks.
const { residentTiles } = await import('../src/world/tilestream.js');
for (const { name, key, build } of residentTiles() ? PAINTED : []) {
  const m = build();
  if (m) await write('paint', name, key, m.geometry);
}
for (const [key, drape] of residentTiles() ? GROUND_TILES : []) {
  const geo = drape();
  if (geo) await write('ground', 'campus', key, geo);
}
const trees = 'c/' + TIER + '/trees.json';
fs.mkdirSync(path.join(dir, 'c', TIER), { recursive: true });
fs.writeFileSync(path.join(dir, trees), JSON.stringify(data.trees));
index.trees = trees;
let blocked = 0;
if (CHECK) {
  const { isClear, clearNear } = await import('../src/world/clear.js');
  const stuck = data.trees.filter((t) => !isClear(t[0], t[1], 0.4));
  blocked = stuck.length;
  const movable = stuck.filter((t) => clearNear(t[0], t[1], 0.4, 3));
  if (movable.length) throw new Error('trees: ' + movable.length + ' off clear ground with a clear spot within 3 m, e.g. ' + JSON.stringify(movable[0]));
}
fs.writeFileSync(path.join(dir, 'chunks-' + TIER + '.json'), JSON.stringify(index));
console.log('chunks ubc ' + TIER + ': ' + files + ' paint and ground tiles, ' + data.trees.length + ' trees, ' + Math.round(raw / 1024) + ' KB raw to ' + Math.round(bytes / 1024) + ' KB' + (CHECK ? ', all decode bit-exact, ' + blocked + ' trees on ground plantCampus could not clear' : '') + ' in ' + (Date.now() - t0) + ' ms');
