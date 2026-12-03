// Checks that the baked tiles (tools/bake-world.mjs) put every district's data back together exactly.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { joinWorld } from '../src/world/tiledata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [path.join(ROOT, 'tools/bake-world.mjs')], { stdio: 'inherit' });
const DISTRICTS = { ubc: { campus: 'data/campus.json', lots: 'data/lots.json' } };
let bad = 0;
for (const [name, files] of Object.entries(DISTRICTS)) {
  const dir = path.join(ROOT, 'data/world', name);
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const tiles = Object.values(index.tiles).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const joined = joinWorld(index.rest, index.counts, tiles);
  for (const [k, f] of Object.entries(files)) {
    const same = JSON.stringify(joined[k]) === JSON.stringify(JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')));
    if (!same) { bad++; console.error('world-check: ' + name + ' ' + f + ' does not round-trip'); }
  }
}
if (bad) process.exit(1);
console.log('world-check: tiles round-trip to the source data');
