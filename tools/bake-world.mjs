// Splits each district's data into 512 m tiles plus a small index (docs/STREAMING.md): the only form the game loads
// (world/tileload.js). Run by wrangler's custom build after stamp-version, so data/world/ is always baked from the
// deployed data. Locally (once, and after a data rebuild): node tools/bake-world.mjs
import fs from 'node:fs';
import { attachSurvey } from './campus-survey.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { splitWorld, SOURCES, TILE } from '../src/world/tiledata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);
const incremental = process.argv.includes('--incremental');

for (const [name, files] of Object.entries(SOURCES)) {
  const t0 = Date.now();
  const sources = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'))]));
  if (name === 'ubc') console.log('survey', attachSurvey(sources.campus));
  const { rest, counts, tiles } = splitWorld(sources);
  const dir = path.join(ROOT, 'data/world', name);
  if (!incremental) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 't'), { recursive: true });
  const index = { v: 1, tile: TILE, counts, tiles: {}, rest };
  let bytes = 0, reused = 0;
  for (const [key, tile] of Object.entries(tiles)) {
    const text = JSON.stringify(tile);
    const file = 't/' + key + '.' + hash(text) + '.json';
    const target = path.join(dir, file);
    if (incremental && fs.existsSync(target) && fs.readFileSync(target, 'utf8') === text) reused++;
    else fs.writeFileSync(target, text);
    index.tiles[key] = file;
    bytes += text.length;
  }
  const text = JSON.stringify(index);
  const manifest = path.join(dir, 'index.json');
  if (!incremental || !fs.existsSync(manifest) || fs.readFileSync(manifest, 'utf8') !== text) {
    // Modified source tiles can change planting and cached ground geometry.
    // Fall back to live builders until the next optional chunk bake.
    if (incremental) fs.rmSync(path.join(dir, 'chunks.json'), { force: true });
    fs.writeFileSync(manifest + '.tmp', text);
    fs.renameSync(manifest + '.tmp', manifest);
  }
  if (incremental) console.log('reused ' + reused + '/' + Object.keys(tiles).length + ' tiles');
  console.log('world ' + name + ': ' + Object.keys(tiles).length + ' tiles (' + Math.round(bytes / 1024) + ' KB) + index (' + Math.round(text.length / 1024) + ' KB) in ' + (Date.now() - t0) + ' ms');
}
