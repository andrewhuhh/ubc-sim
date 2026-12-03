// Splits each district's data into 512 m tiles plus a small index (docs/STREAMING.md). The game reads them with
// ?tiles=1. Run by wrangler's custom build after stamp-version, so data/world/ is always baked from the deployed data.
// Locally: node tools/bake-world.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { splitWorld, TILE } from '../src/world/tiledata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DISTRICTS = { ubc: { campus: 'data/campus.json', lots: 'data/lots.json' } };
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);

for (const [name, files] of Object.entries(DISTRICTS)) {
  const t0 = Date.now();
  const sources = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'))]));
  const { rest, counts, tiles } = splitWorld(sources);
  const dir = path.join(ROOT, 'data/world', name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 't'), { recursive: true });
  const index = { v: 1, tile: TILE, counts, tiles: {}, rest };
  let bytes = 0;
  for (const [key, tile] of Object.entries(tiles)) {
    const text = JSON.stringify(tile);
    const file = 't/' + key + '.' + hash(text) + '.json';
    fs.writeFileSync(path.join(dir, file), text);
    index.tiles[key] = file;
    bytes += text.length;
  }
  const text = JSON.stringify(index);
  fs.writeFileSync(path.join(dir, 'index.json'), text);
  console.log('world ' + name + ': ' + Object.keys(tiles).length + ' tiles (' + Math.round(bytes / 1024) + ' KB) + index (' + Math.round(text.length / 1024) + ' KB) in ' + (Date.now() - t0) + ' ms');
}
