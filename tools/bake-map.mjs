// Bakes the campus map the minimap and phone map load at boot (src/ui/maptiles.js). It runs the same planning steps the
// browser runs before drawing the map (real trees, the farm, pool decks, sidewalks, landmark edits), draws the whole
// map over MAP_RECT once with drawMap, downsamples it to the OVERVIEW raster cut into WebP tiles and to one LITE raster
// (what a light boot loads instead), and writes the drawn
// features beside them, which the game paints its sharp tiles from (src/ui/mapfeatures.js).
// Run by wrangler's custom build after bake-world. Locally: node tools/bake-map.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './browserish.mjs';
import { createCanvas } from '@napi-rs/canvas';

const THREE = await import('three');
const { loadTerrain } = await import('../src/world/terrain.js');
const { plantRealTrees } = await import('../src/world/vegetation.js');
const { prepareFarm } = await import('../src/activities/farm/farm.js');
const { addPools } = await import('../src/world/pools.js');
const { planStreets } = await import('../src/world/streets.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { drawMap } = await import('../src/ui/map.js');
const { MAP_WATER } = await import('../src/ui/mapfeatures.js');
const { district: d } = await import('../src/core/district.js');
const { SOURCES } = await import('../src/world/tiledata.js');
const { MAP_SCALE, MAP_TILE, OVERVIEW, LITE, tileKey } = await import('../src/ui/maptiles.js');

const hash = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 10);

const t0 = Date.now();
await loadTerrain(d.terrain);
const data = JSON.parse(fs.readFileSync(path.join(ROOT, SOURCES.ubc.campus), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, SOURCES.ubc.lots), 'utf8'));
plantRealTrees(data);
prepareFarm(data);
addPools(data, new THREE.Group());
planStreets(data);
addLandmarks.prepare(data);
const img = drawMap(data, MAP_SCALE);
const { minx: ox, minz: oz } = img;
const dir = path.join(ROOT, d.map);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
const vector = Buffer.from(JSON.stringify(img.features)), vfile = 'features.' + hash(vector) + '.json';
fs.writeFileSync(path.join(dir, vfile), vector);
const index = { v: 4, scale: OVERVIEW, tile: MAP_TILE, ox, oz, vector: vfile, tiles: {} };
let bytes = 0;
const span = MAP_TILE / OVERVIEW, n = Math.ceil((img.maxx - ox) / span), m = Math.ceil((img.maxz - oz) / span);
const cv = createCanvas(n * MAP_TILE, m * MAP_TILE), g = cv.getContext('2d');
g.fillStyle = MAP_WATER;
g.fillRect(0, 0, cv.width, cv.height);
g.imageSmoothingQuality = 'high';
g.drawImage(img.canvas, 0, 0, img.canvas.width * OVERVIEW / img.scale, img.canvas.height * OVERVIEW / img.scale);
const tile = createCanvas(MAP_TILE, MAP_TILE), tg = tile.getContext('2d');
fs.mkdirSync(path.join(dir, '0'), { recursive: true });
for (let j = 0; j < m; j++) {
  for (let i = 0; i < n; i++) {
    tg.clearRect(0, 0, MAP_TILE, MAP_TILE);
    tg.drawImage(cv, i * MAP_TILE, j * MAP_TILE, MAP_TILE, MAP_TILE, 0, 0, MAP_TILE, MAP_TILE);
    const px = tg.getImageData(0, 0, MAP_TILE, MAP_TILE).data;
    let water = true;
    for (let k = 0; k < px.length && water; k += 4) water = px[k] === 0x9c && px[k + 1] === 0xc5 && px[k + 2] === 0xdc;
    if (water) continue;
    const buf = await tile.encode('webp', 100);
    const key = tileKey(0, i, j), file = '0/' + i + '_' + j + '.' + hash(buf) + '.webp';
    fs.writeFileSync(path.join(dir, file), buf);
    index.tiles[key] = file;
    bytes += buf.length;
  }
}
const lite = createCanvas(Math.ceil(cv.width * LITE / OVERVIEW), Math.ceil(cv.height * LITE / OVERVIEW)), lg = lite.getContext('2d');
lg.imageSmoothingQuality = 'high';
lg.drawImage(cv, 0, 0, lite.width, lite.height);
const lbuf = await lite.encode('webp', 100);
index.lite = 'lite.' + hash(lbuf) + '.webp';
fs.writeFileSync(path.join(dir, index.lite), lbuf);
fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
console.log('map: ' + Object.keys(index.tiles).length + ' overview tiles (' + Math.round(bytes / 1024) + ' KB), lite ' + lite.width + 'x' + lite.height + ' (' + Math.round(lbuf.length / 1024) + ' KB), features ' + Math.round(vector.length / 1024) + ' KB, in ' + (Date.now() - t0) + ' ms');
