// Bakes each district's map into the tile pyramid the minimap and phone map stream (src/ui/maptiles.js). It runs the
// same planning steps the browser runs before drawing the map (real trees, archery lanes, the farm, pool decks,
// sidewalks, landmark edits), draws the whole map once with drawMap, then cuts and downsamples it into WebP tiles.
// Run by wrangler's custom build after bake-world. Locally: node tools/bake-map.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './browserish.mjs';
import { createCanvas } from '@napi-rs/canvas';

const THREE = await import('three');
const { loadTerrain } = await import('../src/world/terrain.js');
const { plantRealTrees } = await import('../src/world/vegetation.js');
const { inArcheryLanes } = await import('../src/activities/clubs/clubdata.js');
const { prepareFarm } = await import('../src/activities/farm/farm.js');
const { addPools } = await import('../src/world/pools.js');
const { planStreets } = await import('../src/world/streets.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { drawMap, MAP_WATER } = await import('../src/ui/map.js');
const { DISTRICTS } = await import('../src/core/district.js');
const { MAP_SCALE, MAP_TILE, MAP_LEVELS, MAP_FAR_LEVEL, levelScale, tileSpan, tileKey } = await import('../src/ui/maptiles.js');

const hash = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 10);

for (const [name, d] of Object.entries(DISTRICTS)) {
  if (!d.map) continue;
  const t0 = Date.now();
  await loadTerrain(d.terrain);
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, d.data), 'utf8'));
  data.lots = d.lots ? JSON.parse(fs.readFileSync(path.join(ROOT, d.lots), 'utf8')) : null;
  const ubc = name === 'ubc';
  plantRealTrees(data);
  data.trees = data.trees.filter((t) => !inArcheryLanes(t[0], t[1]));
  if (ubc) prepareFarm(data);
  addPools(data, new THREE.Group());
  planStreets(data);
  if (ubc) addLandmarks.prepare(data);
  const img = drawMap(data, MAP_SCALE);
  const { minx: ox, minz: oz, far } = img;
  const dir = path.join(ROOT, d.map);
  fs.rmSync(dir, { recursive: true, force: true });
  const index = { v: 1, scale: MAP_SCALE, tile: MAP_TILE, levels: MAP_LEVELS, ox, oz, tiles: {} };
  let bytes = 0;
  for (let z = 0; z < MAP_LEVELS; z++) {
    const s = levelScale(z), span = tileSpan(z);
    let [x0, z0, x1, z1] = [img.minx, img.minz, img.maxx, img.maxz];
    if (far && z >= MAP_FAR_LEVEL) [x0, z0, x1, z1] = [Math.min(x0, far.minx), Math.min(z0, far.minz), Math.max(x1, far.minx + far.w), Math.max(z1, far.minz + far.h)];
    const i0 = Math.floor((x0 - ox) / span), j0 = Math.floor((z0 - oz) / span), i1 = Math.ceil((x1 - ox) / span), j1 = Math.ceil((z1 - oz) / span);
    const cv = createCanvas((i1 - i0) * MAP_TILE, (j1 - j0) * MAP_TILE), g = cv.getContext('2d');
    g.fillStyle = MAP_WATER;
    g.fillRect(0, 0, cv.width, cv.height);
    g.imageSmoothingQuality = 'high';
    g.scale(s, s);
    g.translate(-(ox + i0 * span), -(oz + j0 * span));
    if (far) g.drawImage(far.canvas, far.minx, far.minz, far.w, far.h);
    g.drawImage(img.canvas, img.minx, img.minz, img.canvas.width / img.scale, img.canvas.height / img.scale);
    const tile = createCanvas(MAP_TILE, MAP_TILE), tg = tile.getContext('2d');
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        tg.clearRect(0, 0, MAP_TILE, MAP_TILE);
        tg.drawImage(cv, (i - i0) * MAP_TILE, (j - j0) * MAP_TILE, MAP_TILE, MAP_TILE, 0, 0, MAP_TILE, MAP_TILE);
        const px = tg.getImageData(0, 0, MAP_TILE, MAP_TILE).data;
        let water = true;
        for (let k = 0; k < px.length && water; k += 4) water = px[k] === 0x9c && px[k + 1] === 0xc5 && px[k + 2] === 0xdc;
        if (water) continue;
        const buf = await tile.encode('webp', 100);
        const key = tileKey(z, i, j), file = z + '/' + i + '_' + j + '.' + hash(buf) + '.webp';
        fs.mkdirSync(path.join(dir, String(z)), { recursive: true });
        fs.writeFileSync(path.join(dir, file), buf);
        index.tiles[key] = file;
        bytes += buf.length;
      }
    }
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
  console.log('map ' + name + ': ' + Object.keys(index.tiles).length + ' tiles in ' + MAP_LEVELS + ' levels (' + Math.round(bytes / 1024) + ' KB) in ' + (Date.now() - t0) + ' ms');
}
